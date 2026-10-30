import {
  Injectable,
  ForbiddenException,
  NotFoundException,
  BadRequestException,
  ConflictException,
  Logger,
} from "@nestjs/common";
import { CBTRepository } from "../repositories/cbt.repository.js";
import { CBTExamService } from "./cbt-exam.service.js";
import {
  CBTExamStatus,
  CBTQuestionType,
  CBTPublishingPolicy,
  Prisma,
} from "@schoolos/database";

@Injectable()
export class CBTPublicationService {
  private readonly logger = new Logger(CBTPublicationService.name);

  constructor(
    private readonly repo: CBTRepository,
    private readonly examService: CBTExamService
  ) {}

  /**
   * Validate, compile snapshots, and atomically publish a CBT examination.
   */
  async publishExam(userId: string, schoolId: string, examId: string) {
    const auth = await this.examService.authorizeUser(userId, schoolId);
    const exam = await this.repo.findExamById(examId);

    if (!exam || exam.tenantId !== auth.tenantId || exam.schoolId !== auth.schoolId) {
      throw new NotFoundException("CBT exam not found.");
    }

    // 0. School Publishing Policy Gating
    const policy = await this.repo.getEffectiveSchoolPolicy(auth.tenantId, schoolId);

    if (policy === CBTPublishingPolicy.REQUIRE_APPROVAL) {
      if (!auth.isAdmin) {
        throw new ForbiddenException({
          code: "APPROVAL_REQUIRED_BY_POLICY",
          message:
            "Examination cannot be published directly. School policy requires administrative review and approval prior to publication.",
        });
      }
      if (exam.status !== CBTExamStatus.APPROVED) {
        throw new ConflictException({
          code: "EXAM_NOT_APPROVED",
          message: `Cannot publish exam: Examination must be in 'APPROVED' status under school approval policy, but is currently in '${exam.status}'.`,
        });
      }
    } else {
      // DIRECT_PUBLISH policy
      // 1. Author/Admin check & Active Assignment Re-verification
      if (!auth.isAdmin) {
        if (exam.authorId !== auth.staffProfileId) {
          throw new ForbiddenException("Only the author or an administrator can publish this exam.");
        }
        const assignment = await this.repo.findPrimaryTeacherAssignment({
          tenantId: auth.tenantId,
          schoolId: auth.schoolId,
          userId,
          academicYearId: exam.academicYearId,
          subjectId: exam.subjectId,
          classId: exam.classId,
          classArmId: exam.classArmId,
        });
        if (!assignment) {
          throw new ForbiddenException({
            code: "PRIMARY_TEACHER_ASSIGNMENT_REQUIRED",
            message: "You no longer hold an active primary teacher assignment for this cohort.",
          });
        }
      }

      // 2. Exam must currently be in DRAFT or APPROVED status
      if (exam.status !== CBTExamStatus.DRAFT && exam.status !== CBTExamStatus.APPROVED) {
        throw new ConflictException({
          code: "EXAM_NOT_IN_DRAFT",
          message: `Cannot publish exam: Exam is already in '${exam.status}' status.`,
        });
      }
    }

    // 3. Exam must have at least 1 question
    if (!exam.questions || exam.questions.length === 0) {
      throw new BadRequestException({
        code: "NO_QUESTIONS_FOUND",
        message: "Cannot publish an exam without questions. Please add questions first.",
      });
    }

    // 4. AssessmentComponent binding validation
    if (!exam.assessmentComponentId) {
      throw new BadRequestException({
        code: "ASSESSMENT_COMPONENT_REQUIRED",
        message: "An authoritative AssessmentComponent must be linked before publishing the CBT exam.",
      });
    }

    const component = await this.repo.findAssessmentComponent(
      exam.tenantId,
      exam.schoolId,
      exam.assessmentComponentId
    );
    if (!component) {
      throw new NotFoundException("Linked AssessmentComponent not found in this school.");
    }

    // Verify component context matches exam
    if (
      component.subjectId !== exam.subjectId ||
      component.academicYearId !== exam.academicYearId ||
      component.termId !== exam.termId
    ) {
      throw new BadRequestException(
        "Linked AssessmentComponent does not match the subject, academic year, or term of this exam."
      );
    }
    if (exam.classId && component.classId && component.classId !== exam.classId) {
      throw new BadRequestException(
        "Linked AssessmentComponent does not match the class of this exam."
      );
    }

    // Verify AssessmentComponent.maxScore equals exam.totalMarks
    const examTotalMarks = Number(exam.totalMarks);
    const compMaxScore = Number(component.maxScore);
    if (Math.abs(examTotalMarks - compMaxScore) > 0.01) {
      throw new BadRequestException({
        code: "MARKS_COMPONENT_MISMATCH",
        message: `Exam totalMarks (${examTotalMarks.toFixed(2)}) must match linked AssessmentComponent maxScore (${compMaxScore.toFixed(2)}).`,
      });
    }

    // 5. Total Question Points vs Exam Total Marks Verification
    let totalQuestionPoints = 0;
    for (const q of exam.questions) {
      if ((q.questionType as string) === "SUBJECTIVE" || (q.questionType as string) === CBTQuestionType.SUBJECTIVE) {
        throw new BadRequestException({
          code: "SUBJECTIVE_NOT_SUPPORTED",
          message: `Question '${q.questionText}' is subjective. Subjective questions cannot be published in the objective exam engine.`,
        });
      }

      const qPoints = Number(q.points);
      if (qPoints <= 0) {
        throw new BadRequestException(`Question '${q.questionText}' has invalid point value (${qPoints}).`);
      }
      totalQuestionPoints += qPoints;

      // Validate options presence and at least one correct answer
      if (!q.options || q.options.length < 2) {
        throw new BadRequestException(`Question '${q.questionText}' must have at least 2 options.`);
      }
      const correctCount = q.options.filter((o) => o.isCorrect).length;
      if (correctCount < 1) {
        throw new BadRequestException(`Question '${q.questionText}' does not have any correct option selected.`);
      }
    }

    if (Math.abs(totalQuestionPoints - examTotalMarks) > 0.01) {
      throw new BadRequestException({
        code: "POINTS_TOTAL_MARKS_MISMATCH",
        message: `Sum of question points (${totalQuestionPoints.toFixed(2)}) does not equal configured exam totalMarks (${examTotalMarks.toFixed(2)}).`,
      });
    }

    // 6. Availability and Duration Verification
    if (exam.startDateTime >= exam.endDateTime) {
      throw new BadRequestException("Exam startDateTime must be strictly earlier than endDateTime.");
    }
    if (exam.durationMinutes <= 0) {
      throw new BadRequestException("Exam durationMinutes must be greater than zero.");
    }

    // 7. Compile Immutable Snapshots
    const compiledAt = new Date().toISOString();

    // Authoritative Server-Side Snapshot (with answer keys)
    const publishedPayload: Prisma.InputJsonValue = {
      examId: exam.id,
      title: exam.title,
      instructions: exam.instructions,
      durationMinutes: exam.durationMinutes,
      totalMarks: examTotalMarks,
      passMarks: exam.passMarks ? Number(exam.passMarks) : null,
      compiledAt,
      questions: exam.questions.map((q) => ({
        id: q.id,
        questionType: q.questionType,
        questionText: q.questionText,
        explanation: q.explanation,
        points: Number(q.points),
        orderIndex: q.orderIndex,
        options: q.options.map((opt) => ({
          id: opt.id,
          content: opt.content,
          isCorrect: opt.isCorrect,
          orderIndex: opt.orderIndex,
        })),
      })),
    };

    // Student-Safe Presentation Snapshot (COMPLETELY STRIPPED of answer keys and correctness)
    const presentationPayload: Prisma.InputJsonValue = {
      examId: exam.id,
      title: exam.title,
      instructions: exam.instructions,
      durationMinutes: exam.durationMinutes,
      totalMarks: examTotalMarks,
      randomizeQuestions: exam.randomizeQuestions,
      randomizeOptions: exam.randomizeOptions,
      allowReview: exam.allowReview,
      showScoreImmediate: exam.showScoreImmediate,
      compiledAt,
      questions: exam.questions.map((q) => ({
        id: q.id,
        questionType: q.questionType,
        questionText: q.questionText,
        points: Number(q.points),
        orderIndex: q.orderIndex,
        options: q.options.map((opt) => ({
          id: opt.id,
          content: opt.content,
          orderIndex: opt.orderIndex,
          // CRITICAL SECURITY ASSERTION:
          // Notice: 'isCorrect' is OMITTED.
          // Notice: 'explanation' is OMITTED.
        })),
      })),
    };

    // 8. Atomically Transition to PUBLISHED
    const actorRole = auth.role || (auth.isAdmin ? "SCHOOL_ADMIN" : "TEACHER");
    const publishedExam = await this.repo.publishExam({
      examId,
      publishedPayload,
      presentationPayload,
      actorUserId: userId,
      actorRole,
    });

    this.logger.log(`[CBT AUDIT] Exam published: ${examId} (${exam.title}) by user ${userId} in school ${schoolId}`);
    return publishedExam;
  }
}
