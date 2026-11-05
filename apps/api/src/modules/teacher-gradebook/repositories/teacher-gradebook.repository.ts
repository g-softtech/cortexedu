import { Injectable } from "@nestjs/common";
import {
  db,
  Prisma,
  AssignmentStatus,
  EnrollmentStatus,
  WorkflowStatus,
  ScoreProvenance,
} from "@schoolos/database";

@Injectable()
export class TeacherGradebookRepository {
  get client() {
    return db;
  }

  async executeInTransaction<T>(
    fn: (tx: Prisma.TransactionClient) => Promise<T>,
    timeout: number = 10000
  ): Promise<T> {
    return db.$transaction(fn, { timeout, maxWait: 5000 });
  }

  async findTeacherAssignment(params: {
    tenantId: string;
    schoolId: string;
    userId: string;
    academicYearId: string;
    classId: string;
    subjectId: string;
    classArmId?: string | null;
  }) {
    const { tenantId, schoolId, userId, academicYearId, classId, subjectId, classArmId } = params;

    // Find staff profile associated with this user
    const staff = await db.staffProfile.findFirst({
      where: { tenantId, schoolId, userId, status: "ACTIVE" },
      include: { primaryCampus: true },
    });

    if (!staff) {
      return null;
    }

    // Find active assignment matching subject, class, academic year
    // An assignment can be arm-specific or class-wide (classArmId = null covers all arms in that class)
    const assignments = await db.teacherSubjectAssignment.findMany({
      where: {
        tenantId,
        schoolId,
        staffProfileId: staff.id,
        academicYearId,
        classId,
        subjectId,
        status: AssignmentStatus.ACTIVE,
        OR: [
          { classArmId: classArmId || null },
          { classArmId: null },
        ],
      },
      include: {
        staffProfile: true,
      },
    });

    if (!assignments || assignments.length === 0) {
      return null;
    }

    // If an arm-specific assignment exists, prioritize it over class-wide
    const armSpecific = classArmId ? assignments.find((a) => a.classArmId === classArmId) : null;
    return armSpecific || assignments[0];
  }

  async getApplicableComponents(params: {
    tenantId: string;
    schoolId: string;
    academicYearId: string;
    termId: string;
    classId: string;
    subjectId: string;
    classArmId?: string | null;
  }) {
    const { tenantId, schoolId, academicYearId, termId, classId, subjectId, classArmId } = params;

    const resolveDeliveryMode = (c: any): 'CBT' | 'PAPER_EXAM' | 'CONTINUOUS_ASSESSMENT' => {
      if (c.cbtExam) {
        return 'CBT';
      }
      const code = (c.assessmentType?.code || '').toUpperCase();
      const name = (c.assessmentType?.name || '').toUpperCase();
      const title = (c.title || '').toUpperCase();
      if (code.includes('EXAM') || name.includes('EXAM') || title.includes('EXAM') || code.includes('FINAL') || name.includes('FINAL') || title.includes('FINAL')) {
        return 'PAPER_EXAM';
      }
      return 'CONTINUOUS_ASSESSMENT';
    };

    // Fetch class-wide components
    const classWideComponents = await db.assessmentComponent.findMany({
      where: {
        tenantId,
        schoolId,
        academicYearId,
        termId,
        classId,
        subjectId,
        classArmId: null,
      },
      include: {
        assessmentType: true,
        cbtExam: {
          select: { id: true, title: true, status: true },
        },
      },
      orderBy: [{ sequenceOrder: "asc" }, { title: "asc" }],
    });

    if (!classArmId) {
      return classWideComponents.map((c) => ({
        id: c.id,
        assessmentTypeId: c.assessmentTypeId,
        assessmentTypeCode: c.assessmentType.code,
        assessmentTypeName: c.assessmentType.name,
        title: c.title,
        maxScore: Number(c.maxScore),
        weight: Number(c.weight),
        sequenceOrder: c.sequenceOrder,
        classArmId: null,
        isArmOverride: false,
        cbtExam: c.cbtExam ? { id: c.cbtExam.id, title: c.cbtExam.title, status: c.cbtExam.status } : null,
        deliveryMode: resolveDeliveryMode(c),
      }));
    }

    // Fetch arm-specific components
    const armComponents = await db.assessmentComponent.findMany({
      where: {
        tenantId,
        schoolId,
        academicYearId,
        termId,
        classId,
        subjectId,
        classArmId,
      },
      include: {
        assessmentType: true,
        cbtExam: {
          select: { id: true, title: true, status: true },
        },
      },
      orderBy: [{ sequenceOrder: "asc" }, { title: "asc" }],
    });

    const armTypeIds = new Set(armComponents.map((c) => c.assessmentTypeId));
    const combined: any[] = [];

    // 1. Arm-specific (take precedence)
    for (const ac of armComponents) {
      combined.push({
        id: ac.id,
        assessmentTypeId: ac.assessmentTypeId,
        assessmentTypeCode: ac.assessmentType.code,
        assessmentTypeName: ac.assessmentType.name,
        title: ac.title,
        maxScore: Number(ac.maxScore),
        weight: Number(ac.weight),
        sequenceOrder: ac.sequenceOrder,
        classArmId: ac.classArmId,
        isArmOverride: true,
        cbtExam: ac.cbtExam ? { id: ac.cbtExam.id, title: ac.cbtExam.title, status: ac.cbtExam.status } : null,
        deliveryMode: resolveDeliveryMode(ac),
      });
    }

    // 2. Class-wide non-overridden
    for (const cc of classWideComponents) {
      if (!armTypeIds.has(cc.assessmentTypeId)) {
        combined.push({
          id: cc.id,
          assessmentTypeId: cc.assessmentTypeId,
          assessmentTypeCode: cc.assessmentType.code,
          assessmentTypeName: cc.assessmentType.name,
          title: cc.title,
          maxScore: Number(cc.maxScore),
          weight: Number(cc.weight),
          sequenceOrder: cc.sequenceOrder,
          classArmId: null,
          isArmOverride: false,
          cbtExam: cc.cbtExam ? { id: cc.cbtExam.id, title: cc.cbtExam.title, status: cc.cbtExam.status } : null,
          deliveryMode: resolveDeliveryMode(cc),
        });
      }
    }

    combined.sort((a, b) => a.sequenceOrder - b.sequenceOrder || a.title.localeCompare(b.title));
    return combined;
  }

  async getEnrolledStudents(params: {
    tenantId: string;
    schoolId: string;
    academicYearId: string;
    classId: string;
    classArmId?: string | null;
  }) {
    const { tenantId, schoolId, academicYearId, classId, classArmId } = params;

    return db.studentEnrollment.findMany({
      where: {
        tenantId,
        schoolId,
        academicYearId,
        classId,
        ...(classArmId ? { classArmId } : {}),
        status: EnrollmentStatus.ACTIVE,
      },
      include: {
        student: true,
      },
      orderBy: [
        { student: { lastName: "asc" } },
        { student: { firstName: "asc" } },
      ],
    });
  }

  async getSubjectResults(params: {
    tenantId: string;
    schoolId: string;
    academicYearId: string;
    termId: string;
    enrollmentIds: string[];
    subjectId: string;
  }) {
    const { tenantId, schoolId, academicYearId, termId, enrollmentIds, subjectId } = params;

    return db.subjectResult.findMany({
      where: {
        tenantId,
        schoolId,
        academicYearId,
        termId,
        subjectId,
        enrollmentId: { in: enrollmentIds },
      },
      include: {
        scores: true,
      },
    });
  }

  async getSubmission(params: {
    tenantId: string;
    schoolId: string;
    academicYearId: string;
    termId: string;
    classId: string;
    subjectId: string;
    classArmId?: string | null;
  }) {
    const { tenantId, schoolId, academicYearId, termId, classId, subjectId, classArmId } = params;

    return db.gradebookSubmission.findFirst({
      where: {
        tenantId,
        schoolId,
        academicYearId,
        termId,
        classId,
        subjectId,
        classArmId: classArmId || null,
      },
    });
  }

  async lockParentClass(tx: Prisma.TransactionClient, classId: string) {
    await tx.$executeRawUnsafe(`SELECT id FROM classes WHERE id = $1 FOR UPDATE`, classId);
  }
}
