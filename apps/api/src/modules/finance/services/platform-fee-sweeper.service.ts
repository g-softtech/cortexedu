import {
  Injectable,
  NotFoundException,
  ForbiddenException,
} from "@nestjs/common";
import {
  db,
  Prisma,
  FinAllocationStatus,
  FinPaymentSettlementStatus,
  FinRecoveryAttemptStatus,
  FinSuspenseStatus,
  FinDisputeStatus,
  FinManualRemittanceStatus,
  FinReconciliationCategory,
  FinExceptionSeverity,
  FinExceptionStatus,
} from "@schoolos/database";
import {
  RunSweeperDto,
  QueryReconciliationExceptionsDto,
} from "../dto/platform-fee-reconciliation.dto.js";

export interface SweeperRunResult {
  runAt: Date;
  schoolId: string | null;
  scannedAllocations: number;
  scannedAttempts: number;
  scannedSuspense: number;
  detectedExceptionsCount: number;
  exceptions: any[];
}

@Injectable()
export class PlatformFeeSweeperService {
  /**
   * Run the authoritative reconciliation sweeper across all or specific school records.
   * STRICT SAFETY INVARIANTS:
   * - Does NOT mutate uncertain transactions to failed.
   * - A 404 or timeout never releases an unresolved attempt mutex.
   * - Safe to run repeatedly; idempotent on exception references.
   */
  async runSweeper(
    actorId: string,
    dto?: RunSweeperDto
  ): Promise<SweeperRunResult> {
    const schoolFilter = dto?.schoolId ? { schoolId: dto.schoolId } : {};
    const thresholdMinutes = dto?.staleMinutesThreshold || 40;
    const staleDate = new Date(Date.now() - thresholdMinutes * 60 * 1000);
    const dayAgoDate = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const twoDaysAgoDate = new Date(Date.now() - 48 * 60 * 60 * 1000);

    const detectedExceptions: any[] = [];

    // =========================================================================
    // 1. STALE PROVIDER TRANSACTIONS (PENDING / DISPATCHED BEYOND LIFECYCLE)
    // =========================================================================
    const staleAllocations = await db.finPlatformFeeAllocation.findMany({
      where: {
        ...schoolFilter,
        status: {
          in: [
            FinAllocationStatus.PROVIDER_DISPATCHED,
            FinAllocationStatus.OUTCOME_PENDING,
            FinAllocationStatus.OUTCOME_UNKNOWN,
          ],
        },
        createdAt: { lt: staleDate },
      },
    });

    for (const alloc of staleAllocations) {
      const excRef = `EXC-STALE-ALLOC-${alloc.id}`;
      const exception = await this.recordExceptionSafely({
        tenantId: alloc.tenantId,
        schoolId: alloc.schoolId,
        exceptionReference: excRef,
        category: FinReconciliationCategory.STALE_PENDING_TRANSACTION,
        severity: FinExceptionSeverity.HIGH,
        entityType: "ALLOCATION",
        entityId: alloc.id,
        providerReference: alloc.providerReference,
        expectedAmount: Number(alloc.allocatedAmount),
        details: `Allocation ${alloc.clientReference} has been in '${alloc.status}' for more than ${thresholdMinutes} minutes. Requires verification or human investigation. Never auto-fail.`,
        detectionEvidence: {
          allocationStatus: alloc.status,
          createdAt: alloc.createdAt,
          channel: alloc.channel,
        },
      });
      detectedExceptions.push(exception);
    }

    // =========================================================================
    // 2. UNSETTLED PROVIDER SUCCESS (SUCCESS BUT SETTLEMENT PENDING > 24H)
    // =========================================================================
    const unsettledSuccesses = await db.finPlatformFeeAllocation.findMany({
      where: {
        ...schoolFilter,
        status: FinAllocationStatus.TRANSACTION_SUCCEEDED,
        settlementStatus: FinPaymentSettlementStatus.INITIATED,
        createdAt: { lt: dayAgoDate },
      },
    });

    for (const alloc of unsettledSuccesses) {
      const excRef = `EXC-UNSETTLED-${alloc.id}`;
      const exception = await this.recordExceptionSafely({
        tenantId: alloc.tenantId,
        schoolId: alloc.schoolId,
        exceptionReference: excRef,
        category: FinReconciliationCategory.UNSETTLED_PROVIDER_SUCCESS,
        severity: FinExceptionSeverity.MEDIUM,
        entityType: "ALLOCATION",
        entityId: alloc.id,
        providerReference: alloc.providerReference,
        expectedAmount: Number(alloc.allocatedAmount),
        details: `Allocation ${alloc.clientReference} succeeded at provider but bank settlement has remained INITIATED for > 24h. Awaiting provider remittance batch clearance.`,
        detectionEvidence: {
          settlementStatus: alloc.settlementStatus,
          providerReference: alloc.providerReference,
        },
      });
      detectedExceptions.push(exception);
    }

    // =========================================================================
    // 3. UNRESOLVED RECOVERY ATTEMPTS (UNRESOLVED / PREPARED > 60 MIN)
    // =========================================================================
    const hourAgoDate = new Date(Date.now() - 60 * 60 * 1000);
    const unresolvedAttempts = await db.finPlatformFeeRecoveryAttempt.findMany({
      where: {
        ...schoolFilter,
        status: {
          in: [
            FinRecoveryAttemptStatus.UNRESOLVED,
            FinRecoveryAttemptStatus.DISPATCH_PREPARED,
            FinRecoveryAttemptStatus.DISPATCHED_SIMULATED,
          ],
        },
        createdAt: { lt: hourAgoDate },
      },
    });

    for (const attempt of unresolvedAttempts) {
      const excRef = `EXC-UNRESOLVED-ATT-${attempt.id}`;
      const exception = await this.recordExceptionSafely({
        tenantId: attempt.tenantId,
        schoolId: attempt.schoolId,
        exceptionReference: excRef,
        category: FinReconciliationCategory.UNRESOLVED_RECOVERY_ATTEMPT,
        severity: FinExceptionSeverity.HIGH,
        entityType: "ATTEMPT",
        entityId: attempt.id,
        providerReference: attempt.providerReference,
        expectedAmount: Number(attempt.requestedAmount),
        details: `Recovery attempt '${attempt.attemptReference}' in status '${attempt.status}' is holding an unresolved lock. Requires authorized investigation or reconciliation sweep.`,
        detectionEvidence: {
          attemptReference: attempt.attemptReference,
          status: attempt.status,
          rejectionReason: attempt.rejectionReason,
        },
      });
      detectedExceptions.push(exception);
    }

    // =========================================================================
    // 4. SUSPENSE BALANCES AWAITING INVESTIGATION (> 48H)
    // =========================================================================
    const staleSuspense = await db.finPlatformFeeSuspenseEntry.findMany({
      where: {
        ...schoolFilter,
        status: FinSuspenseStatus.OPEN_PENDING_INVESTIGATION,
        createdAt: { lt: twoDaysAgoDate },
      },
    });

    for (const susp of staleSuspense) {
      const excRef = `EXC-SUSP-SLA-${susp.id}`;
      const exception = await this.recordExceptionSafely({
        tenantId: susp.tenantId,
        schoolId: susp.schoolId,
        exceptionReference: excRef,
        category: FinReconciliationCategory.SUSPENSE_AWAITING_REVIEW,
        severity: FinExceptionSeverity.MEDIUM,
        entityType: "SUSPENSE",
        entityId: susp.id,
        providerReference: susp.providerReference,
        expectedAmount: Number(susp.amount),
        details: `Open suspense balance ₦${susp.amount} (${susp.suspenseReference}) has remained uninvestigated for > 48 hours. Requires Platform Operator resolution (Refund or Reallocate).`,
        detectionEvidence: {
          suspenseReference: susp.suspenseReference,
          reason: susp.reason,
          amount: susp.amount,
        },
      });
      detectedExceptions.push(exception);
    }

    // =========================================================================
    // 5. UNRECORDED / DISCREPANT REVERSALS CHECK
    // =========================================================================
    const reversedAllocationsWithoutComp = await db.finPlatformFeeAllocation.findMany({
      where: {
        ...schoolFilter,
        status: FinAllocationStatus.REVERSED,
        compensatingAllocationId: null,
      },
    });

    for (const alloc of reversedAllocationsWithoutComp) {
      const excRef = `EXC-REVERSAL-UNLINKED-${alloc.id}`;
      const exception = await this.recordExceptionSafely({
        tenantId: alloc.tenantId,
        schoolId: alloc.schoolId,
        exceptionReference: excRef,
        category: FinReconciliationCategory.UNRECORDED_REVERSAL,
        severity: FinExceptionSeverity.CRITICAL,
        entityType: "ALLOCATION",
        entityId: alloc.id,
        providerReference: alloc.providerReference,
        expectedAmount: Number(alloc.allocatedAmount),
        details: `Allocation ${alloc.clientReference} is marked REVERSED but has no linked compensating allocation in the subledger. Potential double-counting or ledger inconsistency.`,
      });
      detectedExceptions.push(exception);
    }

    return {
      runAt: new Date(),
      schoolId: dto?.schoolId || null,
      scannedAllocations: staleAllocations.length + unsettledSuccesses.length,
      scannedAttempts: unresolvedAttempts.length,
      scannedSuspense: staleSuspense.length,
      detectedExceptionsCount: detectedExceptions.length,
      exceptions: detectedExceptions,
    };
  }

  /**
   * Idempotent exception recorder: prevents duplicate exceptions on the same entity/category.
   */
  private async recordExceptionSafely(data: {
    tenantId?: string | null;
    schoolId?: string | null;
    exceptionReference: string;
    category: FinReconciliationCategory;
    severity: FinExceptionSeverity;
    entityType: string;
    entityId: string;
    providerReference?: string | null;
    expectedAmount?: number | null;
    details: string;
    detectionEvidence?: any;
  }) {
    const existing = await db.finReconciliationException.findUnique({
      where: { exceptionReference: data.exceptionReference },
    });

    if (existing) {
      return existing;
    }

    return db.finReconciliationException.create({
      data: {
        tenantId: data.tenantId || null,
        schoolId: data.schoolId || null,
        exceptionReference: data.exceptionReference,
        category: data.category,
        severity: data.severity,
        entityType: data.entityType,
        entityId: data.entityId,
        providerReference: data.providerReference || null,
        expectedAmount: data.expectedAmount ? data.expectedAmount : undefined,
        details: data.details,
        detectionEvidence: data.detectionEvidence || undefined,
        status: FinExceptionStatus.ROUTED_TO_INVESTIGATION,
      },
    });
  }

  /**
   * Query detected reconciliation exceptions.
   */
  async getExceptions(schoolId?: string, query?: QueryReconciliationExceptionsDto) {
    const where: Prisma.FinReconciliationExceptionWhereInput = {};
    if (schoolId) where.schoolId = schoolId;
    if (query?.category) where.category = query.category;
    if (query?.severity) where.severity = query.severity;
    if (query?.status) where.status = query.status;

    const limit = query?.limit ? parseInt(query.limit, 10) : 50;
    const offset = query?.offset ? parseInt(query.offset, 10) : 0;

    const [total, exceptions] = await Promise.all([
      db.finReconciliationException.count({ where }),
      db.finReconciliationException.findMany({
        where,
        orderBy: { createdAt: "desc" },
        take: limit,
        skip: offset,
      }),
    ]);

    return { total, limit, offset, exceptions };
  }

  /**
   * Resolve an exception manually after investigation.
   */
  async resolveException(
    actorId: string,
    exceptionId: string,
    actionTaken: string
  ) {
    const exception = await db.finReconciliationException.findUnique({
      where: { id: exceptionId },
    });

    if (!exception) {
      throw new NotFoundException(`Reconciliation exception ${exceptionId} not found.`);
    }

    return db.finReconciliationException.update({
      where: { id: exceptionId },
      data: {
        status: FinExceptionStatus.RESOLVED_MANUAL,
        actionTaken,
        resolvedAt: new Date(),
        resolvedBy: actorId,
      },
    });
  }

  /**
   * Authoritative operational reconciliation summary for dashboard.
   */
  async getOperationalReconciliationSummary(schoolId?: string) {
    const schoolFilter = schoolId ? { schoolId } : {};

    const [
      suspenseEntries,
      openDisputes,
      pendingRemittances,
      openExceptions,
    ] = await Promise.all([
      db.finPlatformFeeSuspenseEntry.findMany({
        where: { ...schoolFilter, status: FinSuspenseStatus.OPEN_PENDING_INVESTIGATION },
      }),
      db.finPlatformFeeDispute.findMany({
        where: { ...schoolFilter, status: { in: [FinDisputeStatus.OPEN_UNDER_REVIEW, FinDisputeStatus.EVIDENCE_SUBMITTED] } },
      }),
      db.finManualRemittanceClaim.findMany({
        where: { ...schoolFilter, status: FinManualRemittanceStatus.PENDING_VERIFICATION },
      }),
      db.finReconciliationException.findMany({
        where: { ...schoolFilter, status: { in: [FinExceptionStatus.OPEN_DETECTED, FinExceptionStatus.ROUTED_TO_INVESTIGATION] } },
      }),
    ]);

    const totalSuspenseAmount = suspenseEntries.reduce((sum, s) => sum + Number(s.amount), 0);
    const totalDisputedAmount = openDisputes.reduce((sum, d) => sum + Number(d.disputedAmount), 0);
    const totalPendingRemittanceAmount = pendingRemittances.reduce((sum, r) => sum + Number(r.claimedAmount), 0);

    return {
      schoolId: schoolId || null,
      openSuspenseCount: suspenseEntries.length,
      totalSuspenseAmount: Math.round(totalSuspenseAmount * 100) / 100,
      openDisputesCount: openDisputes.length,
      totalDisputedAmount: Math.round(totalDisputedAmount * 100) / 100,
      pendingRemittancesCount: pendingRemittances.length,
      totalPendingRemittanceAmount: Math.round(totalPendingRemittanceAmount * 100) / 100,
      unresolvedExceptionsCount: openExceptions.length,
      criticalExceptionsCount: openExceptions.filter((e) => e.severity === FinExceptionSeverity.CRITICAL).length,
    };
  }
}
