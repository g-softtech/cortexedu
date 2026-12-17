import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
  ConflictException,
  Logger,
} from "@nestjs/common";
import {
  Prisma,
  CBTExamStatus,
  CBTAttemptStatus,
  CBTQuestionType,
  StudentStatus,
  EnrollmentStatus,
  PlatformRole,
} from "@schoolos/database";
import { CBTRepository } from "../repositories/cbt.repository.js";
import { CBTRandomizerService } from "./cbt-randomizer.service.js";
import { StartAttemptDto } from "../dto/start-attempt.dto.js";
import { SaveAnswerDto } from "../dto/save-answer.dto.js";
import { gradeCBTAttempt, CBTGradingResult } from "../utils/cbt-grading.util.js";
import * as crypto from "crypto";

const Decimal = Prisma.Decimal;

import { SupportAccessService } from "../../common/auth/support-access.service.js";

@Injectable()
export class CBTAttemptService {
  private readonly logger = new Logger(CBTAttemptService.name);

  constructor(
    private readonly repo: CBTRepository,
    private readonly randomizer: CBTRandomizerService,
    private readonly supportAccessService: SupportAccessService
  ) {}

  /**
   * Resolves authoritative student identity and school access.
   * Fail-closed against cross-tenant or mismatched student access.
   */
  async resolveStudentContext(
    authUser: any,
    schoolId: string,
    requestedStudentId?: string,
    requestedExamId?: string
  ) {
    const isCandidateToken =
      typeof authUser === "object" && authUser?.tokenType === "CBT_CANDIDATE";

    if (isCandidateToken) {
      if (authUser.schoolId !== schoolId) {
        throw new ForbiddenException({
          code: "SCHOOL_SCOPE_MISMATCH",
          message: "Candidate token is not authorized for this school.",
        });
      }
      if (requestedExamId && authUser.examId !== requestedExamId) {
        throw new ForbiddenException({
          code: "EXAM_SCOPE_MISMATCH",
          message: "Candidate token is scoped to a different examination.",
        });
      }

      const school = await this.repo.findSchool(schoolId);
      if (!school || school.tenantId !== authUser.tenantId) {
        throw new ForbiddenException("Target school or tenant mismatch.");
      }

      if (requestedStudentId && requestedStudentId !== authUser.studentId) {
        throw new ForbiddenException({
          code: "STUDENT_ID_MISMATCH",
          message: "You cannot perform attempt operations for a different student identifier.",
        });
      }

      if (authUser.credentialId) {
        const cred = await this.repo.findCredentialById(authUser.credentialId, schoolId);
        if (!cred || cred.revokedAt || cred.expiresAt <= new Date()) {
          throw new ForbiddenException({
            code: "CREDENTIAL_INVALID_OR_REVOKED",
            message: "Your CBT examination credential is revoked or expired.",
          });
        }
      }

      const student = await this.repo.findStudentById(authUser.studentId, schoolId);
      if (!student) {
        throw new ForbiddenException({
          code: "STUDENT_NOT_FOUND",
          message: "Student record not found in this school.",
        });
      }
      if (student.status !== StudentStatus.ACTIVE) {
        throw new ForbiddenException({
          code: "STUDENT_INACTIVE",
          message: `Student account is in '${student.status}' status and cannot sit for examinations.`,
        });
      }

      return {
        tenantId: school.tenantId,
        schoolId: school.id,
        student,
      };
    }

    const userId = typeof authUser === "string" ? authUser : authUser?.sub;
    const user = await this.repo.findUserWithRoles(userId);
    if (!user || !user.isActive || user.isSuspended) {
      throw new ForbiddenException("Authenticated user account is inactive or suspended.");
    }

    const school = await this.repo.findSchool(schoolId);
    if (!school) {
      throw new NotFoundException("Target school not found.");
    }

    // Tenant Membership Verification
    if (user.platformRole === PlatformRole.SUPER_ADMIN) {
      await this.supportAccessService.assertSupportReadAccess(user.id, schoolId, {
        resource: "cbt/attempt",
        sensitive: true,
      });
    } else {
      const membership = user.tenantMemberships.find(
        (m) => m.tenantId === school.tenantId && m.status === "ACTIVE"
      );
      if (!membership) {
        throw new ForbiddenException("You do not have access to this school organization.");
      }
    }

    // Determine authoritative student identity strictly from caller session
    const authenticatedStudentId =
      typeof authUser === "object" && authUser?.studentId
        ? authUser.studentId
        : userId;

    // Reject any requested student ID that does not match authenticated identity (DEF-CBT-05 & DEF-CBT-06)
    if (requestedStudentId && requestedStudentId !== authenticatedStudentId) {
      throw new ForbiddenException({
        code: "STUDENT_ID_MISMATCH",
        message: "You cannot perform attempt operations for a different student identifier.",
      });
    }

    const targetStudentId = authenticatedStudentId;

    // Authoritative Student Profile Lookup
    const student = await this.repo.findStudentById(targetStudentId, schoolId);
    if (!student) {
      throw new ForbiddenException({
        code: "STUDENT_NOT_FOUND",
        message: "Student record not found in this school.",
      });
    }

    if (student.status !== StudentStatus.ACTIVE) {
      throw new ForbiddenException({
        code: "STUDENT_INACTIVE",
        message: `Student account is in '${student.status}' status and cannot sit for examinations.`,
      });
    }

    return {
      tenantId: school.tenantId,
      schoolId: school.id,
      student,
    };
  }

  /**
   * Starts a new examination attempt or idempotently resumes an existing active attempt.
   */
  async startAttempt(authUser: any, dto: StartAttemptDto) {
    const ctx = await this.resolveStudentContext(authUser, dto.schoolId, dto.studentId, dto.examId);
    const serverNow = new Date();

    // 1. Retrieve Exam
    const exam = await this.repo.findExamForAttempt(dto.examId, dto.schoolId);
    if (!exam || exam.tenantId !== ctx.tenantId || exam.schoolId !== ctx.schoolId) {
      throw new NotFoundException("CBT examination not found in this school.");
    }

    // 2. Exam Availability & Status
    if (exam.status !== CBTExamStatus.PUBLISHED && (exam.status as string) !== "ACTIVE") {
      throw new BadRequestException({
        code: "EXAM_NOT_AVAILABLE",
        message: `Examination is currently in '${exam.status}' status and cannot be started.`,
      });
    }

    if (serverNow < exam.startDateTime) {
      throw new BadRequestException({
        code: "EXAM_NOT_STARTED",
        message: `Examination is not yet open. It begins at ${exam.startDateTime.toISOString()}.`,
      });
    }

    if (serverNow >= exam.endDateTime) {
      throw new BadRequestException({
        code: "EXAM_EXPIRED",
        message: `Examination has ended. Closing time was ${exam.endDateTime.toISOString()}.`,
      });
    }

    // 3. Student Enrollment & Cohort Eligibility
    const enrollment = await this.repo.findActiveEnrollment(ctx.student.id, exam.academicYearId);
    if (!enrollment) {
      throw new ForbiddenException({
        code: "NO_ACTIVE_ENROLLMENT",
        message: "Student does not hold an active enrollment for this academic session.",
      });
    }

    if (enrollment.classId !== exam.classId) {
      throw new ForbiddenException({
        code: "WRONG_CLASS_COHORT",
        message: "Student is enrolled in a different grade/class level than this examination.",
      });
    }

    if (exam.classArmId && enrollment.classArmId !== exam.classArmId) {
      throw new ForbiddenException({
        code: "WRONG_ARM_COHORT",
        message: "Student is not enrolled in the specific class arm targeted by this examination.",
      });
    }

    if (exam.classArmId && exam.classArm?.campusId && enrollment.campusId !== exam.classArm.campusId) {
      throw new ForbiddenException({
        code: "WRONG_CAMPUS_COHORT",
        message: "Student is not located on the campus site targeted by this examination.",
      });
    }

    // 4. Resolve Effective Invigilator Verification Policy & Single Attempt Enforcement
    const schoolConfig = await this.repo.findSchoolConfig(ctx.tenantId, ctx.schoolId);
    const effectiveRequireVerification =
      exam.requireInvigilatorVerification ?? schoolConfig?.requireInvigilatorVerification ?? false;

    const existingAttempt = await this.repo.findAttemptByExamAndStudent(exam.id, ctx.student.id);

    if (existingAttempt) {
      // If already submitted or timed out: strictly reject second attempt
      if (
        existingAttempt.status === CBTAttemptStatus.SUBMITTED ||
        existingAttempt.status === CBTAttemptStatus.TIMED_OUT
      ) {
        throw new ConflictException({
          code: "ATTEMPT_ALREADY_COMPLETED",
          message: `Examination has already been finalized in '${existingAttempt.status}' status. Multiple attempts are strictly prohibited.`,
        });
      }

      if (existingAttempt.status === CBTAttemptStatus.CANCELLED) {
        throw new ConflictException({
          code: "ATTEMPT_CANCELLED",
          message: "Your examination attempt has been cancelled by an administrator.",
        });
      }

      // Check if active attempt has passed its authoritative deadline
      if (serverNow.getTime() >= new Date(existingAttempt.deadline).getTime()) {
        this.logger.warn(`[CBT TIMEOUT] Attempt ${existingAttempt.id} expired. Auto-finalizing as TIMED_OUT.`);
        return this.internalFinalizeTimeout(existingAttempt, exam);
      }

      if (effectiveRequireVerification) {
        const sittingVerification = await this.repo.findVerificationForAttempt(
          existingAttempt.id,
          exam.id,
          ctx.student.id
        );
        if (
          !sittingVerification ||
          sittingVerification.revokedAt ||
          sittingVerification.expiresAt <= serverNow
        ) {
          throw new ForbiddenException({
            code: "INVIGILATOR_VERIFICATION_REQUIRED",
            message:
              "Invigilator verification for this sitting is missing, revoked, or expired.",
          });
        }
      }

      // Idempotent resume of valid in-progress attempt
      return this.buildAttemptSessionResponse(existingAttempt, exam, ctx.student.id);
    }

    // 5. Calculate Authoritative Deadline
    const calculatedDeadline = new Date(serverNow.getTime() + exam.durationMinutes * 60000);
    const authoritativeDeadline =
      calculatedDeadline < exam.endDateTime ? calculatedDeadline : exam.endDateTime;

    const attemptId = crypto.randomUUID();
    const seed = this.randomizer.deriveQuestionSeed(attemptId, ctx.student.id);

    // 6. Atomically Initialize Attempt with Pre-allocated Answer Rows (& Sitting Verification Binding)
    let createdAttempt: any;
    try {
      createdAttempt = await this.repo.createAttemptWithPreallocatedAnswers({
        id: attemptId,
        tenantId: ctx.tenantId,
        schoolId: ctx.schoolId,
        examId: exam.id,
        studentId: ctx.student.id,
        startedAt: serverNow,
        deadline: authoritativeDeadline,
        seed,
        questions: exam.questions,
        requireInvigilatorVerification: effectiveRequireVerification,
      });
    } catch (err: any) {
      // Catch race condition: another concurrent request created the attempt
      if (err?.code === "P2002") {
        const racedAttempt = await this.repo.findAttemptByExamAndStudent(exam.id, ctx.student.id);
        if (racedAttempt) {
          return this.buildAttemptSessionResponse(racedAttempt, exam, ctx.student.id);
        }
      }
      throw err;
    }

    this.logger.log(`[CBT AUDIT] Attempt started: ${createdAttempt.id} for student ${ctx.student.id} on exam ${exam.id}`);
    return this.buildAttemptSessionResponse(createdAttempt, exam, ctx.student.id);
  }

  /**
   * Retrieves active attempt session.
   */
  async getAttemptSession(authUser: any, schoolId: string, attemptId: string) {
    const attempt = await this.repo.findAttemptById(attemptId);
    if (!attempt || attempt.schoolId !== schoolId) {
      throw new NotFoundException("Attempt not found in this school.");
    }

    const ctx = await this.resolveStudentContext(authUser, schoolId, attempt.studentId, attempt.examId);
    if (attempt.studentId !== ctx.student.id) {
      throw new ForbiddenException({
        code: "STUDENT_ID_MISMATCH",
        message: "You are not authorized to view another student's attempt.",
      });
    }

    const serverNow = new Date();
    if (attempt.status === CBTAttemptStatus.IN_PROGRESS && serverNow.getTime() >= new Date(attempt.deadline).getTime()) {
      return this.internalFinalizeTimeout(attempt, attempt.exam);
    }

    return this.buildAttemptSessionResponse(attempt, attempt.exam, ctx.student.id);
  }

  /**
   * Autosaves candidate answer with database-enforced optimistic concurrency (CAS).
   */
  async saveAnswer(authUser: any, attemptId: string, dto: SaveAnswerDto) {
    const attempt = await this.repo.findAttemptById(attemptId);
    if (!attempt || attempt.schoolId !== dto.schoolId) {
      throw new NotFoundException("Attempt not found in this school.");
    }

    const ctx = await this.resolveStudentContext(authUser, dto.schoolId, attempt.studentId, attempt.examId);
    if (attempt.studentId !== ctx.student.id) {
      throw new ForbiddenException({
        code: "STUDENT_ID_MISMATCH",
        message: "You cannot modify another student's attempt answers.",
      });
    }

    // 1. Status Check
    if (attempt.status !== CBTAttemptStatus.IN_PROGRESS) {
      throw new ConflictException({
        code: "ATTEMPT_NOT_IN_PROGRESS",
        message: `Cannot save answer: Attempt is in '${attempt.status}' status.`,
      });
    }

    // 1b. Parent Exam Status Check: Closed exams accept zero student answer writes
    if (attempt.exam.status !== CBTExamStatus.PUBLISHED) {
      throw new ConflictException({
        code: "EXAM_NOT_ACTIVE",
        message: `Cannot save answer: Examination is in '${attempt.exam.status}' status (must be PUBLISHED).`,
      });
    }

    // 2. Server-Authoritative Timer Check (Zero Grace Period)
    // Resolution of Rollback Contradiction: Commit TIMED_OUT settlement to DB first, then throw 403.
    const serverNow = new Date();
    if (serverNow.getTime() >= new Date(attempt.deadline).getTime()) {
      this.logger.warn(`[CBT TIMEOUT] Save rejected. Attempt ${attemptId} passed deadline ${attempt.deadline.toISOString()}. Finalizing as TIMED_OUT.`);
      const settled = await this.internalFinalizeTimeout(attempt, attempt.exam);
      throw new ForbiddenException({
        code: "EXAM_DEADLINE_EXPIRED",
        message: "Examination deadline has expired. This attempt has been closed and submitted with saved answers evaluated.",
        attemptStatus: CBTAttemptStatus.TIMED_OUT,
        totalScore: settled.totalScore,
      });
    }

    // 3. Question Validation
    const question = attempt.exam.questions.find((q) => q.id === dto.questionId);
    if (!question) {
      throw new BadRequestException("Specified question does not belong to this examination.");
    }

    // 4. Validate Answer Payload Format
    this.validateAnswerPayload(question, dto.answerPayload);

    // 5. Optimistic Concurrency CAS Execution
    const casResult = await this.repo.saveAnswerCAS({
      attemptId,
      questionId: dto.questionId,
      answerPayload: dto.answerPayload,
      expectedVersion: dto.expectedVersion,
    });

    if (!casResult.success) {
      const freshAttempt = await this.repo.findAttemptById(attemptId);
      if (freshAttempt && freshAttempt.exam.status !== CBTExamStatus.PUBLISHED) {
        throw new ConflictException({
          code: "EXAM_NOT_ACTIVE",
          message: `Cannot save answer: Examination is in '${freshAttempt.exam.status}' status (must be PUBLISHED).`,
        });
      }
      if (freshAttempt && freshAttempt.status !== CBTAttemptStatus.IN_PROGRESS) {
        throw new ConflictException({
          code: "ATTEMPT_ALREADY_FINALIZED",
          message: `Cannot save answer: Attempt is in '${freshAttempt.status}' status.`,
        });
      }
      const current = await this.repo.findCurrentAnswer(attemptId, dto.questionId);
      throw new ConflictException({
        code: "VERSION_CONFLICT",
        message: "Concurrent modification conflict. Your answer was not saved because a newer version exists.",
        currentVersion: current?.version || dto.expectedVersion,
        currentPayload: current?.answerPayload || null,
      });
    }

    return {
      success: true,
      questionId: dto.questionId,
      newVersion: casResult.newVersion,
    };
  }

  /**
   * Finalizes candidate attempt with objective auto-grading and atomic CAS transition.
   */
  async submitAttempt(authUser: any, schoolId: string, attemptId: string) {
    const attempt = await this.repo.findAttemptById(attemptId);
    if (!attempt || attempt.schoolId !== schoolId) {
      throw new NotFoundException("Attempt not found in this school.");
    }

    const ctx = await this.resolveStudentContext(authUser, schoolId, attempt.studentId, attempt.examId);
    if (attempt.studentId !== ctx.student.id) {
      throw new ForbiddenException({
        code: "STUDENT_ID_MISMATCH",
        message: "You cannot submit another student's attempt.",
      });
    }

    // 1. Idempotency: If already finalized, return stored result without re-grading
    if (
      attempt.status === CBTAttemptStatus.SUBMITTED ||
      attempt.status === CBTAttemptStatus.TIMED_OUT
    ) {
      return {
        success: true,
        status: attempt.status,
        totalScore: Number(attempt.totalScore),
        percentage: Number(attempt.percentage),
        isPassed: attempt.isPassed,
        isFinalized: true,
      };
    }

    if (attempt.status === CBTAttemptStatus.CANCELLED) {
      throw new ConflictException({
        code: "ATTEMPT_CANCELLED",
        message: "This examination attempt was cancelled by an administrator.",
      });
    }

    // 1b. Parent Exam Status Check: Closed exams accept zero student submissions
    if (attempt.exam.status !== CBTExamStatus.PUBLISHED) {
      throw new ConflictException({
        code: "EXAM_CLOSED",
        message: `Cannot submit attempt: Examination is in '${attempt.exam.status}' status (must be PUBLISHED).`,
      });
    }

    // 2. Evaluate Deadline for State (SUBMITTED vs TIMED_OUT)
    const serverNow = new Date();
    const isLate = serverNow.getTime() >= new Date(attempt.deadline).getTime();
    const targetStatus = isLate ? CBTAttemptStatus.TIMED_OUT : CBTAttemptStatus.SUBMITTED;
    const submittedAt = isLate ? attempt.deadline : serverNow;

    // 3. Objective Auto-Grading Engine
    const grading = this.gradeAttempt(attempt);

    // 4. Atomic Compare-And-Swap Finalization
    const casResult = await this.repo.finalizeAttemptCAS({
      attemptId,
      targetStatus,
      submittedAt,
      totalScore: grading.totalScore,
      percentage: grading.percentage,
      isPassed: grading.isPassed,
      questionScores: grading.questionScores,
    });

    if (!casResult.won) {
      // A competing submission, timeout settlement, or exam closure won: reread committed attempt
      const finalized = await this.repo.findAttemptById(attemptId);
      if (
        finalized &&
        finalized.exam.status !== CBTExamStatus.PUBLISHED &&
        finalized.status === CBTAttemptStatus.IN_PROGRESS
      ) {
        throw new ConflictException({
          code: "EXAM_CLOSED",
          message: `Cannot submit attempt: Examination is in '${finalized.exam.status}' status.`,
        });
      }
      return {
        success: true,
        status: finalized?.status || targetStatus,
        totalScore: finalized?.totalScore ? Number(finalized.totalScore) : Number(grading.totalScore),
        percentage: finalized?.percentage ? Number(finalized.percentage) : Number(grading.percentage),
        isPassed: finalized?.isPassed ?? grading.isPassed,
        isFinalized: true,
      };
    }

    this.logger.log(`[CBT AUDIT] Attempt finalized: ${attemptId} (${targetStatus}) with totalScore=${grading.totalScore.toFixed(2)}, percentage=${grading.percentage.toFixed(2)}%`);

    return {
      success: true,
      status: targetStatus,
      totalScore: Number(grading.totalScore),
      percentage: Number(grading.percentage),
      isPassed: grading.isPassed,
      submittedAt: submittedAt.toISOString(),
      isFinalized: true,
    };
  }

  /**
   * Retrieves attempt result for student with strict privacy restrictions.
   */
  async getAttemptResult(authUser: any, schoolId: string, attemptId: string) {
    const attempt = await this.repo.findAttemptById(attemptId);
    if (!attempt || attempt.schoolId !== schoolId) {
      throw new NotFoundException("Attempt not found in this school.");
    }

    const ctx = await this.resolveStudentContext(authUser, schoolId, attempt.studentId, attempt.examId);
    if (attempt.studentId !== ctx.student.id) {
      throw new ForbiddenException({
        code: "STUDENT_ID_MISMATCH",
        message: "You cannot view another student's attempt results.",
      });
    }

    if (attempt.status === CBTAttemptStatus.IN_PROGRESS) {
      throw new BadRequestException("Examination is still in progress. Submit your exam to view results.");
    }

    if (attempt.status === CBTAttemptStatus.CANCELLED) {
      return {
        attemptId: attempt.id,
        status: attempt.status,
        message: "This examination attempt was cancelled by an administrator.",
      };
    }

    const exam = attempt.exam;

    // Privacy Guard: If immediate scoring is suppressed
    if (!exam.showScoreImmediate) {
      return {
        attemptId: attempt.id,
        examTitle: exam.title,
        status: attempt.status,
        submittedAt: attempt.submittedAt?.toISOString() || null,
        message: "Your exam has been submitted successfully. Scores will be released by your instructor.",
      };
    }

    return {
      attemptId: attempt.id,
      examTitle: exam.title,
      status: attempt.status,
      startedAt: attempt.startedAt.toISOString(),
      submittedAt: attempt.submittedAt?.toISOString() || null,
      totalMarks: Number(exam.totalMarks),
      passMarks: exam.passMarks ? Number(exam.passMarks) : null,
      totalScore: attempt.totalScore ? Number(attempt.totalScore) : 0,
      percentage: attempt.percentage ? Number(attempt.percentage) : 0,
      isPassed: attempt.isPassed,
    };
  }

  // -------------------------------------------------------------
  // INTERNAL HELPERS
  // -------------------------------------------------------------

  /**
   * Grades all objective questions against authoritative publishedPayload snapshot.
   */
  private gradeAttempt(attempt: any) {
    return gradeCBTAttempt(attempt);
  }

  /**
   * Internal timeout finalization when deadline has expired.
   */
  private async internalFinalizeTimeout(attempt: any, exam: any) {
    const grading = this.gradeAttempt(attempt);

    await this.repo.finalizeAttemptCAS({
      attemptId: attempt.id,
      targetStatus: CBTAttemptStatus.TIMED_OUT,
      submittedAt: attempt.deadline,
      totalScore: grading.totalScore,
      percentage: grading.percentage,
      isPassed: grading.isPassed,
      questionScores: grading.questionScores,
    });

    const refreshed = await this.repo.findAttemptById(attempt.id);
    return {
      attemptId: attempt.id,
      status: refreshed?.status || CBTAttemptStatus.TIMED_OUT,
      totalScore: refreshed?.totalScore ? Number(refreshed.totalScore) : Number(grading.totalScore),
      percentage: refreshed?.percentage ? Number(refreshed.percentage) : Number(grading.percentage),
      isPassed: refreshed?.isPassed ?? grading.isPassed,
      message: "Examination deadline expired. Saved answers were automatically evaluated.",
    };
  }

  /**
   * Validates structure of candidate answer payload for objective question type.
   */
  private validateAnswerPayload(question: any, payload: any) {
    if (!payload || typeof payload !== "object") {
      throw new BadRequestException("answerPayload must be a valid JSON object.");
    }

    const validOptionIds = new Set(question.options.map((o: any) => o.id));

    if (question.questionType === CBTQuestionType.SINGLE_CHOICE || question.questionType === CBTQuestionType.TRUE_FALSE) {
      if (!payload.selectedOptionId || typeof payload.selectedOptionId !== "string") {
        throw new BadRequestException("answerPayload for single choice or true/false must contain 'selectedOptionId'.");
      }
      if (!validOptionIds.has(payload.selectedOptionId)) {
        throw new BadRequestException("selectedOptionId is not a valid option for this question.");
      }
    } else if (question.questionType === CBTQuestionType.MULTIPLE_CHOICE) {
      if (!Array.isArray(payload.selectedOptionIds)) {
        throw new BadRequestException("answerPayload for multiple choice must contain 'selectedOptionIds' array.");
      }
      for (const id of payload.selectedOptionIds) {
        if (!validOptionIds.has(id)) {
          throw new BadRequestException(`Option id '${id}' is not a valid option for this question.`);
        }
      }
    }
  }

  /**
   * Compiles student presentation payload with deterministic shuffle and defensive secrecy sanitization.
   */
  private buildAttemptSessionResponse(attempt: any, exam: any, studentId: string) {
    const serverNow = new Date();
    const remainingSeconds = Math.max(
      0,
      Math.floor((new Date(attempt.deadline).getTime() - serverNow.getTime()) / 1000)
    );

    // Randomize and sanitize presentation questions
    const presentationQuestions = this.randomizer.randomizePresentationQuestions(
      exam.questions,
      attempt.id,
      studentId,
      {
        randomizeQuestions: exam.randomizeQuestions,
        randomizeOptions: exam.randomizeOptions,
      }
    );

    // Format current saved answers
    const savedAnswers = (attempt.answers || []).map((ans: any) => ({
      questionId: ans.questionId,
      answerPayload: ans.answerPayload,
      version: ans.version,
    }));

    return {
      attemptId: attempt.id,
      examId: exam.id,
      examTitle: exam.title,
      instructions: exam.instructions,
      status: attempt.status,
      startedAt: attempt.startedAt.toISOString(),
      deadline: attempt.deadline.toISOString(),
      remainingSeconds,
      durationMinutes: exam.durationMinutes,
      totalMarks: Number(exam.totalMarks),
      allowReview: exam.allowReview,
      questions: presentationQuestions,
      savedAnswers,
    };
  }
}
