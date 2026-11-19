import { Injectable, BadRequestException, NotFoundException } from "@nestjs/common";
import {
  db,
  Prisma,
  FinInvoice,
  FinInvoiceItem,
  FinFeeCategory,
  FinPaymentItemAllocation,
} from "@schoolos/database";

export interface ItemAllocationPlan {
  invoiceItemId: string;
  category: FinFeeCategory;
  name: string;
  allocatedAmount: number;
}

export interface CalculationResult {
  allocations: ItemAllocationPlan[];
  eligibleTuitionAmount: number;
  totalAllocated: number;
  remainingTuitionBefore: number;
  remainingTuitionAfter: number;
}

@Injectable()
export class PaymentAllocationHelperService {
  /**
   * Calculate exact item-level allocations and authoritative eligible tuition
   * for an invoice payment. Enforces server-side validation against actual item balances.
   */
  async calculateItemAllocationsAndEligibleTuition(
    invoiceId: string,
    paymentAmount: number,
    options?: {
      schoolId?: string;
      requestedItemAllocations?: Array<{ invoiceItemId: string; amount: number }>;
      explicitTuitionAmount?: number;
      tx?: Prisma.TransactionClient;
    }
  ): Promise<CalculationResult> {
    const client = options?.tx || db;
    const amount = Number(Number(paymentAmount).toFixed(2));

    if (amount <= 0) {
      return {
        allocations: [],
        eligibleTuitionAmount: 0,
        totalAllocated: 0,
        remainingTuitionBefore: 0,
        remainingTuitionAfter: 0,
      };
    }

    // 1. Fetch invoice with items and prior item allocations
    const invoice = await client.finInvoice.findUnique({
      where: { id: invoiceId },
      include: {
        items: true,
        itemAllocations: true,
      },
    });

    if (!invoice) {
      throw new NotFoundException(`Invoice ${invoiceId} not found.`);
    }

    if (options?.schoolId && invoice.schoolId !== options.schoolId) {
      throw new BadRequestException("Invoice does not belong to authorized school.");
    }

    const items = invoice.items || [];
    if (items.length === 0) {
      return {
        allocations: [],
        eligibleTuitionAmount: 0,
        totalAllocated: 0,
        remainingTuitionBefore: 0,
        remainingTuitionAfter: 0,
      };
    }

    // 2. Compute prior allocations per item
    const itemAllocationsMap = new Map<string, number>();
    for (const alloc of invoice.itemAllocations || []) {
      const current = itemAllocationsMap.get(alloc.invoiceItemId) || 0;
      itemAllocationsMap.set(alloc.invoiceItemId, current + Number(alloc.allocatedAmount));
    }

    // 3. Detect unitemized legacy payments on invoice
    const totalPriorPaid = Number(invoice.paidAmount || 0);
    const totalPersistedItemAllocations = Array.from(itemAllocationsMap.values()).reduce(
      (sum, val) => sum + val,
      0
    );
    const unitemizedLegacyPaid = Math.max(0, totalPriorPaid - totalPersistedItemAllocations);
    const totalBilled = Number(invoice.totalAmount || 0);

    // 4. Calculate current remaining balance for each item
    interface ItemBalanceInfo {
      item: FinInvoiceItem;
      billed: number;
      priorAllocated: number;
      legacyDeduction: number;
      remaining: number;
    }

    const itemBalances: ItemBalanceInfo[] = items.map((item) => {
      const billed = Number(item.subtotalAmount);
      const priorAllocated = itemAllocationsMap.get(item.id) || 0;
      let legacyDeduction = 0;
      if (unitemizedLegacyPaid > 0 && totalBilled > 0) {
        // Deterministic proportional legacy attribution
        legacyDeduction = Number((unitemizedLegacyPaid * (billed / totalBilled)).toFixed(2));
      }
      const remaining = Math.max(0, Number((billed - priorAllocated - legacyDeduction).toFixed(2)));
      return {
        item,
        billed,
        priorAllocated,
        legacyDeduction,
        remaining,
      };
    });

    const totalRemainingInvoice = itemBalances.reduce((sum, ib) => sum + ib.remaining, 0);
    const tuitionItems = itemBalances.filter((ib) => ib.item.category === FinFeeCategory.TUITION);
    const remainingTuitionBefore = tuitionItems.reduce((sum, ib) => sum + ib.remaining, 0);

    // Cap amount to total remaining balance
    const effectivePayment = Math.min(amount, totalRemainingInvoice);

    let plan: ItemAllocationPlan[] = [];

    // CASE A: Caller provided explicit item-level allocation instructions
    if (options?.requestedItemAllocations && options.requestedItemAllocations.length > 0) {
      let requestedSum = 0;
      for (const req of options.requestedItemAllocations) {
        const rawAmt = req.amount !== undefined ? req.amount : (req as any).allocatedAmount;
        const reqAmt = Number(Number(rawAmt).toFixed(2));
        requestedSum += reqAmt;
        const target = itemBalances.find((ib) => ib.item.id === req.invoiceItemId);
        if (!target) {
          throw new BadRequestException(
            `Invoice item ${req.invoiceItemId} does not belong to invoice ${invoice.invoiceNumber}.`
          );
        }
        if (reqAmt <= 0) {
          throw new BadRequestException(
            `Allocation amount for item ${target.item.name} must be greater than zero.`
          );
        }
        if (reqAmt > target.remaining + 0.01) {
          throw new BadRequestException(
            `Allocation of ₦${reqAmt.toFixed(2)} exceeds remaining balance ₦${target.remaining.toFixed(2)} for item ${target.item.name}.`
          );
        }
        plan.push({
          invoiceItemId: target.item.id,
          category: target.item.category,
          name: target.item.name,
          allocatedAmount: reqAmt,
        });
      }

      if (Math.abs(requestedSum - effectivePayment) > 0.05) {
        throw new BadRequestException(
          `Sum of item allocations (₦${requestedSum.toFixed(2)}) must equal payment allocation amount (₦${effectivePayment.toFixed(2)}).`
        );
      }
    }
    // CASE B: Auto-allocation (no explicit item instructions)
    else {
      // Check if explicitTuitionAmount was requested by legacy caller
      let targetTuition: number | null = null;
      if (options?.explicitTuitionAmount !== undefined) {
        targetTuition = Math.min(
          Math.max(0, Number(options.explicitTuitionAmount)),
          remainingTuitionBefore,
          effectivePayment
        );
      }

      if (targetTuition !== null) {
        // Allocate targetTuition to tuition items first
        let tuitionToDistribute = targetTuition;
        for (const tib of tuitionItems) {
          if (tuitionToDistribute <= 0) break;
          const alloc = Math.min(tuitionToDistribute, tib.remaining);
          if (alloc > 0) {
            plan.push({
              invoiceItemId: tib.item.id,
              category: tib.item.category,
              name: tib.item.name,
              allocatedAmount: Number(alloc.toFixed(2)),
            });
            tuitionToDistribute -= alloc;
          }
        }

        // Allocate remaining payment to non-tuition items
        let nonTuitionToDistribute = effectivePayment - targetTuition;
        const nonTuitionItems = itemBalances.filter(
          (ib) => ib.item.category !== FinFeeCategory.TUITION
        );
        for (const ntib of nonTuitionItems) {
          if (nonTuitionToDistribute <= 0) break;
          const alloc = Math.min(nonTuitionToDistribute, ntib.remaining);
          if (alloc > 0) {
            plan.push({
              invoiceItemId: ntib.item.id,
              category: ntib.item.category,
              name: ntib.item.name,
              allocatedAmount: Number(alloc.toFixed(2)),
            });
            nonTuitionToDistribute -= alloc;
          }
        }
      } else {
        // Standard deterministic proportional allocation across open items
        const openItems = itemBalances.filter((ib) => ib.remaining > 0);
        let remainingToAllocate = effectivePayment;
        const totalOpenRemaining = openItems.reduce((sum, ib) => sum + ib.remaining, 0);

        for (let i = 0; i < openItems.length; i++) {
          const ib = openItems[i];
          if (remainingToAllocate <= 0) break;

          let alloc: number;
          if (i === openItems.length - 1) {
            // Last item absorbs rounding difference
            alloc = Math.min(remainingToAllocate, ib.remaining);
          } else {
            const rawShare = (effectivePayment * ib.remaining) / totalOpenRemaining;
            alloc = Math.min(Number(rawShare.toFixed(2)), ib.remaining, remainingToAllocate);
          }

          if (alloc > 0) {
            plan.push({
              invoiceItemId: ib.item.id,
              category: ib.item.category,
              name: ib.item.name,
              allocatedAmount: alloc,
            });
            remainingToAllocate = Number((remainingToAllocate - alloc).toFixed(2));
          }
        }
      }
    }

    // Authoritative eligible tuition is the sum of amounts allocated to TUITION items
    const eligibleTuitionAmount = plan
      .filter((p) => p.category === FinFeeCategory.TUITION)
      .reduce((sum, p) => sum + p.allocatedAmount, 0);

    const totalAllocated = plan.reduce((sum, p) => sum + p.allocatedAmount, 0);
    const remainingTuitionAfter = Math.max(
      0,
      Number((remainingTuitionBefore - eligibleTuitionAmount).toFixed(2))
    );

    return {
      allocations: plan,
      eligibleTuitionAmount: Number(eligibleTuitionAmount.toFixed(2)),
      totalAllocated: Number(totalAllocated.toFixed(2)),
      remainingTuitionBefore: Number(remainingTuitionBefore.toFixed(2)),
      remainingTuitionAfter,
    };
  }

  /**
   * Persist item allocations into the fin_payment_item_allocations database table
   * within an interactive transaction.
   */
  async persistItemAllocations(
    tx: Prisma.TransactionClient,
    params: {
      tenantId: string;
      schoolId: string;
      allocationId: string;
      paymentId: string;
      invoiceId: string;
      allocations: ItemAllocationPlan[];
    }
  ): Promise<FinPaymentItemAllocation[]> {
    const results: FinPaymentItemAllocation[] = [];

    for (const alloc of params.allocations) {
      if (alloc.allocatedAmount <= 0) continue;

      const record = await tx.finPaymentItemAllocation.create({
        data: {
          tenantId: params.tenantId,
          schoolId: params.schoolId,
          allocationId: params.allocationId,
          paymentId: params.paymentId,
          invoiceId: params.invoiceId,
          invoiceItemId: alloc.invoiceItemId,
          category: alloc.category,
          allocatedAmount: alloc.allocatedAmount,
        },
      });
      results.push(record);
    }

    return results;
  }
}
