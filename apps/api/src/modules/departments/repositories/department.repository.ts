import { Injectable } from "@nestjs/common";
import { db, DepartmentStatus } from "@schoolos/database";

@Injectable()
export class DepartmentRepository {
  async findMany(filter: {
    tenantId: string;
    schoolId: string;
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

    if (filter.search && filter.search.trim()) {
      const q = filter.search.trim();
      where.OR = [
        { name: { contains: q, mode: "insensitive" } },
        { code: { contains: q, mode: "insensitive" } },
        { description: { contains: q, mode: "insensitive" } },
      ];
    }

    const [total, items] = await Promise.all([
      db.department.count({ where }),
      db.department.findMany({
        where,
        skip: filter.skip,
        take: filter.take,
        orderBy: [{ name: "asc" }, { id: "asc" }],
        include: {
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

  async create(data: {
    tenantId: string;
    schoolId: string;
    name: string;
    code?: string | null;
    description?: string | null;
    status?: DepartmentStatus;
  }) {
    return db.department.create({
      data: {
        tenantId: data.tenantId,
        schoolId: data.schoolId,
        name: data.name,
        code: data.code || null,
        description: data.description || null,
        status: data.status || DepartmentStatus.ACTIVE,
      },
      include: {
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
      status?: DepartmentStatus;
    },
  ) {
    return db.department.update({
      where: { id },
      data: {
        ...(data.name !== undefined && { name: data.name }),
        ...(data.code !== undefined && { code: data.code }),
        ...(data.description !== undefined && { description: data.description }),
        ...(data.status !== undefined && { status: data.status }),
      },
      include: {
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
