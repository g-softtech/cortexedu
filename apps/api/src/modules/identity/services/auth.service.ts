import {
  Injectable,
  UnauthorizedException,
  ForbiddenException,
} from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import * as argon2 from "argon2";
import { PlatformRole, AuditAction } from "@schoolos/database";
import { UserRepository } from "../repositories/user.repository.js";
import { TenantRepository } from "../repositories/tenant.repository.js";
import { AuditRepository } from "../repositories/audit.repository.js";
import { LoginDto } from "../dto/auth.dto.js";

@Injectable()
export class AuthService {
  constructor(
    private readonly userRepo: UserRepository,
    private readonly tenantRepo: TenantRepository,
    private readonly auditRepo: AuditRepository,
    private readonly jwtService: JwtService,
  ) {}

  async login(dto: LoginDto, meta?: { ip?: string; userAgent?: string }) {
    const normalizedEmail = dto.email.toLowerCase().trim();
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

    // Verify password via Argon2id
    const isPasswordValid = await argon2.verify(user.passwordHash, dto.password);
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

    // Reset failed attempts & update last login
    await this.userRepo.updateLastLogin(user.id);

    // Generate short-lived JWT access token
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
        redirectUrl: "/dashboard",
      };
    }

    // 2. Tenant / School Membership Lookup
    const memberships = await this.tenantRepo.getUserMemberships(user.id);
    const schoolAccesses = await this.tenantRepo.getUserSchoolAccess(user.id);

    const primaryMembership = memberships[0];
    const primarySchool = schoolAccesses[0];

    const roles = primaryMembership?.roleAssignments.map(ra => ra.role.code) || [];

    return {
      userId: user.id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      platformRole: user.platformRole,
      portalType: roles.includes("TENANT_ADMIN") ? "TENANT_ADMIN" : "SCHOOL_ADMIN",
      tenantId: primaryMembership?.tenantId || null,
      tenantName: primaryMembership?.tenant?.name || null,
      schoolId: primarySchool?.schoolId || null,
      schoolName: primarySchool?.school?.name || null,
      roles,
      redirectUrl: "/dashboard",
    };
  }

  async getUserWorkspaces(userId: string) {
    const user = await this.userRepo.findById(userId);
    if (!user) {
      throw new UnauthorizedException("User not found");
    }

    const workspaces: any[] = [];

    // If platform super admin, add platform management workspace
    if (user.platformRole === PlatformRole.SUPER_ADMIN) {
      workspaces.push({
        type: "PLATFORM",
        id: "platform-root",
        name: "SchoolOS Platform Administration",
        role: "SUPER_ADMIN",
        schools: [],
      });
    }

    // Add tenant organizations and authorized schools
    const memberships = await this.tenantRepo.getUserMemberships(user.id);
    const schoolAccesses = await this.tenantRepo.getUserSchoolAccess(user.id);

    for (const m of memberships) {
      const tenantSchools = schoolAccesses
        .filter(sa => sa.tenantId === m.tenantId)
        .map(sa => ({
          id: sa.school.id,
          name: sa.school.name,
          code: sa.school.code,
        }));

      workspaces.push({
        type: "TENANT",
        tenantId: m.tenant.id,
        tenantName: m.tenant.name,
        slug: m.tenant.slug,
        roles: m.roleAssignments.map(ra => ra.role.code),
        schools: tenantSchools,
      });
    }

    return workspaces;
  }
}
