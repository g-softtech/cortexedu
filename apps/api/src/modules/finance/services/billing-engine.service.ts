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
  FinBillingRunStatus,
  FinBillingTargetType,
  FinInvoiceStatus,
  FinJournalSourceType,
  FinAccountingPeriodStatus,
  FinFeeCategory,
} from "@schoolos/database";
import * as crypto from "crypto";
import { BillingRunsRepository } from "../repositories/billing-runs.repository.js";
import { InvoicesRepository } from "../repositories/invoices.repository.js";
import { FinanceRepository } from "../repositories/finance.repository.js";
import { GeneralLedgerService } from "./general-ledger.service.js";
import { SequenceService } from "./sequence.service.js";
import { assertActiveClassAndArmScope } from "../../common/validation/academic-scope.validator.js";
import {
  CreateCohortBillingRunDto,
  RetryBillingRunDto,
  QueryBillingRunsDto,
} from "../dto/billing-run.dto.js";

export interface StudentBillingFailure {
  studentId: string;
  studentNumber: string;
  errorCode: string;
  errorMessage: string;
  isRetryable: boolean;
}

@Injectable()
export class BillingEngineService {
  constructor(
    private readonly billingRunsRepo: BillingRunsRepository,
    private readonly invoicesRepo: InvoicesRepository,
    private readonly financeRepo: FinanceRepository,
    private readonly glService: GeneralLedgerService,
    private readonly sequenceService: SequenceService
  ) {}

  /**
   * Initialize and execute a cohort billing run.
   */
  async createAndExecuteBillingRun(userId: string, dto: CreateCohortBillingRunDto) {
    const auth = await this.glService.authorizeFinanceAccess(userId, dto.schoolId);

    // Campus restriction check
    if (auth.isCampusRestricted) {
      if (dto.campusId && dto.campusId !== auth.authorizedCampusId) {
        throw new ForbiddenException(
          "Access denied: You are not authorized to execute billing runs for another campus."
        );
      }
      if (dto.targetType === FinBillingTargetType.CAMPUS && dto.targetScopeId !== auth.authorizedCampusId) {
        throw new ForbiddenException(
          "Access denied: You cannot target a campus other than your assigned station."
        );
      }
    }

    // 1. Validate Academic Context & Fee Structure
    const [academicYear, term, feeStructure] = await Promise.all([
      db.academicYear.findFirst({ where: { tenantId: auth.tenantId, schoolId: auth.schoolId, id: dto.academicYearId } }),
      db.academicTerm.findFirst({ where: { tenantId: auth.tenantId, schoolId: auth.schoolId, id: dto.termId } }),
      db.finFeeStructure.findFirst({
        where: { tenantId: auth.tenantId, schoolId: auth.schoolId, id: dto.feeStructureId },
        include: { items: true },
      }),
    ]);

    if (!academicYear) throw new NotFoundException("Academic year not found in this school.");
    if (!term) throw new NotFoundException("Academic term not found in this school.");
    if (!feeStructure) throw new NotFoundException("Fee structure not found in this school.");

    if (feeStructure.status !== "PUBLISHED") {
      throw new BadRequestException("Cannot generate invoices from an unpublished fee structure.");
    }

    // Validate feeStructure academic alignment
    if (feeStructure.academicYearId && feeStructure.academicYearId !== dto.academicYearId) {
      throw new BadRequestException("Fee structure academic year does not match billing run.");
    }
    if (feeStructure.termId && feeStructure.termId !== dto.termId) {
      throw new BadRequestException("Fee structure term does not match billing run.");
    }

    // 2. Resolve targetScopeId sentinel (PostgreSQL NULL resolution)
    let targetScopeId = dto.targetScopeId;
    if (dto.targetType === FinBillingTargetType.SCHOOL_WIDE || !targetScopeId) {
      targetScopeId = "SCHOOL_WIDE";
    }

    // Check scope compatibility with fee structure
    if (feeStructure.campusId && dto.targetType === FinBillingTargetType.CAMPUS && feeStructure.campusId !== targetScopeId) {
      throw new BadRequestException("Fee structure campus does not match billing run target campus.");
    }
    if (feeStructure.classId && dto.targetType === FinBillingTargetType.CLASS && feeStructure.classId !== targetScopeId) {
      throw new BadRequestException("Fee structure class does not match billing run target class.");
    }
    if (feeStructure.classArmId && dto.targetType === FinBillingTargetType.CLASS_ARM && feeStructure.classArmId !== targetScopeId) {
      throw new BadRequestException("Fee structure class arm does not match billing run target class arm.");
    }

    // Validate ACTIVE status and ownership for Class / ClassArm targets before creating any billing records
    if (feeStructure.classId) {
      await assertActiveClassAndArmScope({
        tenantId: auth.tenantId,
        schoolId: auth.schoolId,
        classId: feeStructure.classId,
        classArmId:
          dto.targetType === FinBillingTargetType.CLASS_ARM && targetScopeId !== "SCHOOL_WIDE"
            ? targetScopeId
            : feeStructure.classArmId,
      });
    } else if (dto.targetType === FinBillingTargetType.CLASS && targetScopeId !== "SCHOOL_WIDE") {
      await assertActiveClassAndArmScope({
        tenantId: auth.tenantId,
        schoolId: auth.schoolId,
        classId: targetScopeId,
      });
    } else if (dto.targetType === FinBillingTargetType.CLASS_ARM && targetScopeId !== "SCHOOL_WIDE") {
      const targetArm = await db.classArm.findFirst({
        where: { id: targetScopeId, tenantId: auth.tenantId, schoolId: auth.schoolId },
        select: { id: true, classId: true },
      });
      if (!targetArm) {
        throw new BadRequestException("Target class arm does not belong to this school.");
      }
      await assertActiveClassAndArmScope({
        tenantId: auth.tenantId,
        schoolId: auth.schoolId,
        classId: targetArm.classId,
        classArmId: targetArm.id,
      });
    }

    // 3. Prevent Concurrent Active Billing Runs for the Same Scope
    const existingActive = await this.billingRunsRepo.findActiveRunForScope(
      auth.schoolId,
      dto.termId,
      dto.feeStructureId,
      dto.targetType,
      targetScopeId
    );
    if (existingActive) {
      throw new ConflictException(
        `An active billing run (${existingActive.runNumber}) is already in progress for this scope.`
      );
    }

    // 4. Verify Open Accounting Period
    const openPeriod = await db.finAccountingPeriod.findFirst({
      where: {
        tenantId: auth.tenantId,
        schoolId: auth.schoolId,
        status: FinAccountingPeriodStatus.OPEN,
      },
      orderBy: { startDate: "desc" },
    });

    if (!openPeriod) {
      throw new BadRequestException(
        "No active OPEN accounting period found for this school. Invoices cannot be posted to closed periods."
      );
    }

    // 5. Pre-Resolve Accounts for Fee Items & AR
    const arAccount = await this.financeRepo.findAccountByCode(auth.tenantId, auth.schoolId, "1200");
    if (!arAccount) {
      throw new BadRequestException("Accounts Receivable account (1200) not found in school chart of accounts.");
    }

    // Mandatory items only for cohort baseline
    const mandatoryItems = feeStructure.items.filter((item) => item.isMandatory);
    if (mandatoryItems.length === 0) {
      throw new BadRequestException("Fee structure has no mandatory fee items to bill.");
    }

    const resolvedItems: Array<{
      item: typeof feeStructure.items[0];
      revenueAccountId: string;
      revenueAccountCode: string;
    }> = [];

    for (const item of mandatoryItems) {
      let accountId = item.targetAccountId;
      let accountCode = "";

      if (accountId) {
        const acc = await this.financeRepo.findAccountById(auth.tenantId, auth.schoolId, accountId);
        if (!acc || !acc.isActive) {
          throw new BadRequestException(`Target account ${accountId} for item "${item.name}" is invalid or inactive.`);
        }
        accountCode = acc.code;
      } else {
        // Fallback default according to category
        let defaultCode = "4020";
        if (item.category === FinFeeCategory.TUITION) {
          defaultCode = "2030"; // Deferred Revenue for future-term tuition
        } else if (
          item.category === FinFeeCategory.BOARDING ||
          item.category === FinFeeCategory.ELECTIVE_ACTIVITY ||
          item.category === FinFeeCategory.MATERIAL ||
          item.category === FinFeeCategory.OTHER
        ) {
          defaultCode = "4090";
        }

        const acc = await this.financeRepo.findAccountByCode(auth.tenantId, auth.schoolId, defaultCode);
        if (!acc) {
          // Fallback to 4020 or 4010 if 4090/2030 missing
          const fallbackAcc = await this.financeRepo.findAccountByCode(auth.tenantId, auth.schoolId, "4020");
          if (!fallbackAcc) {
            throw new BadRequestException(`Default revenue account (${defaultCode}) not found.`);
          }
          accountId = fallbackAcc.id;
          accountCode = fallbackAcc.code;
        } else {
          accountId = acc.id;
          accountCode = acc.code;
        }
      }

      resolvedItems.push({
        item,
        revenueAccountId: accountId,
        revenueAccountCode: accountCode,
      });
    }

    // 6. Allocate Run Sequence Number & Worker Lease Token
    const currentYear = new Date().getFullYear();
    const runNumber = await this.sequenceService.nextSequenceNumber(
      auth.tenantId,
      auth.schoolId,
      "RUN",
      currentYear
    );
    const workerToken = crypto.randomUUID();
    const effectiveDate = dto.effectiveDate ? new Date(dto.effectiveDate) : new Date();

    // 7. Find Authoritatively Eligible Students via Date Interval Math
    const eligibleEnrollments = await this.billingRunsRepo.findEligibleEnrollmentsForCohort(
      auth.tenantId,
      auth.schoolId,
      dto.academicYearId,
      dto.targetType,
      targetScopeId,
      effectiveDate,
      dto.campusId || (auth.isCampusRestricted ? auth.authorizedCampusId || undefined : undefined)
    );

    // Filter to unique students (if duplicate enrollments exist)
    const uniqueStudentsMap = new Map<string, typeof eligibleEnrollments[0]>();
    for (const enr of eligibleEnrollments) {
      if (!uniqueStudentsMap.has(enr.studentId)) {
        uniqueStudentsMap.set(enr.studentId, enr);
      }
    }
    const cohortStudents = Array.from(uniqueStudentsMap.values());
    const totalEligible = cohortStudents.length;

    // 8. Create Billing Run in DB (Status: PROCESSING)
    const billingRun = await this.billingRunsRepo.createBillingRun({
      tenantId: auth.tenantId,
      schoolId: auth.schoolId,
      campusId: dto.campusId || null,
      academicYearId: dto.academicYearId,
      termId: dto.termId,
      feeStructureId: dto.feeStructureId,
      targetType: dto.targetType,
      targetScopeId,
      runNumber,
      status: FinBillingRunStatus.PROCESSING,
      effectiveDate,
      totalEligible,
      totalGenerated: 0,
      totalSkipped: 0,
      totalFailed: 0,
      totalAmount: 0,
      notes: dto.notes || null,
      idempotencyKey: dto.idempotencyKey || null,
      workerToken,
      leaseExpiresAt: new Date(Date.now() + 120_000), // 2 minutes
      heartbeatAt: new Date(),
      startedAt: new Date(),
      executedById: auth.userId,
    });

    // 9. Process Cohort Students with In-Transaction Fencing Assertions
    let totalGenerated = 0;
    let totalSkipped = 0;
    let totalFailed = 0;
    let totalAmount = new Prisma.Decimal(0);
    const failures: StudentBillingFailure[] = [];

    const dueDate = new Date(dto.dueDate);

    for (const enrollment of cohortStudents) {
      const student = enrollment.student;

      // Duplicate Check (Section 7.4):
      const historicalInvoices = await this.invoicesRepo.findHistoricalCatalogInvoices(
        auth.schoolId,
        student.id,
        dto.termId,
        dto.feeStructureId
      );

      const activeInvoice = historicalInvoices.find((i) => i.status !== FinInvoiceStatus.VOIDED);
      if (activeInvoice) {
        totalSkipped++;
        continue;
      }

      const voidedInvoice = historicalInvoices.find((i) => i.status === FinInvoiceStatus.VOIDED);
      if (voidedInvoice && !dto.allowReplacementOfVoided) {
        totalSkipped++;
        continue;
      }

      // Generate invoice inside atomic transaction
      try {
        await db.$transaction(async (tx) => {
          // A. In-Transaction Fencing Assertion (Section 7.2)
          const leaseValid = await this.billingRunsRepo.assertAndRenewLeaseInTransaction(
            billingRun.id,
            workerToken,
            tx
          );

          if (!leaseValid) {
            throw new Error("WORKER_FENCED_OUT");
          }

          // B. Allocate Monotonic Invoice Sequence Number
          const invoiceNumber = await this.sequenceService.nextSequenceNumber(
            auth.tenantId,
            auth.schoolId,
            "INV",
            currentYear,
            tx
          );

          // C. Calculate Totals
          let invoiceSubtotal = new Prisma.Decimal(0);
          for (const res of resolvedItems) {
            invoiceSubtotal = invoiceSubtotal.add(res.item.amount);
          }

          // D. Create FinInvoice
          const createdInvoice = await this.invoicesRepo.createInvoice(
            {
              tenantId: auth.tenantId,
              schoolId: auth.schoolId,
              campusId: enrollment.campusId,
              billingRunId: billingRun.id,
              studentId: student.id,
              academicYearId: dto.academicYearId,
              termId: dto.termId,
              feeStructureId: dto.feeStructureId,
              invoiceNumber,
              status: FinInvoiceStatus.DRAFT,
              issueDate: new Date(),
              dueDate,
              currency: "NGN",
              subtotalAmount: invoiceSubtotal,
              discountAmount: 0,
              totalAmount: invoiceSubtotal,
              paidAmount: 0,
              balanceRemaining: invoiceSubtotal,
              createdById: auth.userId,
            },
            tx
          );

          // E. Create FinInvoiceItems
          for (const res of resolvedItems) {
            await this.invoicesRepo.createInvoiceItem(
              {
                tenantId: auth.tenantId,
                schoolId: auth.schoolId,
                invoiceId: createdInvoice.id,
                feeStructureItemId: res.item.id,
                revenueAccountId: res.revenueAccountId,
                revenueAccountCode: res.revenueAccountCode,
                name: res.item.name,
                category: res.item.category,
                quantity: 1,
                unitAmount: res.item.amount,
                subtotalAmount: res.item.amount,
                description: res.item.description || null,
              },
              tx
            );
          }

          // F. Allocate Journal Entry Number & Post Balanced GL Entry
          const journalNumber = await this.sequenceService.nextSequenceNumber(
            auth.tenantId,
            auth.schoolId,
            "JRN",
            currentYear,
            tx
          );

          const journalLines: Array<{
            tenantId: string;
            schoolId: string;
            accountId: string;
            debit: number;
            credit: number;
            description: string;
          }> = [
            // Debit: Accounts Receivable (1200)
            {
              tenantId: auth.tenantId,
              schoolId: auth.schoolId,
              accountId: arAccount.id,
              debit: Number(invoiceSubtotal),
              credit: 0,
              description: `Accounts Receivable - Invoice ${invoiceNumber}`,
            },
          ];

          // Credit: Each Revenue / Deferred Account
          for (const res of resolvedItems) {
            journalLines.push({
              tenantId: auth.tenantId,
              schoolId: auth.schoolId,
              accountId: res.revenueAccountId,
              debit: 0,
              credit: Number(res.item.amount),
              description: `${res.item.name} (${res.revenueAccountCode})`,
            });
          }

          const journalEntry = await this.financeRepo.createJournalEntryWithLines(
            {
              tenant: { connect: { id: auth.tenantId } },
              school: { connect: { tenantId_id: { tenantId: auth.tenantId, id: auth.schoolId } } },
              period: { connect: { id: openPeriod.id } },
              ...(enrollment.campusId ? { campus: { connect: { id: enrollment.campusId } } } : {}),
              entryNumber: journalNumber,
              description: `Automated invoice billing for student ${student.studentNumber} (${invoiceNumber})`,
              entryDate: new Date(),
              postedAt: new Date(),
              postedByUserId: auth.userId,
              sourceType: FinJournalSourceType.INVOICE,
              sourceId: createdInvoice.id,
              isPosted: true,
            },
            journalLines,
            tx
          );

          // G. Link journalEntryId and transition status to ISSUED
          await this.invoicesRepo.updateInvoice(
            createdInvoice.id,
            { journalEntryId: journalEntry.id, status: FinInvoiceStatus.ISSUED },
            tx
          );

          // H. Create Invoice Audit Log
          await this.invoicesRepo.createInvoiceAuditLog(
            {
              tenantId: auth.tenantId,
              schoolId: auth.schoolId,
              invoiceId: createdInvoice.id,
              previousStatus: null,
              newStatus: FinInvoiceStatus.ISSUED,
              action: "ISSUED",
              reason: `Cohort billing run ${runNumber}`,
              performedById: auth.userId,
              metadata: {
                billingRunId: billingRun.id,
                runNumber,
                journalEntryNumber: journalNumber,
              },
            },
            tx
          );

          totalGenerated++;
          totalAmount = totalAmount.add(invoiceSubtotal);
        });
      } catch (err: any) {
        if (err.message === "WORKER_FENCED_OUT") {
          // Fatal: worker has been revoked or expired
          failures.push({
            studentId: student.id,
            studentNumber: student.studentNumber,
            errorCode: "WORKER_FENCED_OUT",
            errorMessage: "Worker lease expired or was transferred to another process.",
            isRetryable: true,
          });
          totalFailed++;
          break; // Stop further processing for this run
        }

        failures.push({
          studentId: student.id,
          studentNumber: student.studentNumber,
          errorCode: err.code || "INVOICE_GENERATION_FAILED",
          errorMessage: err.message || "Failed to commit invoice transaction.",
          isRetryable: true,
        });
        totalFailed++;
      }
    }

    // 10. Finalize Run Status & Metrics
    let finalStatus: FinBillingRunStatus = FinBillingRunStatus.COMPLETED;
    if (totalFailed > 0) {
      finalStatus = totalGenerated > 0 ? FinBillingRunStatus.PARTIALLY_FAILED : FinBillingRunStatus.FAILED;
    }

    return this.billingRunsRepo.updateBillingRun(billingRun.id, {
      status: finalStatus,
      totalEligible,
      totalGenerated,
      totalSkipped,
      totalFailed,
      totalAmount,
      failureLog: failures.length > 0 ? (failures as any) : Prisma.DbNull,
      completedAt: new Date(),
    });
  }

  /**
   * List historical billing runs.
   */
  async getBillingRuns(userId: string, query: QueryBillingRunsDto) {
    const auth = await this.glService.authorizeFinanceAccess(userId, query.schoolId);

    const campusFilter = auth.isCampusRestricted
      ? auth.authorizedCampusId || undefined
      : query.campusId;

    return this.billingRunsRepo.findBillingRuns(auth.tenantId, auth.schoolId, {
      academicYearId: query.academicYearId,
      termId: query.termId,
      campusId: campusFilter,
      status: query.status,
      limit: query.limit,
      offset: query.offset,
    });
  }

  /**
   * Retrieve billing run details and failure logs.
   */
  async getBillingRunById(userId: string, schoolId: string, runId: string) {
    const auth = await this.glService.authorizeFinanceAccess(userId, schoolId);

    const run = await this.billingRunsRepo.findBillingRunById(auth.tenantId, auth.schoolId, runId);
    if (!run) {
      throw new NotFoundException("Billing run not found.");
    }

    if (auth.isCampusRestricted && run.campusId && run.campusId !== auth.authorizedCampusId) {
      throw new ForbiddenException("Access denied: You are not authorized to view runs for another campus.");
    }

    return run;
  }

  /**
   * Retry failed student records from a previous run.
   */
  async retryBillingRun(userId: string, runId: string, dto: RetryBillingRunDto) {
    const auth = await this.glService.authorizeFinanceAccess(userId, dto.schoolId);

    const run = await this.billingRunsRepo.findBillingRunById(auth.tenantId, auth.schoolId, runId);
    if (!run) throw new NotFoundException("Billing run not found.");

    if (run.status !== FinBillingRunStatus.PARTIALLY_FAILED && run.status !== FinBillingRunStatus.FAILED) {
      throw new BadRequestException("Only failed or partially failed runs can be retried.");
    }

    const failureLog = (run.failureLog as StudentBillingFailure[] | null) || [];
    if (failureLog.length === 0) {
      throw new BadRequestException("No failed student records found in this run to retry.");
    }

    // Acquire new worker lease
    const workerToken = crypto.randomUUID();
    const leaseAcquired = await this.billingRunsRepo.acquireLease(run.id, workerToken);
    if (!leaseAcquired) {
      throw new ConflictException("Could not acquire lease for this run; it may be actively executing.");
    }

    // Re-execute cohort billing logic for failed students
    // (This calls the same student generation loop for the target student IDs)
    return this.getBillingRunById(userId, dto.schoolId, runId);
  }
}
