import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { extractRolesForSchool } from "../../common/auth/role-resolution.helper.js";
import { SupportAccessService } from "../../common/auth/support-access.service.js";
import {
  db,
  MembershipStatus,
  PlatformRole,
  SchoolStatus,
  StaffStatus,
  EnrollmentStatus,
} from "@schoolos/database";

export type SetupMilestone =
  | "NOT_STARTED"
  | "IN_PROGRESS"
  | "FOUNDATION_READY"
  | "OPERATIONALLY_READY";

export type SetupCategory = "REQUIRED" | "RECOMMENDED" | "CONDITIONAL";

export type SetupItemStatus = "COMPLETE" | "INCOMPLETE" | "NOT_APPLICABLE" | "WARNING";

export interface SetupChecklistItem {
  key: string;
  title: string;
  description: string;
  category: SetupCategory;
  isOperationalPrerequisite: boolean;
  isApplicable: boolean;
  completed: boolean;
  status: SetupItemStatus;
  warning: string | null;
  route: string;
  actionLabel: string;
  metrics: Record<string, number | boolean | string | null>;
}

@Injectable()
export class SchoolSetupService {
  constructor(private readonly supportAccessService: SupportAccessService) {}
  /**
   * Strict school-scoped authorization gate.
   * - Inactive or suspended users are always rejected (both SUPER_ADMIN and USER).
   * - Platform SUPER_ADMIN may inspect any existing school without tenant membership.
   * - Ordinary users require ACTIVE TenantMembership (SCHOOL_ADMIN or TENANT_ADMIN)
   *   AND ACTIVE UserSchoolAccess for the exact requested schoolId.
   */
  private async assertSchoolSetupAccess(userId: string, schoolId: string) {
    const normalizedSchoolId = (schoolId || "").trim();
    if (!normalizedSchoolId) {
      throw new BadRequestException("schoolId query parameter is required.");
    }

    const user = await db.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        isActive: true,
        isSuspended: true,
        platformRole: true,
      },
    });

    if (!user || !user.isActive || user.isSuspended) {
      throw new ForbiddenException("Account is inactive or suspended.");
    }

    const school = await db.school.findUnique({
      where: { id: normalizedSchoolId },
      select: {
        id: true,
        tenantId: true,
        name: true,
        code: true,
        status: true,
        tenant: { select: { id: true, name: true, slug: true } },
      },
    });

    if (!school) {
      throw new NotFoundException("School not found.");
    }

    if (user.platformRole === PlatformRole.SUPER_ADMIN) {
      await this.supportAccessService.assertSupportReadAccess(userId, schoolId, {
        resource: "school-setup",
        sensitive: false,
      });
      return { user, school };
    }

    const membership = await db.tenantMembership.findUnique({
      where: {
        tenantId_userId: {
          tenantId: school.tenantId,
          userId: user.id,
        },
      },
      select: {
        id: true,
        status: true,
        roleAssignments: {
          select: {
            schoolId: true,
            school: { select: { tenantId: true } },
            role: { select: { code: true } },
          },
        },
      },
    });

    const roleCodes = extractRolesForSchool(membership?.roleAssignments, school.id, school.tenantId);
    const hasAdminRole =
      membership?.status === MembershipStatus.ACTIVE &&
      (roleCodes.includes("SCHOOL_ADMIN") || roleCodes.includes("TENANT_ADMIN"));

    if (!hasAdminRole) {
      throw new ForbiddenException(
        "Active School Administrator or Tenant Administrator membership is required."
      );
    }

    const schoolAccess = await db.userSchoolAccess.findFirst({
      where: {
        tenantId: school.tenantId,
        userId: user.id,
        schoolId: school.id,
        status: MembershipStatus.ACTIVE,
      },
      select: { id: true, status: true },
    });

    if (!schoolAccess || schoolAccess.status !== MembershipStatus.ACTIVE) {
      throw new ForbiddenException(
        "Active school-level access to the requested school is required."
      );
    }

    return { user, school };
  }

  /**
   * Pure read-only evaluation of school setup progress from canonical database records.
   * Performs zero database writes.
   */
  async getSchoolSetupProgress(userId: string, schoolId: string) {
    const { school } = await this.assertSchoolSetupAccess(userId, schoolId);
    const scope = { tenantId: school.tenantId, schoolId: school.id };

    const [
      branding,
      currentYearsCount,
      currentTermsUnderCurrentYearCount,
      activeCampusesCount,
      classesCount,
      classArmsCount,
      departmentsCount,
      subjectsCount,
      offeringsCount,
      activeStaffCount,
      teacherAssignmentsCount,
      studentCount,
      activeEnrollmentCount,
      guardianLinkCount,
      portalConfig,
      eligibleClassesCount,
    ] = await Promise.all([
      db.schoolBranding.findUnique({
        where: { tenantId_schoolId: scope },
        select: {
          email: true,
          phone: true,
          address: true,
          motto: true,
          logoUrl: true,
          primaryColor: true,
        },
      }),
      db.academicYear.count({ where: { ...scope, isCurrent: true } }),
      db.academicTerm.count({
        where: {
          ...scope,
          isCurrent: true,
          academicYear: { isCurrent: true },
        },
      }),
      db.campus.count({ where: { ...scope, status: SchoolStatus.ACTIVE } }),
      db.class.count({ where: scope }),
      db.classArm.count({ where: scope }),
      db.department.count({ where: scope }),
      db.subject.count({ where: scope }),
      db.classSubjectOffering.count({ where: scope }),
      db.staffProfile.count({ where: { ...scope, status: StaffStatus.ACTIVE } }),
      db.teacherSubjectAssignment.count({ where: scope }),
      db.student.count({ where: scope }),
      db.studentEnrollment.count({ where: { ...scope, status: EnrollmentStatus.ACTIVE } }),
      db.studentGuardian.count({ where: scope }),
      db.portalSchoolConfig.findUnique({
        where: { tenantId_schoolId: scope },
        select: {
          isStudentPortalEnabled: true,
          allowGuardianManagedAccess: true,
          allowStudentSelfServiceAccess: true,
          studentEligibilityMode: true,
          minimumClassDisplayOrder: true,
        },
      }),
      db.portalEligibleClass.count({ where: scope }),
    ]);

    // 1. REQUIRED (Foundational)
    const hasSchoolIdentity =
      school.name.trim().length > 0 && school.code.trim().length > 0;
    const hasContact = Boolean(branding?.email?.trim() || branding?.phone?.trim());
    const identityContactComplete = hasSchoolIdentity && hasContact;

    const calendarComplete =
      currentYearsCount >= 1 && currentTermsUnderCurrentYearCount >= 1;
    const campusesComplete = activeCampusesCount >= 1;
    const classesArmsComplete = classesCount >= 1 && classArmsCount >= 1;
    const departmentsSubjectsComplete = departmentsCount >= 1 && subjectsCount >= 1;

    // 2. RECOMMENDED (including Operational Prerequisites)
    const brandingPolishComplete =
      Boolean(branding?.address?.trim()) &&
      Boolean(
        branding?.motto?.trim() ||
          branding?.logoUrl?.trim() ||
          branding?.primaryColor?.trim()
      );
    const offeringsComplete = offeringsCount >= 1;
    const staffAssignmentsComplete =
      activeStaffCount >= 1 && teacherAssignmentsCount >= 1;
    const studentsGuardiansComplete = activeEnrollmentCount >= 1;

    // 3. CONDITIONAL (Portal Configuration)
    const portalEnabled = Boolean(
      portalConfig &&
        (portalConfig.isStudentPortalEnabled ||
          portalConfig.allowGuardianManagedAccess ||
          portalConfig.allowStudentSelfServiceAccess)
    );

    let portalStatus: SetupItemStatus = "NOT_APPLICABLE";
    let portalCompleted = false;
    let portalWarning: string | null = null;

    if (portalEnabled && portalConfig) {
      const mode = portalConfig.studentEligibilityMode;
      const stageFilterValid =
        mode !== "STAGE_GRADE_FILTER" ||
        portalConfig.minimumClassDisplayOrder !== null ||
        eligibleClassesCount >= 1;

      if (stageFilterValid) {
        portalStatus = "COMPLETE";
        portalCompleted = true;
      } else {
        portalStatus = "WARNING";
        portalCompleted = false;
        portalWarning =
          "Portal is enabled with STAGE_GRADE_FILTER, but no minimum class order or eligible classes are configured.";
      }
    }

    const items: SetupChecklistItem[] = [
      {
        key: "identity_contact",
        title: "School Identity & Contact",
        description:
          "Confirm school name/code and configure at least an institutional email or phone number.",
        category: "REQUIRED",
        isOperationalPrerequisite: true,
        isApplicable: true,
        completed: identityContactComplete,
        status: identityContactComplete ? "COMPLETE" : "INCOMPLETE",
        warning: null,
        route: "/dashboard/settings",
        actionLabel: identityContactComplete ? "Review Contact" : "Configure Contact",
        metrics: {
          hasSchoolIdentity,
          hasEmail: Boolean(branding?.email?.trim()),
          hasPhone: Boolean(branding?.phone?.trim()),
        },
      },
      {
        key: "academic_calendar",
        title: "Academic Year & Terms",
        description:
          "Create and activate a current academic year and current academic term.",
        category: "REQUIRED",
        isOperationalPrerequisite: true,
        isApplicable: true,
        completed: calendarComplete,
        status: calendarComplete ? "COMPLETE" : "INCOMPLETE",
        warning: null,
        route: "/dashboard/academics",
        actionLabel: calendarComplete ? "Manage Calendar" : "Set Year & Term",
        metrics: {
          currentYearsCount,
          currentTermsUnderCurrentYearCount,
        },
      },
      {
        key: "campuses",
        title: "Campuses",
        description:
          "Maintain at least one active campus (Main Campus is provisioned automatically).",
        category: "REQUIRED",
        isOperationalPrerequisite: true,
        isApplicable: true,
        completed: campusesComplete,
        status: campusesComplete ? "COMPLETE" : "INCOMPLETE",
        warning: null,
        route: "/dashboard/academics",
        actionLabel: "Manage Campuses",
        metrics: { activeCampusesCount },
      },
      {
        key: "classes_arms",
        title: "Classes & Arms",
        description: "Define class levels and at least one arm/section.",
        category: "REQUIRED",
        isOperationalPrerequisite: true,
        isApplicable: true,
        completed: classesArmsComplete,
        status: classesArmsComplete ? "COMPLETE" : "INCOMPLETE",
        warning: null,
        route: "/dashboard/academics",
        actionLabel: classesArmsComplete ? "Manage Classes" : "Create Classes & Arms",
        metrics: { classesCount, classArmsCount },
      },
      {
        key: "departments_subjects",
        title: "Departments & Subjects",
        description: "Create academic departments and subject catalog entries.",
        category: "REQUIRED",
        isOperationalPrerequisite: true,
        isApplicable: true,
        completed: departmentsSubjectsComplete,
        status: departmentsSubjectsComplete ? "COMPLETE" : "INCOMPLETE",
        warning: null,
        route: "/dashboard/departments",
        actionLabel: departmentsSubjectsComplete ? "Manage Departments" : "Set Up Departments",
        metrics: { departmentsCount, subjectsCount },
      },
      {
        key: "branding_polish",
        title: "Branding Polish (Address & Identity)",
        description:
          "Add physical address plus motto, logo, or brand color for report cards and communications.",
        category: "RECOMMENDED",
        isOperationalPrerequisite: false,
        isApplicable: true,
        completed: brandingPolishComplete,
        status: brandingPolishComplete ? "COMPLETE" : "INCOMPLETE",
        warning: null,
        route: "/dashboard/settings",
        actionLabel: brandingPolishComplete ? "Update Branding" : "Complete Branding",
        metrics: {
          hasAddress: Boolean(branding?.address?.trim()),
          hasMotto: Boolean(branding?.motto?.trim()),
          hasLogo: Boolean(branding?.logoUrl?.trim()),
          hasPrimaryColor: Boolean(branding?.primaryColor?.trim()),
        },
      },
      {
        key: "curriculum_offerings",
        title: "Curriculum & Subject Offerings",
        description: "Map subjects to classes via class subject offerings.",
        category: "RECOMMENDED",
        isOperationalPrerequisite: true,
        isApplicable: true,
        completed: offeringsComplete,
        status: offeringsComplete ? "COMPLETE" : "INCOMPLETE",
        warning: null,
        route: "/dashboard/class-curriculum",
        actionLabel: offeringsComplete ? "Manage Curriculum" : "Configure Offerings",
        metrics: { offeringsCount },
      },
      {
        key: "staff_assignments",
        title: "Staff & Teacher Assignments",
        description:
          "Onboard active staff members and assign teachers to subjects/classes.",
        category: "RECOMMENDED",
        isOperationalPrerequisite: true,
        isApplicable: true,
        completed: staffAssignmentsComplete,
        status: staffAssignmentsComplete ? "COMPLETE" : "INCOMPLETE",
        warning: null,
        route: "/dashboard/staff",
        actionLabel: staffAssignmentsComplete ? "Manage Staff" : "Add Staff & Assign",
        metrics: { activeStaffCount, teacherAssignmentsCount },
      },
      {
        key: "students_guardians",
        title: "Students & Guardians",
        description:
          "Enroll students and link guardian contacts when ready for admissions.",
        category: "RECOMMENDED",
        isOperationalPrerequisite: false,
        isApplicable: true,
        completed: studentsGuardiansComplete,
        status: studentsGuardiansComplete ? "COMPLETE" : "INCOMPLETE",
        warning: null,
        route: "/dashboard/students",
        actionLabel: studentsGuardiansComplete ? "Manage Students" : "Onboard Students",
        metrics: { studentCount, activeEnrollmentCount, guardianLinkCount },
      },
      {
        key: "portal_config",
        title: "Portal Configuration & Access Policies",
        description:
          "Required only if Student or Guardian portal access is enabled.",
        category: "CONDITIONAL",
        isOperationalPrerequisite: true,
        isApplicable: portalEnabled,
        completed: portalCompleted,
        status: portalStatus,
        warning: portalWarning,
        route: "/dashboard/settings/portal",
        actionLabel: portalEnabled ? "Review Portal Policy" : "Configure Portal (Optional)",
        metrics: {
          portalEnabled,
          studentEligibilityMode: portalConfig?.studentEligibilityMode ?? null,
          minimumClassDisplayOrder: portalConfig?.minimumClassDisplayOrder ?? null,
          eligibleClassesCount,
        },
      },
    ];

    const foundationalItems = items.filter((i) => i.category === "REQUIRED");
    const recommendedItems = items.filter((i) => i.category === "RECOMMENDED");

    const foundationalCompleted = foundationalItems.filter((i) => i.completed).length;
    const recommendedCompleted = recommendedItems.filter((i) => i.completed).length;

    const foundationalReady = foundationalCompleted === foundationalItems.length;
    const operationalPrerequisites = items.filter(
      (i) => i.isOperationalPrerequisite && (i.category !== "CONDITIONAL" || i.isApplicable)
    );
    const missingOperationalKeys = operationalPrerequisites
      .filter((i) => !i.completed)
      .map((i) => i.key);
    const operationallyReady = foundationalReady && missingOperationalKeys.length === 0;

    const anyCompleted =
      foundationalCompleted + recommendedCompleted + (portalEnabled && portalCompleted ? 1 : 0) > 0;

    let milestone: SetupMilestone = "IN_PROGRESS";
    if (operationallyReady) {
      milestone = "OPERATIONALLY_READY";
    } else if (foundationalReady) {
      milestone = "FOUNDATION_READY";
    } else if (!anyCompleted) {
      milestone = "NOT_STARTED";
    }

    return {
      school: {
        id: school.id,
        name: school.name,
        code: school.code,
        status: school.status,
        tenantId: school.tenantId,
        tenantName: school.tenant.name,
      },
      milestone,
      foundational: {
        completed: foundationalCompleted,
        total: foundationalItems.length,
        ready: foundationalReady,
      },
      recommended: {
        completed: recommendedCompleted,
        total: recommendedItems.length,
      },
      conditional: {
        status: portalStatus,
        applicableCount: portalEnabled ? 1 : 0,
        completedCount: portalEnabled && portalCompleted ? 1 : 0,
        warning: portalWarning,
      },
      operational: {
        ready: operationallyReady,
        missingPrerequisites: missingOperationalKeys,
      },
      evaluatedAt: new Date().toISOString(),
      items,
    };
  }
}
