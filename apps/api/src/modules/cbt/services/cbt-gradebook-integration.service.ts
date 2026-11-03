import {
  Injectable,
  Logger,
  NotFoundException,
  ConflictException,
  BadRequestException,
  ForbiddenException,
  UnprocessableEntityException,
} from "@nestjs/common";
import {
  db,
  Prisma,
  ScoreProvenance,
  CBTExamStatus,
  CBTAttemptStatus,
  EnrollmentStatus,
  WorkflowStatus,
  ResultStatus,
} from "@schoolos/database";
import { ResultsEngineService } from "../../gradebook-config/services/results-engine.service.js";

export interface CandidateSyncResult {
  studentId: string;
  studentName?: string;
  classArmId: string | null;
  attemptId: string | null;
  attemptStatus: CBTAttemptStatus | "NONE";
  status:
    | "SYNCED"
    | "SKIPPED_OVERRIDE"
    | "SKIPPED_CANCELLED"
    | "UNATTEMPTED"
    | "UNRECONCILED"
    | "AMBIGUOUS_ENROLLMENT"
    | "ENROLLMENT_NOT_FOUND";
  rawAttemptScore: number | null;
  scaledScore: number | null;
  provenance: ScoreProvenance | null;
  message?: string;
}

export interface ArmSyncResult {
  classArmId: string | null;
  armName?: string;
  status: "FULLY_SYNCED" | "SYNCED_WITH_MANUAL_OVERRIDES" | "SYNC_PARTIAL" | "SYNC_PENDING" | "LOCKED";
  syncedCount: number;
  skippedOverridesCount: number;
  cancelledCount: number;
  unattemptedCount: number;
  unreconciledCount: number;
  issueCount: number;
  totalEligible: number;
  candidates: CandidateSyncResult[];
  error?: string;
}

export type CBTSyncStatus =
  | "FULLY_SYNCED"
  | "SYNCED_WITH_MANUAL_OVERRIDES"
  | "SYNC_PARTIAL"
  | "SYNC_PENDING"
  | "NOT_LINKED";

export interface CBTSyncStatusResult {
  examId: string;
  assessmentComponentId: string | null;
  assessmentComponentTitle?: string | null;
  assessmentComponentMaxScore?: number | null;
  status: CBTSyncStatus;
  syncedCount: number;
  skippedOverridesCount: number;
  cancelledCount: number;
  unattemptedCount: number;
  unreconciledCount: number;
  issueCount: number;
  totalEligible: number;
  arms: ArmSyncResult[];
  candidates: CandidateSyncResult[];
}

export interface IngestionResult {
  examId: string;
  assessmentComponentId: string;
  status: "FULLY_SYNCED" | "SYNCED_WITH_MANUAL_OVERRIDES" | "SYNC_PARTIAL" | "SYNC_PENDING";
  syncedCount: number;
  skippedOverridesCount: number;
  cancelledCount: number;
  unattemptedCount: number;
  unreconciledCount: number;
  issueCount: number;
  totalEligible: number;
  arms: ArmSyncResult[];
  candidates: CandidateSyncResult[];
}

@Injectable()
export class CBTGradebookIntegrationService {
  private readonly logger = new Logger(CBTGradebookIntegrationService.name);

  constructor(private readonly resultsEngine: ResultsEngineService) {}

  /**
   * Pure mathematical score scaling, clamping and half-up rounding.
   * Formula: (sCBT / mCBT) * mComp, clamped to [0, mComp], ROUND_HALF_UP to 2 decimal places.
   */
  scaleScore(
    totalScore: Prisma.Decimal | number,
    examTotalMarks: Prisma.Decimal | number,
    compMaxScore: Prisma.Decimal | number
  ): Prisma.Decimal {
    const sCBT = new Prisma.Decimal(totalScore.toString());
    const mCBT = new Prisma.Decimal(examTotalMarks.toString());
    const mComp = new Prisma.Decimal(compMaxScore.toString());

    if (mCBT.lessThanOrEqualTo(0)) {
      throw new BadRequestException({
        code: "INVALID_EXAM_TOTAL_MARKS",
        message: `Exam total marks must be strictly positive (got ${mCBT.toString()}).`,
      });
    }

    if (mComp.lessThanOrEqualTo(0)) {
      throw new BadRequestException({
        code: "INVALID_COMPONENT_MAX_SCORE",
        message: `Assessment component maxScore must be strictly positive (got ${mComp.toString()}).`,
      });
    }

    // Formula: (sCBT / mCBT) * mComp
    const ratio = sCBT.dividedBy(mCBT);
    let rawScaled = ratio.times(mComp);

    // Range clamping: [0, mComp]
    if (rawScaled.lessThan(0)) {
      rawScaled = new Prisma.Decimal(0);
    } else if (rawScaled.greaterThan(mComp)) {
      rawScaled = mComp;
    }

    // Canonical Rounding: ROUND_HALF_UP to 2 decimal places
    return rawScaled.toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
  }

  /**
   * Resolves the student's authoritative historical enrollment for the examination cohort.
   *
   * Enforces the mandatory transfer & enrollment guardrails:
   * 1. Historical Validity Window: Uses schema fields [enrollmentDate, exitDate ?? Infinity)
   *    evaluated against the attempt timestamp (or exam start timestamp).
   * 2. Cohort Scoping:
   *    - If exam has classId: historical enrollment MUST match classId.
   *    - If exam has classArmId: historical enrollment MUST match classArmId.
   *    - If exam is class-wide (classArmId is null): historical enrollment MUST match classId,
   *      and its historical classArmId deterministically determines which arm Gradebook receives the score.
   * 3. Deactivated / Withdrawn Candidates:
   *    If a student was legitimately enrolled at the time of the exam attempt, their historical
   *    enrollment is resolved and their score is ingested, even if their status later became WITHDRAWN or INACTIVE.
   * 4. Post-Exam Transfers:
   *    Scores are NEVER written to a new class or new arm following a transfer.
   * 5. Strict Fail-Closed Guarantee:
   *    Never inspect current status === ACTIVE as historical proof or tie-breaker.
   *    If multiple enrollments overlap the effective date window, or if no enrollment matches,
   *    fails closed with AMBIGUOUS_HISTORICAL_ENROLLMENT or ENROLLMENT_COHORT_MISMATCH.
   *    Zero migrations, zero guessing.
   */
  async resolveAuthoritativeEnrollment(
    tx: Prisma.TransactionClient,
    studentId: string,
    exam: {
      tenantId: string;
      schoolId: string;
      academicYearId: string;
      classId: string | null;
      classArmId: string | null;
    },
    effectiveDate?: Date | null
  ): Promise<{
    enrollment: any | null;
    issue: string | null;
  }> {
    const enrollments = await tx.studentEnrollment.findMany({
      where: {
        tenantId: exam.tenantId,
        schoolId: exam.schoolId,
        studentId,
        academicYearId: exam.academicYearId,
      },
      include: {
        student: true,
        class: true,
        classArm: true,
        campus: true,
      },
      orderBy: {
        enrollmentDate: "asc",
      },
    });

    if (!enrollments || enrollments.length === 0) {
      return {
        enrollment: null,
        issue: "NO_ENROLLMENT_FOUND",
      };
    }

    const targetDate = effectiveDate ? new Date(effectiveDate) : null;
    let candidateEnrollments = enrollments;

    if (targetDate) {
      // Filter enrollments whose validity window [enrollmentDate, exitDate ?? Infinity) contains targetDate
      candidateEnrollments = enrollments.filter((e) => {
        const startDate = new Date(e.enrollmentDate);
        if (startDate > targetDate) {
          return false;
        }
        if (e.exitDate) {
          const endDate = new Date(e.exitDate);
          if (targetDate >= endDate) {
            return false;
          }
        }
        return true;
      });

      if (candidateEnrollments.length === 0) {
        return {
          enrollment: null,
          issue: "ENROLLMENT_COHORT_MISMATCH",
        };
      }
    }

    // Filter enrollments matching the examination cohort scope
    const cohortMatching = candidateEnrollments.filter((e) => {
      if (exam.classId && e.classId !== exam.classId) {
        return false;
      }
      if (exam.classArmId && e.classArmId !== exam.classArmId) {
        return false;
      }
      return true;
    });

    if (cohortMatching.length === 0) {
      return {
        enrollment: null,
        issue: "ENROLLMENT_COHORT_MISMATCH",
      };
    }

    if (cohortMatching.length === 1) {
      return {
        enrollment: cohortMatching[0],
        issue: null,
      };
    }

    // Multiple matching enrollments in the same historical window:
    // Strictly fail closed. NEVER use current status === ACTIVE as tie-breaker.
    return {
      enrollment: null,
      issue: "AMBIGUOUS_HISTORICAL_ENROLLMENT",
    };
  }

  /**
   * Evaluates candidate-by-candidate synchronization status across the eligible cohort.
   * Rejects simple aggregate row counts.
   */
  async reconcileCandidates(params: {
    tenantId: string;
    schoolId: string;
    examId: string;
  }): Promise<IngestionResult> {
    const { tenantId, schoolId, examId } = params;

    const exam = await db.cBTExam.findUnique({
      where: { tenantId_schoolId_id: { tenantId, schoolId, id: examId } },
      include: {
        class: true,
        classArm: true,
        assessmentComponent: true,
        attempts: {
          include: {
            student: true,
          },
        },
      },
    });

    if (!exam) {
      throw new NotFoundException({
        code: "CBT_EXAM_NOT_FOUND",
        message: "CBT exam not found in this school context.",
      });
    }

    if (!exam.assessmentComponentId || !exam.assessmentComponent) {
      throw new BadRequestException({
        code: "ASSESSMENT_COMPONENT_NOT_LINKED",
        message: "CBT exam has no linked assessment component.",
      });
    }

    const component = exam.assessmentComponent;

    // Resolve eligible cohort students
    const enrollmentWhere: any = {
      tenantId,
      schoolId,
      academicYearId: exam.academicYearId,
    };
    if (exam.classId) {
      enrollmentWhere.classId = exam.classId;
    }
    if (exam.classArmId) {
      enrollmentWhere.classArmId = exam.classArmId;
    }

    const cohortEnrollments = await db.studentEnrollment.findMany({
      where: enrollmentWhere,
      include: {
        student: true,
        classArm: true,
      },
      orderBy: [{ classArmId: "asc" }, { studentId: "asc" }],
    });

    // Query existing Gradebook AssessmentScores
    const existingScores = await db.assessmentScore.findMany({
      where: {
        tenantId,
        schoolId,
        assessmentComponentId: exam.assessmentComponentId,
      },
      include: {
        subjectResult: true,
      },
    });

    const studentScoreMap = new Map<string, any>();
    for (const sc of existingScores) {
      studentScoreMap.set(sc.subjectResult.enrollmentId, sc);
    }

    // Build attempt map
    const attemptMap = new Map<string, any>();
    for (const att of exam.attempts) {
      attemptMap.set(att.studentId, att);
    }

    // Gather candidate student IDs from both cohort enrollments AND exam attempts
    const candidateStudentIds = new Set<string>();
    for (const att of exam.attempts) {
      candidateStudentIds.add(att.studentId);
    }
    for (const enr of cohortEnrollments) {
      candidateStudentIds.add(enr.studentId);
    }

    const sortedStudentIds = Array.from(candidateStudentIds).sort();

    const candidateResults: CandidateSyncResult[] = [];
    const armMap = new Map<string, ArmSyncResult>();

    let totalSynced = 0;
    let totalSkippedOverrides = 0;
    let totalCancelled = 0;
    let totalUnattempted = 0;
    let totalUnreconciled = 0;
    let totalIssues = 0;

    for (const studentId of sortedStudentIds) {
      const attempt = attemptMap.get(studentId);
      const targetDate = attempt?.startedAt || exam.startDateTime;

      // Authoritative historical enrollment resolution
      const { enrollment: authEnrollment, issue } =
        await this.resolveAuthoritativeEnrollment(
          db as any,
          studentId,
          exam,
          targetDate
        );

      if (!authEnrollment || issue) {
        totalIssues += 1;
        totalUnreconciled += 1;

        let armSummary = armMap.get("unassigned");
        if (!armSummary) {
          armSummary = {
            classArmId: null,
            armName: "Unassigned Cohort",
            status: "SYNC_PENDING",
            syncedCount: 0,
            skippedOverridesCount: 0,
            cancelledCount: 0,
            unattemptedCount: 0,
            unreconciledCount: 0,
            issueCount: 0,
            totalEligible: 0,
            candidates: [],
          };
          armMap.set("unassigned", armSummary);
        }
        armSummary.totalEligible += 1;
        armSummary.issueCount += 1;
        armSummary.unreconciledCount += 1;

        const candRes: CandidateSyncResult = {
          studentId,
          studentName: attempt?.student
            ? `${attempt.student.firstName} ${attempt.student.lastName}`
            : `Student ${studentId}`,
          classArmId: null,
          attemptId: attempt?.id || null,
          attemptStatus: attempt ? attempt.status : "NONE",
          status:
            issue === "NO_ENROLLMENT_FOUND"
              ? "ENROLLMENT_NOT_FOUND"
              : "AMBIGUOUS_ENROLLMENT",
          rawAttemptScore:
            attempt && attempt.totalScore !== null
              ? Number(attempt.totalScore)
              : null,
          scaledScore: null,
          provenance: null,
          message: `Authoritative historical enrollment resolution failed: ${issue}. CBT attempt and score preserved; sync blocked without guessing.`,
        };
        candidateResults.push(candRes);
        armSummary.candidates.push(candRes);
        continue;
      }

      // Authoritative enrollment successfully resolved
      const armId = authEnrollment.classArmId;
      const existingScore = studentScoreMap.get(authEnrollment.id);

      let armSummary = armMap.get(armId || "unassigned");
      if (!armSummary) {
        armSummary = {
          classArmId: armId,
          armName: authEnrollment.classArm?.name || "Class Wide",
          status: "SYNC_PENDING",
          syncedCount: 0,
          skippedOverridesCount: 0,
          cancelledCount: 0,
          unattemptedCount: 0,
          unreconciledCount: 0,
          issueCount: 0,
          totalEligible: 0,
          candidates: [],
        };
        armMap.set(armId || "unassigned", armSummary);
      }
      armSummary.totalEligible += 1;

      // Case 1: Unattempted Candidate
      if (!attempt) {
        totalUnattempted += 1;
        armSummary.unattemptedCount += 1;
        const candRes: CandidateSyncResult = {
          studentId,
          studentName: `${authEnrollment.student.firstName} ${authEnrollment.student.lastName}`,
          classArmId: armId,
          attemptId: null,
          attemptStatus: "NONE",
          status: "UNATTEMPTED",
          rawAttemptScore: null,
          scaledScore: null,
          provenance: existingScore?.provenance || null,
          message:
            "Candidate did not attempt examination. Score unentered without automated absence penalty.",
        };
        candidateResults.push(candRes);
        armSummary.candidates.push(candRes);
        continue;
      }

      // Case 2: Cancelled Attempt
      if (attempt.status === CBTAttemptStatus.CANCELLED) {
        totalCancelled += 1;
        armSummary.cancelledCount += 1;
        const candRes: CandidateSyncResult = {
          studentId,
          studentName: `${authEnrollment.student.firstName} ${authEnrollment.student.lastName}`,
          classArmId: armId,
          attemptId: attempt.id,
          attemptStatus: attempt.status,
          status: "SKIPPED_CANCELLED",
          rawAttemptScore: null,
          scaledScore: null,
          provenance: existingScore?.provenance || null,
          message:
            "Attempt cancelled by administrator. Excluded from score ingestion.",
        };
        candidateResults.push(candRes);
        armSummary.candidates.push(candRes);
        continue;
      }

      // Case 3: Finalized Attempt (SUBMITTED / TIMED_OUT)
      if (
        attempt.status === CBTAttemptStatus.SUBMITTED ||
        attempt.status === CBTAttemptStatus.TIMED_OUT
      ) {
        const expectedScaled = this.scaleScore(
          attempt.totalScore,
          exam.totalMarks,
          component.maxScore
        );
        const expectedNum = Number(expectedScaled);

        if (!existingScore || existingScore.score === null) {
          totalUnreconciled += 1;
          armSummary.unreconciledCount += 1;
          const candRes: CandidateSyncResult = {
            studentId,
            studentName: `${authEnrollment.student.firstName} ${authEnrollment.student.lastName}`,
            classArmId: armId,
            attemptId: attempt.id,
            attemptStatus: attempt.status,
            status: "UNRECONCILED",
            rawAttemptScore: Number(attempt.totalScore),
            scaledScore: null,
            provenance: null,
            message: `Score not yet ingested into Gradebook. Expected scaled score: ${expectedNum.toFixed(2)}.`,
          };
          candidateResults.push(candRes);
          armSummary.candidates.push(candRes);
          continue;
        }

        // Existing score exists: verify provenance and value
        if (existingScore.provenance === ScoreProvenance.CBT_MANUAL_OVERRIDE) {
          totalSkippedOverrides += 1;
          armSummary.skippedOverridesCount += 1;
          const candRes: CandidateSyncResult = {
            studentId,
            studentName: `${authEnrollment.student.firstName} ${authEnrollment.student.lastName}`,
            classArmId: armId,
            attemptId: attempt.id,
            attemptStatus: attempt.status,
            status: "SKIPPED_OVERRIDE",
            rawAttemptScore: Number(attempt.totalScore),
            scaledScore: Number(existingScore.score),
            provenance: ScoreProvenance.CBT_MANUAL_OVERRIDE,
            message: "Preserved teacher manual override in Gradebook.",
          };
          candidateResults.push(candRes);
          armSummary.candidates.push(candRes);
          continue;
        }

        const actualScoreNum = Number(existingScore.score);
        const matches =
          Math.abs(actualScoreNum - expectedNum) < 0.01 &&
          existingScore.provenance === ScoreProvenance.CBT;

        if (matches) {
          totalSynced += 1;
          armSummary.syncedCount += 1;
          const candRes: CandidateSyncResult = {
            studentId,
            studentName: `${authEnrollment.student.firstName} ${authEnrollment.student.lastName}`,
            classArmId: armId,
            attemptId: attempt.id,
            attemptStatus: attempt.status,
            status: "SYNCED",
            rawAttemptScore: Number(attempt.totalScore),
            scaledScore: actualScoreNum,
            provenance: ScoreProvenance.CBT,
          };
          candidateResults.push(candRes);
          armSummary.candidates.push(candRes);
        } else {
          totalUnreconciled += 1;
          armSummary.unreconciledCount += 1;
          const candRes: CandidateSyncResult = {
            studentId,
            studentName: `${authEnrollment.student.firstName} ${authEnrollment.student.lastName}`,
            classArmId: armId,
            attemptId: attempt.id,
            attemptStatus: attempt.status,
            status: "UNRECONCILED",
            rawAttemptScore: Number(attempt.totalScore),
            scaledScore: actualScoreNum,
            provenance: existingScore.provenance,
            message: `Score mismatch. Gradebook has ${actualScoreNum} (${existingScore.provenance}), expected ${expectedNum.toFixed(2)} (CBT).`,
          };
          candidateResults.push(candRes);
          armSummary.candidates.push(candRes);
        }
        continue;
      }

      // Case 4: Non-finalized attempt (e.g. IN_PROGRESS)
      totalUnreconciled += 1;
      armSummary.unreconciledCount += 1;
      const candRes: CandidateSyncResult = {
        studentId,
        studentName: `${authEnrollment.student.firstName} ${authEnrollment.student.lastName}`,
        classArmId: armId,
        attemptId: attempt.id,
        attemptStatus: attempt.status,
        status: "UNRECONCILED",
        rawAttemptScore:
          attempt.totalScore !== null ? Number(attempt.totalScore) : null,
        scaledScore: null,
        provenance: null,
        message: `Attempt is ${attempt.status}. Finalization required before score ingestion.`,
      };
      candidateResults.push(candRes);
      armSummary.candidates.push(candRes);
    }

    // Determine status per arm
    const armSummaries: ArmSyncResult[] = [];
    for (const arm of armMap.values()) {
      if (arm.issueCount > 0 || arm.unreconciledCount > 0) {
        arm.status = arm.syncedCount > 0 ? "SYNC_PARTIAL" : "SYNC_PENDING";
      } else if (arm.skippedOverridesCount > 0) {
        arm.status = "SYNCED_WITH_MANUAL_OVERRIDES";
      } else if (arm.syncedCount > 0) {
        arm.status = "FULLY_SYNCED";
      } else {
        arm.status = "SYNC_PENDING";
      }
      armSummaries.push(arm);
    }

    // Determine overall status
    let overallStatus: IngestionResult["status"] = "SYNC_PENDING";
    if (totalIssues > 0 || totalUnreconciled > 0) {
      overallStatus =
        totalSynced + totalSkippedOverrides > 0 ? "SYNC_PARTIAL" : "SYNC_PENDING";
    } else if (totalSkippedOverrides > 0) {
      overallStatus = "SYNCED_WITH_MANUAL_OVERRIDES";
    } else if (totalSynced > 0) {
      overallStatus = "FULLY_SYNCED";
    } else {
      overallStatus = "SYNC_PENDING";
    }

    return {
      examId,
      assessmentComponentId: exam.assessmentComponentId,
      status: overallStatus,
      syncedCount: totalSynced,
      skippedOverridesCount: totalSkippedOverrides,
      cancelledCount: totalCancelled,
      unattemptedCount: totalUnattempted,
      unreconciledCount: totalUnreconciled,
      issueCount: totalIssues,
      totalEligible: sortedStudentIds.length,
      arms: armSummaries,
      candidates: candidateResults,
    };
  }

  /**
   * Synchronizes finalized CBT scores into Gradebook with:
   * - Bounded exponential backoff retry for transient DB concurrency (40P01, 40001).
   * - Class mutex locking (SELECT 1 FROM acd_classes WHERE id = $classId FOR UPDATE).
   * - Arm-by-arm transaction isolation.
   * - Gradebook submission lock guardrail.
   * - Authoritative enrollment resolution.
   * - Override preservation & audit deduplication.
   * - Authoritative ResultsEngine recalculation.
   */
  async syncGradebookForExam(params: {
    tenantId: string;
    schoolId: string;
    examId: string;
    actorUserId: string;
    actorRole: string;
    overwriteManualOverrides?: boolean;
    overrideReason?: string;
    classArmIdFilter?: string | null;
  }): Promise<IngestionResult> {
    const {
      tenantId,
      schoolId,
      examId,
      actorUserId,
      actorRole,
      overwriteManualOverrides = false,
      overrideReason,
      classArmIdFilter,
    } = params;

    const exam = await db.cBTExam.findUnique({
      where: { tenantId_schoolId_id: { tenantId, schoolId, id: examId } },
      include: {
        assessmentComponent: true,
      },
    });

    if (!exam) {
      throw new NotFoundException({
        code: "CBT_EXAM_NOT_FOUND",
        message: "CBT exam not found in this school context.",
      });
    }

    if (!exam.assessmentComponentId || !exam.assessmentComponent) {
      throw new BadRequestException({
        code: "ASSESSMENT_COMPONENT_NOT_LINKED",
        message: "Cannot synchronize Gradebook: Examination is not linked to an AssessmentComponent.",
      });
    }

    if (exam.status !== CBTExamStatus.CLOSED) {
      throw new BadRequestException({
        code: "EXAM_NOT_CLOSED",
        message: `Cannot synchronize Gradebook: Examination is in '${exam.status}' status (must be CLOSED).`,
      });
    }

    const component = exam.assessmentComponent;
    if (component.academicYearId !== exam.academicYearId || component.termId !== exam.termId) {
      throw new BadRequestException({
        code: "ACADEMIC_CYCLE_MISMATCH",
        message: "Linked AssessmentComponent does not match examination academic year or term.",
      });
    }

    if (
      component.subjectId !== exam.subjectId ||
      component.classId !== exam.classId ||
      (exam.classArmId && component.classArmId && component.classArmId !== exam.classArmId)
    ) {
      throw new UnprocessableEntityException({
        code: "COMPONENT_SCOPE_MISMATCH",
        message: "Linked AssessmentComponent subject, class, or arm scope does not match examination.",
      });
    }

    // Determine target Class Arms to ingest
    let targetArmIds: (string | null)[] = [];
    if (exam.classArmId) {
      targetArmIds = [exam.classArmId];
    } else {
      // Class-wide exam: resolve arms in this class
      if (classArmIdFilter) {
        targetArmIds = [classArmIdFilter];
      } else {
        const arms = await db.classArm.findMany({
          where: {
            tenantId,
            schoolId,
            classId: exam.classId!,
          },
          select: { id: true },
        });
        targetArmIds = arms.length > 0 ? arms.map((a) => a.id) : [null];
      }
    }

    // Execute ingestion per arm with retry wrapper
    for (const armId of targetArmIds) {
      await this.executeWithRetry(async () => {
        await this.syncSingleArm({
          tenantId,
          schoolId,
          exam,
          component,
          classArmId: armId,
          actorUserId,
          actorRole,
          overwriteManualOverrides,
          overrideReason,
        });
      });
    }

    // Return authoritative post-sync reconciliation result
    return this.reconcileCandidates({ tenantId, schoolId, examId });
  }

  /**
   * Bounded retry wrapper for transient PostgreSQL concurrency errors.
   * Catches 40P01 (deadlock_detected) and 40001 (serialization_failure).
   */
  private async executeWithRetry<T>(
    operation: () => Promise<T>,
    maxRetries = 3
  ): Promise<T> {
    let attempt = 0;
    while (true) {
      try {
        return await operation();
      } catch (err: any) {
        attempt++;
        const isDeadlock =
          err?.code === "40P01" ||
          err?.message?.includes("deadlock detected") ||
          err?.meta?.code === "40P01";
        const isSerialization =
          err?.code === "40001" ||
          err?.message?.includes("could not serialize access") ||
          err?.meta?.code === "40001";

        if ((isDeadlock || isSerialization) && attempt < maxRetries) {
          const backoffMs =
            50 * Math.pow(2, attempt) + Math.floor(Math.random() * 25);
          this.logger.warn(
            `[CONCURRENCY RETRY] Transient DB error (${err?.code}). Retrying attempt ${attempt}/${maxRetries} after ${backoffMs}ms...`
          );
          await new Promise((res) => setTimeout(res, backoffMs));
          continue;
        }
        throw err;
      }
    }
  }

  /**
   * Transactional ingestion for a single class arm.
   */
  private async syncSingleArm(params: {
    tenantId: string;
    schoolId: string;
    exam: any;
    component: any;
    classArmId: string | null;
    actorUserId: string;
    actorRole: string;
    overwriteManualOverrides: boolean;
    overrideReason?: string;
  }) {
    const {
      tenantId,
      schoolId,
      exam,
      component,
      classArmId,
      actorUserId,
      actorRole,
      overwriteManualOverrides,
      overrideReason,
    } = params;

    await db.$transaction(
      async (tx) => {
        // 1. Acquire Parent Class Mutex Lock (Serializes with Teacher Gradebook edits)
        if (exam.classId) {
          await tx.$executeRawUnsafe(
            `SELECT id FROM "classes" WHERE id = $1 FOR UPDATE`,
            exam.classId
          );
        }

        // 2. Verify Gradebook Submission Lock for this Arm
        const submission = await tx.gradebookSubmission.findFirst({
          where: {
            tenantId,
            schoolId,
            academicYearId: exam.academicYearId,
            termId: exam.termId,
            classId: exam.classId!,
            classArmId: classArmId || null,
            subjectId: exam.subjectId,
          },
        });

        if (
          submission &&
          submission.status !== WorkflowStatus.DRAFT &&
          submission.status !== WorkflowStatus.REJECTED
        ) {
          throw new ConflictException({
            code: "GRADEBOOK_LOCKED",
            message: `Cannot synchronize Gradebook: Submission for this cohort is in '${submission.status}' status. Administrative reopening is required before scores can be modified.`,
          });
        }

        // 3. Query cohort candidates for this arm
        const enrollments = await tx.studentEnrollment.findMany({
          where: {
            tenantId,
            schoolId,
            academicYearId: exam.academicYearId,
            classId: exam.classId!,
            classArmId: classArmId || null,
          },
          include: {
            student: true,
          },
          orderBy: { studentId: "asc" },
        });

        if (enrollments.length === 0) {
          return;
        }

        const studentIds = enrollments.map((e) => e.studentId);

        // 4. Query attempts for cohort students on this exam
        const attempts = await tx.cBTAttempt.findMany({
          where: {
            examId: exam.id,
            studentId: { in: studentIds },
          },
        });

        const attemptMap = new Map<string, any>(
          attempts.map((a) => [a.studentId, a])
        );

        const subjectResultsToRecalculate = new Set<string>();

        // 5. Iterate candidates deterministically
        for (const enrollment of enrollments) {
          const studentId = enrollment.studentId;
          const attempt = attemptMap.get(studentId);

          // Case A: Unattempted Candidate
          if (!attempt) {
            // Unattempted: Do NOT fabricate a score or absence. Leave null.
            continue;
          }

          // Verify authoritative historical enrollment against attempt start timestamp
          const { enrollment: authEnrollment, issue } =
            await this.resolveAuthoritativeEnrollment(
              tx,
              studentId,
              exam,
              attempt.startedAt
            );

          if (!authEnrollment || issue) {
            this.logger.warn(
              `[ENROLLMENT GUARDRAIL] Skipped score write for student ${studentId}: ${issue}`
            );
            continue;
          }

          // If the authoritative historical enrollment does not match this current processing enrollment,
          // do NOT write score in this arm/enrollment. It will be written in the historical arm.
          if (
            authEnrollment.id !== enrollment.id ||
            authEnrollment.classArmId !== (classArmId || null)
          ) {
            this.logger.log(
              `[HISTORICAL PLACEMENT] Student ${studentId} was historically enrolled in arm ${authEnrollment.classArmId} during attempt (processing arm: ${classArmId}). Skipping write in non-authoritative enrollment ${enrollment.id}.`
            );
            continue;
          }

          // Find or create SubjectResult strictly for the authoritative enrollment
          let subjectResult = await tx.subjectResult.findFirst({
            where: {
              tenantId,
              schoolId,
              academicYearId: exam.academicYearId,
              termId: exam.termId,
              enrollmentId: authEnrollment.id,
              subjectId: exam.subjectId,
            },
          });

          if (!subjectResult) {
            subjectResult = await tx.subjectResult.create({
              data: {
                tenantId,
                schoolId,
                academicYearId: exam.academicYearId,
                termId: exam.termId,
                enrollmentId: authEnrollment.id,
                subjectId: exam.subjectId,
                version: 1,
                isIncomplete: true,
              },
            });
          }

          // Case B: Cancelled Attempt
          if (attempt.status === CBTAttemptStatus.CANCELLED) {
            const existingScore = await tx.assessmentScore.findUnique({
              where: {
                tenantId_schoolId_subjectResultId_assessmentComponentId: {
                  tenantId,
                  schoolId,
                  subjectResultId: subjectResult.id,
                  assessmentComponentId: component.id,
                },
              },
            });

            if (existingScore) {
              if (existingScore.provenance === ScoreProvenance.CBT_MANUAL_OVERRIDE) {
                // Preserve teacher manual override even if attempt was cancelled
                continue;
              }

              if (existingScore.score !== null) {
                // Clear score to null, strictly PRESERVING provenance = CBT
                await tx.assessmentScore.update({
                  where: { id: existingScore.id },
                  data: {
                    score: null,
                    provenance: ScoreProvenance.CBT,
                    version: { increment: 1 },
                  },
                });

                await tx.scoreAuditLog.create({
                  data: {
                    tenantId,
                    schoolId,
                    subjectResultId: subjectResult.id,
                    assessmentScoreId: existingScore.id,
                    studentId,
                    actorUserId,
                    actorRole,
                    previousScore: existingScore.score,
                    newScore: null,
                    previousIsAbsent: existingScore.isAbsent,
                    newIsAbsent: false,
                    previousIsExempt: existingScore.isExempt,
                    newIsExempt: false,
                    reason: `CBT attempt ${attempt.id} cancelled: score cleared to null (provenance preserved as CBT)`,
                  },
                });

                subjectResultsToRecalculate.add(subjectResult.id);
              }
            }
            continue;
          }

          // Case C: Finalized Attempt (SUBMITTED / TIMED_OUT)
          if (
            attempt.status === CBTAttemptStatus.SUBMITTED ||
            attempt.status === CBTAttemptStatus.TIMED_OUT
          ) {
            const scaledDecimal = this.scaleScore(
              attempt.totalScore,
              exam.totalMarks,
              component.maxScore
            );

            const existingScore = await tx.assessmentScore.findUnique({
              where: {
                tenantId_schoolId_subjectResultId_assessmentComponentId: {
                  tenantId,
                  schoolId,
                  subjectResultId: subjectResult.id,
                  assessmentComponentId: component.id,
                },
              },
            });

            if (existingScore) {
              if (
                existingScore.provenance ===
                  ScoreProvenance.CBT_MANUAL_OVERRIDE &&
                !overwriteManualOverrides
              ) {
                // Preserved manual override
                continue;
              }

              // Deduplication check: if score and provenance already match, skip
              const isScoreEqual =
                existingScore.score !== null &&
                existingScore.score.equals(scaledDecimal);
              const isProvenanceMatch =
                existingScore.provenance === ScoreProvenance.CBT;

              if (isScoreEqual && isProvenanceMatch && !existingScore.isAbsent && !existingScore.isExempt) {
                continue;
              }

              // Perform score update
              const updatedScore = await tx.assessmentScore.update({
                where: { id: existingScore.id },
                data: {
                  score: scaledDecimal,
                  maxScore: new Prisma.Decimal(component.maxScore.toString()),
                  weight: new Prisma.Decimal(component.weight.toString()),
                  isAbsent: false,
                  isExempt: false,
                  provenance: ScoreProvenance.CBT,
                  version: { increment: 1 },
                },
              });

              await tx.scoreAuditLog.create({
                data: {
                  tenantId,
                  schoolId,
                  subjectResultId: subjectResult.id,
                  assessmentScoreId: updatedScore.id,
                  studentId,
                  actorUserId,
                  actorRole,
                  previousScore: existingScore.score,
                  newScore: scaledDecimal,
                  previousIsAbsent: existingScore.isAbsent,
                  newIsAbsent: false,
                  previousIsExempt: existingScore.isExempt,
                  newIsExempt: false,
                  reason:
                    existingScore.provenance === ScoreProvenance.CBT_MANUAL_OVERRIDE && overrideReason
                      ? `CBT manual override replacement: ${overrideReason}`
                      : `CBT attempt ${attempt.id} score synchronization (${attempt.status})`,
                },
              });

              subjectResultsToRecalculate.add(subjectResult.id);
            } else {
              // Create new AssessmentScore with provenance = CBT
              const createdScore = await tx.assessmentScore.create({
                data: {
                  tenantId,
                  schoolId,
                  subjectResultId: subjectResult.id,
                  assessmentComponentId: component.id,
                  score: scaledDecimal,
                  maxScore: new Prisma.Decimal(component.maxScore.toString()),
                  weight: new Prisma.Decimal(component.weight.toString()),
                  isAbsent: false,
                  isExempt: false,
                  provenance: ScoreProvenance.CBT,
                  version: 1,
                },
              });

              await tx.scoreAuditLog.create({
                data: {
                  tenantId,
                  schoolId,
                  subjectResultId: subjectResult.id,
                  assessmentScoreId: createdScore.id,
                  studentId,
                  actorUserId,
                  actorRole,
                  previousScore: null,
                  newScore: scaledDecimal,
                  previousIsAbsent: false,
                  newIsAbsent: false,
                  previousIsExempt: false,
                  newIsExempt: false,
                  reason: `Initial CBT attempt ${attempt.id} score ingestion (${attempt.status})`,
                },
              });

              subjectResultsToRecalculate.add(subjectResult.id);
            }
          }
        }

        // 6. Recalculate SubjectResult totals transactionally
        for (const subResultId of subjectResultsToRecalculate) {
          await this.resultsEngine.recalculateSubjectResult(tx, {
            tenantId,
            schoolId,
            subjectResultId: subResultId,
          });
        }
      },
      { timeout: 20000 }
    );
  }
}
