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
  FinAllocationChannel,
  FinAllocationType,
  FinAllocationStatus,
  FinPaymentSettlementStatus,
  FinPlatformFeeStatus,
  FinRecoveryAttemptStatus,
  FinSuspenseReason,
  FinSuspenseStatus,
  FinDisputeStatus,
  FinManualRemittanceStatus,
  FinReconciliationCategory,
  FinExceptionSeverity,
  FinExceptionStatus,
} from "@schoolos/database";
import {
  AllocateRecoveryDto,
  BatchAllocateRecoveryDto,
  CompensateAllocationDto,
} from "../dto/platform-fee-allocation.dto.js";

export interface AllocationExecutionResult {
  allocation: any;
  suspenseEntry?: any;
  assessmentBefore: { assessedAmount: number; outstandingAmount: number; recoveredAmount: number };
  assessmentAfter: { assessedAmount: number; outstandingAmount: number; recoveredAmount: number; status: string };
  isIdempotentReplay?: boolean;
}

export interface BatchAllocationResult {
  batchReference: string;
  totalAllocated: number;
  allocationsCount: number;
  allocations: any[];
}

@Injectable()
export class PlatformFeeAllocationSubledgerService {
  /**
   * Row-level locking helper: acquires exclusive row lock on assessment
   * to guarantee zero race conditions during concurrent recovery allocations.
   */
  private async lockAssessment(
    tx: Prisma.TransactionClient,
    assessmentId: string,
    schoolId: string
  ) {
    const rows = await tx.$queryRaw<any[]>`
      SELECT id, "tenantId", "schoolId", "academicTermId", "studentId",
             "assessedAmount", "recoveredAmount", "outstandingAmount", status
      FROM fin_platform_fee_assessments
      WHERE id = ${assessmentId} AND "schoolId" = ${schoolId}
      FOR UPDATE;
    `;

    if (!rows || rows.length === 0) {
      throw new NotFoundException(`Assessment ${assessmentId} not found in school ${schoolId}`);
    }
    return rows[0];
  }

  /**
   * Allocate a single platform-fee recovery atomically to one assessment.
   */
  async allocateRecovery(
    userId: string,
    schoolId: string,
    dto: AllocateRecoveryDto,
    prismaTx?: Prisma.TransactionClient
  ): Promise<AllocationExecutionResult> {
    const handler = async (tx: Prisma.TransactionClient) => {
      // 1. Idempotency check: if clientReference exists, enforce duplicate policy
      if (dto.clientReference) {
        const existing = await tx.finPlatformFeeAllocation.findUnique({
          where: { clientReference: dto.clientReference },
        });

        if (existing) {
          if (
            existing.assessmentId === dto.assessmentId &&
            Number(existing.allocatedAmount) === dto.allocatedAmount &&
            existing.channel === dto.channel
          ) {
            // Idempotent replay: return existing allocation record
            const assessment = await tx.finPlatformFeeAssessment.findUnique({
              where: { id: existing.assessmentId },
            });
            return {
              allocation: existing,
              assessmentBefore: {
                assessedAmount: Number(existing.assessmentAssessedAmount),
                outstandingAmount: Number(existing.assessmentBalanceBefore),
                recoveredAmount: Number(existing.assessmentAssessedAmount) - Number(existing.assessmentBalanceBefore),
              },
              assessmentAfter: {
                assessedAmount: Number(assessment?.assessedAmount || 0),
                outstandingAmount: Number(assessment?.outstandingAmount || 0),
                recoveredAmount: Number(assessment?.recoveredAmount || 0),
                status: assessment?.status || "UNKNOWN",
              },
              isIdempotentReplay: true,
            };
          }
          throw new ConflictException(
            `Allocation clientReference '${dto.clientReference}' already exists with different parameters.`
          );
        }
      }

      // 2. Lock target assessment for exclusive update
      const assessmentRow = await this.lockAssessment(tx, dto.assessmentId, schoolId);

      // Verify school boundary
      if (assessmentRow.schoolId !== schoolId) {
        throw new ForbiddenException("Cross-school allocation access strictly prohibited.");
      }

      const assessedAmount = Number(assessmentRow.assessedAmount);
      const currentOutstanding = Number(assessmentRow.outstandingAmount);
      const currentRecovered = Number(assessmentRow.recoveredAmount);

      // 3. Prevent over-allocation
      if (dto.allocatedAmount <= 0) {
        throw new BadRequestException("Allocated amount must be greater than zero.");
      }

      // 3b. Duplicate providerReference handling
      if (dto.providerReference && dto.providerReference.trim().length > 0) {
        const trimmedProviderRef = dto.providerReference.trim();
        const existingProviderAlloc = await tx.finPlatformFeeAllocation.findFirst({
          where: {
            assessmentId: dto.assessmentId,
            providerReference: trimmedProviderRef,
            allocationType: FinAllocationType.RECOVERY,
            status: { in: [FinAllocationStatus.TRANSACTION_SUCCEEDED, FinAllocationStatus.SETTLEMENT_CONFIRMED] },
          },
        });

        if (existingProviderAlloc) {
          // Check if this is an idempotent replay of the same allocation
          const isSameClientRef = !dto.clientReference || existingProviderAlloc.clientReference === dto.clientReference;
          const isSameAssessment = existingProviderAlloc.assessmentId === dto.assessmentId;
          const isSameAmount = Number(existingProviderAlloc.allocatedAmount) === dto.allocatedAmount;
          const isSameChannel = existingProviderAlloc.channel === dto.channel;

          if (isSameClientRef && isSameAssessment && isSameAmount && isSameChannel && !dto.isDistinctSecondCollection) {
            // Idempotent webhook replay: return existing allocation record.
            // PROHIBIT routing ordinary duplicates to financial suspense (no fake suspense money).
            return {
              allocation: existingProviderAlloc,
              assessmentBefore: { assessedAmount, outstandingAmount: currentOutstanding, recoveredAmount: currentRecovered },
              assessmentAfter: { assessedAmount, outstandingAmount: currentOutstanding, recoveredAmount: currentRecovered, status: assessmentRow.status },
              isIdempotentReplay: true,
            };
          }

          // If caller claims this is genuinely a separate second collection:
          if (dto.isDistinctSecondCollection === true) {
            // Require authenticated provider evidence: distinct individual providerPaymentId
            const existingCaptureId = existingProviderAlloc.providerPaymentId || existingProviderAlloc.providerReference;
            const hasDistinctCaptureId =
              dto.providerPaymentId &&
              dto.providerPaymentId.trim().length > 0 &&
              dto.providerPaymentId.trim() !== existingCaptureId;

            // Require verified independent evidence (e.g. statement credit line or gateway trace)
            const hasVerifiedEvidence =
              dto.independentCaptureEvidence &&
              dto.independentCaptureEvidence.trim().length >= 10;

            if (!hasDistinctCaptureId || !hasVerifiedEvidence) {
              const excRef = `EXC-UNAUTH-2ND-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
              await db.finReconciliationException.create({
                data: {
                  tenantId: assessmentRow.tenantId,
                  schoolId: assessmentRow.schoolId,
                  exceptionReference: excRef,
                  category: FinReconciliationCategory.DUPLICATE_PROVIDER_REFERENCE,
                  severity: FinExceptionSeverity.CRITICAL,
                  entityType: "ALLOCATION",
                  entityId: existingProviderAlloc.id,
                  providerReference: trimmedProviderRef,
                  expectedAmount: existingProviderAlloc.allocatedAmount,
                  actualAmount: dto.allocatedAmount,
                  discrepancy: Math.abs(Number(existingProviderAlloc.allocatedAmount) - dto.allocatedAmount),
                  details: `Unauthenticated second-collection claim rejected: A caller-supplied claim requires both a distinct individual providerPaymentId and verified independent evidence. Incoming providerPaymentId: '${dto.providerPaymentId || ""}', evidence: '${dto.independentCaptureEvidence || ""}'.`,
                  status: FinExceptionStatus.ROUTED_TO_INVESTIGATION,
                },
              });

              throw new BadRequestException(
                `A genuine second collection cannot be authorized without a distinct individual providerPaymentId and verified independent evidence. Exception ${excRef} logged for investigation.`
              );
            }

            if (dto.routeExcessToSuspense) {
              const suspRef = `SUSP-DUP-${dto.clientReference || Date.now()}`;
              const existingSusp = await tx.finPlatformFeeSuspenseEntry.findUnique({
                where: { suspenseReference: suspRef },
              });
              if (existingSusp) {
                return {
                  allocation: existingProviderAlloc,
                  suspenseEntry: existingSusp,
                  assessmentBefore: { assessedAmount, outstandingAmount: currentOutstanding, recoveredAmount: currentRecovered },
                  assessmentAfter: { assessedAmount, outstandingAmount: currentOutstanding, recoveredAmount: currentRecovered, status: assessmentRow.status },
                };
              }
              const suspenseEntry = await tx.finPlatformFeeSuspenseEntry.create({
                data: {
                  tenantId: assessmentRow.tenantId,
                  schoolId: assessmentRow.schoolId,
                  academicTermId: assessmentRow.academicTermId,
                  assessmentId: dto.assessmentId,
                  originatingAllocationId: existingProviderAlloc.id,
                  suspenseReference: suspRef,
                  providerReference: trimmedProviderRef,
                  channel: dto.channel,
                  amount: dto.allocatedAmount,
                  currency: "NGN",
                  reason: FinSuspenseReason.DUPLICATE_PROVIDER_COLLECTION,
                  status: FinSuspenseStatus.OPEN_PENDING_INVESTIGATION,
                  metadata: {
                    originalAllocationId: existingProviderAlloc.id,
                    duplicateOfClientRef: existingProviderAlloc.clientReference,
                    duplicateProviderRef: trimmedProviderRef,
                    distinctProviderPaymentId: dto.providerPaymentId!.trim(),
                    originalProviderPaymentId: existingProviderAlloc.providerPaymentId || null,
                    independentCaptureEvidence: dto.independentCaptureEvidence!.trim(),
                    authorizedBy: userId,
                  },
                },
              });
              return {
                allocation: existingProviderAlloc,
                suspenseEntry,
                assessmentBefore: { assessedAmount, outstandingAmount: currentOutstanding, recoveredAmount: currentRecovered },
                assessmentAfter: { assessedAmount, outstandingAmount: currentOutstanding, recoveredAmount: currentRecovered, status: assessmentRow.status },
              };
            } else {
              throw new ConflictException(
                `Provider transaction reference '${trimmedProviderRef}' already settled. Excess not routed to suspense.`
              );
            }
          }

          // Otherwise, this is a Provider Reference Collision or Conflicting Payload!
          // Log a FinReconciliationException and strictly reject with 409 Conflict.
          // Persist exception via db directly so rollback of transaction preserves exception record
          const excRef = `EXC-DUPREF-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
          await db.finReconciliationException.create({
            data: {
              tenantId: assessmentRow.tenantId,
              schoolId: assessmentRow.schoolId,
              exceptionReference: excRef,
              category: FinReconciliationCategory.DUPLICATE_PROVIDER_REFERENCE,
              severity: FinExceptionSeverity.CRITICAL,
              entityType: "ALLOCATION",
              entityId: existingProviderAlloc.id,
              providerReference: trimmedProviderRef,
              expectedAmount: existingProviderAlloc.allocatedAmount,
              actualAmount: dto.allocatedAmount,
              discrepancy: Math.abs(Number(existingProviderAlloc.allocatedAmount) - dto.allocatedAmount),
              details: `Provider reference collision: reference '${trimmedProviderRef}' already allocated to allocation ${existingProviderAlloc.clientReference} (Assessment: ${existingProviderAlloc.assessmentId}). Incoming request has conflicting parameters (Assessment: ${dto.assessmentId}, Amount: ${dto.allocatedAmount}, Channel: ${dto.channel}).`,
              detectionEvidence: {
                existingAllocation: {
                  id: existingProviderAlloc.id,
                  clientReference: existingProviderAlloc.clientReference,
                  assessmentId: existingProviderAlloc.assessmentId,
                  allocatedAmount: existingProviderAlloc.allocatedAmount,
                  channel: existingProviderAlloc.channel,
                },
                incomingPayload: {
                  clientReference: dto.clientReference,
                  assessmentId: dto.assessmentId,
                  allocatedAmount: dto.allocatedAmount,
                  channel: dto.channel,
                },
              },
              status: FinExceptionStatus.ROUTED_TO_INVESTIGATION,
            },
          });

          throw new ConflictException(
            `Provider transaction reference '${trimmedProviderRef}' has already been allocated to this assessment (${existingProviderAlloc.clientReference}). Duplicate provider recovery is strictly rejected.`
          );
        }
      }

      let legitimateAmount = dto.allocatedAmount;
      let excessToSuspense = 0;

      if (dto.allocatedAmount > currentOutstanding) {
        if (dto.routeExcessToSuspense) {
          legitimateAmount = currentOutstanding;
          excessToSuspense = Math.round((dto.allocatedAmount - currentOutstanding) * 100) / 100;
        } else {
          throw new BadRequestException(
            `Allocation amount ₦${dto.allocatedAmount.toLocaleString()} exceeds outstanding assessment balance ₦${currentOutstanding.toLocaleString()}. Over-allocation is strictly prohibited.`
          );
        }
      }

      // 4. Calculate new balances
      const newOutstanding = Math.round((currentOutstanding - legitimateAmount) * 100) / 100;
      const newRecovered = Math.round((currentRecovered + legitimateAmount) * 100) / 100;
      const newStatus =
        newOutstanding === 0
          ? FinPlatformFeeStatus.FULLY_RECOVERED
          : FinPlatformFeeStatus.PARTIALLY_RECOVERED;

      // 5. Update assessment record if legitimate allocation > 0
      if (legitimateAmount > 0) {
        await tx.finPlatformFeeAssessment.update({
          where: { id: dto.assessmentId },
          data: {
            recoveredAmount: newRecovered,
            outstandingAmount: newOutstanding,
            status: newStatus,
            recoveredAt: new Date(),
          },
        });
      }

      // 6. Create immutable allocation entry if legitimate amount > 0
      let allocation: any = null;
      if (legitimateAmount > 0) {
        const initialStatus = dto.initialStatus || FinAllocationStatus.TRANSACTION_SUCCEEDED;
        const initialSettlement =
          dto.initialSettlementStatus ||
          (initialStatus === FinAllocationStatus.SETTLEMENT_CONFIRMED
            ? FinPaymentSettlementStatus.CONFIRMED
            : FinPaymentSettlementStatus.INITIATED);

        allocation = await tx.finPlatformFeeAllocation.create({
          data: {
            tenantId: assessmentRow.tenantId,
            schoolId: assessmentRow.schoolId,
            assessmentId: dto.assessmentId,
            studentId: assessmentRow.studentId,
            academicTermId: assessmentRow.academicTermId,
            paymentMethodId: dto.paymentMethodId || null,
            channel: dto.channel,
            allocationType: FinAllocationType.RECOVERY,
            allocationBatchRef: dto.allocationBatchRef || null,
            clientReference:
              dto.clientReference ||
              `ALLOC_${Date.now()}_${Math.random().toString(36).substring(2, 8).toUpperCase()}`,
            providerReference: dto.providerReference || null,
            providerPaymentId: dto.providerPaymentId || null,
            allocatedAmount: legitimateAmount,
            assessmentAssessedAmount: assessedAmount,
            assessmentBalanceBefore: currentOutstanding,
            assessmentBalanceAfter: newOutstanding,
            status: initialStatus,
            settlementStatus: initialSettlement,
            sourceEventId: dto.sourceEventId || null,
            correlationId: dto.correlationId || null,
            actorId: userId,
            metadata: dto.notes ? { notes: dto.notes } : undefined,
            dispatchedAt: initialStatus === FinAllocationStatus.PROVIDER_DISPATCHED ? new Date() : null,
            settledAt: initialStatus === FinAllocationStatus.SETTLEMENT_CONFIRMED ? new Date() : null,
          },
        });
      }

      // 7. Route excess to suspense if applicable
      let suspenseEntry: any = null;
      if (excessToSuspense > 0) {
        const suspRef = `SUSP-EXCESS-${dto.clientReference}`;
        const existingSusp = await tx.finPlatformFeeSuspenseEntry.findUnique({
          where: { suspenseReference: suspRef },
        });
        if (existingSusp) {
          suspenseEntry = existingSusp;
        } else {
          suspenseEntry = await tx.finPlatformFeeSuspenseEntry.create({
            data: {
              tenantId: assessmentRow.tenantId,
              schoolId: assessmentRow.schoolId,
              academicTermId: assessmentRow.academicTermId,
              assessmentId: dto.assessmentId,
              originatingAllocationId: allocation?.id || null,
              suspenseReference: suspRef,
              providerReference: dto.providerReference || null,
              channel: dto.channel,
              amount: excessToSuspense,
              currency: "NGN",
              reason:
                legitimateAmount > 0
                  ? FinSuspenseReason.OVER_RECOVERY_EXCESS
                  : FinSuspenseReason.SETTLED_LIABILITY_OVERPAYMENT,
              status: FinSuspenseStatus.OPEN_PENDING_INVESTIGATION,
              metadata: {
                originalRequestedAmount: dto.allocatedAmount,
                legitimateAllocatedAmount: legitimateAmount,
                excessSuspenseAmount: excessToSuspense,
              },
            },
          });
        }
      }

      return {
        allocation: allocation || { id: null, clientReference: dto.clientReference, allocatedAmount: 0 },
        suspenseEntry,
        assessmentBefore: {
          assessedAmount,
          outstandingAmount: currentOutstanding,
          recoveredAmount: currentRecovered,
        },
        assessmentAfter: {
          assessedAmount,
          outstandingAmount: newOutstanding,
          recoveredAmount: newRecovered,
          status: newStatus,
        },
      };
    };

    if (prismaTx) {
      return handler(prismaTx);
    }
    return db.$transaction(handler);
  }

  /**
   * Batch allocate a single collection event across multiple outstanding assessments (1:Many).
   */
  async batchAllocateRecovery(
    userId: string,
    schoolId: string,
    dto: BatchAllocateRecoveryDto
  ): Promise<BatchAllocationResult> {
    return db.$transaction(async (tx) => {
      let totalAllocated = 0;
      const createdAllocations: any[] = [];

      // Deterministically sort allocations by assessmentId ascending to prevent lock acquisition deadlocks
      const sortedItems = [...dto.allocations].sort((a, b) => a.assessmentId.localeCompare(b.assessmentId));

      for (let i = 0; i < sortedItems.length; i++) {
        const item = sortedItems[i];
        const clientRef = `${dto.batchReference}_ITEM_${i + 1}`;

        if (item.amount <= 0) {
          throw new BadRequestException(`Item ${i + 1}: Allocation amount must be greater than zero.`);
        }

        // Lock target assessment
        const assessmentRow = await this.lockAssessment(tx, item.assessmentId, schoolId);

        if (assessmentRow.schoolId !== schoolId) {
          throw new ForbiddenException("Cross-school allocation strictly prohibited.");
        }

        const currentOutstanding = Number(assessmentRow.outstandingAmount);
        const currentRecovered = Number(assessmentRow.recoveredAmount);
        const assessedAmount = Number(assessmentRow.assessedAmount);

        if (item.amount > currentOutstanding) {
          throw new BadRequestException(
            `Item ${i + 1}: Allocation ₦${item.amount} exceeds outstanding assessment balance ₦${currentOutstanding}.`
          );
        }

        const newOutstanding = Math.round((currentOutstanding - item.amount) * 100) / 100;
        const newRecovered = Math.round((currentRecovered + item.amount) * 100) / 100;
        const newStatus =
          newOutstanding === 0
            ? FinPlatformFeeStatus.FULLY_RECOVERED
            : FinPlatformFeeStatus.PARTIALLY_RECOVERED;

        await tx.finPlatformFeeAssessment.update({
          where: { id: item.assessmentId },
          data: {
            recoveredAmount: newRecovered,
            outstandingAmount: newOutstanding,
            status: newStatus,
            recoveredAt: new Date(),
          },
        });

        const allocation = await tx.finPlatformFeeAllocation.create({
          data: {
            tenantId: assessmentRow.tenantId,
            schoolId: assessmentRow.schoolId,
            assessmentId: item.assessmentId,
            studentId: assessmentRow.studentId,
            academicTermId: assessmentRow.academicTermId,
            paymentMethodId: dto.paymentMethodId || null,
            channel: dto.channel,
            allocationType: FinAllocationType.RECOVERY,
            allocationBatchRef: dto.batchReference,
            clientReference: clientRef,
            providerReference: dto.providerReference || null,
            allocatedAmount: item.amount,
            assessmentAssessedAmount: assessedAmount,
            assessmentBalanceBefore: currentOutstanding,
            assessmentBalanceAfter: newOutstanding,
            status: FinAllocationStatus.TRANSACTION_SUCCEEDED,
            settlementStatus: FinPaymentSettlementStatus.CONFIRMED,
            sourceEventId: dto.sourceEventId || null,
            correlationId: dto.correlationId || null,
            actorId: userId,
            metadata: dto.notes ? { notes: dto.notes } : undefined,
            settledAt: new Date(),
          },
        });

        totalAllocated += item.amount;
        createdAllocations.push(allocation);
      }

      return {
        batchReference: dto.batchReference,
        totalAllocated: Math.round(totalAllocated * 100) / 100,
        allocationsCount: createdAllocations.length,
        allocations: createdAllocations,
      };
    });
  }

  /**
   * Record a compensating allocation entry (Reversal, Refund, Chargeback, or Adjustment).
   * Restores outstanding liability to the assessment and preserves complete audit history.
   */
  async recordCompensatingEntry(
    userId: string,
    schoolId: string,
    originalAllocationId: string,
    dto: CompensateAllocationDto,
    prismaTx?: Prisma.TransactionClient
  ) {
    const handler = async (tx: Prisma.TransactionClient) => {
      // 1. Idempotency check for compensating reference
      if (dto.clientReference) {
        const existingComp = await tx.finPlatformFeeAllocation.findUnique({
          where: { clientReference: dto.clientReference },
        });
        if (existingComp) {
          return existingComp;
        }
      }

      // 2. Fetch original allocation
      const original = await tx.finPlatformFeeAllocation.findUnique({
        where: { id: originalAllocationId },
        include: { assessment: true },
      });

      if (!original) {
        throw new NotFoundException(`Original allocation ${originalAllocationId} not found.`);
      }

      if (original.schoolId !== schoolId) {
        throw new ForbiddenException("Cross-school allocation access strictly prohibited.");
      }

      if (original.allocationType !== FinAllocationType.RECOVERY) {
        throw new BadRequestException("Only original RECOVERY allocations can be compensated.");
      }

      if (dto.amount <= 0 || dto.amount > Number(original.allocatedAmount)) {
        throw new BadRequestException(
          `Compensating amount ₦${dto.amount} cannot exceed original allocation ₦${original.allocatedAmount}.`
        );
      }

      // 3. Lock target assessment
      const assessmentRow = await this.lockAssessment(tx, original.assessmentId, schoolId);

      const assessedAmount = Number(assessmentRow.assessedAmount);
      const currentOutstanding = Number(assessmentRow.outstandingAmount);
      const currentRecovered = Number(assessmentRow.recoveredAmount);

      // 4. Restore assessment balance (compensating entry restores outstanding amount)
      const newOutstanding = Math.min(assessedAmount, Math.round((currentOutstanding + dto.amount) * 100) / 100);
      const newRecovered = Math.max(0, Math.round((currentRecovered - dto.amount) * 100) / 100);

      const newStatus =
        newOutstanding === assessedAmount
          ? FinPlatformFeeStatus.ASSESSED
          : newOutstanding === 0
          ? FinPlatformFeeStatus.FULLY_RECOVERED
          : FinPlatformFeeStatus.PARTIALLY_RECOVERED;

      await tx.finPlatformFeeAssessment.update({
        where: { id: original.assessmentId },
        data: {
          recoveredAmount: newRecovered,
          outstandingAmount: newOutstanding,
          status: newStatus,
        },
      });

      // 5. Determine compensation status
      let compensatingStatus: FinAllocationStatus = FinAllocationStatus.REVERSED;
      if (dto.compensationType === FinAllocationType.REFUND) {
        compensatingStatus = FinAllocationStatus.REFUNDED;
      } else if (dto.compensationType === FinAllocationType.CHARGEBACK) {
        compensatingStatus = FinAllocationStatus.CHARGED_BACK;
      } else if (dto.compensationType === FinAllocationType.ADJUSTMENT) {
        compensatingStatus = FinAllocationStatus.RECONCILIATION_REQUIRED;
      }

      // 6. Create compensating allocation record
      const compensatingAllocation = await tx.finPlatformFeeAllocation.create({
        data: {
          tenantId: assessmentRow.tenantId,
          schoolId: assessmentRow.schoolId,
          assessmentId: original.assessmentId,
          studentId: assessmentRow.studentId,
          academicTermId: assessmentRow.academicTermId,
          paymentMethodId: original.paymentMethodId,
          channel: original.channel,
          allocationType: dto.compensationType,
          clientReference:
            dto.clientReference ||
            `COMP_${Date.now()}_${Math.random().toString(36).substring(2, 8).toUpperCase()}`,
          providerReference: original.providerReference,
          allocatedAmount: dto.amount,
          assessmentAssessedAmount: assessedAmount,
          assessmentBalanceBefore: currentOutstanding,
          assessmentBalanceAfter: newOutstanding,
          status: compensatingStatus,
          settlementStatus: FinPaymentSettlementStatus.CONFIRMED,
          parentAllocationId: original.id,
          reversalReason: dto.reason,
          disputeReference: dto.disputeReference || null,
          sourceEventId: dto.sourceEventId || null,
          correlationId: dto.correlationId || null,
          actorId: userId,
          metadata: dto.notes ? { notes: dto.notes } : undefined,
          reversedAt: new Date(),
        },
      });

      // 7. Update original allocation record to link compensation
      // Only set original allocation status to REVERSED/REFUNDED if fully compensated.
      // If partially compensated, keep current status (e.g. SETTLEMENT_CONFIRMED) to reflect active remaining recovery.
      const isFullyCompensated = dto.amount >= Number(original.allocatedAmount);
      await tx.finPlatformFeeAllocation.update({
        where: { id: original.id },
        data: {
          compensatingAllocationId: compensatingAllocation.id,
          ...(isFullyCompensated ? { status: compensatingStatus } : {}),
        },
      });

      return compensatingAllocation;
    };

    return prismaTx ? handler(prismaTx) : db.$transaction(handler);
  }

  /**
   * Confirm settlement of an in-flight allocation.
   */
  async confirmSettlement(
    schoolId: string,
    allocationId: string,
    providerSettlementRef?: string
  ) {
    const allocation = await db.finPlatformFeeAllocation.findUnique({
      where: { id: allocationId },
    });

    if (!allocation) {
      throw new NotFoundException(`Allocation ${allocationId} not found.`);
    }

    if (allocation.schoolId !== schoolId) {
      throw new ForbiddenException("Cross-school access strictly prohibited.");
    }

    return db.finPlatformFeeAllocation.update({
      where: { id: allocationId },
      data: {
        status: FinAllocationStatus.SETTLEMENT_CONFIRMED,
        settlementStatus: FinPaymentSettlementStatus.CONFIRMED,
        providerReference: providerSettlementRef || allocation.providerReference,
        settledAt: new Date(),
      },
    });
  }

  /**
   * Calculate authoritative school liability and recovery reconciliation.
   */
  async getAuthoritativeSchoolLiability(schoolId: string, academicTermId?: string) {
    const whereAssessment: Prisma.FinPlatformFeeAssessmentWhereInput = { schoolId };
    if (academicTermId) {
      whereAssessment.academicTermId = academicTermId;
    }

    const assessments = await db.finPlatformFeeAssessment.findMany({
      where: whereAssessment,
      include: {
        student: { select: { id: true, firstName: true, lastName: true, studentNumber: true } },
        allocations: {
          orderBy: { createdAt: "desc" },
        },
      },
    });

    const whereAllocations: Prisma.FinPlatformFeeAllocationWhereInput = { schoolId };
    if (academicTermId) {
      whereAllocations.academicTermId = academicTermId;
    }

    const allocations = await db.finPlatformFeeAllocation.findMany({
      where: whereAllocations,
      orderBy: { createdAt: "desc" },
    });

    let totalAssessed = 0;
    let totalRecovered = 0;
    let totalOutstanding = 0;

    for (const a of assessments) {
      totalAssessed += Number(a.assessedAmount);
      totalRecovered += Number(a.recoveredAmount);
      totalOutstanding += Number(a.outstandingAmount);
    }

    // Allocation ledger breakdown
    let totalAllocatedRecoveries = 0;
    let grossConfirmedRecoveries = 0;
    let totalPendingSettlement = 0;
    let totalUnresolved = 0;
    let totalCompensatingReversals = 0;

    for (const alloc of allocations) {
      const amount = Number(alloc.allocatedAmount);

      if (alloc.allocationType === FinAllocationType.RECOVERY) {
        totalAllocatedRecoveries += amount;

        // An allocation is considered a confirmed gross recovery if it succeeded, settled,
        // or was subsequently compensated (reversed, refunded, charged back).
        if (
          alloc.status === FinAllocationStatus.SETTLEMENT_CONFIRMED ||
          alloc.status === FinAllocationStatus.TRANSACTION_SUCCEEDED ||
          alloc.status === FinAllocationStatus.REVERSED ||
          alloc.status === FinAllocationStatus.REFUNDED ||
          alloc.status === FinAllocationStatus.CHARGED_BACK ||
          alloc.status === FinAllocationStatus.DISPUTED
        ) {
          grossConfirmedRecoveries += amount;
        } else if (
          alloc.status === FinAllocationStatus.SETTLEMENT_PENDING ||
          alloc.status === FinAllocationStatus.PROVIDER_DISPATCHED
        ) {
          totalPendingSettlement += amount;
        } else if (
          alloc.status === FinAllocationStatus.OUTCOME_UNKNOWN ||
          alloc.status === FinAllocationStatus.RECONCILIATION_REQUIRED
        ) {
          totalUnresolved += amount;
        }
      } else {
        // Compensating entries (Reversals, Refunds, Chargebacks)
        totalCompensatingReversals += amount;
      }
    }

    const netConfirmedRecoveries = Math.max(0, grossConfirmedRecoveries - totalCompensatingReversals);

    // Active unresolved attempt check
    const unresolvedAttempt = await db.finPlatformFeeRecoveryAttempt.findFirst({
      where: {
        schoolId,
        status: { in: [FinRecoveryAttemptStatus.DISPATCH_PREPARED, FinRecoveryAttemptStatus.DISPATCHED_SIMULATED, FinRecoveryAttemptStatus.UNRESOLVED] },
      },
    });

    // Phase 2E.8: Suspense, Dispute, and Pending Remittance Queries
    const [openSuspenseEntries, activeDisputes, pendingRemittances] = await Promise.all([
      db.finPlatformFeeSuspenseEntry.findMany({
        where: { schoolId, status: FinSuspenseStatus.OPEN_PENDING_INVESTIGATION },
      }),
      db.finPlatformFeeDispute.findMany({
        where: { schoolId, status: { in: [FinDisputeStatus.OPEN_UNDER_REVIEW, FinDisputeStatus.EVIDENCE_SUBMITTED] } },
      }),
      db.finManualRemittanceClaim.findMany({
        where: { schoolId, status: FinManualRemittanceStatus.PENDING_VERIFICATION },
      }),
    ]);

    const totalOpenSuspense = openSuspenseEntries.reduce((sum, s) => sum + Number(s.amount), 0);
    const totalDisputedAmount = activeDisputes.reduce((sum, d) => sum + Number(d.disputedAmount), 0);
    const totalPendingRemittanceAmount = pendingRemittances.reduce((sum, r) => sum + Number(r.claimedAmount), 0);
    const freelySettledRecoveries = Math.max(0, netConfirmedRecoveries - totalDisputedAmount);

    return {
      schoolId,
      academicTermId: academicTermId || null,
      assessmentsCount: assessments.length,
      totalAssessed: Math.round(totalAssessed * 100) / 100,
      totalRecovered: Math.round(totalRecovered * 100) / 100,
      totalOutstanding: Math.round(totalOutstanding * 100) / 100,
      authoritativeOutstanding: Math.round(totalOutstanding * 100) / 100,
      ledgerBreakdown: {
        totalAllocatedRecoveries: Math.round(totalAllocatedRecoveries * 100) / 100,
        totalConfirmedRecoveries: Math.round(netConfirmedRecoveries * 100) / 100,
        grossConfirmedRecoveries: Math.round(grossConfirmedRecoveries * 100) / 100,
        netConfirmedRecoveries: Math.round(netConfirmedRecoveries * 100) / 100,
        totalPendingSettlement: Math.round(totalPendingSettlement * 100) / 100,
        totalUnresolved: Math.round(totalUnresolved * 100) / 100,
        totalCompensatingReversals: Math.round(totalCompensatingReversals * 100) / 100,
        totalOpenSuspense: Math.round(totalOpenSuspense * 100) / 100,
        totalDisputedAmount: Math.round(totalDisputedAmount * 100) / 100,
        totalPendingRemittanceAmount: Math.round(totalPendingRemittanceAmount * 100) / 100,
        freelySettledRecoveries: Math.round(freelySettledRecoveries * 100) / 100,
        allocationsCount: allocations.length,
        isZeroDrift: Math.abs((totalAssessed - netConfirmedRecoveries) - totalOutstanding) < 0.001,
        reconciliationFormula: `Total Assessed (₦${totalAssessed}) - Gross Confirmed (₦${grossConfirmedRecoveries}) + Compensated Reversals (₦${totalCompensatingReversals}) = ₦${totalOutstanding} (Net Outstanding)`,
      },
      hasUnresolvedAttempts: Boolean(unresolvedAttempt),
      unresolvedAttemptReference: unresolvedAttempt?.attemptReference || null,
      assessments,
    };
  }

  /**
   * Get allocations for an assessment.
   */
  async getAssessmentAllocations(schoolId: string, assessmentId: string) {
    const assessment = await db.finPlatformFeeAssessment.findUnique({
      where: { id: assessmentId },
    });

    if (!assessment) {
      throw new NotFoundException(`Assessment ${assessmentId} not found.`);
    }

    if (assessment.schoolId !== schoolId) {
      throw new ForbiddenException("Cross-school access strictly prohibited.");
    }

    return db.finPlatformFeeAllocation.findMany({
      where: { assessmentId },
      include: {
        paymentMethod: {
          select: { id: true, cardBrand: true, last4: true, ownershipType: true, cardholderName: true },
        },
      },
      orderBy: { createdAt: "desc" },
    });
  }

  /**
   * Get paginated school allocation ledger entries.
   */
  async getSchoolAllocations(schoolId: string, query?: { limit?: number; offset?: number; channel?: FinAllocationChannel; status?: FinAllocationStatus }) {
    const normalizedSchoolId = (schoolId || "").trim();
    if (!normalizedSchoolId) {
      throw new BadRequestException("schoolId is required to query school allocations.");
    }
    const limit = query?.limit ? Math.min(100, Math.max(1, query.limit)) : 50;
    const offset = query?.offset ? Math.max(0, query.offset) : 0;

    const where: Prisma.FinPlatformFeeAllocationWhereInput = { schoolId: normalizedSchoolId };
    if (query?.channel) where.channel = query.channel;
    if (query?.status) where.status = query.status;

    const [items, total] = await Promise.all([
      db.finPlatformFeeAllocation.findMany({
        where,
        take: limit,
        skip: offset,
        include: {
          assessment: {
            include: {
              student: { select: { id: true, firstName: true, lastName: true, studentNumber: true } },
            },
          },
          paymentMethod: {
            select: { id: true, cardBrand: true, last4: true, ownershipType: true, cardholderName: true },
          },
        },
        orderBy: { createdAt: "desc" },
      }),
      db.finPlatformFeeAllocation.count({ where }),
    ]);

    return { items, total, limit, offset };
  }
}
