import { Injectable } from "@nestjs/common";
import {
  db,
  Prisma,
  CBTExamStatus,
  CBTQuestionType,
  AssignmentRole,
  AssignmentStatus,
  PlatformRole,
} from "@schoolos/database";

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
    });
  }

  /**
   * Atomically publish the exam with compiled authoritative and student-safe presentation snapshots.
   */
  async publishExam(
    examId: string,
    publishedPayload: Prisma.InputJsonValue,
    presentationPayload: Prisma.InputJsonValue
  ) {
    return db.cBTExam.update({
      where: { id: examId },
      data: {
        status: CBTExamStatus.PUBLISHED,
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
  }

  /**
   * Transition exam to CLOSED.
   */
  async closeExam(examId: string) {
    return db.cBTExam.update({
      where: { id: examId },
      data: {
        status: CBTExamStatus.CLOSED,
      },
    });
  }
}
