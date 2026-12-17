import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
  ConflictException,
} from "@nestjs/common";
import { extractRolesForSchool } from "../../common/auth/role-resolution.helper.js";
import { db, PlatformRole, DepartmentStatus } from "@schoolos/database";
import { DepartmentRepository } from "../repositories/department.repository.js";
import {
  CreateDepartmentDto,
  UpdateDepartmentDto,
  DepartmentQueryDto,
} from "../dto/department.dto.js";

export interface ResolvedDepartmentAuth {
  tenantId: string;
  school: any;
  role: string;
  isCampusRestricted: boolean;
  authorizedCampusId?: string;
}

@Injectable()
export class DepartmentService {
  constructor(private readonly departmentRepo: DepartmentRepository) {}

  /**
   * Authorize caller access to target school and derive tenant context.
   * Enforces SUPER_ADMIN, TENANT_ADMIN, and SCHOOL_ADMIN.
   * Strictly denies TEACHER and non-administrative roles (403 Forbidden).
   * Checks campus-level restriction.
   */
  async authorizeDepartmentAccess(userId: string, schoolId: string): Promise<ResolvedDepartmentAuth> {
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
        isCampusRestricted: false,
      };
    }

    // Check active tenant membership
    const membership = user.tenantMemberships.find((m) => m.tenantId === school.tenantId);
    if (!membership) {
      throw new ForbiddenException("User does not belong to this organization");
    }

    const roles = extractRolesForSchool(membership.roleAssignments, schoolId, school.tenantId);

    // Tenant Admin has organization-wide access
    if (roles.includes("TENANT_ADMIN")) {
      return {
        tenantId: school.tenantId,
        school,
        role: "TENANT_ADMIN",
        isCampusRestricted: false,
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

    const isCampusRestricted = Boolean(access.campusId);
    const authorizedCampusId = access.campusId || undefined;

    return {
      tenantId: school.tenantId,
      school,
      role: "SCHOOL_ADMIN",
      isCampusRestricted,
      authorizedCampusId,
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

    let targetCampusId: string | null = null;
    if (dto.campusId) {
      if (auth.isCampusRestricted && dto.campusId !== auth.authorizedCampusId) {
        throw new ForbiddenException("Cannot create department for a campus outside your authorized jurisdiction");
      }

      const campus = await db.campus.findFirst({
        where: { id: dto.campusId, tenantId: auth.tenantId, schoolId },
      });
      if (!campus) {
        throw new BadRequestException("Referenced campus does not belong to this school");
      }
      targetCampusId = dto.campusId;
    } else {
      if (auth.isCampusRestricted) {
        throw new ForbiddenException("Campus-restricted administrators cannot create school-wide departments");
      }
    }

    // Dual-scope uniqueness check
    const existing = await this.departmentRepo.findByNameAndScope(
      auth.tenantId,
      schoolId,
      name,
      targetCampusId
    );
    if (existing) {
      throw new ConflictException(
        targetCampusId
          ? "A department with this name already exists in this campus"
          : "A school-wide department with this name already exists in this school"
      );
    }

    try {
      return await this.departmentRepo.create({
        tenantId: auth.tenantId,
        schoolId,
        campusId: targetCampusId,
        name,
        code: dto.code ? dto.code.trim() : null,
        description: dto.description ? dto.description.trim() : null,
        status: DepartmentStatus.ACTIVE,
      });
    } catch (err: any) {
      if (
        err.code === "P2002" ||
        (err.message &&
          (err.message.includes("departments_schoolwide_name_unique") ||
            err.message.includes("departments_campus_name_unique") ||
            err.message.includes("departments_tenantId_schoolId_name_key")))
      ) {
        throw new ConflictException(
          targetCampusId
            ? "A department with this name already exists in this campus"
            : "A school-wide department with this name already exists in this school"
        );
      }
      throw err;
    }
  }

  /**
   * List / Search Departments
   * Campus views return school-wide departments plus departments for the active campus.
   * Unrestricted All Campuses views return all departments across the school.
   */
  async getDepartments(userId: string, schoolId: string, query: DepartmentQueryDto) {
    const auth = await this.authorizeDepartmentAccess(userId, schoolId);

    let effectiveCampusId: string | undefined = undefined;
    if (query.campusId) {
      if (auth.isCampusRestricted && query.campusId !== auth.authorizedCampusId) {
        throw new ForbiddenException("Cannot access departments for a campus outside your authorized jurisdiction");
      }

      const campus = await db.campus.findFirst({
        where: { id: query.campusId, tenantId: auth.tenantId, schoolId },
      });
      if (!campus) {
        throw new BadRequestException("Referenced campus does not belong to this school");
      }
      effectiveCampusId = query.campusId;
    } else if (auth.isCampusRestricted) {
      effectiveCampusId = auth.authorizedCampusId;
    }

    const page = Math.max(1, query.page || 1);
    const limit = Math.min(100, Math.max(1, query.limit || 50));
    const skip = (page - 1) * limit;

    const { total, items } = await this.departmentRepo.findMany({
      tenantId: auth.tenantId,
      schoolId,
      campusId: effectiveCampusId,
      scope: query.scope,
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
    const auth = await this.authorizeDepartmentAccess(userId, schoolId);

    const dept = await this.departmentRepo.findById(schoolId, departmentId);
    if (!dept) {
      throw new NotFoundException("Department not found");
    }

    if (auth.isCampusRestricted && dept.campusId && dept.campusId !== auth.authorizedCampusId) {
      throw new ForbiddenException("Department belongs to a campus outside your authorized jurisdiction");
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

    if (auth.isCampusRestricted) {
      if (dept.campusId && dept.campusId !== auth.authorizedCampusId) {
        throw new ForbiddenException("Cannot update a department outside your authorized jurisdiction");
      }
      if (!dept.campusId) {
        throw new ForbiddenException("Campus-restricted administrators cannot modify school-wide departments");
      }
      if (dto.campusId && dto.campusId !== auth.authorizedCampusId) {
        throw new ForbiddenException("Cannot assign department to a campus outside your authorized jurisdiction");
      }
    }

    let targetCampusId: string | null = dept.campusId;
    if (dto.campusId !== undefined) {
      if (dto.campusId) {
        const campus = await db.campus.findFirst({
          where: { id: dto.campusId, tenantId: auth.tenantId, schoolId },
        });
        if (!campus) {
          throw new BadRequestException("Referenced campus does not belong to this school");
        }
        targetCampusId = dto.campusId;
      } else {
        if (auth.isCampusRestricted) {
          throw new ForbiddenException("Campus-restricted administrators cannot make a department school-wide");
        }
        targetCampusId = null;
      }
    }

    let trimmedName: string | undefined = undefined;
    if (dto.name !== undefined) {
      trimmedName = dto.name.trim();
      if (!trimmedName) {
        throw new BadRequestException("Department name cannot be empty");
      }
    }

    const checkName = trimmedName !== undefined ? trimmedName : dept.name;
    const scopeOrNameChanged =
      (trimmedName !== undefined && trimmedName.toLowerCase() !== dept.name.toLowerCase()) ||
      targetCampusId !== dept.campusId;

    if (scopeOrNameChanged) {
      const existing = await this.departmentRepo.findByNameAndScope(
        auth.tenantId,
        schoolId,
        checkName,
        targetCampusId
      );
      if (existing && existing.id !== dept.id) {
        throw new ConflictException(
          targetCampusId
            ? "A department with this name already exists in this campus"
            : "A school-wide department with this name already exists in this school"
        );
      }
    }

    try {
      return await this.departmentRepo.update(departmentId, {
        ...(trimmedName !== undefined && { name: trimmedName }),
        ...(dto.code !== undefined && { code: dto.code ? dto.code.trim() : null }),
        ...(dto.description !== undefined && { description: dto.description ? dto.description.trim() : null }),
        ...(dto.campusId !== undefined && { campusId: targetCampusId }),
      });
    } catch (err: any) {
      if (
        err.code === "P2002" ||
        (err.message &&
          (err.message.includes("departments_schoolwide_name_unique") ||
            err.message.includes("departments_campus_name_unique") ||
            err.message.includes("departments_tenantId_schoolId_name_key")))
      ) {
        throw new ConflictException(
          targetCampusId
            ? "A department with this name already exists in this campus"
            : "A school-wide department with this name already exists in this school"
        );
      }
      throw err;
    }
  }

  /**
   * Archive Department
   */
  async archiveDepartment(userId: string, schoolId: string, departmentId: string) {
    const auth = await this.authorizeDepartmentAccess(userId, schoolId);

    const dept = await this.departmentRepo.findById(schoolId, departmentId);
    if (!dept) {
      throw new NotFoundException("Department not found");
    }

    if (auth.isCampusRestricted) {
      if (!dept.campusId || dept.campusId !== auth.authorizedCampusId) {
        throw new ForbiddenException("Cannot archive a department outside your authorized jurisdiction");
      }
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
    const auth = await this.authorizeDepartmentAccess(userId, schoolId);

    const dept = await this.departmentRepo.findById(schoolId, departmentId);
    if (!dept) {
      throw new NotFoundException("Department not found");
    }

    if (auth.isCampusRestricted) {
      if (!dept.campusId || dept.campusId !== auth.authorizedCampusId) {
        throw new ForbiddenException("Cannot reactivate a department outside your authorized jurisdiction");
      }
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
