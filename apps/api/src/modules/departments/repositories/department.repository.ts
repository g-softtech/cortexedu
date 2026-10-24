import { Injectable } from "@nestjs/common";
import { db, DepartmentStatus } from "@schoolos/database";

@Injectable()
export class DepartmentRepository {
  async findMany(filter: {
    tenantId: string;
    schoolId: string;
    campusId?: string;
    scope?: string;
    status?: DepartmentStatus;
    search?: string;
    skip: number;
    take: number;
  }) {
    const where: any = {
      tenantId: filter.tenantId,
      schoolId: filter.schoolId,
    };

    if (filter.status) {
      where.status = filter.status;
    }

    let campusCondition: any = null;
    if (filter.scope === "SCHOOL_WIDE") {
      campusCondition = { campusId: null };
    } else if (filter.campusId) {
      if (filter.scope === "CAMPUS_STRICT") {
        campusCondition = { campusId: filter.campusId };
      } else {
        campusCondition = {
          OR: [
            { campusId: null },
            { campusId: filter.campusId },
          ],
        };
      }
    }

    let searchCondition: any = null;
    if (filter.search && filter.search.trim()) {
      const q = filter.search.trim();
      searchCondition = {
        OR: [
          { name: { contains: q, mode: "insensitive" } },
          { code: { contains: q, mode: "insensitive" } },
          { description: { contains: q, mode: "insensitive" } },
        ],
      };
    }

    if (campusCondition && searchCondition) {
      where.AND = [campusCondition, searchCondition];
    } else if (campusCondition) {
      if (campusCondition.OR) {
        where.OR = campusCondition.OR;
      } else {
        Object.assign(where, campusCondition);
      }
    } else if (searchCondition) {
      where.OR = searchCondition.OR;
    }

    const [total, items] = await Promise.all([
      db.department.count({ where }),
      db.department.findMany({
        where,
        skip: filter.skip,
        take: filter.take,
        orderBy: [{ name: "asc" }, { id: "asc" }],
        include: {
          campus: {
            select: {
              id: true,
              name: true,
              code: true,
            },
          },
          _count: {
            select: {
              staffProfiles: true,
            },
          },
        },
      }),
    ]);

    return { total, items };
  }

  async findById(schoolId: string, id: string) {
    return db.department.findFirst({
      where: {
        id,
        schoolId,
      },
      include: {
        campus: {
          select: {
            id: true,
            name: true,
            code: true,
          },
        },
        _count: {
          select: {
            staffProfiles: true,
          },
        },
      },
    });
  }

  async findByName(tenantId: string, schoolId: string, name: string) {
    return db.department.findFirst({
      where: {
        tenantId,
        schoolId,
        name,
      },
    });
  }

  async findByNameInsensitive(tenantId: string, schoolId: string, name: string) {
    return db.department.findFirst({
      where: {
        tenantId,
        schoolId,
        name: {
          equals: name,
          mode: "insensitive",
        },
      },
    });
  }

  async findByNameAndScope(tenantId: string, schoolId: string, name: string, campusId?: string | null) {
    return db.department.findFirst({
      where: {
        tenantId,
        schoolId,
        campusId: campusId ? campusId : null,
        name: {
          equals: name,
          mode: "insensitive",
        },
      },
    });
  }

  async create(data: {
    tenantId: string;
    schoolId: string;
    campusId?: string | null;
    name: string;
    code?: string | null;
    description?: string | null;
    status?: DepartmentStatus;
  }) {
    return db.department.create({
      data: {
        tenantId: data.tenantId,
        schoolId: data.schoolId,
        campusId: data.campusId || null,
        name: data.name,
        code: data.code || null,
        description: data.description || null,
        status: data.status || DepartmentStatus.ACTIVE,
      },
      include: {
        campus: {
          select: {
            id: true,
            name: true,
            code: true,
          },
        },
        _count: {
          select: {
            staffProfiles: true,
          },
        },
      },
    });
  }

  async update(
    id: string,
    data: {
      name?: string;
      code?: string | null;
      description?: string | null;
      campusId?: string | null;
      status?: DepartmentStatus;
    },
  ) {
    return db.department.update({
      where: { id },
      data: {
        ...(data.name !== undefined && { name: data.name }),
        ...(data.code !== undefined && { code: data.code }),
        ...(data.description !== undefined && { description: data.description }),
        ...(data.campusId !== undefined && { campusId: data.campusId || null }),
        ...(data.status !== undefined && { status: data.status }),
      },
      include: {
        campus: {
          select: {
            id: true,
            name: true,
            code: true,
          },
        },
        _count: {
          select: {
            staffProfiles: true,
          },
        },
      },
    });
  }

  async transaction<T>(fn: (tx: any) => Promise<T>): Promise<T> {
    return db.$transaction(fn);
  }
}
