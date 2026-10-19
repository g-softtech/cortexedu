import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
  ConflictException,
} from "@nestjs/common";
import { db, PlatformRole, DepartmentStatus } from "@schoolos/database";
import { DepartmentRepository } from "../repositories/department.repository.js";
import {
  CreateDepartmentDto,
  UpdateDepartmentDto,
  DepartmentQueryDto,
} from "../dto/department.dto.js";

@Injectable()
export class DepartmentService {
  constructor(private readonly departmentRepo: DepartmentRepository) {}

  /**
   * Authorize caller access to target school and derive tenant context.
   * Enforces SUPER_ADMIN, TENANT_ADMIN, and SCHOOL_ADMIN.
   * Strictly denies TEACHER and non-administrative roles (403 Forbidden).
   */
  async authorizeDepartmentAccess(userId: string, schoolId: string) {
    if (!schoolId) {
      throw new BadRequestException("schoolId query parameter is required");
    }

    const user = await db.user.findUnique({
      where: { id: userId },
      include: {
        tenantMemberships: {
          where: { status: "ACTIVE" },
          include: {
            roleAssignments: {
              include: {
                role: true,
              },
            },
          },
        },
        schoolAccess: {
          where: { status: "ACTIVE" },
          include: { school: true, campus: true },
        },
      },
    });

    if (!user || user.isSuspended || !user.isActive) {
      throw new ForbiddenException("Authenticated identity not found or suspended");
    }

    const school = await db.school.findUnique({ where: { id: schoolId } });
    if (!school) {
      throw new NotFoundException("School not found");
    }

    // Platform Super Admin has unrestricted platform-wide access
    if (user.platformRole === PlatformRole.SUPER_ADMIN) {
      return {
        tenantId: school.tenantId,
        school,
        role: "SUPER_ADMIN",
      };
    }

    // Check active tenant membership
    const membership = user.tenantMemberships.find((m) => m.tenantId === school.tenantId);
    if (!membership) {
      throw new ForbiddenException("User does not belong to this organization");
    }

    const roles = membership.roleAssignments.map((ra) => ra.role.code);

    // Tenant Admin has organization-wide access
    if (roles.includes("TENANT_ADMIN")) {
      return {
        tenantId: school.tenantId,
        school,
        role: "TENANT_ADMIN",
      };
    }

    // Check active school access record
    const access = user.schoolAccess.find((a) => a.schoolId === schoolId);
    if (!access) {
      throw new ForbiddenException("User lacks authorization for this school");
    }

    // Deny teachers and any non-admin roles
    if (roles.includes("TEACHER") && !roles.includes("SCHOOL_ADMIN")) {
      throw new ForbiddenException("Teachers lack administrative authority for department management");
    }

    if (!roles.includes("SCHOOL_ADMIN")) {
      throw new ForbiddenException("User lacks required administrative authority for department management");
    }

    return {
      tenantId: school.tenantId,
      school,
      role: "SCHOOL_ADMIN",
    };
  }

  /**
   * Create Department
   */
  async createDepartment(userId: string, schoolId: string, dto: CreateDepartmentDto) {
    const auth = await this.authorizeDepartmentAccess(userId, schoolId);

    const name = dto.name.trim();
    if (!name) {
      throw new BadRequestException("Department name cannot be empty");
    }

    // Case-insensitive pre-check within school
    const existing = await this.departmentRepo.findByNameInsensitive(auth.tenantId, schoolId, name);
    if (existing) {
      throw new ConflictException("A department with this name already exists in this school");
    }

    try {
      return await this.departmentRepo.create({
        tenantId: auth.tenantId,
        schoolId,
        name,
        code: dto.code ? dto.code.trim() : null,
        description: dto.description ? dto.description.trim() : null,
        status: DepartmentStatus.ACTIVE,
      });
    } catch (err: any) {
      if (err.code === "P2002" || (err.message && err.message.includes("departments_tenantId_schoolId_name_key"))) {
        throw new ConflictException("A department with this name already exists in this school");
      }
      throw err;
    }
  }

  /**
   * List / Search Departments
   */
  async getDepartments(userId: string, schoolId: string, query: DepartmentQueryDto) {
    const auth = await this.authorizeDepartmentAccess(userId, schoolId);

    const page = Math.max(1, query.page || 1);
    const limit = Math.min(100, Math.max(1, query.limit || 50));
    const skip = (page - 1) * limit;

    const { total, items } = await this.departmentRepo.findMany({
      tenantId: auth.tenantId,
      schoolId,
      status: query.status,
      search: query.q || query.search,
      skip,
      take: limit,
    });

    return {
      items,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit) || 1,
    };
  }

  /**
   * Retrieve Department by ID
   */
  async getDepartmentById(userId: string, schoolId: string, departmentId: string) {
    await this.authorizeDepartmentAccess(userId, schoolId);

    const dept = await this.departmentRepo.findById(schoolId, departmentId);
    if (!dept) {
      throw new NotFoundException("Department not found");
    }

    return dept;
  }

  /**
   * Update Department
   */
  async updateDepartment(
    userId: string,
    schoolId: string,
    departmentId: string,
    dto: UpdateDepartmentDto,
  ) {
    const auth = await this.authorizeDepartmentAccess(userId, schoolId);

    const dept = await this.departmentRepo.findById(schoolId, departmentId);
    if (!dept) {
      throw new NotFoundException("Department not found");
    }

    let trimmedName: string | undefined = undefined;
    if (dto.name !== undefined) {
      trimmedName = dto.name.trim();
      if (!trimmedName) {
        throw new BadRequestException("Department name cannot be empty");
      }

      if (trimmedName.toLowerCase() !== dept.name.toLowerCase()) {
        const existing = await this.departmentRepo.findByNameInsensitive(auth.tenantId, schoolId, trimmedName);
        if (existing && existing.id !== dept.id) {
          throw new ConflictException("A department with this name already exists in this school");
        }
      }
    }

    try {
      return await this.departmentRepo.update(departmentId, {
        ...(trimmedName !== undefined && { name: trimmedName }),
        ...(dto.code !== undefined && { code: dto.code ? dto.code.trim() : null }),
        ...(dto.description !== undefined && { description: dto.description ? dto.description.trim() : null }),
      });
    } catch (err: any) {
      if (err.code === "P2002" || (err.message && err.message.includes("departments_tenantId_schoolId_name_key"))) {
        throw new ConflictException("A department with this name already exists in this school");
      }
      throw err;
    }
  }

  /**
   * Archive Department
   */
  async archiveDepartment(userId: string, schoolId: string, departmentId: string) {
    await this.authorizeDepartmentAccess(userId, schoolId);

    const dept = await this.departmentRepo.findById(schoolId, departmentId);
    if (!dept) {
      throw new NotFoundException("Department not found");
    }

    if (dept.status === DepartmentStatus.ARCHIVED) {
      throw new BadRequestException("Department is already archived");
    }

    return this.departmentRepo.update(departmentId, {
      status: DepartmentStatus.ARCHIVED,
    });
  }

  /**
   * Unarchive / Reactivate Department
   */
  async unarchiveDepartment(userId: string, schoolId: string, departmentId: string) {
    await this.authorizeDepartmentAccess(userId, schoolId);

    const dept = await this.departmentRepo.findById(schoolId, departmentId);
    if (!dept) {
      throw new NotFoundException("Department not found");
    }

    if (dept.status === DepartmentStatus.ACTIVE) {
      throw new BadRequestException("Department is already active");
    }

    return this.departmentRepo.update(departmentId, {
      status: DepartmentStatus.ACTIVE,
    });
  }

  /**
   * Physical Deletion Prohibition
   */
  async deleteDepartment(userId: string, schoolId: string, departmentId: string) {
    await this.authorizeDepartmentAccess(userId, schoolId);
    throw new BadRequestException("Physical deletion of departments is not permitted; archive the department instead to preserve historical records.");
  }
}
