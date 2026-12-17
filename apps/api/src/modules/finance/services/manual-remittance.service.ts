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
  FinManualRemittanceStatus,
  FinAllocationChannel,
} from "@schoolos/database";
import {
  SubmitManualRemittanceClaimDto,
  VerifyManualRemittanceClaimDto,
  RejectManualRemittanceClaimDto,
  QueryManualRemittancesDto,
} from "../dto/platform-fee-reconciliation.dto.js";
import { PlatformFeeAllocationSubledgerService } from "./platform-fee-allocation-subledger.service.js";

@Injectable()
export class ManualRemittanceService {
  constructor(
    private readonly subledgerService: PlatformFeeAllocationSubledgerService
  ) {}

  /**
   * Row-level locking helper: acquires exclusive row lock on remittance claim
   * to guarantee zero race conditions during concurrent verification.
   */
  private async lockClaim(
    tx: Prisma.TransactionClient,
    claimId: string,
    schoolId: string
  ) {
    const rows = await tx.$queryRaw<any[]>`
      SELECT id, "tenantId", "schoolId", "claimReference", "assessmentId",
             "academicTermId", "claimedAmount", currency, "depositorName",
             "bankName", "tellerOrTransactionRef", "paymentDate", status
      FROM fin_manual_remittance_claims
      WHERE id = ${claimId} AND "schoolId" = ${schoolId}
      FOR UPDATE;
    `;
    if (!rows || rows.length === 0) {
      throw new NotFoundException(`Remittance claim ${claimId} not found in school ${schoolId}.`);
    }
    return rows[0];
  }

  /**
   * School user submits a manual bank remittance claim.
   * STRICT GOVERNANCE INVARIANT:
   * The claim is placed in PENDING_VERIFICATION.
   * It NEVER updates student assessment balances or clears liabilities upon submission.
   */
  async submitClaim(userId: string, schoolId: string, dto: SubmitManualRemittanceClaimDto) {
    const school = await db.school.findUnique({ where: { id: schoolId } });
    if (!school) {
      throw new NotFoundException(`School ${schoolId} not found.`);
    }

    if (dto.claimedAmount <= 0) {
      throw new BadRequestException("Claimed remittance amount must be greater than zero.");
    }

    // Check duplicate teller or bank reference
    const existingRef = await db.finManualRemittanceClaim.findUnique({
      where: { tellerOrTransactionRef: dto.tellerOrTransactionRef },
    });

    if (existingRef) {
      throw new ConflictException(
        `A remittance claim with teller/transaction reference '${dto.tellerOrTransactionRef}' has already been submitted (Claim ID: ${existingRef.claimReference}). Duplicate teller submission is strictly rejected.`
      );
    }

    // If assessmentId is specified, verify it belongs to this school
    if (dto.assessmentId) {
      const assessment = await db.finPlatformFeeAssessment.findUnique({
        where: { id: dto.assessmentId },
      });
      if (!assessment || assessment.schoolId !== schoolId) {
        throw new BadRequestException("Specified assessment not found or belongs to another school.");
      }
    }

    const claimReference = `REM-CLM-${Date.now().toString().slice(-6)}-${Math.random().toString(36).substring(2, 6).toUpperCase()}`;

    const claim = await db.finManualRemittanceClaim.create({
      data: {
        tenantId: school.tenantId,
        schoolId,
        claimReference,
        assessmentId: dto.assessmentId || null,
        academicTermId: dto.academicTermId || null,
        claimedAmount: dto.claimedAmount,
        currency: "NGN",
        depositorName: dto.depositorName,
        bankName: dto.bankName,
        bankAccountNumber: dto.bankAccountNumber || null,
        tellerOrTransactionRef: dto.tellerOrTransactionRef,
        paymentDate: new Date(dto.paymentDate),
        status: FinManualRemittanceStatus.PENDING_VERIFICATION,
        submittedBy: userId,
        metadata: dto.notes ? { notes: dto.notes } : undefined,
      },
    });

    return {
      claim,
      message:
        "Manual remittance claim submitted successfully and is PENDING_VERIFICATION. Platform liability remains unchanged until verified by a Platform Operator against bank records.",
    };
  }

  /**
   * Query remittance claims for a school.
   */
  async getClaims(schoolId: string, query?: QueryManualRemittancesDto) {
    const normalizedSchoolId = (schoolId || "").trim();
    if (!normalizedSchoolId) {
      throw new BadRequestException("schoolId is required to query school remittance claims.");
    }
    const where: Prisma.FinManualRemittanceClaimWhereInput = { schoolId: normalizedSchoolId };

    if (query?.status) where.status = query.status;

    const limit = query?.limit ? parseInt(query.limit, 10) : 50;
    const offset = query?.offset ? parseInt(query.offset, 10) : 0;

    const [total, claims] = await Promise.all([
      db.finManualRemittanceClaim.count({ where }),
      db.finManualRemittanceClaim.findMany({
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
        },
      }),
    ]);

    return { total, limit, offset, claims };
  }

  /**
   * Verify and allocate a manual remittance claim.
   * STRICT: Requires Platform Operator / Super Admin role.
   * Only upon authorized bank clearance does this create a confirmed subledger allocation.
   */
  async verifyAndAllocateClaim(
    userId: string,
    schoolId: string,
    claimId: string,
    dto: VerifyManualRemittanceClaimDto
  ) {
    return db.$transaction(async (tx) => {
      const claim = await this.lockClaim(tx, claimId, schoolId);

      if (claim.status === FinManualRemittanceStatus.ALLOCATED) {
        throw new ConflictException(
          `Remittance claim ${claim.claimReference} has already been verified and allocated.`
        );
      }

      if (claim.status === FinManualRemittanceStatus.REJECTED) {
        throw new BadRequestException(
          `Cannot allocate a rejected remittance claim (${claim.claimReference}).`
        );
      }

      if (!dto.verificationEvidence || dto.verificationEvidence.trim().length === 0) {
        throw new BadRequestException(
          "Independent verification evidence (e.g. bank statement line reference) is required to verify manual remittance."
        );
      }

      let targetAssessmentId = dto.targetAssessmentId || claim.assessmentId;
      if (!targetAssessmentId) {
        // If no specific assessment was bound, pick the oldest outstanding assessment for this school
        const oldestAssessment = await tx.finPlatformFeeAssessment.findFirst({
          where: { schoolId, outstandingAmount: { gt: 0 } },
          orderBy: { createdAt: "asc" },
        });

        if (!oldestAssessment) {
          throw new BadRequestException(
            "No outstanding student assessments found for this school to allocate remittance against."
          );
        }
        targetAssessmentId = oldestAssessment.id;
      }

      // Allocate via subledger service
      const clientReference = `REM-ALLOC-${claim.claimReference}`;
      const allocationResult = await this.subledgerService.allocateRecovery(
        userId,
        schoolId,
        {
          assessmentId: targetAssessmentId,
          channel: FinAllocationChannel.MANUAL_REMITTANCE,
          allocatedAmount: Number(claim.claimedAmount),
          clientReference,
          providerReference: claim.tellerOrTransactionRef,
          notes: `Verified manual remittance: ${dto.notes || ""} [Evidence: ${dto.verificationEvidence}]`,
        },
        tx
      );

      // Transition claim to ALLOCATED
      const updatedClaim = await tx.finManualRemittanceClaim.update({
        where: { id: claimId },
        data: {
          status: FinManualRemittanceStatus.ALLOCATED,
          verifiedBy: userId,
          verifiedAt: new Date(),
          verificationEvidence: dto.verificationEvidence,
          allocationId: allocationResult.allocation.id,
        },
      });

      return {
        claim: updatedClaim,
        allocation: allocationResult.allocation,
        assessmentAfter: allocationResult.assessmentAfter,
      };
    });
  }

  /**
   * Reject a fraudulent or unconfirmed remittance claim.
   * STRICT: Requires Platform Operator / Super Admin role.
   */
  async rejectClaim(
    userId: string,
    schoolId: string,
    claimId: string,
    dto: RejectManualRemittanceClaimDto
  ) {
    return db.$transaction(async (tx) => {
      const claim = await this.lockClaim(tx, claimId, schoolId);

      if (claim.status === FinManualRemittanceStatus.ALLOCATED) {
        throw new BadRequestException(
          `Cannot reject an already ALLOCATED remittance claim (${claim.claimReference}).`
        );
      }

      const updatedClaim = await tx.finManualRemittanceClaim.update({
        where: { id: claimId },
        data: {
          status: FinManualRemittanceStatus.REJECTED,
          verifiedBy: userId,
          verifiedAt: new Date(),
          rejectionReason: dto.rejectionReason,
        },
      });

      return {
        claim: updatedClaim,
        message: "Remittance claim has been formally rejected.",
      };
    });
  }
}
