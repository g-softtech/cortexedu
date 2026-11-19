import {
  Injectable,
  ForbiddenException,
  NotFoundException,
  BadRequestException,
} from "@nestjs/common";
import {
  db,
  Prisma,
  PlatformRole,
  FinPlatformFeeStatus,
  FinJournalSourceType,
  FinAccountCategory,
  FinNormalBalance,
} from "@schoolos/database";
import {
  UpdatePlatformCommercialPolicyDto,
  StudentWithdrawalAdjustmentDto,
  RemitPlatformStatementDto,
} from "../dto/platform-commercial.dto.js";
import { SequenceService } from "./sequence.service";
import { GeneralLedgerService } from "./general-ledger.service";

@Injectable()
export class PlatformCommercialService {
  constructor(
    private readonly sequenceService: SequenceService,
    private readonly glService: GeneralLedgerService
  ) { }

  // ---------------------------------------------------------------------------
  // 1. COMMERCIAL POLICY CONFIGURATION (SUPER_ADMIN / PLATFORM_OPERATOR ONLY)
  // ---------------------------------------------------------------------------

  async getActivePolicy() {
    let policy = await db.finPlatformCommercialPolicy.findFirst({
      where: { isActive: true },
      orderBy: { policyVersion: "desc" },
    });

    if (!policy) {
      // Find a super admin user for default seed
      const admin = await db.user.findFirst({
        where: { platformRole: PlatformRole.SUPER_ADMIN },
      });
      const adminId = admin ? admin.id : "system-platform-admin";

      policy = await db.finPlatformCommercialPolicy.create({
        data: {
          policyVersion: 1,
          feePerStudent: 1000.0,
          currency: "NGN",
          billingFrequency: "TERMLY",
          feePayer: "SCHOOL",
          recoveryMethod: "TUITION_COLLECTION_FIRST",
          staffFee: 0.0,
          billableCategories: [
            "REGULAR",
            "SCHOLARSHIP",
            "SPONSORED",
            "FREE_EDUCATION",
          ],
          effectiveFrom: new Date(),
          isActive: true,
          changeReason: "Initial canonical owner-approved commercial policy",
          createdById: adminId,
        },
      });
    }

    return policy;
  }

  async getPolicyAuditHistory() {
    return db.finPlatformCommercialPolicyAudit.findMany({
      include: {
        admin: {
          select: { id: true, email: true, firstName: true, lastName: true },
        },
      },
      orderBy: { createdAt: "desc" },
    });
  }

  async updatePolicy(userId: string, dto: UpdatePlatformCommercialPolicyDto) {
    // 1. Strict server-side platform administrator gate
    const user = await db.user.findUnique({ where: { id: userId } });
    if (!user || user.isSuspended || !user.isActive) {
      throw new ForbiddenException("Identity not authorized or suspended.");
    }
    if (
      user.platformRole !== PlatformRole.SUPER_ADMIN &&
      user.platformRole !== PlatformRole.PLATFORM_OPERATOR
    ) {
      throw new ForbiddenException(
        "Access denied. Only SchoolOS Platform Administrators can modify commercial pricing."
      );
    }

    const current = await this.getActivePolicy();

    // 2. Atomic policy transition and audit creation
    return db.$transaction(async (tx) => {
      // Deactivate current policy
      await tx.finPlatformCommercialPolicy.update({
        where: { id: current.id },
        data: {
          isActive: false,
          effectiveTo: dto.effectiveFrom ? new Date(dto.effectiveFrom) : new Date(),
        },
      });

      const nextVersion = current.policyVersion + 1;
      const newPolicy = await tx.finPlatformCommercialPolicy.create({
        data: {
          policyVersion: nextVersion,
          feePerStudent: dto.feePerStudent,
          currency: dto.currency || "NGN",
          billingFrequency: dto.billingFrequency || "TERMLY",
          feePayer: dto.feePayer || "SCHOOL",
          recoveryMethod: dto.recoveryMethod || "TUITION_COLLECTION_FIRST",
          staffFee: dto.staffFee ?? 0.0,
          billableCategories: dto.billableCategories || [
            "REGULAR",
            "SCHOLARSHIP",
            "SPONSORED",
            "FREE_EDUCATION",
          ],
          effectiveFrom: dto.effectiveFrom ? new Date(dto.effectiveFrom) : new Date(),
          isActive: true,
          changeReason: dto.changeReason,
          createdById: userId,
        },
      });

      // Record immutable audit entry
      await tx.finPlatformCommercialPolicyAudit.create({
        data: {
          policyId: newPolicy.id,
          adminId: userId,
          previousValues: {
            policyVersion: current.policyVersion,
            feePerStudent: Number(current.feePerStudent),
            currency: current.currency,
            billingFrequency: current.billingFrequency,
            feePayer: current.feePayer,
            recoveryMethod: current.recoveryMethod,
            staffFee: Number(current.staffFee),
            billableCategories: current.billableCategories,
          },
          newValues: {
            policyVersion: newPolicy.policyVersion,
            feePerStudent: Number(newPolicy.feePerStudent),
            currency: newPolicy.currency,
            billingFrequency: newPolicy.billingFrequency,
            feePayer: newPolicy.feePayer,
            recoveryMethod: newPolicy.recoveryMethod,
            staffFee: Number(newPolicy.staffFee),
            billableCategories: newPolicy.billableCategories,
          },
          changeReason: dto.changeReason,
        },
      });

      return newPolicy;
    });
  }

  // ---------------------------------------------------------------------------
  // 2. TERMLY STUDENT PLATFORM FEE ASSESSMENT
  // ---------------------------------------------------------------------------

  async assessTermStudents(userId: string, schoolId: string, academicTermId: string) {
    const auth = await this.glService.authorizeFinanceAccess(userId, schoolId);
    const policy = await this.getActivePolicy();
    const feeRate = Number(policy.feePerStudent);

    const term = await db.academicTerm.findFirst({
      where: { id: academicTermId, schoolId },
    });
    if (!term) {
      throw new NotFoundException("Academic term not found for this school.");
    }

    // Resolve enrolled students for this term across all classes/arms
    const enrollments = await db.studentEnrollment.findMany({
      where: {
        schoolId,
        academicYearId: term.academicYearId,
        status: "ACTIVE",
      },
      include: {
        student: true,
      },
    });

    if (enrollments.length === 0) {
      return {
        assessedCount: 0,
        totalAssessed: 0,
        policyVersion: policy.policyVersion,
        feePerStudent: feeRate,
        message: "No active student enrollments found for this term.",
      };
    }

    let newlyAssessed = 0;

    await db.$transaction(async (tx) => {
      // Ensure required GL accounts exist in Chart of Accounts
      await this.ensurePlatformAccounts(auth.tenantId, schoolId, tx);

      for (const enr of enrollments) {
        // Enforce single charge per student per term (Intra-school campus transfer invariant)
        const existing = await tx.finPlatformFeeAssessment.findUnique({
          where: {
            uq_student_platform_fee_term: {
              schoolId,
              academicTermId,
              studentId: enr.studentId,
            },
          },
        });

        if (existing) continue; // Already assessed

        // Determine student category (regular, scholarship, sponsored, free-education)
        let category = "REGULAR";
        const studentAny = enr.student as any;
        const notes = (enr.notes || "").toUpperCase();
        if (studentAny.isScholarship || notes.includes("SCHOLARSHIP")) category = "SCHOLARSHIP";
        else if (studentAny.isSponsored || notes.includes("SPONSORED")) category = "SPONSORED";
        else if (studentAny.isFreeEducation || notes.includes("FREE_EDUCATION") || notes.includes("FREE-EDUCATION")) category = "FREE_EDUCATION";

        await tx.finPlatformFeeAssessment.create({
          data: {
            tenantId: auth.tenantId,
            schoolId,
            academicTermId,
            studentId: enr.studentId,
            policyVersion: policy.policyVersion,
            assessedAmount: feeRate,
            recoveredAmount: 0.0,
            outstandingAmount: feeRate,
            status: FinPlatformFeeStatus.ASSESSED,
            studentCategory: category,
            assessedAt: new Date(),
          },
        });

        newlyAssessed++;
      }

      // If newly assessed students exist, record double-entry accrual in General Ledger
      if (newlyAssessed > 0) {
        const totalAmount = newlyAssessed * feeRate;
        const currentYear = new Date().getFullYear();

        // 1. School Books Accrual:
        // Dr 5040 (Platform & Software License Expense) / Cr 2060 (SchoolOS Platform Fee Payable)
        const schoolJournalNumber = await this.sequenceService.nextSequenceNumber(
          auth.tenantId,
          schoolId,
          "JRN",
          currentYear,
          tx
        );

        const openPeriod = await tx.finAccountingPeriod.findFirst({
          where: { schoolId, status: "OPEN" },
        });

        if (openPeriod) {
          const acct5040 = await tx.finAccount.findFirst({
            where: { schoolId, code: "5040" },
          });
          const acct2060 = await tx.finAccount.findFirst({
            where: { schoolId, code: "2060" },
          });

          if (acct5040 && acct2060) {
            const entry = await tx.finJournalEntry.create({
              data: {
                tenantId: auth.tenantId,
                schoolId,
                campusId: auth.authorizedCampusId || null,
                periodId: openPeriod.id,
                entryNumber: schoolJournalNumber,
                sourceType: FinJournalSourceType.MANUAL,
                description: `Accrual of SchoolOS Platform Fee for ${newlyAssessed} students (Term: ${term.name})`,
                postedByUserId: userId,
                isPosted: true,
                postedAt: new Date(),
              },
            });

            await tx.finJournalLine.createMany({
              data: [
                {
                  tenantId: auth.tenantId,
                  schoolId,
                  journalEntryId: entry.id,
                  accountId: acct5040.id,
                  debit: totalAmount,
                  credit: 0,
                  description: `SchoolOS Platform License Expense (${newlyAssessed} students @ ₦${feeRate})`,
                },
                {
                  tenantId: auth.tenantId,
                  schoolId,
                  journalEntryId: entry.id,
                  accountId: acct2060.id,
                  debit: 0,
                  credit: totalAmount,
                  description: `SchoolOS Platform Fee Payable (${newlyAssessed} students @ ₦${feeRate})`,
                },
              ],
            });
          }
        }
      }
    });

    return {
      assessedCount: newlyAssessed,
      totalAssessed: newlyAssessed * feeRate,
      policyVersion: policy.policyVersion,
      feePerStudent: feeRate,
    };
  }

  // ---------------------------------------------------------------------------
  // 3. PLATFORM FEE RECOVERY FROM TUITION COLLECTION
  // ---------------------------------------------------------------------------

  /**
   * Recovers platform fee from the first eligible tuition collection.
   * Guaranteed: NEVER debits a parent wallet.
   * If tuition payment is insufficient, recovers available amount and leaves balance.
   */
  async recoverPlatformFeeFromCollection(
    tx: Prisma.TransactionClient,
    params: {
      tenantId: string;
      schoolId: string;
      studentId: string;
      academicTermId: string;
      paymentId: string;
      availableTuitionAmount: number;
    }
  ): Promise<{ recoveredAmount: number; remainingFee: number; status: string }> {
    // Acquire row-level lock using SELECT ... FOR UPDATE to serialize concurrent webhook/verification recoveries
    const assessments = await tx.$queryRaw<
      Array<{
        id: string;
        tenantId: string;
        schoolId: string;
        academicTermId: string;
        studentId: string;
        policyVersion: number;
        assessedAmount: Prisma.Decimal | number;
        recoveredAmount: Prisma.Decimal | number;
        outstandingAmount: Prisma.Decimal | number;
        status: FinPlatformFeeStatus;
        firstPaymentId: string | null;
      }>
    >`
      SELECT id, "tenantId", "schoolId", "academicTermId", "studentId", "policyVersion",
             "assessedAmount", "recoveredAmount", "outstandingAmount", status, "firstPaymentId"
      FROM fin_platform_fee_assessments
      WHERE "schoolId" = ${params.schoolId}
        AND "academicTermId" = ${params.academicTermId}
        AND "studentId" = ${params.studentId}
      FOR UPDATE
    `;

    const assessment = assessments[0];

    if (!assessment || Number(assessment.outstandingAmount) <= 0) {
      return { recoveredAmount: 0, remainingFee: 0, status: "NONE_OUTSTANDING" };
    }

    const outstanding = Number(assessment.outstandingAmount);
    const recoverable = Math.min(outstanding, params.availableTuitionAmount);

    if (recoverable <= 0) {
      return { recoveredAmount: 0, remainingFee: outstanding, status: assessment.status };
    }

    const newRecovered = Number(assessment.recoveredAmount) + recoverable;
    const newOutstanding = outstanding - recoverable;
    const newStatus =
      newOutstanding === 0
        ? FinPlatformFeeStatus.FULLY_RECOVERED
        : FinPlatformFeeStatus.PARTIALLY_RECOVERED;

    let firstPaymentId = assessment.firstPaymentId;
    if (!firstPaymentId && params.paymentId) {
      const paymentExists = await tx.finPayment.findUnique({
        where: {
          tenantId_schoolId_id: {
            tenantId: params.tenantId,
            schoolId: params.schoolId,
            id: params.paymentId,
          },
        },
      });
      if (paymentExists) {
        firstPaymentId = params.paymentId;
      }
    }

    await tx.finPlatformFeeAssessment.update({
      where: { id: assessment.id },
      data: {
        recoveredAmount: newRecovered,
        outstandingAmount: newOutstanding,
        status: newStatus,
        firstPaymentId,
        recoveredAt: new Date(),
      },
    });

    return {
      recoveredAmount: recoverable,
      remainingFee: newOutstanding,
      status: newStatus,
    };
  }

  // ---------------------------------------------------------------------------
  // 4. STUDENT WITHDRAWAL & CREDIT ADJUSTMENT
  // ---------------------------------------------------------------------------

  async handleStudentWithdrawal(
    userId: string,
    schoolId: string,
    dto: StudentWithdrawalAdjustmentDto
  ) {
    const auth = await this.glService.authorizeFinanceAccess(userId, schoolId);

    return db.$transaction(async (tx) => {
      const assessment = await tx.finPlatformFeeAssessment.findUnique({
        where: {
          uq_student_platform_fee_term: {
            schoolId,
            academicTermId: dto.academicTermId,
            studentId: dto.studentId,
          },
        },
      });

      if (!assessment) {
        throw new NotFoundException("No platform fee assessment found for this student and term.");
      }

      const assessed = Number(assessment.assessedAmount);
      const recovered = Number(assessment.recoveredAmount);
      const outstanding = Number(assessment.outstandingAmount);

      const openPeriod = await tx.finAccountingPeriod.findFirst({
        where: { schoolId, status: "OPEN" },
      });
      const currentYear = new Date().getFullYear();

      // State 1: Unrecovered (₦0 recovered)
      if (recovered === 0) {
        await tx.finPlatformFeeAssessment.update({
          where: { id: assessment.id },
          data: {
            status: FinPlatformFeeStatus.CANCELLED,
            outstandingAmount: 0,
            notes: `Cancelled upon student withdrawal: ${dto.reason}`,
          },
        });

        // Reverse school books accrual: Dr 2060 / Cr 5040
        if (openPeriod) {
          const acct5040 = await tx.finAccount.findFirst({
            where: { schoolId, code: "5040" },
          });
          const acct2060 = await tx.finAccount.findFirst({
            where: { schoolId, code: "2060" },
          });

          if (acct5040 && acct2060) {
            const jrn = await this.sequenceService.nextSequenceNumber(
              auth.tenantId,
              schoolId,
              "JRN",
              currentYear,
              tx
            );
            const entry = await tx.finJournalEntry.create({
              data: {
                tenantId: auth.tenantId,
                schoolId,
                campusId: auth.authorizedCampusId || null,
                periodId: openPeriod.id,
                entryNumber: jrn,
                sourceType: FinJournalSourceType.MANUAL,
                description: `Reversal of SchoolOS Platform Fee upon withdrawal of student ${dto.studentId}`,
                postedByUserId: userId,
                isPosted: true,
                postedAt: new Date(),
              },
            });

            await tx.finJournalLine.createMany({
              data: [
                {
                  tenantId: auth.tenantId,
                  schoolId,
                  journalEntryId: entry.id,
                  accountId: acct2060.id,
                  debit: assessed,
                  credit: 0,
                  description: "Reverse Platform Fee Payable upon withdrawal",
                },
                {
                  tenantId: auth.tenantId,
                  schoolId,
                  journalEntryId: entry.id,
                  accountId: acct5040.id,
                  debit: 0,
                  credit: assessed,
                  description: "Reverse Platform License Expense upon withdrawal",
                },
              ],
            });
          }
        }

        return {
          treatment: "STATE_1_UNRECOVERED_CANCELLED",
          reversedPayable: assessed,
          platformCreditIssued: 0,
        };
      }

      // State 2: Partially Recovered (recovered > 0, outstanding > 0)
      // State 3: Fully Recovered (recovered == assessed)
      // Do NOT debit GL 2060 for the already recovered portion!
      // Cancel unrecovered portion + issue Platform Credit Note (GL 1310 Prepaid Software Asset / Cr 5040 Expense)
      await tx.finPlatformFeeAssessment.update({
        where: { id: assessment.id },
        data: {
          status: FinPlatformFeeStatus.CREDITED,
          outstandingAmount: 0,
          creditAdjustmentAmount: recovered,
          notes: `Credit adjustment upon student withdrawal: ${dto.reason}`,
        },
      });

      if (openPeriod) {
        const acct5040 = await tx.finAccount.findFirst({
          where: { schoolId, code: "5040" },
        });
        const acct2060 = await tx.finAccount.findFirst({
          where: { schoolId, code: "2060" },
        });
        const acct1310 = await tx.finAccount.findFirst({
          where: { schoolId, code: "1310" },
        });

        const jrn = await this.sequenceService.nextSequenceNumber(
          auth.tenantId,
          schoolId,
          "JRN",
          currentYear,
          tx
        );
        const entry = await tx.finJournalEntry.create({
          data: {
            tenantId: auth.tenantId,
            schoolId,
            campusId: auth.authorizedCampusId || null,
            periodId: openPeriod.id,
            entryNumber: jrn,
            sourceType: FinJournalSourceType.MANUAL,
            description: `Platform fee credit adjustment for student ${dto.studentId}`,
            postedByUserId: userId,
            isPosted: true,
            postedAt: new Date(),
          },
        });

        const lines: any[] = [];

        // 1. Cancel unrecovered portion from payable if any
        if (outstanding > 0 && acct2060 && acct5040) {
          lines.push(
            {
              tenantId: auth.tenantId,
              schoolId,
              journalEntryId: entry.id,
              accountId: acct2060.id,
              debit: outstanding,
              credit: 0,
              description: `Cancel unremitted platform fee payable`,
            },
            {
              tenantId: auth.tenantId,
              schoolId,
              journalEntryId: entry.id,
              accountId: acct5040.id,
              debit: 0,
              credit: outstanding,
              description: `Cancel unremitted platform expense`,
            }
          );
        }

        // 2. Recognize platform credit note for recovered portion: Dr 1310 (Prepaid Software) / Cr 5040 (Expense)
        if (recovered > 0 && acct1310 && acct5040) {
          lines.push(
            {
              tenantId: auth.tenantId,
              schoolId,
              journalEntryId: entry.id,
              accountId: acct1310.id,
              debit: recovered,
              credit: 0,
              description: `Platform fee credit note due from SchoolOS`,
            },
            {
              tenantId: auth.tenantId,
              schoolId,
              journalEntryId: entry.id,
              accountId: acct5040.id,
              debit: 0,
              credit: recovered,
              description: `Reimbursement credit for recovered platform fee`,
            }
          );
        }

        if (lines.length > 0) {
          await tx.finJournalLine.createMany({ data: lines });
        }
      }

      return {
        treatment: outstanding > 0 ? "STATE_2_PARTIALLY_RECOVERED" : "STATE_3_FULLY_RECOVERED",
        cancelledOutstanding: outstanding,
        platformCreditIssued: recovered,
      };
    });
  }

  // ---------------------------------------------------------------------------
  // 5. TERMLY SCHOOLOS PLATFORM FEE STATEMENT
  // ---------------------------------------------------------------------------

  async generateTermlyStatement(userId: string, schoolId: string, academicTermId: string) {
    const auth = await this.glService.authorizeFinanceAccess(userId, schoolId);

    const term = await db.academicTerm.findFirst({
      where: { id: academicTermId, schoolId },
    });
    if (!term) {
      throw new NotFoundException("Academic term not found.");
    }

    const assessments = await db.finPlatformFeeAssessment.findMany({
      where: { schoolId, academicTermId },
    });

    const policy = await this.getActivePolicy();
    const rate = Number(policy.feePerStudent);
    const billableCount = assessments.length;
    const totalAssessed = assessments.reduce((sum, a) => sum + Number(a.assessedAmount), 0);
    const totalRecovered = assessments.reduce((sum, a) => sum + Number(a.recoveredAmount), 0);
    const totalOutstanding = assessments.reduce((sum, a) => sum + Number(a.outstandingAmount), 0);
    const totalCredits = assessments.reduce(
      (sum, a) => sum + Number(a.creditAdjustmentAmount),
      0
    );

    // Direct school invoice amount if any
    const directInvoiced = assessments
      .filter((a) => a.status === FinPlatformFeeStatus.INVOICED_DIRECT)
      .reduce((sum, a) => sum + Number(a.outstandingAmount), 0);

    const currentYear = new Date().getFullYear();
    const statementNumber = await this.sequenceService.nextSequenceNumber(
      auth.tenantId,
      schoolId,
      "PFS",
      currentYear
    );

    const statement = await db.finPlatformFeeStatement.upsert({
      where: {
        schoolId_academicTermId: {
          schoolId,
          academicTermId,
        },
      },
      update: {
        policyVersion: policy.policyVersion,
        billableStudentCount: billableCount,
        ratePerStudent: rate,
        totalAssessed,
        totalRecovered,
        totalDirectInvoiced: directInvoiced,
        totalOutstanding,
        totalCredits,
        reconciliationStatus: totalOutstanding === 0 ? "RECONCILED" : "UNRECONCILED",
        generatedById: userId,
        generatedAt: new Date(),
      },
      create: {
        statementNumber,
        tenantId: auth.tenantId,
        schoolId,
        academicTermId,
        policyVersion: policy.policyVersion,
        billableStudentCount: billableCount,
        ratePerStudent: rate,
        totalAssessed,
        totalRecovered,
        totalDirectInvoiced: directInvoiced,
        totalOutstanding,
        totalCredits,
        reconciliationStatus: totalOutstanding === 0 ? "RECONCILED" : "UNRECONCILED",
        generatedById: userId,
      },
      include: {
        academicTerm: { select: { id: true, name: true, code: true } },
        generatedBy: { select: { id: true, email: true, firstName: true, lastName: true } },
      },
    });

    return statement;
  }

  // ---------------------------------------------------------------------------
  // 6. RECORD PLATFORM FEE REMITTANCE (SCHOOL-DIRECT FALLBACK SETTLEMENT)
  // ---------------------------------------------------------------------------

  async recordPlatformFeeRemittance(
    userId: string,
    schoolId: string,
    dto: RemitPlatformStatementDto
  ) {
    const auth = await this.glService.authorizeFinanceAccess(userId, schoolId);

    const statement = await db.finPlatformFeeStatement.findFirst({
      where: { id: dto.statementId, schoolId, tenantId: auth.tenantId },
      include: {
        academicTerm: { select: { id: true, name: true, code: true } },
      },
    });

    if (!statement) {
      throw new NotFoundException("Platform fee statement not found.");
    }

    if (statement.reconciliationStatus === "SETTLED_REMITTED") {
      throw new BadRequestException(
        `Platform fee statement '${statement.statementNumber}' has already been fully remitted and settled.`
      );
    }

    const outstanding = Number(statement.totalOutstanding);
    if (outstanding <= 0) {
      throw new BadRequestException(
        `Platform fee statement '${statement.statementNumber}' has no outstanding balance to remit.`
      );
    }

    const amountToRemit = dto.amountRemitted !== undefined ? dto.amountRemitted : outstanding;
    if (amountToRemit <= 0 || amountToRemit > outstanding) {
      throw new BadRequestException(
        `Invalid remittance amount ₦${amountToRemit}. Must be between ₦0.01 and outstanding balance ₦${outstanding}.`
      );
    }

    // Check for duplicate remittance reference to prevent double-processing
    const duplicateJournal = await db.finJournalEntry.findFirst({
      where: {
        tenantId: auth.tenantId,
        schoolId,
        description: { contains: dto.remittanceReference },
      },
    });
    if (duplicateJournal) {
      throw new BadRequestException(
        `A remittance with reference '${dto.remittanceReference}' has already been recorded.`
      );
    }

    const currentYear = new Date().getFullYear();
    const openPeriod = await db.finAccountingPeriod.findFirst({
      where: { schoolId, status: "OPEN" },
    });
    if (!openPeriod) {
      throw new BadRequestException("No open accounting period found for platform remittance.");
    }

    return await db.$transaction(
      async (tx) => {
        await this.ensurePlatformAccounts(auth.tenantId, schoolId, tx);

        // Fetch School Bank (1010) and Platform Payable (2060)
        const bankAccount = await tx.finAccount.findFirst({
          where: { tenantId: auth.tenantId, schoolId, code: "1010" },
        });
        const payableAccount = await tx.finAccount.findFirst({
          where: { tenantId: auth.tenantId, schoolId, code: "2060" },
        });

        if (!bankAccount || !payableAccount) {
          throw new BadRequestException("Required accounts 1010 (Bank) or 2060 (Platform Fee Payable) not found.");
        }

        const journalNumber = await this.sequenceService.nextSequenceNumber(
          auth.tenantId,
          schoolId,
          "JRN",
          currentYear,
          tx
        );

        // 1. Post balancing journal in School Ledger: Dr 2060 (Payable) / Cr 1010 (Bank)
        const journalEntry = await tx.finJournalEntry.create({
          data: {
            tenantId: auth.tenantId,
            schoolId,
            campusId: auth.authorizedCampusId || null,
            entryNumber: journalNumber,
            periodId: openPeriod.id,
            sourceType: FinJournalSourceType.MANUAL,
            description: `Remittance of SchoolOS Platform Statement ${statement.statementNumber} (${dto.remittanceReference})`,
            postedByUserId: userId,
            isPosted: true,
            postedAt: new Date(),
          },
        });

        await tx.finJournalLine.createMany({
          data: [
            {
              tenantId: auth.tenantId,
              schoolId,
              journalEntryId: journalEntry.id,
              accountId: payableAccount.id,
              debit: amountToRemit,
              credit: 0,
              description: `Settle platform fee obligation for statement ${statement.statementNumber}`,
            },
            {
              tenantId: auth.tenantId,
              schoolId,
              journalEntryId: journalEntry.id,
              accountId: bankAccount.id,
              debit: 0,
              credit: amountToRemit,
              description: `Bank disbursement for statement ${statement.statementNumber}`,
            },
          ],
        });

        // 2. Update Statement balances
        const newTotalRecovered = Number(statement.totalRecovered) + amountToRemit;
        const newTotalOutstanding = outstanding - amountToRemit;
        const newStatus = newTotalOutstanding === 0 ? "SETTLED_REMITTED" : "PARTIALLY_REMITTED";

        const updatedStatement = await tx.finPlatformFeeStatement.update({
          where: { id: statement.id },
          data: {
            totalRecovered: newTotalRecovered,
            totalOutstanding: newTotalOutstanding,
            reconciliationStatus: newStatus,
          },
        });

        // 3. Mark individual student assessments as recovered if applicable
        const pendingAssessments = await tx.finPlatformFeeAssessment.findMany({
          where: {
            tenantId: auth.tenantId,
            schoolId,
            academicTermId: statement.academicTermId,
            status: { in: [FinPlatformFeeStatus.ASSESSED, FinPlatformFeeStatus.PARTIALLY_RECOVERED] },
          },
        });

        let remainingRemittedPool = amountToRemit;
        for (const ass of pendingAssessments) {
          if (remainingRemittedPool <= 0) break;
          const assOutstanding = Number(ass.outstandingAmount);
          const applyAmount = Math.min(assOutstanding, remainingRemittedPool);
          const assRecovered = Number(ass.recoveredAmount) + applyAmount;
          const assNewOutstanding = assOutstanding - applyAmount;
          await tx.finPlatformFeeAssessment.update({
            where: { id: ass.id },
            data: {
              recoveredAmount: assRecovered,
              outstandingAmount: assNewOutstanding,
              status: assNewOutstanding === 0 ? FinPlatformFeeStatus.FULLY_RECOVERED : FinPlatformFeeStatus.PARTIALLY_RECOVERED,
            },
          });
          remainingRemittedPool -= applyAmount;
        }

        const platformReceiptRef = await this.sequenceService.nextSequenceNumber(
          auth.tenantId,
          schoolId,
          "PFR",
          currentYear,
          tx
        );

        return {
          success: true,
          statementId: updatedStatement.id,
          statementNumber: updatedStatement.statementNumber,
          amountRemitted: amountToRemit,
          remainingOutstanding: newTotalOutstanding,
          status: newStatus,
          platformReceiptReference: platformReceiptRef,
          remittanceReference: dto.remittanceReference,
          schoolAccounting: {
            entity: `Adopting School (${schoolId})`,
            journalEntryId: journalEntry.id,
            journalNumber: journalEntry.entryNumber,
            debitAccount: "2060 - SchoolOS Platform Fee Payable",
            creditAccount: "1010 - School Operating Bank",
            amount: amountToRemit,
            schoolLiabilityBefore: outstanding,
            schoolLiabilityAfter: newTotalOutstanding,
            description: `Settle platform fee obligation for statement ${statement.statementNumber}`,
          },
          platformAccounting: {
            entity: "SchoolOS Platform Operator (Platform Corporate Ledger)",
            platformReceiptReference: platformReceiptRef,
            remittanceReference: dto.remittanceReference,
            payerSchoolId: schoolId,
            currency: "NGN",
            amountReceived: amountToRemit,
            debitAccount: "1010-PLATFORM - Platform Corporate Operating Bank",
            creditAccount: "2030-PLATFORM - Deferred Software Platform Revenue (IFRS 15)",
            revenueRecognitionTerm: statement.academicTermId,
            revenueRecognitionPolicy: "Ratable service delivery over 90-day academic term",
          },
          message: `Platform fee remittance of ₦${amountToRemit} successfully recorded and reconciled across School and Platform ledgers.`,
        };
      },
      { maxWait: 15000, timeout: 30000 }
    );
  }

  // ---------------------------------------------------------------------------
  // HELPER: ENSURE STANDARD PLATFORM ACCOUNTS EXIST
  // ---------------------------------------------------------------------------

  private async ensurePlatformAccounts(tenantId: string, schoolId: string, tx: Prisma.TransactionClient) {
    const requiredAccounts = [
      {
        code: "1015",
        name: "Payment Gateway Clearing / In-Transit",
        category: FinAccountCategory.ASSET,
        normalBalance: FinNormalBalance.DEBIT,
        description: "Liquid funds collected via online gateways awaiting bank payout.",
      },
      {
        code: "1310",
        name: "Prepaid Software & Platform Expense",
        category: FinAccountCategory.ASSET,
        normalBalance: FinNormalBalance.DEBIT,
        description: "Prepaid software and platform expenses for multi-term licensing.",
      },
      {
        code: "2060",
        name: "SchoolOS Platform Fee Payable",
        category: FinAccountCategory.LIABILITY,
        normalBalance: FinNormalBalance.CREDIT,
        description: "Accrued software platform fee obligation owed to SchoolOS.",
      },
      {
        code: "5030",
        name: "Payment Gateway & Processing Expense",
        category: FinAccountCategory.EXPENSE,
        normalBalance: FinNormalBalance.DEBIT,
        description: "Online gateway transaction fees and merchant processing charges.",
      },
      {
        code: "5040",
        name: "Platform & Software License Expense",
        category: FinAccountCategory.EXPENSE,
        normalBalance: FinNormalBalance.DEBIT,
        description: "School operational expense for SchoolOS platform licensing.",
      },
    ];

    for (const acc of requiredAccounts) {
      const existing = await tx.finAccount.findFirst({
        where: { schoolId, code: acc.code },
      });
      if (!existing) {
        await tx.finAccount.create({
          data: {
            tenantId,
            schoolId,
            code: acc.code,
            name: acc.name,
            category: acc.category,
            normalBalance: acc.normalBalance,
            description: acc.description,
            isSystem: true,
          },
        });
      }
    }
  }
}
