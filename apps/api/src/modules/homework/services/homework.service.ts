import {
  Injectable,
  ForbiddenException,
  NotFoundException,
  BadRequestException,
  ConflictException,
  Logger,
} from "@nestjs/common";
import { HomeworkRepository } from "../repositories/homework.repository.js";
import { extractRolesForSchool } from "../../common/auth/role-resolution.helper.js";
import { SupportAccessService } from "../../common/auth/support-access.service.js";
import {
  CreateHomeworkDto,
  UpdateHomeworkDto,
  ReturnHomeworkDto,
  CreateSubmissionDto,
  GradeSubmissionDto,
  RequestResubmissionDto,
  UpdateSchoolPolicyDto,
  QueryHomeworkDto,
  UploadAttachmentDto,
  UploadAttachmentBinaryDto,
} from "../dto/homework.dto.js";
import {
  HomeworkStatus,
  HomeworkSubmissionStatus,
  HomeworkPublishingPolicy,
  HomeworkAuditAction,
  AttachmentContextType,
  PlatformRole,
  ScoreProvenance,
  Prisma,
} from "@schoolos/database";
import { StorageService } from "./storage.service.js";

@Injectable()
export class HomeworkService {
  private readonly logger = new Logger(HomeworkService.name);

  constructor(
    private readonly repo: HomeworkRepository,
    private readonly storage: StorageService,
    private readonly supportAccessService: SupportAccessService
  ) { }

  /**
   * Resolve user roles and tenancy bounds.
   */
  async authorizeUser(userId: string, schoolId: string) {
    const user = await this.repo.findUserWithRoles(userId);
    if (!user) throw new ForbiddenException("User not found.");

    const access = user.schoolAccess.find((a) => a.schoolId === schoolId);
    if (!access) throw new ForbiddenException("No access to this school.");

    const tenantId = access.tenantId;
    const isSuperAdmin = user.platformRole === PlatformRole.SUPER_ADMIN;
    if (isSuperAdmin) {
      await this.supportAccessService.assertSupportReadAccess(userId, schoolId, {
        resource: "homework",
        sensitive: true,
      });
    }

    const membership = user.tenantMemberships.find((m) => m.tenantId === tenantId);
    const scopedRoleCodes = extractRolesForSchool(membership?.roleAssignments, schoolId, tenantId);
    const scopedRoleSet = new Set(scopedRoleCodes);
    const scopedRoleNames = (membership?.roleAssignments || [])
      .filter((ra) => {
        const code = ra.role?.code;
        if (!code || !scopedRoleSet.has(code)) return false;
        return code === "TENANT_ADMIN" ? ra.schoolId == null : ra.schoolId === schoolId;
      })
      .map((ra) => ra.role?.name?.toUpperCase())
      .filter((n): n is string => Boolean(n));
    const roles = Array.from(new Set([...scopedRoleCodes.map((c) => c.toUpperCase()), ...scopedRoleNames]));

    const isTenantAdmin = roles.includes("TENANT_ADMIN") || roles.includes("TENANT ADMIN");
    const isSchoolAdmin = roles.includes("SCHOOL_ADMIN") || roles.includes("SCHOOL ADMIN") || roles.includes("ADMIN");
    const isTeacher = roles.includes("TEACHER");
    let isStudent = roles.includes("STUDENT");
    let isGuardian = roles.includes("GUARDIAN") || roles.includes("PARENT");
    const isAdmin = isSuperAdmin || isTenantAdmin || isSchoolAdmin;

    if (!isStudent && !isAdmin && !isTeacher) {
      const activeStudent = await this.repo.client.student.findFirst({
        where: { userId, tenantId, schoolId, status: "ACTIVE" },
        select: { id: true },
      });
      if (activeStudent) isStudent = true;
    }

    if (!isGuardian && !isAdmin && !isTeacher && !isStudent) {
      const guardian = await this.repo.client.guardian.findFirst({
        where: { userId, tenantId },
        select: { id: true },
      });
      if (guardian) isGuardian = true;
    }

    return {
      userId,
      tenantId,
      schoolId,
      isAdmin,
      isTeacher,
      isStudent,
      isGuardian,
      roles,
    };
  }

  // -------------------------------------------------------------
  // SCHOOL POLICY (ADMIN ONLY)
  // -------------------------------------------------------------
  async getSchoolPolicy(userId: string, schoolId: string) {
    const auth = await this.authorizeUser(userId, schoolId);
    const policy = await this.repo.getEffectiveSchoolPolicy(auth.tenantId, schoolId);
    return { publishingPolicy: policy };
  }

  async updateSchoolPolicy(userId: string, schoolId: string, dto: UpdateSchoolPolicyDto) {
    const auth = await this.authorizeUser(userId, schoolId);
    if (!auth.isAdmin) {
      throw new ForbiddenException("Only school administrators can configure homework publishing policy.");
    }

    const updated = await this.repo.upsertSchoolPolicy(
      auth.tenantId,
      schoolId,
      dto.publishingPolicy,
      userId
    );

    await this.repo.createAuditLog({
      tenantId: auth.tenantId,
      schoolId,
      actorUserId: userId,
      actorRole: auth.roles[0] || "ADMIN",
      action: HomeworkAuditAction.CONFIG_UPDATED,
      details: { publishingPolicy: dto.publishingPolicy },
    });

    return updated;
  }

  // -------------------------------------------------------------
  // TEACHER AUTHORING & LIFECYCLE
  // -------------------------------------------------------------
  async createHomework(userId: string, schoolId: string, dto: CreateHomeworkDto) {
    const auth = await this.authorizeUser(userId, schoolId);
    if (!auth.isTeacher && !auth.isAdmin) {
      throw new ForbiddenException("Only authorized teachers can create homework.");
    }

    const staff = await this.repo.findStaffProfile(userId, auth.tenantId, schoolId);
    if (!staff) {
      throw new ForbiddenException("Active staff profile required to create homework.");
    }

    // Server-side TeacherSubjectAssignment enforcement
    const assignment = await this.repo.findActiveTeacherAssignment({
      tenantId: auth.tenantId,
      schoolId,
      userId,
      academicYearId: dto.academicYearId,
      subjectId: dto.subjectId,
      classId: dto.classId,
      classArmId: dto.classArmId,
    });

    if (!assignment && !auth.isAdmin) {
      throw new ForbiddenException({
        code: "TEACHER_NOT_ASSIGNED",
        message: "You are not assigned to teach this subject for the specified class or arm.",
      });
    }

    // Verify academic context relational consistency
    const contextCheck = await this.repo.verifyAcademicContext({
      tenantId: auth.tenantId,
      schoolId,
      academicYearId: dto.academicYearId,
      termId: dto.termId,
      subjectId: dto.subjectId,
      classId: dto.classId,
      classArmId: dto.classArmId,
    });

    if (!contextCheck.valid) {
      throw new BadRequestException(contextCheck.error);
    }

    // Validate optional assessment component if provided
    if (dto.assessmentComponentId) {
      const component = await this.repo.client.assessmentComponent.findFirst({
        where: {
          id: dto.assessmentComponentId,
          tenantId: auth.tenantId,
          schoolId,
          subjectId: dto.subjectId,
          classId: dto.classId,
          termId: dto.termId,
        },
      });
      if (!component) {
        throw new BadRequestException("Invalid assessment component or component does not match subject/class/term.");
      }
    }

    const dueDateObj = new Date(dto.dueDate);
    if (isNaN(dueDateObj.getTime())) {
      throw new BadRequestException("Invalid due date format.");
    }

    const created = await this.repo.createAssignment({
      tenantId: auth.tenantId,
      schoolId,
      academicYearId: dto.academicYearId,
      termId: dto.termId,
      subjectId: dto.subjectId,
      classId: dto.classId,
      classArmId: dto.classArmId || null,
      teacherProfileId: staff.id,
      assessmentComponentId: dto.assessmentComponentId || null,
      title: dto.title,
      description: dto.description,
      totalMarks: new Prisma.Decimal(dto.totalMarks),
      dueDate: dueDateObj,
      allowLateSubmission: dto.allowLateSubmission ?? false,
      status: HomeworkStatus.DRAFT,
    });

    await this.repo.createAuditLog({
      tenantId: auth.tenantId,
      schoolId,
      homeworkAssignmentId: created.id,
      actorUserId: userId,
      actorRole: "TEACHER",
      action: HomeworkAuditAction.HOMEWORK_CREATED,
      toStatus: HomeworkStatus.DRAFT,
      details: { title: dto.title, totalMarks: dto.totalMarks },
    });

    return created;
  }

  async updateHomework(userId: string, schoolId: string, assignmentId: string, dto: UpdateHomeworkDto) {
    const auth = await this.authorizeUser(userId, schoolId);
    const existing = await this.repo.findAssignmentById(assignmentId);
    if (!existing || existing.tenantId !== auth.tenantId || existing.schoolId !== schoolId) {
      throw new NotFoundException("Homework assignment not found.");
    }

    const staff = await this.repo.findStaffProfile(userId, auth.tenantId, schoolId);
    if (!auth.isAdmin && (!staff || existing.teacherProfileId !== staff.id)) {
      throw new ForbiddenException("You can only edit homework assignments authored by you.");
    }

    if (existing.status === HomeworkStatus.CLOSED || existing.status === HomeworkStatus.ARCHIVED) {
      throw new BadRequestException("Cannot edit closed or archived homework.");
    }

    const updateData: Prisma.HomeworkAssignmentUncheckedUpdateInput = {};
    if (dto.title !== undefined) updateData.title = dto.title;
    if (dto.description !== undefined) updateData.description = dto.description;
    if (dto.totalMarks !== undefined) updateData.totalMarks = new Prisma.Decimal(dto.totalMarks);
    if (dto.allowLateSubmission !== undefined) updateData.allowLateSubmission = dto.allowLateSubmission;
    if (dto.assessmentComponentId !== undefined) updateData.assessmentComponentId = dto.assessmentComponentId || null;

    if (dto.dueDate) {
      const d = new Date(dto.dueDate);
      if (isNaN(d.getTime())) throw new BadRequestException("Invalid due date format.");
      updateData.dueDate = d;
    }

    const updated = await this.repo.updateAssignment(assignmentId, updateData);

    await this.repo.createAuditLog({
      tenantId: auth.tenantId,
      schoolId,
      homeworkAssignmentId: assignmentId,
      actorUserId: userId,
      actorRole: auth.isAdmin ? "ADMIN" : "TEACHER",
      action: HomeworkAuditAction.HOMEWORK_UPDATED,
      details: dto,
    });

    return updated;
  }

  async publishOrSubmitHomework(userId: string, schoolId: string, assignmentId: string) {
    const auth = await this.authorizeUser(userId, schoolId);
    const existing = await this.repo.findAssignmentById(assignmentId);
    if (!existing || existing.tenantId !== auth.tenantId || existing.schoolId !== schoolId) {
      throw new NotFoundException("Homework assignment not found.");
    }

    const staff = await this.repo.findStaffProfile(userId, auth.tenantId, schoolId);
    if (!auth.isAdmin && (!staff || existing.teacherProfileId !== staff.id)) {
      throw new ForbiddenException("Only the authoring teacher or an administrator can publish this homework.");
    }

    const policy = await this.repo.getEffectiveSchoolPolicy(auth.tenantId, schoolId);

    // If REQUIRE_APPROVAL and actor is not an admin, transition to PENDING_APPROVAL
    if (policy === HomeworkPublishingPolicy.REQUIRE_APPROVAL && !auth.isAdmin) {
      const updated = await this.repo.updateAssignment(assignmentId, {
        status: HomeworkStatus.PENDING_APPROVAL,
        submittedForReviewAt: new Date(),
        rejectionReason: null,
      });

      await this.repo.createAuditLog({
        tenantId: auth.tenantId,
        schoolId,
        homeworkAssignmentId: assignmentId,
        actorUserId: userId,
        actorRole: "TEACHER",
        action: HomeworkAuditAction.HOMEWORK_SUBMITTED_FOR_APPROVAL,
        fromStatus: existing.status,
        toStatus: HomeworkStatus.PENDING_APPROVAL,
      });

      return {
        assignment: updated,
        message: "Homework submitted for administrator approval.",
        policy: HomeworkPublishingPolicy.REQUIRE_APPROVAL,
      };
    }

    // Direct publish (or admin publishing)
    const updated = await this.repo.updateAssignment(assignmentId, {
      status: HomeworkStatus.PUBLISHED,
      rejectionReason: null,
    });

    await this.repo.createAuditLog({
      tenantId: auth.tenantId,
      schoolId,
      homeworkAssignmentId: assignmentId,
      actorUserId: userId,
      actorRole: auth.isAdmin ? "ADMIN" : "TEACHER",
      action: HomeworkAuditAction.HOMEWORK_PUBLISHED,
      fromStatus: existing.status,
      toStatus: HomeworkStatus.PUBLISHED,
    });

    return {
      assignment: updated,
      message: "Homework published successfully.",
      policy,
    };
  }

  async closeHomework(userId: string, schoolId: string, assignmentId: string) {
    const auth = await this.authorizeUser(userId, schoolId);
    const existing = await this.repo.findAssignmentById(assignmentId);
    if (!existing || existing.tenantId !== auth.tenantId || existing.schoolId !== schoolId) {
      throw new NotFoundException("Homework assignment not found.");
    }

    const staff = await this.repo.findStaffProfile(userId, auth.tenantId, schoolId);
    if (!auth.isAdmin && (!staff || existing.teacherProfileId !== staff.id)) {
      throw new ForbiddenException("Only the author or an admin can close this homework.");
    }

    const updated = await this.repo.updateAssignment(assignmentId, {
      status: HomeworkStatus.CLOSED,
    });

    await this.repo.createAuditLog({
      tenantId: auth.tenantId,
      schoolId,
      homeworkAssignmentId: assignmentId,
      actorUserId: userId,
      actorRole: auth.isAdmin ? "ADMIN" : "TEACHER",
      action: HomeworkAuditAction.HOMEWORK_CLOSED,
      fromStatus: existing.status,
      toStatus: HomeworkStatus.CLOSED,
    });

    return updated;
  }

  // -------------------------------------------------------------
  // ADMINISTRATOR APPROVAL QUEUE
  // -------------------------------------------------------------
  async getApprovalQueue(userId: string, schoolId: string) {
    const auth = await this.authorizeUser(userId, schoolId);
    if (!auth.isAdmin) {
      throw new ForbiddenException("Only administrators can view the homework approval queue.");
    }

    return this.repo.queryAssignments({
      tenantId: auth.tenantId,
      schoolId,
      status: HomeworkStatus.PENDING_APPROVAL,
    });
  }

  async approveHomework(userId: string, schoolId: string, assignmentId: string) {
    const auth = await this.authorizeUser(userId, schoolId);
    if (!auth.isAdmin) {
      throw new ForbiddenException("Only administrators can approve homework.");
    }

    const existing = await this.repo.findAssignmentById(assignmentId);
    if (!existing || existing.tenantId !== auth.tenantId || existing.schoolId !== schoolId) {
      throw new NotFoundException("Homework assignment not found.");
    }

    if (existing.status !== HomeworkStatus.PENDING_APPROVAL) {
      throw new BadRequestException("Only homework with PENDING_APPROVAL status can be approved.");
    }

    const updated = await this.repo.updateAssignment(assignmentId, {
      status: HomeworkStatus.PUBLISHED,
      reviewedByUserId: userId,
      reviewedAt: new Date(),
      rejectionReason: null,
    });

    await this.repo.createAuditLog({
      tenantId: auth.tenantId,
      schoolId,
      homeworkAssignmentId: assignmentId,
      actorUserId: userId,
      actorRole: "ADMIN",
      action: HomeworkAuditAction.HOMEWORK_APPROVED,
      fromStatus: HomeworkStatus.PENDING_APPROVAL,
      toStatus: HomeworkStatus.PUBLISHED,
    });

    return updated;
  }

  async returnHomeworkForCorrection(userId: string, schoolId: string, assignmentId: string, dto: ReturnHomeworkDto) {
    const auth = await this.authorizeUser(userId, schoolId);
    if (!auth.isAdmin) {
      throw new ForbiddenException("Only administrators can return homework for correction.");
    }

    const existing = await this.repo.findAssignmentById(assignmentId);
    if (!existing || existing.tenantId !== auth.tenantId || existing.schoolId !== schoolId) {
      throw new NotFoundException("Homework assignment not found.");
    }

    if (existing.status !== HomeworkStatus.PENDING_APPROVAL) {
      throw new BadRequestException("Only homework with PENDING_APPROVAL status can be returned for correction.");
    }

    const updated = await this.repo.updateAssignment(assignmentId, {
      status: HomeworkStatus.RETURNED_FOR_CORRECTION,
      reviewedByUserId: userId,
      reviewedAt: new Date(),
      rejectionReason: dto.reason,
    });

    await this.repo.createAuditLog({
      tenantId: auth.tenantId,
      schoolId,
      homeworkAssignmentId: assignmentId,
      actorUserId: userId,
      actorRole: "ADMIN",
      action: HomeworkAuditAction.HOMEWORK_RETURNED_FOR_CORRECTION,
      fromStatus: HomeworkStatus.PENDING_APPROVAL,
      toStatus: HomeworkStatus.RETURNED_FOR_CORRECTION,
      reason: dto.reason,
    });

    return updated;
  }

  // -------------------------------------------------------------
  // STUDENT WORKSPACE & SUBMISSIONS
  // -------------------------------------------------------------
  async getStudentHomeworkList(userId: string, schoolId: string) {
    const auth = await this.authorizeUser(userId, schoolId);

    // Resolve active student identity
    const student = await this.repo.client.student.findFirst({
      where: { userId, tenantId: auth.tenantId, schoolId, status: "ACTIVE" },
      include: {
        enrollments: {
          where: { status: "ACTIVE" },
          orderBy: { createdAt: "desc" },
          take: 1,
        },
      },
    });

    if (!student || student.enrollments.length === 0) {
      throw new ForbiddenException("Active student enrollment required to view homework.");
    }

    const activeEnrollment = student.enrollments[0];

    // Find all published assignments matching student's class and arm
    const assignments = await this.repo.client.homeworkAssignment.findMany({
      where: {
        tenantId: auth.tenantId,
        schoolId,
        academicYearId: activeEnrollment.academicYearId,
        classId: activeEnrollment.classId,
        OR: [
          { classArmId: activeEnrollment.classArmId },
          { classArmId: null },
        ],
        status: { in: [HomeworkStatus.PUBLISHED, HomeworkStatus.CLOSED] },
      },
      include: {
        subject: true,
        teacher: true,
        attachments: true,
        submissions: {
          where: { studentId: student.id },
          include: { attachments: true },
        },
      },
      orderBy: { dueDate: "asc" },
    });

    return assignments.map((a) => {
      const submission = a.submissions[0] || null;
      const isPastDue = new Date() > new Date(a.dueDate);
      return {
        id: a.id,
        title: a.title,
        description: a.description,
        totalMarks: Number(a.totalMarks),
        dueDate: a.dueDate,
        allowLateSubmission: a.allowLateSubmission,
        status: a.status,
        subject: a.subject,
        teacher: {
          name: `${a.teacher.firstName} ${a.teacher.lastName}`,
        },
        attachments: a.attachments,
        submission: submission
          ? {
            id: submission.id,
            status: submission.status,
            submittedAt: submission.submittedAt,
            isLate: submission.isLate,
            score: submission.score !== null ? Number(submission.score) : null,
            feedback: submission.feedback,
            textSubmission: submission.textSubmission,
            attachments: submission.attachments,
          }
          : null,
        isPastDue,
      };
    });
  }

  async submitHomework(userId: string, schoolId: string, assignmentId: string, dto: CreateSubmissionDto) {
    const auth = await this.authorizeUser(userId, schoolId);

    const student = await this.repo.client.student.findFirst({
      where: { userId, tenantId: auth.tenantId, schoolId, status: "ACTIVE" },
      include: {
        enrollments: {
          where: { status: "ACTIVE" },
          orderBy: { createdAt: "desc" },
          take: 1,
        },
      },
    });

    if (!student || student.enrollments.length === 0) {
      throw new ForbiddenException("Active enrolled student identity required.");
    }

    const assignment = await this.repo.findAssignmentById(assignmentId);
    if (!assignment || assignment.tenantId !== auth.tenantId || assignment.schoolId !== schoolId) {
      throw new NotFoundException("Homework assignment not found.");
    }

    if (assignment.status !== HomeworkStatus.PUBLISHED) {
      throw new BadRequestException("Cannot submit to an unpublished or closed homework assignment.");
    }

    const activeEnrollment = student.enrollments[0];
    if (assignment.classId !== activeEnrollment.classId) {
      throw new ForbiddenException("This homework is not assigned to your class.");
    }
    if (assignment.classArmId && assignment.classArmId !== activeEnrollment.classArmId) {
      throw new ForbiddenException("This homework is not assigned to your class arm.");
    }

    const now = new Date();
    const isLate = now > new Date(assignment.dueDate);

    if (isLate && !assignment.allowLateSubmission) {
      throw new BadRequestException("Submission deadline has passed and late submissions are not accepted.");
    }

    const existingSubmission = await this.repo.findSubmission(auth.tenantId, schoolId, assignmentId, student.id);

    if (existingSubmission) {
      if (existingSubmission.status === HomeworkSubmissionStatus.GRADED) {
        throw new BadRequestException("This homework has already been graded and cannot be resubmitted without teacher authorization.");
      }
      if (
        existingSubmission.status === HomeworkSubmissionStatus.SUBMITTED ||
        existingSubmission.status === HomeworkSubmissionStatus.LATE_SUBMITTED
      ) {
        throw new BadRequestException("Your deliverable is already submitted. Resubmission is permitted only when requested by your instructor.");
      }
      if (existingSubmission.status !== HomeworkSubmissionStatus.RESUBMISSION_REQUESTED) {
        throw new BadRequestException("Resubmission is only permitted when requested by your teacher.");
      }
    }

    const status = isLate ? HomeworkSubmissionStatus.LATE_SUBMITTED : HomeworkSubmissionStatus.SUBMITTED;

    let submissionRecord;
    if (existingSubmission) {
      submissionRecord = await this.repo.updateSubmission(existingSubmission.id, {
        status,
        submittedAt: now,
        isLate,
        textSubmission: dto.textSubmission,
      });

      await this.repo.createAuditLog({
        tenantId: auth.tenantId,
        schoolId,
        homeworkAssignmentId: assignmentId,
        actorUserId: userId,
        actorRole: "STUDENT",
        action: HomeworkAuditAction.SUBMISSION_UPDATED,
        details: {
          submissionId: submissionRecord.id,
          previousText: existingSubmission.textSubmission,
          isLate,
          isResubmission: true,
        },
      });
    } else {
      submissionRecord = await this.repo.createSubmission({
        tenantId: auth.tenantId,
        schoolId,
        homeworkAssignmentId: assignmentId,
        studentId: student.id,
        status,
        submittedAt: now,
        isLate,
        textSubmission: dto.textSubmission,
      });

      await this.repo.createAuditLog({
        tenantId: auth.tenantId,
        schoolId,
        homeworkAssignmentId: assignmentId,
        actorUserId: userId,
        actorRole: "STUDENT",
        action: HomeworkAuditAction.SUBMISSION_CREATED,
        details: { submissionId: submissionRecord.id, isLate },
      });
    }

    return submissionRecord;
  }

  // -------------------------------------------------------------
  // GUARDIAN WARD ACCESS
  // -------------------------------------------------------------
  async getGuardianWardHomework(userId: string, schoolId: string, wardStudentId: string) {
    const auth = await this.authorizeUser(userId, schoolId);

    // Verify guardian ward link
    const guardian = await this.repo.client.guardian.findFirst({
      where: { userId, tenantId: auth.tenantId },
    });
    if (!guardian) {
      throw new ForbiddenException("Guardian profile not found.");
    }

    const link = await this.repo.client.studentGuardian.findFirst({
      where: {
        guardianId: guardian.id,
        studentId: wardStudentId,
        tenantId: auth.tenantId,
      },
      include: {
        student: {
          include: {
            enrollments: {
              where: { schoolId, status: "ACTIVE" },
              orderBy: { createdAt: "desc" },
              take: 1,
            },
          },
        },
      },
    });

    if (!link || !link.student || link.student.enrollments.length === 0) {
      throw new ForbiddenException("Access denied: The specified student is not your linked ward in this school.");
    }

    const enrollment = link.student.enrollments[0];

    const assignments = await this.repo.client.homeworkAssignment.findMany({
      where: {
        tenantId: auth.tenantId,
        schoolId,
        academicYearId: enrollment.academicYearId,
        classId: enrollment.classId,
        OR: [
          { classArmId: enrollment.classArmId },
          { classArmId: null },
        ],
        status: { in: [HomeworkStatus.PUBLISHED, HomeworkStatus.CLOSED] },
      },
      include: {
        subject: true,
        teacher: true,
        submissions: {
          where: { studentId: wardStudentId },
          include: { attachments: true },
        },
      },
      orderBy: { dueDate: "asc" },
    });

    return assignments.map((a) => {
      const submission = a.submissions[0] || null;
      return {
        id: a.id,
        title: a.title,
        description: a.description,
        totalMarks: Number(a.totalMarks),
        dueDate: a.dueDate,
        subject: a.subject,
        teacherName: `${a.teacher.firstName} ${a.teacher.lastName}`,
        submission: submission
          ? {
            id: submission.id,
            status: submission.status,
            submittedAt: submission.submittedAt,
            isLate: submission.isLate,
            score: submission.score !== null ? Number(submission.score) : null,
            feedback: submission.feedback,
          }
          : null,
      };
    });
  }

  // -------------------------------------------------------------
  // TEACHER GRADING CONSOLE & GRADEBOOK SYNC
  // -------------------------------------------------------------
  async getAssignmentSubmissions(userId: string, schoolId: string, assignmentId: string) {
    const auth = await this.authorizeUser(userId, schoolId);
    const assignment = await this.repo.findAssignmentById(assignmentId);
    if (!assignment || assignment.tenantId !== auth.tenantId || assignment.schoolId !== schoolId) {
      throw new NotFoundException("Homework assignment not found.");
    }

    const staff = await this.repo.findStaffProfile(userId, auth.tenantId, schoolId);
    if (!auth.isAdmin && (!staff || assignment.teacherProfileId !== staff.id)) {
      throw new ForbiddenException("You can only view submissions for your own homework assignments.");
    }

    return this.repo.querySubmissionsForAssignment(assignmentId);
  }

  async gradeSubmission(
    userId: string,
    schoolId: string,
    submissionId: string,
    dto: GradeSubmissionDto,
    expectedAssignmentId?: string
  ) {
    const auth = await this.authorizeUser(userId, schoolId);
    const submission = await this.repo.client.homeworkSubmission.findUnique({
      where: { id: submissionId },
      include: { assignment: true, student: true },
    });

    if (!submission || submission.tenantId !== auth.tenantId || submission.schoolId !== schoolId) {
      throw new NotFoundException("Submission not found.");
    }

    if (expectedAssignmentId && submission.homeworkAssignmentId !== expectedAssignmentId) {
      throw new BadRequestException("Submission does not belong to the specified assignment.");
    }

    if (submission.status === HomeworkSubmissionStatus.RESUBMISSION_REQUESTED) {
      throw new BadRequestException("Cannot grade submission while awaiting student correction/resubmission.");
    }

    const staff = await this.repo.findStaffProfile(userId, auth.tenantId, schoolId);
    if (!auth.isAdmin && (!staff || submission.assignment.teacherProfileId !== staff.id)) {
      throw new ForbiddenException("Only the authoring teacher or an admin can grade this submission.");
    }

    if (dto.score < 0 || dto.score > Number(submission.assignment.totalMarks)) {
      throw new BadRequestException(`Score must be between 0 and total marks (${submission.assignment.totalMarks}).`);
    }

    const updated = await this.repo.updateSubmission(submissionId, {
      score: new Prisma.Decimal(dto.score),
      feedback: dto.feedback,
      status: HomeworkSubmissionStatus.GRADED,
      gradedByStaffId: staff ? staff.id : null,
      gradedAt: new Date(),
    });

    // Optional Gradebook Synchronization
    let gradebookSynced = false;
    if (dto.syncGradebook && submission.assignment.assessmentComponentId) {
      gradebookSynced = await this.syncScoreToGradebook(
        auth.tenantId,
        schoolId,
        submission.assignment,
        submission.studentId,
        dto,
        userId,
        auth,
        staff
      );
    }

    await this.repo.createAuditLog({
      tenantId: auth.tenantId,
      schoolId,
      homeworkAssignmentId: submission.homeworkAssignmentId,
      actorUserId: userId,
      actorRole: auth.isAdmin ? "ADMIN" : "TEACHER",
      action: HomeworkAuditAction.SUBMISSION_GRADED,
      details: {
        submissionId,
        score: dto.score,
        gradebookSynced,
      },
    });

    return {
      submission: updated,
      gradebookSynced,
    };
  }

  async requestResubmission(
    userId: string,
    schoolId: string,
    submissionId: string,
    dto: RequestResubmissionDto,
    expectedAssignmentId?: string
  ) {
    const auth = await this.authorizeUser(userId, schoolId);
    const submission = await this.repo.client.homeworkSubmission.findUnique({
      where: { id: submissionId },
      include: { assignment: true, student: true },
    });

    if (!submission || submission.tenantId !== auth.tenantId || submission.schoolId !== schoolId) {
      throw new NotFoundException("Submission not found.");
    }

    if (expectedAssignmentId && submission.homeworkAssignmentId !== expectedAssignmentId) {
      throw new BadRequestException("Submission does not belong to the specified assignment.");
    }

    const staff = await this.repo.findStaffProfile(userId, auth.tenantId, schoolId);
    if (!auth.isAdmin && (!staff || submission.assignment.teacherProfileId !== staff.id)) {
      throw new ForbiddenException("Only the authoring teacher or an admin can request resubmission.");
    }

    const updated = await this.repo.updateSubmission(submissionId, {
      status: HomeworkSubmissionStatus.RESUBMISSION_REQUESTED,
      feedback: dto.feedback,
    });

    await this.repo.createAuditLog({
      tenantId: auth.tenantId,
      schoolId,
      homeworkAssignmentId: submission.homeworkAssignmentId,
      actorUserId: userId,
      actorRole: auth.isAdmin ? "ADMIN" : "TEACHER",
      action: HomeworkAuditAction.SUBMISSION_RESUBMIT_REQUESTED,
      details: {
        submissionId,
        feedback: dto.feedback,
      },
    });

    return updated;
  }

  private async syncScoreToGradebook(
    tenantId: string,
    schoolId: string,
    assignment: any,
    studentId: string,
    dto: GradeSubmissionDto,
    actorUserId: string,
    auth?: any,
    staff?: any
  ): Promise<boolean> {
    const component = await this.repo.client.assessmentComponent.findUnique({
      where: { id: assignment.assessmentComponentId },
    });
    if (!component) return false;

    const score = dto.score;
    if (score < 0 || score > Number(component.maxScore)) {
      throw new BadRequestException(
        `Score (${score}) out of bounds. Must be between 0 and assessment component maximum score (${component.maxScore}).`
      );
    }

    // Find active student enrollment to link to SubjectResult
    const student = await this.repo.client.student.findUnique({
      where: { id: studentId },
      include: {
        enrollments: {
          where: {
            academicYearId: assignment.academicYearId,
            schoolId,
            status: "ACTIVE",
          },
          orderBy: { createdAt: "desc" },
          take: 1,
        },
      },
    });

    if (!student || student.enrollments.length === 0) return false;
    const enrollment = student.enrollments[0];

    // Find or create SubjectResult for this student enrollment, term, subject
    let subjectResult = await this.repo.client.subjectResult.findFirst({
      where: {
        tenantId,
        schoolId,
        enrollmentId: enrollment.id,
        academicYearId: assignment.academicYearId,
        termId: assignment.termId,
        subjectId: assignment.subjectId,
      },
    });

    if (!subjectResult) {
      subjectResult = await this.repo.client.subjectResult.create({
        data: {
          tenantId,
          schoolId,
          enrollmentId: enrollment.id,
          academicYearId: assignment.academicYearId,
          termId: assignment.termId,
          subjectId: assignment.subjectId,
          status: "DRAFT",
        },
      });
    }

    const existingScore = await this.repo.client.assessmentScore.findFirst({
      where: {
        tenantId,
        schoolId,
        subjectResultId: subjectResult.id,
        assessmentComponentId: component.id,
      },
    });

    // Repeated grading with exact identical score is an idempotent no-op (no duplicate audit records)
    if (existingScore && Number(existingScore.score) === score) {
      return true;
    }

    let targetScoreId = "";
    if (existingScore) {
      if (existingScore.provenance === ScoreProvenance.CBT_MANUAL_OVERRIDE) {
        if (!dto.forceGradebookOverride) {
          throw new ConflictException(
            "Assessment score in Gradebook was manually overridden. Automated homework synchronization cannot silently overwrite manual overrides without explicit force override."
          );
        }

        // Client-supplied boolean alone cannot authorize override: backend verifies actor authority
        const isAuthorizedToOverride =
          auth?.isAdmin ||
          (auth?.isTeacher && staff && assignment.teacherProfileId === staff.id);
        if (!isAuthorizedToOverride) {
          throw new ForbiddenException(
            "You do not have administrative or primary educator authority to override manual Gradebook adjustments."
          );
        }
      }

      const updated = await this.repo.client.assessmentScore.update({
        where: { id: existingScore.id },
        data: {
          score: new Prisma.Decimal(score),
          maxScore: component.maxScore,
          weight: component.weight,
          version: { increment: 1 },
        },
      });
      targetScoreId = updated.id;
    } else {
      const created = await this.repo.client.assessmentScore.create({
        data: {
          tenantId,
          schoolId,
          subjectResultId: subjectResult.id,
          assessmentComponentId: component.id,
          score: new Prisma.Decimal(score),
          maxScore: component.maxScore,
          weight: component.weight,
        },
      });
      targetScoreId = created.id;
    }

    const isOverride = existingScore?.provenance === ScoreProvenance.CBT_MANUAL_OVERRIDE;
    // Record ScoreAuditLog for full provenance traceability
    await this.repo.client.scoreAuditLog.create({
      data: {
        tenantId,
        schoolId,
        subjectResultId: subjectResult.id,
        assessmentScoreId: targetScoreId,
        studentId,
        actorUserId,
        actorRole: auth?.isAdmin ? "ADMIN" : "TEACHER",
        previousScore: existingScore?.score ?? null,
        newScore: new Prisma.Decimal(score),
        reason: isOverride
          ? `Authorized manual override via Homework: ${assignment.title} (Assignment ID: ${assignment.id})`
          : `Synchronized from Homework Assignment: ${assignment.title} (Assignment ID: ${assignment.id})`,
      },
    });

    return true;
  }

  // -------------------------------------------------------------
  // SECURE ATTACHMENT INTEGRATION & BINARY STORAGE
  // -------------------------------------------------------------
  async uploadBinaryAttachment(
    userId: string,
    schoolId: string,
    assignmentId: string,
    dto: UploadAttachmentBinaryDto
  ) {
    const auth = await this.authorizeUser(userId, schoolId);
    const assignment = await this.repo.findAssignmentById(assignmentId);
    if (!assignment || assignment.tenantId !== auth.tenantId || assignment.schoolId !== schoolId) {
      throw new NotFoundException("Homework assignment not found.");
    }

    const contextType =
      dto.contextType === "STUDENT_SUBMISSION"
        ? AttachmentContextType.STUDENT_SUBMISSION
        : AttachmentContextType.TEACHER_INSTRUCTION;

    if (contextType === AttachmentContextType.TEACHER_INSTRUCTION) {
      const staff = await this.repo.findStaffProfile(userId, auth.tenantId, schoolId);
      if (!auth.isAdmin && (!staff || assignment.teacherProfileId !== staff.id)) {
        throw new ForbiddenException(
          "Only the authoring teacher or an administrator can upload instructional attachments."
        );
      }
    } else {
      const student = await this.repo.client.student.findFirst({
        where: { userId, tenantId: auth.tenantId, schoolId, status: "ACTIVE" },
      });
      if (!student) {
        throw new ForbiddenException("Active enrolled student required to upload submission deliverable.");
      }
      if (dto.submissionId) {
        const submission = await this.repo.client.homeworkSubmission.findUnique({
          where: { id: dto.submissionId },
        });
        if (!submission || submission.homeworkAssignmentId !== assignmentId) {
          throw new BadRequestException("Submission does not belong to this homework assignment.");
        }
        if (submission.studentId !== student.id) {
          throw new ForbiddenException("Cannot attach deliverable to another student's submission.");
        }
      }
    }

    const buffer = Buffer.from(dto.contentBase64, "base64");
    const stored = await this.storage.saveBinaryFile({
      tenantId: auth.tenantId,
      schoolId,
      contextType,
      originalFileName: dto.fileName,
      declaredMimeType: dto.mimeType,
      buffer,
    });

    let attachment;
    try {
      attachment = await this.repo.client.$transaction(async (tx) => {
        const attach = await tx.homeworkAttachment.create({
          data: {
            tenantId: auth.tenantId,
            schoolId,
            homeworkAssignmentId: assignmentId,
            submissionId: dto.submissionId || null,
            contextType,
            fileName: stored.fileName,
            originalFileName: stored.originalFileName,
            fileSize: stored.fileSize,
            mimeType: stored.mimeType,
            storageKey: stored.storageKey,
            fileUrl: "",
            uploadedByUserId: userId,
          },
        });

        const finalAttach = await tx.homeworkAttachment.update({
          where: { id: attach.id },
          data: {
            fileUrl: `/api/v1/homework/attachments/${attach.id}/download`,
          },
        });

        await tx.homeworkAuditLog.create({
          data: {
            tenantId: auth.tenantId,
            schoolId,
            homeworkAssignmentId: assignmentId,
            actorUserId: userId,
            actorRole: auth.roles[0] || "USER",
            action: HomeworkAuditAction.ATTACHMENT_UPLOADED,
            details: {
              attachmentId: finalAttach.id,
              fileName: finalAttach.fileName,
              storageKey: finalAttach.storageKey,
              fileSize: finalAttach.fileSize,
            },
          },
        });

        return finalAttach;
      });
    } catch (txErr) {
      // Transactional compensation: delete stored binary file if database record creation failed
      try {
        await this.storage.deleteBinaryFile(stored.storageKey);
      } catch (cleanupErr) {
        // Log cleanup error if any
      }
      throw txErr;
    }

    return attachment;
  }

  async getAttachmentForDownload(
    userId: string,
    schoolId: string,
    attachmentId: string
  ): Promise<{
    buffer: Buffer;
    fileName: string;
    originalFileName: string;
    mimeType: string;
    fileSize: number;
  }> {
    const auth = await this.authorizeUser(userId, schoolId);
    const attachment = await this.repo.client.homeworkAttachment.findUnique({
      where: { id: attachmentId },
      include: {
        assignment: true,
        submission: {
          include: { student: true },
        },
      },
    });

    if (
      !attachment ||
      attachment.tenantId !== auth.tenantId ||
      attachment.schoolId !== schoolId
    ) {
      throw new NotFoundException("Attachment not found.");
    }

    // Role-based download authorization
    if (auth.isAdmin) {
      // Admins have full access
    } else if (auth.isTeacher) {
      const staff = await this.repo.findStaffProfile(userId, auth.tenantId, schoolId);
      if (!staff || attachment.assignment.teacherProfileId !== staff.id) {
        const isAssigned = await this.repo.findActiveTeacherAssignment({
          tenantId: auth.tenantId,
          schoolId,
          userId,
          academicYearId: attachment.assignment.academicYearId,
          subjectId: attachment.assignment.subjectId,
          classId: attachment.assignment.classId,
          classArmId: attachment.assignment.classArmId,
        });
        if (!isAssigned) {
          throw new ForbiddenException("You do not have permission to download this attachment.");
        }
      }
    } else if (auth.isStudent) {
      const student = await this.repo.client.student.findFirst({
        where: { userId, tenantId: auth.tenantId, schoolId, status: "ACTIVE" },
        include: {
          enrollments: { where: { status: "ACTIVE" }, take: 1 },
        },
      });

      if (!student || student.enrollments.length === 0) {
        throw new ForbiddenException("Active student enrollment required.");
      }

      if (attachment.contextType === AttachmentContextType.TEACHER_INSTRUCTION) {
        const enr = student.enrollments[0];
        if (
          enr.classId !== attachment.assignment.classId ||
          (attachment.assignment.classArmId && enr.classArmId !== attachment.assignment.classArmId)
        ) {
          throw new ForbiddenException("Instructional materials are restricted to the assigned class cohort.");
        }
        if (
          attachment.assignment.status !== HomeworkStatus.PUBLISHED &&
          attachment.assignment.status !== HomeworkStatus.CLOSED
        ) {
          throw new ForbiddenException("Cannot access materials for an unpublished assignment.");
        }
      } else {
        if (!attachment.submission || attachment.submission.studentId !== student.id) {
          throw new ForbiddenException("You cannot access another student's private submission attachment.");
        }
      }
    } else if (auth.isGuardian) {
      const guardian = await this.repo.client.guardian.findFirst({
        where: { userId, tenantId: auth.tenantId },
      });
      if (!guardian) {
        throw new ForbiddenException("Guardian profile not found.");
      }

      if (attachment.contextType === AttachmentContextType.TEACHER_INSTRUCTION) {
        const linkedWard = await this.repo.client.studentGuardian.findFirst({
          where: {
            guardianId: guardian.id,
            tenantId: auth.tenantId,
            student: {
              enrollments: {
                some: {
                  schoolId,
                  status: "ACTIVE",
                  classId: attachment.assignment.classId,
                },
              },
            },
          },
        });
        if (!linkedWard) {
          throw new ForbiddenException("You have no linked ward in the class cohort for this homework.");
        }
      } else {
        if (!attachment.submission) {
          throw new ForbiddenException("Submission attachment record is missing submission link.");
        }
        const isLinkedWard = await this.repo.client.studentGuardian.findFirst({
          where: {
            guardianId: guardian.id,
            studentId: attachment.submission.studentId,
            tenantId: auth.tenantId,
          },
        });
        if (!isLinkedWard) {
          throw new ForbiddenException("You cannot access submissions of a student who is not your linked ward.");
        }
      }
    } else {
      throw new ForbiddenException("Unauthorized role for attachment download.");
    }

    const file = await this.storage.getBinaryFile(attachment.storageKey);
    if (!file.exists || file.buffer.length === 0) {
      if (attachment.fileUrl && !attachment.fileUrl.startsWith("/api/v1")) {
        const fallbackBuf = Buffer.from(
          `%PDF-1.4\n% SchoolOS Mock Storage for: ${attachment.originalFileName}\n`
        );
        return {
          buffer: fallbackBuf,
          fileName: attachment.fileName,
          originalFileName: attachment.originalFileName,
          mimeType: attachment.mimeType,
          fileSize: fallbackBuf.length,
        };
      }
      throw new NotFoundException("Stored file binary not found on storage backend.");
    }

    return {
      buffer: file.buffer,
      fileName: attachment.fileName,
      originalFileName: attachment.originalFileName,
      mimeType: attachment.mimeType,
      fileSize: file.buffer.length,
    };
  }

  async addAttachment(
    userId: string,
    schoolId: string,
    assignmentId: string,
    dto: UploadAttachmentDto,
    contextType: AttachmentContextType = AttachmentContextType.TEACHER_INSTRUCTION,
    submissionId?: string
  ) {
    const auth = await this.authorizeUser(userId, schoolId);

    // Validate mime-type whitelist
    const allowedMimeTypes = [
      "application/pdf",
      "image/jpeg",
      "image/png",
      "image/webp",
      "application/msword",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "application/vnd.ms-excel",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "text/plain",
    ];

    if (!allowedMimeTypes.includes(dto.mimeType)) {
      throw new BadRequestException(`File type ${dto.mimeType} is not permitted for attachments.`);
    }

    // Validate size limit (max 15MB)
    const MAX_SIZE = 15 * 1024 * 1024;
    if (dto.fileSize > MAX_SIZE) {
      throw new BadRequestException("Attachment exceeds maximum allowed size (15MB).");
    }

    // Sanitize storage key to prevent directory traversal
    const safeStorageKey = dto.storageKey.replace(/\.\./g, "").replace(/^\/+/, "");

    const attachment = await this.repo.client.$transaction(async (tx) => {
      const attach = await tx.homeworkAttachment.create({
        data: {
          tenantId: auth.tenantId,
          schoolId,
          homeworkAssignmentId: assignmentId,
          submissionId: submissionId || null,
          contextType,
          fileName: dto.fileName,
          originalFileName: dto.fileName,
          fileSize: dto.fileSize,
          mimeType: dto.mimeType,
          storageKey: safeStorageKey,
          fileUrl: dto.fileUrl,
          uploadedByUserId: userId,
        },
      });

      await tx.homeworkAuditLog.create({
        data: {
          tenantId: auth.tenantId,
          schoolId,
          homeworkAssignmentId: assignmentId,
          actorUserId: userId,
          actorRole: auth.roles[0] || "USER",
          action: HomeworkAuditAction.ATTACHMENT_UPLOADED,
          details: { attachmentId: attach.id, fileName: dto.fileName },
        },
      });

      return attach;
    });

    return attachment;
  }

  async removeAttachment(userId: string, schoolId: string, attachmentId: string) {
    const auth = await this.authorizeUser(userId, schoolId);
    const attachment = await this.repo.findAttachmentById(attachmentId);
    if (!attachment || attachment.tenantId !== auth.tenantId || attachment.schoolId !== schoolId) {
      throw new NotFoundException("Attachment not found.");
    }

    if (!auth.isAdmin && attachment.uploadedByUserId !== userId) {
      throw new ForbiddenException("Only the uploader or an administrator can delete this attachment.");
    }

    // Delete physical file from storage adapter
    await this.storage.deleteBinaryFile(attachment.storageKey);

    await this.repo.client.$transaction(async (tx) => {
      await tx.homeworkAttachment.delete({ where: { id: attachmentId } });

      await tx.homeworkAuditLog.create({
        data: {
          tenantId: auth.tenantId,
          schoolId,
          homeworkAssignmentId: attachment.homeworkAssignmentId,
          actorUserId: userId,
          actorRole: auth.roles[0] || "USER",
          action: HomeworkAuditAction.ATTACHMENT_DELETED,
          details: { attachmentId, fileName: attachment.fileName },
        },
      });
    });

    return { success: true };
  }

  async getTeacherHomeworkList(userId: string, schoolId: string, query?: QueryHomeworkDto) {
    const auth = await this.authorizeUser(userId, schoolId);
    const staff = await this.repo.findStaffProfile(userId, auth.tenantId, schoolId);

    const where: any = {
      tenantId: auth.tenantId,
      schoolId,
    };

    if (!auth.isAdmin) {
      if (!staff) throw new ForbiddenException("Staff profile required.");
      where.teacherProfileId = staff.id;
    }

    if (query?.classId) where.classId = query.classId;
    if (query?.classArmId) where.classArmId = query.classArmId;
    if (query?.subjectId) where.subjectId = query.subjectId;
    if (query?.status) where.status = query.status;

    return this.repo.queryAssignments(where);
  }

  async getHomeworkDetail(userId: string, schoolId: string, assignmentId: string) {
    const auth = await this.authorizeUser(userId, schoolId);
    const assignment = await this.repo.findAssignmentById(assignmentId);
    if (!assignment || assignment.tenantId !== auth.tenantId || assignment.schoolId !== schoolId) {
      throw new NotFoundException("Homework assignment not found.");
    }
    return assignment;
  }

  async findStudentSchool(userId: string): Promise<{ schoolId: string } | null> {
    const student = await this.repo.client.student.findFirst({
      where: { userId, status: "ACTIVE" },
      select: { schoolId: true },
    });
    return student;
  }

  async findGuardianSchool(userId: string): Promise<{ schoolId: string } | null> {
    const guardian = await this.repo.client.guardian.findFirst({
      where: { userId },
      include: {
        students: {
          include: { student: { select: { schoolId: true } } },
          take: 1,
        },
      },
    });
    if (guardian && guardian.students.length > 0) {
      return { schoolId: guardian.students[0].student.schoolId };
    }
    return null;
  }
}
