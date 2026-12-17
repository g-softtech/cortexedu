import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
  ConflictException,
} from "@nestjs/common";
import { extractRolesForSchool } from "../../common/auth/role-resolution.helper.js";
import { db, PlatformRole, SubjectStatus, DepartmentStatus } from "@schoolos/database";
import { SubjectRepository } from "../repositories/subject.repository.js";
import {
  CreateSubjectDto,
  UpdateSubjectDto,
  SubjectQueryDto,
} from "../dto/subject.dto.js";

@Injectable()
export class SubjectService {
  constructor(private readonly subjectRepo: SubjectRepository) {}

  /**
   * Authorize caller access to target school and derive tenant context.
   * Enforces SUPER_ADMIN, TENANT_ADMIN, and SCHOOL_ADMIN.
   * Strictly denies TEACHER and non-administrative roles (403 Forbidden).
   */
  async authorizeSubjectAccess(userId: string, schoolId: string) {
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

    const roles = extractRolesForSchool(membership.roleAssignments, schoolId, school.tenantId);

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
      throw new ForbiddenException("Teachers lack administrative authority for subject curriculum management");
    }

    if (!roles.includes("SCHOOL_ADMIN")) {
      throw new ForbiddenException("User lacks required administrative authority for subject curriculum management");
    }

    return {
      tenantId: school.tenantId,
      school,
      role: "SCHOOL_ADMIN",
    };
  }

  /**
   * Deterministic Name Normalization:
   * Trim leading/trailing whitespace, collapse internal whitespace, uppercase normalized version.
   */
  private normalizeName(raw: string): { display: string; normalized: string } {
    const trimmed = (raw || "").trim();
    const collapsed = trimmed.replace(/\s+/g, " ");
    return {
      display: collapsed,
      normalized: collapsed.toUpperCase(),
    };
  }

  /**
   * Deterministic Code Normalization:
   * Trim whitespace, remove all internal whitespace, uppercase canonical version.
   */
  private normalizeCode(raw: string): { display: string; normalized: string } {
    const trimmed = (raw || "").trim();
    const canonical = trimmed.replace(/\s+/g, "").toUpperCase();
    return {
      display: canonical,
      normalized: canonical,
    };
  }

  /**
   * Create Subject
   */
  async createSubject(userId: string, schoolId: string, dto: CreateSubjectDto) {
    const auth = await this.authorizeSubjectAccess(userId, schoolId);

    const { display: displayName, normalized: normalizedName } = this.normalizeName(dto.name);
    if (!displayName) {
      throw new BadRequestException("Subject name cannot be empty");
    }

    const { display: displayCode, normalized: normalizedCode } = this.normalizeCode(dto.code);
    if (!displayCode) {
      throw new BadRequestException("Subject code cannot be empty");
    }

    // Validate Department if provided
    let assignedDepartmentId: string | null = null;
    if (dto.departmentId) {
      const department = await db.department.findFirst({
        where: {
          id: dto.departmentId,
          schoolId,
          tenantId: auth.tenantId,
        },
      });

      if (!department) {
        throw new NotFoundException("Department not found in this school");
      }

      if (department.status === DepartmentStatus.ARCHIVED) {
        throw new BadRequestException("Cannot assign an archived department to a subject");
      }

      assignedDepartmentId = department.id;
    }

    // Pre-check duplicate name or code within tenant & school
    const existingByName = await this.subjectRepo.findByNormalizedName(
      auth.tenantId,
      schoolId,
      normalizedName,
    );
    if (existingByName) {
      throw new ConflictException("A subject with this name already exists in this school");
    }

    const existingByCode = await this.subjectRepo.findByNormalizedCode(
      auth.tenantId,
      schoolId,
      normalizedCode,
    );
    if (existingByCode) {
      throw new ConflictException("A subject with this code already exists in this school");
    }

    try {
      return await this.subjectRepo.create({
        tenantId: auth.tenantId,
        schoolId,
        name: displayName,
        normalizedName,
        code: displayCode,
        normalizedCode,
        description: dto.description ? dto.description.trim() : null,
        departmentId: assignedDepartmentId,
        status: SubjectStatus.ACTIVE,
      });
    } catch (err: any) {
      if (err.code === "P2002") {
        const target = err.meta?.target || [];
        if (target.includes("normalizedName") || target.includes("normalized_name")) {
          throw new ConflictException("A subject with this name already exists in this school");
        }
        if (target.includes("normalizedCode") || target.includes("normalized_code")) {
          throw new ConflictException("A subject with this code already exists in this school");
        }
        throw new ConflictException("A subject with this name or code already exists in this school");
      }
      throw err;
    }
  }

  /**
   * List / Search Subjects with pagination and status/department filtering
   */
  async getSubjects(userId: string, schoolId: string, query: SubjectQueryDto) {
    const auth = await this.authorizeSubjectAccess(userId, schoolId);

    const page = Math.max(1, query.page || 1);
    const limit = Math.min(100, Math.max(1, query.limit || 50));
    const skip = (page - 1) * limit;

    const { total, items } = await this.subjectRepo.findMany({
      tenantId: auth.tenantId,
      schoolId,
      status: query.status,
      departmentId: query.departmentId,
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
   * Retrieve Subject by ID
   */
  async getSubjectById(userId: string, schoolId: string, subjectId: string) {
    await this.authorizeSubjectAccess(userId, schoolId);

    const subject = await this.subjectRepo.findById(schoolId, subjectId);
    if (!subject) {
      throw new NotFoundException("Subject not found");
    }

    return subject;
  }

  /**
   * Update Subject
   */
  async updateSubject(
    userId: string,
    schoolId: string,
    subjectId: string,
    dto: UpdateSubjectDto,
  ) {
    const auth = await this.authorizeSubjectAccess(userId, schoolId);

    const subject = await this.subjectRepo.findById(schoolId, subjectId);
    if (!subject) {
      throw new NotFoundException("Subject not found");
    }

    let updatedName: string | undefined = undefined;
    let updatedNormalizedName: string | undefined = undefined;
    if (dto.name !== undefined) {
      const { display, normalized } = this.normalizeName(dto.name);
      if (!display) {
        throw new BadRequestException("Subject name cannot be empty");
      }
      updatedName = display;
      updatedNormalizedName = normalized;

      if (normalized !== subject.normalizedName) {
        const existing = await this.subjectRepo.findByNormalizedName(
          auth.tenantId,
          schoolId,
          normalized,
        );
        if (existing && existing.id !== subject.id) {
          throw new ConflictException("A subject with this name already exists in this school");
        }
      }
    }

    let updatedCode: string | undefined = undefined;
    let updatedNormalizedCode: string | undefined = undefined;
    if (dto.code !== undefined) {
      const { display, normalized } = this.normalizeCode(dto.code);
      if (!display) {
        throw new BadRequestException("Subject code cannot be empty");
      }
      updatedCode = display;
      updatedNormalizedCode = normalized;

      if (normalized !== subject.normalizedCode) {
        const existing = await this.subjectRepo.findByNormalizedCode(
          auth.tenantId,
          schoolId,
          normalized,
        );
        if (existing && existing.id !== subject.id) {
          throw new ConflictException("A subject with this code already exists in this school");
        }
      }
    }

    let updatedDepartmentId: string | null | undefined = undefined;
    if (dto.departmentId !== undefined) {
      if (dto.departmentId === null || dto.departmentId === "") {
        // Explicitly clear department
        updatedDepartmentId = null;
      } else {
        // Assign new department
        const department = await db.department.findFirst({
          where: {
            id: dto.departmentId,
            schoolId,
            tenantId: auth.tenantId,
          },
        });

        if (!department) {
          throw new NotFoundException("Department not found in this school");
        }

        // Only enforce active check if changing department or assigning new one
        if (department.id !== subject.departmentId && department.status === DepartmentStatus.ARCHIVED) {
          throw new BadRequestException("Cannot assign an archived department to a subject");
        }

        updatedDepartmentId = department.id;
      }
    }

    try {
      return await this.subjectRepo.update(subjectId, {
        ...(updatedName !== undefined && { name: updatedName, normalizedName: updatedNormalizedName }),
        ...(updatedCode !== undefined && { code: updatedCode, normalizedCode: updatedNormalizedCode }),
        ...(dto.description !== undefined && {
          description: dto.description ? dto.description.trim() : null,
        }),
        ...(updatedDepartmentId !== undefined && { departmentId: updatedDepartmentId }),
      });
    } catch (err: any) {
      if (err.code === "P2002") {
        const target = err.meta?.target || [];
        if (target.includes("normalizedName") || target.includes("normalized_name")) {
          throw new ConflictException("A subject with this name already exists in this school");
        }
        if (target.includes("normalizedCode") || target.includes("normalized_code")) {
          throw new ConflictException("A subject with this code already exists in this school");
        }
        throw new ConflictException("A subject with this name or code already exists in this school");
      }
      throw err;
    }
  }

  /**
   * Archive Subject
   */
  async archiveSubject(userId: string, schoolId: string, subjectId: string) {
    await this.authorizeSubjectAccess(userId, schoolId);

    const subject = await this.subjectRepo.findById(schoolId, subjectId);
    if (!subject) {
      throw new NotFoundException("Subject not found");
    }

    if (subject.status === SubjectStatus.ARCHIVED) {
      throw new BadRequestException("Subject is already archived");
    }

    return this.subjectRepo.update(subjectId, {
      status: SubjectStatus.ARCHIVED,
    });
  }

  /**
   * Unarchive / Reactivate Subject
   */
  async unarchiveSubject(userId: string, schoolId: string, subjectId: string) {
    await this.authorizeSubjectAccess(userId, schoolId);

    const subject = await this.subjectRepo.findById(schoolId, subjectId);
    if (!subject) {
      throw new NotFoundException("Subject not found");
    }

    if (subject.status === SubjectStatus.ACTIVE) {
      throw new BadRequestException("Subject is already active");
    }

    return this.subjectRepo.update(subjectId, {
      status: SubjectStatus.ACTIVE,
    });
  }

  /**
   * Physical Deletion Prohibition
   * In accordance with settled owner decision, physical deletion of subjects is strictly forbidden.
   */
  async deleteSubject(userId: string, schoolId: string, subjectId: string) {
    await this.authorizeSubjectAccess(userId, schoolId);
    throw new BadRequestException(
      "Physical deletion of subjects is not permitted; archive the subject instead to preserve historical curriculum records.",
    );
  }
}
