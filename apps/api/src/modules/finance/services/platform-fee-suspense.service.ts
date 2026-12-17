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
  FinSuspenseReason,
  FinSuspenseStatus,
  FinSuspenseResolutionType,
  FinAllocationChannel,
  FinAllocationType,
  FinAllocationStatus,
  FinPaymentSettlementStatus,
} from "@schoolos/database";
import {
  QuerySuspenseDto,
  ResolveSuspenseRefundDto,
  ResolveSuspenseReallocateDto,
  ResolveSuspenseCreditDto,
} from "../dto/platform-fee-reconciliation.dto.js";
import { PlatformFeeAllocationSubledgerService } from "./platform-fee-allocation-subledger.service.js";

export interface CreateSuspenseParams {
  tenantId: string;
  schoolId: string;
  academicTermId?: string | null;
  originatingAllocationId?: string | null;
  assessmentId?: string | null;
  suspenseReference: string;
  providerReference?: string | null;
  channel: FinAllocationChannel;
  amount: number;
  reason: FinSuspenseReason;
  metadata?: any;
}

@Injectable()
export class PlatformFeeSuspenseService {
  constructor(
    private readonly subledgerService: PlatformFeeAllocationSubledgerService
  ) {}

  /**
   * Row-level locking helper: acquires exclusive row lock on suspense entry
   * to guarantee zero race conditions during concurrent resolutions.
   */
  private async lockSuspenseEntry(
    tx: Prisma.TransactionClient,
    suspenseId: string,
    schoolId: string
  ) {
    const rows = await tx.$queryRaw<any[]>`
      SELECT id, "tenantId", "schoolId", "academicTermId", "originatingAllocationId",
             "assessmentId", "suspenseReference", "providerReference", channel,
             amount, status
      FROM fin_platform_fee_suspense_entries
      WHERE id = ${suspenseId} AND "schoolId" = ${schoolId}
      FOR UPDATE;
    `;
    if (!rows || rows.length === 0) {
      throw new NotFoundException(`Suspense entry ${suspenseId} not found in school ${schoolId}.`);
    }
    return rows[0];
  }

  /**
   * Record excess or unallocated funds in the auditable suspense ledger.
   * Ensures excess money is never silently classified as platform revenue.
   */
  async recordSuspenseEntry(
    params: CreateSuspenseParams,
    prismaTx?: Prisma.TransactionClient
  ) {
    const client = prismaTx || db;

    if (params.amount <= 0) {
      throw new BadRequestException("Suspense amount must be greater than zero.");
    }

    // Idempotency check on suspenseReference
    const existing = await client.finPlatformFeeSuspenseEntry.findUnique({
      where: { suspenseReference: params.suspenseReference },
    });

    if (existing) {
      if (Number(existing.amount) === params.amount) {
        return existing;
      }
      throw new ConflictException(
        `Suspense reference '${params.suspenseReference}' already exists with a different amount (₦${existing.amount}).`
      );
    }

    return client.finPlatformFeeSuspenseEntry.create({
      data: {
        tenantId: params.tenantId,
        schoolId: params.schoolId,
        academicTermId: params.academicTermId || null,
        originatingAllocationId: params.originatingAllocationId || null,
        assessmentId: params.assessmentId || null,
        suspenseReference: params.suspenseReference,
        providerReference: params.providerReference || null,
        channel: params.channel,
        amount: params.amount,
        currency: "NGN",
        reason: params.reason,
        status: FinSuspenseStatus.OPEN_PENDING_INVESTIGATION,
        metadata: params.metadata || undefined,
      },
    });
  }

  /**
   * Query suspense entries for a specific school.
   */
  async getSchoolSuspenseEntries(schoolId: string, query?: QuerySuspenseDto) {
    const normalizedSchoolId = (schoolId || "").trim();
    if (!normalizedSchoolId) {
      throw new BadRequestException("schoolId is required to query school suspense entries.");
    }
    const where: Prisma.FinPlatformFeeSuspenseEntryWhereInput = { schoolId: normalizedSchoolId };

    if (query?.status) where.status = query.status;
    if (query?.reason) where.reason = query.reason;
    if (query?.academicTermId) where.academicTermId = query.academicTermId;

    const limit = query?.limit ? parseInt(query.limit, 10) : 50;
    const offset = query?.offset ? parseInt(query.offset, 10) : 0;

    const [total, entries] = await Promise.all([
      db.finPlatformFeeSuspenseEntry.count({ where }),
      db.finPlatformFeeSuspenseEntry.findMany({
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
              student: { select: { id: true, firstName: true, lastName: true, studentNumber: true } },
            },
          },
          originatingAllocation: {
            select: {
              id: true,
              clientReference: true,
              providerReference: true,
              allocatedAmount: true,
              status: true,
            },
          },
        },
      }),
    ]);

    return { total, limit, offset, entries };
  }

  /**
   * Calculate authoritative suspense summary for a school.
   */
  async getSchoolSuspenseSummary(schoolId: string) {
    const normalizedSchoolId = (schoolId || "").trim();
    if (!normalizedSchoolId) {
      throw new BadRequestException("schoolId is required to summarize school suspense entries.");
    }
    const entries = await db.finPlatformFeeSuspenseEntry.findMany({
      where: { schoolId: normalizedSchoolId },
    });

    let totalOpenSuspense = 0;
    let totalResolvedRefunded = 0;
    let totalResolvedReallocated = 0;
    let totalResolvedCredit = 0;
    let openCount = 0;
    let resolvedCount = 0;

    for (const e of entries) {
      const amt = Number(e.amount);
      if (e.status === FinSuspenseStatus.OPEN_PENDING_INVESTIGATION) {
        totalOpenSuspense += amt;
        openCount++;
      } else if (e.status === FinSuspenseStatus.RESOLVED_REFUNDED) {
        totalResolvedRefunded += Number(e.resolvedAmount || amt);
        resolvedCount++;
      } else if (e.status === FinSuspenseStatus.RESOLVED_REALLOCATED) {
        totalResolvedReallocated += Number(e.resolvedAmount || amt);
        resolvedCount++;
      } else if (e.status === FinSuspenseStatus.RESOLVED_CREDIT_APPLIED) {
        totalResolvedCredit += Number(e.resolvedAmount || amt);
        resolvedCount++;
      }
    }

    return {
      schoolId,
      totalEntries: entries.length,
      openCount,
      resolvedCount,
      totalOpenSuspense: Math.round(totalOpenSuspense * 100) / 100,
      totalResolvedRefunded: Math.round(totalResolvedRefunded * 100) / 100,
      totalResolvedReallocated: Math.round(totalResolvedReallocated * 100) / 100,
      totalResolvedCredit: Math.round(totalResolvedCredit * 100) / 100,
      netActiveLiabilityAdjustment: Math.round(totalOpenSuspense * 100) / 100,
    };
  }

  /**
   * Resolve suspense entry via external bank/provider refund.
   * STRICT: Requires Platform Operator / Super Admin role.
   */
  async resolveSuspenseRefund(
    userId: string,
    schoolId: string,
    suspenseId: string,
    dto: ResolveSuspenseRefundDto
  ) {
    return db.$transaction(async (tx) => {
      const entry = await this.lockSuspenseEntry(tx, suspenseId, schoolId);

      if (entry.status !== FinSuspenseStatus.OPEN_PENDING_INVESTIGATION) {
        throw new BadRequestException(
          `Suspense entry is already in status '${entry.status}' and cannot be refunded.`
        );
      }

      const availableAmount = Number(entry.amount);
      if (dto.refundAmount <= 0 || dto.refundAmount > availableAmount) {
        throw new BadRequestException(
          `Refund amount ₦${dto.refundAmount} cannot exceed available suspense amount ₦${availableAmount}.`
        );
      }

      return tx.finPlatformFeeSuspenseEntry.update({
        where: { id: suspenseId },
        data: {
          status: FinSuspenseStatus.RESOLVED_REFUNDED,
          resolutionType: FinSuspenseResolutionType.REFUND,
          resolvedAmount: dto.refundAmount,
          resolvedAt: new Date(),
          resolvedBy: userId,
          resolutionReference: dto.refundReference,
          resolutionNotes: dto.reasonNotes || "Authorized refund to originating remitter",
        },
      });
    });
  }

  /**
   * Resolve suspense entry by reallocating to an outstanding student assessment.
   * STRICT: Requires Platform Operator / Super Admin role.
   */
  async resolveSuspenseReallocate(
    userId: string,
    schoolId: string,
    suspenseId: string,
    dto: ResolveSuspenseReallocateDto
  ) {
    return db.$transaction(async (tx) => {
      const entry = await this.lockSuspenseEntry(tx, suspenseId, schoolId);

      if (entry.status !== FinSuspenseStatus.OPEN_PENDING_INVESTIGATION) {
        throw new BadRequestException(
          `Suspense entry is in status '${entry.status}' and cannot be reallocated.`
        );
      }

      const availableAmount = Number(entry.amount);
      if (dto.reallocateAmount <= 0 || dto.reallocateAmount > availableAmount) {
        throw new BadRequestException(
          `Reallocation amount ₦${dto.reallocateAmount} cannot exceed available suspense amount ₦${availableAmount}.`
        );
      }

      // Allocate against the target assessment using subledger service
      const allocationResult = await this.subledgerService.allocateRecovery(
        userId,
        schoolId,
        {
          assessmentId: dto.targetAssessmentId,
          channel: entry.channel,
          allocatedAmount: dto.reallocateAmount,
          clientReference: dto.clientReference,
          providerReference: entry.providerReference || `SUSP-REALLOC-${entry.suspenseReference}`,
          notes: `Reallocated from suspense entry ${entry.suspenseReference}. ${dto.reasonNotes || ""}`,
        },
        tx
      );

      // Update suspense entry
      const updatedEntry = await tx.finPlatformFeeSuspenseEntry.update({
        where: { id: suspenseId },
        data: {
          status: FinSuspenseStatus.RESOLVED_REALLOCATED,
          resolutionType: FinSuspenseResolutionType.REALLOCATE_ASSESSMENT,
          resolvedAmount: dto.reallocateAmount,
          resolvedAt: new Date(),
          resolvedBy: userId,
          resolutionReference: dto.clientReference,
          resolutionNotes: dto.reasonNotes || "Authorized reallocation to student assessment",
          targetAssessmentId: dto.targetAssessmentId,
          targetAllocationId: allocationResult.allocation.id,
        },
      });

      return {
        suspenseEntry: updatedEntry,
        allocation: allocationResult.allocation,
        assessmentAfter: allocationResult.assessmentAfter,
      };
    });
  }

  /**
   * Resolve suspense entry by converting into a credit adjustment balance.
   */
  async resolveSuspenseCredit(
    userId: string,
    schoolId: string,
    suspenseId: string,
    dto: ResolveSuspenseCreditDto
  ) {
    return db.$transaction(async (tx) => {
      const entry = await this.lockSuspenseEntry(tx, suspenseId, schoolId);

      if (entry.status !== FinSuspenseStatus.OPEN_PENDING_INVESTIGATION) {
        throw new BadRequestException(
          `Suspense entry is in status '${entry.status}' and cannot be credited.`
        );
      }

      const availableAmount = Number(entry.amount);
      if (dto.creditAmount <= 0 || dto.creditAmount > availableAmount) {
        throw new BadRequestException(
          `Credit amount ₦${dto.creditAmount} cannot exceed available suspense amount ₦${availableAmount}.`
        );
      }

      return tx.finPlatformFeeSuspenseEntry.update({
        where: { id: suspenseId },
        data: {
          status: FinSuspenseStatus.RESOLVED_CREDIT_APPLIED,
          resolutionType: FinSuspenseResolutionType.CREDIT_BALANCE,
          resolvedAmount: dto.creditAmount,
          resolvedAt: new Date(),
          resolvedBy: userId,
          resolutionReference: dto.creditReference,
          resolutionNotes: dto.reasonNotes || "Authorized credit adjustment applied to school ledger",
        },
      });
    });
  }
}
