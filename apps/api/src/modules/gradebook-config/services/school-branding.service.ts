import { Injectable, NotFoundException, ForbiddenException } from "@nestjs/common";
import { db } from "@schoolos/database";
import { GradebookAuthService } from "./gradebook-auth.service.js";
import { UpdateSchoolBrandingDto } from "../dto/school-branding.dto.js";

export interface ResolvedSchoolBranding {
  id?: string;
  tenantId: string;
  tenantName: string | null;
  schoolId: string;
  schoolName: string;
  schoolCode: string;
  logoUrl: string | null;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  motto: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  country: string;
  postalCode: string | null;
  phone: string | null;
  email: string | null;
  website: string | null;
  reportHeaderLayout: string;
  watermarkEnabled: boolean;
  showRank: boolean;
  showAttendance: boolean;
  showGradeScale: boolean;
  isCustomized: boolean;
}

// Canonical SchoolOS Deep Navy/Gold/Teal default palette
const DEFAULT_BRANDING = {
  primaryColor: "#0A192E", // SchoolOS Deep Navy
  secondaryColor: "#D2AD36", // SchoolOS Warm Gold
  accentColor: "#039771", // SchoolOS Teal
  country: "Nigeria",
  reportHeaderLayout: "STANDARD",
  watermarkEnabled: true,
  showRank: true,
  showAttendance: true,
  showGradeScale: true,
};

@Injectable()
export class SchoolBrandingService {
  constructor(private readonly authService: GradebookAuthService) {}

  /**
   * Get effective branding for a school using already-authorized context.
   */
  async getBrandingForSchool(tenantId: string, schoolId: string): Promise<ResolvedSchoolBranding> {
    const school = await db.school.findUnique({
      where: { id: schoolId },
      include: { tenant: true },
    });
    if (!school) {
      throw new NotFoundException("School not found");
    }

    const branding = await db.schoolBranding.findUnique({
      where: {
        tenantId_schoolId: {
          tenantId,
          schoolId,
        },
      },
    });

    if (!branding) {
      return {
        tenantId,
        tenantName: school.tenant?.name || null,
        schoolId,
        schoolName: school.name,
        schoolCode: school.code,
        logoUrl: null,
        primaryColor: DEFAULT_BRANDING.primaryColor,
        secondaryColor: DEFAULT_BRANDING.secondaryColor,
        accentColor: DEFAULT_BRANDING.accentColor,
        motto: "Excellence in Learning & Character",
        address: null,
        city: null,
        state: null,
        country: DEFAULT_BRANDING.country,
        postalCode: null,
        phone: null,
        email: null,
        website: null,
        reportHeaderLayout: DEFAULT_BRANDING.reportHeaderLayout,
        watermarkEnabled: DEFAULT_BRANDING.watermarkEnabled,
        showRank: DEFAULT_BRANDING.showRank,
        showAttendance: DEFAULT_BRANDING.showAttendance,
        showGradeScale: DEFAULT_BRANDING.showGradeScale,
        isCustomized: false,
      };
    }

    return {
      id: branding.id,
      tenantId: branding.tenantId,
      tenantName: school.tenant?.name || null,
      schoolId: branding.schoolId,
      schoolName: school.name,
      schoolCode: school.code,
      logoUrl: branding.logoUrl,
      primaryColor: branding.primaryColor || DEFAULT_BRANDING.primaryColor,
      secondaryColor: branding.secondaryColor || DEFAULT_BRANDING.secondaryColor,
      accentColor: branding.accentColor || DEFAULT_BRANDING.accentColor,
      motto: branding.motto || "Excellence in Learning & Character",
      address: branding.address,
      city: branding.city,
      state: branding.state,
      country: branding.country || DEFAULT_BRANDING.country,
      postalCode: branding.postalCode,
      phone: branding.phone,
      email: branding.email,
      website: branding.website,
      reportHeaderLayout: branding.reportHeaderLayout || DEFAULT_BRANDING.reportHeaderLayout,
      watermarkEnabled: branding.watermarkEnabled,
      showRank: branding.showRank,
      showAttendance: branding.showAttendance,
      showGradeScale: branding.showGradeScale,
      isCustomized: true,
    };
  }

  /**
   * Get effective branding for a school.
   * If custom branding is configured, returns it; otherwise provides professional defaults.
   */
  async getBranding(userId: string, schoolId?: string): Promise<ResolvedSchoolBranding> {
    const auth = await this.authService.authorizeReadAccess(userId, schoolId);
    return this.getBrandingForSchool(auth.tenantId, auth.schoolId);
  }

  /**
   * Update or initialize school-specific branding.
   * Strictly restricted to School Administrators.
   */
  async updateBranding(
    userId: string,
    schoolId: string | undefined,
    dto: UpdateSchoolBrandingDto
  ): Promise<ResolvedSchoolBranding> {
    const auth = await this.authService.authorizeAdminAccess(userId, schoolId);

    if (dto.schoolName && dto.schoolName.trim().length > 0) {
      await db.school.update({
        where: { id: auth.schoolId },
        data: { name: dto.schoolName.trim() },
      });
      auth.school.name = dto.schoolName.trim();
    }

    const saved = await db.schoolBranding.upsert({
      where: {
        tenantId_schoolId: {
          tenantId: auth.tenantId,
          schoolId: auth.schoolId,
        },
      },
      create: {
        tenantId: auth.tenantId,
        schoolId: auth.schoolId,
        logoUrl: dto.logoUrl,
        primaryColor: dto.primaryColor || DEFAULT_BRANDING.primaryColor,
        secondaryColor: dto.secondaryColor || DEFAULT_BRANDING.secondaryColor,
        accentColor: dto.accentColor || DEFAULT_BRANDING.accentColor,
        motto: dto.motto,
        address: dto.address,
        city: dto.city,
        state: dto.state,
        country: dto.country || DEFAULT_BRANDING.country,
        postalCode: dto.postalCode,
        phone: dto.phone,
        email: dto.email,
        website: dto.website,
        reportHeaderLayout: dto.reportHeaderLayout || DEFAULT_BRANDING.reportHeaderLayout,
        watermarkEnabled: dto.watermarkEnabled !== undefined ? dto.watermarkEnabled : DEFAULT_BRANDING.watermarkEnabled,
        showRank: dto.showRank !== undefined ? dto.showRank : DEFAULT_BRANDING.showRank,
        showAttendance: dto.showAttendance !== undefined ? dto.showAttendance : DEFAULT_BRANDING.showAttendance,
        showGradeScale: dto.showGradeScale !== undefined ? dto.showGradeScale : DEFAULT_BRANDING.showGradeScale,
      },
      update: {
        ...(dto.logoUrl !== undefined ? { logoUrl: dto.logoUrl } : {}),
        ...(dto.primaryColor !== undefined ? { primaryColor: dto.primaryColor } : {}),
        ...(dto.secondaryColor !== undefined ? { secondaryColor: dto.secondaryColor } : {}),
        ...(dto.accentColor !== undefined ? { accentColor: dto.accentColor } : {}),
        ...(dto.motto !== undefined ? { motto: dto.motto } : {}),
        ...(dto.address !== undefined ? { address: dto.address } : {}),
        ...(dto.city !== undefined ? { city: dto.city } : {}),
        ...(dto.state !== undefined ? { state: dto.state } : {}),
        ...(dto.country !== undefined ? { country: dto.country } : {}),
        ...(dto.postalCode !== undefined ? { postalCode: dto.postalCode } : {}),
        ...(dto.phone !== undefined ? { phone: dto.phone } : {}),
        ...(dto.email !== undefined ? { email: dto.email } : {}),
        ...(dto.website !== undefined ? { website: dto.website } : {}),
        ...(dto.reportHeaderLayout !== undefined ? { reportHeaderLayout: dto.reportHeaderLayout } : {}),
        ...(dto.watermarkEnabled !== undefined ? { watermarkEnabled: dto.watermarkEnabled } : {}),
        ...(dto.showRank !== undefined ? { showRank: dto.showRank } : {}),
        ...(dto.showAttendance !== undefined ? { showAttendance: dto.showAttendance } : {}),
        ...(dto.showGradeScale !== undefined ? { showGradeScale: dto.showGradeScale } : {}),
      },
    });

    return {
      id: saved.id,
      tenantId: saved.tenantId,
      tenantName: auth.school.tenant?.name || null,
      schoolId: saved.schoolId,
      schoolName: auth.school.name,
      schoolCode: auth.school.code,
      logoUrl: saved.logoUrl,
      primaryColor: saved.primaryColor || DEFAULT_BRANDING.primaryColor,
      secondaryColor: saved.secondaryColor || DEFAULT_BRANDING.secondaryColor,
      accentColor: saved.accentColor || DEFAULT_BRANDING.accentColor,
      motto: saved.motto || "Excellence in Learning & Character",
      address: saved.address,
      city: saved.city,
      state: saved.state,
      country: saved.country || DEFAULT_BRANDING.country,
      postalCode: saved.postalCode,
      phone: saved.phone,
      email: saved.email,
      website: saved.website,
      reportHeaderLayout: saved.reportHeaderLayout || DEFAULT_BRANDING.reportHeaderLayout,
      watermarkEnabled: saved.watermarkEnabled,
      showRank: saved.showRank,
      showAttendance: saved.showAttendance,
      showGradeScale: saved.showGradeScale,
      isCustomized: true,
    };
  }
}

