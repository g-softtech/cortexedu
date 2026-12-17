import {
  Injectable,
  ForbiddenException,
  NotFoundException,
  BadRequestException,
  ConflictException,
  Logger,
  Optional,
} from "@nestjs/common";
import {
  CBTRepository,
  TeacherAssignmentLookupParams,
} from "../repositories/cbt.repository.js";
import {
  CBTGradebookIntegrationService,
  IngestionResult,
  CBTSyncStatusResult,
} from "./cbt-gradebook-integration.service.js";
import { CreateExamDto } from "../dto/create-exam.dto.js";
import { UpdateExamDto } from "../dto/update-exam.dto.js";
import { extractRolesForSchool } from "../../common/auth/role-resolution.helper.js";
import { QueryExamsDto } from "../dto/query-exams.dto.js";
import { SyncGradebookDto } from "../dto/sync-gradebook.dto.js";
import {
  CBTExamStatus,
  PlatformRole,
  StudentStatus,
  Prisma,
} from "@schoolos/database";

export interface CBTAuthContext {
  tenantId: string;
  schoolId: string;
  userId: string;
  staffProfileId?: string;
  isAdmin: boolean;
  isPrimaryTeacher: boolean;
  role?: string;
}

import { SupportAccessService } from "../../common/auth/support-access.service.js";

@Injectable()
export class CBTExamService {
  private readonly logger = new Logger(CBTExamService.name);

  constructor(
    private readonly repo: CBTRepository,
    private readonly supportAccessService: SupportAccessService,
    @Optional() private readonly integrationService?: CBTGradebookIntegrationService
  ) {}

  /**
   * Authorizes the user and establishes their administrative or primary teacher scope.
   */
  async authorizeUser(
    userId: string,
    schoolId: string,
    cohortCheck?: {
      academicYearId: string;
      subjectId: string;
      classId?: string | null;
      classArmId?: string | null;
    }
  ): Promise<CBTAuthContext> {
    const user = await this.repo.findUserWithRoles(userId);
    if (!user || user.isSuspended || !user.isActive) {
      throw new ForbiddenException("Authenticated identity not found, inactive, or suspended.");
    }

    const school = await this.repo.findSchool(schoolId);
    if (!school) {
      throw new NotFoundException("Target school not found.");
    }

    // 1. Super Admin (requires active Support Access session)
    if (user.platformRole === PlatformRole.SUPER_ADMIN) {
      await this.supportAccessService.assertSupportReadAccess(userId, schoolId, {
        resource: "cbt/exam",
        sensitive: true,
      });
      const staff = await this.repo.findStaffProfile(userId, school.tenantId, schoolId);
      return {
        tenantId: school.tenantId,
        schoolId,
        userId,
        staffProfileId: staff?.id,
        isAdmin: true,
        isPrimaryTeacher: true,
        role: "SUPER_ADMIN",
      };
    }

    // 2. Tenant / School Admin
    const membership = user.tenantMemberships.find((m) => m.tenantId === school.tenantId);
    if (!membership) {
      throw new ForbiddenException("User does not belong to this school organization.");
    }

    const roleCodes = extractRolesForSchool(membership.roleAssignments, schoolId, school.tenantId);
    const isTenantAdmin = roleCodes.includes("TENANT_ADMIN");
    const isSchoolAdmin = roleCodes.includes("SCHOOL_ADMIN");
    const staff = await this.repo.findStaffProfile(userId, school.tenantId, schoolId);

    // 2a. Tenant Admin retains tenant-wide administrative authority across all schools
    if (isTenantAdmin) {
      return {
        tenantId: school.tenantId,
        schoolId,
        userId,
        staffProfileId: staff?.id,
        isAdmin: true,
        isPrimaryTeacher: true,
        role: "TENANT_ADMIN",
      };
    }

    // 2b. School Admin: Scoped strictly to schools where user holds an active UserSchoolAccess record
    const hasSchoolAccess = (user.schoolAccess || []).some(
      (access: any) => access.schoolId === schoolId && access.status === "ACTIVE"
    );

    if (isSchoolAdmin && hasSchoolAccess) {
      return {
        tenantId: school.tenantId,
        schoolId,
        userId,
        staffProfileId: staff?.id,
        isAdmin: true,
        isPrimaryTeacher: true,
        role: "SCHOOL_ADMIN",
      };
    }

    // 3. Teacher Access Gate
    if (!staff || !hasSchoolAccess) {
      throw new ForbiddenException({
        code: "STAFF_PROFILE_REQUIRED",
        message: "No active staff profile or school access found for this school.",
      });
    }

    let isPrimaryTeacher = false;
    if (cohortCheck) {
      const assignment = await this.repo.findPrimaryTeacherAssignment({
        tenantId: school.tenantId,
        schoolId,
        userId,
        academicYearId: cohortCheck.academicYearId,
        subjectId: cohortCheck.subjectId,
        classId: cohortCheck.classId,
        classArmId: cohortCheck.classArmId,
      });

      if (!assignment) {
        throw new ForbiddenException({
          code: "PRIMARY_TEACHER_ASSIGNMENT_REQUIRED",
          message: "Only an authorized primary teacher can author or publish examinations for this subject and class cohort.",
        });
      }
      isPrimaryTeacher = true;
    }

    return {
      tenantId: school.tenantId,
      schoolId,
      userId,
      staffProfileId: staff.id,
      isAdmin: false,
      isPrimaryTeacher,
      role: "TEACHER",
    };
  }

  /**
   * Create a new CBT Exam draft with strict relational and mathematical validation.
   */
  async createDraftExam(userId: string, dto: CreateExamDto) {
    // 1. Authorize user (enforcing PRIMARY teacher gate if user is not admin)
    const auth = await this.authorizeUser(userId, dto.schoolId, {
      academicYearId: dto.academicYearId,
      subjectId: dto.subjectId,
      classId: dto.classId,
      classArmId: dto.classArmId,
    });

    // 2. Ensure authorId is resolved
    let authorId = auth.staffProfileId;
    if (!authorId) {
      // Admin without staff profile: find any admin staff profile or require one
      const anyStaff = await this.repo.findStaffProfile(userId, auth.tenantId, auth.schoolId);
      if (anyStaff) {
        authorId = anyStaff.id;
      } else {
        // Fallback: look for any staff record belonging to this school
        const fallbackStaff = await this.repo.client.staffProfile.findFirst({
          where: { tenantId: auth.tenantId, schoolId: auth.schoolId, status: "ACTIVE" },
        });
        if (!fallbackStaff) {
          throw new BadRequestException("An active staff profile is required in this school to assign as author.");
        }
        authorId = fallbackStaff.id;
      }
    }

    // 3. Validate Availability Dates
    const start = new Date(dto.startDateTime);
    const end = new Date(dto.endDateTime);
    if (isNaN(start.getTime()) || isNaN(end.getTime())) {
      throw new BadRequestException("Invalid date format for startDateTime or endDateTime.");
    }
    if (start >= end) {
      throw new BadRequestException("startDateTime must be strictly earlier than endDateTime.");
    }

    // 4. Validate Duration and Marks
    if (dto.durationMinutes <= 0) {
      throw new BadRequestException("durationMinutes must be greater than zero.");
    }
    if (dto.totalMarks <= 0) {
      throw new BadRequestException("totalMarks must be greater than zero.");
    }
    if (dto.passMarks !== undefined && dto.passMarks !== null) {
      if (dto.passMarks <= 0) {
        throw new BadRequestException("passMarks must be greater than zero.");
      }
      if (dto.passMarks > dto.totalMarks) {
        throw new BadRequestException("passMarks cannot exceed totalMarks.");
      }
    }

    // 5. Verify Academic Context
    const contextCheck = await this.repo.verifyAcademicContext({
      tenantId: auth.tenantId,
      schoolId: auth.schoolId,
      academicYearId: dto.academicYearId,
      termId: dto.termId,
      subjectId: dto.subjectId,
      classId: dto.classId,
      classArmId: dto.classArmId,
    });
    if (!contextCheck.valid) {
      throw new BadRequestException(contextCheck.error);
    }

    // 6. Validate AssessmentComponent if provided
    if (dto.assessmentComponentId) {
      const comp = await this.repo.findAssessmentComponent(auth.tenantId, auth.schoolId, dto.assessmentComponentId);
      if (!comp) {
        throw new NotFoundException("Specified AssessmentComponent not found in this school.");
      }
      if (comp.subjectId !== dto.subjectId || comp.academicYearId !== dto.academicYearId || comp.termId !== dto.termId) {
        throw new BadRequestException("AssessmentComponent does not match the subject, academic year, or term of this exam.");
      }
      if (dto.classId && comp.classId && comp.classId !== dto.classId) {
        throw new BadRequestException("AssessmentComponent does not match the class of this exam.");
      }
      // Check 1:1 binding uniqueness
      const existingBinding = await this.repo.findExamByAssessmentComponent(
        auth.tenantId,
        auth.schoolId,
        dto.assessmentComponentId
      );
      if (existingBinding) {
        throw new ConflictException({
          code: "COMPONENT_ALREADY_BOUND",
          message: "Another CBT exam is already bound to this AssessmentComponent.",
        });
      }
    }

    // 7. Persist Exam Draft
    if (dto.requireInvigilatorVerification === false) {
      const schoolConfig = await this.repo.findSchoolConfig(auth.tenantId, auth.schoolId);
      if (schoolConfig?.requireInvigilatorVerification && !auth.isAdmin) {
        throw new ForbiddenException({
          code: "SCHOOL_POLICY_BYPASS_FORBIDDEN",
          message:
            "School policy requires invigilator verification for formal examinations. Only an administrator can explicitly override this setting.",
        });
      }
    }

    const exam = await this.repo.createExam({
      tenantId: auth.tenantId,
      schoolId: auth.schoolId,
      academicYearId: dto.academicYearId,
      termId: dto.termId,
      subjectId: dto.subjectId,
      classId: dto.classId || null,
      classArmId: dto.classArmId || null,
      assessmentComponentId: dto.assessmentComponentId || null,
      authorId: authorId!,
      title: dto.title.trim(),
      instructions: dto.instructions?.trim() || null,
      durationMinutes: dto.durationMinutes,
      totalMarks: new Prisma.Decimal(dto.totalMarks),
      passMarks: dto.passMarks !== undefined && dto.passMarks !== null ? new Prisma.Decimal(dto.passMarks) : null,
      startDateTime: start,
      endDateTime: end,
      status: CBTExamStatus.DRAFT,
      randomizeQuestions: dto.randomizeQuestions ?? true,
      randomizeOptions: dto.randomizeOptions ?? true,
      allowReview: dto.allowReview ?? true,
      showScoreImmediate: dto.showScoreImmediate ?? false,
      requireInvigilatorVerification:
        dto.requireInvigilatorVerification !== undefined
          ? dto.requireInvigilatorVerification
          : null,
    });

    this.logger.log(`[CBT AUDIT] Exam draft created: ${exam.id} by user ${userId} in school ${auth.schoolId}`);
    return exam;
  }

  /**
   * Retrieve full details of an exam.
   */
  async getExamById(userId: string, schoolId: string, examId: string) {
    const user = await this.repo.findUserWithRoles(userId);
    if (!user || user.isSuspended || !user.isActive) {
      throw new ForbiddenException("Authenticated identity not found, inactive, or suspended.");
    }

    const school = await this.repo.findSchool(schoolId);
    if (!school) {
      throw new NotFoundException("Target school not found.");
    }

    const student = await this.repo.findStudentById(userId, schoolId);
    if (student && student.status === StudentStatus.ACTIVE) {
      const exam = await this.repo.findExamById(examId);
      if (!exam || exam.tenantId !== school.tenantId || exam.schoolId !== schoolId) {
        throw new NotFoundException("CBT exam not found.");
      }
      if (exam.status !== CBTExamStatus.PUBLISHED) {
        throw new ForbiddenException("This examination is not open for viewing.");
      }
      const { publishedPayload, ...safeExam } = exam;
      return safeExam;
    }

    const auth = await this.authorizeUser(userId, schoolId);
    const exam = await this.repo.findExamById(examId);

    if (!exam || exam.tenantId !== auth.tenantId || exam.schoolId !== auth.schoolId) {
      throw new NotFoundException("CBT exam not found.");
    }

    // Teachers can view exams they authored OR for which they hold an assignment
    if (!auth.isAdmin && exam.authorId !== auth.staffProfileId) {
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
        throw new ForbiddenException("You are not authorized to view this exam.");
      }
    }

    const { publishedPayload, ...safeExam } = exam;
    return safeExam;
  }

  /**
   * List exams matching criteria with role scoping.
   */
  async listExams(userId: string, query: QueryExamsDto) {
    const user = await this.repo.findUserWithRoles(userId);
    if (!user || user.isSuspended || !user.isActive) {
      throw new ForbiddenException("Authenticated identity not found, inactive, or suspended.");
    }

    const school = await this.repo.findSchool(query.schoolId);
    if (!school) {
      throw new NotFoundException("Target school not found.");
    }

    const student = await this.repo.findStudentById(userId, query.schoolId);
    if (student && student.status === StudentStatus.ACTIVE) {
      // Return published exams for this student in this school
      return this.repo.findExams({
        tenantId: school.tenantId,
        schoolId: query.schoolId,
        academicYearId: query.academicYearId,
        termId: query.termId,
        subjectId: query.subjectId,
        classId: query.classId,
        classArmId: query.classArmId,
        status: CBTExamStatus.PUBLISHED,
      });
    }

    const auth = await this.authorizeUser(userId, query.schoolId);

    return this.repo.findExams({
      tenantId: auth.tenantId,
      schoolId: auth.schoolId,
      academicYearId: query.academicYearId,
      termId: query.termId,
      subjectId: query.subjectId,
      classId: query.classId,
      classArmId: query.classArmId,
      status: query.status as CBTExamStatus,
      authorStaffId: auth.isAdmin ? undefined : auth.staffProfileId,
    });
  }

  /**
   * Update draft exam metadata. Strictly rejected if not in DRAFT status.
   */
  async updateDraftExam(userId: string, examId: string, dto: UpdateExamDto) {
    const auth = await this.authorizeUser(userId, dto.schoolId);
    const exam = await this.repo.findExamById(examId);

    if (!exam || exam.tenantId !== auth.tenantId || exam.schoolId !== auth.schoolId) {
      throw new NotFoundException("CBT exam not found.");
    }

    // 1. Strict Immutability & Lifecycle Locking Gate
    if (exam.status === CBTExamStatus.PENDING_APPROVAL) {
      throw new ConflictException({
        code: "CANNOT_EDIT_SUBMITTED_EXAM",
        message: "Cannot edit exam: Examination is currently pending approval and locked against edits.",
      });
    }
    if (exam.status === CBTExamStatus.APPROVED) {
      throw new ConflictException({
        code: "CANNOT_EDIT_APPROVED_EXAM",
        message: "Cannot edit exam: Examination has been approved and locked against edits.",
      });
    }
    if (
      exam.status !== CBTExamStatus.DRAFT &&
      exam.status !== CBTExamStatus.RETURNED_FOR_CORRECTION
    ) {
      throw new ConflictException({
        code: "CANNOT_EDIT_PUBLISHED_EXAM",
        message: `Cannot edit exam: Exam is in '${exam.status}' status. Content and settings are permanently immutable.`,
      });
    }

    const targetClassId = dto.classId !== undefined ? (dto.classId || null) : exam.classId;
    const targetClassArmId = dto.classArmId !== undefined ? (dto.classArmId || null) : exam.classArmId;

    // 2. Author/Admin check & Active Assignment Re-verification
    if (!auth.isAdmin) {
      if (exam.authorId !== auth.staffProfileId) {
        throw new ForbiddenException("Only the author or an administrator can update this exam.");
      }
      const assignment = await this.repo.findPrimaryTeacherAssignment({
        tenantId: auth.tenantId,
        schoolId: auth.schoolId,
        userId,
        academicYearId: exam.academicYearId,
        subjectId: exam.subjectId,
        classId: targetClassId,
        classArmId: targetClassArmId,
      });
      if (!assignment) {
        throw new ForbiddenException({
          code: "PRIMARY_TEACHER_ASSIGNMENT_REQUIRED",
          message: "You no longer hold an active primary teacher assignment for this cohort.",
        });
      }
    }

    // 3. Validate Academic Hierarchy if classId or classArmId are updated
    const updateData: Prisma.CBTExamUncheckedUpdateInput = {};

    if (dto.classId !== undefined || dto.classArmId !== undefined) {
      const hierarchy = await this.repo.verifyAcademicContext({
        tenantId: auth.tenantId,
        schoolId: auth.schoolId,
        academicYearId: exam.academicYearId,
        termId: exam.termId,
        subjectId: exam.subjectId,
        classId: targetClassId,
        classArmId: targetClassArmId,
      });
      if (!hierarchy.valid) {
        throw new BadRequestException(hierarchy.error);
      }
      updateData.classId = targetClassId;
      updateData.classArmId = targetClassArmId;
    }

    // 4. Validate Dates if updated
    const start = dto.startDateTime ? new Date(dto.startDateTime) : exam.startDateTime;
    const end = dto.endDateTime ? new Date(dto.endDateTime) : exam.endDateTime;
    if (start >= end) {
      throw new BadRequestException("startDateTime must be strictly earlier than endDateTime.");
    }

    // 5. Validate Duration and Marks if updated
    const duration = dto.durationMinutes ?? exam.durationMinutes;
    if (duration <= 0) {
      throw new BadRequestException("durationMinutes must be greater than zero.");
    }

    const totalMarks = dto.totalMarks !== undefined ? dto.totalMarks : Number(exam.totalMarks);
    if (totalMarks <= 0) {
      throw new BadRequestException("totalMarks must be greater than zero.");
    }

    const passMarks = dto.passMarks !== undefined ? dto.passMarks : (exam.passMarks ? Number(exam.passMarks) : null);
    if (passMarks !== null && passMarks !== undefined) {
      if (passMarks <= 0) {
        throw new BadRequestException("passMarks must be greater than zero.");
      }
      if (passMarks > totalMarks) {
        throw new BadRequestException("passMarks cannot exceed totalMarks.");
      }
    }

    // 6. Validate AssessmentComponent if updating
    if (dto.assessmentComponentId) {
      const comp = await this.repo.findAssessmentComponent(auth.tenantId, auth.schoolId, dto.assessmentComponentId);
      if (!comp) {
        throw new NotFoundException("Specified AssessmentComponent not found in this school.");
      }
      if (
        comp.subjectId !== exam.subjectId ||
        comp.academicYearId !== exam.academicYearId ||
        comp.termId !== exam.termId
      ) {
        throw new BadRequestException(
          "Linked AssessmentComponent does not match the subject, academic year, or term of this exam."
        );
      }
      if (targetClassId && comp.classId && comp.classId !== targetClassId) {
        throw new BadRequestException(
          "Linked AssessmentComponent does not match the class of this exam."
        );
      }
      const existingBinding = await this.repo.findExamByAssessmentComponent(
        auth.tenantId,
        auth.schoolId,
        dto.assessmentComponentId,
        examId
      );
      if (existingBinding) {
        throw new ConflictException({
          code: "COMPONENT_ALREADY_BOUND",
          message: "Another CBT exam is already bound to this AssessmentComponent.",
        });
      }
      updateData.assessmentComponentId = dto.assessmentComponentId;
    } else if (dto.assessmentComponentId === null) {
      updateData.assessmentComponentId = null;
    }

    if (dto.title) updateData.title = dto.title.trim();
    if (dto.instructions !== undefined) updateData.instructions = dto.instructions?.trim() || null;
    if (dto.durationMinutes !== undefined) updateData.durationMinutes = dto.durationMinutes;
    if (dto.totalMarks !== undefined) updateData.totalMarks = new Prisma.Decimal(dto.totalMarks);
    if (dto.passMarks !== undefined) {
      updateData.passMarks = dto.passMarks !== null ? new Prisma.Decimal(dto.passMarks) : null;
    }
    if (dto.startDateTime) updateData.startDateTime = start;
    if (dto.endDateTime) updateData.endDateTime = end;
    if (dto.randomizeQuestions !== undefined) updateData.randomizeQuestions = dto.randomizeQuestions;
    if (dto.randomizeOptions !== undefined) updateData.randomizeOptions = dto.randomizeOptions;
    if (dto.allowReview !== undefined) updateData.allowReview = dto.allowReview;
    if (dto.showScoreImmediate !== undefined) updateData.showScoreImmediate = dto.showScoreImmediate;
    if (dto.requireInvigilatorVerification !== undefined) {
      if (dto.requireInvigilatorVerification === false) {
        const schoolConfig = await this.repo.findSchoolConfig(auth.tenantId, auth.schoolId);
        if (schoolConfig?.requireInvigilatorVerification && !auth.isAdmin) {
          throw new ForbiddenException({
            code: "SCHOOL_POLICY_BYPASS_FORBIDDEN",
            message:
              "School policy requires invigilator verification for formal examinations. Only an administrator can explicitly override this setting.",
          });
        }
      }
      updateData.requireInvigilatorVerification = dto.requireInvigilatorVerification;
    }

    const updated = await this.repo.updateExam(examId, updateData);
    this.logger.log(`[CBT AUDIT] Exam draft updated: ${examId} by user ${userId}`);
    return updated;
  }

  /**
   * Transition exam to CLOSED status.
   * Supports normal closure (safeguarded against active attempts) and administrative force-closure.
   */
  async closeExam(
    userId: string,
    schoolId: string,
    examId: string,
    options?: {
      forceClose?: boolean;
      reason?: string;
      expectedVersion?: number;
    }
  ) {
    const auth = await this.authorizeUser(userId, schoolId);
    const exam = await this.repo.findExamById(examId);

    if (!exam || exam.tenantId !== auth.tenantId || exam.schoolId !== auth.schoolId) {
      throw new NotFoundException("CBT exam not found.");
    }

    if (options?.forceClose) {
      // 1. Force closure restricted to authorized administrative authority
      if (!auth.isAdmin) {
        throw new ForbiddenException({
          code: "ADMINISTRATIVE_AUTHORITY_REQUIRED",
          message: "Only administrators can force-close examinations with active attempts.",
        });
      }
      // 2. Mandatory reason verification (minimum 5 non-whitespace characters)
      if (!options.reason || options.reason.trim().length < 5) {
        throw new BadRequestException({
          code: "FORCED_CLOSURE_REASON_REQUIRED",
          message: "A meaningful justification (at least 5 characters) is strictly required for forced examination cutoff.",
        });
      }
    } else {
      // 3. Normal closure permissions: author or administrator with primary teacher assignment check
      if (!auth.isAdmin) {
        if (exam.authorId !== auth.staffProfileId) {
          throw new ForbiddenException("Only the author or an administrator can close this exam.");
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
    }

    if (exam.status === CBTExamStatus.DRAFT) {
      throw new BadRequestException("Cannot close a draft exam. Delete or archive it instead.");
    }

    const actorRole = auth.role || (auth.isAdmin ? "SCHOOL_ADMIN" : "TEACHER");
    const closed = await this.executeWithRetry(() =>
      this.repo.closeExam({
        examId,
        actorUserId: userId,
        actorRole,
        forceClose: options?.forceClose,
        reason: options?.reason,
        expectedVersion: options?.expectedVersion,
      })
    );

    this.logger.log(`[CBT AUDIT] Exam closed: ${examId} by user ${userId} (${actorRole}) forceClose=${!!options?.forceClose}`);

    // Phase 2: Immediate score ingestion attempt if linked to an AssessmentComponent
    let syncResult: any = null;
    if (exam.assessmentComponentId && this.integrationService) {
      try {
        syncResult = await this.integrationService.syncGradebookForExam({
          tenantId: auth.tenantId,
          schoolId: auth.schoolId,
          examId,
          actorUserId: userId,
          actorRole,
          overwriteManualOverrides: false,
        });
        this.logger.log(`[CBT SYNC] Automatic Phase 2 ingestion completed for exam ${examId}: status=${syncResult.status}`);
      } catch (syncErr: any) {
        // Two-phase guarantee: Phase 1 exam closure NEVER rolls back if Phase 2 encounters an error (e.g. locked gradebook)
        this.logger.warn(`[CBT SYNC] Automatic Phase 2 ingestion deferred/skipped for exam ${examId}: ${syncErr.message}`);
      }
    }

    return {
      ...closed,
      syncResult,
    };
  }

  /**
   * Synchronize finalized examination scores into the Gradebook assessment component.
   * Enforces role authorization, examination ownership, CLOSED status, and manual override guards.
   */
  async syncGradebook(
    userId: string,
    schoolId: string | undefined,
    examId: string,
    dto?: SyncGradebookDto
  ): Promise<IngestionResult> {
    // 1. Authoritative examination resolution from DB first (never trust caller's schoolId)
    const exam = await this.repo.findExamById(examId);
    if (!exam) {
      throw new NotFoundException({
        code: "CBT_EXAM_NOT_FOUND",
        message: "CBT exam not found.",
      });
    }

    // 2. Reject mismatched or forged schoolId from caller
    if (schoolId && schoolId !== exam.schoolId) {
      throw new NotFoundException({
        code: "CBT_EXAM_NOT_FOUND",
        message: "CBT exam not found in this school context.",
      });
    }

    // 3. Independently validate the caller's membership and active school access against the exam's authoritative school
    const auth = await this.authorizeUser(userId, exam.schoolId);

    // 4. Strict cross-tenant and cross-school boundary verification
    if (exam.tenantId !== auth.tenantId || exam.schoolId !== auth.schoolId) {
      throw new ForbiddenException({
        code: "CROSS_TENANT_OR_SCHOOL_ACCESS_DENIED",
        message: "Access to examination from an unauthorized tenant or school context is strictly denied.",
      });
    }

    // 5. Exam status check: Must be CLOSED
    if (exam.status !== CBTExamStatus.CLOSED) {
      throw new BadRequestException({
        code: "EXAM_NOT_CLOSED",
        message: `Cannot synchronize Gradebook: Examination is in '${exam.status}' status (must be CLOSED).`,
      });
    }

    // 6. Role / Examination Ownership verification
    if (!auth.isAdmin) {
      if (exam.authorId !== auth.staffProfileId) {
        throw new ForbiddenException({
          code: "AUTHOR_OR_ADMIN_REQUIRED",
          message: "Only the examination author or an administrator can synchronize scores to Gradebook.",
        });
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

    // 7. Manual override options protection:
    // Strictly restricted to authorized administrative roles (SUPER_ADMIN, TENANT_ADMIN, SCHOOL_ADMIN).
    // An examination author/teacher may synchronize while preserving manual overrides but must not replace them merely by supplying a reason.
    if (dto?.overwriteManualOverrides) {
      if (!auth.isAdmin) {
        throw new ForbiddenException({
          code: "ADMIN_OVERRIDE_REQUIRED",
          message: "Overwriting manual gradebook overrides is strictly restricted to administrators (SUPER_ADMIN, TENANT_ADMIN, or SCHOOL_ADMIN). Examination authors cannot overwrite manual overrides.",
        });
      }
      if (!dto.overrideReason || dto.overrideReason.trim().length < 5) {
        throw new BadRequestException({
          code: "OVERRIDE_REASON_REQUIRED",
          message: "A meaningful justification (at least 5 characters) is required to overwrite manual gradebook overrides.",
        });
      }
    }

    if (!this.integrationService) {
      throw new BadRequestException({
        code: "INTEGRATION_SERVICE_UNAVAILABLE",
        message: "CBTGradebookIntegrationService is not available.",
      });
    }

    const actorRole = auth.role || (auth.isAdmin ? "SCHOOL_ADMIN" : "TEACHER");
    const result = await this.integrationService.syncGradebookForExam({
      tenantId: auth.tenantId,
      schoolId: auth.schoolId,
      examId,
      actorUserId: userId,
      actorRole,
      overwriteManualOverrides: dto?.overwriteManualOverrides,
      overrideReason: dto?.overrideReason,
      classArmIdFilter: dto?.classArmId,
    });

    this.logger.log(
      `[CBT GRADEBOOK SYNC] Exam ${examId} synchronized by ${userId} (${actorRole}) - Status: ${result.status}, Synced: ${result.syncedCount}, Overrides: ${result.skippedOverridesCount}, Issues: ${result.issueCount}`
    );

    return result;
  }

  /**
   * Read-only synchronization status inquiry.
   * Derives live status from live relational state without mutating any database records.
   */
  async getSyncStatus(
    userId: string,
    schoolId: string | undefined,
    examId: string
  ): Promise<CBTSyncStatusResult> {
    // 1. Authoritative DB resolution (never trust caller's schoolId)
    const exam = await this.repo.findExamById(examId);
    if (!exam) {
      throw new NotFoundException({
        code: "CBT_EXAM_NOT_FOUND",
        message: "CBT exam not found.",
      });
    }

    // 2. Reject mismatched or forged schoolId from caller
    if (schoolId && schoolId !== exam.schoolId) {
      throw new NotFoundException({
        code: "CBT_EXAM_NOT_FOUND",
        message: "CBT exam not found in this school context.",
      });
    }

    // 3. Independently validate the caller's membership and active school access against the exam's authoritative school
    const auth = await this.authorizeUser(userId, exam.schoolId);

    // 4. Strict cross-tenant and cross-school boundary verification
    if (exam.tenantId !== auth.tenantId || exam.schoolId !== auth.schoolId) {
      throw new ForbiddenException({
        code: "CROSS_TENANT_OR_SCHOOL_ACCESS_DENIED",
        message: "Access to examination from an unauthorized tenant or school context is strictly denied.",
      });
    }

    // 5. Role / Ownership verification: Admin OR Author OR Assigned Teacher
    if (!auth.isAdmin && exam.authorId !== auth.staffProfileId) {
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
          code: "AUTHOR_OR_ADMIN_REQUIRED",
          message: "You are not authorized to view synchronization status for this exam.",
        });
      }
    }

    // 6. If exam is not linked to an assessment component, return NOT_LINKED
    if (!exam.assessmentComponentId || !exam.assessmentComponent) {
      return {
        examId: exam.id,
        assessmentComponentId: null,
        assessmentComponentTitle: null,
        assessmentComponentMaxScore: null,
        status: "NOT_LINKED",
        syncedCount: 0,
        skippedOverridesCount: 0,
        cancelledCount: 0,
        unattemptedCount: 0,
        unreconciledCount: 0,
        issueCount: 0,
        totalEligible: 0,
        arms: [],
        candidates: [],
      };
    }

    // 7. Invoke read-only candidate reconciliation
    if (!this.integrationService) {
      throw new BadRequestException({
        code: "INTEGRATION_SERVICE_UNAVAILABLE",
        message: "CBTGradebookIntegrationService is not available.",
      });
    }

    const reconciliation = await this.integrationService.reconcileCandidates({
      tenantId: auth.tenantId,
      schoolId: auth.schoolId,
      examId: exam.id,
    });

    return {
      ...reconciliation,
      assessmentComponentTitle: exam.assessmentComponent.title,
      assessmentComponentMaxScore: Number(exam.assessmentComponent.maxScore),
    };
  }

  /**
   * Read-only authorization helper for CBT exam results & attempt inspection.
   * Rejects cross-tenant, cross-school, unauthorized teachers, and unpublished exams.
   */
  private async authorizeExamResultsViewer(
    userId: string,
    schoolId: string | undefined,
    examId: string
  ) {
    const exam = await this.repo.findExamById(examId);
    if (!exam) {
      throw new NotFoundException({
        code: "CBT_EXAM_NOT_FOUND",
        message: "CBT exam not found.",
      });
    }

    if (schoolId && schoolId !== exam.schoolId) {
      throw new NotFoundException({
        code: "CBT_EXAM_NOT_FOUND",
        message: "CBT exam not found in this school context.",
      });
    }

    const auth = await this.authorizeUser(userId, exam.schoolId);

    if (exam.tenantId !== auth.tenantId || exam.schoolId !== auth.schoolId) {
      throw new ForbiddenException({
        code: "CROSS_TENANT_OR_SCHOOL_ACCESS_DENIED",
        message: "Access to examination results from an unauthorized tenant or school is denied.",
      });
    }

    if (
      exam.status !== CBTExamStatus.PUBLISHED &&
      exam.status !== CBTExamStatus.CLOSED &&
      exam.status !== CBTExamStatus.ARCHIVED &&
      (exam.status as string) !== "ACTIVE"
    ) {
      throw new BadRequestException({
        code: "EXAM_RESULTS_NOT_AVAILABLE",
        message: `Examination results are only available for PUBLISHED or CLOSED exams (current status: '${exam.status}').`,
      });
    }

    if (!auth.isAdmin && exam.authorId !== auth.staffProfileId) {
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
          message: "You are not authorized to view results for this examination cohort.",
        });
      }
    }

    return { auth, exam };
  }

  /**
   * Read-only CBT Results & Candidate Attempt Summary (independent of Gradebook).
   */
  async getExamResults(userId: string, schoolId: string | undefined, examId: string) {
    const { auth, exam } = await this.authorizeExamResultsViewer(userId, schoolId, examId);

    const [{ examMeta, attempts, submissions }, eligibleStudents] = await Promise.all([
      this.repo.findExamResultsContext({
        tenantId: auth.tenantId,
        schoolId: auth.schoolId,
        examId: exam.id,
        academicYearId: exam.academicYearId,
        termId: exam.termId,
        subjectId: exam.subjectId,
        classId: exam.classId,
      }),
      this.repo.findEligibleStudentsWithCohort({
        tenantId: auth.tenantId,
        schoolId: auth.schoolId,
        academicYearId: exam.academicYearId,
        classId: exam.classId,
        classArmId: exam.classArmId,
      }),
    ]);

    let syncData: any = null;
    if (exam.assessmentComponentId && this.integrationService) {
      syncData = await this.integrationService.reconcileCandidates({
        tenantId: auth.tenantId,
        schoolId: auth.schoolId,
        examId: exam.id,
      });
    }

    const syncByStudent = new Map<string, any>(
      (syncData?.candidates || []).map((c: any) => [c.studentId, c])
    );
    const attemptByStudent = new Map<string, any>(
      attempts.map((a: any) => [a.studentId, a])
    );

    const lockedSubmission = submissions.find(
      (s) => s.status === "SUBMITTED" || s.status === "APPROVED" || s.status === "PUBLISHED"
    );

    const candidateMap = new Map<string, any>();
    for (const s of eligibleStudents) {
      candidateMap.set(s.id, s);
    }
    for (const a of attempts) {
      if (!candidateMap.has(a.studentId)) {
        candidateMap.set(a.studentId, a.student);
      }
    }

    const maxMarks = Number(exam.totalMarks);
    const passMarks = exam.passMarks ? Number(exam.passMarks) : null;

    const candidates = Array.from(candidateMap.values()).map((student: any) => {
      const attempt = attemptByStudent.get(student.id) || null;
      const enrollment = student.enrollments?.[0] || null;
      const syncInfo = syncByStudent.get(student.id) || null;

      let gradebookSyncStatus:
        | "SYNCHRONIZED"
        | "MANUAL_OVERRIDE"
        | "PENDING"
        | "FAILED"
        | "EXCLUDED"
        | "NOT_LINKED" = "NOT_LINKED";
      let syncMessage: string | null = null;

      if (!exam.assessmentComponentId) {
        gradebookSyncStatus = "NOT_LINKED";
        syncMessage = "No Gradebook component linked to this exam.";
      } else if (syncInfo) {
        if (syncInfo.status === "SYNCED") {
          gradebookSyncStatus = "SYNCHRONIZED";
          syncMessage = syncInfo.message || "Synchronized to Gradebook.";
        } else if (syncInfo.status === "SKIPPED_OVERRIDE") {
          gradebookSyncStatus = "MANUAL_OVERRIDE";
          syncMessage = syncInfo.message || "Preserved teacher manual override.";
        } else if (syncInfo.status === "CANCELLED") {
          gradebookSyncStatus = "EXCLUDED";
          syncMessage = syncInfo.message || "Cancelled attempt excluded from Gradebook.";
        } else if (
          (syncInfo.status === "UNRECONCILED" || syncInfo.status === "STALE") &&
          lockedSubmission
        ) {
          gradebookSyncStatus = "FAILED";
          syncMessage = `Gradebook is locked in ${lockedSubmission.status} status (${syncInfo.message || "awaiting reopen"}).`;
        } else if (syncInfo.status === "UNATTEMPTED") {
          gradebookSyncStatus = "EXCLUDED";
          syncMessage = "No submitted CBT attempt yet.";
        } else {
          gradebookSyncStatus = "PENDING";
          syncMessage = syncInfo.message || "Pending Gradebook synchronization.";
        }
      } else if (attempt?.status === "CANCELLED") {
        gradebookSyncStatus = "EXCLUDED";
        syncMessage = "Attempt cancelled.";
      } else if (attempt?.status === "SUBMITTED" || attempt?.status === "TIMED_OUT") {
        gradebookSyncStatus = lockedSubmission ? "FAILED" : "PENDING";
        syncMessage = lockedSubmission
          ? `Gradebook is locked (${lockedSubmission.status}).`
          : "Ready for Gradebook sync.";
      }

      const score =
        attempt && attempt.totalScore !== null && attempt.totalScore !== undefined
          ? Number(attempt.totalScore)
          : null;
      const percentage =
        attempt && attempt.percentage !== null && attempt.percentage !== undefined
          ? Number(attempt.percentage)
          : null;

      return {
        studentId: student.id,
        studentNumber: student.studentNumber,
        studentName: `${student.firstName} ${student.lastName}`.trim(),
        classId: enrollment?.class?.id || null,
        className: enrollment?.class?.name || examMeta?.class?.name || null,
        classArmId: enrollment?.classArm?.id || null,
        classArmName: enrollment?.classArm?.name || examMeta?.classArm?.name || null,
        campusId: enrollment?.campus?.id || null,
        campusName: enrollment?.campus?.name || null,
        attemptId: attempt?.id || null,
        attemptStatus: attempt?.status || "NOT_STARTED",
        score,
        maxMarks,
        percentage,
        isPassed: attempt?.isPassed ?? null,
        startedAt: attempt?.startedAt || null,
        submittedAt: attempt?.submittedAt || null,
        gradebookSyncStatus,
        syncMessage,
      };
    });

    const submittedRows = candidates.filter(
      (c) => (c.attemptStatus === "SUBMITTED" || c.attemptStatus === "TIMED_OUT") && c.score !== null
    );
    const inProgressCount = candidates.filter((c) => c.attemptStatus === "IN_PROGRESS").length;
    const notStartedCount = candidates.filter((c) => c.attemptStatus === "NOT_STARTED").length;
    const passedCount = submittedRows.filter((c) => c.isPassed === true).length;

    const scores = submittedRows.map((c) => c.score as number);
    const averageScore =
      scores.length > 0
        ? Number((scores.reduce((acc, v) => acc + v, 0) / scores.length).toFixed(2))
        : null;
    const highestScore = scores.length > 0 ? Math.max(...scores) : null;
    const lowestScore = scores.length > 0 ? Math.min(...scores) : null;
    const passRate =
      submittedRows.length > 0
        ? Number(((passedCount / submittedRows.length) * 100).toFixed(1))
        : null;

    return {
      exam: {
        id: exam.id,
        title: exam.title,
        status: exam.status,
        totalMarks: maxMarks,
        passMarks,
        durationMinutes: exam.durationMinutes,
        subjectName: examMeta?.subject?.name || null,
        subjectCode: examMeta?.subject?.code || null,
        className: examMeta?.class?.name || null,
        classArmName: examMeta?.classArm?.name || null,
        academicYearName: examMeta?.academicYear?.name || null,
        termName: examMeta?.term?.name || null,
        assessmentComponentId: exam.assessmentComponentId,
        assessmentComponentTitle: exam.assessmentComponent?.title || null,
      },
      summary: {
        totalEligible: candidates.length,
        attemptedCount: candidates.length - notStartedCount,
        submittedCount: submittedRows.length,
        inProgressCount,
        notStartedCount,
        passedCount,
        averageScore,
        highestScore,
        lowestScore,
        passRate,
      },
      gradebookSync: {
        status: syncData?.status || (exam.assessmentComponentId ? "SYNC_PENDING" : "NOT_LINKED"),
        lockedStatus: lockedSubmission?.status || null,
        explanation: lockedSubmission
          ? `Matching Gradebook submission is currently ${lockedSubmission.status}. CBT scores remain recorded here and cannot overwrite a locked Gradebook unless an administrator reopens it.`
          : exam.assessmentComponentId
          ? "Linked to Gradebook component. Scores sync automatically on exam closure or via Sync to Gradebook."
          : "No Gradebook component linked.",
      },
      candidates,
    };
  }

  /**
   * Read-only Individual CBT Attempt Inspector for authorized Teachers and School Admins.
   */
  async getAttemptInspection(
    userId: string,
    schoolId: string | undefined,
    examId: string,
    attemptId: string
  ) {
    const { auth, exam } = await this.authorizeExamResultsViewer(userId, schoolId, examId);
    const attempt = await this.repo.findExamAttemptForInspection(
      auth.tenantId,
      auth.schoolId,
      exam.id,
      attemptId
    );

    if (!attempt) {
      throw new NotFoundException({
        code: "CBT_ATTEMPT_NOT_FOUND",
        message: "CBT attempt not found for this examination.",
      });
    }

    const answerByQuestionId = new Map<string, any>(
      (attempt.answers || []).map((ans: any) => [ans.questionId, ans])
    );

    const questions = (attempt.exam?.questions || []).map((q: any, idx: number) => {
      const ans = answerByQuestionId.get(q.id);
      const payload = (ans?.answerPayload || {}) as any;
      const selectedOptionIds: string[] = Array.isArray(payload.selectedOptionIds)
        ? payload.selectedOptionIds
        : payload.selectedOptionId
        ? [payload.selectedOptionId]
        : [];

      return {
        questionId: q.id,
        number: idx + 1,
        questionType: q.questionType,
        questionText: q.questionText,
        explanation: q.explanation || null,
        points: Number(q.points),
        awardedScore:
          ans?.awardedScore !== null && ans?.awardedScore !== undefined
            ? Number(ans.awardedScore)
            : null,
        isCorrect: ans?.isCorrect ?? null,
        selectedOptionIds,
        options: (q.options || []).map((opt: any) => ({
          id: opt.id,
          content: opt.content,
          isCorrect: opt.isCorrect,
          isSelected: selectedOptionIds.includes(opt.id),
        })),
      };
    });

    return {
      attempt: {
        id: attempt.id,
        status: attempt.status,
        startedAt: attempt.startedAt,
        submittedAt: attempt.submittedAt,
        totalScore:
          attempt.totalScore !== null && attempt.totalScore !== undefined
            ? Number(attempt.totalScore)
            : null,
        maxMarks: Number(exam.totalMarks),
        percentage:
          attempt.percentage !== null && attempt.percentage !== undefined
            ? Number(attempt.percentage)
            : null,
        isPassed: attempt.isPassed ?? null,
      },
      student: attempt.student,
      exam: {
        id: exam.id,
        title: exam.title,
        subjectName: attempt.exam?.subject?.name || null,
        className: attempt.exam?.class?.name || null,
        classArmName: attempt.exam?.classArm?.name || null,
      },
      questions,
    };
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
}
