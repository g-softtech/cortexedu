import { SupportAccessService } from "../../common/auth/support-access.service.js";
import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
} from "@nestjs/common";
import { extractRolesForSchool } from "../../common/auth/role-resolution.helper.js";
import { isStudentEligibleForOffering } from "../../common/auth/pathway-eligibility.helper.js";
import {
  db,
  PlatformRole,
  ResultStatus,
  EnrollmentStatus,
  AttendanceStatus,
  FinInvoiceStatus,
  StaffStatus,
  StaffType,
  AssignmentStatus,
  WorkflowStatus,
  AcademicStatus,
} from "@schoolos/database";
import {
  PortalContextQueryDto,
  WardAttendanceQueryDto,
  WardResultsQueryDto,
  WardTimetableQueryDto,
  StudentAttendanceQueryDto,
  StudentResultsQueryDto,
  StudentLearningQueryDto,
  StudentTimetableQueryDto,
  UpdatePortalSchoolConfigDto,
  isValidGregorianDate,
} from "../dto/portal-access.dto.js";
import {
  StudentAccessApprovalPolicy,
  StudentEligibilityMode,
} from "../dto/student-access-governance.dto.js";
import { AttendanceRosterService } from "../../attendance/services/attendance-roster.service.js";

export interface PortalSchoolConfigData {
  isStudentPortalEnabled: boolean;
  allowStudentFinancials: boolean;
  allowStudentAttendanceView: boolean;
  allowStudentReportCardView: boolean;
  allowGuardianManagedAccess: boolean;
  allowStudentSelfServiceAccess: boolean;
  approvalPolicy: StudentAccessApprovalPolicy;
  studentEligibilityMode: StudentEligibilityMode;
  minimumClassDisplayOrder?: number | null;
  requireGuardianEmailForIndependent: boolean;
}

const DEFAULT_PORTAL_CONFIG: PortalSchoolConfigData = {
  isStudentPortalEnabled: false,
  allowStudentFinancials: false,
  allowStudentAttendanceView: true,
  allowStudentReportCardView: true,
  allowGuardianManagedAccess: false,
  allowStudentSelfServiceAccess: false,
  approvalPolicy: StudentAccessApprovalPolicy.MANDATORY_ADMIN_APPROVAL,
  studentEligibilityMode: StudentEligibilityMode.STAGE_GRADE_FILTER,
  minimumClassDisplayOrder: null,
  requireGuardianEmailForIndependent: true,
};

const DAY_TO_NUMBER_MAP: Record<string, number> = {
  MONDAY: 1,
  TUESDAY: 2,
  WEDNESDAY: 3,
  THURSDAY: 4,
  FRIDAY: 5,
  SATURDAY: 6,
  SUNDAY: 7,
};

function parseDayOfWeekNumber(day: any): number {
  return typeof day === "number" ? day : (DAY_TO_NUMBER_MAP[String(day).toUpperCase()] || 1);
}

@Injectable()
export class PortalAccessService {
  constructor(private readonly supportAccessService: SupportAccessService) {}
  // ---------------------------------------------------------------------------
  // AUTHENTICATION & IDENTITY RESOLUTION
  // ---------------------------------------------------------------------------

  /**
   * Authorizes and fetches active user identity.
   * Fails closed if user does not exist, is suspended, or is deactivated.
   */
  async resolveActiveUser(userId: string) {
    if (!userId) {
      throw new ForbiddenException("Missing authenticated user identity.");
    }

    const user = await db.user.findUnique({
      where: { id: userId },
      include: {
        tenantMemberships: {
          where: { status: "ACTIVE" },
          include: {
            roleAssignments: {
              include: { role: true },
            },
          },
        },
        schoolAccess: {
          where: { status: "ACTIVE" },
        },
      },
    });

    if (!user || user.isSuspended || !user.isActive) {
      throw new ForbiddenException(
        "User account is not found, suspended, or inactive."
      );
    }

    return user;
  }

  /**
   * Authorizes school administrator (School Admin or Tenant Admin).
   */
  async authorizeSchoolAdmin(userId: string, schoolId: string) {
    const user = await this.resolveActiveUser(userId);
    const school = await db.school.findUnique({ where: { id: schoolId } });
    if (!school) {
      throw new NotFoundException("School not found.");
    }

    if (user.platformRole === PlatformRole.SUPER_ADMIN) {
      await this.supportAccessService.assertSupportReadAccess(userId, schoolId, {
        resource: "portal-access",
        sensitive: true,
      });
      return { user, school };
    }

    const membership = user.tenantMemberships.find((m) => m.tenantId === school.tenantId);
    if (!membership) {
      throw new ForbiddenException("User does not belong to this tenant organization.");
    }

    const roleCodes = extractRolesForSchool(membership.roleAssignments, schoolId, school.tenantId);
    const isTenantAdmin = roleCodes.includes("TENANT_ADMIN");
    const isSchoolAdmin = roleCodes.includes("SCHOOL_ADMIN");
    const hasSchoolAccess = user.schoolAccess.some((sa) => sa.schoolId === schoolId);

    if (isTenantAdmin || (isSchoolAdmin && hasSchoolAccess)) {
      return { user, school };
    }

    throw new ForbiddenException("Administrative access required for this school.");
  }

  /**
   * Retrieves or provides defaults for a school's portal configuration.
   */
  async getSchoolPortalConfig(tenantId: string, schoolId: string): Promise<PortalSchoolConfigData> {
    const config = await db.portalSchoolConfig.findUnique({
      where: {
        tenantId_schoolId: {
          tenantId,
          schoolId,
        },
      },
    });

    if (!config) {
      return DEFAULT_PORTAL_CONFIG;
    }

    return {
      isStudentPortalEnabled: config.isStudentPortalEnabled,
      allowStudentFinancials: config.allowStudentFinancials,
      allowStudentAttendanceView: config.allowStudentAttendanceView,
      allowStudentReportCardView: config.allowStudentReportCardView,
      allowGuardianManagedAccess: (config as any).allowGuardianManagedAccess ?? false,
      allowStudentSelfServiceAccess: (config as any).allowStudentSelfServiceAccess ?? false,
      approvalPolicy: ((config as any).approvalPolicy as StudentAccessApprovalPolicy) || StudentAccessApprovalPolicy.MANDATORY_ADMIN_APPROVAL,
      studentEligibilityMode: ((config as any).studentEligibilityMode as StudentEligibilityMode) || StudentEligibilityMode.STAGE_GRADE_FILTER,
      minimumClassDisplayOrder: (config as any).minimumClassDisplayOrder ?? null,
      requireGuardianEmailForIndependent: (config as any).requireGuardianEmailForIndependent ?? true,
    };
  }

  /**
   * Authoritative Academic Context Resolution.
   * Resolves the school's current active academic term (isCurrent: true) and its parent academic year.
   * If no current term is configured, returns an explicit unset state (null).
   * Does NOT silently select the latest future term.
   */
  async resolveActiveAcademicContext(schoolId: string) {
    const activeTerm = await db.academicTerm.findFirst({
      where: {
        schoolId,
        isCurrent: true,
        status: AcademicStatus.ACTIVE,
        academicYear: { status: AcademicStatus.ACTIVE },
      },
      include: { academicYear: true },
    });

    if (!activeTerm) {
      return {
        activeTerm: null,
        activeYear: null,
      };
    }

    return {
      activeTerm,
      activeYear: activeTerm.academicYear,
    };
  }

  // ---------------------------------------------------------------------------
  // CONTEXT RESOLUTION & MULTI-ROLE SWITCHING
  // ---------------------------------------------------------------------------

  /**
   * Resolves the caller's authoritative portal context across all linked identities.
   * Establishes active school, available roles (Guardian, Student, Staff),
   * authorized linked wards, and school-level portal availability configuration.
   */
  async resolvePortalContext(userId: string, query?: PortalContextQueryDto) {
    const user = await this.resolveActiveUser(userId);

    // 1. Resolve Guardian identities linked to this user
    const guardianProfiles = await db.guardian.findMany({
      where: { userId: user.id },
      include: {
        students: {
          include: {
            student: {
              include: {
                school: {
                  select: { id: true, name: true, code: true, tenantId: true },
                },
                currentCampus: {
                  select: { id: true, name: true, code: true },
                },
                enrollments: {
                  where: { status: EnrollmentStatus.ACTIVE },
                  include: {
                    class: { select: { id: true, name: true, code: true } },
                    classArm: { select: { id: true, name: true, code: true } },
                    academicYear: { select: { id: true, name: true } },
                  },
                  orderBy: { createdAt: "desc" },
                  take: 1,
                },
              },
            },
          },
        },
      },
    });

    // 2. Resolve Student identities linked to this user
    const studentProfiles = await db.student.findMany({
      where: { userId: user.id },
      include: {
        school: {
          select: { id: true, name: true, code: true, tenantId: true },
        },
        currentCampus: {
          select: { id: true, name: true, code: true },
        },
        enrollments: {
          where: { status: EnrollmentStatus.ACTIVE },
          include: {
            class: { select: { id: true, name: true, code: true } },
            classArm: { select: { id: true, name: true, code: true } },
            academicYear: { select: { id: true, name: true } },
          },
          orderBy: { createdAt: "desc" },
          take: 1,
        },
      },
    });

    // 3. Resolve Teaching Staff identities linked to this user
    const staffProfiles = await db.staffProfile.findMany({
      where: {
        userId: user.id,
        status: StaffStatus.ACTIVE,
        staffType: StaffType.TEACHING,
      },
      include: {
        school: {
          select: { id: true, name: true, code: true, tenantId: true },
        },
        primaryCampus: {
          select: { id: true, name: true, code: true },
        },
        teacherSubjectAssignments: {
          where: { status: AssignmentStatus.ACTIVE },
          include: {
            subject: { select: { id: true, name: true, code: true } },
            class: { select: { id: true, name: true, code: true } },
            classArm: { select: { id: true, name: true, code: true } },
          },
        },
      },
    });

    const isSuperAdmin = user.platformRole === PlatformRole.SUPER_ADMIN;
    const teacherSchoolsMap = new Map<string, any>();

    for (const sp of staffProfiles) {
      const membership = user.tenantMemberships.find((m) => m.tenantId === sp.tenantId && m.status === "ACTIVE");
      const roles = membership ? extractRolesForSchool(membership.roleAssignments, sp.schoolId, sp.tenantId) : [];
      const hasTeacherRole = roles.includes("TEACHER") || roles.includes("SCHOOL_ADMIN");
      const hasSchoolAccess = user.schoolAccess.some((sa) => sa.schoolId === sp.schoolId && sa.status === "ACTIVE");

      if (hasTeacherRole && hasSchoolAccess) {
        teacherSchoolsMap.set(sp.schoolId, sp);
      }
    }

    // 4. Build available portal experiences
    const experiences: Array<{
      role: "GUARDIAN" | "STUDENT" | "TEACHER" | "STAFF";
      schoolId: string;
      schoolName: string;
      schoolCode: string;
      tenantId: string;
      identifier?: string;
      wardsCount?: number;
      isAvailable: boolean;
    }> = [];

    // Map Guardian experiences by school
    const guardianSchoolsMap = new Map<string, { school: any; wards: any[] }>();
    for (const gp of guardianProfiles) {
      for (const sg of gp.students) {
        const s = sg.student;
        if (!guardianSchoolsMap.has(s.schoolId)) {
          guardianSchoolsMap.set(s.schoolId, { school: s.school, wards: [] });
        }
        guardianSchoolsMap.get(s.schoolId)!.wards.push({
          wardId: s.id,
          studentNumber: s.studentNumber,
          firstName: s.firstName,
          lastName: s.lastName,
          middleName: s.middleName,
          gender: s.gender,
          photoUrl: s.photoUrl,
          status: s.status,
          campus: s.currentCampus,
          enrollment: s.enrollments[0] || null,
          relationship: sg.relationship,
          isPrimary: sg.isPrimary,
          isEmergencyContact: sg.isEmergencyContact,
        });
      }
    }

    for (const [sId, entry] of guardianSchoolsMap.entries()) {
      experiences.push({
        role: "GUARDIAN",
        schoolId: sId,
        schoolName: entry.school.name,
        schoolCode: entry.school.code,
        tenantId: entry.school.tenantId,
        wardsCount: entry.wards.length,
        isAvailable: true,
      });
    }

    // Map Student experiences
    for (const sp of studentProfiles) {
      const cfg = await this.getSchoolPortalConfig(sp.school.tenantId, sp.schoolId);
      experiences.push({
        role: "STUDENT",
        schoolId: sp.schoolId,
        schoolName: sp.school.name,
        schoolCode: sp.school.code,
        tenantId: sp.school.tenantId,
        identifier: sp.studentNumber,
        isAvailable: cfg.isStudentPortalEnabled,
      });
    }

    // Map Teacher experiences
    for (const [sId, sp] of teacherSchoolsMap.entries()) {
      experiences.push({
        role: "TEACHER",
        schoolId: sId,
        schoolName: sp.school.name,
        schoolCode: sp.school.code,
        tenantId: sp.school.tenantId,
        identifier: sp.staffNumber,
        isAvailable: true,
      });
    }

    // 4. Resolve active school context
    let activeSchoolId = query?.schoolId;

    if (activeSchoolId) {
      // Validate that user legitimately has an authorized portal experience in requested school
      const hasAccess = experiences.some((e) => e.schoolId === activeSchoolId);
      if (!hasAccess) {
        throw new ForbiddenException(
          "Access denied: You do not have authorized portal access to the specified school."
        );
      }
    } else {
      // Auto-resolve if user has at least one experience
      if (experiences.length > 0) {
        activeSchoolId = experiences[0].schoolId;
      }
    }

    let activeContext: any = null;

    if (activeSchoolId) {
      const activeSchool = await db.school.findUnique({
        where: { id: activeSchoolId },
        select: { id: true, name: true, code: true, tenantId: true },
      });

      if (!activeSchool) {
        throw new NotFoundException("Active school not found.");
      }

      const portalConfig = await this.getSchoolPortalConfig(
        activeSchool.tenantId,
        activeSchool.id
      );

      // Resolve current active term and year authoritatively
      const { activeTerm } = await this.resolveActiveAcademicContext(activeSchool.id);

      // Check if user has Guardian experience in active school
      const guardianData = guardianSchoolsMap.get(activeSchool.id);
      const activeGuardianProfile = guardianProfiles.find((gp) =>
        gp.students.some((sg) => sg.student.schoolId === activeSchool.id)
      ) || guardianProfiles[0];
      // Check if user has Student experience in active school
      const studentData = studentProfiles.find((sp) => sp.schoolId === activeSchool.id);
      // Check if user has Teacher experience in active school
      const teacherStaff = teacherSchoolsMap.get(activeSchool.id);

      // Role selection: Respect explicit query.role if authorized in activeSchool;
      // otherwise resolve only from authorized roles in activeSchool (never fall back to generic STAFF when a valid role exists).
      let activeRole: "GUARDIAN" | "STUDENT" | "TEACHER" | "STAFF" = "STAFF";
      if (query?.role === "GUARDIAN" && guardianData) {
        activeRole = "GUARDIAN";
      } else if (query?.role === "STUDENT" && studentData) {
        activeRole = "STUDENT";
      } else if (query?.role === "TEACHER" && teacherStaff) {
        activeRole = "TEACHER";
      } else if (guardianData) {
        activeRole = "GUARDIAN";
      } else if (teacherStaff) {
        activeRole = "TEACHER";
      } else if (studentData) {
        activeRole = "STUDENT";
      }

      activeContext = {
        activeSchool,
        portalConfig,
        activeTerm: activeTerm
          ? {
              id: activeTerm.id,
              name: activeTerm.name,
              code: activeTerm.code,
              startDate: activeTerm.startDate,
              endDate: activeTerm.endDate,
              academicYear: {
                id: activeTerm.academicYear.id,
                name: activeTerm.academicYear.name,
                code: activeTerm.academicYear.code,
              },
            }
          : null,
        activeRole,
        guardianData: guardianData
          ? {
              id: activeGuardianProfile?.id,
              firstName: activeGuardianProfile?.firstName,
              lastName: activeGuardianProfile?.lastName,
              email: activeGuardianProfile?.email,
              phone: activeGuardianProfile?.phone,
              wards: guardianData.wards,
              isAvailable: true,
            }
          : null,
        studentData: studentData
          ? {
              studentId: studentData.id,
              studentNumber: studentData.studentNumber,
              firstName: studentData.firstName,
              lastName: studentData.lastName,
              campus: studentData.currentCampus,
              enrollment: studentData.enrollments[0] || null,
              isIdentityLinked: true,
              isStudentPortalAvailable: portalConfig.isStudentPortalEnabled,
            }
          : null,
        teacherData: teacherStaff
          ? {
              staffProfileId: teacherStaff.id,
              staffNumber: teacherStaff.staffNumber,
              firstName: teacherStaff.firstName,
              lastName: teacherStaff.lastName,
              email: teacherStaff.email,
              phone: teacherStaff.phone,
              designation: teacherStaff.designation,
              status: teacherStaff.status,
              primaryCampus: teacherStaff.primaryCampus
                ? {
                    id: teacherStaff.primaryCampus.id,
                    name: teacherStaff.primaryCampus.name,
                    code: teacherStaff.primaryCampus.code,
                  }
                : null,
              assignmentsCount: teacherStaff.teacherSubjectAssignments.length,
              isAvailable: true,
            }
          : null,
      };
    }

    const primaryGuardian = guardianProfiles[0];
    const resolvedFirstName = primaryGuardian?.firstName || user.firstName;
    const resolvedLastName = primaryGuardian?.lastName || user.lastName;

    return {
      user: {
        id: user.id,
        email: user.email,
        firstName: resolvedFirstName,
        lastName: resolvedLastName,
        isActive: user.isActive,
        isSuspended: user.isSuspended,
      },
      availableExperiences: experiences,
      activeContext,
    };
  }

  // ---------------------------------------------------------------------------
  // GUARDIAN PORTAL SERVICES (ANTI-IDOR & MULTI-WARD)
  // ---------------------------------------------------------------------------

  /**
   * Internal security guard: Authorizes that the caller is a legitimately linked
   * Guardian for the specified ward within the given school/tenant.
   */
  async authorizeGuardianWardAccess(userId: string, wardId: string, targetSchoolId?: string) {
    if (!wardId) {
      throw new BadRequestException("Ward ID is required.");
    }

    const user = await this.resolveActiveUser(userId);

    // Find linked Guardian records for this user
    const guardian = await db.guardian.findFirst({
      where: { userId: user.id },
    });

    if (!guardian) {
      throw new ForbiddenException("Guardian profile not found for authenticated user.");
    }

    // Verify StudentGuardian custody link
    const link = await db.studentGuardian.findFirst({
      where: {
        guardianId: guardian.id,
        studentId: wardId,
      },
      include: {
        student: {
          include: {
            school: true,
            currentCampus: true,
            enrollments: {
              where: { status: EnrollmentStatus.ACTIVE },
              include: {
                class: true,
                classArm: true,
                academicYear: true,
                campus: true,
              },
              orderBy: { createdAt: "desc" },
              take: 1,
            },
          },
        },
      },
    });

    if (!link || !link.student) {
      throw new ForbiddenException(
        "Access denied: You are not authorized as a guardian for this student."
      );
    }

    // Verify school isolation if specified
    if (targetSchoolId && link.student.schoolId !== targetSchoolId) {
      throw new ForbiddenException(
        "Access denied: Student does not belong to the requested school."
      );
    }

    return {
      guardian,
      student: link.student,
      relationship: link,
    };
  }

  /**
   * Guardian Dashboard Summary across all linked wards in the school.
   */
  async getGuardianDashboard(userId: string, schoolId?: string) {
    const context = await this.resolvePortalContext(userId, { schoolId });
    if (!context.activeContext || context.activeContext.activeRole !== "GUARDIAN") {
      throw new ForbiddenException("Guardian portal experience is not active for this school.");
    }

    const wards = context.activeContext.guardianData?.wards || [];
    const wardIds = wards.map((w: any) => w.wardId);
    const activeSchoolId = context.activeContext.activeSchool.id;

    // Aggregate financial snapshot across all wards
    const invoices = await db.finInvoice.findMany({
      where: {
        studentId: { in: wardIds },
        schoolId: activeSchoolId,
        status: { not: FinInvoiceStatus.VOIDED },
      },
      select: {
        id: true,
        studentId: true,
        totalAmount: true,
        paidAmount: true,
        status: true,
        dueDate: true,
      },
    });

    const totalInvoiced = invoices.reduce((sum, inv) => sum + Number(inv.totalAmount), 0);
    const totalPaid = invoices.reduce((sum, inv) => sum + Number(inv.paidAmount), 0);
    const totalOutstanding = Math.max(0, totalInvoiced - totalPaid);

    // Family wallet balance if exists
    const guardianRecord = await db.guardian.findFirst({ where: { userId } });
    let walletBalance = 0;
    if (guardianRecord) {
      const wallet = await db.finFamilyWallet.findFirst({
        where: {
          guardianId: guardianRecord.id,
          schoolId: activeSchoolId,
          status: "ACTIVE",
        },
      });
      if (wallet) {
        walletBalance = Number(wallet.balance);
      }
    }

    // Finalized attendance overview for current term for each ward
    const wardOverviews = await Promise.all(
      wards.map(async (ward: any) => {
        const attendanceRecords = await db.attendanceRecord.findMany({
          where: {
            studentId: ward.wardId,
            schoolId: activeSchoolId,
            register: {
              isFinalized: true, // STRICT: Finalized registers only
              ...(context.activeContext.activeTerm
                ? { termId: context.activeContext.activeTerm.id }
                : {}),
            },
          },
          select: { status: true },
        });

        const totalSessions = attendanceRecords.length;
        const presentCount = attendanceRecords.filter((r) => r.status === "PRESENT").length;
        const absentCount = attendanceRecords.filter((r) => r.status === "ABSENT").length;
        const lateCount = attendanceRecords.filter((r) => r.status === "LATE").length;
        const attendancePercentage =
          totalSessions > 0 ? Math.round(((presentCount + lateCount) / totalSessions) * 100) : null;

        // Count published results
        const publishedResultsCount = await db.subjectResult.count({
          where: {
            enrollment: { studentId: ward.wardId },
            schoolId: activeSchoolId,
            status: ResultStatus.PUBLISHED, // STRICT: Published results only
          },
        });

        // Ward-specific finance
        const wardInvoices = invoices.filter((i) => i.studentId === ward.wardId);
        const wardInvoiced = wardInvoices.reduce((s, i) => s + Number(i.totalAmount), 0);
        const wardPaid = wardInvoices.reduce((s, i) => s + Number(i.paidAmount), 0);
        const wardOutstanding = Math.max(0, wardInvoiced - wardPaid);

        return {
          ...ward,
          attendanceOverview: {
            totalSessions,
            presentCount,
            absentCount,
            lateCount,
            attendancePercentage,
          },
          publishedResultsCount,
          financialOverview: {
            totalInvoiced: wardInvoiced,
            totalPaid: wardPaid,
            outstandingBalance: wardOutstanding,
            hasOverdue: wardInvoices.some(
              (i) => i.status !== "PAID" && new Date(i.dueDate) < new Date()
            ),
          },
        };
      })
    );

    return {
      school: context.activeContext.activeSchool,
      activeTerm: context.activeContext.activeTerm,
      summary: {
        wardsCount: wards.length,
        totalInvoiced,
        totalPaid,
        totalOutstanding,
        walletBalance,
      },
      wards: wardOverviews,
    };
  }

  /**
   * Linked wards list for the authenticated Guardian.
   */
  async getGuardianLinkedWards(userId: string, schoolId?: string) {
    const context = await this.resolvePortalContext(userId, { schoolId });
    if (!context.activeContext || context.activeContext.activeRole !== "GUARDIAN") {
      throw new ForbiddenException("Guardian portal experience is not active for this school.");
    }
    return context.activeContext.guardianData?.wards || [];
  }

  /**
   * Individual ward profile and academic information.
   */
  async getWardProfile(userId: string, wardId: string, schoolId?: string) {
    const { student, relationship } = await this.authorizeGuardianWardAccess(
      userId,
      wardId,
      schoolId
    );

    // Fetch full enrollment history
    const enrollments = await db.studentEnrollment.findMany({
      where: { studentId: student.id, schoolId: student.schoolId },
      include: {
        class: { select: { id: true, name: true, code: true } },
        classArm: { select: { id: true, name: true, code: true } },
        academicYear: { select: { id: true, name: true, code: true } },
        campus: { select: { id: true, name: true, code: true } },
      },
      orderBy: { createdAt: "desc" },
    });

    return {
      ward: {
        id: student.id,
        studentNumber: student.studentNumber,
        firstName: student.firstName,
        lastName: student.lastName,
        middleName: student.middleName,
        gender: student.gender,
        dateOfBirth: student.dateOfBirth,
        nationality: student.nationality,
        admissionDate: student.admissionDate,
        status: student.status,
        photoUrl: student.photoUrl,
        school: {
          id: student.school.id,
          name: student.school.name,
          code: student.school.code,
        },
        currentCampus: student.currentCampus,
        relationship: {
          relationship: relationship.relationship,
          isPrimary: relationship.isPrimary,
          isEmergencyContact: relationship.isEmergencyContact,
        },
      },
      enrollmentHistory: enrollments,
    };
  }

  /**
   * Ward attendance history and summary.
   * INVARIANT: Returns finalized attendance registers only! Drafts are barred.
   */
  async getWardAttendance(
    userId: string,
    wardId: string,
    query: WardAttendanceQueryDto
  ) {
    const { student } = await this.authorizeGuardianWardAccess(
      userId,
      wardId,
      query.schoolId
    );

    const records = await db.attendanceRecord.findMany({
      where: {
        studentId: student.id,
        schoolId: student.schoolId,
        register: {
          isFinalized: true, // STRICT: Finalized registers only
          ...(query.academicYearId ? { academicYearId: query.academicYearId } : {}),
          ...(query.termId ? { termId: query.termId } : {}),
          ...(query.startDate || query.endDate
            ? {
                date: {
                  ...(query.startDate ? { gte: new Date(query.startDate) } : {}),
                  ...(query.endDate ? { lte: new Date(query.endDate) } : {}),
                },
              }
            : {}),
        },
      },
      include: {
        register: {
          select: {
            id: true,
            date: true,
            status: true,
            isFinalized: true,
            academicYearId: true,
            termId: true,
            classId: true,
            classArmId: true,
          },
        },
      },
      orderBy: { register: { date: "desc" } },
    });

    const totalSessions = records.length;
    const presentCount = records.filter((r) => r.status === "PRESENT").length;
    const absentCount = records.filter((r) => r.status === "ABSENT").length;
    const lateCount = records.filter((r) => r.status === "LATE").length;
    const excusedCount = records.filter((r) => r.status === "EXCUSED").length;
    const attendancePercentage =
      totalSessions > 0
        ? Math.round(((presentCount + lateCount) / totalSessions) * 100 * 100) / 100
        : null;

    return {
      studentId: student.id,
      summary: {
        totalSessions,
        presentCount,
        absentCount,
        lateCount,
        excusedCount,
        attendancePercentage,
      },
      records: records.map((r) => ({
        id: r.id,
        date: r.register.date,
        status: r.status,
        excuseReason: r.excuseReason,
        isFinalized: r.register.isFinalized,
      })),
    };
  }

  /**
   * Ward published academic results and report cards.
   * INVARIANT: Published results only. Draft or unapproved results are never exposed.
   */
  async getWardResults(userId: string, wardId: string, query: WardResultsQueryDto) {
    const { student } = await this.authorizeGuardianWardAccess(
      userId,
      wardId,
      query.schoolId
    );

    // 1. Fetch published subject results
    const results = await db.subjectResult.findMany({
      where: {
        enrollment: { studentId: student.id },
        schoolId: student.schoolId,
        status: ResultStatus.PUBLISHED, // STRICT: Published results only
        ...(query.academicYearId ? { academicYearId: query.academicYearId } : {}),
        ...(query.termId ? { termId: query.termId } : {}),
      },
      include: {
        subject: { select: { id: true, name: true, code: true } },
        academicYear: { select: { id: true, name: true, code: true } },
        term: { select: { id: true, name: true, code: true } },
        gradingScale: {
          include: {
            boundaries: {
              orderBy: { minScore: "desc" },
              select: { letterGrade: true, minScore: true, maxScore: true, remark: true },
            },
          },
        },
      },
      orderBy: [{ academicYear: { startDate: "desc" } }, { subject: { name: "asc" } }],
    });

    // 2. Fetch approved report card comments
    const comments = await db.studentReportCardComment.findMany({
      where: {
        studentId: student.id,
        schoolId: student.schoolId,
        status: "APPROVED", // STRICT: Approved comments only
        ...(query.academicYearId ? { academicYearId: query.academicYearId } : {}),
        ...(query.termId ? { termId: query.termId } : {}),
      },
      include: {
        academicYear: { select: { id: true, name: true } },
        term: { select: { id: true, name: true } },
        class: { select: { id: true, name: true } },
      },
      orderBy: { createdAt: "desc" },
    });

    // 3. Fetch published attendance snapshot if exists
    const attendanceSnapshot = await db.attendanceReportCardSnapshot.findFirst({
      where: {
        studentId: student.id,
        schoolId: student.schoolId,
        ...(query.academicYearId ? { academicYearId: query.academicYearId } : {}),
        ...(query.termId ? { termId: query.termId } : {}),
      },
      orderBy: { publishedAt: "desc" },
    });

    return {
      studentId: student.id,
      publishedResultsCount: results.length,
      results: results.map((r) => ({
        id: r.id,
        subject: r.subject,
        academicYear: r.academicYear,
        term: r.term,
        totalScore: r.totalScore ? Number(r.totalScore) : null,
        letterGrade: r.letterGrade,
        remark: r.remark,
        classRank: r.classRank,
        armRank: r.armRank,
        status: r.status,
      })),
      comments: comments.map((c) => ({
        id: c.id,
        term: c.term,
        academicYear: c.academicYear,
        commentText: c.commentText,
        academicSummary: c.academicSummary,
        strengthsNarrative: c.strengthsNarrative,
        areasForGrowth: c.areasForGrowth,
        recommendation: c.recommendation,
        approvedAt: c.approvedAt,
      })),
      attendanceSnapshot: attendanceSnapshot
        ? {
            daysPresent: attendanceSnapshot.daysPresent,
            daysAbsent: attendanceSnapshot.daysAbsent,
            daysLate: attendanceSnapshot.daysLate,
            daysExcused: attendanceSnapshot.daysExcused,
            attendancePercentage: attendanceSnapshot.attendancePercentage
              ? Number(attendanceSnapshot.attendancePercentage)
              : null,
            display: attendanceSnapshot.display,
            publishedAt: attendanceSnapshot.publishedAt,
          }
        : null,
    };
  }

  /**
   * Ward financial overview, invoices, balances, and payment allocations.
   * Reuses authoritative Finance models and calculation invariants.
   */
  async getWardFinance(userId: string, wardId: string, schoolId?: string) {
    const { student, guardian } = await this.authorizeGuardianWardAccess(userId, wardId, schoolId);

    const invoices = await db.finInvoice.findMany({
      where: {
        studentId: student.id,
        schoolId: student.schoolId,
        status: { not: FinInvoiceStatus.VOIDED },
      },
      include: {
        items: {
          select: {
            id: true,
            name: true,
            category: true,
            subtotalAmount: true,
          },
        },
        allocations: {
          include: {
            payment: {
              select: {
                id: true,
                paymentNumber: true,
                channel: true,
                paymentDate: true,
                settlementStatus: true,
                amount: true,
                receipts: {
                  select: { id: true, receiptNumber: true },
                  take: 1,
                },
              },
            },
          },
        },
      },
      orderBy: { dueDate: "desc" },
    });

    // Fetch family wallet for the guardian in this school
    const wallet = await db.finFamilyWallet.findFirst({
      where: {
        guardianId: guardian.id,
        schoolId: student.schoolId,
      },
    });

    const totalInvoiced = invoices.reduce((s, inv) => s + Number(inv.totalAmount), 0);
    const totalPaid = invoices.reduce((s, inv) => s + Number(inv.paidAmount), 0);
    const outstandingBalance = Math.max(0, totalInvoiced - totalPaid);

    return {
      studentId: student.id,
      summary: {
        totalInvoiced,
        totalPaid,
        outstandingBalance,
      },
      wallet: wallet
        ? {
            id: wallet.id,
            walletNumber: wallet.walletNumber,
            balance: Number(wallet.balance),
            status: wallet.status,
            currency: wallet.currency,
          }
        : null,
      invoices: invoices.map((inv) => ({
        id: inv.id,
        invoiceNumber: inv.invoiceNumber,
        status: inv.status,
        totalAmount: Number(inv.totalAmount),
        paidAmount: Number(inv.paidAmount),
        outstandingAmount: Math.max(0, Number(inv.totalAmount) - Number(inv.paidAmount)),
        dueDate: inv.dueDate,
        issueDate: inv.createdAt,
        items: inv.items.map((item) => ({
          id: item.id,
          name: item.name,
          category: item.category,
          amount: Number(item.subtotalAmount),
        })),
        payments: inv.allocations.map((alloc) => {
          const isConfirmed = alloc.payment.settlementStatus === "CONFIRMED";
          const linkedReceipt = isConfirmed ? alloc.payment.receipts?.[0] || null : null;
          return {
            allocationId: alloc.id,
            allocatedAmount: Number(alloc.allocatedAmount),
            paymentNumber: alloc.payment.paymentNumber,
            channel: alloc.payment.channel,
            paymentDate: alloc.payment.paymentDate,
            settlementStatus: alloc.payment.settlementStatus,
            receiptId: linkedReceipt?.id || null,
            receiptNumber: linkedReceipt?.receiptNumber || null,
          };
        }),
      })),
    };
  }

  /**
   * Guardian Ward Timetable: returns the published weekly class timetable for the selected ward.
   * Gated strictly to verified guardians of the ward with Anti-IDOR enforcement.
   */
  async getWardTimetable(
    userId: string,
    wardId: string,
    queryOrSchoolId?: WardTimetableQueryDto | string,
    legacyTermId?: string
  ) {
    const query: WardTimetableQueryDto =
      typeof queryOrSchoolId === "string"
        ? { schoolId: queryOrSchoolId, termId: legacyTermId }
        : queryOrSchoolId || {};

    const { student } = await this.authorizeGuardianWardAccess(userId, wardId, query.schoolId);

    const activeEnrollment = student.enrollments[0];
    if (!activeEnrollment) {
      return {
        wardId: student.id,
        studentName: `${student.firstName} ${student.lastName}`,
        studentNumber: student.studentNumber,
        classId: null,
        className: null,
        classArmId: null,
        classArmName: null,
        academicTermId: null,
        academicTermName: null,
        academicYearName: null,
        isPublished: false,
        schedule: null,
        entries: [],
        gridSummary: { totalAllocations: 0, daysCount: 0 },
      };
    }

    const termId = query.termId || query.academicTermId;
    let academicTerm: any = null;
    if (termId) {
      academicTerm = await db.academicTerm.findUnique({
        where: { id: termId },
        include: { academicYear: true },
      });
    } else {
      const { activeTerm } = await this.resolveActiveAcademicContext(student.schoolId);
      academicTerm = activeTerm;
    }

    const academicTermId = academicTerm?.id || undefined;

    const where: any = {
      tenantId: student.tenantId,
      schoolId: student.schoolId,
      ...(academicTermId ? { academicTermId } : {}),
      classId: activeEnrollment.class.id,
      schedule: { status: "PUBLISHED" },
    };
    if (activeEnrollment.classArmId) {
      where.OR = [{ classArmId: activeEnrollment.classArmId }, { classArmId: null }];
    }

    const entries = await db.timetableAllocationEntry.findMany({
      where,
      include: {
        class: true,
        classArm: true,
        subject: true,
        teacher: true,
        venue: true,
        periodSlot: true,
        schedule: true,
      },
      orderBy: [{ dayOfWeek: "asc" }, { startMinute: "asc" }],
    });

    const schedule =
      entries.length > 0 && entries[0].schedule
        ? entries[0].schedule
        : await db.timetableSchedule.findFirst({
            where: {
              tenantId: student.tenantId,
              schoolId: student.schoolId,
              ...(academicTermId ? { academicTermId } : {}),
              status: "PUBLISHED",
            },
          });

    return {
      wardId: student.id,
      studentName: `${student.firstName} ${student.lastName}`,
      studentNumber: student.studentNumber,
      classId: activeEnrollment.class.id,
      className: activeEnrollment.class.name,
      classArmId: activeEnrollment.classArm?.id || null,
      classArmName: activeEnrollment.classArm?.name || null,
      academicTermId: academicTermId || null,
      academicTermName: academicTerm?.name || null,
      academicYearName: academicTerm?.academicYear?.name || null,
      isPublished: Boolean(schedule),
      schedule: schedule
        ? {
            id: schedule.id,
            name: schedule.name,
            status: schedule.status,
            bellScheduleId: schedule.bellScheduleId,
            publishedAt: schedule.publishedAt,
          }
        : null,
      entries: entries.map((e) => ({
        id: e.id,
        dayOfWeek: parseDayOfWeekNumber(e.dayOfWeek),
        dayOfWeekEnum: e.dayOfWeek,
        startMinute: e.startMinute,
        endMinute: e.endMinute,
        subjectId: e.subjectId,
        subjectName: e.subject?.name,
        subjectCode: e.subject?.code,
        staffProfileId: e.staffProfileId,
        teacherName: e.teacher ? `${e.teacher.firstName} ${e.teacher.lastName}` : null,
        venueId: e.venueId,
        venueName: e.venue?.name,
        periodSlotId: e.periodSlotId,
        periodName: e.periodSlot?.name,
        periodType: e.periodSlot?.slotType,
      })),
      gridSummary: {
        totalAllocations: entries.length,
        daysCount: new Set(entries.map((e) => e.dayOfWeek)).size,
      },
    };
  }

  // ---------------------------------------------------------------------------
  // STUDENT PORTAL SERVICES (PERSONAL DATA ISOLATION & POLICY GATING)
  // ---------------------------------------------------------------------------

  /**
   * Internal security guard: Authorizes authenticated Student identity.
   * Enforces that students only access their personal record and validates
   * school-level portal availability configuration.
   */
  async authorizeStudentAccess(userId: string, targetSchoolId?: string) {
    const user = await this.resolveActiveUser(userId);

    const student = await db.student.findFirst({
      where: {
        userId: user.id,
        ...(targetSchoolId ? { schoolId: targetSchoolId } : {}),
      },
      include: {
        school: true,
        currentCampus: true,
        enrollments: {
          where: { status: EnrollmentStatus.ACTIVE },
          include: {
            class: true,
            classArm: true,
            academicYear: true,
            campus: true,
          },
          orderBy: { createdAt: "desc" },
          take: 1,
        },
      },
    });

    if (!student) {
      throw new ForbiddenException(
        "Student portal identity not found for authenticated user in this school."
      );
    }

    // Check school configuration
    const config = await this.getSchoolPortalConfig(student.tenantId, student.schoolId);
    if (!config.isStudentPortalEnabled) {
      throw new ForbiddenException(
        "Student portal access is currently disabled by school administration."
      );
    }

    // Enforce Step 4.4 student portal access governance (Parental Hold / Suspension / Deprovisioning)
    const accessRecord = await db.studentPortalAccess.findUnique({
      where: {
        tenantId_schoolId_studentId: {
          tenantId: student.tenantId,
          schoolId: student.schoolId,
          studentId: student.id,
        },
      },
    });
    if (accessRecord) {
      if (accessRecord.isParentHold || accessRecord.status === "PARENT_HOLD") {
        throw new ForbiddenException(
          "Student portal access is currently paused by a guardian (Parental Hold)."
        );
      }
      if (accessRecord.isSuspended || accessRecord.status === "SUSPENDED") {
        throw new ForbiddenException(
          "Student portal access has been suspended by school administration."
        );
      }
      if (accessRecord.status === "DEPROVISIONED") {
        throw new ForbiddenException(
          "Student portal account has been deprovisioned by school administration."
        );
      }
    }

    return { student, config };
  }

  /**
   * Student Dashboard Summary.
   */
  async getStudentDashboard(userId: string, schoolId?: string) {
    const { student, config } = await this.authorizeStudentAccess(userId, schoolId);

    // Active term and year authoritatively
    const { activeTerm } = await this.resolveActiveAcademicContext(student.schoolId);

    // Attendance summary (finalized only, strictly gated by allowStudentAttendanceView policy)
    let attendanceSummary = null;
    if (config.allowStudentAttendanceView) {
      const attendanceRecords = await db.attendanceRecord.findMany({
        where: {
          studentId: student.id,
          schoolId: student.schoolId,
          register: {
            isFinalized: true, // STRICT: Finalized registers only
            ...(activeTerm ? { termId: activeTerm.id } : {}),
          },
        },
        select: { status: true },
      });

      const totalSessions = attendanceRecords.length;
      const presentCount = attendanceRecords.filter((r) => r.status === "PRESENT").length;
      const lateCount = attendanceRecords.filter((r) => r.status === "LATE").length;
      const attendancePercentage =
        totalSessions > 0 ? Math.round(((presentCount + lateCount) / totalSessions) * 100) : null;

      attendanceSummary = {
        totalSessions,
        attendancePercentage,
      };
    }

    // Published results count (strictly gated by allowStudentReportCardView policy)
    let academicsSummary = null;
    if (config.allowStudentReportCardView) {
      const publishedResultsCount = await db.subjectResult.count({
        where: {
          enrollment: { studentId: student.id },
          schoolId: student.schoolId,
          status: ResultStatus.PUBLISHED, // STRICT: Published results only
        },
      });
      academicsSummary = {
        publishedResultsCount,
      };
    }

    // Financial overview (strictly gated by allowStudentFinancials policy)
    let financialSummary = null;
    if (config.allowStudentFinancials) {
      const invoices = await db.finInvoice.findMany({
        where: {
          studentId: student.id,
          schoolId: student.schoolId,
          status: { not: FinInvoiceStatus.VOIDED },
        },
        select: { totalAmount: true, paidAmount: true },
      });
      const totalInvoiced = invoices.reduce((s, i) => s + Number(i.totalAmount), 0);
      const totalPaid = invoices.reduce((s, i) => s + Number(i.paidAmount), 0);
      financialSummary = {
        totalInvoiced,
        totalPaid,
        outstandingBalance: Math.max(0, totalInvoiced - totalPaid),
      };
    }

    return {
      school: {
        id: student.school.id,
        name: student.school.name,
        code: student.school.code,
      },
      student: {
        id: student.id,
        studentNumber: student.studentNumber,
        firstName: student.firstName,
        lastName: student.lastName,
        photoUrl: student.photoUrl,
        campus: student.currentCampus,
        enrollment: student.enrollments[0] || null,
      },
      activeTerm: activeTerm
        ? {
            id: activeTerm.id,
            name: activeTerm.name,
            code: activeTerm.code,
            academicYear: {
              id: activeTerm.academicYear.id,
              name: activeTerm.academicYear.name,
              code: activeTerm.academicYear.code,
            },
          }
        : null,
      attendanceSummary,
      academicsSummary,
      attendance: attendanceSummary,
      academics: academicsSummary,
      financialSummary,
    };
  }

  /**
   * Student Personal Profile.
   */
  async getStudentProfile(userId: string, schoolId?: string) {
    const { student } = await this.authorizeStudentAccess(userId, schoolId);

    const enrollments = await db.studentEnrollment.findMany({
      where: { studentId: student.id, schoolId: student.schoolId },
      include: {
        class: { select: { id: true, name: true, code: true } },
        classArm: { select: { id: true, name: true, code: true } },
        academicYear: { select: { id: true, name: true, code: true } },
        campus: { select: { id: true, name: true, code: true } },
      },
      orderBy: { createdAt: "desc" },
    });

    return {
      profile: {
        id: student.id,
        studentNumber: student.studentNumber,
        firstName: student.firstName,
        lastName: student.lastName,
        middleName: student.middleName,
        gender: student.gender,
        dateOfBirth: student.dateOfBirth,
        nationality: student.nationality,
        admissionDate: student.admissionDate,
        status: student.status,
        photoUrl: student.photoUrl,
        school: {
          id: student.school.id,
          name: student.school.name,
          code: student.school.code,
        },
        currentCampus: student.currentCampus,
      },
      enrollments,
    };
  }

  /**
   * Student Personal Attendance History.
   * INVARIANT: Finalized only. Gated by allowStudentAttendanceView policy.
   */
  async getStudentAttendance(userId: string, query: StudentAttendanceQueryDto) {
    const { student, config } = await this.authorizeStudentAccess(userId, query.schoolId);

    if (!config.allowStudentAttendanceView) {
      throw new ForbiddenException(
        "Student attendance viewing is disabled by school policy."
      );
    }

    const records = await db.attendanceRecord.findMany({
      where: {
        studentId: student.id,
        schoolId: student.schoolId,
        register: {
          isFinalized: true, // STRICT: Finalized registers only
          ...(query.academicYearId ? { academicYearId: query.academicYearId } : {}),
          ...(query.termId ? { termId: query.termId } : {}),
          ...(query.startDate || query.endDate
            ? {
                date: {
                  ...(query.startDate ? { gte: new Date(query.startDate) } : {}),
                  ...(query.endDate ? { lte: new Date(query.endDate) } : {}),
                },
              }
            : {}),
        },
      },
      include: {
        register: {
          select: {
            id: true,
            date: true,
            isFinalized: true,
          },
        },
      },
      orderBy: { register: { date: "desc" } },
    });

    const totalSessions = records.length;
    const presentCount = records.filter((r) => r.status === "PRESENT").length;
    const absentCount = records.filter((r) => r.status === "ABSENT").length;
    const lateCount = records.filter((r) => r.status === "LATE").length;
    const excusedCount = records.filter((r) => r.status === "EXCUSED").length;
    const attendancePercentage =
      totalSessions > 0
        ? Math.round(((presentCount + lateCount) / totalSessions) * 100 * 100) / 100
        : null;

    return {
      studentId: student.id,
      summary: {
        totalSessions,
        presentCount,
        absentCount,
        lateCount,
        excusedCount,
        attendancePercentage,
      },
      records: records.map((r) => ({
        id: r.id,
        date: r.register.date,
        status: r.status,
        excuseReason: r.excuseReason,
      })),
    };
  }

  /**
   * Student Published Results & Report Cards.
   * INVARIANT: Published only. Gated by allowStudentReportCardView policy.
   */
  async getStudentResults(userId: string, query: StudentResultsQueryDto) {
    const { student, config } = await this.authorizeStudentAccess(userId, query.schoolId);

    if (!config.allowStudentReportCardView) {
      throw new ForbiddenException(
        "Student report card viewing is disabled by school policy."
      );
    }

    const results = await db.subjectResult.findMany({
      where: {
        enrollment: { studentId: student.id },
        schoolId: student.schoolId,
        status: ResultStatus.PUBLISHED, // STRICT: Published results only
        ...(query.academicYearId ? { academicYearId: query.academicYearId } : {}),
        ...(query.termId ? { termId: query.termId } : {}),
      },
      include: {
        subject: { select: { id: true, name: true, code: true } },
        academicYear: { select: { id: true, name: true } },
        term: { select: { id: true, name: true } },
      },
      orderBy: [{ academicYear: { startDate: "desc" } }, { subject: { name: "asc" } }],
    });

    const comments = await db.studentReportCardComment.findMany({
      where: {
        studentId: student.id,
        schoolId: student.schoolId,
        status: "APPROVED", // STRICT: Approved comments only
        ...(query.academicYearId ? { academicYearId: query.academicYearId } : {}),
        ...(query.termId ? { termId: query.termId } : {}),
      },
      include: {
        term: { select: { id: true, name: true } },
        academicYear: { select: { id: true, name: true } },
      },
      orderBy: { createdAt: "desc" },
    });

    return {
      studentId: student.id,
      results: results.map((r) => ({
        id: r.id,
        subject: r.subject,
        academicYear: r.academicYear,
        term: r.term,
        totalScore: r.totalScore ? Number(r.totalScore) : null,
        letterGrade: r.letterGrade,
        remark: r.remark,
        classRank: r.classRank,
        armRank: r.armRank,
      })),
      comments: comments.map((c) => ({
        id: c.id,
        term: c.term,
        academicYear: c.academicYear,
        commentText: c.commentText,
        academicSummary: c.academicSummary,
        recommendation: c.recommendation,
      })),
    };
  }

  /**
   * Student Financial Information.
   * Gated by allowStudentFinancials policy.
   */
  async getStudentFinance(userId: string, schoolId?: string) {
    const { student, config } = await this.authorizeStudentAccess(userId, schoolId);

    if (!config.allowStudentFinancials) {
      throw new ForbiddenException(
        "Student financial visibility is disabled by school policy."
      );
    }

    const invoices = await db.finInvoice.findMany({
      where: {
        studentId: student.id,
        schoolId: student.schoolId,
        status: { not: FinInvoiceStatus.VOIDED },
      },
      include: {
        items: {
          select: { id: true, name: true, category: true, subtotalAmount: true },
        },
      },
      orderBy: { dueDate: "desc" },
    });

    const totalInvoiced = invoices.reduce((s, inv) => s + Number(inv.totalAmount), 0);
    const totalPaid = invoices.reduce((s, inv) => s + Number(inv.paidAmount), 0);
    const outstandingBalance = Math.max(0, totalInvoiced - totalPaid);

    const disbursedRefunds = await db.finRefund.findMany({
      where: {
        tenantId: student.tenantId,
        schoolId: student.schoolId,
        status: "DISBURSED",
        payment: {
          studentId: student.id,
        },
      },
      include: {
        payment: { select: { paymentNumber: true } },
        invoice: { select: { id: true, invoiceNumber: true } },
      },
      orderBy: [{ disbursedAt: "desc" }, { createdAt: "desc" }],
      take: 50,
    });

    return {
      studentId: student.id,
      summary: {
        totalInvoiced,
        totalPaid,
        outstandingBalance,
      },
      invoices: invoices.map((inv) => ({
        id: inv.id,
        invoiceNumber: inv.invoiceNumber,
        status: inv.status,
        totalAmount: Number(inv.totalAmount),
        paidAmount: Number(inv.paidAmount),
        outstandingAmount: Math.max(0, Number(inv.totalAmount) - Number(inv.paidAmount)),
        dueDate: inv.dueDate,
        items: inv.items.map((item) => ({
          id: item.id,
          name: item.name,
          category: item.category,
          amount: Number(item.subtotalAmount),
        })),
      })),
      refunds: disbursedRefunds.map((r: any) => ({
        id: r.id,
        refundNumber: r.refundNumber,
        refundDate: r.disbursedAt || r.createdAt,
        amount: Number(r.amount),
        currency: r.currency || "NGN",
        channel: r.disbursementChannel || "Bank Transfer",
        payoutReference: r.disbursementReference || "—",
        reason: r.reason || "Refund",
        paymentNumber: r.payment?.paymentNumber || null,
        invoiceNumber: r.invoice?.invoiceNumber || null,
      })),
    };
  }

  /**
   * Student Learning Context (enrolled subjects, assigned curriculum, CBT exams).
   */
  async getStudentLearning(userId: string, query: StudentLearningQueryDto) {
    const { student } = await this.authorizeStudentAccess(userId, query.schoolId);

    const activeEnrollment = student.enrollments[0];
    if (!activeEnrollment) {
      return {
        studentId: student.id,
        enrollment: null,
        subjects: [],
        cbtAttempts: [],
      };
    }

    // Fetch class subject offerings and active elective selections
    const [rawSubjectOfferings, activeSelections] = await Promise.all([
      db.classSubjectOffering.findMany({
        where: {
          classId: activeEnrollment.classId,
          schoolId: student.schoolId,
          academicYearId: activeEnrollment.academicYearId,
          status: "ACTIVE",
        },
        include: {
          subject: true,
        },
      }),
      db.studentSubjectSelection.findMany({
        where: {
          enrollmentId: activeEnrollment.id,
          status: "ACTIVE",
        },
        select: { classSubjectOfferingId: true },
      }),
    ]);

    const activeSelectionIds = new Set(activeSelections.map((s) => s.classSubjectOfferingId));
    const subjectOfferings = rawSubjectOfferings.filter((offering) =>
      isStudentEligibleForOffering(activeEnrollment, offering, activeSelectionIds)
    );

    // Fetch student's CBT examination attempts
    const cbtAttempts = await db.cBTAttempt.findMany({
      where: {
        studentId: student.id,
        schoolId: student.schoolId,
      },
      include: {
        exam: {
          select: {
            id: true,
            title: true,
            durationMinutes: true,
            status: true,
          },
        },
      },
      orderBy: { startedAt: "desc" },
      take: 10,
    });

    return {
      studentId: student.id,
      enrollment: {
        class: activeEnrollment.class,
        classArm: activeEnrollment.classArm,
        academicYear: activeEnrollment.academicYear,
        campus: activeEnrollment.campus,
      },
      subjects: subjectOfferings.map((so) => ({
        id: so.subject.id,
        name: so.subject.name,
        code: so.subject.code,
        offeringType: so.offeringType,
      })),
      cbtAttempts: cbtAttempts.map((ca) => ({
        id: ca.id,
        examTitle: ca.exam.title,
        durationMinutes: ca.exam.durationMinutes,
        status: ca.status,
        score: ca.totalScore !== null && ca.totalScore !== undefined ? Number(ca.totalScore) : null,
        percentage: ca.percentage !== null && ca.percentage !== undefined ? Number(ca.percentage) : null,
        isPassed: ca.isPassed ?? null,
        startedAt: ca.startedAt,
        submittedAt: ca.submittedAt,
      })),
    };
  }

  /**
   * Student Timetable: Published class schedule for the authenticated student.
   * Only returns schedule entries when schedule status is PUBLISHED.
   * Enforces Anti-IDOR (student can only access their own schedule) and
   * verifies isStudentPortalEnabled school policy.
   */
  async getStudentTimetable(userId: string, query: StudentTimetableQueryDto = {}) {
    const { student } = await this.authorizeStudentAccess(userId, query.schoolId);

    const activeEnrollment = student.enrollments[0];
    if (!activeEnrollment) {
      return {
        studentId: student.id,
        studentName: `${student.firstName} ${student.lastName}`,
        studentNumber: student.studentNumber,
        classId: null,
        className: null,
        classArmId: null,
        classArmName: null,
        academicTermId: null,
        academicTermName: null,
        academicYearName: null,
        isPublished: false,
        schedule: null,
        entries: [],
        gridSummary: { totalAllocations: 0, daysCount: 0 },
      };
    }

    const termId = query.termId || query.academicTermId;
    let academicTerm: any = null;
    if (termId) {
      academicTerm = await db.academicTerm.findUnique({
        where: { id: termId },
        include: { academicYear: true },
      });
    } else {
      const { activeTerm } = await this.resolveActiveAcademicContext(student.schoolId);
      academicTerm = activeTerm;
    }

    const academicTermId = academicTerm?.id || undefined;

    const where: any = {
      tenantId: student.tenantId,
      schoolId: student.schoolId,
      ...(academicTermId ? { academicTermId } : {}),
      classId: activeEnrollment.class.id,
      schedule: { status: "PUBLISHED" },
    };
    if (activeEnrollment.classArmId) {
      where.OR = [{ classArmId: activeEnrollment.classArmId }, { classArmId: null }];
    }

    const entries = await db.timetableAllocationEntry.findMany({
      where,
      include: {
        class: true,
        classArm: true,
        subject: true,
        teacher: true,
        venue: true,
        periodSlot: true,
        schedule: true,
      },
      orderBy: [{ dayOfWeek: "asc" }, { startMinute: "asc" }],
    });

    const schedule =
      entries.length > 0 && entries[0].schedule
        ? entries[0].schedule
        : await db.timetableSchedule.findFirst({
            where: {
              tenantId: student.tenantId,
              schoolId: student.schoolId,
              ...(academicTermId ? { academicTermId } : {}),
              status: "PUBLISHED",
            },
          });

    return {
      studentId: student.id,
      studentName: `${student.firstName} ${student.lastName}`,
      studentNumber: student.studentNumber,
      classId: activeEnrollment.class.id,
      className: activeEnrollment.class.name,
      classArmId: activeEnrollment.classArm?.id || null,
      classArmName: activeEnrollment.classArm?.name || null,
      academicTermId: academicTermId || null,
      academicTermName: academicTerm?.name || null,
      academicYearName: academicTerm?.academicYear?.name || null,
      isPublished: Boolean(schedule),
      schedule: schedule
        ? {
            id: schedule.id,
            name: schedule.name,
            status: schedule.status,
            bellScheduleId: schedule.bellScheduleId,
            publishedAt: schedule.publishedAt,
          }
        : null,
      entries: entries.map((e) => ({
        id: e.id,
        dayOfWeek: parseDayOfWeekNumber(e.dayOfWeek),
        dayOfWeekEnum: e.dayOfWeek,
        startMinute: e.startMinute,
        endMinute: e.endMinute,
        subjectId: e.subjectId,
        subjectName: e.subject?.name,
        subjectCode: e.subject?.code,
        staffProfileId: e.staffProfileId,
        teacherName: e.teacher ? `${e.teacher.firstName} ${e.teacher.lastName}` : null,
        venueId: e.venueId,
        venueName: e.venue?.name,
        periodSlotId: e.periodSlotId,
        periodName: e.periodSlot?.name,
        periodType: e.periodSlot?.slotType,
      })),
      gridSummary: {
        totalAllocations: entries.length,
        daysCount: new Set(entries.map((e) => e.dayOfWeek)).size,
      },
    };
  }

  // ---------------------------------------------------------------------------
  // ADMIN PORTAL SCHOOL CONFIGURATION
  // ---------------------------------------------------------------------------

  /**
   * Retrieves a school's portal configuration (Admin only).
   */
  async getPortalSchoolConfigForAdmin(adminUserId: string, schoolId: string) {
    const { school } = await this.authorizeSchoolAdmin(adminUserId, schoolId);
    const config = await this.getSchoolPortalConfig(school.tenantId, school.id);
    return {
      schoolId: school.id,
      schoolName: school.name,
      ...config,
    };
  }

  /**
   * Updates a school's portal configuration (Admin only).
   */
  async updatePortalSchoolConfig(adminUserId: string, dto: UpdatePortalSchoolConfigDto) {
    const { school } = await this.authorizeSchoolAdmin(adminUserId, dto.schoolId);

    const updated = await db.portalSchoolConfig.upsert({
      where: {
        tenantId_schoolId: {
          tenantId: school.tenantId,
          schoolId: school.id,
        },
      },
      create: {
        tenantId: school.tenantId,
        schoolId: school.id,
        isStudentPortalEnabled: dto.isStudentPortalEnabled ?? false,
        allowStudentFinancials: dto.allowStudentFinancials ?? false,
        allowStudentAttendanceView: dto.allowStudentAttendanceView ?? true,
        allowStudentReportCardView: dto.allowStudentReportCardView ?? true,
        allowGuardianManagedAccess: dto.allowGuardianManagedAccess ?? false,
        allowStudentSelfServiceAccess: dto.allowStudentSelfServiceAccess ?? false,
        approvalPolicy: dto.approvalPolicy ?? StudentAccessApprovalPolicy.MANDATORY_ADMIN_APPROVAL,
        studentEligibilityMode: dto.studentEligibilityMode ?? StudentEligibilityMode.STAGE_GRADE_FILTER,
        minimumClassDisplayOrder: dto.minimumClassDisplayOrder ?? null,
        requireGuardianEmailForIndependent: dto.requireGuardianEmailForIndependent ?? true,
        updatedByUserId: adminUserId,
      },
      update: {
        ...(dto.isStudentPortalEnabled !== undefined
          ? { isStudentPortalEnabled: dto.isStudentPortalEnabled }
          : {}),
        ...(dto.allowStudentFinancials !== undefined
          ? { allowStudentFinancials: dto.allowStudentFinancials }
          : {}),
        ...(dto.allowStudentAttendanceView !== undefined
          ? { allowStudentAttendanceView: dto.allowStudentAttendanceView }
          : {}),
        ...(dto.allowStudentReportCardView !== undefined
          ? { allowStudentReportCardView: dto.allowStudentReportCardView }
          : {}),
        ...(dto.allowGuardianManagedAccess !== undefined
          ? { allowGuardianManagedAccess: dto.allowGuardianManagedAccess }
          : {}),
        ...(dto.allowStudentSelfServiceAccess !== undefined
          ? { allowStudentSelfServiceAccess: dto.allowStudentSelfServiceAccess }
          : {}),
        ...(dto.approvalPolicy !== undefined
          ? { approvalPolicy: dto.approvalPolicy }
          : {}),
        ...(dto.studentEligibilityMode !== undefined
          ? { studentEligibilityMode: dto.studentEligibilityMode }
          : {}),
        ...(dto.minimumClassDisplayOrder !== undefined
          ? { minimumClassDisplayOrder: dto.minimumClassDisplayOrder }
          : {}),
        ...(dto.requireGuardianEmailForIndependent !== undefined
          ? { requireGuardianEmailForIndependent: dto.requireGuardianEmailForIndependent }
          : {}),
        updatedByUserId: adminUserId,
      },
    });

    return {
      schoolId: school.id,
      schoolName: school.name,
      isStudentPortalEnabled: updated.isStudentPortalEnabled,
      allowStudentFinancials: updated.allowStudentFinancials,
      allowStudentAttendanceView: updated.allowStudentAttendanceView,
      allowStudentReportCardView: updated.allowStudentReportCardView,
      allowGuardianManagedAccess: updated.allowGuardianManagedAccess,
      allowStudentSelfServiceAccess: updated.allowStudentSelfServiceAccess,
      approvalPolicy: updated.approvalPolicy,
      studentEligibilityMode: updated.studentEligibilityMode,
      minimumClassDisplayOrder: updated.minimumClassDisplayOrder,
      requireGuardianEmailForIndependent: updated.requireGuardianEmailForIndependent,
      updatedAt: updated.updatedAt,
    };
  }

  // ---------------------------------------------------------------------------
  // TEACHER PORTAL SERVICES (IDENTITY RESOLUTION, ANTI-IDOR & DASHBOARD)
  // ---------------------------------------------------------------------------

  /**
   * Internal security guard: Authorizes authenticated Teacher identity.
   * Validates linked StaffProfile, active employment status, tenant membership,
   * Teacher role assignment, and school access permissions.
   */
  async authorizeTeacherAccess(userId: string, targetSchoolId?: string) {
    if (!userId) {
      throw new ForbiddenException("Missing authenticated user identity.");
    }

    const user = await this.resolveActiveUser(userId);

    // Find linked active teaching StaffProfile
    const staffWhere: any = {
      userId: user.id,
      status: StaffStatus.ACTIVE,
      staffType: StaffType.TEACHING,
    };
    if (targetSchoolId) {
      staffWhere.schoolId = targetSchoolId;
    }

    const staff = await db.staffProfile.findFirst({
      where: staffWhere,
      include: {
        school: { select: { id: true, name: true, code: true, tenantId: true } },
        primaryCampus: { select: { id: true, name: true, code: true } },
      },
    });

    if (!staff) {
      const existingStaff = await db.staffProfile.findFirst({
        where: targetSchoolId ? { userId: user.id, schoolId: targetSchoolId } : { userId: user.id },
      });
      if (existingStaff && existingStaff.staffType !== StaffType.TEACHING) {
        throw new ForbiddenException("Staff profile is not a teaching staff member.");
      }
      if (existingStaff && existingStaff.status !== StaffStatus.ACTIVE) {
        throw new ForbiddenException(
          `Teaching staff profile is not active (current status: ${existingStaff.status}).`
        );
      }
      throw new ForbiddenException(
        "No active teaching staff profile found for authenticated user in this school."
      );
    }

    // Role & authorization check
    const isSuperAdmin = user.platformRole === PlatformRole.SUPER_ADMIN;
    if (isSuperAdmin) {
      await this.supportAccessService.assertSupportReadAccess(userId, staff.schoolId, {
        resource: "portal-access/staff",
        sensitive: true,
      });
    } else {
      const membership = user.tenantMemberships.find(
        (m) => m.tenantId === staff.tenantId && m.status === "ACTIVE"
      );
      if (!membership) {
        throw new ForbiddenException("User does not belong to this organization.");
      }

      const roleCodes = extractRolesForSchool(membership.roleAssignments, staff.schoolId, staff.tenantId);
      const hasTeacherRole = roleCodes.includes("TEACHER") || roleCodes.includes("SCHOOL_ADMIN");
      if (!hasTeacherRole) {
        throw new ForbiddenException("User lacks required Teacher role assignment.");
      }

      const hasSchoolAccess = user.schoolAccess.some(
        (sa) => sa.schoolId === staff.schoolId && sa.status === "ACTIVE"
      );
      if (!hasSchoolAccess) {
        throw new ForbiddenException("User lacks active authorization for this school.");
      }
    }

    return { user, staff, school: staff.school };
  }

  /**
   * Generates authoritative Teacher Dashboard metrics and cohort workload summary.
   * Derives 4 operational metrics:
   * A. Distinct Assigned Class Cohorts
   * B. Today's Roll-Call Register Status
   * C. Gradebook Submission Workload
   * D. Distinct Enrolled Students Under Instruction
   */
  async getTeacherDashboard(userId: string, schoolId?: string, requestedDate?: string) {
    if (requestedDate !== undefined && requestedDate !== null && requestedDate !== "") {
      if (!isValidGregorianDate(requestedDate)) {
        throw new BadRequestException("Invalid date parameter format. Expected valid Gregorian date in YYYY-MM-DD format.");
      }
    }

    const { staff, school } = await this.authorizeTeacherAccess(userId, schoolId);

    // Active term and year authoritatively
    const { activeTerm, activeYear } = await this.resolveActiveAcademicContext(school.id);

    // Query teacher's active teaching assignments in this school
    const assignments = await db.teacherSubjectAssignment.findMany({
      where: {
        staffProfileId: staff.id,
        schoolId: school.id,
        status: AssignmentStatus.ACTIVE,
        ...(activeYear ? { academicYearId: activeYear.id } : {}),
      },
      include: {
        subject: { select: { id: true, name: true, code: true } },
        class: { select: { id: true, name: true, code: true } },
        classArm: {
          select: {
            id: true,
            name: true,
            code: true,
            campus: { select: { id: true, name: true, code: true } },
          },
        },
        academicYear: { select: { id: true, name: true, code: true } },
      },
      orderBy: [
        { class: { name: "asc" } },
        { classArm: { name: "asc" } },
        { subject: { name: "asc" } },
      ],
    });

    // Metric A & Cohort mapping: Group assignments into distinct cohorts
    // Unique cohort key: ${classId}::${classArmId || 'ALL'}
    const cohortMap = new Map<string, {
      cohortKey: string;
      classId: string;
      className: string;
      classCode: string;
      classArmId: string | null;
      classArmName: string | null;
      classArmCode: string | null;
      campusName: string | null;
      enrolledStudents: number;
      todayAttendance: {
        isRecorded: boolean;
        isFinalized: boolean;
        status: "FINALIZED" | "DRAFT" | "UNRECORDED";
      };
      subjects: Array<{
        assignmentId: string;
        subjectId: string;
        subjectName: string;
        subjectCode: string;
        role: string;
        gradebookStatus: "APPROVED" | "SUBMITTED" | "DRAFT" | "UNSTARTED";
      }>;
    }>();

    for (const a of assignments) {
      const armId = a.classArmId || null;
      const key = `${a.classId}::${armId || "ALL"}`;
      if (!cohortMap.has(key)) {
        cohortMap.set(key, {
          cohortKey: key,
          classId: a.classId,
          className: a.class.name,
          classCode: a.class.code,
          classArmId: armId,
          classArmName: a.classArm ? a.classArm.name : null,
          classArmCode: a.classArm ? a.classArm.code : null,
          campusName: a.classArm?.campus ? a.classArm.campus.name : (staff.primaryCampus ? staff.primaryCampus.name : null),
          enrolledStudents: 0,
          todayAttendance: {
            isRecorded: false,
            isFinalized: false,
            status: "UNRECORDED",
          },
          subjects: [],
        });
      }
      cohortMap.get(key)!.subjects.push({
        assignmentId: a.id,
        subjectId: a.subject.id,
        subjectName: a.subject.name,
        subjectCode: a.subject.code,
        role: a.role,
        gradebookStatus: "UNSTARTED",
      });
    }

    const assignedClassIds = Array.from(new Set(assignments.map((a) => a.classId)));

    // Metric B: Today's Roll-Call Status (derives date in operational timezone unless explicitly requested)
    const operationalTz = process.env.OPERATIONAL_TIMEZONE || "Africa/Lagos";
    const targetDateStr = requestedDate
      ? requestedDate
      : new Intl.DateTimeFormat("en-CA", {
          timeZone: operationalTz,
          year: "numeric",
          month: "2-digit",
          day: "2-digit",
        }).format(new Date());

    const rosterService = new AttendanceRosterService();
    const todayDateOnly = rosterService.normalizeDate(targetDateStr);

    const todayRegisters = (assignedClassIds.length > 0)
      ? await db.attendanceRegister.findMany({
          where: {
            schoolId: school.id,
            tenantId: staff.tenantId,
            date: todayDateOnly,
            classId: { in: assignedClassIds },
          },
          select: {
            id: true,
            classId: true,
            classArmId: true,
            status: true,
            isFinalized: true,
          },
        })
      : [];

    let recordedRollCallCount = 0;
    let finalizedRollCallCount = 0;

    for (const cohort of cohortMap.values()) {
      const reg = todayRegisters.find((r) =>
        r.classId === cohort.classId &&
        (cohort.classArmId ? r.classArmId === cohort.classArmId : (!r.classArmId || r.classArmId === null))
      );

      if (reg) {
        const isFin = reg.isFinalized || reg.status === "FINALIZED";
        cohort.todayAttendance = {
          isRecorded: true,
          isFinalized: isFin,
          status: isFin ? "FINALIZED" : "DRAFT",
        };
        recordedRollCallCount++;
        if (isFin) finalizedRollCallCount++;
      }
    }

    const totalCohorts = cohortMap.size;
    let rollCallOverallStatus: "COMPLETED" | "PARTIAL" | "PENDING" | "NO_COHORTS" = "PENDING";
    if (totalCohorts === 0) {
      rollCallOverallStatus = "NO_COHORTS";
    } else if (finalizedRollCallCount === totalCohorts) {
      rollCallOverallStatus = "COMPLETED";
    } else if (recordedRollCallCount > 0) {
      rollCallOverallStatus = "PARTIAL";
    } else {
      rollCallOverallStatus = "PENDING";
    }

    // Metric C: Gradebook Submission Workload
    const gradebookSubmissions = (assignments.length > 0 && activeYear && activeTerm)
      ? await db.gradebookSubmission.findMany({
          where: {
            schoolId: school.id,
            tenantId: staff.tenantId,
            academicYearId: activeYear.id,
            termId: activeTerm.id,
            classId: { in: assignedClassIds },
          },
          select: {
            id: true,
            classId: true,
            classArmId: true,
            subjectId: true,
            status: true,
          },
        })
      : [];

    let draftSubmissionsCount = 0;
    let submittedSubmissionsCount = 0;
    let approvedSubmissionsCount = 0;

    for (const cohort of cohortMap.values()) {
      for (const subj of cohort.subjects) {
        const subRecord = gradebookSubmissions.find((gs) =>
          gs.classId === cohort.classId &&
          (cohort.classArmId ? gs.classArmId === cohort.classArmId : (!gs.classArmId || gs.classArmId === null)) &&
          gs.subjectId === subj.subjectId
        );

        if (subRecord) {
          if (subRecord.status === "APPROVED" || subRecord.status === "PUBLISHED") {
            subj.gradebookStatus = "APPROVED";
            approvedSubmissionsCount++;
          } else if (subRecord.status === "SUBMITTED") {
            subj.gradebookStatus = "SUBMITTED";
            submittedSubmissionsCount++;
          } else {
            subj.gradebookStatus = "DRAFT";
            draftSubmissionsCount++;
          }
        }
      }
    }

    const totalWorkload = assignments.length;
    const unstartedSubmissionsCount = Math.max(
      0,
      totalWorkload - (approvedSubmissionsCount + submittedSubmissionsCount + draftSubmissionsCount)
    );

    // Metric D: Distinct Enrolled Students Under Instruction
    const activeEnrollments = (assignedClassIds.length > 0 && activeYear)
      ? await db.studentEnrollment.findMany({
          where: {
            schoolId: school.id,
            tenantId: staff.tenantId,
            status: EnrollmentStatus.ACTIVE,
            academicYearId: activeYear.id,
            classId: { in: assignedClassIds },
          },
          select: {
            id: true,
            studentId: true,
            classId: true,
            classArmId: true,
          },
        })
      : [];

    const distinctStudentIdSet = new Set<string>();

    for (const cohort of cohortMap.values()) {
      const cohortEnrollments = activeEnrollments.filter((e) =>
        e.classId === cohort.classId &&
        (cohort.classArmId ? e.classArmId === cohort.classArmId : true)
      );
      cohort.enrolledStudents = cohortEnrollments.length;
      for (const e of cohortEnrollments) {
        distinctStudentIdSet.add(e.studentId);
      }
    }

    const enrolledStudentsCount = distinctStudentIdSet.size;

    return {
      teacher: {
        id: staff.id,
        staffNumber: staff.staffNumber,
        firstName: staff.firstName,
        lastName: staff.lastName,
        middleName: staff.middleName,
        email: staff.email,
        phone: staff.phone,
        designation: staff.designation,
        status: staff.status,
        primaryCampus: staff.primaryCampus
          ? {
              id: staff.primaryCampus.id,
              name: staff.primaryCampus.name,
              code: staff.primaryCampus.code,
            }
          : null,
      },
      school: {
        id: school.id,
        name: school.name,
        code: school.code,
      },
      academicSession: {
        academicYear: activeYear
          ? { id: activeYear.id, name: activeYear.name, code: activeYear.code }
          : null,
        term: activeTerm
          ? { id: activeTerm.id, name: activeTerm.name, code: activeTerm.code }
          : null,
      },
      metrics: {
        assignedCohortsCount: totalCohorts,
        enrolledStudentsCount,
        rollCallStatus: {
          status: rollCallOverallStatus,
          totalCohorts,
          recordedCount: recordedRollCallCount,
          finalizedCount: finalizedRollCallCount,
          pendingCount: Math.max(0, totalCohorts - finalizedRollCallCount),
          date: targetDateStr,
        },
        gradebookWorkload: {
          totalWorkload,
          draftCount: draftSubmissionsCount,
          submittedCount: submittedSubmissionsCount,
          approvedCount: approvedSubmissionsCount,
          unstartedCount: unstartedSubmissionsCount,
        },
      },
      assignedCohorts: Array.from(cohortMap.values()),
    };
  }

  /**
   * Teacher cohorts list with student counts, subjects, and today's attendance status.
   */
  async getTeacherCohorts(userId: string, schoolId?: string, requestedDate?: string) {
    if (requestedDate !== undefined && requestedDate !== null && requestedDate !== "") {
      if (!isValidGregorianDate(requestedDate)) {
        throw new BadRequestException("Invalid date parameter format. Expected valid Gregorian date in YYYY-MM-DD format.");
      }
    }
    const dashboard = await this.getTeacherDashboard(userId, schoolId, requestedDate);
    return {
      school: dashboard.school,
      academicSession: dashboard.academicSession,
      operationalDate: dashboard.metrics.rollCallStatus.date,
      cohorts: dashboard.assignedCohorts,
    };
  }

  /**
   * Authoritative student roster exploration for an assigned cohort.
   * Gated by active teacher assignment: Anti-IDOR enforced.
   */
  async getTeacherCohortRoster(
    userId: string,
    classId: string,
    classArmId?: string,
    schoolId?: string
  ) {
    const { staff, school } = await this.authorizeTeacherAccess(userId, schoolId);

    const { activeTerm, activeYear } = await this.resolveActiveAcademicContext(school.id);

    const targetArmId = classArmId && classArmId !== "ALL" && classArmId.trim() !== "" ? classArmId : null;

    // Anti-IDOR gate: verify teacher has active assignment for this class (and arm if specified)
    const assignments = await db.teacherSubjectAssignment.findMany({
      where: {
        tenantId: staff.tenantId,
        schoolId: school.id,
        staffProfileId: staff.id,
        classId,
        ...(targetArmId
          ? {
              OR: [{ classArmId: targetArmId }, { classArmId: null }],
            }
          : {}),
        status: "ACTIVE",
        ...(activeYear ? { academicYearId: activeYear.id } : {}),
      },
      include: {
        subject: { select: { id: true, name: true, code: true } },
      },
    });

    if (!assignments || assignments.length === 0) {
      throw new ForbiddenException({
        code: "UNAUTHORIZED_COHORT_ACCESS",
        message: "You are not assigned to explore student rosters for this class cohort.",
      });
    }

    const isPrimary = assignments.some((a) => a.role === "PRIMARY");
    const isCoTeacher = assignments.some((a) => a.role === "CO_TEACHER");
    const myRole = isPrimary ? "PRIMARY" : isCoTeacher ? "CO_TEACHER" : "ASSISTANT";

    const classObj = await db.class.findFirst({
      where: { id: classId, schoolId: school.id },
    });
    if (!classObj) {
      throw new NotFoundException("Class not found.");
    }

    let armObj: any = null;
    if (targetArmId) {
      armObj = await db.classArm.findFirst({
        where: { id: targetArmId, classId, schoolId: school.id },
        include: { campus: { select: { id: true, name: true } } },
      });
    }

    const enrollments = await db.studentEnrollment.findMany({
      where: {
        schoolId: school.id,
        tenantId: staff.tenantId,
        classId,
        ...(targetArmId ? { classArmId: targetArmId } : {}),
        status: EnrollmentStatus.ACTIVE,
        ...(activeYear ? { academicYearId: activeYear.id } : {}),
      },
      include: {
        student: {
          select: {
            id: true,
            studentNumber: true,
            firstName: true,
            lastName: true,
            middleName: true,
            gender: true,
            admissionDate: true,
            status: true,
          },
        },
      },
      orderBy: [
        { student: { lastName: "asc" } },
        { student: { firstName: "asc" } },
      ],
    });

    return {
      cohort: {
        classId: classObj.id,
        className: classObj.name,
        classCode: classObj.code,
        classArmId: armObj ? armObj.id : null,
        classArmName: armObj ? armObj.name : null,
        campusName: armObj?.campus?.name || staff.primaryCampus?.name || null,
        myRole,
        assignedSubjects: assignments.map((a) => ({
          id: a.subject.id,
          name: a.subject.name,
          code: a.subject.code,
          role: a.role,
        })),
        enrolledStudentsCount: enrollments.length,
      },
      students: enrollments.map((e) => ({
        enrollmentId: e.id,
        studentId: e.student.id,
        studentNumber: e.student.studentNumber,
        firstName: e.student.firstName,
        lastName: e.student.lastName,
        middleName: e.student.middleName,
        fullName: `${e.student.lastName}, ${e.student.firstName}${e.student.middleName ? ` ${e.student.middleName}` : ""}`,
        gender: e.student.gender,
        status: e.student.status,
        admissionDate: e.student.admissionDate,
      })),
    };
  }

  /**
   * Retrieves the authenticated teacher's published teaching timetable
   * for the active (or specified) academic term within the school.
   */
  async getTeacherTimetable(userId: string, schoolId?: string, termId?: string) {
    const { staff, school } = await this.authorizeTeacherAccess(userId, schoolId);

    let academicTerm: any = null;
    if (termId) {
      academicTerm = await db.academicTerm.findUnique({
        where: { id: termId },
        include: { academicYear: true },
      });
    } else {
      const { activeTerm } = await this.resolveActiveAcademicContext(school.id);
      academicTerm = activeTerm;
    }

    const academicTermId = academicTerm?.id || undefined;

    const entries = await db.timetableAllocationEntry.findMany({
      where: {
        tenantId: school.tenantId,
        schoolId: school.id,
        ...(academicTermId ? { academicTermId } : {}),
        staffProfileId: staff.id,
        schedule: { status: "PUBLISHED" },
      },
      include: {
        class: true,
        classArm: true,
        subject: true,
        teacher: true,
        venue: true,
        periodSlot: {
          include: {
            activityType: {
              select: { id: true, name: true, baseSlotType: true },
            },
          },
        },
        schedule: true,
      },
      orderBy: [{ dayOfWeek: "asc" }, { startMinute: "asc" }],
    });

    const schedule =
      entries.length > 0 && entries[0].schedule
        ? entries[0].schedule
        : await db.timetableSchedule.findFirst({
            where: {
              tenantId: school.tenantId,
              schoolId: school.id,
              ...(academicTermId ? { academicTermId } : {}),
              status: "PUBLISHED",
            },
          });

    return {
      staffProfileId: staff.id,
      staffName: `${staff.firstName} ${staff.lastName}`,
      staffNumber: staff.staffNumber,
      schoolId: school.id,
      schoolName: school.name,
      academicTermId: academicTermId || null,
      academicTermName: academicTerm?.name || null,
      academicYearName: academicTerm?.academicYear?.name || null,
      isPublished: Boolean(schedule),
      schedule: schedule
        ? {
            id: schedule.id,
            name: schedule.name,
            status: schedule.status,
            bellScheduleId: schedule.bellScheduleId,
            publishedAt: schedule.publishedAt,
          }
        : null,
      entries: entries.map((e) => ({
        id: e.id,
        dayOfWeek: parseDayOfWeekNumber(e.dayOfWeek),
        dayOfWeekEnum: e.dayOfWeek,
        startMinute: e.startMinute,
        endMinute: e.endMinute,
        classId: e.classId,
        className: e.class?.name || null,
        classArmId: e.classArmId,
        classArmName: e.classArm?.name || null,
        subjectId: e.subjectId,
        subjectName: e.subject?.name || null,
        subjectCode: e.subject?.code || null,
        venueId: e.venueId,
        venueName: e.venue?.name || null,
        periodSlotId: e.periodSlotId,
        periodName: e.periodSlot?.name || null,
        periodType: e.periodSlot?.slotType || null,
        activityName: e.periodSlot?.activityType?.name || null,
      })),
      gridSummary: {
        totalAllocations: entries.length,
        daysCount: new Set(entries.map((e) => e.dayOfWeek)).size,
      },
    };
  }
}
