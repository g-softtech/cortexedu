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
import { SyncQuestionsDto, SyncQuestionDto } from "../dto/sync-questions.dto.js";
import { CBTExamStatus, CBTQuestionType } from "@schoolos/database";

@Injectable()
export class CBTQuestionService {
  private readonly logger = new Logger(CBTQuestionService.name);

  constructor(
    private readonly repo: CBTRepository,
    private readonly examService: CBTExamService
  ) {}

  /**
   * Synchronize (replace) all questions and options for a CBT draft exam.
   */
  async syncQuestions(userId: string, examId: string, dto: SyncQuestionsDto) {
    const auth = await this.examService.authorizeUser(userId, dto.schoolId);
    const exam = await this.repo.findExamById(examId);

    if (!exam || exam.tenantId !== auth.tenantId || exam.schoolId !== auth.schoolId) {
      throw new NotFoundException("CBT exam not found.");
    }

    // 1. Strict Immutability & Lifecycle Locking Check
    if (exam.status === CBTExamStatus.PENDING_APPROVAL) {
      throw new ConflictException({
        code: "CANNOT_EDIT_SUBMITTED_EXAM",
        message: "Cannot modify questions: Examination is currently pending approval and locked against edits.",
      });
    }
    if (exam.status === CBTExamStatus.APPROVED) {
      throw new ConflictException({
        code: "CANNOT_EDIT_APPROVED_EXAM",
        message: "Cannot modify questions: Examination has been approved and locked against edits.",
      });
    }
    if (
      exam.status !== CBTExamStatus.DRAFT &&
      exam.status !== CBTExamStatus.RETURNED_FOR_CORRECTION
    ) {
      throw new ConflictException({
        code: "CANNOT_EDIT_PUBLISHED_EXAM",
        message: `Cannot modify questions: Exam is in '${exam.status}' status. Questions are permanently immutable.`,
      });
    }

    // 2. Author / Admin Check & Active Assignment Re-verification
    if (!auth.isAdmin) {
      if (exam.authorId !== auth.staffProfileId) {
        throw new ForbiddenException("Only the author or an administrator can modify questions for this exam.");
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

    // 3. Question Validation
    const processedQuestions = dto.questions.map((q, qIndex) => {
      // Validate Question Type
      if (q.questionType === "SUBJECTIVE" || (q.questionType as string) === CBTQuestionType.SUBJECTIVE) {
        throw new BadRequestException({
          code: "SUBJECTIVE_NOT_SUPPORTED",
          message: `Question #${qIndex + 1}: Subjective questions are not supported in the objective examination engine.`,
        });
      }

      const validTypes: string[] = [
        CBTQuestionType.SINGLE_CHOICE,
        CBTQuestionType.MULTIPLE_CHOICE,
        CBTQuestionType.TRUE_FALSE,
      ];
      if (!validTypes.includes(q.questionType)) {
        throw new BadRequestException(
          `Question #${qIndex + 1}: Unsupported question type '${q.questionType}'. Must be SINGLE_CHOICE, MULTIPLE_CHOICE, or TRUE_FALSE.`
        );
      }

      // Validate Points
      if (q.points <= 0) {
        throw new BadRequestException(`Question #${qIndex + 1}: Points must be greater than zero.`);
      }

      // Validate Options
      if (!Array.isArray(q.options) || q.options.length < 2) {
        throw new BadRequestException(`Question #${qIndex + 1}: Must provide at least 2 options.`);
      }

      q.options.forEach((opt, oIndex) => {
        if (!opt.content || opt.content.trim() === "") {
          throw new BadRequestException(`Question #${qIndex + 1}, Option #${oIndex + 1}: Option content cannot be empty.`);
        }
      });

      const correctCount = q.options.filter((opt) => opt.isCorrect).length;

      if (q.questionType === CBTQuestionType.SINGLE_CHOICE) {
        if (correctCount !== 1) {
          throw new BadRequestException(
            `Question #${qIndex + 1} (SINGLE_CHOICE): Must have exactly one correct option (found ${correctCount}).`
          );
        }
      } else if (q.questionType === CBTQuestionType.TRUE_FALSE) {
        if (q.options.length !== 2) {
          throw new BadRequestException(`Question #${qIndex + 1} (TRUE_FALSE): Must have exactly 2 options.`);
        }
        if (correctCount !== 1) {
          throw new BadRequestException(`Question #${qIndex + 1} (TRUE_FALSE): Must have exactly one correct option.`);
        }
      } else if (q.questionType === CBTQuestionType.MULTIPLE_CHOICE) {
        if (correctCount < 1) {
          throw new BadRequestException(`Question #${qIndex + 1} (MULTIPLE_CHOICE): Must have at least one correct option.`);
        }
      }

      return {
        questionType: q.questionType as CBTQuestionType,
        questionText: q.questionText.trim(),
        explanation: q.explanation?.trim() || undefined,
        points: q.points,
        orderIndex: q.orderIndex ?? qIndex,
        options: q.options.map((opt, optIdx) => ({
          content: opt.content.trim(),
          isCorrect: Boolean(opt.isCorrect),
          orderIndex: opt.orderIndex ?? optIdx,
        })),
      };
    });

    // 4. Atomically sync
    const updated = await this.repo.syncQuestions(examId, processedQuestions);
    this.logger.log(`[CBT AUDIT] Synced ${processedQuestions.length} questions for exam ${examId} by user ${userId}`);
    return updated;
  }
}
