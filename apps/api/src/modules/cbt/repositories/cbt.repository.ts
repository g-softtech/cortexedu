import { Injectable } from "@nestjs/common";
import {
  db,
  Prisma,
  CBTExamStatus,
  CBTAttemptStatus,
  CBTQuestionType,
  StudentStatus,
  EnrollmentStatus,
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
   * Only updates row if version matches expectedVersion AND parent attempt is currently IN_PROGRESS.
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
        AND (SELECT "status" FROM "acd_cbt_attempts" WHERE "id" = ${params.attemptId}) = 'IN_PROGRESS'::"CBTAttemptStatus"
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
   * Only updates if status is currently IN_PROGRESS.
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
  }): Promise<{ won: boolean }> {
    return db.$transaction(async (tx) => {
      // 1. Atomic compare-and-swap on attempt status
      const updatedCount = await tx.$executeRaw`
        UPDATE "acd_cbt_attempts"
        SET "status" = ${params.targetStatus}::"CBTAttemptStatus",
            "submittedAt" = ${params.submittedAt},
            "totalScore" = ${params.totalScore},
            "percentage" = ${params.percentage},
            "isPassed" = ${params.isPassed}
        WHERE "id" = ${params.attemptId}
          AND "status" = 'IN_PROGRESS'::"CBTAttemptStatus"
      `;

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
}

