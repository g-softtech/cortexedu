import { Injectable } from "@nestjs/common";
import { PrismaClient, OfferingType, OfferingStatus } from "@schoolos/database";

export interface ClassOfferingFilter {
  tenantId: string;
  schoolId: string;
  academicYearId?: string;
  classId?: string;
  classArmId?: string | null;
  subjectId?: string;
  subjectGroupId?: string;
  offeringType?: OfferingType;
  status?: OfferingStatus;
  campusId?: string;
  page?: number;
  limit?: number;
}

@Injectable()
export class ClassCurriculumRepository {
  private db: PrismaClient;

  constructor() {
    this.db = new PrismaClient();
  }

  get client(): PrismaClient {
    return this.db;
  }

  /**
   * Acquire exclusive mutex lock on the parent Class row.
   * Mutating operations serialize strictly on this row to guarantee cross-scope exclusivity.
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
    return this.db.classSubjectOffering.findFirst({
      where: { id, tenantId, schoolId },
      include: {
        academicYear: true,
        class: {
          include: {
            arms: {
              include: { campus: true },
            },
          },
        },
        classArm: {
          include: { campus: true },
        },
        subject: true,
        subjectGroup: true,
      },
    });
  }

  async findMany(filter: ClassOfferingFilter) {
    const where: any = {
      tenantId: filter.tenantId,
      schoolId: filter.schoolId,
    };

    if (filter.academicYearId) {
      where.academicYearId = filter.academicYearId;
    }

    if (filter.classId) {
      where.classId = filter.classId;
    }

    if (filter.classArmId !== undefined) {
      if (filter.classArmId === "class-wide" || filter.classArmId === null) {
        where.classArmId = null;
      } else if (filter.classArmId) {
        where.classArmId = filter.classArmId;
      }
    }

    if (filter.subjectId) {
      where.subjectId = filter.subjectId;
    }

    if (filter.subjectGroupId) {
      where.subjectGroupId = filter.subjectGroupId;
    }

    if (filter.offeringType) {
      where.offeringType = filter.offeringType;
    }

    if (filter.status) {
      where.status = filter.status;
    }

    // Campus restriction filter:
    // If campusId provided, match offerings where:
    // - arm is on that campus, OR
    // - class-wide offering where class arms are stationed on that campus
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

    const page = filter.page || 1;
    const limit = filter.limit || 50;
    const skip = (page - 1) * limit;

    const [items, total] = await Promise.all([
      this.db.classSubjectOffering.findMany({
        where,
        skip,
        take: limit,
        orderBy: [{ classId: "asc" }, { subjectId: "asc" }, { createdAt: "desc" }],
        include: {
          academicYear: true,
          class: {
            include: {
              arms: {
                include: { campus: true },
              },
            },
          },
          classArm: {
            include: { campus: true },
          },
          subject: true,
          subjectGroup: true,
        },
      }),
      this.db.classSubjectOffering.count({ where }),
    ]);

    return {
      items,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit) || 1,
    };
  }

  async countActiveClassWideOfferings(tenantId: string, schoolId: string, classId: string) {
    return this.db.classSubjectOffering.count({
      where: {
        tenantId,
        schoolId,
        classId,
        classArmId: null,
        status: OfferingStatus.ACTIVE,
      },
    });
  }

  async create(tx: any, data: {
    tenantId: string;
    schoolId: string;
    academicYearId: string;
    classId: string;
    classArmId?: string | null;
    subjectId: string;
    subjectGroupId?: string | null;
    offeringType?: OfferingType;
    periodsPerWeek: number;
    notes?: string;
  }) {
    return tx.classSubjectOffering.create({
      data: {
        ...data,
        offeringType: data.offeringType || OfferingType.COMPULSORY,
        status: OfferingStatus.ACTIVE,
      },
      include: {
        academicYear: true,
        class: {
          include: {
            arms: {
              include: { campus: true },
            },
          },
        },
        classArm: {
          include: { campus: true },
        },
        subject: true,
        subjectGroup: true,
      },
    });
  }

  async update(tx: any, id: string, data: {
    subjectGroupId?: string | null;
    offeringType?: OfferingType;
    periodsPerWeek?: number;
    notes?: string;
    status?: OfferingStatus;
  }) {
    return tx.classSubjectOffering.update({
      where: { id },
      data,
      include: {
        academicYear: true,
        class: {
          include: {
            arms: {
              include: { campus: true },
            },
          },
        },
        classArm: {
          include: { campus: true },
        },
        subject: true,
        subjectGroup: true,
      },
    });
  }

  /**
   * Fetch complete reconciliation datasets (active offerings and active teacher assignments)
   */
  async getReconciliationDataset(tenantId: string, schoolId: string, academicYearId?: string, classId?: string) {
    const offeringWhere: any = {
      tenantId,
      schoolId,
      status: OfferingStatus.ACTIVE,
    };
    const assignmentWhere: any = {
      tenantId,
      schoolId,
      status: "ACTIVE",
    };

    if (academicYearId) {
      offeringWhere.academicYearId = academicYearId;
      assignmentWhere.academicYearId = academicYearId;
    }
    if (classId) {
      offeringWhere.classId = classId;
      assignmentWhere.classId = classId;
    }

    const [offerings, assignments, school] = await Promise.all([
      this.db.classSubjectOffering.findMany({
        where: offeringWhere,
        include: {
          class: {
            include: {
              arms: {
                include: { campus: true },
              },
            },
          },
          classArm: {
            include: { campus: true },
          },
          subject: true,
          subjectGroup: true,
          academicYear: true,
        },
      }),
      this.db.teacherSubjectAssignment.findMany({
        where: assignmentWhere,
        include: {
          staffProfile: {
            include: {
              primaryCampus: true,
              campusAllocations: {
                include: { campus: true },
              },
            },
          },
          class: {
            include: {
              arms: {
                include: { campus: true },
              },
            },
          },
          classArm: {
            include: { campus: true },
          },
          subject: true,
          academicYear: true,
        },
      }),
      this.db.school.findUnique({
        where: { id: schoolId },
        include: { campuses: true },
      }),
    ]);

    return { offerings, assignments, school };
  }
}
