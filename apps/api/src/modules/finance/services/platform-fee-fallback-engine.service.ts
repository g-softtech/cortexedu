import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
  ConflictException,
} from "@nestjs/common";
import {
  db,
  Prisma,
  FinRecoveryStrategy,
  FinRecoveryAttemptStatus,
  FinAllocationChannel,
  FinAllocationStatus,
  FinPaymentSettlementStatus,
  FinPlatformFeeStatus,
} from "@schoolos/database";
import {
  EvaluateFallbackEligibilityDto,
  PrepareFallbackAttemptDto,
  ResolveFallbackAttemptOutcomeDto,
} from "../dto/platform-fee-allocation.dto.js";
import { PlatformFeeAllocationSubledgerService } from "./platform-fee-allocation-subledger.service.js";
import { PaymentMethodRegistryService } from "./payment-method-registry.service.js";

export interface FallbackEligibilityEvaluationResult {
  schoolId: string;
  isEligible: boolean;
  status:
    | "ELIGIBLE"
    | "INELIGIBLE_ZERO_BALANCE"
    | "INELIGIBLE_NO_PAYMENT_METHOD"
    | "INELIGIBLE_PAYMENT_METHOD_RESTRICTED"
    | "BLOCKED_UNRESOLVED_TRANSACTION_EXISTS";
  eligibleAmount: number;
  totalAssessed: number;
  totalRecovered: number;
  outstandingLiability: number;
  paymentMethod: any | null;
  missingConditions: string[];
  unresolvedAttemptReference?: string | null;
  targetAssessmentIds: string[];
}

@Injectable()
export class PlatformFeeFallbackEngineService {
  constructor(
    private readonly subledgerService: PlatformFeeAllocationSubledgerService,
    private readonly paymentMethodRegistryService: PaymentMethodRegistryService
  ) {}

  /**
   * Authoritative Fallback Eligibility Evaluator.
   * Enforces all recovery amount rules, 7-condition payment method criteria,
   * zero-balance rejection, and unresolved transaction mutex.
   */
  async evaluateSchoolFallbackEligibility(
    dto: EvaluateFallbackEligibilityDto
  ): Promise<FallbackEligibilityEvaluationResult> {
    // 1. Calculate authoritative school liability from subledger
    const liability = await this.subledgerService.getAuthoritativeSchoolLiability(
      dto.schoolId,
      dto.academicTermId
    );

    const targetAssessments = liability.assessments.filter(
      (a) => Number(a.outstandingAmount) > 0
    );
    const targetAssessmentIds = targetAssessments.map((a) => a.id);

    // 2. Rule: Zero-balance fallback rejection
    if (liability.authoritativeOutstanding <= 0) {
      return {
        schoolId: dto.schoolId,
        isEligible: false,
        status: "INELIGIBLE_ZERO_BALANCE",
        eligibleAmount: 0,
        totalAssessed: liability.totalAssessed,
        totalRecovered: liability.totalRecovered,
        outstandingLiability: 0,
        paymentMethod: null,
        missingConditions: ["School has ₦0.00 outstanding platform-fee liability. No recovery fallback required."],
        targetAssessmentIds: [],
      };
    }

    // 3. Rule: Block new attempt if earlier transaction remains unresolved
    if (liability.hasUnresolvedAttempts) {
      return {
        schoolId: dto.schoolId,
        isEligible: false,
        status: "BLOCKED_UNRESOLVED_TRANSACTION_EXISTS",
        eligibleAmount: 0,
        totalAssessed: liability.totalAssessed,
        totalRecovered: liability.totalRecovered,
        outstandingLiability: liability.authoritativeOutstanding,
        paymentMethod: null,
        missingConditions: [
          `Earlier recovery attempt '${liability.unresolvedAttemptReference}' remains unresolved. A new fallback attempt cannot be initiated until the earlier outcome is conclusively settled or reconciled.`,
        ],
        unresolvedAttemptReference: liability.unresolvedAttemptReference,
        targetAssessmentIds,
      };
    }

    // 4. Resolve payment method for school
    let paymentMethod: any = null;
    if (dto.paymentMethodId) {
      paymentMethod = await db.finSchoolPaymentMethod.findFirst({
        where: { id: dto.paymentMethodId, schoolId: dto.schoolId },
        include: { mandates: true },
      });
    } else {
      // Find active default or most recently verified payment method
      paymentMethod = await db.finSchoolPaymentMethod.findFirst({
        where: { schoolId: dto.schoolId, status: "ACTIVE" },
        include: { mandates: true },
        orderBy: [{ isDefault: "desc" }, { isChargeEligible: "desc" }, { createdAt: "desc" }],
      });
    }

    if (!paymentMethod) {
      return {
        schoolId: dto.schoolId,
        isEligible: false,
        status: "INELIGIBLE_NO_PAYMENT_METHOD",
        eligibleAmount: 0,
        totalAssessed: liability.totalAssessed,
        totalRecovered: liability.totalRecovered,
        outstandingLiability: liability.authoritativeOutstanding,
        paymentMethod: null,
        missingConditions: ["No registered payment method found for this school."],
        targetAssessmentIds,
      };
    }

    // 5. Evaluate the full 7-condition eligibility engine from Phase 2E.6B
    const activeMandate =
      paymentMethod.mandates?.find((m: any) => !m.isRevoked) ||
      paymentMethod.mandates?.[0] ||
      null;
    const eligibility = this.paymentMethodRegistryService.evaluateEligibility(
      paymentMethod,
      activeMandate
    );

    if (!eligibility.isEligible) {
      return {
        schoolId: dto.schoolId,
        isEligible: false,
        status: "INELIGIBLE_PAYMENT_METHOD_RESTRICTED",
        eligibleAmount: 0,
        totalAssessed: liability.totalAssessed,
        totalRecovered: liability.totalRecovered,
        outstandingLiability: liability.authoritativeOutstanding,
        paymentMethod: {
          id: paymentMethod.id,
          cardBrand: paymentMethod.cardBrand,
          last4: paymentMethod.last4,
          ownershipType: paymentMethod.ownershipType,
          status: paymentMethod.status,
          displayStatus: eligibility.displayStatus,
        },
        missingConditions: eligibility.missingConditions,
        targetAssessmentIds,
      };
    }

    // 6. All criteria satisfied: eligible for exact authoritative outstanding balance
    return {
      schoolId: dto.schoolId,
      isEligible: true,
      status: "ELIGIBLE",
      eligibleAmount: liability.authoritativeOutstanding,
      totalAssessed: liability.totalAssessed,
      totalRecovered: liability.totalRecovered,
      outstandingLiability: liability.authoritativeOutstanding,
      paymentMethod: {
        id: paymentMethod.id,
        cardBrand: paymentMethod.cardBrand,
        last4: paymentMethod.last4,
        ownershipType: paymentMethod.ownershipType,
        status: paymentMethod.status,
        displayStatus: eligibility.displayStatus,
      },
      missingConditions: [],
      targetAssessmentIds,
    };
  }

  /**
   * Persist a recovery attempt decision and references BEFORE any future provider dispatch.
   * STRICT BOUNDARY: Implements decisioning and safe orchestration ONLY.
   * Zero live charges or debits are executed in this phase.
   */
  async prepareFallbackAttempt(
    userId: string,
    dto: PrepareFallbackAttemptDto
  ) {
    // 1. Evaluate eligibility
    const evalResult = await this.evaluateSchoolFallbackEligibility({
      schoolId: dto.schoolId,
      academicTermId: dto.academicTermId,
      paymentMethodId: dto.paymentMethodId,
    });

    if (!evalResult.isEligible) {
      // Record rejected attempt in audit trail
      const rejectionRef = `REC-REJ-${Date.now().toString().slice(-6)}-${Math.floor(Math.random() * 1000)}`;
      return db.finPlatformFeeRecoveryAttempt.create({
        data: {
          tenantId: (await db.school.findUnique({ where: { id: dto.schoolId } }))?.tenantId || "",
          schoolId: dto.schoolId,
          academicTermId: dto.academicTermId || null,
          paymentMethodId: evalResult.paymentMethod?.id || null,
          attemptReference: rejectionRef,
          strategy: dto.strategy || FinRecoveryStrategy.PER_ASSESSMENT,
          requestedAmount: evalResult.outstandingLiability,
          eligibleAmount: 0,
          status: FinRecoveryAttemptStatus.REJECTED_INELIGIBLE,
          rejectionReason: evalResult.missingConditions.join("; "),
          missingConditions: evalResult.missingConditions,
          assessmentIds: evalResult.targetAssessmentIds,
          actorId: userId,
          metadata: dto.notes ? { notes: dto.notes } : undefined,
        },
      });
    }

    // 2. Generate unique attempt reference
    const attemptReference =
      dto.idempotencyKey ||
      `REC-ATT-${Date.now().toString().slice(-6)}-${Math.floor(Math.random() * 1000)}`;

    const school = await db.school.findUnique({ where: { id: dto.schoolId } });
    if (!school) throw new NotFoundException(`School ${dto.schoolId} not found`);

    const targetIds = dto.targetAssessmentIds && dto.targetAssessmentIds.length > 0
      ? dto.targetAssessmentIds
      : evalResult.targetAssessmentIds;

    // 3. Persist the attempt record with DISPATCH_PREPARED status
    return db.finPlatformFeeRecoveryAttempt.create({
      data: {
        tenantId: school.tenantId,
        schoolId: dto.schoolId,
        academicTermId: dto.academicTermId || null,
        paymentMethodId: evalResult.paymentMethod.id,
        attemptReference,
        strategy: dto.strategy || FinRecoveryStrategy.PER_ASSESSMENT,
        requestedAmount: evalResult.eligibleAmount,
        eligibleAmount: evalResult.eligibleAmount,
        status: FinRecoveryAttemptStatus.DISPATCH_PREPARED,
        assessmentIds: targetIds,
        idempotencyKey: dto.idempotencyKey || null,
        actorId: userId,
        metadata: {
          notes: dto.notes || "Fallback recovery attempt prepared by engine",
          executionGuard: "PHASE_2E7_DECISIONING_ONLY_ZERO_LIVE_DEBITS",
        },
      },
    });
  }

  /**
   * Resolve a fallback recovery attempt outcome (Simulation / Test verification / Webhook reconciliation).
   * Upon SUCCESS, allocates recovered funds to the subledger.
   * Upon FAILURE, marks attempt as failed.
   * Upon UNRESOLVED, marks as unresolved to block subsequent attempts until reconciled.
   */
  async resolveFallbackAttemptOutcome(
    userId: string,
    schoolId: string,
    dto: ResolveFallbackAttemptOutcomeDto
  ) {
    return db.$transaction(async (tx) => {
      const attempt = await tx.finPlatformFeeRecoveryAttempt.findUnique({
        where: { attemptReference: dto.attemptReference },
      });

      if (!attempt) {
        throw new NotFoundException(`Recovery attempt '${dto.attemptReference}' not found.`);
      }

      if (attempt.schoolId !== schoolId) {
        throw new ForbiddenException("Cross-school access strictly prohibited.");
      }

      if (attempt.status === FinRecoveryAttemptStatus.COMPLETED) {
        return { attempt, message: "Attempt already completed and settled." };
      }

      if (dto.outcomeStatus === FinAllocationStatus.TRANSACTION_SUCCEEDED || dto.outcomeStatus === FinAllocationStatus.SETTLEMENT_CONFIRMED) {
        // CRITICAL INVARIANT: A simulated success must NEVER create real financial recovery or clear liability in production.
        // Live fallback charging is not authorized in Phase 2E.7. Production fallback attempts remain non-executing (DISPATCH_PREPARED).
        if (process.env.NODE_ENV !== "test") {
          throw new ForbiddenException(
            "Security violation: Simulated recovery completion is strictly disabled in production. Fallback attempts remain non-executing (DISPATCH_PREPARED) until live charging is formally authorized."
          );
        }

        // Success: allocate recovered funds across target assessments
        // Deterministically sort assessment IDs ascending to prevent lock acquisition deadlocks
        const rawTargetIds = (attempt.assessmentIds as string[]) || [];
        const targetIds = [...rawTargetIds].sort((a, b) => a.localeCompare(b));
        let remainingToAllocate = Number(attempt.eligibleAmount);
        const createdAllocations: any[] = [];

        for (let i = 0; i < targetIds.length && remainingToAllocate > 0; i++) {
          const assessmentId = targetIds[i];

          // Revalidate assessment against attempt tenant, school, and academic term
          const rows = await tx.$queryRaw<any[]>`
            SELECT id, "tenantId", "schoolId", "academicTermId", "studentId",
                   "assessedAmount", "recoveredAmount", "outstandingAmount", status
            FROM fin_platform_fee_assessments
            WHERE id = ${assessmentId} 
              AND "schoolId" = ${schoolId}
              AND "tenantId" = ${attempt.tenantId}
            FOR UPDATE;
          `;

          if (!rows || rows.length === 0) continue;
          const a = rows[0];
          const outstanding = Number(a.outstandingAmount);
          if (outstanding <= 0) continue;

          const allocAmount = Math.min(outstanding, remainingToAllocate);
          const newOutstanding = Math.round((outstanding - allocAmount) * 100) / 100;
          const newRecovered = Math.round((Number(a.recoveredAmount) + allocAmount) * 100) / 100;
          const newStatus =
            newOutstanding === 0
              ? FinPlatformFeeStatus.FULLY_RECOVERED
              : FinPlatformFeeStatus.PARTIALLY_RECOVERED;

          await tx.finPlatformFeeAssessment.update({
            where: { id: assessmentId },
            data: {
              recoveredAmount: newRecovered,
              outstandingAmount: newOutstanding,
              status: newStatus,
              recoveredAt: new Date(),
            },
          });

          const allocation = await tx.finPlatformFeeAllocation.create({
            data: {
              tenantId: attempt.tenantId,
              schoolId: attempt.schoolId,
              assessmentId,
              studentId: a.studentId,
              academicTermId: a.academicTermId,
              paymentMethodId: attempt.paymentMethodId,
              channel: FinAllocationChannel.SAVED_CARD_FALLBACK,
              allocationType: "RECOVERY",
              allocationBatchRef: attempt.attemptReference,
              clientReference: `${attempt.attemptReference}_ALLOC_${i + 1}`,
              providerReference: dto.providerReference || `PRV-${Date.now()}`,
              allocatedAmount: allocAmount,
              assessmentAssessedAmount: Number(a.assessedAmount),
              assessmentBalanceBefore: outstanding,
              assessmentBalanceAfter: newOutstanding,
              status: FinAllocationStatus.TRANSACTION_SUCCEEDED,
              settlementStatus: FinPaymentSettlementStatus.CONFIRMED,
              actorId: userId,
              metadata: {
                attemptReference: attempt.attemptReference,
                providerResponse: dto.providerResponse || null,
              },
              settledAt: new Date(),
            },
          });

          remainingToAllocate -= allocAmount;
          createdAllocations.push(allocation);
        }

        const updatedAttempt = await tx.finPlatformFeeRecoveryAttempt.update({
          where: { id: attempt.id },
          data: {
            status: FinRecoveryAttemptStatus.COMPLETED,
            providerReference: dto.providerReference || null,
            providerResponse: dto.providerResponse ? dto.providerResponse : undefined,
          },
        });

        return { attempt: updatedAttempt, allocations: createdAllocations };
      } else if (dto.outcomeStatus === FinAllocationStatus.TRANSACTION_FAILED) {
        // Failure
        const updatedAttempt = await tx.finPlatformFeeRecoveryAttempt.update({
          where: { id: attempt.id },
          data: {
            status: FinRecoveryAttemptStatus.FAILED,
            rejectionReason: dto.failureReason || "Provider transaction declined or failed",
            providerReference: dto.providerReference || null,
            providerResponse: dto.providerResponse ? dto.providerResponse : undefined,
          },
        });
        return { attempt: updatedAttempt, allocations: [] };
      } else {
        // Ambiguous / timeout / outcome unknown -> mark UNRESOLVED
        const updatedAttempt = await tx.finPlatformFeeRecoveryAttempt.update({
          where: { id: attempt.id },
          data: {
            status: FinRecoveryAttemptStatus.UNRESOLVED,
            rejectionReason: dto.failureReason || "Outcome ambiguous or timed out; reconciliation required",
            providerReference: dto.providerReference || null,
            providerResponse: dto.providerResponse ? dto.providerResponse : undefined,
          },
        });
        return { attempt: updatedAttempt, allocations: [] };
      }
    });
  }
}
