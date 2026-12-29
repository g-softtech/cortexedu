import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { db } from "@schoolos/database";

const PATHWAY_ADMIN_ROLES = new Set(["SCHOOL_ADMIN", "TENANT_ADMIN", "ACADEMIC_ADMIN", "REGISTRAR"]);

@Injectable()
export class StudentPathwaysService {
  async assertAuthorizedSchoolAccess(
    actor: { userId?: string; tenantId?: string; platformRole?: string },
    schoolId: string,
    requireWrite = false
  ) {
    const userId = actor?.userId;
    if (!userId) {
      throw new ForbiddenException("Authenticated user context is required.");
    }
    if (!schoolId) {
      throw new BadRequestException("schoolId is required.");
    }

    const school = await db.school.findUnique({
      where: { id: schoolId },
      select: { id: true, tenantId: true },
    });
    if (!school) {
      throw new NotFoundException("School not found.");
    }

    if (actor?.tenantId && actor.tenantId !== school.tenantId) {
      throw new ForbiddenException("Authenticated tenant does not match target school.");
    }
    const tenantId = actor?.tenantId || school.tenantId;

    if (actor.platformRole === "SUPER_ADMIN") {
      return { userId, tenantId, schoolId };
    }

    const schoolAccess = await db.userSchoolAccess.findFirst({
      where: { userId, tenantId, schoolId, status: "ACTIVE" },
      select: { id: true },
    });
    if (!schoolAccess) {
      throw new ForbiddenException("You do not have active access to this school.");
    }

    if (requireWrite) {
      const membership = await db.tenantMembership.findUnique({
        where: { tenantId_userId: { tenantId, userId } },
        include: {
          roleAssignments: {
            include: { role: { select: { code: true } } },
          },
        },
      });
      const hasRole =
        membership?.status === "ACTIVE" &&
        membership.roleAssignments.some(
          (ra: any) =>
            (ra.schoolId === null || ra.schoolId === schoolId) &&
            PATHWAY_ADMIN_ROLES.has(ra.role?.code)
        );
      if (!hasRole) {
        throw new ForbiddenException("Insufficient permissions to modify student pathways.");
      }
    }

    return { userId, tenantId, schoolId };
  }
  async getClassPathwayConfig(
    tenantId: string,
    schoolId: string,
    academicYearId: string,
    classId: string
  ) {
    const config = await (db as any).classPathwayConfig.findUnique({
      where: {
        tenantId_schoolId_academicYearId_classId: {
          tenantId,
          schoolId,
          academicYearId,
          classId,
        },
      },
    });
    return config || { tenantId, schoolId, academicYearId, classId, requiresPathway: false };
  }

  async upsertClassPathwayConfig(
    tenantId: string,
    schoolId: string,
    academicYearId: string,
    classId: string,
    requiresPathway: boolean
  ) {
    const [year, cls] = await Promise.all([
      db.academicYear.findFirst({ where: { id: academicYearId, tenantId, schoolId }, select: { id: true } }),
      db.class.findFirst({ where: { id: classId, tenantId, schoolId }, select: { id: true } }),
    ]);
    if (!year) {
      throw new NotFoundException("Academic year not found in this school.");
    }
    if (!cls) {
      throw new NotFoundException("Class not found in this school.");
    }

    return (db as any).classPathwayConfig.upsert({
      where: {
        tenantId_schoolId_academicYearId_classId: {
          tenantId,
          schoolId,
          academicYearId,
          classId,
        },
      },
      create: { tenantId, schoolId, academicYearId, classId, requiresPathway },
      update: { requiresPathway },
    });
  }

  async assignOrTransferPathway(
    tenantId: string,
    schoolId: string,
    enrollmentId: string,
    subjectGroupId: string | null,
    reason: string | undefined,
    actorUserId: string
  ) {
    return db.$transaction(async (tx: any) => {
      const enrollment = await tx.studentEnrollment.findFirst({
        where: { id: enrollmentId, tenantId, schoolId },
      });
      if (!enrollment) {
        throw new NotFoundException("Student enrollment not found in this school.");
      }

      if (subjectGroupId) {
        const group = await tx.subjectGroup.findFirst({
          where: { id: subjectGroupId, tenantId, schoolId },
          select: { id: true, status: true },
        });
        if (!group) {
          throw new NotFoundException("Subject group (pathway) not found in this school.");
        }
        if (group.status !== "ACTIVE") {
          throw new ConflictException("Cannot assign an archived/inactive pathway.");
        }
      }

      const now = new Date();
      const previousSubjectGroupId = enrollment.subjectGroupId ?? null;

      const updated = await tx.studentEnrollment.update({
        where: { id: enrollment.id },
        data: { subjectGroupId },
      });

      await tx.studentPathwayHistory.updateMany({
        where: { enrollmentId: enrollment.id, effectiveTo: null },
        data: { effectiveTo: now },
      });

      await tx.studentPathwayHistory.create({
        data: {
          tenantId,
          schoolId,
          studentId: enrollment.studentId,
          enrollmentId: enrollment.id,
          subjectGroupId,
          previousSubjectGroupId,
          effectiveFrom: now,
          reason: reason?.trim() || null,
          assignedByUserId: actorUserId,
        },
      });

      // Drop incompatible active elective selections when pathway changes
      if (previousSubjectGroupId !== subjectGroupId) {
        const activeSelections = await tx.studentSubjectSelection.findMany({
          where: { enrollmentId: enrollment.id, status: "ACTIVE" },
          include: { offering: { select: { id: true, subjectGroupId: true } } },
        });
        const incompatibleIds = activeSelections
          .filter(
            (s: any) =>
              s.offering?.subjectGroupId !== null &&
              s.offering?.subjectGroupId !== subjectGroupId
          )
          .map((s: any) => s.id);
        if (incompatibleIds.length > 0) {
          await tx.studentSubjectSelection.updateMany({
            where: { id: { in: incompatibleIds } },
            data: { status: "DROPPED", droppedAt: now },
          });
        }
      }

      await tx.securityAuditLog.create({
        data: {
          tenantId,
          userId: actorUserId,
          action: "STUDENT_PATHWAY_UPDATED" as any,
          resource: `student.enrollment.${enrollment.id}.pathway`,
          metadata: {
            enrollmentId: enrollment.id,
            studentId: enrollment.studentId,
            previousSubjectGroupId,
            subjectGroupId,
            reason: reason?.trim() || null,
          },
        },
      });

      return updated;
    });
  }

  async getPathwayHistory(tenantId: string, schoolId: string, enrollmentId: string) {
    return (db as any).studentPathwayHistory.findMany({
      where: { tenantId, schoolId, enrollmentId },
      orderBy: { effectiveFrom: "desc" },
    });
  }

  async getEnrollmentElectives(tenantId: string, schoolId: string, enrollmentId: string) {
    const enrollment = await db.studentEnrollment.findFirst({
      where: { id: enrollmentId, tenantId, schoolId },
      select: { id: true },
    });
    if (!enrollment) {
      throw new NotFoundException("Student enrollment not found in this school.");
    }
    return (db as any).studentSubjectSelection.findMany({
      where: { tenantId, schoolId, enrollmentId },
      orderBy: { selectedAt: "desc" },
    });
  }

  async selectElective(
    tenantId: string,
    schoolId: string,
    enrollmentId: string,
    classSubjectOfferingId: string,
    actorUserId: string
  ) {
    const [enrollment, offering]: [any, any] = await Promise.all([
      db.studentEnrollment.findFirst({ where: { id: enrollmentId, tenantId, schoolId } }),
      db.classSubjectOffering.findFirst({ where: { id: classSubjectOfferingId, tenantId, schoolId } }),
    ]);

    if (!enrollment) {
      throw new NotFoundException("Student enrollment not found in this school.");
    }
    if (!offering) {
      throw new NotFoundException("Subject offering not found in this school.");
    }
    if (offering.offeringType === "COMPULSORY") {
      throw new BadRequestException("Cannot create an elective selection for a COMPULSORY offering.");
    }
    if (offering.academicYearId !== enrollment.academicYearId) {
      throw new BadRequestException("Offering academic year does not match enrollment academic year.");
    }
    if (offering.classId !== enrollment.classId) {
      throw new BadRequestException("Offering class does not match enrollment class.");
    }
    if (offering.classArmId !== null && offering.classArmId !== enrollment.classArmId) {
      throw new BadRequestException("Offering arm does not match enrollment arm.");
    }
    if (offering.subjectGroupId !== null && offering.subjectGroupId !== enrollment.subjectGroupId) {
      throw new BadRequestException("Offering pathway does not match student's assigned pathway.");
    }

    const existingActive = await (db as any).studentSubjectSelection.findFirst({
      where: { enrollmentId, classSubjectOfferingId, status: "ACTIVE" },
    });
    if (existingActive) {
      return existingActive;
    }

    return (db as any).studentSubjectSelection.create({
      data: {
        tenantId,
        schoolId,
        enrollmentId,
        classSubjectOfferingId,
        status: "ACTIVE",
        selectedByUserId: actorUserId,
      },
    });
  }

  async dropElective(
    tenantId: string,
    schoolId: string,
    enrollmentId: string,
    classSubjectOfferingId: string
  ) {
    const res = await (db as any).studentSubjectSelection.updateMany({
      where: { tenantId, schoolId, enrollmentId, classSubjectOfferingId, status: "ACTIVE" },
      data: { status: "DROPPED", droppedAt: new Date() },
    });
    if (res.count === 0) {
      throw new NotFoundException("Active elective selection not found.");
    }
    return { dropped: true };
  }
}
