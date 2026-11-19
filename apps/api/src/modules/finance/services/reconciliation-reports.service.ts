import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
} from "@nestjs/common";
import {
  db,
  FinPaymentChannel,
  FinPaymentSettlementStatus,
  FinPaymentReconciliationStatus,
  FinNormalBalance,
  FinFeeCategory,
  FinWalletTransactionType,
  FinGatewayTransactionStatus,
  FinPlatformFeeStatus,
} from "@schoolos/database";
import { GeneralLedgerService } from "./general-ledger.service.js";
import { ReconciliationReportsRepository } from "../repositories/reconciliation-reports.repository.js";
import { FinancePdfEngineService } from "./finance-pdf-engine.service.js";
import {
  ReconcilePaymentDto,
  BatchReconcilePaymentsDto,
  QueryDailyCashbookDto,
  QueryDebtorAgingDto,
  QuerySubledgerAuditDto,
  QueryFeeCollectionSummaryDto,
} from "../dto/reconciliation-reports.dto.js";

@Injectable()
export class ReconciliationReportsService {
  constructor(
    private readonly glService: GeneralLedgerService,
    private readonly repo: ReconciliationReportsRepository,
    private readonly pdfEngine: FinancePdfEngineService
  ) {}

  /**
   * Reconcile a single payment record against bank statement or POS settlement
   */
  async reconcilePayment(
    userId: string,
    schoolId: string,
    paymentId: string,
    dto: ReconcilePaymentDto
  ) {
    let targetSchoolId = schoolId;
    if (!targetSchoolId) {
      const p = await db.finPayment.findUnique({ where: { id: paymentId }, select: { schoolId: true } });
      if (p) targetSchoolId = p.schoolId;
    }
    const auth = await this.glService.authorizeFinanceAccess(userId, targetSchoolId);

    const payment = await this.repo.findPaymentById(auth.tenantId, auth.schoolId, paymentId);
    if (!payment) {
      throw new NotFoundException(`Payment ${paymentId} not found.`);
    }

    if (auth.isCampusRestricted && payment.campusId && payment.campusId !== auth.authorizedCampusId) {
      throw new ForbiddenException("Access denied: Payment belongs to another campus.");
    }

    // Only CONFIRMED payments can be reconciled against statements
    if (
      dto.status === FinPaymentReconciliationStatus.RECONCILED &&
      payment.settlementStatus !== FinPaymentSettlementStatus.CONFIRMED
    ) {
      throw new BadRequestException(
        `Cannot reconcile payment in ${payment.settlementStatus} status. Only CONFIRMED payments can be reconciled.`
      );
    }

    if (
      dto.status === FinPaymentReconciliationStatus.DISCREPANCY_FLAGGED &&
      (!dto.notes || dto.notes.trim().length === 0)
    ) {
      throw new BadRequestException(
        "A detailed explanation note is required when flagging a reconciliation discrepancy."
      );
    }

    const reconciledAt =
      dto.status === FinPaymentReconciliationStatus.UNRECONCILED ? null : new Date();
    const reconciledById =
      dto.status === FinPaymentReconciliationStatus.UNRECONCILED ? null : userId;

    let notes = dto.notes || payment.reconciliationNotes;
    if (dto.statementReference) {
      notes = notes ? `${notes} [Statement Ref: ${dto.statementReference}]` : `[Statement Ref: ${dto.statementReference}]`;
    }

    return this.repo.updatePaymentReconciliation(auth.tenantId, auth.schoolId, paymentId, {
      reconciliationStatus: dto.status,
      reconciledAt,
      reconciledById,
      reconciliationNotes: notes,
    });
  }

  /**
   * Batch reconcile confirmed payments (Strict All-or-Nothing Atomic Contract)
   */
  async batchReconcilePayments(
    userId: string,
    schoolId: string,
    dto: BatchReconcilePaymentsDto
  ) {
    // 1. Input payload validation
    if (!dto.paymentIds || dto.paymentIds.length === 0) {
      throw new BadRequestException("Batch reconciliation rejected: No payment IDs provided.");
    }

    const uniqueIds = new Set(dto.paymentIds);
    if (uniqueIds.size !== dto.paymentIds.length) {
      throw new BadRequestException(
        "Batch reconciliation rejected: Duplicate payment IDs detected in submission. Every payment ID in a batch must be distinct."
      );
    }

    if (
      dto.status === FinPaymentReconciliationStatus.DISCREPANCY_FLAGGED &&
      (!dto.notes || dto.notes.trim().length === 0)
    ) {
      throw new BadRequestException(
        "Batch reconciliation rejected: A detailed explanation note is required when flagging reconciliation discrepancies."
      );
    }

    // 2. Authorize Finance Access
    let targetSchoolId = schoolId;
    if (!targetSchoolId && dto.paymentIds?.length > 0) {
      const p = await db.finPayment.findUnique({ where: { id: dto.paymentIds[0] }, select: { schoolId: true } });
      if (p) targetSchoolId = p.schoolId;
    }
    const auth = await this.glService.authorizeFinanceAccess(userId, targetSchoolId);

    // 3. Pre-flight Validation: Fetch and inspect all submitted payments within tenant
    const payments = await this.repo.findPaymentsForBatchValidation(auth.tenantId, dto.paymentIds);

    // 3a. Nonexistent or Foreign Tenant IDs
    const foundIds = new Set(payments.map((p) => p.id));
    const missingIds = dto.paymentIds.filter((id) => !foundIds.has(id));
    if (missingIds.length > 0) {
      throw new NotFoundException(
        `Batch reconciliation rejected: Payment(s) not found or belong to another organization: ${missingIds.join(", ")}`
      );
    }

    // 3b. Cross-School Boundary Enforcement
    const foreignSchool = payments.filter((p) => p.schoolId !== auth.schoolId);
    if (foreignSchool.length > 0) {
      const ids = foreignSchool.map((p) => p.paymentNumber || p.id).join(", ");
      throw new ForbiddenException(
        `Batch reconciliation rejected: Payment(s) belong to another school within the tenant: ${ids}`
      );
    }

    // 3c. Cross-Campus Boundary Enforcement
    if (auth.isCampusRestricted && auth.authorizedCampusId) {
      const foreignCampus = payments.filter((p) => p.campusId && p.campusId !== auth.authorizedCampusId);
      if (foreignCampus.length > 0) {
        const ids = foreignCampus.map((p) => p.paymentNumber || p.id).join(", ");
        throw new ForbiddenException(
          `Batch reconciliation rejected: Payment(s) belong to another campus: ${ids}`
        );
      }
    }

    // 3d. Settlement Status Guard (Only CONFIRMED payments can be reconciled)
    if (dto.status !== FinPaymentReconciliationStatus.UNRECONCILED) {
      const unconfirmed = payments.filter((p) => p.settlementStatus !== FinPaymentSettlementStatus.CONFIRMED);
      if (unconfirmed.length > 0) {
        const details = unconfirmed.map((p) => `${p.paymentNumber || p.id} (${p.settlementStatus})`).join(", ");
        throw new BadRequestException(
          `Batch reconciliation rejected: Only CONFIRMED payments can be reconciled against statements. Unconfirmed payment(s): ${details}`
        );
      }
    }

    const reconciledAt =
      dto.status === FinPaymentReconciliationStatus.UNRECONCILED ? null : new Date();
    const reconciledById =
      dto.status === FinPaymentReconciliationStatus.UNRECONCILED ? null : userId;

    // 4. Transactional Execution with Concurrency Check
    const result = await db.$transaction(async (tx) => {
      const updateResult = await this.repo.batchUpdatePaymentReconciliation(
        auth.tenantId,
        auth.schoolId,
        dto.paymentIds,
        {
          reconciliationStatus: dto.status,
          reconciledAt,
          reconciledById,
          reconciliationNotes: dto.notes ? dto.notes.trim() : null,
        },
        tx
      );

      if (updateResult.count !== dto.paymentIds.length) {
        throw new BadRequestException(
          `Batch reconciliation concurrency conflict: Expected ${dto.paymentIds.length} payments to be updated, but ${updateResult.count} were modified. Transaction rolled back.`
        );
      }

      return updateResult;
    });

    return {
      success: true,
      submittedCount: dto.paymentIds.length,
      reconciledCount: result.count,
      count: result.count,
      status: dto.status,
      paymentIds: dto.paymentIds,
    };
  }

  /**
   * Generate Daily Cashbook & Settlement Reconciliation report
   */
  async getDailyCashbook(userId: string, query: QueryDailyCashbookDto) {
    const auth = await this.glService.authorizeFinanceAccess(userId, query.schoolId);

    const campusId = auth.isCampusRestricted ? auth.authorizedCampusId : query.campusId;

    const startDate = query.startDate ? new Date(query.startDate) : undefined;
    const endDate = query.endDate ? new Date(query.endDate) : undefined;
    if (endDate) {
      endDate.setHours(23, 59, 59, 999);
    }

    const payments = await this.repo.findCashbookPayments(auth.tenantId, auth.schoolId, {
      campusId: campusId ?? undefined,
      startDate,
      endDate,
      channel: query.channel,
      cashierId: query.cashierId,
      reconciliationStatus: query.reconciliationStatus,
    });

    let grossTotal = 0;
    let confirmedTotal = 0;
    let pendingTotal = 0;
    let failedTotal = 0;
    let allocatedTotal = 0;
    let unallocatedTotal = 0;
    let refundedTotal = 0;

    let cashConfirmed = 0;
    let cashRefunded = 0;
    let bankConfirmed = 0;
    let bankRefunded = 0;
    let historicalAdjustmentConfirmed = 0;

    let reconciledCount = 0;
    let reconciledAmount = 0;
    let unreconciledCount = 0;
    let unreconciledAmount = 0;
    let discrepancyCount = 0;
    let discrepancyAmount = 0;

    const channelMap: Record<string, { count: number; total: number; confirmed: number }> = {
      CASH: { count: 0, total: 0, confirmed: 0 },
      BANK_TRANSFER: { count: 0, total: 0, confirmed: 0 },
      POS: { count: 0, total: 0, confirmed: 0 },
      ONLINE: { count: 0, total: 0, confirmed: 0 },
      WALLET: { count: 0, total: 0, confirmed: 0 },
      HISTORICAL_ADJUSTMENT: { count: 0, total: 0, confirmed: 0 },
    };

    const records = payments.map((p: any) => {
      const amount = Number(p.amount);
      const allocated = Number(p.allocatedAmount);
      const unallocated = Number(p.unallocatedAmount);
      const refunded = Number(p.refundedAmount);

      grossTotal += amount;
      allocatedTotal += allocated;
      unallocatedTotal += unallocated;
      refundedTotal += refunded;

      if (channelMap[p.channel]) {
        channelMap[p.channel].count += 1;
        channelMap[p.channel].total += amount;
      }

      if (p.settlementStatus === FinPaymentSettlementStatus.CONFIRMED) {
        confirmedTotal += amount;
        if (channelMap[p.channel]) {
          channelMap[p.channel].confirmed += amount;
        }

        if (p.channel === FinPaymentChannel.CASH) {
          cashConfirmed += amount;
          cashRefunded += refunded;
        } else if (p.channel === FinPaymentChannel.HISTORICAL_ADJUSTMENT) {
          // SEC4611-MED-01: Isolate historical reconciliation anchors from liquid bank and cash collections
          historicalAdjustmentConfirmed += amount;
        } else {
          bankConfirmed += amount;
          bankRefunded += refunded;
        }

        if (p.reconciliationStatus === FinPaymentReconciliationStatus.RECONCILED) {
          reconciledCount += 1;
          reconciledAmount += amount;
        } else if (p.reconciliationStatus === FinPaymentReconciliationStatus.DISCREPANCY_FLAGGED) {
          discrepancyCount += 1;
          discrepancyAmount += amount;
        } else {
          unreconciledCount += 1;
          unreconciledAmount += amount;
        }
      } else if (p.settlementStatus === FinPaymentSettlementStatus.PENDING_CLEARANCE) {
        pendingTotal += amount;
      } else if (p.settlementStatus === FinPaymentSettlementStatus.FAILED) {
        failedTotal += amount;
      }

      return {
        id: p.id,
        paymentNumber: p.paymentNumber,
        channel: p.channel,
        settlementStatus: p.settlementStatus,
        reconciliationStatus: p.reconciliationStatus,
        reconciliationNotes: p.reconciliationNotes,
        reconciledAt: p.reconciledAt,
        amount,
        allocatedAmount: allocated,
        unallocatedAmount: unallocated,
        refundedAmount: refunded,
        netActiveAmount: amount - refunded,
        currency: p.currency,
        payerName: p.payerName,
        transactionReference: p.transactionReference,
        paymentDate: p.paymentDate,
        student: p.student,
        campus: p.campus,
        depositedAccount: p.depositedAccount,
        receipt: p.receipts[0] || null,
        allocationsCount: p.allocations.length,
        refundsCount: p.refunds.length,
      };
    });

    return {
      schoolId: auth.schoolId,
      campusId: campusId || null,
      filters: {
        startDate: query.startDate || null,
        endDate: query.endDate || null,
        channel: query.channel || null,
        cashierId: query.cashierId || null,
        reconciliationStatus: query.reconciliationStatus || null,
      },
      summary: {
        totalRecords: payments.length,
        grossTotal,
        confirmedTotal,
        pendingTotal,
        failedTotal,
        allocatedTotal,
        unallocatedTotal,
        refundedTotal,
        netCashInTill: cashConfirmed - cashRefunded,
        netBankInflow: bankConfirmed - bankRefunded,
        historicalAdjustmentTotal: historicalAdjustmentConfirmed,
        channelBreakdown: channelMap,
        reconciliation: {
          reconciledCount,
          reconciledAmount,
          unreconciledCount,
          unreconciledAmount,
          discrepancyCount,
          discrepancyAmount,
          reconciliationRate:
            confirmedTotal > 0
              ? Number(((reconciledAmount / confirmedTotal) * 100).toFixed(2))
              : 0,
        },
      },
      records,
    };
  }

  /**
   * Generate Debtor Aging & Receivables Analysis report
   */
  async getDebtorAging(userId: string, query: QueryDebtorAgingDto) {
    const auth = await this.glService.authorizeFinanceAccess(userId, query.schoolId);

    const campusId = auth.isCampusRestricted ? auth.authorizedCampusId : query.campusId;
    const asOfDate = query.asOfDate ? new Date(query.asOfDate) : new Date();

    const invoices = await this.repo.findDebtorInvoices(auth.tenantId, auth.schoolId, {
      campusId: campusId ?? undefined,
      classArmId: query.classArmId,
      search: query.search,
    });

    // Buckets aggregation per student
    interface StudentDebtorEntry {
      studentId: string;
      studentNumber: string;
      studentName: string;
      className: string;
      campusName: string;
      openInvoiceCount: number;
      totalInvoiced: number;
      totalPaid: number;
      totalCredited: number;
      balanceRemaining: number;
      current: number; // 0-30 days overdue or not due yet
      days31To60: number; // 31-60 days
      days61To90: number; // 61-90 days
      days91Plus: number; // 91+ days
      oldestDueDate: Date;
      maxOverdueDays: number;
      invoices: Array<{
        id: string;
        invoiceNumber: string;
        dueDate: Date;
        totalAmount: number;
        paidAmount: number;
        balanceRemaining: number;
        overdueDays: number;
        bucket: "CURRENT" | "DAYS_31_60" | "DAYS_61_90" | "DAYS_91_PLUS";
      }>;
    }

    const debtorMap = new Map<string, StudentDebtorEntry>();

    let totalReceivables = 0;
    let grandCurrent = 0;
    let grand31To60 = 0;
    let grand61To90 = 0;
    let grand91Plus = 0;

    for (const inv of invoices) {
      const balance = Number(inv.balanceRemaining);
      if (balance <= 0) continue;

      const dueDate = new Date(inv.dueDate);
      const diffTime = asOfDate.getTime() - dueDate.getTime();
      const overdueDays = Math.max(0, Math.floor(diffTime / (1000 * 60 * 60 * 24)));

      let bucket: "CURRENT" | "DAYS_31_60" | "DAYS_61_90" | "DAYS_91_PLUS";
      if (overdueDays <= 30) {
        bucket = "CURRENT";
        grandCurrent += balance;
      } else if (overdueDays <= 60) {
        bucket = "DAYS_31_60";
        grand31To60 += balance;
      } else if (overdueDays <= 90) {
        bucket = "DAYS_61_90";
        grand61To90 += balance;
      } else {
        bucket = "DAYS_91_PLUS";
        grand91Plus += balance;
      }

      totalReceivables += balance;

      const credits = inv.creditNotes.reduce((acc: number, c: any) => acc + Number(c.amount), 0);

      const studentId = inv.studentId;
      let entry = debtorMap.get(studentId);
      if (!entry) {
        const activeEnrollment = inv.student.enrollments[0];
        const className = activeEnrollment?.classArm
          ? `${activeEnrollment.classArm.class.name} - ${activeEnrollment.classArm.name}`
          : "Unassigned";

        entry = {
          studentId,
          studentNumber: inv.student.studentNumber,
          studentName: `${inv.student.firstName} ${inv.student.lastName}`,
          className,
          campusName: inv.campus?.name || "School-wide",
          openInvoiceCount: 0,
          totalInvoiced: 0,
          totalPaid: 0,
          totalCredited: 0,
          balanceRemaining: 0,
          current: 0,
          days31To60: 0,
          days61To90: 0,
          days91Plus: 0,
          oldestDueDate: dueDate,
          maxOverdueDays: overdueDays,
          invoices: [],
        };
        debtorMap.set(studentId, entry);
      }

      entry.openInvoiceCount += 1;
      entry.totalInvoiced += Number(inv.totalAmount);
      entry.totalPaid += Number(inv.paidAmount);
      entry.totalCredited += credits;
      entry.balanceRemaining += balance;

      if (bucket === "CURRENT") entry.current += balance;
      else if (bucket === "DAYS_31_60") entry.days31To60 += balance;
      else if (bucket === "DAYS_61_90") entry.days61To90 += balance;
      else if (bucket === "DAYS_91_PLUS") entry.days91Plus += balance;

      if (dueDate < entry.oldestDueDate) {
        entry.oldestDueDate = dueDate;
      }
      if (overdueDays > entry.maxOverdueDays) {
        entry.maxOverdueDays = overdueDays;
      }

      entry.invoices.push({
        id: inv.id,
        invoiceNumber: inv.invoiceNumber,
        dueDate,
        totalAmount: Number(inv.totalAmount),
        paidAmount: Number(inv.paidAmount),
        balanceRemaining: balance,
        overdueDays,
        bucket,
      });
    }

    // GL Account 1200 Cross-Reconciliation
    const lines = await this.repo.findPostedJournalLines(auth.tenantId, auth.schoolId, { campusId: campusId ?? undefined });
    let glArDebit = 0;
    let glArCredit = 0;
    for (const l of lines) {
      if (l.account.code === "1200") {
        glArDebit += Number(l.debit);
        glArCredit += Number(l.credit);
      }
    }
    const glArNetBalance = glArDebit - glArCredit;
    const arVariance = Number((totalReceivables - glArNetBalance).toFixed(2));

    const debtors = Array.from(debtorMap.values()).sort(
      (a, b) => b.balanceRemaining - a.balanceRemaining
    );

    return {
      schoolId: auth.schoolId,
      campusId: campusId || null,
      asOfDate,
      summary: {
        totalDebtors: debtors.length,
        totalReceivables: Number(totalReceivables.toFixed(2)),
        agingBuckets: {
          current_0_30: Number(grandCurrent.toFixed(2)),
          days_31_60: Number(grand31To60.toFixed(2)),
          days_61_90: Number(grand61To90.toFixed(2)),
          days_91_plus: Number(grand91Plus.toFixed(2)),
        },
        percentages: {
          current: totalReceivables > 0 ? Number(((grandCurrent / totalReceivables) * 100).toFixed(1)) : 0,
          days_31_60: totalReceivables > 0 ? Number(((grand31To60 / totalReceivables) * 100).toFixed(1)) : 0,
          days_61_90: totalReceivables > 0 ? Number(((grand61To90 / totalReceivables) * 100).toFixed(1)) : 0,
          days_91_plus: totalReceivables > 0 ? Number(((grand91Plus / totalReceivables) * 100).toFixed(1)) : 0,
        },
        glCrossReconciliation: {
          subledgerTotalReceivables: Number(totalReceivables.toFixed(2)),
          glAccount1200Balance: Number(glArNetBalance.toFixed(2)),
          variance: arVariance,
          isMatched: Math.abs(arVariance) < 0.01,
          status: Math.abs(arVariance) < 0.01 ? "MATCHED" : "VARIANCE_DETECTED",
        },
      },
      debtors,
    };
  }

  /**
   * General Ledger Sub-ledger Cross-Reconciliation & Fund Integrity Audit
   */
  async getSubledgerGlAudit(userId: string, query: QuerySubledgerAuditDto) {
    const auth = await this.glService.authorizeFinanceAccess(userId, query.schoolId);
    const campusId = auth.isCampusRestricted ? auth.authorizedCampusId : query.campusId;

    // 1. Audit Accounts Receivable Sub-ledger (Invoices vs Account 1200)
    const invoices = await this.repo.findInvoicesForArAudit(auth.tenantId, auth.schoolId, campusId ?? undefined);
    const subledgerArBalance = invoices.reduce(
      (acc: number, inv: any) => acc + Number(inv.balanceRemaining),
      0
    );

    const journalLines = await this.repo.findPostedJournalLines(auth.tenantId, auth.schoolId, {
      periodId: query.periodId,
      campusId: campusId ?? undefined,
    });

    let glArDebit = 0;
    let glArCredit = 0;
    let glUnappliedDebit = 0;
    let glUnappliedCredit = 0;
    let glWalletDebit = 0;
    let glWalletCredit = 0;
    let glGatewayDebit = 0;
    let glGatewayCredit = 0;
    let glPlatformFeeDebit = 0;
    let glPlatformFeeCredit = 0;
    let grandDebit = 0;
    let grandCredit = 0;

    for (const l of journalLines) {
      const d = Number(l.debit);
      const c = Number(l.credit);
      grandDebit += d;
      grandCredit += c;

      if (l.account.code === "1200") {
        glArDebit += d;
        glArCredit += c;
      } else if (l.account.code === "2020") {
        glUnappliedDebit += d;
        glUnappliedCredit += c;
      } else if (l.account.code === "2050") {
        glWalletDebit += d;
        glWalletCredit += c;
      } else if (l.account.code === "1015") {
        glGatewayDebit += d;
        glGatewayCredit += c;
      } else if (l.account.code === "2060") {
        glPlatformFeeDebit += d;
        glPlatformFeeCredit += c;
      }
    }

    const glArNet = Number((glArDebit - glArCredit).toFixed(2));
    const arVariance = Number((subledgerArBalance - glArNet).toFixed(2));

    // 2. Audit Unapplied Payments Clearing Sub-ledger (Payments vs Account 2020)
    const payments = await this.repo.findPaymentsForConservationAudit(
      auth.tenantId,
      auth.schoolId,
      campusId ?? undefined
    );
    const confirmedPayments = payments.filter(
      (p: any) => p.settlementStatus === FinPaymentSettlementStatus.CONFIRMED
    );
    const subledgerUnallocatedBalance = confirmedPayments.reduce(
      (acc: number, p: any) => acc + Number(p.unallocatedAmount),
      0
    );

    const glUnappliedNet = Number((glUnappliedCredit - glUnappliedDebit).toFixed(2));
    const unappliedVariance = Number((subledgerUnallocatedBalance - glUnappliedNet).toFixed(2));

    // 3. Audit Payment Fund Conservation Invariant
    let conservationViolations = 0;
    const conservationViolationsList: string[] = [];

    for (const p of payments) {
      const amt = Number(p.amount);
      const alloc = Number(p.allocatedAmount);
      const unalloc = Number(p.unallocatedAmount);
      const ref = Number(p.refundedAmount);
      const walletFunded = Number((p as any).walletFundedAmount || 0);
      const sum = Number((alloc + unalloc + ref + walletFunded).toFixed(2));

      if (Math.abs(amt - sum) > 0.01) {
        conservationViolations += 1;
        conservationViolationsList.push(p.paymentNumber);
      }
    }

    // 4. Trial Balance Equality Check
    const trialBalanceDiff = Number(Math.abs(grandDebit - grandCredit).toFixed(2));
    const isTrialBalanceBalanced = trialBalanceDiff < 0.01;

    // 5. Invoice Subtotal vs Items Integrity Check
    let invoiceItemViolations = 0;
    for (const inv of invoices) {
      const subtotal = Number((inv as any).subtotalAmount ?? inv.totalAmount);
      const itemsSum = (inv as any).items.reduce((acc: number, it: any) => acc + Number(it.subtotalAmount), 0);
      if (Math.abs(subtotal - itemsSum) > 0.01) {
        invoiceItemViolations += 1;
      }
    }

    // 6. Payment Allocations Sub-records Match
    let allocationSubrecordViolations = 0;
    for (const p of payments) {
      const allocField = Number(p.allocatedAmount);
      const allocRowsSum = p.allocations.reduce((acc: number, al: any) => acc + Number(al.allocatedAmount), 0);
      if (Math.abs(allocField - allocRowsSum) > 0.01) {
        allocationSubrecordViolations += 1;
      }
    }

    // 7. Audit Family Wallet, Gateway Clearing & Platform Fee Sub-ledgers (Wallets vs 2050, Gateways vs 1015, Platform Fee vs 2060)
    // Wallets, payment gateway clearing and platform commercial fees are institutional school-level accounts.
    // When a campus filter is active, evaluate Accounts 2050, 1015, and 2060 at the school level to preserve
    // institutional parity without duplicating across campuses.
    if (campusId) {
      glWalletDebit = 0;
      glWalletCredit = 0;
      glGatewayDebit = 0;
      glGatewayCredit = 0;
      glPlatformFeeDebit = 0;
      glPlatformFeeCredit = 0;
      const schoolLines = await this.repo.findPostedJournalLines(
        auth.tenantId,
        auth.schoolId,
        { periodId: query.periodId }
      );
      for (const l of schoolLines) {
        if (l.account.code === "2050") {
          glWalletDebit += Number(l.debit);
          glWalletCredit += Number(l.credit);
        } else if (l.account.code === "1015") {
          glGatewayDebit += Number(l.debit);
          glGatewayCredit += Number(l.credit);
        } else if (l.account.code === "2060") {
          glPlatformFeeDebit += Number(l.debit);
          glPlatformFeeCredit += Number(l.credit);
        }
      }
    }

    const activeWallets = await db.finFamilyWallet.findMany({
      where: {
        tenantId: auth.tenantId,
        schoolId: auth.schoolId,
        status: { not: "CLOSED" as any },
      },
    });
    const subledgerWalletBalance = activeWallets.reduce(
      (acc: number, w: any) => acc + Number(w.balance),
      0
    );
    const glWalletNet = Number((glWalletCredit - glWalletDebit).toFixed(2));
    const walletVariance = Number((subledgerWalletBalance - glWalletNet).toFixed(2));

    // 8. Audit Gateway Clearing Subledger (Unsettled Gateway Transactions vs Account 1015)
    const unsettledGatewayTxs = await db.finGatewayTransaction.findMany({
      where: {
        tenantId: auth.tenantId,
        schoolId: auth.schoolId,
        status: FinGatewayTransactionStatus.SUCCESS,
        settledAt: null,
      },
    });
    const subledgerGatewayBalance = unsettledGatewayTxs.reduce(
      (acc: number, t: any) => acc + Number(t.netSchoolAmount),
      0
    );
    const glGatewayNet = Number((glGatewayDebit - glGatewayCredit).toFixed(2));
    const gatewayVariance = Number((subledgerGatewayBalance - glGatewayNet).toFixed(2));

    // 9. Audit SchoolOS Platform Fee Payable Subledger (Assessments vs Account 2060)
    const pendingAssessments = await db.finPlatformFeeAssessment.findMany({
      where: {
        tenantId: auth.tenantId,
        schoolId: auth.schoolId,
        status: { in: [FinPlatformFeeStatus.ASSESSED, FinPlatformFeeStatus.PARTIALLY_RECOVERED] },
      },
    });
    const subledgerPlatformFeeBalance = pendingAssessments.reduce(
      (acc: number, a: any) => acc + Number(a.outstandingAmount),
      0
    );
    const glPlatformFeeNet = Number((glPlatformFeeCredit - glPlatformFeeDebit).toFixed(2));
    const platformFeeVariance = Number((subledgerPlatformFeeBalance - glPlatformFeeNet).toFixed(2));

    const allControlsPassed =
      Math.abs(arVariance) < 0.01 &&
      Math.abs(unappliedVariance) < 0.01 &&
      conservationViolations === 0 &&
      isTrialBalanceBalanced &&
      invoiceItemViolations === 0 &&
      allocationSubrecordViolations === 0 &&
      Math.abs(walletVariance) < 0.01 &&
      Math.abs(gatewayVariance) < 0.01 &&
      Math.abs(platformFeeVariance) < 0.01;

    return {
      schoolId: auth.schoolId,
      campusId: campusId || null,
      periodId: query.periodId || null,
      auditTimestamp: new Date(),
      status: allControlsPassed ? "ALL_CONTROLS_VERIFIED" : "DISCREPANCIES_DETECTED",
      allControlsPassed,
      controls: [
        {
          id: "CTRL_01_AR_SUBLEDGER",
          title: "Accounts Receivable Control (Account 1200)",
          subledgerMetric: "Total Open Invoice Balances",
          subledgerValue: Number(subledgerArBalance.toFixed(2)),
          glAccountCode: "1200",
          glAccountName: "Accounts Receivable",
          glBalance: glArNet,
          variance: arVariance,
          status: Math.abs(arVariance) < 0.01 ? "MATCHED" : "DISCREPANCY_DETECTED",
          description: "Compares the sum of open invoice balances to the net debit balance of GL Account 1200.",
        },
        {
          id: "CTRL_02_UNAPPLIED_CLEARING",
          title: "Unapplied Payments Clearing Control (Account 2020)",
          subledgerMetric: "Total Confirmed Unallocated Credit",
          subledgerValue: Number(subledgerUnallocatedBalance.toFixed(2)),
          glAccountCode: "2020",
          glAccountName: "Unapplied Payments Clearing",
          glBalance: glUnappliedNet,
          variance: unappliedVariance,
          status: Math.abs(unappliedVariance) < 0.01 ? "MATCHED" : "DISCREPANCY_DETECTED",
          description: "Compares customer overpayment credit balances to the net credit balance of GL Account 2020.",
        },
        {
          id: "CTRL_03_FUND_CONSERVATION",
          title: "Payment Conservation Invariant Check",
          totalRecordsAudited: payments.length,
          compliantCount: payments.length - conservationViolations,
          violationCount: conservationViolations,
          violatingReferences: conservationViolationsList,
          status: conservationViolations === 0 ? "MATCHED" : "DISCREPANCY_DETECTED",
          description: "Verifies amount = allocatedAmount + unallocatedAmount + refundedAmount + walletFundedAmount for 100% of payments.",
        },
        {
          id: "CTRL_04_TRIAL_BALANCE",
          title: "General Ledger Trial Balance Equality Check",
          totalDebits: Number(grandDebit.toFixed(2)),
          totalCredits: Number(grandCredit.toFixed(2)),
          variance: trialBalanceDiff,
          status: isTrialBalanceBalanced ? "MATCHED" : "DISCREPANCY_DETECTED",
          description: "Verifies total debits equal total credits across all posted journal entries.",
        },
        {
          id: "CTRL_05_INVOICE_ITEMIZATION",
          title: "Invoice Itemization Integrity Check",
          totalInvoicesAudited: invoices.length,
          compliantCount: invoices.length - invoiceItemViolations,
          violationCount: invoiceItemViolations,
          status: invoiceItemViolations === 0 ? "MATCHED" : "DISCREPANCY_DETECTED",
          description: "Verifies invoice totalAmount equals the exact sum of line items.",
        },
        {
          id: "CTRL_06_ALLOCATION_TRACEABILITY",
          title: "Payment Allocation Sub-record Consistency Check",
          totalPaymentsAudited: payments.length,
          compliantCount: payments.length - allocationSubrecordViolations,
          violationCount: allocationSubrecordViolations,
          status: allocationSubrecordViolations === 0 ? "MATCHED" : "DISCREPANCY_DETECTED",
          description: "Verifies payment allocatedAmount matches the sum of active allocation rows.",
        },
        {
          id: "CTRL_07_FAMILY_WALLET_LIABILITY",
          title: "Family Wallet Stored-Value Liability Control (Account 2050)",
          subledgerMetric: "Total Active Family Wallet Balances",
          subledgerValue: Number(subledgerWalletBalance.toFixed(2)),
          glAccountCode: "2050",
          glAccountName: "Family Wallet Stored-Value Liability",
          glBalance: glWalletNet,
          variance: walletVariance,
          status: Math.abs(walletVariance) < 0.01 ? "MATCHED" : "DISCREPANCY_DETECTED",
          description: "Compares the sum of active family wallet balances to the net credit balance of GL Account 2050.",
        },
        {
          id: "CTRL_08_GATEWAY_CLEARING",
          title: "Payment Gateway Clearing In-Transit Control (Account 1015)",
          subledgerMetric: "Total Unsettled Gateway Collections",
          subledgerValue: Number(subledgerGatewayBalance.toFixed(2)),
          glAccountCode: "1015",
          glAccountName: "Payment Gateway Clearing / In-Transit",
          glBalance: glGatewayNet,
          variance: gatewayVariance,
          status: Math.abs(gatewayVariance) < 0.01 ? "MATCHED" : "DISCREPANCY_DETECTED",
          description: "Compares unsettled gateway collections awaiting bank payout to the net debit balance of GL Account 1015.",
        },
        {
          id: "CTRL_09_PLATFORM_FEE_PAYABLE",
          title: "SchoolOS Platform Fee Obligation Control (Account 2060)",
          subledgerMetric: "Total Unrecovered Platform Fee Assessments",
          subledgerValue: Number(subledgerPlatformFeeBalance.toFixed(2)),
          glAccountCode: "2060",
          glAccountName: "SchoolOS Platform Fee Payable",
          glBalance: glPlatformFeeNet,
          variance: platformFeeVariance,
          status: Math.abs(platformFeeVariance) < 0.01 ? "MATCHED" : "DISCREPANCY_DETECTED",
          description: "Compares unrecovered student platform fee assessments to the net credit balance of GL Account 2060.",
        },
      ],
    };
  }

  /**
   * Generate Fee Revenue Realization & Collection Summary report
   */
  async getFeeCollectionSummary(userId: string, query: QueryFeeCollectionSummaryDto) {
    const auth = await this.glService.authorizeFinanceAccess(userId, query.schoolId);
    const campusId = auth.isCampusRestricted ? auth.authorizedCampusId : query.campusId;

    const invoices = await this.repo.findFeeRealizationData(auth.tenantId, auth.schoolId, {
      campusId: campusId ?? undefined,
      academicYearId: query.academicYearId,
      termId: query.termId,
    });

    const categoryMap: Record<
      string,
      { invoiced: number; credited: number; paid: number; balance: number }
    > = {};

    let totalInvoiced = 0;
    let totalPaid = 0;
    let totalCredited = 0;
    let totalOutstanding = 0;

    for (const inv of invoices) {
      const invTotal = Number(inv.totalAmount);
      const invPaid = Number(inv.paidAmount);
      const invBalance = Number(inv.balanceRemaining);
      const invCredits = inv.creditNotes.reduce((acc: number, c: any) => acc + Number(c.amount), 0);

      totalInvoiced += invTotal;
      totalPaid += invPaid;
      totalCredited += invCredits;
      totalOutstanding += invBalance;

      for (const item of inv.items) {
        const cat = item.category || "OTHER";
        if (!categoryMap[cat]) {
          categoryMap[cat] = { invoiced: 0, credited: 0, paid: 0, balance: 0 };
        }
        categoryMap[cat].invoiced += Number((item as any).subtotalAmount);
      }
    }

    const categories = Object.entries(categoryMap).map(([category, values]) => {
      const pctOfTotal = totalInvoiced > 0 ? (values.invoiced / totalInvoiced) * 100 : 0;
      return {
        category,
        invoicedAmount: Number(values.invoiced.toFixed(2)),
        percentageOfTotalBilled: Number(pctOfTotal.toFixed(1)),
      };
    });

    const netBilled = totalInvoiced - totalCredited;
    const overallCollectionRate =
      netBilled > 0 ? Number(((totalPaid / netBilled) * 100).toFixed(2)) : 0;

    return {
      schoolId: auth.schoolId,
      campusId: campusId || null,
      filters: {
        academicYearId: query.academicYearId || null,
        termId: query.termId || null,
      },
      summary: {
        totalInvoiced: Number(totalInvoiced.toFixed(2)),
        totalCredited: Number(totalCredited.toFixed(2)),
        netBilled: Number(netBilled.toFixed(2)),
        totalCollected: Number(totalPaid.toFixed(2)),
        totalOutstanding: Number(totalOutstanding.toFixed(2)),
        collectionRatePercentage: overallCollectionRate,
      },
      categories,
    };
  }

  async getCashbookPdf(userId: string, query: QueryDailyCashbookDto): Promise<Buffer> {
    const cashbookData = await this.getDailyCashbook(userId, query);
    const school = await db.school.findUnique({
      where: { id: cashbookData.schoolId },
      select: { name: true, code: true },
    });
    return this.pdfEngine.generateCashbookPdf({
      ...cashbookData,
      schoolName: school?.name || 'Springfield Academy',
    });
  }

  async getSubledgerAuditPdf(userId: string, query: QuerySubledgerAuditDto): Promise<Buffer> {
    const auditData = await this.getSubledgerGlAudit(userId, query);
    const school = await db.school.findUnique({
      where: { id: auditData.schoolId },
      select: { name: true, code: true },
    });
    return this.pdfEngine.generateSubledgerAuditPdf({
      ...auditData,
      schoolName: school?.name || 'Springfield Academy',
    });
  }
}
