import {
  Injectable,
  NotFoundException,
  ConflictException,
  ForbiddenException,
} from "@nestjs/common";
import {
  db,
  Prisma,
  CBTExamStatus,
  CBTAttemptStatus,
  CBTQuestionType,
  CBTPublishingPolicy,
  CBTAuditAction,
  StudentStatus,
  EnrollmentStatus,
  AssignmentRole,
  AssignmentStatus,
  PlatformRole,
} from "@schoolos/database";
import { gradeCBTAttempt } from "../utils/cbt-grading.util.js";

export interface TeacherAssignmentLookupParams {
  tenantId: string;
  schoolId: string;
  userId: string;
  academicYearId: string;
  subjectId: string;
  classId?: string | null;
  classArmId?: string | null;
}

@Injectable()
export class CBTRepository {
  get client() {
    return db;
  }

  async findUserWithRoles(userId: string) {
    return db.user.findUnique({
      where: { id: userId },
      include: {
        tenantMemberships: {
          where: { status: "ACTIVE" },
          include: {
            roleAssignments: {
              include: { role: true },
            },
          },
        },
        schoolAccess: {
          where: { status: "ACTIVE" },
        },
      },
    });
  }

  async findStaffProfile(userId: string, tenantId: string, schoolId: string) {
    return db.staffProfile.findFirst({
      where: {
        userId,
        tenantId,
        schoolId,
        status: "ACTIVE",
      },
    });
  }

  async findSchool(schoolId: string) {
    return db.school.findUnique({
      where: { id: schoolId },
    });
  }

  /**
   * Look up whether the user holds an active PRIMARY teacher subject assignment for the given cohort.
   * If classArmId is specified, searches for matching assignment (or class-wide assignment covering the arm).
   * If classArmId is null (class-wide), searches for class-wide assignment or primary assignment for arms in that class.
   */
  async findPrimaryTeacherAssignment(params: TeacherAssignmentLookupParams) {
    const staff = await this.findStaffProfile(params.userId, params.tenantId, params.schoolId);
    if (!staff) {
      return null;
    }

    const baseWhere: Prisma.TeacherSubjectAssignmentWhereInput = {
      tenantId: params.tenantId,
      schoolId: params.schoolId,
      staffProfileId: staff.id,
      academicYearId: params.academicYearId,
      subjectId: params.subjectId,
      status: AssignmentStatus.ACTIVE,
      role: AssignmentRole.PRIMARY,
    };

    if (params.classId) {
      baseWhere.classId = params.classId;
    }

    if (params.classArmId) {
      // Direct arm assignment or class-wide assignment covering this arm
      return db.teacherSubjectAssignment.findFirst({
        where: {
          ...baseWhere,
          OR: [
            { classArmId: params.classArmId },
            { classArmId: null },
          ],
        },
      });
    }

    // Class-wide lookup
    return db.teacherSubjectAssignment.findFirst({
      where: baseWhere,
    });
  }

  async verifyAcademicContext(params: {
    tenantId: string;
    schoolId: string;
    academicYearId: string;
    termId: string;
    subjectId: string;
    classId?: string | null;
    classArmId?: string | null;
  }) {
    const year = await db.academicYear.findFirst({
      where: { id: params.academicYearId, tenantId: params.tenantId, schoolId: params.schoolId },
    });
    if (!year) return { valid: false, error: "Academic year not found in this school" };

    const term = await db.academicTerm.findFirst({
      where: {
        id: params.termId,
        tenantId: params.tenantId,
        schoolId: params.schoolId,
        academicYearId: params.academicYearId,
      },
    });
    if (!term) return { valid: false, error: "Academic term not found for this academic year" };

    const subject = await db.subject.findFirst({
      where: { id: params.subjectId, tenantId: params.tenantId, schoolId: params.schoolId },
    });
    if (!subject) return { valid: false, error: "Subject not found in this school" };

    if (params.classId) {
      const cls = await db.class.findFirst({
        where: { id: params.classId, tenantId: params.tenantId, schoolId: params.schoolId },
      });
      if (!cls) return { valid: false, error: "Class not found in this school" };
      if (cls.status !== "ACTIVE") {
        return { valid: false, error: `Class '${cls.name}' is ${cls.status} and cannot be used for new CBT exams` };
      }

      if (params.classArmId) {
        const arm = await db.classArm.findFirst({
          where: {
            id: params.classArmId,
            classId: params.classId,
            tenantId: params.tenantId,
            schoolId: params.schoolId,
          },
        });
        if (!arm) return { valid: false, error: "Class arm not found for this class" };
        if (arm.status !== "ACTIVE") {
          return { valid: false, error: `Class arm '${arm.name}' is ${arm.status} and cannot be used for new CBT exams` };
        }
      }
    } else if (params.classArmId) {
      return { valid: false, error: "Cannot specify classArmId without classId" };
    }

    return { valid: true };
  }

  async findAssessmentComponent(tenantId: string, schoolId: string, componentId: string) {
    return db.assessmentComponent.findFirst({
      where: {
        id: componentId,
        tenantId,
        schoolId,
      },
    });
  }

  async findExamByAssessmentComponent(
    tenantId: string,
    schoolId: string,
    assessmentComponentId: string,
    excludeExamId?: string
  ) {
    return db.cBTExam.findFirst({
      where: {
        tenantId,
        schoolId,
        assessmentComponentId,
        ...(excludeExamId ? { id: { not: excludeExamId } } : {}),
      },
    });
  }

  async createExam(data: Prisma.CBTExamUncheckedCreateInput) {
    return db.cBTExam.create({
      data,
      include: {
        questions: {
          include: { options: true },
          orderBy: { orderIndex: "asc" },
        },
      },
    });
  }

  async findExamById(id: string) {
    return db.cBTExam.findUnique({
      where: { id },
      include: {
        questions: {
          include: { options: { orderBy: { orderIndex: "asc" } } },
          orderBy: { orderIndex: "asc" },
        },
        author: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
            staffNumber: true,
            userId: true,
          },
        },
        assessmentComponent: true,
      },
    });
  }

  async findExams(params: {
    tenantId: string;
    schoolId: string;
    academicYearId?: string;
    termId?: string;
    subjectId?: string;
    classId?: string;
    classArmId?: string;
    status?: CBTExamStatus;
    authorStaffId?: string; // Optional filter for teacher restriction
  }) {
    const where: Prisma.CBTExamWhereInput = {
      tenantId: params.tenantId,
      schoolId: params.schoolId,
    };

    if (params.academicYearId) where.academicYearId = params.academicYearId;
    if (params.termId) where.termId = params.termId;
    if (params.subjectId) where.subjectId = params.subjectId;
    if (params.classId) where.classId = params.classId;
    if (params.classArmId) where.classArmId = params.classArmId;
    if (params.status) where.status = params.status;
    if (params.authorStaffId) where.authorId = params.authorStaffId;

    return db.cBTExam.findMany({
      where,
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        tenantId: true,
        schoolId: true,
        academicYearId: true,
        termId: true,
        subjectId: true,
        classId: true,
        classArmId: true,
        assessmentComponentId: true,
        subject: {
          select: {
            id: true,
            name: true,
            code: true,
          },
        },
        authorId: true,
        title: true,
        instructions: true,
        durationMinutes: true,
        totalMarks: true,
        passMarks: true,
        startDateTime: true,
        endDateTime: true,
        status: true,
        randomizeQuestions: true,
        randomizeOptions: true,
        allowReview: true,
        showScoreImmediate: true,
        createdAt: true,
        updatedAt: true,
        author: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            staffNumber: true,
          },
        },
        assessmentComponent: {
          select: {
            id: true,
            title: true,
            maxScore: true,
            weight: true,
          },
        },
        _count: {
          select: { questions: true, attempts: true },
        },
      },
    });
  }

  async updateExam(id: string, data: Prisma.CBTExamUncheckedUpdateInput) {
    return db.cBTExam.update({
      where: { id },
      data,
      include: {
        questions: {
          include: { options: { orderBy: { orderIndex: "asc" } } },
          orderBy: { orderIndex: "asc" },
        },
        assessmentComponent: true,
      },
    });
  }

  /**
   * Atomically replace questions and options in a CBT draft exam.
   */
  async syncQuestions(
    examId: string,
    questions: Array<{
      questionType: CBTQuestionType;
      questionText: string;
      explanation?: string;
      points: number;
      orderIndex: number;
      options: Array<{
        content: string;
        isCorrect: boolean;
        orderIndex: number;
      }>;
    }>
  ) {
    return db.$transaction(async (tx) => {
      // 1. Delete all existing questions (cascades to options)
      await tx.cBTQuestion.deleteMany({
        where: { examId },
      });

      // 2. Insert new questions and options
      for (const q of questions) {
        await tx.cBTQuestion.create({
          data: {
            examId,
            questionType: q.questionType,
            questionText: q.questionText,
            explanation: q.explanation || null,
            points: new Prisma.Decimal(q.points),
            orderIndex: q.orderIndex,
            options: {
              create: q.options.map((opt) => ({
                content: opt.content,
                isCorrect: opt.isCorrect,
                orderIndex: opt.orderIndex,
              })),
            },
          },
        });
      }

      // Return updated exam with questions
      return tx.cBTExam.findUnique({
        where: { id: examId },
        include: {
          questions: {
            include: { options: { orderBy: { orderIndex: "asc" } } },
            orderBy: { orderIndex: "asc" },
          },
        },
      });
    }, { timeout: 15000, maxWait: 10000 });
  }

  /**
   * Look up school-level CBT publishing policy configuration.
   */
  async findSchoolConfig(tenantId: string, schoolId: string) {
    return db.cBTSchoolConfig.findUnique({
      where: {
        tenantId_schoolId: {
          tenantId,
          schoolId,
        },
      },
    });
  }

  /**
   * Resolve effective CBT publishing policy for school.
   * Defaults dynamically to DIRECT_PUBLISH if no explicit record exists.
   */
  async getEffectiveSchoolPolicy(tenantId: string, schoolId: string): Promise<CBTPublishingPolicy> {
    const config = await this.findSchoolConfig(tenantId, schoolId);
    return config?.publishingPolicy ?? CBTPublishingPolicy.DIRECT_PUBLISH;
  }

  /**
   * Atomically upsert school CBT publishing policy and record an audit log in a single transaction.
   */
  async upsertSchoolPolicyWithAudit(params: {
    tenantId: string;
    schoolId: string;
    policy: CBTPublishingPolicy;
    requireInvigilatorVerification: boolean;
    actorUserId: string;
    actorRole: string;
    previousPolicy: CBTPublishingPolicy;
    previousRequireInvigilatorVerification: boolean;
  }) {
    return db.$transaction(async (tx) => {
      const config = await tx.cBTSchoolConfig.upsert({
        where: {
          tenantId_schoolId: {
            tenantId: params.tenantId,
            schoolId: params.schoolId,
          },
        },
        create: {
          tenantId: params.tenantId,
          schoolId: params.schoolId,
          publishingPolicy: params.policy,
          requireInvigilatorVerification: params.requireInvigilatorVerification,
          updatedByUserId: params.actorUserId,
        },
        update: {
          publishingPolicy: params.policy,
          requireInvigilatorVerification: params.requireInvigilatorVerification,
          updatedByUserId: params.actorUserId,
        },
      });

      const auditLog = await tx.cBTAuditLog.create({
        data: {
          tenantId: params.tenantId,
          schoolId: params.schoolId,
          actorUserId: params.actorUserId,
          actorRole: params.actorRole,
          action: CBTAuditAction.POLICY_UPDATED,
          fromStatus: null,
          toStatus: null,
          reason: null,
          metadata: {
            previousPolicy: params.previousPolicy,
            newPolicy: params.policy,
            previousRequireInvigilatorVerification:
              params.previousRequireInvigilatorVerification,
            newRequireInvigilatorVerification:
              params.requireInvigilatorVerification,
          },
        },
      });

      return { config, auditLog };
    });
  }

  /**
   * Transition examination status to PENDING_APPROVAL and record audit log.
   */
  async submitExam(params: {
    examId: string;
    actorUserId: string;
    actorRole: string;
    expectedVersion?: number;
    comments?: string;
  }) {
    return db.$transaction(async (tx) => {
      const exam = await tx.cBTExam.findUnique({
        where: { id: params.examId },
        select: {
          id: true,
          tenantId: true,
          schoolId: true,
          status: true,
          version: true,
          returnReason: true,
        },
      });

      if (!exam) {
        throw new NotFoundException("CBT exam not found.");
      }

      if (
        exam.status !== CBTExamStatus.DRAFT &&
        exam.status !== CBTExamStatus.RETURNED_FOR_CORRECTION
      ) {
        throw new ConflictException({
          code: "INVALID_LIFECYCLE_TRANSITION",
          message: `Cannot submit exam for approval: Examination is in '${exam.status}' status (must be DRAFT or RETURNED_FOR_CORRECTION).`,
        });
      }

      if (
        params.expectedVersion !== undefined &&
        exam.version !== params.expectedVersion
      ) {
        throw new ConflictException({
          code: "CONCURRENT_MUTATION_DETECTED",
          message:
            "The examination has been modified by another process. Please reload and try again.",
        });
      }

      const fromStatus = exam.status;
      const isResubmission = fromStatus === CBTExamStatus.RETURNED_FOR_CORRECTION;
      const action = isResubmission
        ? CBTAuditAction.EXAM_RESUBMITTED
        : CBTAuditAction.EXAM_SUBMITTED_FOR_APPROVAL;

      // Atomic Compare-And-Swap (CAS) update:
      // Checks exam ID, valid source status, AND transaction-read version.
      const casResult = await tx.cBTExam.updateMany({
        where: {
          id: params.examId,
          status: { in: [CBTExamStatus.DRAFT, CBTExamStatus.RETURNED_FOR_CORRECTION] },
          version: exam.version,
        },
        data: {
          status: CBTExamStatus.PENDING_APPROVAL,
          submittedBy: params.actorUserId,
          submittedAt: new Date(),
          returnReason: null,
          returnedAt: null,
          returnedBy: null,
          approvedAt: null,
          approvedBy: null,
          version: { increment: 1 },
        },
      });

      if (casResult.count === 0) {
        throw new ConflictException({
          code: "CONCURRENT_MUTATION_DETECTED",
          message:
            "The examination has been modified by another process. Please reload and try again.",
        });
      }

      const updated = await tx.cBTExam.findUniqueOrThrow({
        where: { id: params.examId },
      });

      await tx.cBTAuditLog.create({
        data: {
          tenantId: exam.tenantId,
          schoolId: exam.schoolId,
          examId: exam.id,
          actorUserId: params.actorUserId,
          actorRole: params.actorRole,
          action,
          fromStatus,
          toStatus: CBTExamStatus.PENDING_APPROVAL,
          reason: params.comments || null,
          metadata: {
            version: updated.version,
            submittedAt: updated.submittedAt ? updated.submittedAt.toISOString() : new Date().toISOString(),
            previousReturnReason: exam.returnReason || null,
          },
        },
      });

      return updated;
    });
  }

  /**
   * Retrieve pending examinations in the approval queue for a school.
   */
  async getApprovalQueue(params: {
    tenantId: string;
    schoolId: string;
    subjectId?: string;
    classId?: string;
  }) {
    const where: Prisma.CBTExamWhereInput = {
      tenantId: params.tenantId,
      schoolId: params.schoolId,
      status: CBTExamStatus.PENDING_APPROVAL,
    };
    if (params.subjectId) where.subjectId = params.subjectId;
    if (params.classId) where.classId = params.classId;

    return db.cBTExam.findMany({
      where,
      include: {
        author: {
          select: {
            id: true,
            userId: true,
            firstName: true,
            lastName: true,
            staffNumber: true,
            email: true,
          },
        },
        class: { select: { id: true, name: true, code: true } },
        classArm: { select: { id: true, name: true, code: true } },
        subject: { select: { id: true, name: true, code: true } },
        academicYear: { select: { id: true, name: true } },
        term: { select: { id: true, name: true } },
        assessmentComponent: { select: { id: true, title: true, maxScore: true } },
        questions: { select: { id: true, points: true, questionType: true } },
      },
      orderBy: { submittedAt: "asc" },
    });
  }

  /**
   * Approve a pending examination with strict anti-self-approval and CAS protection.
   */
  async approveExam(params: {
    examId: string;
    actorUserId: string;
    actorRole: string;
    expectedVersion?: number;
    comments?: string;
  }) {
    return db.$transaction(async (tx) => {
      const exam = await tx.cBTExam.findUnique({
        where: { id: params.examId },
        include: {
          author: { select: { id: true, userId: true } },
        },
      });

      if (!exam) {
        throw new NotFoundException("CBT exam not found.");
      }

      if (exam.status !== CBTExamStatus.PENDING_APPROVAL) {
        throw new ConflictException({
          code: "INVALID_LIFECYCLE_TRANSITION",
          message: `Cannot approve exam: Examination is in '${exam.status}' status (must be PENDING_APPROVAL).`,
        });
      }

      if (
        params.expectedVersion !== undefined &&
        exam.version !== params.expectedVersion
      ) {
        throw new ConflictException({
          code: "CONCURRENT_MUTATION_DETECTED",
          message:
            "The examination has been modified by another process. Please reload and try again.",
        });
      }

      // Strict Anti-Self-Approval Enforcement
      const authorUserId = exam.author.userId;
      if (
        params.actorUserId === authorUserId ||
        params.actorUserId === exam.submittedBy
      ) {
        throw new ForbiddenException({
          code: "CANNOT_SELF_APPROVE_EXAMINATION",
          message:
            "Administrators cannot approve examinations they authored or submitted. A secondary eligible administrator must review and approve this examination.",
        });
      }

      // Atomic Compare-And-Swap (CAS) update:
      // Checks exam ID, PENDING_APPROVAL status, AND transaction-read version.
      const casResult = await tx.cBTExam.updateMany({
        where: {
          id: params.examId,
          status: CBTExamStatus.PENDING_APPROVAL,
          version: exam.version,
        },
        data: {
          status: CBTExamStatus.APPROVED,
          approvedBy: params.actorUserId,
          approvedAt: new Date(),
          version: { increment: 1 },
        },
      });

      if (casResult.count === 0) {
        throw new ConflictException({
          code: "CONCURRENT_MUTATION_DETECTED",
          message:
            "The examination has been modified by another process. Please reload and try again.",
        });
      }

      const updated = await tx.cBTExam.findUniqueOrThrow({
        where: { id: params.examId },
      });

      await tx.cBTAuditLog.create({
        data: {
          tenantId: exam.tenantId,
          schoolId: exam.schoolId,
          examId: exam.id,
          actorUserId: params.actorUserId,
          actorRole: params.actorRole,
          action: CBTAuditAction.EXAM_APPROVED,
          fromStatus: CBTExamStatus.PENDING_APPROVAL,
          toStatus: CBTExamStatus.APPROVED,
          reason: params.comments || null,
          metadata: {
            version: updated.version,
            approvedAt: updated.approvedAt ? updated.approvedAt.toISOString() : new Date().toISOString(),
          },
        },
      });

      return updated;
    });
  }

  /**
   * Return a pending examination for correction with mandatory review reason.
   */
  async returnExam(params: {
    examId: string;
    actorUserId: string;
    actorRole: string;
    reason: string;
    expectedVersion?: number;
  }) {
    return db.$transaction(async (tx) => {
      const exam = await tx.cBTExam.findUnique({
        where: { id: params.examId },
        select: {
          id: true,
          tenantId: true,
          schoolId: true,
          status: true,
          version: true,
        },
      });

      if (!exam) {
        throw new NotFoundException("CBT exam not found.");
      }

      if (exam.status !== CBTExamStatus.PENDING_APPROVAL) {
        throw new ConflictException({
          code: "INVALID_LIFECYCLE_TRANSITION",
          message: `Cannot return exam: Examination is in '${exam.status}' status (must be PENDING_APPROVAL).`,
        });
      }

      if (
        params.expectedVersion !== undefined &&
        exam.version !== params.expectedVersion
      ) {
        throw new ConflictException({
          code: "CONCURRENT_MUTATION_DETECTED",
          message:
            "The examination has been modified by another process. Please reload and try again.",
        });
      }

      // Atomic Compare-And-Swap (CAS) update:
      // Checks exam ID, PENDING_APPROVAL status, AND transaction-read version.
      const casResult = await tx.cBTExam.updateMany({
        where: {
          id: params.examId,
          status: CBTExamStatus.PENDING_APPROVAL,
          version: exam.version,
        },
        data: {
          status: CBTExamStatus.RETURNED_FOR_CORRECTION,
          returnedBy: params.actorUserId,
          returnedAt: new Date(),
          returnReason: params.reason,
          version: { increment: 1 },
        },
      });

      if (casResult.count === 0) {
        throw new ConflictException({
          code: "CONCURRENT_MUTATION_DETECTED",
          message:
            "The examination has been modified by another process. Please reload and try again.",
        });
      }

      const updated = await tx.cBTExam.findUniqueOrThrow({
        where: { id: params.examId },
      });

      await tx.cBTAuditLog.create({
        data: {
          tenantId: exam.tenantId,
          schoolId: exam.schoolId,
          examId: exam.id,
          actorUserId: params.actorUserId,
          actorRole: params.actorRole,
          action: CBTAuditAction.EXAM_RETURNED_FOR_CORRECTION,
          fromStatus: CBTExamStatus.PENDING_APPROVAL,
          toStatus: CBTExamStatus.RETURNED_FOR_CORRECTION,
          reason: params.reason,
          metadata: {
            version: updated.version,
            returnedAt: updated.returnedAt ? updated.returnedAt.toISOString() : new Date().toISOString(),
          },
        },
      });

      return updated;
    });
  }

  /**
   * Atomically publish the exam with compiled authoritative and student-safe presentation snapshots.
   * Re-verifies effective school publishing policy and status inside the transaction to prevent races.
   */
  async publishExam(
    examIdOrParams:
      | string
      | {
          examId: string;
          publishedPayload: Prisma.InputJsonValue;
          presentationPayload: Prisma.InputJsonValue;
          actorUserId?: string;
          actorRole?: string;
          expectedVersion?: number;
        },
    legacyPublishedPayload?: Prisma.InputJsonValue,
    legacyPresentationPayload?: Prisma.InputJsonValue,
    legacyActorUserId?: string,
    legacyActorRole?: string
  ) {
    const isObject = typeof examIdOrParams === "object";
    const examId = isObject ? examIdOrParams.examId : examIdOrParams;
    const publishedPayload = isObject
      ? examIdOrParams.publishedPayload
      : legacyPublishedPayload!;
    const presentationPayload = isObject
      ? examIdOrParams.presentationPayload
      : legacyPresentationPayload!;
    const actorUserId = isObject
      ? examIdOrParams.actorUserId
      : legacyActorUserId;
    const actorRole = isObject
      ? examIdOrParams.actorRole
      : legacyActorRole;
    const expectedVersion = isObject
      ? examIdOrParams.expectedVersion
      : undefined;

    return db.$transaction(async (tx) => {
      const exam = await tx.cBTExam.findUnique({
        where: { id: examId },
        select: {
          id: true,
          tenantId: true,
          schoolId: true,
          status: true,
          version: true,
        },
      });
      if (!exam) {
        throw new NotFoundException("CBT exam not found.");
      }

      if (
        expectedVersion !== undefined &&
        exam.version !== expectedVersion
      ) {
        throw new ConflictException({
          code: "CONCURRENT_MUTATION_DETECTED",
          message:
            "The examination has been modified by another process. Please reload and try again.",
        });
      }

      // Authoritative Policy Re-verification inside transaction
      const config = await tx.cBTSchoolConfig.findUnique({
        where: {
          tenantId_schoolId: {
            tenantId: exam.tenantId,
            schoolId: exam.schoolId,
          },
        },
      });
      const policy =
        config?.publishingPolicy ?? CBTPublishingPolicy.DIRECT_PUBLISH;

      if (policy === CBTPublishingPolicy.REQUIRE_APPROVAL) {
        if (exam.status !== CBTExamStatus.APPROVED) {
          throw new ConflictException({
            code: "EXAM_NOT_APPROVED",
            message: `Cannot publish exam: Examination must be in 'APPROVED' status under school approval policy, but is currently in '${exam.status}'.`,
          });
        }
      } else {
        if (
          exam.status !== CBTExamStatus.DRAFT &&
          exam.status !== CBTExamStatus.APPROVED
        ) {
          throw new ConflictException({
            code: "EXAM_NOT_IN_DRAFT",
            message: `Cannot publish exam: Exam is already in '${exam.status}' status.`,
          });
        }
      }

      const fromStatus = exam.status;
      const updated = await tx.cBTExam.update({
        where: { id: examId },
        data: {
          status: CBTExamStatus.PUBLISHED,
          version: { increment: 1 },
          publishedPayload,
          presentationPayload,
        },
        include: {
          questions: {
            include: { options: { orderBy: { orderIndex: "asc" } } },
            orderBy: { orderIndex: "asc" },
          },
          assessmentComponent: true,
        },
      });

      if (actorUserId) {
        await tx.cBTAuditLog.create({
          data: {
            tenantId: exam.tenantId,
            schoolId: exam.schoolId,
            examId: exam.id,
            actorUserId,
            actorRole: actorRole || "SCHOOL_ADMIN",
            action: CBTAuditAction.EXAM_PUBLISHED,
            fromStatus,
            toStatus: CBTExamStatus.PUBLISHED,
            reason: null,
            metadata: {
              version: exam.version + 1,
              publishedAt: new Date().toISOString(),
            },
          },
        });
      }

      return updated;
    });
  }

  /**
   * Transition exam to CLOSED with Tier 1/Tier 2 parent-exam locking,
   * active attempt sweep to TIMED_OUT, force-close handling, and audit logging.
   */
  async closeExam(
    examIdOrParams:
      | string
      | {
          examId: string;
          actorUserId?: string;
          actorRole?: string;
          forceClose?: boolean;
          reason?: string;
          expectedVersion?: number;
        },
    legacyActorUserId?: string,
    legacyActorRole?: string
  ) {
    const isObject = typeof examIdOrParams === "object";
    const examId = isObject ? examIdOrParams.examId : examIdOrParams;
    const actorUserId = isObject
      ? examIdOrParams.actorUserId
      : legacyActorUserId;
    const actorRole = isObject ? examIdOrParams.actorRole : legacyActorRole;
    const forceClose = isObject ? !!examIdOrParams.forceClose : false;
    const reason = isObject ? examIdOrParams.reason : undefined;
    const expectedVersion = isObject
      ? examIdOrParams.expectedVersion
      : undefined;

    return db.$transaction(async (tx) => {
      // 1. Tier 1 Exclusive Row Lock on Parent Exam
      // Serializes against all concurrent operations
      const lockedExams: any[] = await tx.$queryRawUnsafe(
        `SELECT id, status, version, "totalMarks", "passMarks", "publishedPayload", "tenantId", "schoolId"
         FROM "acd_cbt_exams"
         WHERE id = $1
         FOR UPDATE`,
        examId
      );

      if (!lockedExams || lockedExams.length === 0) {
        throw new NotFoundException({
          code: "CBT_EXAM_NOT_FOUND",
          message: "CBT exam not found.",
        });
      }

      const exam = lockedExams[0];

      // Idempotency: if already CLOSED, return existing record without mutation
      if (exam.status === CBTExamStatus.CLOSED) {
        return {
          id: exam.id,
          status: CBTExamStatus.CLOSED,
          version: exam.version,
          message: "Exam is already closed.",
          settledAttemptsCount: 0,
          forcedSettledCount: 0,
        };
      }

      if (exam.status !== CBTExamStatus.PUBLISHED) {
        throw new ConflictException({
          code: "EXAM_NOT_PUBLISHED",
          message: `Cannot close exam: Examination is in '${exam.status}' status (must be PUBLISHED).`,
        });
      }

      if (
        expectedVersion !== undefined &&
        exam.version !== expectedVersion
      ) {
        throw new ConflictException({
          code: "CONCURRENT_MUTATION_DETECTED",
          message:
            "The examination has been modified by another process. Please reload and try again.",
        });
      }

      const serverNow = new Date();

      // 2. Tier 2 Exclusive Lock on all unfinished attempts in deterministic order (ORDER BY id ASC)
      const unfinishedAttempts = await tx.cBTAttempt.findMany({
        where: {
          examId,
          status: CBTAttemptStatus.IN_PROGRESS,
        },
        include: {
          answers: true,
        },
        orderBy: {
          id: "asc",
        },
      });

      if (unfinishedAttempts.length > 0) {
        const attemptIds = unfinishedAttempts.map((a) => a.id);
        await tx.$queryRawUnsafe(
          `SELECT id FROM "acd_cbt_attempts" WHERE id = ANY($1::text[]) ORDER BY id ASC FOR UPDATE`,
          attemptIds
        );
      }

      // Categorize unfinished attempts: expired vs unexpired
      const expiredAttempts: typeof unfinishedAttempts = [];
      const unexpiredAttempts: typeof unfinishedAttempts = [];

      for (const att of unfinishedAttempts) {
        if (serverNow.getTime() >= new Date(att.deadline).getTime()) {
          expiredAttempts.push(att);
        } else {
          unexpiredAttempts.push(att);
        }
      }

      // Ordinary closure guard: If not forceClose and active unexpired attempts remain, reject with 409
      if (!forceClose && unexpiredAttempts.length > 0) {
        const latestDeadline = new Date(
          Math.max(...unexpiredAttempts.map((a) => new Date(a.deadline).getTime()))
        );
        throw new ConflictException({
          code: "ACTIVE_ATTEMPTS_RUNNING",
          message: `Cannot close examination: ${unexpiredAttempts.length} candidate(s) currently have active sittings with remaining time. Closure cannot proceed until student deadlines expire or attempts are finalized.`,
          activeAttemptsCount: unexpiredAttempts.length,
          latestDeadline: latestDeadline.toISOString(),
        });
      }

      // Settle attempts
      // Expired attempts settled at deadline; forced attempts settled at serverNow
      const attemptsToSettle = [
        ...expiredAttempts.map((a) => ({ attempt: a, submittedAt: a.deadline, isForced: false })),
        ...(forceClose
          ? unexpiredAttempts.map((a) => ({ attempt: a, submittedAt: serverNow, isForced: true }))
          : []),
      ];

      const settledAttemptIds: string[] = [];

      for (const { attempt, submittedAt, isForced } of attemptsToSettle) {
        // Grade answers against publishedPayload
        const grading = gradeCBTAttempt(attempt, exam);

        // Update attempt status to TIMED_OUT
        await tx.cBTAttempt.update({
          where: { id: attempt.id },
          data: {
            status: CBTAttemptStatus.TIMED_OUT,
            submittedAt,
            totalScore: grading.totalScore,
            percentage: grading.percentage,
            isPassed: grading.isPassed,
          },
        });

        // Upsert answers awardedScore and isCorrect
        for (const qs of grading.questionScores) {
          await tx.cBTAttemptAnswer.upsert({
            where: {
              attemptId_questionId: {
                attemptId: attempt.id,
                questionId: qs.questionId,
              },
            },
            create: {
              attemptId: attempt.id,
              questionId: qs.questionId,
              awardedScore: qs.awardedScore,
              isCorrect: qs.isCorrect,
            },
            update: {
              awardedScore: qs.awardedScore,
              isCorrect: qs.isCorrect,
            },
          });
        }

        settledAttemptIds.push(attempt.id);
      }

      // 3. Atomically transition parent exam to CLOSED
      const updatedExam = await tx.cBTExam.update({
        where: { id: examId },
        data: {
          status: CBTExamStatus.CLOSED,
          version: { increment: 1 },
        },
      });

      // 4. CBTAuditLog Record
      if (actorUserId) {
        await tx.cBTAuditLog.create({
          data: {
            tenantId: exam.tenantId,
            schoolId: exam.schoolId,
            examId: exam.id,
            actorUserId,
            actorRole: actorRole || "SCHOOL_ADMIN",
            action: CBTAuditAction.EXAM_CLOSED,
            fromStatus: CBTExamStatus.PUBLISHED,
            toStatus: CBTExamStatus.CLOSED,
            reason: reason || (forceClose ? "Administrative forced cutoff" : "Normal examination closure"),
            metadata: {
              version: exam.version + 1,
              closedAt: serverNow.toISOString(),
              forceClose,
              settledAttemptsCount: settledAttemptIds.length,
              settledAttemptIds,
              expiredSettledCount: expiredAttempts.length,
              forcedSettledCount: forceClose ? unexpiredAttempts.length : 0,
            },
          },
        });
      }

      return {
        ...updatedExam,
        settledAttemptsCount: settledAttemptIds.length,
        forcedSettledCount: forceClose ? unexpiredAttempts.length : 0,
      };
    });
  }

  // -------------------------------------------------------------
  // STUDENT ATTEMPT & SITTING METHODS (STAGE 3)
  // -------------------------------------------------------------

  async findStudentById(studentId: string, schoolId: string) {
    return db.student.findFirst({
      where: {
        id: studentId,
        schoolId,
      },
      include: {
        currentCampus: true,
      },
    });
  }

  async findActiveEnrollment(studentId: string, academicYearId: string) {
    return db.studentEnrollment.findFirst({
      where: {
        studentId,
        academicYearId,
        status: EnrollmentStatus.ACTIVE,
      },
      include: {
        class: true,
        classArm: true,
        campus: true,
      },
    });
  }

  async findExamForAttempt(examId: string, schoolId: string) {
    return db.cBTExam.findFirst({
      where: {
        id: examId,
        schoolId,
      },
      include: {
        classArm: true,
        questions: {
          include: {
            options: {
              orderBy: { orderIndex: "asc" },
            },
          },
          orderBy: { orderIndex: "asc" },
        },
      },
    });
  }

  async findAttemptByExamAndStudent(examId: string, studentId: string) {
    return db.cBTAttempt.findUnique({
      where: {
        examId_studentId: {
          examId,
          studentId,
        },
      },
      include: {
        answers: {
          orderBy: { createdAt: "asc" },
        },
      },
    });
  }

  async findAttemptById(attemptId: string) {
    return db.cBTAttempt.findUnique({
      where: { id: attemptId },
      include: {
        exam: {
          include: {
            classArm: true,
            questions: {
              include: {
                options: {
                  orderBy: { orderIndex: "asc" },
                },
              },
              orderBy: { orderIndex: "asc" },
            },
          },
        },
        answers: {
          orderBy: { createdAt: "asc" },
        },
        student: true,
      },
    });
  }

  /**
   * Atomically create attempt and pre-allocate answer records for all exam questions.
   */
  async createAttemptWithPreallocatedAnswers(params: {
    id?: string;
    tenantId: string;
    schoolId: string;
    examId: string;
    studentId: string;
    startedAt: Date;
    deadline: Date;
    seed: string;
    questions: Array<{ id: string }>;
    requireInvigilatorVerification?: boolean;
  }) {
    return db.$transaction(async (tx) => {
      const attempt = await tx.cBTAttempt.create({
        data: {
          ...(params.id ? { id: params.id } : {}),
          tenantId: params.tenantId,
          schoolId: params.schoolId,
          examId: params.examId,
          studentId: params.studentId,
          status: CBTAttemptStatus.IN_PROGRESS,
          startedAt: params.startedAt,
          deadline: params.deadline,
          seed: params.seed,
        },
      });

      if (params.requireInvigilatorVerification) {
        const activeVerification = await tx.cBTAttemptVerification.findFirst({
          where: {
            tenantId: params.tenantId,
            schoolId: params.schoolId,
            examId: params.examId,
            studentId: params.studentId,
            attemptId: null,
            revokedAt: null,
            consumedAt: null,
            expiresAt: { gt: params.startedAt },
          },
          orderBy: { verifiedAt: "desc" },
        });

        if (!activeVerification) {
          throw new ForbiddenException({
            code: "INVIGILATOR_VERIFICATION_REQUIRED",
            message:
              "Invigilator identity verification is required before starting this formal examination.",
          });
        }

        const bound = await tx.cBTAttemptVerification.updateMany({
          where: {
            id: activeVerification.id,
            attemptId: null,
            consumedAt: null,
            revokedAt: null,
          },
          data: {
            attemptId: attempt.id,
            consumedAt: params.startedAt,
          },
        });

        if (bound.count !== 1) {
          throw new ForbiddenException({
            code: "INVIGILATOR_VERIFICATION_REQUIRED",
            message:
              "Invigilator verification could not be bound to this sitting. Please request a fresh check-in.",
          });
        }
      }

      if (params.questions.length > 0) {
        await tx.cBTAttemptAnswer.createMany({
          data: params.questions.map((q) => ({
            attemptId: attempt.id,
            questionId: q.id,
            answerPayload: Prisma.DbNull,
            version: 1,
          })),
        });
      }

      return tx.cBTAttempt.findUnique({
        where: { id: attempt.id },
        include: {
          answers: {
            orderBy: { createdAt: "asc" },
          },
        },
      });
    });
  }

  /**
   * Optimistic Concurrency CAS Answer Update:
   * Only updates row if version matches expectedVersion, parent attempt is IN_PROGRESS,
   * AND parent CBT exam is currently PUBLISHED.
   * Increments version monotonically.
   */
  async saveAnswerCAS(params: {
    attemptId: string;
    questionId: string;
    answerPayload: any;
    expectedVersion: number;
  }): Promise<{ success: boolean; newVersion?: number }> {
    const rawPayload = JSON.stringify(params.answerPayload);

    const updatedCount = await db.$executeRaw`
      UPDATE "acd_cbt_attempt_answers"
      SET "answerPayload" = ${rawPayload}::jsonb,
          "version" = "version" + 1,
          "updatedAt" = NOW()
      WHERE "attemptId" = ${params.attemptId}
        AND "questionId" = ${params.questionId}
        AND "version" = ${params.expectedVersion}
        AND (SELECT a."status" FROM "acd_cbt_attempts" a WHERE a."id" = ${params.attemptId}) = 'IN_PROGRESS'::"CBTAttemptStatus"
        AND (SELECT e."status" FROM "acd_cbt_exams" e JOIN "acd_cbt_attempts" a ON a."examId" = e."id" WHERE a."id" = ${params.attemptId}) = 'PUBLISHED'::"CBTExamStatus"
    `;

    if (updatedCount === 1) {
      return { success: true, newVersion: params.expectedVersion + 1 };
    }
    return { success: false };
  }

  async findCurrentAnswer(attemptId: string, questionId: string) {
    return db.cBTAttemptAnswer.findUnique({
      where: {
        attemptId_questionId: {
          attemptId,
          questionId,
        },
      },
    });
  }

  /**
   * Atomic CAS Submission / Timeout Finalization:
   * Only updates if status is currently IN_PROGRESS (and parent exam is PUBLISHED unless allowClosedExam=true).
   * Atomically sets terminal status, scores, and updates question answer records.
   */
  async finalizeAttemptCAS(params: {
    attemptId: string;
    targetStatus: CBTAttemptStatus;
    submittedAt: Date;
    totalScore: Prisma.Decimal;
    percentage: Prisma.Decimal;
    isPassed: boolean;
    questionScores: Array<{
      questionId: string;
      awardedScore: Prisma.Decimal;
      isCorrect: boolean;
    }>;
    allowClosedExam?: boolean;
  }): Promise<{ won: boolean }> {
    return db.$transaction(async (tx) => {
      // 1. Atomic compare-and-swap on attempt status
      let updatedCount: number;
      if (params.allowClosedExam) {
        updatedCount = await tx.$executeRaw`
          UPDATE "acd_cbt_attempts"
          SET "status" = ${params.targetStatus}::"CBTAttemptStatus",
              "submittedAt" = ${params.submittedAt},
              "totalScore" = ${params.totalScore},
              "percentage" = ${params.percentage},
              "isPassed" = ${params.isPassed}
          WHERE "id" = ${params.attemptId}
            AND "status" = 'IN_PROGRESS'::"CBTAttemptStatus"
        `;
      } else {
        updatedCount = await tx.$executeRaw`
          UPDATE "acd_cbt_attempts"
          SET "status" = ${params.targetStatus}::"CBTAttemptStatus",
              "submittedAt" = ${params.submittedAt},
              "totalScore" = ${params.totalScore},
              "percentage" = ${params.percentage},
              "isPassed" = ${params.isPassed}
          WHERE "id" = ${params.attemptId}
            AND "status" = 'IN_PROGRESS'::"CBTAttemptStatus"
            AND (SELECT e."status" FROM "acd_cbt_exams" e WHERE e."id" = "acd_cbt_attempts"."examId") = 'PUBLISHED'::"CBTExamStatus"
        `;
      }

      if (updatedCount !== 1) {
        return { won: false };
      }

      // 2. Persist awardedScore and isCorrect for each answer
      for (const qs of params.questionScores) {
        await tx.cBTAttemptAnswer.update({
          where: {
            attemptId_questionId: {
              attemptId: params.attemptId,
              questionId: qs.questionId,
            },
          },
          data: {
            awardedScore: qs.awardedScore,
            isCorrect: qs.isCorrect,
          },
        });
      }

      return { won: true };
    });
  }

  // -------------------------------------------------------------
  // CBT DIRECT ACCESS CREDENTIALS & SITTING VERIFICATION
  // -------------------------------------------------------------

  async findVerificationForAttempt(attemptId: string, examId: string, studentId: string) {
    return db.cBTAttemptVerification.findFirst({
      where: {
        attemptId,
        examId,
        studentId,
      },
    });
  }

  async findCredentialById(credentialId: string, schoolId: string) {
    return db.cBTExamCredential.findFirst({
      where: {
        id: credentialId,
        schoolId,
      },
    });
  }

  async findCredentialByUsername(examId: string, accessUsername: string) {
    return db.cBTExamCredential.findFirst({
      where: {
        examId,
        accessUsername: {
          equals: accessUsername,
          mode: "insensitive",
        },
      },
      include: {
        student: true,
        exam: {
          include: {
            school: true,
            subject: true,
            class: true,
            classArm: true,
          },
        },
      },
    });
  }

  async findPublicExamForAccess(examId: string) {
    return db.cBTExam.findUnique({
      where: { id: examId },
      include: {
        school: {
          select: { id: true, tenantId: true, name: true, code: true },
        },
        subject: { select: { id: true, name: true, code: true } },
        class: { select: { id: true, name: true } },
        classArm: { select: { id: true, name: true } },
      },
    });
  }

  async findEligibleStudentsForExam(params: {
    tenantId: string;
    schoolId: string;
    academicYearId: string;
    classId: string | null;
    classArmId: string | null;
    studentIds?: string[];
  }) {
    return db.student.findMany({
      where: {
        tenantId: params.tenantId,
        schoolId: params.schoolId,
        status: StudentStatus.ACTIVE,
        ...(params.studentIds && params.studentIds.length > 0
          ? { id: { in: params.studentIds } }
          : {}),
        enrollments: {
          some: {
            academicYearId: params.academicYearId,
            status: EnrollmentStatus.ACTIVE,
            ...(params.classId ? { classId: params.classId } : {}),
            ...(params.classArmId ? { classArmId: params.classArmId } : {}),
          },
        },
      },
      orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
    });
  }

  async listExamCredentialsWithDetails(tenantId: string, schoolId: string, examId: string) {
    const [credentials, verifications, attempts] = await Promise.all([
      db.cBTExamCredential.findMany({
        where: { tenantId, schoolId, examId },
        include: {
          student: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              studentNumber: true,
              status: true,
            },
          },
        },
        orderBy: [{ issuedAt: "desc" }],
      }),
      db.cBTAttemptVerification.findMany({
        where: { tenantId, schoolId, examId, revokedAt: null },
        orderBy: { verifiedAt: "desc" },
      }),
      db.cBTAttempt.findMany({
        where: { tenantId, schoolId, examId },
        select: { id: true, studentId: true, status: true, startedAt: true, submittedAt: true },
      }),
    ]);

    return { credentials, verifications, attempts };
  }

  async upsertExamCredentialsWithAudit(params: {
    tenantId: string;
    schoolId: string;
    examId: string;
    actorUserId: string;
    actorRole: string;
    entries: Array<{
      studentId: string;
      accessUsername: string;
      pinHash: string;
      expiresAt: Date;
    }>;
  }) {
    return db.$transaction(async (tx) => {
      const results = [];
      for (const entry of params.entries) {
        const cred = await tx.cBTExamCredential.upsert({
          where: {
            examId_studentId: {
              examId: params.examId,
              studentId: entry.studentId,
            },
          },
          create: {
            tenantId: params.tenantId,
            schoolId: params.schoolId,
            examId: params.examId,
            studentId: entry.studentId,
            accessUsername: entry.accessUsername,
            pinHash: entry.pinHash,
            issuedByUserId: params.actorUserId,
            issuedAt: new Date(),
            expiresAt: entry.expiresAt,
            revokedAt: null,
            revokedByUserId: null,
            failedAttempts: 0,
            lockedUntil: null,
          },
          update: {
            accessUsername: entry.accessUsername,
            pinHash: entry.pinHash,
            issuedByUserId: params.actorUserId,
            issuedAt: new Date(),
            expiresAt: entry.expiresAt,
            revokedAt: null,
            revokedByUserId: null,
            failedAttempts: 0,
            lockedUntil: null,
          },
        });
        results.push(cred);
      }

      await tx.cBTAuditLog.create({
        data: {
          tenantId: params.tenantId,
          schoolId: params.schoolId,
          examId: params.examId,
          actorUserId: params.actorUserId,
          actorRole: params.actorRole,
          action: CBTAuditAction.EXAM_CREDENTIALS_ISSUED,
          metadata: {
            count: params.entries.length,
            studentIds: params.entries.map((e) => e.studentId),
          },
        },
      });

      return results;
    });
  }

  async revokeExamCredentialWithAudit(params: {
    tenantId: string;
    schoolId: string;
    examId: string;
    credentialId: string;
    actorUserId: string;
    actorRole: string;
    reason?: string;
  }) {
    return db.$transaction(async (tx) => {
      const existing = await tx.cBTExamCredential.findFirst({
        where: {
          id: params.credentialId,
          tenantId: params.tenantId,
          schoolId: params.schoolId,
          examId: params.examId,
        },
      });
      if (!existing) {
        throw new NotFoundException("CBT exam credential not found.");
      }

      const updated = await tx.cBTExamCredential.update({
        where: { id: existing.id },
        data: {
          revokedAt: new Date(),
          revokedByUserId: params.actorUserId,
        },
      });

      await tx.cBTAuditLog.create({
        data: {
          tenantId: params.tenantId,
          schoolId: params.schoolId,
          examId: params.examId,
          actorUserId: params.actorUserId,
          actorRole: params.actorRole,
          action: CBTAuditAction.EXAM_CREDENTIAL_REVOKED,
          reason: params.reason || null,
          metadata: {
            credentialId: existing.id,
            studentId: existing.studentId,
            accessUsername: existing.accessUsername,
          },
        },
      });

      return updated;
    });
  }

  async recordFailedCredentialAttempt(credentialId: string, failedAttempts: number, lockedUntil: Date | null) {
    return db.cBTExamCredential.update({
      where: { id: credentialId },
      data: {
        failedAttempts,
        lockedUntil,
      },
    });
  }

  async recordSuccessfulCredentialLogin(credentialId: string) {
    return db.cBTExamCredential.update({
      where: { id: credentialId },
      data: {
        failedAttempts: 0,
        lockedUntil: null,
        lastLoginAt: new Date(),
      },
    });
  }

  async findActiveUnboundVerification(examId: string, studentId: string, now: Date) {
    return db.cBTAttemptVerification.findFirst({
      where: {
        examId,
        studentId,
        attemptId: null,
        revokedAt: null,
        consumedAt: null,
        expiresAt: { gt: now },
      },
    });
  }

  async createSittingVerificationWithAudit(params: {
    tenantId: string;
    schoolId: string;
    examId: string;
    studentId: string;
    actorUserId: string;
    actorRole: string;
    expiresAt: Date;
    notes?: string;
  }) {
    return db.$transaction(async (tx) => {
      const now = new Date();
      const existing = await tx.cBTAttemptVerification.findFirst({
        where: {
          tenantId: params.tenantId,
          schoolId: params.schoolId,
          examId: params.examId,
          studentId: params.studentId,
          attemptId: null,
          revokedAt: null,
          consumedAt: null,
          expiresAt: { gt: now },
        },
      });

      if (existing) {
        return existing;
      }

      // Mark any expired unbound verification as revoked so the partial unique index stays clean
      await tx.cBTAttemptVerification.updateMany({
        where: {
          examId: params.examId,
          studentId: params.studentId,
          attemptId: null,
          revokedAt: null,
          consumedAt: null,
          expiresAt: { lte: now },
        },
        data: { revokedAt: now },
      });

      const verification = await tx.cBTAttemptVerification.create({
        data: {
          tenantId: params.tenantId,
          schoolId: params.schoolId,
          examId: params.examId,
          studentId: params.studentId,
          verifiedByUserId: params.actorUserId,
          verifiedAt: now,
          expiresAt: params.expiresAt,
          notes: params.notes || null,
        },
      });

      await tx.cBTAuditLog.create({
        data: {
          tenantId: params.tenantId,
          schoolId: params.schoolId,
          examId: params.examId,
          actorUserId: params.actorUserId,
          actorRole: params.actorRole,
          action: CBTAuditAction.EXAM_CANDIDATE_VERIFIED,
          reason: params.notes || null,
          metadata: {
            verificationId: verification.id,
            studentId: params.studentId,
            expiresAt: params.expiresAt.toISOString(),
          },
        },
      });

      return verification;
    });
  }

  // -------------------------------------------------------------
  // CBT RESULTS & ATTEMPT INSPECTION (READ-ONLY)
  // -------------------------------------------------------------

  async findExamResultsContext(params: {
    tenantId: string;
    schoolId: string;
    examId: string;
    academicYearId: string;
    termId: string;
    subjectId: string;
    classId: string | null;
  }) {
    const [examMeta, attempts, submissions] = await Promise.all([
      db.cBTExam.findUnique({
        where: { id: params.examId },
        select: {
          subject: { select: { name: true, code: true } },
          class: { select: { name: true } },
          classArm: { select: { name: true } },
          academicYear: { select: { name: true } },
          term: { select: { name: true } },
        },
      }),
      db.cBTAttempt.findMany({
        where: {
          tenantId: params.tenantId,
          schoolId: params.schoolId,
          examId: params.examId,
        },
        include: {
          student: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              studentNumber: true,
              enrollments: {
                where: {
                  academicYearId: params.academicYearId,
                  status: EnrollmentStatus.ACTIVE,
                },
                include: {
                  class: { select: { id: true, name: true } },
                  classArm: { select: { id: true, name: true } },
                  campus: { select: { id: true, name: true } },
                },
                take: 1,
              },
            },
          },
        },
        orderBy: [{ submittedAt: "desc" }, { startedAt: "desc" }],
      }),
      params.classId
        ? db.gradebookSubmission.findMany({
            where: {
              tenantId: params.tenantId,
              schoolId: params.schoolId,
              academicYearId: params.academicYearId,
              termId: params.termId,
              subjectId: params.subjectId,
              classId: params.classId,
            },
            select: {
              id: true,
              classArmId: true,
              status: true,
              submittedAt: true,
              approvedAt: true,
            },
          })
        : Promise.resolve([]),
    ]);

    return { examMeta, attempts, submissions };
  }

  async findEligibleStudentsWithCohort(params: {
    tenantId: string;
    schoolId: string;
    academicYearId: string;
    classId: string | null;
    classArmId: string | null;
  }) {
    return db.student.findMany({
      where: {
        tenantId: params.tenantId,
        schoolId: params.schoolId,
        status: StudentStatus.ACTIVE,
        enrollments: {
          some: {
            academicYearId: params.academicYearId,
            status: EnrollmentStatus.ACTIVE,
            ...(params.classId ? { classId: params.classId } : {}),
            ...(params.classArmId ? { classArmId: params.classArmId } : {}),
          },
        },
      },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        studentNumber: true,
        enrollments: {
          where: {
            academicYearId: params.academicYearId,
            status: EnrollmentStatus.ACTIVE,
          },
          include: {
            class: { select: { id: true, name: true } },
            classArm: { select: { id: true, name: true } },
            campus: { select: { id: true, name: true } },
          },
          take: 1,
        },
      },
      orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
    });
  }

  async findExamAttemptForInspection(
    tenantId: string,
    schoolId: string,
    examId: string,
    attemptId: string
  ) {
    return db.cBTAttempt.findFirst({
      where: {
        id: attemptId,
        examId,
        tenantId,
        schoolId,
      },
      include: {
        student: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            studentNumber: true,
          },
        },
        exam: {
          include: {
            subject: { select: { id: true, name: true, code: true } },
            class: { select: { id: true, name: true } },
            classArm: { select: { id: true, name: true } },
            questions: {
              include: {
                options: {
                  orderBy: { orderIndex: "asc" },
                },
              },
              orderBy: { orderIndex: "asc" },
            },
          },
        },
        answers: true,
      },
    });
  }
}

