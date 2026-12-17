import {
  Injectable,
  ForbiddenException,
  NotFoundException,
  BadRequestException,
  ConflictException,
  MethodNotAllowedException,
} from "@nestjs/common";
import { extractRolesForSchool } from "../../common/auth/role-resolution.helper.js";
import { PlatformRole, SubjectGroupStatus } from "@schoolos/database";
import { SubjectGroupRepository } from "../repositories/subject-group.repository.js";
import {
  CreateSubjectGroupDto,
  UpdateSubjectGroupDto,
  SubjectGroupQueryDto,
} from "../dto/subject-group.dto.js";

export interface ResolvedContext {
  tenantId: string;
  school: any;
  isCampusRestricted: boolean;
  authorizedCampusId: string | null;
  role: string;
}

@Injectable()
export class SubjectGroupService {
  constructor(private readonly repo: SubjectGroupRepository) {}

  async resolveContext(
    userId: string,
    schoolId: string,
    requireAdmin: boolean = true
  ): Promise<ResolvedContext> {
    const user = await this.repo.client.user.findUnique({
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

    const school = await this.repo.client.school.findUnique({
      where: { id: schoolId },
      include: { campuses: true },
    });
    if (!school) {
      throw new NotFoundException("School not found");
    }

    // Platform Super Admin
    if (user.platformRole === PlatformRole.SUPER_ADMIN) {
      return {
        tenantId: school.tenantId,
        school,
        isCampusRestricted: false,
        authorizedCampusId: null,
        role: "SUPER_ADMIN",
      };
    }

    // Tenant Membership check
    const membership = user.tenantMemberships.find((m) => m.tenantId === school.tenantId);
    if (!membership) {
      throw new ForbiddenException("User does not belong to this organization");
    }

    const roles = extractRolesForSchool(membership.roleAssignments, schoolId, school.tenantId);

    // Tenant Admin
    if (roles.includes("TENANT_ADMIN")) {
      return {
        tenantId: school.tenantId,
        school,
        isCampusRestricted: false,
        authorizedCampusId: null,
        role: "TENANT_ADMIN",
      };
    }

    // School Access check
    const access = user.schoolAccess.find((sa) => sa.schoolId === schoolId);
    if (!access) {
      throw new ForbiddenException("User does not have access to this school");
    }

    const isSchoolAdmin = roles.includes("SCHOOL_ADMIN");
    const isTeacher = roles.includes("TEACHER");

    if (requireAdmin) {
      if (!isSchoolAdmin) {
        throw new ForbiddenException("Administrative privileges required for this action");
      }
      if (access.campusId !== null) {
        // Campus-restricted admins cannot manage school-wide subject groups
        throw new ForbiddenException("Campus-restricted administrators cannot manage school-wide subject groups");
      }
    }

    const isCampusRestricted = access.campusId !== null;

    return {
      tenantId: school.tenantId,
      school,
      isCampusRestricted,
      authorizedCampusId: access.campusId,
      role: isSchoolAdmin ? "SCHOOL_ADMIN" : isTeacher ? "TEACHER" : roles[0] || "USER",
    };
  }

  async getSubjectGroups(userId: string, schoolId: string, query: SubjectGroupQueryDto) {
    const auth = await this.resolveContext(userId, schoolId, false);
    return this.repo.findAll(auth.tenantId, schoolId, {
      status: query.status,
      search: query.search,
    });
  }

  async getSubjectGroupById(userId: string, schoolId: string, id: string) {
    const auth = await this.resolveContext(userId, schoolId, false);
    const group = await this.repo.findById(auth.tenantId, schoolId, id);
    if (!group) {
      throw new NotFoundException("Subject group not found");
    }
    return group;
  }

  async createSubjectGroup(userId: string, schoolId: string, dto: CreateSubjectGroupDto) {
    const auth = await this.resolveContext(userId, schoolId, true);

    const name = dto.name.trim();
    const code = dto.code.trim();
    const normalizedName = name.toUpperCase();
    const normalizedCode = code.toUpperCase();

    // Check duplicate by normalized name
    const existingName = await this.repo.findByNormalizedName(auth.tenantId, schoolId, normalizedName);
    if (existingName) {
      throw new ConflictException(
        `A subject group with the name '${name}' already exists in this school`
      );
    }

    // Check duplicate by normalized code
    const existingCode = await this.repo.findByNormalizedCode(auth.tenantId, schoolId, normalizedCode);
    if (existingCode) {
      throw new ConflictException(
        `A subject group with the code '${code}' already exists in this school`
      );
    }

    try {
      return await this.repo.create({
        tenantId: auth.tenantId,
        schoolId,
        name,
        normalizedName,
        code,
        normalizedCode,
        description: dto.description?.trim(),
      });
    } catch (err: any) {
      if (err.code === "P2002") {
        throw new ConflictException("A subject group with this name or code already exists in this school");
      }
      throw err;
    }
  }

  async updateSubjectGroup(
    userId: string,
    schoolId: string,
    id: string,
    dto: UpdateSubjectGroupDto
  ) {
    const auth = await this.resolveContext(userId, schoolId, true);

    const group = await this.repo.findById(auth.tenantId, schoolId, id);
    if (!group) {
      throw new NotFoundException("Subject group not found");
    }

    const data: any = {};

    if (dto.name !== undefined) {
      const name = dto.name.trim();
      if (!name) {
        throw new BadRequestException("Subject group name cannot be empty");
      }
      const normalizedName = name.toUpperCase();
      if (normalizedName !== group.normalizedName) {
        const existing = await this.repo.findByNormalizedName(auth.tenantId, schoolId, normalizedName);
        if (existing && existing.id !== id) {
          throw new ConflictException(`A subject group with the name '${name}' already exists in this school`);
        }
      }
      data.name = name;
      data.normalizedName = normalizedName;
    }

    if (dto.code !== undefined) {
      const code = dto.code.trim();
      if (!code) {
        throw new BadRequestException("Subject group code cannot be empty");
      }
      const normalizedCode = code.toUpperCase();
      if (normalizedCode !== group.normalizedCode) {
        const existing = await this.repo.findByNormalizedCode(auth.tenantId, schoolId, normalizedCode);
        if (existing && existing.id !== id) {
          throw new ConflictException(`A subject group with the code '${code}' already exists in this school`);
        }
      }
      data.code = code;
      data.normalizedCode = normalizedCode;
    }

    if (dto.description !== undefined) {
      data.description = dto.description?.trim() || null;
    }

    try {
      return await this.repo.update(auth.tenantId, schoolId, id, data);
    } catch (err: any) {
      if (err.code === "P2002") {
        throw new ConflictException("A subject group with this name or code already exists in this school");
      }
      throw err;
    }
  }

  async archiveSubjectGroup(userId: string, schoolId: string, id: string) {
    const auth = await this.resolveContext(userId, schoolId, true);

    const group = await this.repo.findById(auth.tenantId, schoolId, id);
    if (!group) {
      throw new NotFoundException("Subject group not found");
    }

    if (group.status === SubjectGroupStatus.ARCHIVED) {
      return group;
    }

    return this.repo.update(auth.tenantId, schoolId, id, {
      status: SubjectGroupStatus.ARCHIVED,
    });
  }

  async deleteSubjectGroup(userId: string, schoolId: string, id: string) {
    throw new MethodNotAllowedException("Physical deletion of subject groups is prohibited. Use archive instead.");
  }
}
