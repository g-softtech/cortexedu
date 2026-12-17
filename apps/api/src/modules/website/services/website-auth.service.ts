/**
 * SchoolOS v2 — Website Builder Authorization Service
 *
 * Enforces authenticated tenant and school boundaries for website administration.
 * Reuses existing SchoolOS v2 user, membership, and role conventions.
 */

import {
  Injectable,
  Optional,
  ForbiddenException,
  NotFoundException,
  UnauthorizedException,
} from "@nestjs/common";
import { extractRolesForSchool } from "../../common/auth/role-resolution.helper.js";
import { SupportAccessService } from "../../common/auth/support-access.service.js";
import {
  db,
  PlatformRole,
  MembershipStatus,
  SchoolStatus,
} from "@schoolos/database";

export interface WebsiteAuthContext {
  tenantId: string;
  schoolId: string;
  userId: string;
  role: string;
  isSuperAdmin: boolean;
}

@Injectable()
export class WebsiteAuthService {
  constructor(
    @Optional() private readonly prisma: any = db,
    @Optional() private readonly supportAccessService?: SupportAccessService,
  ) {}

  /**
   * Authorizes an administrative user for a given school.
   * Asserts user identity is active, not suspended, holds active tenant membership,
   * active school access, and administrative role assignment.
   */
  async authorizeSchoolAdmin(
    userId: string,
    schoolId: string
  ): Promise<WebsiteAuthContext> {
    if (!userId || typeof userId !== "string" || userId.trim() === "") {
      throw new UnauthorizedException("User session is missing or invalid.");
    }
    if (!schoolId || typeof schoolId !== "string" || schoolId.trim() === "") {
      throw new ForbiddenException("School context (schoolId) is required.");
    }

    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: {
        tenantMemberships: {
          include: {
            roleAssignments: {
              include: { role: true },
            },
          },
        },
        schoolAccess: true,
      },
    });

    if (!user || !user.isActive || user.isSuspended) {
      throw new ForbiddenException("Identity not authorized or account is suspended.");
    }

    const school = await this.prisma.school.findUnique({
      where: { id: schoolId },
      select: { id: true, tenantId: true, name: true, status: true },
    });

    if (!school) {
      throw new NotFoundException(`School with ID '${schoolId}' not found.`);
    }

    if (school.status !== SchoolStatus.ACTIVE) {
      throw new ForbiddenException(`School '${school.name || schoolId}' is not active.`);
    }

    // 1. Platform Super Admin (requires active Support Access session)
    if (user.platformRole === PlatformRole.SUPER_ADMIN) {
      if (this.supportAccessService) {
        await this.supportAccessService.assertSupportReadAccess(user.id, school.id, {
          resource: "website",
          sensitive: false,
        });
      }
      return {
        tenantId: school.tenantId,
        schoolId: school.id,
        userId: user.id,
        role: "SUPER_ADMIN",
        isSuperAdmin: true,
      };
    }

    // 2. Active Organization / Tenant Membership Check
    const membership = (user.tenantMemberships || []).find(
      (m: any) => m.tenantId === school.tenantId && m.status === MembershipStatus.ACTIVE
    );
    if (!membership) {
      throw new ForbiddenException(
        "User does not hold an active membership in the organization owning this school."
      );
    }

    const roleCodes: string[] = extractRolesForSchool(membership.roleAssignments, school.id, school.tenantId);

    // Organization-wide administrator
    if (roleCodes.includes("TENANT_ADMIN")) {
      return {
        tenantId: school.tenantId,
        schoolId: school.id,
        userId: user.id,
        role: "TENANT_ADMIN",
        isSuperAdmin: false,
      };
    }

    // 3. Active School-level access check
    const hasSchoolAccess = (user.schoolAccess || []).some(
      (sa: any) => sa.schoolId === schoolId && sa.status === MembershipStatus.ACTIVE
    );
    if (!hasSchoolAccess) {
      throw new ForbiddenException("User lacks active access authorization for this school.");
    }

    // 4. School-level administrative roles
    const isAdmin =
      roleCodes.includes("SCHOOL_ADMIN") ||
      roleCodes.includes("PRINCIPAL") ||
      roleCodes.includes("ADMIN");

    if (!isAdmin) {
      throw new ForbiddenException(
        "User lacks administrative privileges required to manage the school website."
      );
    }

    return {
      tenantId: school.tenantId,
      schoolId: school.id,
      userId: user.id,
      role: roleCodes.find((r) => ["SCHOOL_ADMIN", "PRINCIPAL", "ADMIN"].includes(r)) || "ADMIN",
      isSuperAdmin: false,
    };
  }

  /**
   * Authorizes an administrative user for a given website site.
   * Resolves the owning school and verifies administrative permissions.
   */
  async authorizeSiteAdmin(
    userId: string,
    siteId: string
  ): Promise<WebsiteAuthContext & { site: any }> {
    if (!siteId || typeof siteId !== "string" || siteId.trim() === "") {
      throw new ForbiddenException("Site identifier (siteId) is required.");
    }

    const site = await this.prisma.websiteSite.findUnique({
      where: { id: siteId },
    });

    if (!site) {
      throw new NotFoundException(`Website site with ID '${siteId}' not found.`);
    }

    const auth = await this.authorizeSchoolAdmin(userId, site.schoolId);

    // Defense-in-depth: assert resolved tenant matches site's tenant
    if (auth.tenantId !== site.tenantId) {
      throw new ForbiddenException("Cross-tenant site access violation.");
    }

    return {
      ...auth,
      site,
    };
  }

  /**
   * Resolves authorization context for a page, navigation, media, or enquiry item by ID,
   * guaranteeing that foreign or non-existent records return 404 without data disclosure.
   */
  async resolveResourceContext(
    userId: string,
    resourceId: string,
    resourceType: "PAGE" | "NAVIGATION" | "MEDIA" | "ENQUIRY"
  ): Promise<WebsiteAuthContext> {
    const resourceLabel =
      resourceType === "PAGE"
        ? "Website page"
        : resourceType === "NAVIGATION"
        ? "Navigation item"
        : resourceType === "MEDIA"
        ? "Media asset"
        : "Website enquiry";

    if (!resourceId || typeof resourceId !== "string" || resourceId.trim() === "") {
      throw new NotFoundException(`${resourceLabel} not found.`);
    }

    let resource: { schoolId: string; tenantId: string } | null = null;
    if (resourceType === "PAGE") {
      resource = await this.prisma.websitePage.findUnique({
        where: { id: resourceId },
        select: { schoolId: true, tenantId: true },
      });
    } else if (resourceType === "NAVIGATION") {
      resource = await this.prisma.websiteNavigationItem.findUnique({
        where: { id: resourceId },
        select: { schoolId: true, tenantId: true },
      });
    } else if (resourceType === "MEDIA") {
      resource = await this.prisma.websiteMediaAsset.findUnique({
        where: { id: resourceId },
        select: { schoolId: true, tenantId: true },
      });
    } else if (resourceType === "ENQUIRY") {
      resource = await this.prisma.websiteEnquiry.findUnique({
        where: { id: resourceId },
        select: { schoolId: true, tenantId: true },
      });
    }

    if (!resource) {
      throw new NotFoundException(`${resourceLabel} not found.`);
    }

    try {
      return await this.authorizeSchoolAdmin(userId, resource.schoolId);
    } catch {
      // Intentionally mask authorization failure as 404 to avoid disclosing existence of foreign records
      throw new NotFoundException(`${resourceLabel} not found.`);
    }
  }
}
