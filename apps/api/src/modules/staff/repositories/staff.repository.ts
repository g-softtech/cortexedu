import { Injectable } from "@nestjs/common";
import { db, StaffStatus, StaffType } from "@schoolos/database";

@Injectable()
export class StaffRepository {
  /**
   * Concurrency-safe atomic staff number generator using school_sequences
   * Approved format: ${school.code}/STF/${year}/${String(currentValue).padStart(4, '0')}
   */
  async generateStaffNumber(
    tenantId: string,
    schoolId: string,
    schoolCode: string,
    year: number,
    tx?: any,
  ): Promise<string> {
    const prisma = tx || db;
    const prefix = "STF";

    const result: any = await prisma.$queryRaw`
      INSERT INTO "school_sequences" ("id", "tenantId", "schoolId", "prefix", "year", "currentValue", "createdAt", "updatedAt")
      VALUES (gen_random_uuid(), ${tenantId}, ${schoolId}, ${prefix}, ${year}, 1, NOW(), NOW())
      ON CONFLICT ("schoolId", "prefix", "year")
      DO UPDATE SET "currentValue" = "school_sequences"."currentValue" + 1, "updatedAt" = NOW()
      RETURNING "currentValue";
    `;

    const seqVal = result[0].currentValue;
    return `${schoolCode}/STF/${year}/${String(seqVal).padStart(4, "0")}`;
  }

  async findStaff(filter: {
    tenantId: string;
    schoolId: string;
    campusId?: string;
    departmentId?: string;
    staffType?: StaffType;
    status?: StaffStatus;
    search?: string;
    skip: number;
    take: number;
  }) {
    const baseWhere: any = {
      tenantId: filter.tenantId,
      schoolId: filter.schoolId,
    };

    if (filter.departmentId) {
      baseWhere.departmentId = filter.departmentId;
    }

    if (filter.staffType) {
      baseWhere.staffType = filter.staffType;
    }

    let campusCondition: any = null;
    if (filter.campusId) {
      campusCondition = {
        OR: [
          { primaryCampusId: filter.campusId },
          { campusAllocations: { some: { campusId: filter.campusId } } },
        ],
      };
    }

    let searchCondition: any = null;
    if (filter.search && filter.search.trim()) {
      const q = filter.search.trim();
      searchCondition = {
        OR: [
          { firstName: { contains: q, mode: "insensitive" } },
          { lastName: { contains: q, mode: "insensitive" } },
          { middleName: { contains: q, mode: "insensitive" } },
          { staffNumber: { contains: q, mode: "insensitive" } },
          { email: { contains: q, mode: "insensitive" } },
          { phone: { contains: q, mode: "insensitive" } },
          { designation: { contains: q, mode: "insensitive" } },
        ],
      };
    }

    if (campusCondition && searchCondition) {
      baseWhere.AND = [campusCondition, searchCondition];
    } else if (campusCondition) {
      baseWhere.OR = campusCondition.OR;
    } else if (searchCondition) {
      baseWhere.OR = searchCondition.OR;
    }

    const where: any = { ...baseWhere };
    if (filter.status) {
      where.status = filter.status;
    }

    const [total, items, activeCount, onLeaveCount] = await Promise.all([
      db.staffProfile.count({ where }),
      db.staffProfile.findMany({
        where,
        skip: filter.skip,
        take: filter.take,
        orderBy: [{ lastName: "asc" }, { firstName: "asc" }, { id: "asc" }],
        include: {
          primaryCampus: true,
          department: true,
          campusAllocations: {
            include: {
              campus: true,
            },
          },
          user: {
            select: {
              isActive: true,
            },
          },
        },
      }),
      db.staffProfile.count({
        where: {
          ...baseWhere,
          status: StaffStatus.ACTIVE,
        },
      }),
      db.staffProfile.count({
        where: {
          ...baseWhere,
          status: StaffStatus.ON_LEAVE,
        },
      }),
    ]);

    return { total, items, activeCount, onLeaveCount };
  }

  async findById(schoolId: string, id: string) {
    return db.staffProfile.findFirst({
      where: {
        id,
        schoolId,
      },
      include: {
        primaryCampus: true,
        department: true,
        campusAllocations: {
          include: {
            campus: true,
          },
        },
        user: {
          select: {
            isActive: true,
          },
        },
      },
    });
  }

  async findByEmailInSchool(schoolId: string, email: string) {
    return db.staffProfile.findUnique({
      where: {
        schoolId_email: {
          schoolId,
          email,
        },
      },
    });
  }

  async findHistory(schoolId: string, staffProfileId: string) {
    return db.staffStatusHistory.findMany({
      where: {
        schoolId,
        staffProfileId,
      },
      orderBy: {
        createdAt: "desc",
      },
      include: {
        changedByUser: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
          },
        },
      },
    });
  }

  async transaction<T>(fn: (tx: any) => Promise<T>): Promise<T> {
    return db.$transaction(fn);
  }
}
