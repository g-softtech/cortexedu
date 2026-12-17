import { Injectable, BadRequestException, NotFoundException, ForbiddenException, Optional } from "@nestjs/common";
import {
  db,
  Prisma,
  PlatformRole,
  FinInvoice,
  FinInvoiceItem,
  FinFeeCategory,
  FinPaymentItemAllocation,
  FinPaymentChannel,
  FinPaymentSettlementStatus,
  FinPaymentVerificationMethod,
  FinPaymentReconciliationStatus,
} from "@schoolos/database";
import { GeneralLedgerService } from "./general-ledger.service.js";
import { extractRolesForSchool } from "../../common/auth/role-resolution.helper.js";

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
  isHistoricalAmbiguous?: boolean;
  historicalAllocationStatus?: string;
}

@Injectable()
export class PaymentAllocationHelperService {
  constructor(
    @Optional() private readonly glService?: GeneralLedgerService
  ) {}
  /**
   * Calculate exact item-level allocations and authoritative eligible tuition
   * for an invoice payment. Enforces server-side validation against actual item balances.
   */
  async calculateItemAllocationsAndEligibleTuition(
    invoiceId: string,
    paymentAmount: number,
    options?: {
      schoolId?: string;
      requestedItemAllocations?: Array<{ invoiceItemId: string; amount?: number; allocatedAmount?: number }>;
      explicitTuitionAmount?: number;
      allowStaleFallback?: boolean;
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
        isHistoricalAmbiguous: false,
      };
    }

    // 1. Fetch invoice with items, prior item allocations, and item refunds
    const invoice = await client.finInvoice.findUnique({
      where: { id: invoiceId },
      include: {
        items: true,
        itemAllocations: true,
        itemRefunds: true,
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
        isHistoricalAmbiguous: false,
      };
    }

    // 2. Compute prior allocations and refunds per item
    const itemAllocationsMap = new Map<string, number>();
    for (const alloc of invoice.itemAllocations || []) {
      const current = itemAllocationsMap.get(alloc.invoiceItemId) || 0;
      itemAllocationsMap.set(alloc.invoiceItemId, current + Number(alloc.allocatedAmount));
    }

    const itemRefundsMap = new Map<string, number>();
    for (const ref of (invoice as any).itemRefunds || []) {
      if (ref.status && ref.status !== "COMPLETED") continue;
      const current = itemRefundsMap.get(ref.invoiceItemId) || 0;
      itemRefundsMap.set(ref.invoiceItemId, current + Number(ref.refundedAmount));
    }

    // 3. Detect unitemized legacy payments on invoice
    const totalPriorPaid = Number(invoice.paidAmount || 0);
    const totalPersistedAllocations = Array.from(itemAllocationsMap.values()).reduce(
      (sum, val) => sum + val,
      0
    );
    const totalPersistedRefunds = Array.from(itemRefundsMap.values()).reduce(
      (sum, val) => sum + val,
      0
    );
    const totalPersistedNetAllocations = Math.max(0, totalPersistedAllocations - totalPersistedRefunds);
    const unitemizedLegacyPaid = Math.max(0, totalPriorPaid - totalPersistedNetAllocations);
    const totalBilled = Number(invoice.totalAmount || 0);

    // Historical ambiguity detection:
    // If invoice has unitemized legacy payments and items have differing categories,
    // automated tuition platform-fee recovery is blocked until explicitly reconciled.
    const categories = new Set(items.map((it) => it.category));
    const isSingleCategory = categories.size <= 1;
    let isHistoricalAmbiguous = false;

    if (unitemizedLegacyPaid > 0) {
      if (invoice.historicalAllocationStatus === "RECONCILED_HISTORICAL") {
        isHistoricalAmbiguous = false;
      } else if (invoice.historicalAllocationStatus === "AMBIGUOUS_HISTORICAL" || !isSingleCategory) {
        isHistoricalAmbiguous = true;
        if (invoice.historicalAllocationStatus !== "AMBIGUOUS_HISTORICAL") {
          await client.finInvoice.update({
            where: { id: invoice.id },
            data: { historicalAllocationStatus: "AMBIGUOUS_HISTORICAL" },
          });
        }
      }
    }

    // 4. Calculate current remaining balance for each item
    interface ItemBalanceInfo {
      item: FinInvoiceItem;
      billed: number;
      priorAllocated: number;
      priorRefunded: number;
      netPriorAllocated: number;
      legacyDeduction: number;
      remaining: number;
    }

    const itemBalances: ItemBalanceInfo[] = items.map((item) => {
      const billed = Number(item.subtotalAmount);
      const priorAllocated = itemAllocationsMap.get(item.id) || 0;
      const priorRefunded = itemRefundsMap.get(item.id) || 0;
      const netPriorAllocated = Math.max(0, priorAllocated - priorRefunded);
      let legacyDeduction = 0;
      if (unitemizedLegacyPaid > 0 && totalBilled > 0) {
        // Deterministic proportional legacy attribution for remaining balance
        legacyDeduction = Number((unitemizedLegacyPaid * (billed / totalBilled)).toFixed(2));
      }
      const remaining = Math.max(0, Number((billed - netPriorAllocated - legacyDeduction).toFixed(2)));
      return {
        item,
        billed,
        priorAllocated,
        priorRefunded,
        netPriorAllocated,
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
        const rawAmt = req.amount !== undefined ? req.amount : req.allocatedAmount;
        const reqAmt = Number(Number(rawAmt || 0).toFixed(2));
        const target = itemBalances.find((ib) => ib.item.id === req.invoiceItemId);
        if (!target) {
          if (!options.allowStaleFallback) {
            throw new BadRequestException(
              `Invoice item ${req.invoiceItemId} does not belong to invoice ${invoice.invoiceNumber}.`
            );
          }
          continue;
        }
        if (reqAmt <= 0) {
          if (!options.allowStaleFallback) {
            throw new BadRequestException(
              `Allocation amount for item ${target.item.name} must be greater than zero.`
            );
          }
          continue;
        }
        if (reqAmt > target.remaining + 0.01) {
          if (!options.allowStaleFallback) {
            throw new BadRequestException(
              `Allocation of ₦${reqAmt.toFixed(2)} exceeds remaining balance ₦${target.remaining.toFixed(2)} for item ${target.item.name}.`
            );
          }
          // In stale fallback mode: allocate whatever is currently available on this item
          const allocPossible = Math.max(0, target.remaining);
          if (allocPossible > 0) {
            plan.push({
              invoiceItemId: target.item.id,
              category: target.item.category,
              name: target.item.name,
              allocatedAmount: allocPossible,
            });
            requestedSum = Number((requestedSum + allocPossible).toFixed(2));
            target.remaining = 0;
          }
        } else {
          plan.push({
            invoiceItemId: target.item.id,
            category: target.item.category,
            name: target.item.name,
            allocatedAmount: reqAmt,
          });
          requestedSum = Number((requestedSum + reqAmt).toFixed(2));
          target.remaining = Math.max(0, Number((target.remaining - reqAmt).toFixed(2)));
        }
      }

      if (options.allowStaleFallback) {
        // If there is still payment money to allocate, auto-distribute to any other open items
        let remainingToDistribute = Number((effectivePayment - requestedSum).toFixed(2));
        if (remainingToDistribute > 0) {
          const openItems = itemBalances.filter((ib) => ib.remaining > 0);
          for (const oib of openItems) {
            if (remainingToDistribute <= 0) break;
            const extraAlloc = Math.min(remainingToDistribute, oib.remaining);
            if (extraAlloc > 0) {
              const existingPlan = plan.find((p) => p.invoiceItemId === oib.item.id);
              if (existingPlan) {
                existingPlan.allocatedAmount = Number((existingPlan.allocatedAmount + extraAlloc).toFixed(2));
              } else {
                plan.push({
                  invoiceItemId: oib.item.id,
                  category: oib.item.category,
                  name: oib.item.name,
                  allocatedAmount: extraAlloc,
                });
              }
              remainingToDistribute = Number((remainingToDistribute - extraAlloc).toFixed(2));
              requestedSum = Number((requestedSum + extraAlloc).toFixed(2));
              oib.remaining = Math.max(0, Number((oib.remaining - extraAlloc).toFixed(2)));
            }
          }
        }
      } else {
        if (Math.abs(requestedSum - effectivePayment) > 0.05) {
          throw new BadRequestException(
            `Sum of item allocations (₦${requestedSum.toFixed(2)}) must equal payment allocation amount (₦${effectivePayment.toFixed(2)}).`
          );
        }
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

    // Authoritative eligible tuition:
    // If invoice is ambiguous historical, tuition recovery is BLOCKED (0) until reconciled!
    let eligibleTuitionAmount = 0;
    if (!isHistoricalAmbiguous) {
      eligibleTuitionAmount = plan
        .filter((p) => p.category === FinFeeCategory.TUITION)
        .reduce((sum, p) => sum + p.allocatedAmount, 0);
    }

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
      isHistoricalAmbiguous,
      historicalAllocationStatus: isHistoricalAmbiguous
        ? "AMBIGUOUS_HISTORICAL"
        : (invoice.historicalAllocationStatus || "NOT_APPLICABLE"),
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

  /**
   * Reconcile an ambiguous historical invoice by recording authoritative line-item attributions.
   * Creates an immutable audit record in fin_historical_invoice_reconciliations and marks
   * invoice historicalAllocationStatus = 'RECONCILED_HISTORICAL'.
   */
  async reconcileHistoricalInvoice(
    userId: string,
    schoolId: string,
    invoiceId: string,
    dto: {
      reason: string;
      evidenceReference?: string;
      allocations: Array<{ invoiceItemId: string; amount: number }>;
    }
  ) {
    if (!dto.reason || dto.reason.trim().length === 0) {
      throw new BadRequestException("Reconciliation reason is required.");
    }
    if (!dto.allocations || dto.allocations.length === 0) {
      throw new BadRequestException("At least one line-item allocation is required.");
    }

    if (this.glService) {
      await this.glService.authorizeFinanceAccess(userId, schoolId);
    } else {
      const user = await db.user.findUnique({
        where: { id: userId },
        include: {
          tenantMemberships: {
            include: { roleAssignments: { include: { role: true } } },
          },
          schoolAccess: true,
        },
      });
      if (!user || user.isSuspended || !user.isActive) {
        throw new ForbiddenException("Identity not authorized or suspended.");
      }
      const school = await db.school.findUnique({ where: { id: schoolId } });
      if (!school) {
        throw new NotFoundException("School not found.");
      }
      if (user.platformRole !== PlatformRole.SUPER_ADMIN) {
        const membership = user.tenantMemberships.find((m) => m.tenantId === school.tenantId);
        if (!membership) {
          throw new ForbiddenException("User does not belong to this organization.");
        }
        const roleCodes = extractRolesForSchool(membership.roleAssignments, schoolId, school.tenantId);
        const hasFinancePrivilege =
          roleCodes.includes("TENANT_ADMIN") ||
          roleCodes.includes("SCHOOL_ADMIN") ||
          roleCodes.includes("BURSAR") ||
          roleCodes.includes("ACCOUNTANT");
        if (!hasFinancePrivilege) {
          throw new ForbiddenException(
            "Access denied. Financial operations require Administrator, Bursar, or Accountant role."
          );
        }
        const hasSchoolAccess = user.schoolAccess.some(
          (sa) => sa.tenantId === school.tenantId && sa.schoolId === schoolId && sa.status === "ACTIVE"
        );
        if (!hasSchoolAccess) {
          throw new ForbiddenException("User does not have active access to this school.");
        }
      }
    }

    return db.$transaction(async (tx) => {
      // 1. Acquire row-level lock on the target invoice to serialize concurrent reconciliation attempts
      const [lockedRow] = await tx.$queryRaw<any[]>`
        SELECT id FROM "fin_invoices" WHERE id = ${invoiceId} FOR UPDATE
      `;
      if (!lockedRow) {
        throw new NotFoundException(`Invoice ${invoiceId} not found.`);
      }

      const invoice = await tx.finInvoice.findUnique({
        where: { id: invoiceId },
        include: {
          items: true,
          itemAllocations: true,
          itemRefunds: true,
          allocations: true,
        },
      });

      if (!invoice) {
        throw new NotFoundException(`Invoice ${invoiceId} not found.`);
      }
      if (invoice.schoolId !== schoolId) {
        throw new BadRequestException("Invoice does not belong to authorized school.");
      }
      if (invoice.historicalAllocationStatus === "RECONCILED_HISTORICAL") {
        throw new BadRequestException("Invoice has already been historically reconciled.");
      }

      // Calculate unitemized historical amount
      const totalPriorPaid = Number(invoice.paidAmount || 0);
      const totalItemAllocated = (invoice.itemAllocations || []).reduce(
        (sum, a) => sum + Number(a.allocatedAmount),
        0
      );
      const totalItemRefunded = ((invoice as any).itemRefunds || [])
        .filter((r: any) => !r.status || r.status === "COMPLETED")
        .reduce((sum: number, r: any): number => sum + Number(r.refundedAmount), 0);
      const netItemAllocated = Math.max(0, totalItemAllocated - totalItemRefunded);
      const unitemizedLegacyPaid = Math.max(0, totalPriorPaid - netItemAllocated);

      if (unitemizedLegacyPaid <= 0) {
        throw new BadRequestException("Invoice has no unitemized historical payments to reconcile.");
      }

      // Build existing item allocation and refund maps for per-item remaining balance verification
      const seenItemIds = new Set<string>();
      const itemAllocatedMap = new Map<string, number>();
      for (const a of invoice.itemAllocations || []) {
        const cur = itemAllocatedMap.get(a.invoiceItemId) || 0;
        itemAllocatedMap.set(a.invoiceItemId, cur + Number(a.allocatedAmount));
      }
      const itemRefundedMap = new Map<string, number>();
      for (const r of (invoice as any).itemRefunds || []) {
        if (!r.status || r.status === "COMPLETED") {
          const cur = itemRefundedMap.get(r.invoiceItemId) || 0;
          itemRefundedMap.set(r.invoiceItemId, cur + Number(r.refundedAmount));
        }
      }

      let requestedTotal = 0;
      for (const req of dto.allocations) {
        // SEC4611-LOW-01: Disallow duplicate item IDs in allocation request
        if (seenItemIds.has(req.invoiceItemId)) {
          throw new BadRequestException(
            `Duplicate allocation for invoice item ${req.invoiceItemId} is not permitted.`
          );
        }
        seenItemIds.add(req.invoiceItemId);

        const item = invoice.items.find((it) => it.id === req.invoiceItemId);
        if (!item) {
          throw new BadRequestException(`Invoice item ${req.invoiceItemId} does not belong to invoice ${invoice.invoiceNumber}.`);
        }
        const amt = Number(Number(req.amount).toFixed(2));
        if (amt <= 0) {
          throw new BadRequestException(`Allocation amount for item ${item.name} must be positive.`);
        }

        const priorItemAlloc = itemAllocatedMap.get(item.id) || 0;
        const priorItemRef = itemRefundedMap.get(item.id) || 0;
        const netPriorItemAlloc = Math.max(0, priorItemAlloc - priorItemRef);
        const itemRemainingEligible = Math.max(0, Number(item.subtotalAmount) - netPriorItemAlloc);

        if (amt > itemRemainingEligible + 0.001) {
          throw new BadRequestException(
            `Allocation amount ₦${amt.toFixed(2)} exceeds remaining eligible balance / exceeds item subtotal (₦${itemRemainingEligible.toFixed(2)}) for ${item.name}.`
          );
        }
        requestedTotal = Number((requestedTotal + amt).toFixed(2));
      }

      if (Math.abs(requestedTotal - unitemizedLegacyPaid) > 0.05) {
        throw new BadRequestException(
          `Sum of reconciliation allocations (₦${requestedTotal.toFixed(2)}) must exactly equal unitemized historical paid amount (₦${unitemizedLegacyPaid.toFixed(2)}).`
        );
      }

      // SEC4611-HIGH-01: Resolve or create dedicated parent payment allocation.
      // Never hijack an unrelated past payment for the student via arbitrary findFirst!
      let parentAllocation = invoice.allocations[0];
      let paymentId = parentAllocation?.paymentId;
      if (!parentAllocation) {
        // Deposit into clearing / adjustment account (2020/1200/3010), NEVER cash register 1020!
        const depositAcct =
          (await tx.finAccount.findFirst({
            where: { schoolId, code: { in: ["2020", "1200", "3010"] } },
          })) || (await tx.finAccount.findFirst({ where: { schoolId } }))!;

        const legacyPmt = await tx.finPayment.create({
          data: {
            tenantId: invoice.tenantId,
            schoolId,
            campusId: invoice.campusId,
            studentId: invoice.studentId!,
            paymentNumber: `PMT-HIST-${Date.now().toString().slice(-8)}`,
            channel: FinPaymentChannel.HISTORICAL_ADJUSTMENT,
            settlementStatus: FinPaymentSettlementStatus.CONFIRMED,
            verificationMethod: FinPaymentVerificationMethod.HISTORICAL_RECONCILIATION,
            reconciliationStatus: FinPaymentReconciliationStatus.RECONCILED,
            amount: unitemizedLegacyPaid,
            allocatedAmount: unitemizedLegacyPaid,
            unallocatedAmount: 0,
            currency: "NGN",
            depositedAccountId: depositAcct.id,
            payerName: "Historical Ledger Import",
            receivedById: userId,
            notes: `Historical reconciliation anchor for ${invoice.invoiceNumber}. Reason: ${dto.reason}${dto.evidenceReference ? ' | Ref: ' + dto.evidenceReference : ''}`,
            paymentDate: invoice.issueDate || new Date(),
            confirmedAt: new Date(),
            reconciledAt: new Date(),
            reconciledById: userId,
            reconciliationNotes: dto.reason,
          },
        });
        paymentId = legacyPmt.id;

        parentAllocation = await tx.finPaymentAllocation.create({
          data: {
            tenantId: invoice.tenantId,
            schoolId,
            paymentId,
            invoiceId: invoice.id,
            allocatedAmount: unitemizedLegacyPaid,
            allocatedById: userId,
            notes: `Historical reconciliation anchor for ${invoice.invoiceNumber}`,
          },
        });
      }

      // Persist item allocations
      for (const req of dto.allocations) {
        const item = invoice.items.find((it) => it.id === req.invoiceItemId)!;
        await tx.finPaymentItemAllocation.create({
          data: {
            tenantId: invoice.tenantId,
            schoolId,
            allocationId: parentAllocation.id,
            paymentId: paymentId || parentAllocation.paymentId,
            invoiceId: invoice.id,
            invoiceItemId: item.id,
            category: item.category,
            allocatedAmount: Number(Number(req.amount).toFixed(2)),
          },
        });
      }

      // Record audit entry in fin_historical_invoice_reconciliations
      const recAudit = await tx.finHistoricalInvoiceReconciliation.create({
        data: {
          tenantId: invoice.tenantId,
          schoolId,
          invoiceId: invoice.id,
          reconciledById: userId,
          reason: dto.reason,
          evidenceReference: dto.evidenceReference || null,
          allocationsApplied: dto.allocations as any,
        },
      });

      // Update invoice status
      await tx.finInvoice.update({
        where: { id: invoice.id },
        data: {
          historicalAllocationStatus: "RECONCILED_HISTORICAL",
        },
      });

      return {
        success: true,
        reconciliationId: recAudit.id,
        invoiceId: invoice.id,
        status: "RECONCILED_HISTORICAL",
        reconciledAmount: unitemizedLegacyPaid,
        allocations: dto.allocations,
      };
    });
  }
}
