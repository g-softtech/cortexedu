import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
} from "@nestjs/common";
import { db, PlatformRole } from "@schoolos/database";
import { extractRolesForSchool } from "../../common/auth/role-resolution.helper.js";
import { SupportAccessService } from "../../common/auth/support-access.service.js";

export interface GradebookAuthContext {
  tenantId: string;
  schoolId: string;
  school: any;
  role: "SUPER_ADMIN" | "TENANT_ADMIN" | "SCHOOL_ADMIN" | "TEACHER" | "STUDENT" | "GUARDIAN";
  user: any;
}

@Injectable()
export class GradebookAuthService {
  constructor(private readonly supportAccessService: SupportAccessService) {}
  /**
   * Authorize caller access to target school and derive tenant context.
   * Enforces SUPER_ADMIN, TENANT_ADMIN, and SCHOOL_ADMIN.
   * Denies TEACHER and unprivileged roles from modifying administrative gradebook configurations.
   */
  async authorizeAdminAccess(userId: string, targetSchoolId?: string): Promise<GradebookAuthContext> {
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

    let schoolId = targetSchoolId;
    if (!schoolId) {
      const activeAccess = user.schoolAccess.find((a) => a.status === "ACTIVE");
      if (activeAccess?.schoolId) {
        schoolId = activeAccess.schoolId;
      } else if (user.tenantMemberships[0]?.tenantId) {
        const firstSchool = await db.school.findFirst({
          where: { tenantId: user.tenantMemberships[0].tenantId },
        });
        if (firstSchool) {
          schoolId = firstSchool.id;
        }
      }
    }

    if (!schoolId) {
      throw new BadRequestException("schoolId parameter is required");
    }

    const school = await db.school.findUnique({ where: { id: schoolId }, include: { tenant: true } });
    if (!school) {
      throw new NotFoundException("School not found");
    }

    // Platform Super Admin (requires active Support Access session)
    if (user.platformRole === PlatformRole.SUPER_ADMIN) {
      await this.supportAccessService.assertSupportReadAccess(userId, school.id, {
        resource: "gradebook",
        sensitive: true,
      });
      return {
        tenantId: school.tenantId,
        schoolId: school.id,
        school,
        role: "SUPER_ADMIN",
        user,
      };
    }

    // Check active tenant membership
    const membership = user.tenantMemberships.find((m) => m.tenantId === school.tenantId);
    if (!membership) {
      throw new ForbiddenException("User does not belong to the organization owning this school");
    }

    const roles = extractRolesForSchool(membership.roleAssignments, school.id, school.tenantId);

    // Tenant Admin
    if (roles.includes("TENANT_ADMIN")) {
      return {
        tenantId: school.tenantId,
        schoolId: school.id,
        school,
        role: "TENANT_ADMIN",
        user,
      };
    }

    // Check active school access record
    const access = user.schoolAccess.find((a) => a.schoolId === schoolId);
    if (!access) {
      throw new ForbiddenException("User lacks authorization for this school");
    }

    // Administrative authority required
    if (!roles.includes("SCHOOL_ADMIN")) {
      throw new ForbiddenException("User lacks required administrative authority for gradebook configuration");
    }

    return {
      tenantId: school.tenantId,
      schoolId: school.id,
      school,
      role: "SCHOOL_ADMIN",
      user,
    };
  }

  /**
   * Authorize caller read access to target school's gradebook components.
   * Allows SUPER_ADMIN, TENANT_ADMIN, SCHOOL_ADMIN, and active TEACHERs belonging to the school.
   */
  async authorizeReadAccess(userId: string, targetSchoolId?: string): Promise<GradebookAuthContext> {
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

    let schoolId = targetSchoolId;
    if (!schoolId) {
      const activeAccess = user.schoolAccess.find((a) => a.status === "ACTIVE");
      if (activeAccess?.schoolId) {
        schoolId = activeAccess.schoolId;
      } else if (user.tenantMemberships[0]?.tenantId) {
        const firstSchool = await db.school.findFirst({
          where: { tenantId: user.tenantMemberships[0].tenantId },
        });
        if (firstSchool) {
          schoolId = firstSchool.id;
        }
      }
    }

    if (!schoolId) {
      throw new BadRequestException("schoolId parameter is required");
    }

    const school = await db.school.findUnique({ where: { id: schoolId }, include: { tenant: true } });
    if (!school) {
      throw new NotFoundException("School not found");
    }

    // Platform Super Admin (requires active Support Access session)
    if (user.platformRole === PlatformRole.SUPER_ADMIN) {
      await this.supportAccessService.assertSupportReadAccess(userId, school.id, {
        resource: "gradebook",
        sensitive: true,
      });
      return {
        tenantId: school.tenantId,
        schoolId: school.id,
        school,
        role: "SUPER_ADMIN",
        user,
      };
    }

    // Check active tenant membership
    const membership = user.tenantMemberships.find((m) => m.tenantId === school.tenantId);
    if (!membership) {
      throw new ForbiddenException("User does not belong to the organization owning this school");
    }

    const roles = extractRolesForSchool(membership.roleAssignments, school.id, school.tenantId);

    // Tenant Admin
    if (roles.includes("TENANT_ADMIN")) {
      return {
        tenantId: school.tenantId,
        schoolId: school.id,
        school,
        role: "TENANT_ADMIN",
        user,
      };
    }

    // Check active school access record
    const access = user.schoolAccess.find((a) => a.schoolId === schoolId);
    if (!access) {
      throw new ForbiddenException("User lacks authorization for this school");
    }

    // School Admin
    if (roles.includes("SCHOOL_ADMIN")) {
      return {
        tenantId: school.tenantId,
        schoolId: school.id,
        school,
        role: "SCHOOL_ADMIN",
        user,
      };
    }

    // Teacher or active staff member in this school
    if (roles.includes("TEACHER")) {
      return {
        tenantId: school.tenantId,
        schoolId: school.id,
        school,
        role: "TEACHER",
        user,
      };
    }

    const staffProfile = await db.staffProfile.findFirst({
      where: { userId, schoolId, status: "ACTIVE" },
    });
    if (staffProfile) {
      return {
        tenantId: school.tenantId,
        schoolId: school.id,
        school,
        role: "TEACHER",
        user,
      };
    }

    // Student or Guardian in this school
    if (roles.includes("STUDENT") || roles.includes("GUARDIAN")) {
      return {
        tenantId: school.tenantId,
        schoolId: school.id,
        school,
        role: roles.includes("STUDENT") ? "STUDENT" : "GUARDIAN",
        user,
      };
    }

    throw new ForbiddenException("User lacks required authority to view gradebook configuration");
  }
}
