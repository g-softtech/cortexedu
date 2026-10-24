import { Injectable } from "@nestjs/common";
import { PrismaClient, AssignmentRole, AssignmentStatus, StaffStatus } from "@schoolos/database";

export interface AssignmentFilter {
  tenantId: string;
  schoolId: string;
  academicYearId?: string;
  subjectId?: string;
  classId?: string;
  classArmId?: string | null;
  staffProfileId?: string;
  role?: AssignmentRole;
  status?: AssignmentStatus;
  campusId?: string;
}

@Injectable()
export class TeacherAssignmentRepository {
  private db: PrismaClient;

  constructor() {
    this.db = new PrismaClient();
  }

  get client(): PrismaClient {
    return this.db;
  }

  /**
   * Acquire exclusive lock on the parent Class row.
   * Every assignment mutation serializes strictly on this row.
   */
  async lockClassRow(tx: any, tenantId: string, schoolId: string, classId: string): Promise<{ id: string } | null> {
    const rows = await tx.$queryRaw`
      SELECT "id" FROM "classes"
      WHERE "id" = ${classId} AND "tenantId" = ${tenantId} AND "schoolId" = ${schoolId}
      FOR UPDATE;
    `;
    return rows && rows[0] ? rows[0] : null;
  }

  async findById(tenantId: string, schoolId: string, id: string) {
    return this.db.teacherSubjectAssignment.findFirst({
      where: { id, tenantId, schoolId },
      include: {
        staffProfile: {
          include: {
            primaryCampus: true,
            campusAllocations: {
              include: { campus: true },
            },
          },
        },
        subject: true,
        class: true,
        classArm: {
          include: { campus: true },
        },
        academicYear: true,
      },
    });
  }

  async findMany(filter: AssignmentFilter, page: number = 1, limit: number = 10) {
    const where: any = {
      tenantId: filter.tenantId,
      schoolId: filter.schoolId,
    };

    if (filter.academicYearId) {
      where.academicYearId = filter.academicYearId;
    }
    if (filter.subjectId) {
      where.subjectId = filter.subjectId;
    }
    if (filter.classId) {
      where.classId = filter.classId;
    }
    if (filter.classArmId !== undefined) {
      where.classArmId = filter.classArmId;
    }
    if (filter.staffProfileId) {
      where.staffProfileId = filter.staffProfileId;
    }
    if (filter.role) {
      where.role = filter.role;
    }
    if (filter.status) {
      where.status = filter.status;
    }
    if (filter.campusId) {
      where.OR = [
        {
          classArm: {
            campusId: filter.campusId,
          },
        },
        {
          classArmId: null,
          class: {
            arms: {
              some: {
                campusId: filter.campusId,
              },
            },
          },
        },
      ];
    }

    const skip = (page - 1) * limit;

    const [items, total] = await Promise.all([
      this.db.teacherSubjectAssignment.findMany({
        where,
        skip,
        take: limit,
        orderBy: [{ createdAt: "desc" }],
        include: {
          staffProfile: {
            include: {
              primaryCampus: true,
              campusAllocations: {
                include: { campus: true },
              },
            },
          },
          subject: true,
          class: true,
          classArm: {
            include: { campus: true },
          },
          academicYear: true,
        },
      }),
      this.db.teacherSubjectAssignment.count({ where }),
    ]);

    return { items, total, page, limit, totalPages: Math.ceil(total / limit) || 1 };
  }

  async findByTeacherUserId(userId: string, schoolId: string, academicYearId?: string, tenantId?: string) {
    const staffWhere: any = { userId, schoolId, status: StaffStatus.ACTIVE };
    if (tenantId) {
      staffWhere.tenantId = tenantId;
    }
    const staff = await this.db.staffProfile.findFirst({
      where: staffWhere,
    });
    if (!staff) {
      return { items: [], staffProfile: null };
    }

    const where: any = {
      schoolId,
      staffProfileId: staff.id,
    };
    if (tenantId) {
      where.tenantId = tenantId;
    }
    if (academicYearId) {
      where.academicYearId = academicYearId;
    }

    const items = await this.db.teacherSubjectAssignment.findMany({
      where,
      orderBy: [{ status: "asc" }, { createdAt: "desc" }],
      include: {
        staffProfile: {
          include: {
            primaryCampus: true,
            campusAllocations: {
              include: { campus: true },
            },
          },
        },
        subject: true,
        class: true,
        classArm: {
          include: { campus: true },
        },
        academicYear: true,
      },
    });

    return { items, staffProfile: staff };
  }
}
