import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
  ConflictException,
  Logger,
} from "@nestjs/common";
import {
  CBTExamStatus,
  CBTPublishingPolicy,
  CBTQuestionType,
} from "@schoolos/database";
import { CBTRepository } from "../repositories/cbt.repository.js";
import { CBTExamService } from "./cbt-exam.service.js";
import {
  SubmitExamDto,
  ApproveExamDto,
  ReturnExamDto,
  QueryApprovalQueueDto,
} from "../dto/workflow-actions.dto.js";

@Injectable()
export class CBTApprovalService {
  private readonly logger = new Logger(CBTApprovalService.name);

  constructor(
    private readonly repo: CBTRepository,
    private readonly examService: CBTExamService
  ) {}

  /**
   * Submit or resubmit an eligible examination for administrative approval.
   */
  async submitForApproval(
    userId: string,
    schoolId: string,
    examId: string,
    dto?: SubmitExamDto
  ) {
    const auth = await this.examService.authorizeUser(userId, schoolId);
    const exam = await this.repo.findExamById(examId);

    if (!exam || exam.tenantId !== auth.tenantId || exam.schoolId !== auth.schoolId) {
      throw new NotFoundException("CBT exam not found.");
    }

    // 0. School Policy Gating: Submit only applies when REQUIRE_APPROVAL is configured
    const policy = await this.repo.getEffectiveSchoolPolicy(auth.tenantId, schoolId);
    if (policy === CBTPublishingPolicy.DIRECT_PUBLISH) {
      throw new BadRequestException({
        code: "DIRECT_PUBLISH_POLICY_ACTIVE",
        message:
          "School CBT publishing policy is DIRECT_PUBLISH. Submission for approval is not required; authorized examinations can be published directly.",
      });
    }

    // 1. Author and Primary Teacher Assignment check
    if (!auth.isAdmin) {
      if (exam.authorId !== auth.staffProfileId) {
        throw new ForbiddenException("Only the author or an administrator can submit this exam for approval.");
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

    // 2. Exam status validation
    if (
      exam.status !== CBTExamStatus.DRAFT &&
      exam.status !== CBTExamStatus.RETURNED_FOR_CORRECTION
    ) {
      throw new ConflictException({
        code: "INVALID_LIFECYCLE_TRANSITION",
        message: `Cannot submit exam for review: Examination is in '${exam.status}' status (must be DRAFT or RETURNED_FOR_CORRECTION).`,
      });
    }

    // 3. Pre-submission invariant validations (Questions, Balance, Component)
    if (!exam.questions || exam.questions.length === 0) {
      throw new BadRequestException({
        code: "NO_QUESTIONS_FOUND",
        message: "Cannot submit an exam without questions. Please add questions first.",
      });
    }

    if (!exam.assessmentComponentId) {
      throw new BadRequestException({
        code: "ASSESSMENT_COMPONENT_REQUIRED",
        message: "An authoritative AssessmentComponent must be linked before submitting the CBT exam.",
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
      throw new BadRequestException("Linked AssessmentComponent does not match the class of this exam.");
    }

    const examTotalMarks = Number(exam.totalMarks);
    const compMaxScore = Number(component.maxScore);
    if (Math.abs(examTotalMarks - compMaxScore) > 0.01) {
      throw new BadRequestException({
        code: "MARKS_COMPONENT_MISMATCH",
        message: `Exam totalMarks (${examTotalMarks.toFixed(2)}) must match linked AssessmentComponent maxScore (${compMaxScore.toFixed(2)}).`,
      });
    }

    let totalQuestionPoints = 0;
    for (const q of exam.questions) {
      if ((q.questionType as string) === "SUBJECTIVE" || (q.questionType as string) === CBTQuestionType.SUBJECTIVE) {
        throw new BadRequestException({
          code: "SUBJECTIVE_NOT_SUPPORTED",
          message: `Question '${q.questionText}' is subjective. Subjective questions cannot be evaluated in the objective exam engine.`,
        });
      }

      const qPoints = Number(q.points);
      if (qPoints <= 0) {
        throw new BadRequestException(`Question '${q.questionText}' has invalid point value (${qPoints}).`);
      }
      totalQuestionPoints += qPoints;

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

    if (exam.startDateTime >= exam.endDateTime) {
      throw new BadRequestException("Exam startDateTime must be strictly earlier than endDateTime.");
    }
    if (exam.durationMinutes <= 0) {
      throw new BadRequestException("Exam durationMinutes must be greater than zero.");
    }

    // 4. Atomic Transition via Repository
    const actorRole = auth.role || (auth.isAdmin ? "SCHOOL_ADMIN" : "TEACHER");
    const updated = await this.repo.submitExam({
      examId,
      actorUserId: userId,
      actorRole,
      expectedVersion: dto?.expectedVersion,
      comments: dto?.comments,
    });

    this.logger.log(
      `[CBT APPROVAL] Exam ${examId} submitted for approval by user ${userId} (${actorRole}) in school ${schoolId}`
    );

    return updated;
  }

  /**
   * Retrieve pending examinations in the approval queue for authorized administrators.
   */
  async getApprovalQueue(
    userId: string,
    schoolId: string,
    query: QueryApprovalQueueDto
  ) {
    const auth = await this.examService.authorizeUser(userId, schoolId);

    if (!auth.isAdmin) {
      throw new ForbiddenException({
        code: "ADMINISTRATIVE_AUTHORITY_REQUIRED",
        message:
          "Administrative authority (SUPER_ADMIN, TENANT_ADMIN, or SCHOOL_ADMIN) is required to view the approval queue.",
      });
    }

    const items = await this.repo.getApprovalQueue({
      tenantId: auth.tenantId,
      schoolId,
      subjectId: query.subjectId,
      classId: query.classId,
    });

    // Enrich each queue item with authoritative separation of duties flag
    return items.map((ex) => {
      const isSelfAuthor = ex.author.userId === userId;
      const isSelfSubmitter = ex.submittedBy === userId;
      const canApprove = !isSelfAuthor && !isSelfSubmitter;
      return {
        ...ex,
        canApprove,
        selfReviewBlocked: !canApprove,
        selfReviewReason: !canApprove
          ? isSelfAuthor
            ? "You are the author of this examination."
            : "You submitted this examination for approval."
          : null,
      };
    });
  }

  /**
   * Approve a pending examination with strict anti-self-approval enforcement.
   */
  async approveExam(
    userId: string,
    schoolId: string,
    examId: string,
    dto?: ApproveExamDto
  ) {
    const auth = await this.examService.authorizeUser(userId, schoolId);

    if (!auth.isAdmin) {
      throw new ForbiddenException({
        code: "ADMINISTRATIVE_AUTHORITY_REQUIRED",
        message:
          "Administrative authority (SUPER_ADMIN, TENANT_ADMIN, or SCHOOL_ADMIN) is required to approve examinations.",
      });
    }

    const exam = await this.repo.findExamById(examId);
    if (!exam || exam.tenantId !== auth.tenantId || exam.schoolId !== auth.schoolId) {
      throw new NotFoundException("CBT exam not found.");
    }

    const actorRole = auth.role || "SCHOOL_ADMIN";
    const approved = await this.repo.approveExam({
      examId,
      actorUserId: userId,
      actorRole,
      expectedVersion: dto?.expectedVersion,
      comments: dto?.comments,
    });

    this.logger.log(
      `[CBT APPROVAL] Exam ${examId} approved by user ${userId} (${actorRole}) in school ${schoolId}. Note: Exam remains unpublished until explicitly published.`
    );

    return approved;
  }

  /**
   * Return a pending examination for correction with mandatory review feedback.
   */
  async returnExamForCorrection(
    userId: string,
    schoolId: string,
    examId: string,
    dto: ReturnExamDto
  ) {
    const auth = await this.examService.authorizeUser(userId, schoolId);

    if (!auth.isAdmin) {
      throw new ForbiddenException({
        code: "ADMINISTRATIVE_AUTHORITY_REQUIRED",
        message:
          "Administrative authority (SUPER_ADMIN, TENANT_ADMIN, or SCHOOL_ADMIN) is required to return examinations for correction.",
      });
    }

    const exam = await this.repo.findExamById(examId);
    if (!exam || exam.tenantId !== auth.tenantId || exam.schoolId !== auth.schoolId) {
      throw new NotFoundException("CBT exam not found.");
    }

    if (!dto.reason || dto.reason.trim().length < 5) {
      throw new BadRequestException({
        code: "INVALID_RETURN_REASON",
        message: "A return reason of at least 5 characters is mandatory.",
      });
    }

    const actorRole = auth.role || "SCHOOL_ADMIN";
    const returned = await this.repo.returnExam({
      examId,
      actorUserId: userId,
      actorRole,
      reason: dto.reason.trim(),
      expectedVersion: dto?.expectedVersion,
    });

    this.logger.log(
      `[CBT APPROVAL] Exam ${examId} returned for correction by user ${userId} (${actorRole}): "${dto.reason.trim()}"`
    );

    return returned;
  }
}
