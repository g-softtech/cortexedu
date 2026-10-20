import { Injectable } from "@nestjs/common";
import { db, Prisma, SubjectStatus } from "@schoolos/database";

@Injectable()
export class SubjectRepository {
  /**
   * Create Subject record
   */
  async create(data: Prisma.SubjectUncheckedCreateInput) {
    return db.subject.create({
      data,
      include: {
        department: {
          select: {
            id: true,
            name: true,
            code: true,
            status: true,
          },
        },
      },
    });
  }

  /**
   * Find Subject by ID scoped to school
   */
  async findById(schoolId: string, id: string) {
    return db.subject.findFirst({
      where: {
        id,
        schoolId,
      },
      include: {
        department: {
          select: {
            id: true,
            name: true,
            code: true,
            status: true,
          },
        },
      },
    });
  }

  /**
   * Find Subject by exact normalized name within tenant & school
   */
  async findByNormalizedName(tenantId: string, schoolId: string, normalizedName: string) {
    return db.subject.findFirst({
      where: {
        tenantId,
        schoolId,
        normalizedName,
      },
    });
  }

  /**
   * Find Subject by exact normalized code within tenant & school
   */
  async findByNormalizedCode(tenantId: string, schoolId: string, normalizedCode: string) {
    return db.subject.findFirst({
      where: {
        tenantId,
        schoolId,
        normalizedCode,
      },
    });
  }

  /**
   * List subjects with pagination, status filtering, department filtering, and search
   */
  async findMany(params: {
    tenantId: string;
    schoolId: string;
    status?: string;
    departmentId?: string;
    search?: string;
    skip: number;
    take: number;
  }) {
    const { tenantId, schoolId, status, departmentId, search, skip, take } = params;

    const where: Prisma.SubjectWhereInput = {
      tenantId,
      schoolId,
    };

    // Status filtering:
    // If status is 'ALL', do not filter status.
    // If status is 'ARCHIVED', filter status === ARCHIVED.
    // Default (or status === 'ACTIVE'), filter status === ACTIVE.
    if (status === "ALL") {
      // no status filter
    } else if (status === "ARCHIVED") {
      where.status = SubjectStatus.ARCHIVED;
    } else {
      where.status = SubjectStatus.ACTIVE;
    }

    if (departmentId) {
      where.departmentId = departmentId;
    }

    if (search && search.trim()) {
      const q = search.trim();
      where.OR = [
        { name: { contains: q, mode: "insensitive" } },
        { code: { contains: q, mode: "insensitive" } },
        { description: { contains: q, mode: "insensitive" } },
      ];
    }

    const [total, items] = await Promise.all([
      db.subject.count({ where }),
      db.subject.findMany({
        where,
        skip,
        take,
        orderBy: [{ name: "asc" }],
        include: {
          department: {
            select: {
              id: true,
              name: true,
              code: true,
              status: true,
            },
          },
        },
      }),
    ]);

    return { total, items };
  }

  /**
   * Update Subject record
   */
  async update(id: string, data: Prisma.SubjectUncheckedUpdateInput) {
    return db.subject.update({
      where: { id },
      data,
      include: {
        department: {
          select: {
            id: true,
            name: true,
            code: true,
            status: true,
          },
        },
      },
    });
  }
}
