import { Injectable } from "@nestjs/common";
import { PrismaClient, SubjectGroupStatus } from "@schoolos/database";

@Injectable()
export class SubjectGroupRepository {
  private db: PrismaClient;

  constructor() {
    this.db = new PrismaClient();
  }

  get client(): PrismaClient {
    return this.db;
  }

  async findAll(tenantId: string, schoolId: string, options?: { status?: string; search?: string }) {
    const where: any = { tenantId, schoolId };

    if (options?.status && options.status !== "ALL") {
      where.status = options.status as SubjectGroupStatus;
    }

    if (options?.search) {
      const term = options.search.trim();
      where.OR = [
        { name: { contains: term, mode: "insensitive" } },
        { code: { contains: term, mode: "insensitive" } },
      ];
    }

    return this.db.subjectGroup.findMany({
      where,
      orderBy: { name: "asc" },
      include: {
        _count: {
          select: { offerings: true },
        },
      },
    });
  }

  async findById(tenantId: string, schoolId: string, id: string) {
    return this.db.subjectGroup.findFirst({
      where: { id, tenantId, schoolId },
      include: {
        _count: {
          select: { offerings: true },
        },
      },
    });
  }

  async findByNormalizedName(tenantId: string, schoolId: string, normalizedName: string) {
    return this.db.subjectGroup.findFirst({
      where: { tenantId, schoolId, normalizedName },
    });
  }

  async findByNormalizedCode(tenantId: string, schoolId: string, normalizedCode: string) {
    return this.db.subjectGroup.findFirst({
      where: { tenantId, schoolId, normalizedCode },
    });
  }

  async create(data: {
    tenantId: string;
    schoolId: string;
    name: string;
    normalizedName: string;
    code: string;
    normalizedCode: string;
    description?: string;
  }) {
    return this.db.subjectGroup.create({
      data: {
        ...data,
        status: SubjectGroupStatus.ACTIVE,
      },
    });
  }

  async update(
    tenantId: string,
    schoolId: string,
    id: string,
    data: {
      name?: string;
      normalizedName?: string;
      code?: string;
      normalizedCode?: string;
      description?: string;
      status?: SubjectGroupStatus;
    }
  ) {
    return this.db.subjectGroup.update({
      where: { id },
      data,
    });
  }
}
