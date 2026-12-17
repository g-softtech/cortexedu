import {
  Injectable,
  ForbiddenException,
  NotFoundException,
} from "@nestjs/common";
import { extractRolesForSchool } from "../../common/auth/role-resolution.helper.js";
import {
  db,
  PlatformRole,
  AttendanceExcusedPolicy,
} from "@schoolos/database";
import { AttendanceRepository } from "../repositories/attendance.repository.js";
import { UpdateAttendancePolicyDto } from "../dto/attendance.dto.js";

@Injectable()
export class AttendancePolicyService {
  constructor(private readonly repo: AttendanceRepository) {}

  /**
   * Authorize administrative authority for policy modifications.
   */
  async authorizeAdmin(userId: string, schoolId: string) {
    const user = await db.user.findUnique({
      where: { id: userId },
      include: {
        tenantMemberships: {
          include: {
            roleAssignments: {
              include: { role: true },
            },
          },
        },
      },
    });

    if (!user || user.isSuspended || !user.isActive) {
      throw new ForbiddenException("Authenticated identity not found or suspended.");
    }

    const school = await db.school.findUnique({ where: { id: schoolId } });
    if (!school) {
      throw new NotFoundException("School not found.");
    }

    if (user.platformRole === PlatformRole.SUPER_ADMIN) {
      return { tenantId: school.tenantId, schoolId, userId, role: "SUPER_ADMIN" };
    }

    const membership = user.tenantMemberships.find((m) => m.tenantId === school.tenantId);
    if (!membership) {
      throw new ForbiddenException("User does not belong to this organization.");
    }

    const roleCodes = extractRolesForSchool(membership.roleAssignments, schoolId, school.tenantId);
    if (roleCodes.includes("TENANT_ADMIN") || roleCodes.includes("SCHOOL_ADMIN")) {
      return { tenantId: school.tenantId, schoolId, userId, role: "ADMIN" };
    }

    throw new ForbiddenException({
      code: "ADMINISTRATIVE_AUTHORITY_REQUIRED",
      message: "Only administrators can configure school attendance policy.",
    });
  }

  /**
   * Authorize user access to view policy.
   */
  async authorizeView(userId: string, schoolId: string) {
    const user = await db.user.findUnique({
      where: { id: userId },
      include: {
        tenantMemberships: true,
        schoolAccess: true,
      },
    });

    if (!user || user.isSuspended || !user.isActive) {
      throw new ForbiddenException("Authenticated identity not found or suspended.");
    }

    const school = await db.school.findUnique({ where: { id: schoolId } });
    if (!school) {
      throw new NotFoundException("School not found.");
    }

    if (user.platformRole === PlatformRole.SUPER_ADMIN) {
      return { tenantId: school.tenantId, schoolId, userId };
    }

    const membership = user.tenantMemberships.find((m) => m.tenantId === school.tenantId);
    if (!membership) {
      throw new ForbiddenException("User does not belong to this organization.");
    }

    return { tenantId: school.tenantId, schoolId, userId };
  }

  /**
   * Get attendance policy for a school with default fallback.
   */
  async getPolicy(userId: string, schoolId: string) {
    const auth = await this.authorizeView(userId, schoolId);
    const policy = await this.repo.findSchoolPolicy(auth.tenantId, auth.schoolId);

    if (!policy) {
      return {
        schoolId,
        excusedPolicy: AttendanceExcusedPolicy.EXCLUDE_FROM_DENOMINATOR,
        isDefault: true,
      };
    }

    return {
      id: policy.id,
      schoolId: policy.schoolId,
      excusedPolicy: policy.excusedPolicy,
      isDefault: false,
      updatedAt: policy.updatedAt,
      updatedByUserId: policy.updatedByUserId,
    };
  }

  /**
   * Update attendance policy for a school.
   */
  async updatePolicy(userId: string, dto: UpdateAttendancePolicyDto) {
    const auth = await this.authorizeAdmin(userId, dto.schoolId);

    const updated = await this.repo.upsertSchoolPolicy({
      tenantId: auth.tenantId,
      schoolId: auth.schoolId,
      excusedPolicy: dto.excusedPolicy,
      updatedByUserId: auth.userId,
    });

    return {
      id: updated.id,
      schoolId: updated.schoolId,
      excusedPolicy: updated.excusedPolicy,
      isDefault: false,
      updatedAt: updated.updatedAt,
      updatedByUserId: updated.updatedByUserId,
    };
  }
}

