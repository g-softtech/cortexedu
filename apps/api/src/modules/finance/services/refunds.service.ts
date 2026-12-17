import {
  Injectable,
  BadRequestException,
  NotFoundException,
  ForbiddenException,
  ConflictException,
} from "@nestjs/common";
import {
  db,
  Prisma,
  PlatformRole,
  FinRefundStatus,
  FinInvoiceStatus,
  FinJournalSourceType,
  FinWalletStatus,
  FinWalletTransactionType,
  FinWalletTransactionDirection,
  FinWalletTransactionStatus,
  FinPaymentChannel,
  FinFeeCategory,
  FinPlatformFeeStatus,
} from "@schoolos/database";
import { GeneralLedgerService } from "./general-ledger.service.js";
import { SequenceService } from "./sequence.service.js";
import { RefundsRepository } from "../repositories/refunds.repository.js";
import {
  RequestRefundDto,
  ApproveRefundDto,
  RejectRefundDto,
  DisburseRefundDto,
  QueryRefundsDto,
} from "../dto/refund-credit-note.dto.js";

const AUTHORITY_RANK: Record<string, number> = {
  SUPER_ADMIN: 4,
  TENANT_ADMIN: 3,
  SCHOOL_ADMIN: 2,
  BURSAR: 1,
  ACCOUNTANT: 1,
};

export function getFinanceAuthorityRank(roleCodes: string[] = []): number {
  let maxRank = 0;
  for (const code of roleCodes) {
    const rank = AUTHORITY_RANK[code] || 0;
    if (rank > maxRank) maxRank = rank;
  }
  return maxRank;
}

export function assertRefundMakerCheckerPolicy(params: {
  callerUserId: string;
  callerRoleCodes: string[];
  makerUserId: string;
  makerRoleCodes: string[];
  action: "approve" | "reject";
}) {
  const { callerUserId, callerRoleCodes, makerUserId, makerRoleCodes, action } = params;

  if (makerUserId && callerUserId === makerUserId) {
    throw new ForbiddenException(
      `Maker-Checker violation: You cannot ${action} a refund request you initiated.`
    );
  }

  const callerRank = getFinanceAuthorityRank(callerRoleCodes);
  if (callerRank < 2) {
    throw new ForbiddenException(
      `Checker authorization denied: Bursar and Accountant roles may initiate refunds but cannot ${action} them.`
    );
  }

  const makerRank = getFinanceAuthorityRank(makerRoleCodes);
  if (makerRank >= 2 && makerRank < 4 && callerRank <= makerRank) {
    throw new ForbiddenException(
      `Maker-Checker hierarchy violation: A refund initiated by a ${
        makerRank === 3 ? "TENANT_ADMIN" : "SCHOOL_ADMIN"
      } requires a higher-authority administrator to ${action}.`
    );
  }
}

@Injectable()
export class RefundsService {
  constructor(
    private readonly refundsRepo: RefundsRepository,
    private readonly glService: GeneralLedgerService,
    private readonly sequenceService: SequenceService
  ) {}

  /**
   * Request / Initiate a refund against a confirmed payment.
   */
  async requestRefund(userId: string, dto: RequestRefundDto) {
    const auth = await this.glService.authorizeFinanceAccess(userId, dto.schoolId);

    const effectiveCampusId = auth.isCampusRestricted
      ? (auth.authorizedCampusId || undefined)
      : dto.campusId;

    return db.$transaction(async (tx) => {
      // 1. Lock and validate payment
      const payment = await this.refundsRepo.lockPaymentForRefund(dto.paymentId, tx);
      if (!payment) {
        throw new NotFoundException(`Payment ${dto.paymentId} not found.`);
      }

      if (payment.tenantId !== auth.tenantId || payment.schoolId !== auth.schoolId) {
        throw new ForbiddenException("Payment belongs to a different school or tenant.");
      }

      if (auth.isCampusRestricted && payment.campusId && payment.campusId !== auth.authorizedCampusId) {
        throw new ForbiddenException("Access denied: Payment belongs to a different campus.");
      }

      if (payment.settlementStatus !== "CONFIRMED") {
        throw new BadRequestException("Cannot initiate refund on unconfirmed payment.");
      }

      const refundAmount = Number(dto.amount);
      if (refundAmount <= 0) {
        throw new BadRequestException("Refund amount must be greater than zero.");
      }

      // 2. Validate Invoice Allocation if invoice-targeted
      if (dto.invoiceId) {
        const invoice = await this.refundsRepo.lockInvoiceForRefund(dto.invoiceId, tx);
        if (!invoice) {
          throw new NotFoundException(`Invoice ${dto.invoiceId} not found.`);
        }

        if (invoice.tenantId !== auth.tenantId || invoice.schoolId !== auth.schoolId) {
          throw new ForbiddenException("Invoice belongs to a different school or tenant.");
        }

        if (payment.studentId && invoice.studentId !== payment.studentId) {
          throw new BadRequestException("Invoice student does not match payment student.");
        }

        // Check allocation from this payment to this invoice
        const allocations = await tx.finPaymentAllocation.findMany({
          where: {
            paymentId: payment.id,
            invoiceId: invoice.id,
          },
        });

        const totalAllocatedToInv = allocations.reduce(
          (sum, a) => sum + Number(a.allocatedAmount),
          0
        );

        if (totalAllocatedToInv <= 0) {
          throw new BadRequestException(
            `Cannot refund against invoice ${dto.invoiceId}: Payment ${payment.id} has zero allocation to this invoice.`
          );
        }

        // Check active pending/approved refunds on this invoice
        const pendingInvRefunds = await tx.finRefund.findMany({
          where: {
            paymentId: payment.id,
            invoiceId: invoice.id,
            status: { in: [FinRefundStatus.REQUESTED, FinRefundStatus.APPROVED] },
          },
        });

        const pendingInvReserved = pendingInvRefunds.reduce(
          (sum, r) => sum + Number(r.amount),
          0
        );

        const availableInvoiceAllocated = totalAllocatedToInv - pendingInvReserved;
        if (refundAmount > availableInvoiceAllocated) {
          throw new BadRequestException(
            `Refund amount (${refundAmount}) exceeds eligible allocated balance on invoice (${availableInvoiceAllocated}).`
          );
        }
      } else {
        // Refunding unallocated funds: cannot exceed available unallocated funds
        // Pending/approved refunds reserve unallocated funds that have not yet been deducted from unallocatedAmount
        const pendingUnallocRefunds = await tx.finRefund.findMany({
          where: {
            paymentId: payment.id,
            invoiceId: null,
            status: { in: [FinRefundStatus.REQUESTED, FinRefundStatus.APPROVED] },
          },
        });

        const pendingUnallocReserved = pendingUnallocRefunds.reduce(
          (sum, r) => sum + Number(r.amount),
          0
        );

        const availableUnallocated = Number(payment.unallocatedAmount) - pendingUnallocReserved;
        if (refundAmount > availableUnallocated) {
          throw new BadRequestException(
            `Refund amount (${refundAmount}) exceeds available unallocated credit on payment (${availableUnallocated}).`
          );
        }
      }

      // 3. Across entire payment: check active pending refunds against net unrefunded payment
      const pendingPaymentRefunds = await tx.finRefund.findMany({
        where: {
          paymentId: payment.id,
          status: { in: [FinRefundStatus.REQUESTED, FinRefundStatus.APPROVED] },
        },
      });

      const totalPendingPayment = pendingPaymentRefunds.reduce(
        (sum, r) => sum + Number(r.amount),
        0
      );

      const netUnrefundedPayment = Number(payment.amount) - Number(payment.refundedAmount);
      if (totalPendingPayment + refundAmount > netUnrefundedPayment) {
        throw new BadRequestException(
          `Total refund amount (${totalPendingPayment + refundAmount}) would exceed payment net unrefunded amount (${netUnrefundedPayment}).`
        );
      }

      // 4. Generate Monotonic Refund Number via SequenceService
      const currentYear = new Date().getFullYear();
      const refundNumber = await this.sequenceService.nextSequenceNumber(
        auth.tenantId,
        auth.schoolId,
        "RFD",
        currentYear,
        tx
      );

      // 5. Create FinRefund Record
      return this.refundsRepo.createRefund(
        {
          tenantId: auth.tenantId,
          schoolId: auth.schoolId,
          campusId: effectiveCampusId || payment.campusId,
          refundNumber,
          paymentId: payment.id,
          invoiceId: dto.invoiceId || null,
          amount: refundAmount,
          currency: payment.currency || "NGN",
          reason: dto.reason,
          status: FinRefundStatus.REQUESTED,
          requestedById: userId,
          requestedAt: new Date(),
          notes: dto.notes || null,
        },
        tx
      );
    });
  }

  private async resolveUserRoleCodesForTenant(userId: string, tenantId: string): Promise<string[]> {
    const user = await db.user.findUnique({
      where: { id: userId },
      select: {
        platformRole: true,
        tenantMemberships: {
          where: { tenantId },
          include: {
            roleAssignments: {
              include: { role: { select: { code: true } } },
            },
          },
        },
      },
    });
    if (!user) return [];
    const codes = new Set<string>();
    if (user.platformRole === PlatformRole.SUPER_ADMIN) {
      codes.add("SUPER_ADMIN");
    }
    for (const m of user.tenantMemberships || []) {
      for (const ra of m.roleAssignments || []) {
        if (ra.role?.code) codes.add(ra.role.code);
      }
    }
    return Array.from(codes);
  }

  /**
   * Approve a requested refund (Maker-Checker Authorization).
   */
  async approveRefund(userId: string, refundId: string, dto: ApproveRefundDto) {
    const refund = await this.refundsRepo.findRefundById(refundId);
    if (!refund) {
      throw new NotFoundException(`Refund ${refundId} not found.`);
    }

    const auth = await this.glService.authorizeFinanceAccess(userId, refund.schoolId);

    if (auth.isCampusRestricted && refund.campusId && refund.campusId !== auth.authorizedCampusId) {
      throw new ForbiddenException("Access denied: Refund belongs to another campus.");
    }

    const callerRoleCodes = auth.roleCodes?.length ? auth.roleCodes : [auth.role];
    const makerRoleCodes = await this.resolveUserRoleCodesForTenant(
      refund.requestedById,
      auth.tenantId
    );
    assertRefundMakerCheckerPolicy({
      callerUserId: userId,
      callerRoleCodes,
      makerUserId: refund.requestedById,
      makerRoleCodes,
      action: "approve",
    });

    if (refund.status !== FinRefundStatus.REQUESTED) {
      throw new BadRequestException(
        `Cannot approve refund in ${refund.status} status. Only REQUESTED refunds can be approved.`
      );
    }

    return this.refundsRepo.updateRefund(refundId, {
      status: FinRefundStatus.APPROVED,
      approvedById: userId,
      approvedAt: new Date(),
      notes: dto.notes ? `${refund.notes ? refund.notes + ' | ' : ''}${dto.notes}` : refund.notes,
    });
  }

  /**
   * Reject a requested or approved refund.
   */
  async rejectRefund(userId: string, refundId: string, dto: RejectRefundDto) {
    const refund = await this.refundsRepo.findRefundById(refundId);
    if (!refund) {
      throw new NotFoundException(`Refund ${refundId} not found.`);
    }

    const auth = await this.glService.authorizeFinanceAccess(userId, refund.schoolId);

    if (auth.isCampusRestricted && refund.campusId && refund.campusId !== auth.authorizedCampusId) {
      throw new ForbiddenException("Access denied: Refund belongs to another campus.");
    }

    const callerRoleCodes = auth.roleCodes?.length ? auth.roleCodes : [auth.role];
    const makerRoleCodes = await this.resolveUserRoleCodesForTenant(
      refund.requestedById,
      auth.tenantId
    );
    assertRefundMakerCheckerPolicy({
      callerUserId: userId,
      callerRoleCodes,
      makerUserId: refund.requestedById,
      makerRoleCodes,
      action: "reject",
    });

    if (
      refund.status !== FinRefundStatus.REQUESTED &&
      refund.status !== FinRefundStatus.APPROVED
    ) {
      throw new BadRequestException(
        `Cannot reject refund in ${refund.status} status. Only REQUESTED or APPROVED refunds can be rejected.`
      );
    }

    return this.refundsRepo.updateRefund(refundId, {
      status: FinRefundStatus.REJECTED,
      rejectionReason: dto.rejectionReason,
    });
  }

  /**
   * Disburse an approved refund.
   * Adjusts payment and invoice balances, updates status to DISBURSED, and posts balanced GL journal entry.
   */
  async disburseRefund(userId: string, refundId: string, dto: DisburseRefundDto) {
    const initialRefund = await this.refundsRepo.findRefundById(refundId);
    if (!initialRefund) {
      throw new NotFoundException(`Refund ${refundId} not found.`);
    }

    const auth = await this.glService.authorizeFinanceAccess(userId, initialRefund.schoolId);

    if (auth.isCampusRestricted && initialRefund.campusId && initialRefund.campusId !== auth.authorizedCampusId) {
      throw new ForbiddenException("Access denied: Refund belongs to another campus.");
    }

    if (
      initialRefund.status !== FinRefundStatus.APPROVED &&
      initialRefund.status !== FinRefundStatus.REQUESTED
    ) {
      throw new BadRequestException(
        `Cannot disburse refund in ${initialRefund.status} status. Must be APPROVED.`
      );
    }

    return db.$transaction(async (tx) => {
      // 1. Lock refund row
      const refund = await this.refundsRepo.lockRefund(refundId, tx);
      if (!refund || refund.status === FinRefundStatus.DISBURSED) {
        throw new ConflictException("Refund has already been disbursed.");
      }
      if (
        refund.status !== FinRefundStatus.APPROVED &&
        refund.status !== FinRefundStatus.REQUESTED
      ) {
        throw new BadRequestException(
          `Cannot disburse refund in ${refund.status} status. Must be APPROVED.`
        );
      }

      // 2. Lock payment row
      const payment = await this.refundsRepo.lockPaymentForRefund(refund.paymentId, tx);
      if (!payment) {
        throw new NotFoundException(`Payment ${refund.paymentId} not found.`);
      }

      const refundAmount = Number(refund.amount);

      // 3. Resolve Accounts from Chart of Accounts
      const coaList = await tx.finAccount.findMany({
        where: { schoolId: auth.schoolId, isActive: true },
      });
      const coaMap = new Map(coaList.map((a) => [a.code, a]));

      const acctBank = coaMap.get("1010");
      const acctCash = coaMap.get("1020");
      const acctAR = coaMap.get("1200");
      const acctUnapplied = coaMap.get("2020");

      if (!acctBank || !acctCash || !acctAR || !acctUnapplied) {
        throw new BadRequestException(
          "Standard Chart of Accounts (1010, 1020, 1200, 2020) not fully configured for school."
        );
      }

      // Disbursement credit account:
      // - If WALLET: Account 2050 (Family Wallet Stored-Value Liability)
      // - If CASH: Account 1020 (Cash-in-Hand / Cashier Till)
      // - If BANK_TRANSFER / CHEQUE: Account 1010 (School Operating Bank Account)
      let disbursementCreditAccount: any;
      let targetWallet: any = null;
      let originalWalletTx: any = null;

      if (dto.disbursementChannel === "WALLET") {
        let acctWallet = coaMap.get("2050") || undefined;
        if (!acctWallet) {
          const found = await tx.finAccount.findFirst({
            where: { tenantId: auth.tenantId, schoolId: auth.schoolId, code: "2050" },
          });
          if (found) acctWallet = found;
        }
        if (!acctWallet) {
          throw new BadRequestException("Family Wallet Liability account 2050 not configured for school.");
        }
        disbursementCreditAccount = acctWallet;

        // Resolve target wallet: check if payment has an associated wallet spend transaction
        originalWalletTx = await tx.finWalletTransaction.findFirst({
          where: { paymentId: payment.id, type: FinWalletTransactionType.DEBIT_INVOICE_PAYMENT },
        });

        let targetWalletId = originalWalletTx?.walletId;
        if (!targetWalletId && payment.studentId) {
          const studentGuardian = await tx.studentGuardian.findFirst({
            where: { studentId: payment.studentId },
          });
          if (studentGuardian) {
            const familyWallet = await tx.finFamilyWallet.findFirst({
              where: { tenantId: auth.tenantId, schoolId: auth.schoolId, guardianId: studentGuardian.guardianId },
            });
            targetWalletId = familyWallet?.id;
          }
        }

        if (!targetWalletId) {
          throw new BadRequestException("No eligible family wallet found for wallet refund credit.");
        }

        const [lockedWallet] = await tx.$queryRaw<Array<{ id: string; status: FinWalletStatus; balance: string }>>`
          SELECT id, status, balance FROM "fin_family_wallets"
          WHERE id = ${targetWalletId} AND "tenantId" = ${auth.tenantId} AND "schoolId" = ${auth.schoolId}
          FOR UPDATE;
        `;
        if (!lockedWallet) {
          throw new NotFoundException("Family wallet not found for refund credit.");
        }
        if (lockedWallet.status !== FinWalletStatus.ACTIVE) {
          throw new BadRequestException(`Cannot credit refund to wallet in ${lockedWallet.status} status.`);
        }
        targetWallet = lockedWallet;
      } else {
        disbursementCreditAccount = dto.disbursementChannel === "CASH" ? acctCash : acctBank;
      }

      // 4. Resolve Active Accounting Period
      const now = new Date();
      let activePeriod = await tx.finAccountingPeriod.findFirst({
        where: {
          schoolId: auth.schoolId,
          status: "OPEN",
          startDate: { lte: now },
          endDate: { gte: now },
        },
      });

      if (!activePeriod) {
        activePeriod = await tx.finAccountingPeriod.findFirst({
          where: { schoolId: auth.schoolId, status: "OPEN" },
          orderBy: { startDate: "desc" },
        });
      }

      if (!activePeriod) {
        throw new BadRequestException("No OPEN accounting period found for school.");
      }

      // 5. Update Payment and Target Invoice Balances
      let debitAccountId: string;
      let journalDescription: string;

      if (refund.invoiceId) {
        // Refunding allocated funds on an invoice
        const invoice = await this.refundsRepo.lockInvoiceForRefund(refund.invoiceId, tx);
        if (!invoice) {
          throw new NotFoundException(`Target invoice ${refund.invoiceId} not found.`);
        }

        // Adjust payment: allocatedAmount reduces by refundAmount, refundedAmount increases
        const newAllocated = Number(payment.allocatedAmount) - refundAmount;
        const newRefunded = Number(payment.refundedAmount) + refundAmount;

        if (newAllocated < 0) {
          throw new BadRequestException("Refund amount exceeds payment allocated balance.");
        }

        // 1. Adjust invoice: paidAmount reduces by refundAmount, balanceRemaining increases
        const newPaid = Number(invoice.paidAmount) - refundAmount;
        const newBalance = Number(invoice.balanceRemaining) + refundAmount;
        const newStatus =
          newPaid <= 0
            ? FinInvoiceStatus.ISSUED
            : FinInvoiceStatus.PARTIALLY_PAID;

        await tx.finInvoice.update({
          where: { id: invoice.id },
          data: {
            paidAmount: newPaid,
            balanceRemaining: newBalance,
            status: newStatus,
          },
        });

        // 2. Reduce affected payment allocation
        const allocations = await tx.finPaymentAllocation.findMany({
          where: {
            paymentId: payment.id,
            invoiceId: invoice.id,
          },
          orderBy: { createdAt: "desc" },
        });

        let remainingToDeduct = refundAmount;
        for (const alloc of allocations) {
          if (remainingToDeduct <= 0) break;
          const currentAllocAmt = Number(alloc.allocatedAmount);
          const deductAmt = Math.min(currentAllocAmt, remainingToDeduct);
          await tx.finPaymentAllocation.update({
            where: { id: alloc.id },
            data: {
              allocatedAmount: currentAllocAmt - deductAmt,
            },
          });
          remainingToDeduct -= deductAmt;
        }

        // 2b. Record item-level refund allocations in fin_refund_item_allocations
        const itemAllocs = await tx.finPaymentItemAllocation.findMany({
          where: {
            paymentId: payment.id,
            invoiceId: invoice.id,
          },
          orderBy: { createdAt: "desc" },
        });

        const priorRefunds = await tx.finRefundItemAllocation.findMany({
          where: {
            paymentId: payment.id,
            invoiceId: invoice.id,
            status: "COMPLETED",
          },
        });

        const itemRefundedMap = new Map<string, number>();
        for (const pr of priorRefunds) {
          const c = itemRefundedMap.get(pr.invoiceItemId) || 0;
          itemRefundedMap.set(pr.invoiceItemId, c + Number(pr.refundedAmount));
        }

        let refundRemainingToAttribute = refundAmount;

        for (const ia of itemAllocs) {
          if (refundRemainingToAttribute <= 0) break;
          const alreadyRefunded = itemRefundedMap.get(ia.invoiceItemId) || 0;
          const netItemAlloc = Math.max(0, Number(ia.allocatedAmount) - alreadyRefunded);
          if (netItemAlloc <= 0) continue;

          const toRefundOnItem = Math.min(netItemAlloc, refundRemainingToAttribute);
          if (toRefundOnItem > 0) {
            await tx.finRefundItemAllocation.create({
              data: {
                tenantId: auth.tenantId,
                schoolId: auth.schoolId,
                refundId: refund.id,
                paymentId: payment.id,
                invoiceId: invoice.id,
                invoiceItemId: ia.invoiceItemId,
                itemAllocationId: ia.id,
                category: ia.category,
                refundedAmount: toRefundOnItem,
                status: "COMPLETED",
              },
            });

            itemRefundedMap.set(ia.invoiceItemId, alreadyRefunded + toRefundOnItem);
            refundRemainingToAttribute = Number((refundRemainingToAttribute - toRefundOnItem).toFixed(2));
          }
        }

        // 3. Update payment balances
        await tx.finPayment.update({
          where: { id: payment.id },
          data: {
            allocatedAmount: newAllocated,
            refundedAmount: newRefunded,
          },
        });

        // GL Entry: Debit Accounts Receivable (1200), Credit Bank/Cash (1010/1020)
        debitAccountId = acctAR.id;
        journalDescription = `Disbursement of refund ${refund.refundNumber} for invoice ${invoice.invoiceNumber}`;
      } else {
        // Refunding unallocated overpayment funds
        const newUnallocated = Number(payment.unallocatedAmount) - refundAmount;
        const newRefunded = Number(payment.refundedAmount) + refundAmount;

        if (newUnallocated < 0) {
          throw new BadRequestException("Refund amount exceeds payment unallocated balance.");
        }

        await tx.finPayment.update({
          where: { id: payment.id },
          data: {
            unallocatedAmount: newUnallocated,
            refundedAmount: newRefunded,
          },
        });

        // GL Entry: Debit Unapplied Payments Clearing (2020) or Family Wallet Stored-Value Liability (2050)
        if (payment.channel === FinPaymentChannel.WALLET) {
          let acctWallet = coaMap.get("2050") || undefined;
          if (!acctWallet) {
            const found = await tx.finAccount.findFirst({
              where: { tenantId: auth.tenantId, schoolId: auth.schoolId, code: "2050" },
            });
            if (found) acctWallet = found;
          }
          if (!acctWallet) {
            throw new BadRequestException("Family Wallet Liability account 2050 not configured for school.");
          }
          debitAccountId = acctWallet.id;
          journalDescription = `Disbursement of wallet stored-value refund ${refund.refundNumber} for payment ${payment.paymentNumber}`;
        } else {
          debitAccountId = acctUnapplied.id;
          journalDescription = `Disbursement of unapplied credit refund ${refund.refundNumber} for payment ${payment.paymentNumber}`;
        }
      }

      // 6. Post Balanced Double-Entry General Ledger Journal Entry
      const currentYear = now.getFullYear();
      const journalNumber = await this.sequenceService.nextSequenceNumber(
        auth.tenantId,
        auth.schoolId,
        "JRN",
        currentYear,
        tx
      );

      const journalEntry = await tx.finJournalEntry.create({
        data: {
          tenantId: auth.tenantId,
          schoolId: auth.schoolId,
          campusId: refund.campusId || payment.campusId,
          entryNumber: journalNumber,
          sourceType: FinJournalSourceType.REFUND,
          sourceId: refund.id,
          periodId: activePeriod.id,
          entryDate: now,
          description: journalDescription,
          postedByUserId: userId,
          isPosted: true,
          lines: {
            create: [
              {
                tenantId: auth.tenantId,
                schoolId: auth.schoolId,
                accountId: debitAccountId,
                debit: refundAmount,
                credit: 0.0,
                description: `Refund debit line (${refund.refundNumber})`,
              },
              {
                tenantId: auth.tenantId,
                schoolId: auth.schoolId,
                accountId: disbursementCreditAccount.id,
                debit: 0.0,
                credit: refundAmount,
                description: `Refund disbursement credit line (${dto.disbursementChannel})`,
              },
            ],
          },
        },
      });

      // 7. If disbursing to Family Wallet: update wallet balance & record immutable credit transaction
      if (targetWallet) {
        const balBefore = Number(targetWallet.balance);
        const balAfter = Number((balBefore + refundAmount).toFixed(2));

        await tx.finFamilyWallet.update({
          where: { id: targetWallet.id },
          data: { balance: balAfter },
        });

        const transactionNumber = await this.sequenceService.nextSequenceNumber(
          auth.tenantId,
          auth.schoolId,
          "WTX",
          currentYear,
          tx
        );

        await tx.finWalletTransaction.create({
          data: {
            tenantId: auth.tenantId,
            schoolId: auth.schoolId,
            walletId: targetWallet.id,
            transactionNumber,
            type: FinWalletTransactionType.CREDIT_INVOICE_REFUND,
            direction: FinWalletTransactionDirection.CREDIT,
            status: FinWalletTransactionStatus.COMPLETED,
            amount: refundAmount,
            balanceBefore: balBefore,
            balanceAfter: balAfter,
            channel: FinPaymentChannel.WALLET,
            reference: refund.refundNumber,
            refundId: refund.id,
            paymentId: payment.id,
            invoiceId: refund.invoiceId || null,
            studentId: payment.studentId || null,
            journalEntryId: journalEntry.id,
            reversalOfTransactionId: originalWalletTx?.id || null,
            notes: `Refund credited back to wallet [Refund: ${refund.refundNumber}]`,
            initiatedById: userId,
            verifiedById: userId,
          },
        });
      }

      // 8. Update Refund Record to DISBURSED
      return tx.finRefund.update({
        where: { id: refund.id },
        data: {
          status: FinRefundStatus.DISBURSED,
          disbursedById: userId,
          disbursedAt: now,
          disbursementChannel: dto.disbursementChannel,
          disbursementReference: dto.disbursementReference,
          journalEntryId: journalEntry.id,
          notes: dto.notes ? `${refund.notes ? refund.notes + ' | ' : ''}${dto.notes}` : refund.notes,
        },
        include: {
          payment: {
            include: { student: true },
          },
          invoice: true,
          journalEntry: {
            include: {
              lines: {
                include: { account: true },
              },
            },
          },
          campus: true,
          school: true,
        },
      });
    });
  }

  /**
   * Handle failed refund disbursement (compensating reversal).
   */
  async failRefund(userId: string, refundId: string, notes?: string) {
    const refund = await this.refundsRepo.findRefundById(refundId);
    if (!refund) {
      throw new NotFoundException(`Refund ${refundId} not found.`);
    }

    const auth = await this.glService.authorizeFinanceAccess(userId, refund.schoolId);

    if (refund.status === FinRefundStatus.FAILED) {
      throw new BadRequestException("Refund is already in FAILED status.");
    }

    if (refund.status === FinRefundStatus.REJECTED) {
      throw new BadRequestException("Cannot fail a refund in REJECTED status.");
    }

    if (refund.status === FinRefundStatus.DISBURSED) {
      // Reversal transaction if previously disbursed
      return db.$transaction(async (tx) => {
        const lockedRefund = await this.refundsRepo.lockRefund(refund.id, tx);
        if (!lockedRefund || lockedRefund.status === FinRefundStatus.FAILED) {
          return lockedRefund;
        }

        const payment = await this.refundsRepo.lockPaymentForRefund(refund.paymentId, tx);
        const refundAmount = Number(refund.amount);

        // Reverse payment balances
        if (refund.invoiceId) {
          const invoice = await this.refundsRepo.lockInvoiceForRefund(refund.invoiceId, tx);
          await tx.finPayment.update({
            where: { id: payment.id },
            data: {
              allocatedAmount: Number(payment.allocatedAmount) + refundAmount,
              refundedAmount: Number(payment.refundedAmount) - refundAmount,
            },
          });

          // Restore affected payment allocation
          const allocations = await tx.finPaymentAllocation.findMany({
            where: {
              paymentId: payment.id,
              invoiceId: refund.invoiceId,
            },
            orderBy: { createdAt: "asc" },
          });

          if (allocations.length > 0) {
            await tx.finPaymentAllocation.update({
              where: { id: allocations[0].id },
              data: {
                allocatedAmount: Number(allocations[0].allocatedAmount) + refundAmount,
              },
            });
          }
          if (invoice) {
            await tx.finInvoice.update({
              where: { id: invoice.id },
              data: {
                paidAmount: Number(invoice.paidAmount) + refundAmount,
                balanceRemaining: Number(invoice.balanceRemaining) - refundAmount,
                status: Number(invoice.balanceRemaining) - refundAmount <= 0 ? FinInvoiceStatus.PAID : FinInvoiceStatus.PARTIALLY_PAID,
              },
            });

            // Revert finRefundItemAllocation records non-destructively: preserve audit history!
            await tx.finRefundItemAllocation.updateMany({
              where: { refundId: refund.id },
              data: {
                status: "REVERSED",
                reversedAt: new Date(),
                reversalReason: notes ? `Disbursement failed: ${notes}` : "Disbursement failed",
              },
            });
          }
        } else {
          await tx.finPayment.update({
            where: { id: payment.id },
            data: {
              unallocatedAmount: Number(payment.unallocatedAmount) + refundAmount,
              refundedAmount: Number(payment.refundedAmount) - refundAmount,
            },
          });
        }

        // Post compensating reversal journal entry if journal exists
        if (refund.journalEntryId) {
          await this.glService.reverseJournalEntry(userId, refund.schoolId, refund.journalEntryId, {
            reason: `Disbursement failed reversal for refund ${refund.refundNumber}`,
          });
        }

        return tx.finRefund.update({
          where: { id: refund.id },
          data: {
            status: FinRefundStatus.FAILED,
            notes: notes ? `${refund.notes ? refund.notes + ' | ' : ''}Disbursement failed: ${notes}` : refund.notes,
          },
        });
      });
    }

    return this.refundsRepo.updateRefund(refundId, {
      status: FinRefundStatus.FAILED,
      notes: notes ? `${refund.notes ? refund.notes + ' | ' : ''}Failed: ${notes}` : refund.notes,
    });
  }

  /**
   * Retrieve refund details.
   */
  async getRefund(userId: string, refundId: string) {
    const refund = await this.refundsRepo.findRefundById(refundId);
    if (!refund) {
      throw new NotFoundException(`Refund ${refundId} not found.`);
    }

    const auth = await this.glService.authorizeFinanceAccess(userId, refund.schoolId);

    if (auth.isCampusRestricted && refund.campusId && refund.campusId !== auth.authorizedCampusId) {
      throw new ForbiddenException("Access denied: Refund belongs to another campus.");
    }

    return refund;
  }

  /**
   * List refunds with filters and pagination.
   */
  async listRefunds(userId: string, query: QueryRefundsDto) {
    const auth = await this.glService.authorizeFinanceAccess(userId, query.schoolId);

    const effectiveCampusId = auth.isCampusRestricted
      ? (auth.authorizedCampusId || undefined)
      : query.campusId;

    return this.refundsRepo.findRefunds({
      tenantId: auth.tenantId,
      schoolId: auth.schoolId,
      campusId: effectiveCampusId,
      paymentId: query.paymentId,
      studentId: query.studentId,
      status: query.status,
      search: query.search,
      fromDate: query.fromDate,
      toDate: query.toDate,
      page: query.page,
      limit: query.limit,
    });
  }
}
