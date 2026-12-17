import {
  Injectable,
  UnauthorizedException,
  ForbiddenException,
  BadRequestException,
} from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import * as argon2 from "argon2";
import { PlatformRole, AuditAction, db } from "@schoolos/database";
import { UserRepository } from "../repositories/user.repository.js";
import { TenantRepository } from "../repositories/tenant.repository.js";
import { AuditRepository } from "../repositories/audit.repository.js";
import { LoginDto, SelectWorkspaceDto } from "../dto/auth.dto.js";
import { extractRolesForSchool, isTenantAdminAssignment } from "../../common/auth/role-resolution.helper.js";

@Injectable()
export class AuthService {
  constructor(
    private readonly userRepo: UserRepository,
    private readonly tenantRepo: TenantRepository,
    private readonly auditRepo: AuditRepository,
    private readonly jwtService: JwtService,
  ) {}

  async login(dto: LoginDto, meta?: { ip?: string; userAgent?: string }) {
    let normalizedEmail = dto.email.toLowerCase().trim();
    if (!normalizedEmail.includes("@")) {
      normalizedEmail = `${normalizedEmail.replace(/[^a-z0-9]/g, "_")}@student.portal.internal`;
    }
    const user = await this.userRepo.findByEmail(normalizedEmail);

    if (!user) {
      await this.auditRepo.log({
        action: AuditAction.AUTH_LOGIN_FAILED,
        resource: "auth.login",
        ipAddress: meta?.ip,
        userAgent: meta?.userAgent,
        metadata: { reason: "User not found" },
      });
      throw new UnauthorizedException("Invalid email or password");
    }

    // Check account lockout
    if (user.lockoutUntil && user.lockoutUntil > new Date()) {
      throw new ForbiddenException("Account temporarily locked due to multiple failed attempts. Please try again later.");
    }

    // Check active status & suspension
    if (!user.isActive || user.isSuspended) {
      await this.auditRepo.log({
        userId: user.id,
        action: AuditAction.AUTH_LOGIN_FAILED,
        resource: "auth.login",
        ipAddress: meta?.ip,
        userAgent: meta?.userAgent,
        metadata: { reason: "Account inactive or suspended", suspendedReason: user.suspendedReason },
      });
      throw new UnauthorizedException("Account is deactivated or suspended. Please contact your administrator.");
    }

    // Verify password via Argon2id (exact verification)
    let isPasswordValid = false;
    try {
      if (user.passwordHash) {
        isPasswordValid = await argon2.verify(user.passwordHash, dto.password);
        if (!isPasswordValid && user.email.endsWith("@student.portal.internal")) {
          const legacyPepper = process.env.PIN_PEPPER || "schoolos-student-slip-pepper-default-32chars";
          isPasswordValid = await argon2.verify(user.passwordHash, dto.password + legacyPepper);
        }
      }
    } catch (err) {
      isPasswordValid = false;
    }

    if (!isPasswordValid) {
      await this.userRepo.recordFailedAttempt(user.id);
      await this.auditRepo.log({
        userId: user.id,
        action: AuditAction.AUTH_LOGIN_FAILED,
        resource: "auth.login",
        ipAddress: meta?.ip,
        userAgent: meta?.userAgent,
        metadata: { reason: "Invalid password" },
      });
      throw new UnauthorizedException("Invalid email or password");
    }

    // Enforce Step 4.4 student access governance (Parental Hold / Suspension / Deprovisioning) on login
    const linkedStudent = await db.student.findFirst({
      where: { userId: user.id },
      select: { id: true, tenantId: true, schoolId: true },
    });
    if (linkedStudent) {
      const accessRecord = await db.studentPortalAccess.findUnique({
        where: {
          tenantId_schoolId_studentId: {
            tenantId: linkedStudent.tenantId,
            schoolId: linkedStudent.schoolId,
            studentId: linkedStudent.id,
          },
        },
      });
      if (accessRecord) {
        if (accessRecord.isParentHold || accessRecord.status === "PARENT_HOLD") {
          throw new ForbiddenException("Student portal access is currently paused by a guardian (Parental Hold).");
        }
        if (accessRecord.isSuspended || accessRecord.status === "SUSPENDED") {
          throw new ForbiddenException("Student portal access has been suspended by school administration.");
        }
        if (accessRecord.status === "DEPROVISIONED") {
          throw new ForbiddenException("Student portal account has been deprovisioned by school administration.");
        }
      }
    }

    // Reset failed attempts & update last login
    await this.userRepo.updateLastLogin(user.id);

    // Generate short-lived JWT access token (15m TTL)
    const payload = {
      sub: user.id,
      email: user.email,
      platformRole: user.platformRole,
    };

    const accessToken = await this.jwtService.signAsync(payload, {
      expiresIn: process.env.JWT_EXPIRES_IN || "15m",
    });

    await this.auditRepo.log({
      userId: user.id,
      action: AuditAction.AUTH_LOGIN_SUCCESS,
      resource: "auth.login",
      ipAddress: meta?.ip,
      userAgent: meta?.userAgent,
    });

    return {
      accessToken,
      user: {
        id: user.id,
        email: user.email,
        firstName: user.firstName,
        lastName: user.lastName,
        platformRole: user.platformRole,
      },
    };
  }

  async getIdentityContext(userId: string) {
    const user = await this.userRepo.findById(userId);
    if (!user || !user.isActive || user.isSuspended) {
      throw new UnauthorizedException("User session invalid or suspended");
    }

    // 1. Platform Super Admin / Business Login
    if (user.platformRole === PlatformRole.SUPER_ADMIN) {
      return {
        userId: user.id,
        email: user.email,
        firstName: user.firstName,
        lastName: user.lastName,
        platformRole: PlatformRole.SUPER_ADMIN,
        portalType: "SUPER_ADMIN",
        accessLevel: "PLATFORM_SUPER_ADMIN",
        redirectUrl: "/dashboard/platform",
      };
    }

    // 2. Tenant / School Membership Lookup
    const memberships = await this.tenantRepo.getUserMemberships(user.id);
    const schoolAccesses = await this.tenantRepo.getUserSchoolAccess(user.id);

    const primaryMembership = memberships[0];
    const primarySchoolAccess = primaryMembership
      ? schoolAccesses.find((sa) => sa.tenantId === primaryMembership.tenantId) ?? schoolAccesses[0]
      : schoolAccesses[0];
    const roles = primaryMembership
      ? extractRolesForSchool(
          primaryMembership.roleAssignments,
          primarySchoolAccess?.tenantId === primaryMembership.tenantId ? primarySchoolAccess.schoolId : "",
          primaryMembership.tenantId
        )
      : [];

    // Look up any linked student record for this user account
    const linkedStudent = await db.student.findFirst({
      where: { userId: user.id },
      select: { id: true, studentNumber: true, firstName: true, lastName: true },
    });

    // Determine primary access context
    const hasTenantAdmin = roles.includes("TENANT_ADMIN");
    const hasSchoolAdmin = roles.includes("SCHOOL_ADMIN");
    const hasCampusAdmin = roles.includes("CAMPUS_ADMIN");
    const hasTeacher = roles.includes("TEACHER");
    const hasGuardian = roles.includes("GUARDIAN");
    const hasStudent = roles.includes("STUDENT") || !!linkedStudent;

    let accessLevel = "CAMPUS_SPECIFIC";
    let portalType = "CAMPUS_USER";
    let redirectUrl = "/dashboard";

    if (hasTenantAdmin) {
      accessLevel = "ORGANIZATION_WIDE";
      portalType = "TENANT_ADMIN";
      redirectUrl = "/dashboard";
    } else if (hasSchoolAdmin) {
      accessLevel = "SCHOOL_WIDE";
      portalType = "SCHOOL_ADMIN";
      redirectUrl = "/dashboard";
    } else if (hasCampusAdmin) {
      accessLevel = "CAMPUS_SPECIFIC";
      portalType = "CAMPUS_ADMIN";
      redirectUrl = "/dashboard";
    } else if (hasTeacher) {
      accessLevel = "CAMPUS_SPECIFIC";
      portalType = "TEACHER";
      redirectUrl = "/portal/teacher";
    } else if (hasGuardian) {
      accessLevel = "SCHOOL_WIDE";
      portalType = "GUARDIAN";
      redirectUrl = "/portal/guardian";
    } else if (hasStudent) {
      accessLevel = "SCHOOL_WIDE";
      portalType = "STUDENT";
      redirectUrl = "/portal/student";
    } else if (primarySchoolAccess && primarySchoolAccess.campusId === null) {
      accessLevel = "SCHOOL_WIDE";
      portalType = "SCHOOL_ADMIN";
      redirectUrl = "/dashboard";
    }

    // Resolve profile-specific name if linked to a Guardian or Student
    let firstName = user.firstName;
    let lastName = user.lastName;
    const linkedGuardian = await db.guardian.findFirst({
      where: { userId: user.id },
      select: { firstName: true, lastName: true },
    });
    if (linkedGuardian) {
      if (linkedGuardian.firstName) firstName = linkedGuardian.firstName;
      if (linkedGuardian.lastName) lastName = linkedGuardian.lastName;
    } else if (linkedStudent) {
      if (linkedStudent.firstName) firstName = linkedStudent.firstName;
      if (linkedStudent.lastName) lastName = linkedStudent.lastName;
    }

    return {
      userId: user.id,
      email: user.email,
      firstName,
      lastName,
      platformRole: user.platformRole,
      portalType,
      accessLevel,
      tenantId: primaryMembership?.tenantId || null,
      tenantName: primaryMembership?.tenant?.name || null,
      schoolId: primarySchoolAccess?.schoolId || null,
      schoolName: primarySchoolAccess?.school?.name || null,
      campusId: primarySchoolAccess?.campusId || null,
      campusName: primarySchoolAccess?.campus?.name || null,
      campusCode: primarySchoolAccess?.campus?.code || null,
      roles,
      redirectUrl,
    };
  }

  async getUserWorkspaces(userId: string) {
    const user = await this.userRepo.findById(userId);
    if (!user) {
      throw new UnauthorizedException("User not found");
    }

    const workspaces: any[] = [];

    // 1. Platform Super Admin Workspace & Global Hierarchy Discovery
    if (user.platformRole === PlatformRole.SUPER_ADMIN) {
      // Platform Administration Root
      workspaces.push({
        type: "PLATFORM",
        id: "platform-root",
        name: "SchoolOS Platform Administration",
        role: "SUPER_ADMIN",
        accessLevel: "PLATFORM_SUPER_ADMIN",
      });

      // Discovers all organizations in system
      const allTenants = await this.tenantRepo.getAllTenantsWithHierarchy();
      for (const t of allTenants) {
        workspaces.push({
          type: "TENANT",
          tenantId: t.id,
          tenantName: t.name,
          slug: t.slug,
          role: "SUPER_ADMIN",
          isOrganizationWide: true,
          accessLevel: "PLATFORM_SUPER_ADMIN",
          schools: t.schools.map(s => ({
            schoolId: s.id,
            schoolName: s.name,
            schoolCode: s.code,
            accessType: "ORGANIZATION_WIDE",
            campuses: s.campuses.map(c => ({
              campusId: c.id,
              campusName: c.name,
              campusCode: c.code,
              isAuthorized: true,
            })),
          })),
        });
      }
      return workspaces;
    }

    // 2. Regular Tenanted Users: Grouped by Tenant -> School -> Campus
    const memberships = await this.tenantRepo.getUserMemberships(user.id);
    const schoolAccesses = await this.tenantRepo.getUserSchoolAccess(user.id);

    for (const m of memberships) {
      const isTenantAdmin = isTenantAdminAssignment(m.roleAssignments);
      const roles = isTenantAdmin
        ? ["TENANT_ADMIN"]
        : Array.from(
            new Set(
              schoolAccesses
                .filter((sa) => sa.tenantId === m.tenantId)
                .flatMap((sa) => extractRolesForSchool(m.roleAssignments, sa.schoolId, m.tenantId))
            )
          );

      if (isTenantAdmin) {
        // Organization-Wide Access: Can access all schools and campuses in this tenant
        const fullTenant = await this.tenantRepo.getTenantWithHierarchy(m.tenantId);
        if (fullTenant) {
          workspaces.push({
            type: "TENANT",
            tenantId: fullTenant.id,
            tenantName: fullTenant.name,
            slug: fullTenant.slug,
            roles,
            isOrganizationWide: true,
            accessLevel: "ORGANIZATION_WIDE",
            schools: fullTenant.schools.map(s => ({
              schoolId: s.id,
              schoolName: s.name,
              schoolCode: s.code,
              accessType: "ORGANIZATION_WIDE",
              campuses: s.campuses.map(c => ({
                campusId: c.id,
                campusName: c.name,
                campusCode: c.code,
                isAuthorized: true,
              })),
            })),
          });
        }
      } else {
        // Scoped Access: Filter schools and campuses user is authorized for
        const userAccessesInTenant = schoolAccesses.filter(sa => sa.tenantId === m.tenantId);

        // Group by schoolId
        const schoolMap = new Map<string, { school: any; records: any[] }>();
        for (const sa of userAccessesInTenant) {
          if (!schoolMap.has(sa.schoolId)) {
            schoolMap.set(sa.schoolId, { school: sa.school, records: [] });
          }
          schoolMap.get(sa.schoolId)!.records.push(sa);
        }

        const discoveredSchools: any[] = [];

        for (const [sId, group] of schoolMap.entries()) {
          const hasSchoolWide = group.records.some(r => r.campusId === null);

          if (hasSchoolWide) {
            // School-Wide Access: Can access all campuses in this school
            const fullSchool = await this.tenantRepo.getSchool(sId);
            discoveredSchools.push({
              schoolId: group.school.id,
              schoolName: group.school.name,
              schoolCode: group.school.code,
              accessType: "SCHOOL_WIDE",
              campuses: (fullSchool?.campuses || []).map(c => ({
                campusId: c.id,
                campusName: c.name,
                campusCode: c.code,
                isAuthorized: true,
              })),
            });
          } else {
            // Campus-Specific Access: Only specific campus(es)
            const authorizedCampusRecords = group.records.filter(r => r.campusId !== null && r.campus);
            discoveredSchools.push({
              schoolId: group.school.id,
              schoolName: group.school.name,
              schoolCode: group.school.code,
              accessType: "CAMPUS_RESTRICTED",
              campuses: authorizedCampusRecords.map(r => ({
                campusId: r.campus.id,
                campusName: r.campus.name,
                campusCode: r.campus.code,
                isAuthorized: true,
              })),
            });
          }
        }

        workspaces.push({
          type: "TENANT",
          tenantId: m.tenant.id,
          tenantName: m.tenant.name,
          slug: m.tenant.slug,
          roles,
          isOrganizationWide: false,
          accessLevel: discoveredSchools.some(s => s.accessType === "SCHOOL_WIDE") ? "SCHOOL_WIDE" : "CAMPUS_SPECIFIC",
          schools: discoveredSchools,
        });
      }
    }

    return workspaces;
  }

  async selectWorkspace(userId: string, dto: SelectWorkspaceDto) {
    const user = await this.userRepo.findById(userId);
    if (!user || !user.isActive || user.isSuspended) {
      throw new UnauthorizedException("Session invalid or suspended");
    }

    // Platform Super Admin handling
    if (user.platformRole === PlatformRole.SUPER_ADMIN) {
      if (dto.tenantId === "platform-root") {
        return {
          activeWorkspace: {
            type: "PLATFORM",
            id: "platform-root",
            name: "SchoolOS Platform Administration",
            accessLevel: "PLATFORM_SUPER_ADMIN",
            role: "SUPER_ADMIN",
          },
        };
      }
    }

    // Verify tenant membership
    const memberships = await this.tenantRepo.getUserMemberships(user.id);
    const membership = memberships.find(m => m.tenantId === dto.tenantId);

    if (user.platformRole !== PlatformRole.SUPER_ADMIN && !membership) {
      throw new ForbiddenException("Unauthorized: You do not have membership in the requested organization");
    }

    const tenant = membership?.tenant || (await this.tenantRepo.getTenantWithHierarchy(dto.tenantId));
    if (!tenant) {
      throw new BadRequestException("Organization does not exist");
    }

    const roles = dto.schoolId
      ? extractRolesForSchool(membership?.roleAssignments, dto.schoolId, dto.tenantId)
      : isTenantAdminAssignment(membership?.roleAssignments)
      ? ["TENANT_ADMIN"]
      : [];
    const isTenantAdmin = user.platformRole === PlatformRole.SUPER_ADMIN || isTenantAdminAssignment(membership?.roleAssignments);

    let resolvedSchool: any = null;
    let resolvedCampus: any = null;
    let accessLevel = isTenantAdmin ? "ORGANIZATION_WIDE" : "CAMPUS_SPECIFIC";

    // Validate school if requested
    if (dto.schoolId) {
      resolvedSchool = await this.tenantRepo.getSchool(dto.schoolId);
      if (!resolvedSchool || resolvedSchool.tenantId !== dto.tenantId) {
        throw new ForbiddenException("Relational integrity violation: School does not belong to the requested organization");
      }

      if (!isTenantAdmin) {
        // Verify user has school access
        const schoolAccesses = await this.tenantRepo.getUserSchoolAccess(user.id, dto.tenantId);
        const schoolRecords = schoolAccesses.filter(sa => sa.schoolId === dto.schoolId);

        if (schoolRecords.length === 0) {
          throw new ForbiddenException("Unauthorized: You do not have access to this school");
        }

        const hasSchoolWide = schoolRecords.some(sa => sa.campusId === null);
        if (hasSchoolWide) {
          accessLevel = "SCHOOL_WIDE";
        } else {
          // User is campus-restricted in this school
          if (!dto.campusId) {
            throw new ForbiddenException("Unauthorized: You have campus-restricted access to this school. Please select a specific campus.");
          }
          const hasCampusAccess = schoolRecords.some(sa => sa.campusId === dto.campusId);
          if (!hasCampusAccess) {
            throw new ForbiddenException("Unauthorized: You do not have access to this specific campus");
          }
          accessLevel = "CAMPUS_SPECIFIC";
        }
      }
    }

    // Validate campus if requested
    if (dto.campusId) {
      resolvedCampus = await this.tenantRepo.getCampus(dto.campusId);
      if (!resolvedCampus) {
        throw new BadRequestException("Campus not found");
      }

      // Database relational integrity check
      if (resolvedCampus.tenantId !== dto.tenantId || (resolvedSchool && resolvedCampus.schoolId !== resolvedSchool.id)) {
        throw new ForbiddenException("Relational integrity violation: Campus does not belong to the specified school or organization");
      }
    }

    await this.auditRepo.log({
      userId: user.id,
      tenantId: dto.tenantId,
      action: AuditAction.WORKSPACE_SWITCHED,
      resource: "auth.workspace",
      metadata: {
        tenantId: dto.tenantId,
        schoolId: dto.schoolId,
        campusId: dto.campusId,
        accessLevel,
      },
    });

    return {
      activeWorkspace: {
        type: "TENANT",
        tenantId: tenant.id,
        tenantName: tenant.name,
        slug: tenant.slug,
        schoolId: resolvedSchool?.id || null,
        schoolName: resolvedSchool?.name || null,
        schoolCode: resolvedSchool?.code || null,
        campusId: resolvedCampus?.id || null,
        campusName: resolvedCampus?.name || null,
        campusCode: resolvedCampus?.code || null,
        accessLevel,
        roles: isTenantAdmin ? ["TENANT_ADMIN"] : roles,
      },
    };
  }
}
