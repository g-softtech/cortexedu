import { BadRequestException } from "@nestjs/common";
import { db } from "@schoolos/database";

export interface RoleAssignmentLike {
  schoolId?: string | null;
  school?: { tenantId?: string | null } | null;
  role: { code: string; name?: string };
}

/**
 * Resolves effective role codes for a specific school within a tenant membership.
 * - TENANT_ADMIN is valid ONLY when schoolId is null (tenant-wide).
 * - All school-level roles are valid ONLY when ra.schoolId === schoolId.
 * - Legacy NULL schoolId on non-TENANT_ADMIN roles is NEVER granted.
 */
export function extractRolesForSchool(
  roleAssignments: RoleAssignmentLike[] | undefined | null,
  schoolId: string | null | undefined,
  membershipTenantId?: string
): string[] {
  if (!roleAssignments || roleAssignments.length === 0) {
    return [];
  }

  const codes: string[] = [];
  for (const ra of roleAssignments) {
    const code = ra.role?.code;
    if (!code) continue;

    if (code === "TENANT_ADMIN") {
      if (ra.schoolId == null) {
        codes.push(code);
      }
      continue;
    }

    if (!schoolId || ra.schoolId !== schoolId) {
      continue;
    }

    if (membershipTenantId && ra.school?.tenantId && ra.school.tenantId !== membershipTenantId) {
      continue;
    }

    codes.push(code);
  }

  return Array.from(new Set(codes));
}

/**
 * Checks if a membership holds a valid tenant-wide TENANT_ADMIN assignment (schoolId must be null).
 */
export function isTenantAdminAssignment(
  roleAssignments: RoleAssignmentLike[] | undefined | null
): boolean {
  if (!roleAssignments) return false;
  return roleAssignments.some((ra) => ra.role?.code === "TENANT_ADMIN" && ra.schoolId == null);
}

/**
 * Enforces the MemberRoleAssignment scope invariant on write paths:
 * - TENANT_ADMIN must have schoolId = null.
 * - Any school-level role must have a non-null schoolId belonging to the membership's tenant.
 */
export async function assertValidMemberRoleScope(params: {
  membershipId: string;
  roleCode: string;
  schoolId?: string | null;
  tx?: any;
}) {
  const client = params.tx || db;
  const normalizedSchoolId = params.schoolId ? params.schoolId.trim() : null;

  const membership = await client.tenantMembership.findUnique({
    where: { id: params.membershipId },
    select: { id: true, tenantId: true },
  });
  if (!membership) {
    throw new BadRequestException("Target tenant membership not found.");
  }

  if (params.roleCode === "TENANT_ADMIN") {
    if (normalizedSchoolId !== null) {
      throw new BadRequestException("TENANT_ADMIN role assignment must be tenant-wide (schoolId must be null).");
    }
    return { tenantId: membership.tenantId, schoolId: null as string | null };
  }

  if (!normalizedSchoolId) {
    throw new BadRequestException(
      `School-level role '${params.roleCode}' requires a valid schoolId.`
    );
  }

  const school = await client.school.findFirst({
    where: { id: normalizedSchoolId, tenantId: membership.tenantId },
    select: { id: true, tenantId: true },
  });
  if (!school) {
    throw new BadRequestException(
      `School '${normalizedSchoolId}' does not exist or does not belong to the membership's tenant.`
    );
  }

  return { tenantId: membership.tenantId, schoolId: school.id };
}

/**
 * Idempotently assigns a role to a TenantMembership after enforcing the scope invariant.
 */
export async function assignMemberRole(params: {
  membershipId: string;
  roleId: string;
  roleCode: string;
  schoolId?: string | null;
  tx?: any;
}) {
  const client = params.tx || db;
  const { schoolId } = await assertValidMemberRoleScope({
    membershipId: params.membershipId,
    roleCode: params.roleCode,
    schoolId: params.schoolId,
    tx: client,
  });

  const existing = await client.memberRoleAssignment.findFirst({
    where: {
      membershipId: params.membershipId,
      roleId: params.roleId,
      schoolId,
    },
  });
  if (existing) {
    return existing;
  }

  try {
    return await client.memberRoleAssignment.create({
      data: {
        membershipId: params.membershipId,
        roleId: params.roleId,
        schoolId,
      },
    });
  } catch (err: any) {
    if (err?.code === "P2002") {
      const raced = await client.memberRoleAssignment.findFirst({
        where: {
          membershipId: params.membershipId,
          roleId: params.roleId,
          schoolId,
        },
      });
      if (raced) return raced;
    }
    throw err;
  }
}
