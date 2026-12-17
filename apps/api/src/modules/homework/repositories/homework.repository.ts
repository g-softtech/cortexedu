import { Injectable } from "@nestjs/common";
import {
  db,
  Prisma,
  HomeworkStatus,
  HomeworkSubmissionStatus,
  HomeworkPublishingPolicy,
  HomeworkAuditAction,
  AttachmentContextType,
  AssignmentRole,
  AssignmentStatus,
  PlatformRole,
} from "@schoolos/database";

@Injectable()
export class HomeworkRepository {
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

  async findActiveTeacherAssignment(params: {
    tenantId: string;
    schoolId: string;
    userId: string;
    academicYearId: string;
    subjectId: string;
    classId: string;
    classArmId?: string | null;
  }) {
    const staff = await this.findStaffProfile(params.userId, params.tenantId, params.schoolId);
    if (!staff) return null;

    const baseWhere: Prisma.TeacherSubjectAssignmentWhereInput = {
      tenantId: params.tenantId,
      schoolId: params.schoolId,
      staffProfileId: staff.id,
      academicYearId: params.academicYearId,
      subjectId: params.subjectId,
      classId: params.classId,
      status: AssignmentStatus.ACTIVE,
    };

    if (params.classArmId) {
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
    classId: string;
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

    const cls = await db.class.findFirst({
      where: { id: params.classId, tenantId: params.tenantId, schoolId: params.schoolId },
    });
    if (!cls) return { valid: false, error: "Class not found in this school" };
    if (cls.status !== "ACTIVE") {
      return { valid: false, error: `Class '${cls.name}' is ${cls.status} and cannot be assigned new homework` };
    }

    if (params.classArmId) {
      const arm = await db.classArm.findFirst({
        where: {
          id: params.classArmId,
          tenantId: params.tenantId,
          schoolId: params.schoolId,
          classId: params.classId,
        },
      });
      if (!arm) return { valid: false, error: "Class arm does not belong to the selected class or school" };
      if (arm.status !== "ACTIVE") {
        return { valid: false, error: `Class arm '${arm.name}' is ${arm.status} and cannot be assigned new homework` };
      }
    }

    return { valid: true };
  }

  async getEffectiveSchoolPolicy(tenantId: string, schoolId: string): Promise<HomeworkPublishingPolicy> {
    const config = await db.homeworkSchoolConfig.findUnique({
      where: { tenantId_schoolId: { tenantId, schoolId } },
    });
    return config ? config.publishingPolicy : HomeworkPublishingPolicy.DIRECT_PUBLISH;
  }

  async upsertSchoolPolicy(
    tenantId: string,
    schoolId: string,
    policy: HomeworkPublishingPolicy,
    userId: string
  ) {
    return db.homeworkSchoolConfig.upsert({
      where: { tenantId_schoolId: { tenantId, schoolId } },
      create: {
        tenantId,
        schoolId,
        publishingPolicy: policy,
        updatedByUserId: userId,
      },
      update: {
        publishingPolicy: policy,
        updatedByUserId: userId,
      },
    });
  }

  async createAssignment(data: Prisma.HomeworkAssignmentUncheckedCreateInput) {
    return db.homeworkAssignment.create({ data });
  }

  async updateAssignment(id: string, data: Prisma.HomeworkAssignmentUncheckedUpdateInput) {
    return db.homeworkAssignment.update({ where: { id }, data });
  }

  async findAssignmentById(id: string) {
    return db.homeworkAssignment.findUnique({
      where: { id },
      include: {
        subject: true,
        class: true,
        classArm: true,
        teacher: true,
        academicYear: true,
        term: true,
        assessmentComponent: true,
        attachments: true,
      },
    });
  }

  async queryAssignments(where: Prisma.HomeworkAssignmentWhereInput) {
    return db.homeworkAssignment.findMany({
      where,
      include: {
        subject: true,
        class: true,
        classArm: true,
        teacher: true,
        attachments: true,
        _count: {
          select: { submissions: true },
        },
      },
      orderBy: { createdAt: "desc" },
    });
  }

  async createAuditLog(data: {
    tenantId: string;
    schoolId: string;
    homeworkAssignmentId?: string;
    actorUserId: string;
    actorRole: string;
    action: HomeworkAuditAction;
    fromStatus?: string | null;
    toStatus?: string | null;
    reason?: string | null;
    details?: any;
  }) {
    return db.homeworkAuditLog.create({ data });
  }

  async findSubmission(tenantId: string, schoolId: string, assignmentId: string, studentId: string) {
    return db.homeworkSubmission.findUnique({
      where: {
        tenantId_schoolId_homeworkAssignmentId_studentId: {
          tenantId,
          schoolId,
          homeworkAssignmentId: assignmentId,
          studentId,
        },
      },
      include: {
        attachments: true,
        student: true,
      },
    });
  }

  async createSubmission(data: Prisma.HomeworkSubmissionUncheckedCreateInput) {
    return db.homeworkSubmission.create({
      data,
      include: { attachments: true },
    });
  }

  async updateSubmission(id: string, data: Prisma.HomeworkSubmissionUncheckedUpdateInput) {
    return db.homeworkSubmission.update({
      where: { id },
      data,
      include: { attachments: true },
    });
  }

  async querySubmissionsForAssignment(assignmentId: string) {
    return db.homeworkSubmission.findMany({
      where: { homeworkAssignmentId: assignmentId },
      include: {
        student: true,
        attachments: true,
        grader: true,
      },
      orderBy: { createdAt: "asc" },
    });
  }

  async createAttachment(data: Prisma.HomeworkAttachmentUncheckedCreateInput) {
    return db.homeworkAttachment.create({ data });
  }

  async deleteAttachment(id: string) {
    return db.homeworkAttachment.delete({ where: { id } });
  }

  async findAttachmentById(id: string) {
    return db.homeworkAttachment.findUnique({ where: { id } });
  }
}
