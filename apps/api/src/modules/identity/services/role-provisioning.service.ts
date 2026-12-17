import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from "@nestjs/common";
import { AuditAction, db, MembershipStatus, PlatformRole } from "@schoolos/database";
import { extractRolesForSchool } from "../../common/auth/role-resolution.helper.js";

export type CanonicalOperationalRoleCode = "TEACHER" | "BURSAR" | "ACCOUNTANT";

export interface CanonicalOperationalRoleDefinition {
  code: CanonicalOperationalRoleCode;
  name: string;
  description: string;
  authorizationModel: "ROLE_CODE_AND_MAKER_CHECKER" | "ROLE_CODE";
  makerCheckerNotes: string;
  /**
   * Verified against `db.permission`: SchoolOS currently defines only `portal:student_access:*`
   * in the Permission catalogue (0 `finance:*` rows). Finance endpoints enforce `Role.code` + Maker-Checker.
   */
  permissionCodes: readonly string[];
}

export const CANONICAL_OPERATIONAL_ROLES: Record<
  CanonicalOperationalRoleCode,
  CanonicalOperationalRoleDefinition
> = {
  TEACHER: {
    code: "TEACHER",
    name: "Teacher",
    description: "Faculty Member & Subject Instructor",
    authorizationModel: "ROLE_CODE",
    makerCheckerNotes: "Academic & classroom operational scope; no Finance or admin approval authority.",
    permissionCodes: [],
  },
  BURSAR: {
    code: "BURSAR",
    name: "Bursar",
    description: "Finance & Billing Operations",
    authorizationModel: "ROLE_CODE_AND_MAKER_CHECKER",
    makerCheckerNotes:
      "Authorized for Finance billing/payments/receipts and refund initiation (Maker); blocked from refund approval/rejection (Checker).",
    permissionCodes: [],
  },
  ACCOUNTANT: {
    code: "ACCOUNTANT",
    name: "Accountant",
    description: "General Ledger & Financial Reporting",
    authorizationModel: "ROLE_CODE_AND_MAKER_CHECKER",
    makerCheckerNotes:
      "Authorized for Finance ledger/reporting and refund initiation (Maker); blocked from refund approval/rejection (Checker).",
    permissionCodes: [],
  },
};

export const PRIVILEGED_SYSTEM_ROLES = [
  "SCHOOL_ADMIN",
  "TENANT_ADMIN",
  "SUPER_ADMIN",
] as const;

export const ALLOWED_PROVISIONABLE_OPERATIONAL_ROLES: readonly CanonicalOperationalRoleCode[] = [
  "TEACHER",
  "BURSAR",
  "ACCOUNTANT",
];

export interface RoleProvisioningAuditEvent {
  eventType: "ROLE_PROVISIONED";
  actorUserId: string;
  tenantId: string;
  schoolId: string;
  roleCode: CanonicalOperationalRoleCode;
  permissionLinks: readonly string[];
  timestamp: string;
  outcome: "PROVISIONED" | "ALREADY_PROVISIONED" | "CONFLICT" | "REJECTED";
  reason?: string;
  ipAddress?: string;
  userAgent?: string;
}

export function validateProvisionableRoleCode(roleCode: unknown): CanonicalOperationalRoleCode {
  if (typeof roleCode !== "string" || !roleCode.trim()) {
    throw new BadRequestException("A valid canonical operational roleCode is required.");
  }
  const normalized = roleCode.trim().toUpperCase();
  if ((PRIVILEGED_SYSTEM_ROLES as readonly string[]).includes(normalized)) {
    throw new ForbiddenException(
      `Privileged role '${normalized}' cannot be provisioned through operational role provisioning.`
    );
  }
  if (!(ALLOWED_PROVISIONABLE_OPERATIONAL_ROLES as readonly string[]).includes(normalized)) {
    throw new BadRequestException(
      `Unsupported role '${normalized}'. Approved operational roles: ${ALLOWED_PROVISIONABLE_OPERATIONAL_ROLES.join(", ")}.`
    );
  }
  return normalized as CanonicalOperationalRoleCode;
}

@Injectable()
export class RoleProvisioningService {
  private readonly logger = new Logger(RoleProvisioningService.name);

  /**
   * Authorizes role-provisioning access strictly for school-wide SCHOOL_ADMIN, TENANT_ADMIN, or SUPER_ADMIN.
   * Rejects campus-restricted admins, operational roles (BURSAR/ACCOUNTANT/TEACHER), and cross-tenant callers.
   */
  async authorizeRoleProvisioningAccess(userId: string, schoolId: string) {
    if (!userId || typeof userId !== "string" || !userId.trim()) {
      throw new ForbiddenException("Authenticated user identity is required.");
    }
    if (!schoolId || !schoolId.trim()) {
      throw new BadRequestException("schoolId is required");
    }

    const school = await db.school.findUnique({
      where: { id: schoolId },
      select: { id: true, tenantId: true, name: true, code: true },
    });
    if (!school) {
      throw new NotFoundException(`School ${schoolId} not found.`);
    }

    const user = await db.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        platformRole: true,
        isActive: true,
        tenantMemberships: {
          where: { tenantId: school.tenantId, status: MembershipStatus.ACTIVE },
        include: {
          roleAssignments: { include: { role: { select: { code: true } } } },
        },
        },
        schoolAccess: {
          where: { tenantId: school.tenantId, schoolId, status: MembershipStatus.ACTIVE },
          select: { campusId: true },
        },
      },
    });

    if (!user || !user.isActive) {
      throw new ForbiddenException("Active user account required.");
    }

    if (user.platformRole === PlatformRole.SUPER_ADMIN) {
      return {
        userId,
        tenantId: school.tenantId,
        schoolId: school.id,
        schoolName: school.name,
        roleCodes: ["SUPER_ADMIN"],
        isCampusRestricted: false,
      };
    }

    const membership = user.tenantMemberships?.[0];
    if (!membership) {
      throw new ForbiddenException("Access denied: user does not belong to this school's tenant.");
    }

    const roleCodes = extractRolesForSchool(membership.roleAssignments || [], schoolId, school.tenantId);

    const hasAdminAuthority = roleCodes.some(
      (c) => c === "TENANT_ADMIN" || c === "SCHOOL_ADMIN"
    );
    if (!hasAdminAuthority) {
      throw new ForbiddenException(
        "Only authorized SCHOOL_ADMIN, TENANT_ADMIN, or SUPER_ADMIN users may provision operational roles."
      );
    }

    const isTenantAdmin = roleCodes.includes("TENANT_ADMIN");
    const schoolAccesses = user.schoolAccess || [];
    if (!isTenantAdmin && schoolAccesses.length === 0) {
      throw new ForbiddenException("Access denied: user lacks active access to this school.");
    }

    const isCampusRestricted =
      !isTenantAdmin &&
      schoolAccesses.length > 0 &&
      schoolAccesses.every((sa: any) => sa.campusId !== null);

    if (isCampusRestricted) {
      throw new ForbiddenException(
        "Campus-restricted administrators cannot provision school-wide operational roles."
      );
    }

    return {
      userId,
      tenantId: school.tenantId,
      schoolId: school.id,
      schoolName: school.name,
      roleCodes,
      isCampusRestricted: false,
    };
  }

  async getOperationalRoleStatus(userId: string, schoolId: string) {
    const auth = await this.authorizeRoleProvisioningAccess(userId, schoolId);

    const existingRoles = await db.role.findMany({
      where: {
        tenantId: auth.tenantId,
        code: { in: [...ALLOWED_PROVISIONABLE_OPERATIONAL_ROLES] },
      },
      include: {
        rolePermissions: {
          include: { permission: { select: { code: true } } },
        },
      },
    });

    const byCode = new Map(existingRoles.map((r: any) => [r.code, r]));

    const roles = ALLOWED_PROVISIONABLE_OPERATIONAL_ROLES.map((code) => {
      const def = CANONICAL_OPERATIONAL_ROLES[code];
      const existing: any = byCode.get(code);
      const provisioned = Boolean(existing);
      const isSystem = Boolean(existing?.isSystem);
      const conflict = provisioned && !isSystem;

      return {
        code: def.code,
        name: existing?.name || def.name,
        description: existing?.description || def.description,
        provisioned,
        isSystem,
        conflict,
        availableForStaffActivation: provisioned && isSystem,
        authorizationModel: def.authorizationModel,
        makerCheckerNotes: def.makerCheckerNotes,
        permissionCodes: (existing?.rolePermissions || []).map((rp: any) => rp.permission?.code).filter(Boolean),
      };
    });

    return {
      tenantId: auth.tenantId,
      schoolId: auth.schoolId,
      schoolName: auth.schoolName,
      permissionCatalogueNotice:
        "SchoolOS Finance APIs enforce Role.code + Maker-Checker governance; no granular finance:* rows exist in the global Permission catalogue.",
      roles,
    };
  }

  async provisionOperationalRoles(
    userId: string,
    schoolId: string,
    roleCodes: string[],
    meta?: { ip?: string; userAgent?: string }
  ) {
    if (!Array.isArray(roleCodes) || roleCodes.length === 0) {
      throw new BadRequestException("At least one operational roleCode must be provided.");
    }

    const auth = await this.authorizeRoleProvisioningAccess(userId, schoolId);

    let validatedCodes: CanonicalOperationalRoleCode[];
    try {
      validatedCodes = Array.from(new Set(roleCodes.map(validateProvisionableRoleCode)));
    } catch (err: any) {
      await this.persistRejectedAuditSafe({
        actorUserId: userId,
        tenantId: auth.tenantId,
        schoolId: auth.schoolId,
        roleCode: String(roleCodes[0] || "UNKNOWN"),
        permissionLinks: [],
        outcome: "REJECTED",
        reason: err?.message || "Rejected operational role provisioning request",
        ipAddress: meta?.ip,
        userAgent: meta?.userAgent,
      });
      throw err;
    }

    const results: Array<{
      roleCode: CanonicalOperationalRoleCode;
      outcome: "PROVISIONED" | "ALREADY_PROVISIONED";
      roleId: string;
      permissionLinks: readonly string[];
    }> = [];

    const auditEvents: RoleProvisioningAuditEvent[] = [];
    let conflictDetails: { code: CanonicalOperationalRoleCode; permissionLinks: readonly string[]; message: string } | null = null;

    await db.$transaction(async (tx: any) => {
      for (const code of validatedCodes) {
        const def = CANONICAL_OPERATIONAL_ROLES[code];
        const existing = await tx.role.findFirst({
          where: { tenantId: auth.tenantId, code },
        });

        if (existing) {
          if (!existing.isSystem) {
            conflictDetails = {
              code,
              permissionLinks: def.permissionCodes,
              message: `Custom non-system role '${code}' already exists in this tenant and will not be overwritten.`,
            };
            throw new ConflictException(conflictDetails.message);
          }

          await tx.securityAuditLog.create({
            data: {
              userId,
              tenantId: auth.tenantId,
              action: AuditAction.ROLE_PROVISIONED,
              resource: `tenant.role.${code}`,
              ipAddress: meta?.ip,
              userAgent: meta?.userAgent,
              metadata: {
                schoolId: auth.schoolId,
                roleCode: code,
                roleId: existing.id,
                permissionLinks: [...def.permissionCodes],
                outcome: "ALREADY_PROVISIONED",
              },
            },
          });

          const event: RoleProvisioningAuditEvent = {
            eventType: "ROLE_PROVISIONED",
            actorUserId: userId,
            tenantId: auth.tenantId,
            schoolId: auth.schoolId,
            roleCode: code,
            permissionLinks: def.permissionCodes,
            timestamp: new Date().toISOString(),
            outcome: "ALREADY_PROVISIONED",
            ipAddress: meta?.ip,
            userAgent: meta?.userAgent,
          };
          auditEvents.push(event);
          results.push({
            roleCode: code,
            outcome: "ALREADY_PROVISIONED",
            roleId: existing.id,
            permissionLinks: def.permissionCodes,
          });
          continue;
        }

        const created = await tx.role.create({
          data: {
            tenantId: auth.tenantId,
            code: def.code,
            name: def.name,
            description: def.description,
            isSystem: true,
          },
        });

        await tx.securityAuditLog.create({
          data: {
            userId,
            tenantId: auth.tenantId,
            action: AuditAction.ROLE_PROVISIONED,
            resource: `tenant.role.${code}`,
            ipAddress: meta?.ip,
            userAgent: meta?.userAgent,
            metadata: {
              schoolId: auth.schoolId,
              roleCode: code,
              roleId: created.id,
              permissionLinks: [...def.permissionCodes],
              outcome: "PROVISIONED",
            },
          },
        });

        const event: RoleProvisioningAuditEvent = {
          eventType: "ROLE_PROVISIONED",
          actorUserId: userId,
          tenantId: auth.tenantId,
          schoolId: auth.schoolId,
          roleCode: code,
          permissionLinks: def.permissionCodes,
          timestamp: new Date().toISOString(),
          outcome: "PROVISIONED",
          ipAddress: meta?.ip,
          userAgent: meta?.userAgent,
        };
        auditEvents.push(event);
        results.push({
          roleCode: code,
          outcome: "PROVISIONED",
          roleId: created.id,
          permissionLinks: def.permissionCodes,
        });
      }
    }).catch(async (err: any) => {
      if (conflictDetails) {
        await this.persistRejectedAuditSafe({
          actorUserId: userId,
          tenantId: auth.tenantId,
          schoolId: auth.schoolId,
          roleCode: conflictDetails.code,
          permissionLinks: conflictDetails.permissionLinks,
          outcome: "CONFLICT",
          reason: conflictDetails.message,
          ipAddress: meta?.ip,
          userAgent: meta?.userAgent,
        });
      }
      throw err;
    });

    for (const evt of auditEvents) {
      this.emitAuditEvent(evt);
    }

    return {
      tenantId: auth.tenantId,
      schoolId: auth.schoolId,
      results,
      auditEvents,
    };
  }

  protected async persistRejectedAuditSafe(params: {
    actorUserId: string;
    tenantId: string;
    schoolId: string;
    roleCode: string;
    permissionLinks: readonly string[];
    outcome: "CONFLICT" | "REJECTED";
    reason: string;
    ipAddress?: string;
    userAgent?: string;
  }) {
    try {
      await db.securityAuditLog.create({
        data: {
          userId: params.actorUserId,
          tenantId: params.tenantId,
          action: AuditAction.ROLE_PROVISIONED,
          resource: `tenant.role.${params.roleCode}`,
          ipAddress: params.ipAddress,
          userAgent: params.userAgent,
          metadata: {
            schoolId: params.schoolId,
            roleCode: params.roleCode,
            roleId: null,
            permissionLinks: [...params.permissionLinks],
            outcome: params.outcome,
            reason: params.reason,
          },
        },
      });
    } catch (auditErr: any) {
      // Never conceal or replace the original authorization/provisioning error
      this.logger.error(
        `Failed to persist ${params.outcome} ROLE_PROVISIONED audit record: ${auditErr?.message || auditErr}`
      );
    }
  }

  protected emitAuditEvent(event: RoleProvisioningAuditEvent) {
    this.logger.log(JSON.stringify(event));
  }
}
