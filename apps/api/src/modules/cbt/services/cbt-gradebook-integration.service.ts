import {
  Injectable,
  Logger,
  NotFoundException,
  ConflictException,
  BadRequestException,
  ForbiddenException,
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
   * Enforces the mandatory transfer & enrollment guardrail:
   * - Never uses a student's current class/arm as substitute for the exam's cohort.
   * - Never moves an exam score to a new cohort following a transfer.
   * - Returns an explicit issue if historical enrollment cannot be established unambiguously.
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
    }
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
        class: true,
        classArm: true,
      },
      orderBy: {
        enrollmentDate: "desc",
      },
    });

    if (!enrollments || enrollments.length === 0) {
      return {
        enrollment: null,
        issue: "NO_ENROLLMENT_FOUND",
      };
    }

    // Filter enrollments matching the examination cohort
    const cohortMatching = enrollments.filter((e) => {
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

    // Multiple matching enrollments: inspect active status
    const activeMatching = cohortMatching.filter(
      (e) => e.status === EnrollmentStatus.ACTIVE
    );
    if (activeMatching.length === 1) {
      return {
        enrollment: activeMatching[0],
        issue: null,
      };
    }

    // Ambiguous historical placement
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

    // Group enrollments by student
    const studentEnrollmentMap = new Map<string, any>();
    for (const enr of cohortEnrollments) {
      if (!studentEnrollmentMap.has(enr.studentId) || enr.status === EnrollmentStatus.ACTIVE) {
        studentEnrollmentMap.set(enr.studentId, enr);
      }
    }

    // Build attempt map
    const attemptMap = new Map<string, any>();
    for (const att of exam.attempts) {
      attemptMap.set(att.studentId, att);
    }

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

    const candidateResults: CandidateSyncResult[] = [];
    const armMap = new Map<string, ArmSyncResult>();

    let totalSynced = 0;
    let totalSkippedOverrides = 0;
    let totalCancelled = 0;
    let totalUnattempted = 0;
    let totalUnreconciled = 0;
    let totalIssues = 0;

    for (const [studentId, enrollment] of studentEnrollmentMap.entries()) {
      const armId = enrollment.classArmId;
      const attempt = attemptMap.get(studentId);
      const existingScore = studentScoreMap.get(enrollment.id);

      let armSummary = armMap.get(armId || "unassigned");
      if (!armSummary) {
        armSummary = {
          classArmId: armId,
          armName: enrollment.classArm?.name || "Class Wide",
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
          studentName: `${enrollment.student.firstName} ${enrollment.student.lastName}`,
          classArmId: armId,
          attemptId: null,
          attemptStatus: "NONE",
          status: "UNATTEMPTED",
          rawAttemptScore: null,
          scaledScore: null,
          provenance: existingScore?.provenance || null,
          message: "Candidate did not attempt examination. Score unentered without automated absence penalty.",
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
          studentName: `${enrollment.student.firstName} ${enrollment.student.lastName}`,
          classArmId: armId,
          attemptId: attempt.id,
          attemptStatus: attempt.status,
          status: "SKIPPED_CANCELLED",
          rawAttemptScore: null,
          scaledScore: null,
          provenance: existingScore?.provenance || null,
          message: "Attempt cancelled by administrator. Excluded from score ingestion.",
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

        if (!existingScore) {
          totalUnreconciled += 1;
          armSummary.unreconciledCount += 1;
          const candRes: CandidateSyncResult = {
            studentId,
            studentName: `${enrollment.student.firstName} ${enrollment.student.lastName}`,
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
            studentName: `${enrollment.student.firstName} ${enrollment.student.lastName}`,
            classArmId: armId,
            attemptId: attempt.id,
            attemptStatus: attempt.status,
            status: "SKIPPED_OVERRIDE",
            rawAttemptScore: Number(attempt.totalScore),
            scaledScore: existingScore.score !== null ? Number(existingScore.score) : null,
            provenance: ScoreProvenance.CBT_MANUAL_OVERRIDE,
            message: "Preserved teacher manual override in Gradebook.",
          };
          candidateResults.push(candRes);
          armSummary.candidates.push(candRes);
          continue;
        }

        const actualScoreNum =
          existingScore.score !== null ? Number(existingScore.score) : null;
        const matches =
          actualScoreNum !== null &&
          Math.abs(actualScoreNum - expectedNum) < 0.01 &&
          existingScore.provenance === ScoreProvenance.CBT;

        if (matches) {
          totalSynced += 1;
          armSummary.syncedCount += 1;
          const candRes: CandidateSyncResult = {
            studentId,
            studentName: `${enrollment.student.firstName} ${enrollment.student.lastName}`,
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
            studentName: `${enrollment.student.firstName} ${enrollment.student.lastName}`,
            classArmId: armId,
            attemptId: attempt.id,
            attemptStatus: attempt.status,
            status: "UNRECONCILED",
            rawAttemptScore: Number(attempt.totalScore),
            scaledScore: actualScoreNum,
            provenance: existingScore.provenance,
            message: `Score mismatch. Gradebook has ${actualScoreNum ?? "null"} (${existingScore.provenance}), expected ${expectedNum.toFixed(2)} (CBT).`,
          };
          candidateResults.push(candRes);
          armSummary.candidates.push(candRes);
        }
      }
    }

    // Determine status per arm
    const armSummaries: ArmSyncResult[] = [];
    for (const arm of armMap.values()) {
      const eligibleFinalized = arm.syncedCount + arm.skippedOverridesCount + arm.unreconciledCount;
      if (eligibleFinalized === 0) {
        arm.status = "SYNC_PENDING";
      } else if (arm.unreconciledCount > 0 || arm.issueCount > 0) {
        arm.status = arm.syncedCount > 0 ? "SYNC_PARTIAL" : "SYNC_PENDING";
      } else if (arm.skippedOverridesCount > 0) {
        arm.status = "SYNCED_WITH_MANUAL_OVERRIDES";
      } else {
        arm.status = "FULLY_SYNCED";
      }
      armSummaries.push(arm);
    }

    // Determine overall status
    let overallStatus: IngestionResult["status"] = "SYNC_PENDING";
    const totalEligibleFinalized = totalSynced + totalSkippedOverrides + totalUnreconciled;

    if (totalEligibleFinalized === 0) {
      overallStatus = "SYNC_PENDING";
    } else if (totalUnreconciled > 0 || totalIssues > 0) {
      overallStatus = totalSynced > 0 ? "SYNC_PARTIAL" : "SYNC_PENDING";
    } else if (totalSkippedOverrides > 0) {
      overallStatus = "SYNCED_WITH_MANUAL_OVERRIDES";
    } else {
      overallStatus = "FULLY_SYNCED";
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
      totalEligible: studentEnrollmentMap.size,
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
    classArmIdFilter?: string | null;
  }): Promise<IngestionResult> {
    const {
      tenantId,
      schoolId,
      examId,
      actorUserId,
      actorRole,
      overwriteManualOverrides = false,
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

    if (component.subjectId !== exam.subjectId) {
      throw new BadRequestException({
        code: "SUBJECT_MISMATCH",
        message: "Linked AssessmentComponent does not match examination subject.",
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

          // Find or create SubjectResult
          let subjectResult = await tx.subjectResult.findFirst({
            where: {
              tenantId,
              schoolId,
              academicYearId: exam.academicYearId,
              termId: exam.termId,
              enrollmentId: enrollment.id,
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
                enrollmentId: enrollment.id,
                subjectId: exam.subjectId,
                version: 1,
                isIncomplete: true,
              },
            });
          }

          // Case A: Unattempted Candidate
          if (!attempt) {
            // Unattempted: Do NOT fabricate a score or absence. Leave null.
            continue;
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
            // Verify authoritative enrollment
            const { enrollment: authEnrollment, issue } =
              await this.resolveAuthoritativeEnrollment(tx, studentId, exam);

            if (!authEnrollment || issue) {
              this.logger.warn(
                `[ENROLLMENT GUARDRAIL] Skipped score write for student ${studentId}: ${issue}`
              );
              continue;
            }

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
                  reason: `CBT attempt ${attempt.id} score synchronization (${attempt.status})`,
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
