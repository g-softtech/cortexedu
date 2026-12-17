import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from "@nestjs/common";
import {
  db,
  Prisma,
  FinDisputeStatus,
  FinDisputeDecision,
  FinAllocationStatus,
  FinAllocationType,
} from "@schoolos/database";
import {
  OpenDisputeDto,
  ResolveDisputeDto,
  QueryDisputesDto,
} from "../dto/platform-fee-reconciliation.dto.js";
import { PlatformFeeAllocationSubledgerService } from "./platform-fee-allocation-subledger.service.js";

@Injectable()
export class PlatformFeeDisputeService {
  constructor(
    private readonly subledgerService: PlatformFeeAllocationSubledgerService
  ) {}

  /**
   * Row-level locking helper: acquires exclusive row lock on dispute
   * to guarantee zero race conditions during concurrent resolutions.
   */
  private async lockDispute(
    tx: Prisma.TransactionClient,
    disputeId: string,
    schoolId: string
  ) {
    const rows = await tx.$queryRaw<any[]>`
      SELECT id, "tenantId", "schoolId", "allocationId", "assessmentId",
             "disputeReference", "providerDisputeRef", provider, "disputeType",
             "disputedAmount", status
      FROM fin_platform_fee_disputes
      WHERE id = ${disputeId} AND "schoolId" = ${schoolId}
      FOR UPDATE;
    `;
    if (!rows || rows.length === 0) {
      throw new NotFoundException(`Dispute ${disputeId} not found in school ${schoolId}.`);
    }
    return rows[0];
  }

  /**
   * Open a formal payment dispute or chargeback investigation.
   * Immediately flags the allocation as DISPUTED, segregating funds from freely available settlement.
   */
  async openDispute(userId: string, schoolId: string, dto: OpenDisputeDto) {
    return db.$transaction(async (tx) => {
      const allocation = await tx.finPlatformFeeAllocation.findUnique({
        where: { id: dto.allocationId },
        include: { assessment: true },
      });

      if (!allocation) {
        throw new NotFoundException(`Allocation ${dto.allocationId} not found.`);
      }

      if (allocation.schoolId !== schoolId) {
        throw new ForbiddenException("Cross-school dispute creation is strictly forbidden.");
      }

      if (
        allocation.status === FinAllocationStatus.REVERSED ||
        allocation.status === FinAllocationStatus.REFUNDED ||
        allocation.status === FinAllocationStatus.CHARGED_BACK
      ) {
        throw new BadRequestException(
          `Cannot dispute an allocation that is already in status '${allocation.status}'.`
        );
      }

      // Check for existing active dispute
      const existingDispute = await tx.finPlatformFeeDispute.findFirst({
        where: {
          allocationId: dto.allocationId,
          status: { in: [FinDisputeStatus.OPEN_UNDER_REVIEW, FinDisputeStatus.EVIDENCE_SUBMITTED] },
        },
      });

      if (existingDispute) {
        throw new ConflictException(
          `An active dispute (${existingDispute.disputeReference}) already exists for this allocation.`
        );
      }

      const allocatedAmount = Number(allocation.allocatedAmount);
      if (dto.disputedAmount <= 0 || dto.disputedAmount > allocatedAmount) {
        throw new BadRequestException(
          `Disputed amount ₦${dto.disputedAmount} cannot exceed allocation amount ₦${allocatedAmount}.`
        );
      }

      // Update allocation status to DISPUTED to distinguish from settled funds
      await tx.finPlatformFeeAllocation.update({
        where: { id: dto.allocationId },
        data: {
          status: FinAllocationStatus.DISPUTED,
          disputeReference: dto.disputeReference,
        },
      });

      // Create dispute record
      const dispute = await tx.finPlatformFeeDispute.create({
        data: {
          tenantId: allocation.tenantId,
          schoolId: allocation.schoolId,
          allocationId: allocation.id,
          assessmentId: allocation.assessmentId,
          disputeReference: dto.disputeReference,
          providerDisputeRef: dto.providerDisputeRef || null,
          provider: dto.provider || null,
          disputeType: dto.disputeType,
          disputedAmount: dto.disputedAmount,
          currency: "NGN",
          status: FinDisputeStatus.OPEN_UNDER_REVIEW,
          evidenceDeadline: dto.evidenceDeadline ? new Date(dto.evidenceDeadline) : null,
          assignedActorId: userId,
          resolutionNotes: dto.notes || undefined,
        },
      });

      return {
        dispute,
        allocationUpdatedStatus: FinAllocationStatus.DISPUTED,
      };
    });
  }

  /**
   * Query disputes for a school.
   */
  async getDisputes(schoolId: string, query?: QueryDisputesDto) {
    const normalizedSchoolId = (schoolId || "").trim();
    if (!normalizedSchoolId) {
      throw new BadRequestException("schoolId is required to query school disputes.");
    }
    const where: Prisma.FinPlatformFeeDisputeWhereInput = { schoolId: normalizedSchoolId };

    if (query?.status) where.status = query.status;
    if (query?.disputeType) where.disputeType = query.disputeType;

    const limit = query?.limit ? parseInt(query.limit, 10) : 50;
    const offset = query?.offset ? parseInt(query.offset, 10) : 0;

    const [total, disputes] = await Promise.all([
      db.finPlatformFeeDispute.count({ where }),
      db.finPlatformFeeDispute.findMany({
        where,
        orderBy: { createdAt: "desc" },
        take: limit,
        skip: offset,
        include: {
          assessment: {
            select: {
              id: true,
              assessedAmount: true,
              outstandingAmount: true,
              recoveredAmount: true,
              student: { select: { id: true, firstName: true, lastName: true, studentNumber: true } },
            },
          },
          allocation: {
            select: {
              id: true,
              clientReference: true,
              providerReference: true,
              channel: true,
              allocatedAmount: true,
              status: true,
            },
          },
        },
      }),
    ]);

    return { total, limit, offset, disputes };
  }

  /**
   * Resolve a dispute.
   * STRICT: Requires Platform Operator / Super Admin role.
   */
  async resolveDispute(
    userId: string,
    schoolId: string,
    disputeId: string,
    dto: ResolveDisputeDto
  ) {
    return db.$transaction(async (tx) => {
      const dispute = await this.lockDispute(tx, disputeId, schoolId);

      if (
        dispute.status === FinDisputeStatus.ACCEPTED_REVERSED ||
        dispute.status === FinDisputeStatus.REJECTED_DEFENDED ||
        dispute.status === FinDisputeStatus.SETTLED
      ) {
        throw new BadRequestException(
          `Dispute ${dispute.disputeReference} is already resolved with status '${dispute.status}'.`
        );
      }

      if (dto.decision === FinDisputeDecision.ACCEPT_LIABILITY_RESTORED) {
        // 1. Accept dispute: record compensating chargeback entry and restore assessment liability
        const compClientRef = dto.compensatingClientRef || `CB-DISP-${dispute.disputeReference}-${Date.now()}`;
        const compensatingAllocation = await this.subledgerService.recordCompensatingEntry(
          userId,
          schoolId,
          dispute.allocationId,
          {
            compensationType: FinAllocationType.CHARGEBACK,
            amount: Number(dispute.disputedAmount),
            clientReference: compClientRef,
            reason: `Dispute accepted: ${dto.resolutionNotes}`,
            disputeReference: dispute.disputeReference,
          },
          tx
        );

        const updatedDispute = await tx.finPlatformFeeDispute.update({
          where: { id: disputeId },
          data: {
            status: FinDisputeStatus.ACCEPTED_REVERSED,
            decision: FinDisputeDecision.ACCEPT_LIABILITY_RESTORED,
            decisionAt: new Date(),
            decisionBy: userId,
            resolutionNotes: dto.resolutionNotes,
            compensatingAllocationId: compensatingAllocation.id,
          },
        });

        return {
          dispute: updatedDispute,
          decision: FinDisputeDecision.ACCEPT_LIABILITY_RESTORED,
          compensatingAllocation,
        };
      } else {
        // 2. Reject dispute (defended successfully): restore allocation to settled status
        await tx.finPlatformFeeAllocation.update({
          where: { id: dispute.allocationId },
          data: {
            status: FinAllocationStatus.SETTLEMENT_CONFIRMED,
          },
        });

        const updatedDispute = await tx.finPlatformFeeDispute.update({
          where: { id: disputeId },
          data: {
            status: FinDisputeStatus.REJECTED_DEFENDED,
            decision: FinDisputeDecision.REJECT_MAINTAIN_RECOVERY,
            decisionAt: new Date(),
            decisionBy: userId,
            resolutionNotes: dto.resolutionNotes,
          },
        });

        return {
          dispute: updatedDispute,
          decision: FinDisputeDecision.REJECT_MAINTAIN_RECOVERY,
        };
      }
    });
  }
}
