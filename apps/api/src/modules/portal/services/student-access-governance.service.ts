import {
  Injectable,
  ForbiddenException,
  NotFoundException,
  BadRequestException,
  ServiceUnavailableException,
} from "@nestjs/common";
import { extractRolesForSchool, assignMemberRole } from "../../common/auth/role-resolution.helper.js";
import { db } from "@schoolos/database";
import {
  StudentAccessStatus,
  StudentAccessApprovalPolicy,
  StudentEligibilityMode,
  StudentAuthorizationSource,
  GuardianAuthorityBasis,
  SlipPurpose,
  SlipStatus,
  DirectGuardianActivationDto,
  ParentHoldToggleDto,
  AdminAccessDecisionDto,
  ManualDesignationDto,
  UpdateEligibleClassesDto,
  DeprovisionStudentAccountDto,
  UpdateStudentPortalPolicyDto,
  VerifyStudentSlipDto,
  CompleteStudentSlipActivationDto,
} from "../dto/student-access-governance.dto.js";
import {
  validateServerPasswordPolicy,
  evaluateStudentEnrollmentEligibility,
  evaluateGuardianCredentialAuthority,
  evaluateActivationActionGating,
  evaluateAccessLifecycleTransition,
  StudentEnrollmentSnapshot,
  StudentGeneralIdentitySnapshot,
  GuardianLinkSnapshot,
  SchoolPortalPolicySnapshot,
} from "../domain/student-access-governance.evaluator.js";
import { StudentAccessCryptoService } from "./student-access-crypto.service.js";
import { StudentAccessDeprovisioningService } from "./student-access-deprovisioning.service.js";

export interface WardGovernanceSummaryResponse {
  wardId: string;
  studentNumber: string;
  firstName: string;
  lastName: string;
  classPlacement: {
    className: string;
    displayOrder: number;
    enrollmentStatus: string;
  };
  eligibility: {
    isEligible: boolean;
    reason: string;
    eligibilityMode: StudentEligibilityMode;
  };
  custodyAuthority: {
    canManageCredentials: boolean;
    reason: string;
    authorityBasis?: string | null;
  };
  access: {
    status: StudentAccessStatus;
    approvalPolicy: StudentAccessApprovalPolicy;
    authorizationSource?: StudentAuthorizationSource | null;
    isParentHold: boolean;
    parentHoldReason?: string | null;
    isSuspended: boolean;
    suspendedReason?: string | null;
    isManuallyDesignated: boolean;
    approvalRequestedAt?: string | null;
    authorizedAt?: string | null;
    activatedAt?: string | null;
    deprovisionedAt?: string | null;
    activeSlip?: {
      id: string;
      expiresAt: string;
      pinAttempts: number;
      maxAttempts: number;
      status: SlipStatus;
    } | null;
  };
  schoolPolicy: {
    isStudentPortalEnabled: boolean;
    allowGuardianManagedAccess: boolean;
    allowStudentSelfServiceAccess: boolean;
    approvalPolicy: StudentAccessApprovalPolicy;
    studentEligibilityMode: StudentEligibilityMode;
    requireGuardianEmailForIndependent: boolean;
  };
}

@Injectable()
export class StudentAccessGovernanceService {
  constructor(
    private readonly cryptoService: StudentAccessCryptoService,
    private readonly deprovisioningService: StudentAccessDeprovisioningService
  ) {}

  /**
   * Helper: Resolves authenticated guardian and verifies custody link to ward.
   */
  async resolveGuardianWardCustody(userId: string, wardId: string, schoolId?: string) {
    const guardian = await db.guardian.findFirst({
      where: { userId },
    });
    if (!guardian) {
      throw new ForbiddenException("Guardian profile not found for authenticated user.");
    }

    const student = await db.student.findFirst({
      where: {
        id: wardId,
        ...(schoolId ? { schoolId } : {}),
      },
      include: {
        school: true,
        guardians: {
          where: { guardianId: guardian.id },
        },
      },
    });

    if (!student) {
      throw new NotFoundException("Ward student record not found.");
    }

    const relationship = student.guardians[0];
    if (!relationship) {
      throw new ForbiddenException("You do not have authorized guardian custody for this student.");
    }

    return { guardian, student, relationship };
  }

  /**
   * Resolves school student access governance policy.
   * Merges existing PortalSchoolConfig with governance defaults.
   */
  async resolveSchoolPolicy(tenantId: string, schoolId: string): Promise<SchoolPortalPolicySnapshot> {
    const config = await db.portalSchoolConfig.findUnique({
      where: { tenantId_schoolId: { tenantId, schoolId } },
    });

    let eligibleClassIds: string[] = [];
    if (config?.id) {
      try {
        const rows: any[] = await db.$queryRawUnsafe(
          `SELECT "classId" FROM "portal_eligible_classes" WHERE "tenantId" = $1 AND "schoolId" = $2;`,
          tenantId,
          schoolId
        );
        eligibleClassIds = rows.map((r: any) => r.classId);
      } catch {
        eligibleClassIds = [];
      }
    }

    return {
      isStudentPortalEnabled: config?.isStudentPortalEnabled ?? false,
      allowGuardianManagedAccess: (config as any)?.allowGuardianManagedAccess ?? false,
      allowStudentSelfServiceAccess: (config as any)?.allowStudentSelfServiceAccess ?? false,
      approvalPolicy:
        ((config as any)?.approvalPolicy as StudentAccessApprovalPolicy) ||
        StudentAccessApprovalPolicy.MANDATORY_ADMIN_APPROVAL,
      studentEligibilityMode:
        ((config as any)?.studentEligibilityMode as StudentEligibilityMode) ||
        StudentEligibilityMode.STAGE_GRADE_FILTER,
      minimumClassDisplayOrder: (config as any)?.minimumClassDisplayOrder ?? null,
      requireGuardianEmailForIndependent: (config as any)?.requireGuardianEmailForIndependent ?? true,
      eligibleClassIds,
    };
  }

  /**
   * Safe reader for StudentPortalAccess record.
   * Gracefully returns null if table is not yet migrated on the database.
   */
  async getRawAccessRecord(tenantId: string, schoolId: string, studentId: string): Promise<any | null> {
    try {
      const rows: any[] = await db.$queryRawUnsafe(
        `SELECT * FROM "student_portal_accesses"
         WHERE "tenantId" = $1 AND "schoolId" = $2 AND "studentId" = $3
         LIMIT 1;`,
        tenantId,
        schoolId,
        studentId
      );
      return rows[0] || null;
    } catch {
      // Table not yet migrated; application operates gracefully
      return null;
    }
  }

  /**
   * Compiles complete Ward Access Governance Summary for Guardian Portal.
   */
  async getWardAccessSummary(
    userId: string,
    wardId: string,
    schoolId?: string
  ): Promise<WardGovernanceSummaryResponse> {
    const { student, relationship } = await this.resolveGuardianWardCustody(userId, wardId, schoolId);

    // Fetch active enrollment
    const activeEnrollment = await db.studentEnrollment.findFirst({
      where: {
        studentId: student.id,
        schoolId: student.schoolId,
        status: "ACTIVE",
      },
      include: {
        class: { select: { id: true, name: true, displayOrder: true } },
      },
      orderBy: { createdAt: "desc" },
    });

    const policy = await this.resolveSchoolPolicy(student.tenantId, student.schoolId);

    // Evaluate eligibility using pure evaluator
    const eligibility = evaluateStudentEnrollmentEligibility(
      student as any,
      activeEnrollment as any,
      policy,
      false,
      policy.eligibleClassIds || []
    );

    // Evaluate custody authority using pure evaluator
    const custodyAuthority = evaluateGuardianCredentialAuthority(relationship as any);

    // Check access record
    const accessRow = await this.getRawAccessRecord(student.tenantId, student.schoolId, student.id);

    const status: StudentAccessStatus = accessRow
      ? (accessRow.status as StudentAccessStatus)
      : StudentAccessStatus.NOT_INVITED;

    return {
      wardId: student.id,
      studentNumber: student.studentNumber,
      firstName: student.firstName,
      lastName: student.lastName,
      classPlacement: {
        className: activeEnrollment?.class?.name || "Unassigned",
        displayOrder: activeEnrollment?.class?.displayOrder || 0,
        enrollmentStatus: activeEnrollment?.status || "NO_ACTIVE_ENROLLMENT",
      },
      eligibility: {
        isEligible: eligibility.isEligible,
        reason: eligibility.reason,
        eligibilityMode: policy.studentEligibilityMode,
      },
      custodyAuthority: {
        canManageCredentials: custodyAuthority.isAuthorized,
        reason: custodyAuthority.reason,
        authorityBasis: (relationship as any).authorityBasis || null,
      },
      access: {
        status,
        approvalPolicy: policy.approvalPolicy,
        authorizationSource: accessRow?.authorizationSource || null,
        isParentHold: Boolean(accessRow?.isParentHold),
        parentHoldReason: accessRow?.parentHoldReason || null,
        isSuspended: Boolean(accessRow?.isSuspended) || status === StudentAccessStatus.SUSPENDED,
        suspendedReason: accessRow?.suspendedReason || null,
        isManuallyDesignated: Boolean(accessRow?.isManuallyDesignated),
        approvalRequestedAt: accessRow?.approvalRequestedAt ? new Date(accessRow.approvalRequestedAt).toISOString() : null,
        authorizedAt: accessRow?.authorizedAt ? new Date(accessRow.authorizedAt).toISOString() : null,
        activatedAt: accessRow?.activatedAt ? new Date(accessRow.activatedAt).toISOString() : null,
        deprovisionedAt: accessRow?.deprovisionedAt ? new Date(accessRow.deprovisionedAt).toISOString() : null,
        activeSlip: null,
      },
      schoolPolicy: {
        isStudentPortalEnabled: policy.isStudentPortalEnabled,
        allowGuardianManagedAccess: policy.allowGuardianManagedAccess,
        allowStudentSelfServiceAccess: policy.allowStudentSelfServiceAccess,
        approvalPolicy: policy.approvalPolicy,
        studentEligibilityMode: policy.studentEligibilityMode,
        requireGuardianEmailForIndependent: policy.requireGuardianEmailForIndependent,
      },
    };
  }

  /**
   * Guardian requests student login under MANDATORY_ADMIN_APPROVAL policy.
   */
  async requestStudentAccess(userId: string, wardId: string, schoolId?: string) {
    const { student, relationship } = await this.resolveGuardianWardCustody(userId, wardId, schoolId);

    const authority = evaluateGuardianCredentialAuthority(relationship as any);
    if (!authority.isAuthorized) {
      throw new ForbiddenException(`Guardian credential authority denied: ${authority.reason}`);
    }

    const policy = await this.resolveSchoolPolicy(student.tenantId, student.schoolId);
    if (!policy.isStudentPortalEnabled) {
      throw new ForbiddenException("Student portal access is disabled by school policy.");
    }
    if (!policy.allowGuardianManagedAccess) {
      throw new ForbiddenException("Guardian-managed student access is disabled by school policy.");
    }

    try {
      const now = new Date();
      await db.$executeRawUnsafe(
        `INSERT INTO "student_portal_accesses" (
          "id", "tenantId", "schoolId", "studentId", "status", "approvalRequestedAt", "requestedByGuardianId", "createdAt", "updatedAt"
        ) VALUES (
          gen_random_uuid(), $1, $2, $3, 'PENDING_APPROVAL', $4, $5, $4, $4
        )
        ON CONFLICT ("tenantId", "schoolId", "studentId") DO UPDATE SET
          "status" = 'PENDING_APPROVAL',
          "approvalRequestedAt" = $4,
          "requestedByGuardianId" = $5,
          "updatedAt" = $4;`,
        student.tenantId,
        student.schoolId,
        student.id,
        now,
        relationship.guardianId
      );

      return {
        success: true,
        message: "Student portal access request submitted for administrative approval.",
        status: StudentAccessStatus.PENDING_APPROVAL,
      };
    } catch (err: any) {
      if (err?.code === "42P01" || err?.message?.includes("relation") || err?.message?.includes("does not exist")) {
        throw new ServiceUnavailableException(
          "Database migration pending owner approval: table 'student_portal_accesses' required to persist approval request."
        );
      }
      throw err;
    }
  }

  /**
   * Pathway A: Guardian-Managed Direct Setup.
   * Validates server password strength and directly provisions account.
   */
  async directActivateStudentAccount(
    userId: string,
    wardId: string,
    dto: DirectGuardianActivationDto,
    schoolId?: string
  ) {
    const { student, relationship } = await this.resolveGuardianWardCustody(userId, wardId, schoolId);

    // 1. Password policy verification
    const passwordCheck = validateServerPasswordPolicy(dto.password, dto.confirmPassword);
    if (!passwordCheck.isValid) {
      throw new BadRequestException(passwordCheck.error);
    }

    // 2. Guardian authority & eligibility verification
    const authority = evaluateGuardianCredentialAuthority(relationship as any);
    if (!authority.isAuthorized) {
      throw new ForbiddenException(`Guardian credential authority denied: ${authority.reason}`);
    }

    const policy = await this.resolveSchoolPolicy(student.tenantId, student.schoolId);
    if (!policy.isStudentPortalEnabled) {
      throw new ForbiddenException("Student portal access is disabled by school policy.");
    }
    if (!policy.allowGuardianManagedAccess) {
      throw new ForbiddenException("Guardian-managed student access is disabled by school policy.");
    }

    const activeEnrollment = await db.studentEnrollment.findFirst({
      where: { studentId: student.id, schoolId: student.schoolId, status: "ACTIVE" },
      include: { class: { select: { id: true, name: true, displayOrder: true } } },
    });

    const eligibility = evaluateStudentEnrollmentEligibility(
      student as any,
      activeEnrollment as any,
      policy
    );
    if (!eligibility.isEligible) {
      throw new ForbiddenException(`Student is ineligible for portal access: ${eligibility.reason}`);
    }

    // 3. Check access record if table exists
    const accessRow = await this.getRawAccessRecord(student.tenantId, student.schoolId, student.id);
    const gate = evaluateActivationActionGating("GUARDIAN_MANAGED", policy, accessRow, authority);
    if (!gate.isAllowed) {
      throw new ForbiddenException(gate.reason);
    }

    // Attempt database mutation
    try {
      const now = new Date();
      // Hash password using native Argon2id (without slip PIN pepper so AuthService.login can verify it)
      const passwordHash = await this.cryptoService.hashPassword(dto.password);

      return await db.$transaction(async (tx) => {
        // Create user if not present
        let targetUserId = student.userId;
        if (!targetUserId) {
          const newUser = await tx.user.create({
            data: {
              email: `${student.studentNumber.toLowerCase().replace(/[^a-z0-9]/g, "_")}@student.portal.internal`,
              passwordHash,
              firstName: student.firstName,
              lastName: student.lastName,
              platformRole: "USER" as any,
              isActive: true,
            },
          });
          targetUserId = newUser.id;

          await tx.student.update({
            where: { id: student.id },
            data: { userId: targetUserId },
          });

          await tx.userSchoolAccess.create({
            data: {
              userId: targetUserId,
              tenantId: student.tenantId,
              schoolId: student.schoolId,
              status: "ACTIVE",
            },
          });

          // Ensure tenant membership with STUDENT role
          const studentRole = await tx.role.findFirst({
            where: { code: "STUDENT" },
          });
          if (studentRole) {
            const membership = await tx.tenantMembership.create({
              data: {
                tenantId: student.tenantId,
                userId: targetUserId,
                status: "ACTIVE",
              },
            });
            await assignMemberRole({
              membershipId: membership.id,
              roleId: studentRole.id,
              roleCode: "STUDENT",
              schoolId: student.schoolId,
              tx,
            });
          }
        }

        await tx.$executeRawUnsafe(
          `INSERT INTO "student_portal_accesses" (
            "id", "tenantId", "schoolId", "studentId", "provisionedUserId", "status", "authorizationSource", "activatedAt", "createdAt", "updatedAt"
          ) VALUES (
            gen_random_uuid(), $1, $2, $3, $4, 'ACTIVE', 'DIRECT_PARENT_AUTHORIZED', $5, $5, $5
          )
          ON CONFLICT ("tenantId", "schoolId", "studentId") DO UPDATE SET
            "provisionedUserId" = $4,
            "status" = 'ACTIVE',
            "authorizationSource" = 'DIRECT_PARENT_AUTHORIZED',
            "activatedAt" = $5,
            "updatedAt" = $5;`,
          student.tenantId,
          student.schoolId,
          student.id,
          targetUserId,
          now
        );

        return {
          success: true,
          message: "Student portal account successfully activated.",
          status: StudentAccessStatus.ACTIVE,
        };
      });
    } catch (err: any) {
      if (err?.code === "42P01" || err?.message?.includes("relation") || err?.message?.includes("does not exist")) {
        throw new ServiceUnavailableException(
          "Database migration pending owner approval: table 'student_portal_accesses' required to persist student activation."
        );
      }
      throw err;
    }
  }

  /**
   * Pathway B: Issue Single-Use Activation Slip with 6-digit keyed PIN.
   */
  async generateActivationSlip(userId: string, wardId: string, schoolId?: string) {
    const { student, relationship } = await this.resolveGuardianWardCustody(userId, wardId, schoolId);

    const authority = evaluateGuardianCredentialAuthority(relationship as any);
    if (!authority.isAuthorized) {
      throw new ForbiddenException(`Guardian credential authority denied: ${authority.reason}`);
    }

    const policy = await this.resolveSchoolPolicy(student.tenantId, student.schoolId);
    if (!policy.isStudentPortalEnabled) {
      throw new ForbiddenException("Student portal access is disabled by school policy.");
    }
    if (!policy.allowGuardianManagedAccess) {
      throw new ForbiddenException("Guardian-managed student access is disabled by school policy.");
    }

    // Generate secure 6-character PIN and Reference Code
    const pin = this.cryptoService.generateSecurePin();
    const pinHash = await this.cryptoService.hashPin(pin);
    const referenceCode = `ACT-${Date.now().toString(36).toUpperCase()}-${this.cryptoService.generateSecurePin(4)}`;
    const expiresAt = new Date(Date.now() + 48 * 60 * 60 * 1000); // 48 hours

    try {
      const now = new Date();
      const access = await db.studentPortalAccess.upsert({
        where: {
          tenantId_schoolId_studentId: {
            tenantId: student.tenantId,
            schoolId: student.schoolId,
            studentId: student.id,
          },
        },
        create: {
          tenantId: student.tenantId,
          schoolId: student.schoolId,
          studentId: student.id,
          status: StudentAccessStatus.NOT_INVITED as any,
        },
        update: {},
      });

      await db.studentAccessSlip.create({
        data: {
          tenantId: student.tenantId,
          schoolId: student.schoolId,
          studentId: student.id,
          accessId: access.id,
          referenceCode,
          pinHash,
          purpose: "INITIAL_ACTIVATION" as any,
          status: "ISSUED" as any,
          expiresAt,
          issuedByGuardianId: relationship.guardianId,
          createdAt: now,
          updatedAt: now,
        },
      });

      return {
        id: referenceCode,
        referenceCode,
        pin, // unhashed PIN returned once to guardian
        expiresAt: expiresAt.toISOString(),
        studentNumber: student.studentNumber,
        studentName: `${student.firstName} ${student.lastName}`,
        schoolName: student.school.name,
        purpose: "INITIAL_ACTIVATION" as SlipPurpose,
      };
    } catch (err: any) {
      if (err?.code === "42P01" || err?.message?.includes("relation") || err?.message?.includes("does not exist")) {
        throw new ServiceUnavailableException(
          "Database migration pending owner approval: table 'student_access_slips' required to persist activation slips."
        );
      }
      throw err;
    }
  }

  /**
   * Guardian toggles Parental Hold (pauses / resumes student access).
   */
  async toggleParentHold(userId: string, wardId: string, dto: ParentHoldToggleDto, schoolId?: string) {
    const { student, relationship } = await this.resolveGuardianWardCustody(userId, wardId, schoolId);

    const authority = evaluateGuardianCredentialAuthority(relationship as any);
    if (!authority.isAuthorized) {
      throw new ForbiddenException(`Guardian credential authority denied: ${authority.reason}`);
    }

    const policy = await this.resolveSchoolPolicy(student.tenantId, student.schoolId);
    if (!policy.isStudentPortalEnabled) {
      throw new ForbiddenException("Student portal access is disabled by school policy.");
    }
    if (!policy.allowGuardianManagedAccess) {
      throw new ForbiddenException("Guardian-managed student access is disabled by school policy.");
    }

    try {
      const now = new Date();
      const newStatus = dto.hold ? StudentAccessStatus.PARENT_HOLD : StudentAccessStatus.ACTIVE;

      await db.studentPortalAccess.upsert({
        where: {
          tenantId_schoolId_studentId: {
            tenantId: student.tenantId,
            schoolId: student.schoolId,
            studentId: student.id,
          },
        },
        create: {
          tenantId: student.tenantId,
          schoolId: student.schoolId,
          studentId: student.id,
          provisionedUserId: student.userId ?? null,
          isParentHold: dto.hold,
          parentHoldReason: dto.reason || null,
          parentHoldAt: dto.hold ? now : null,
          parentHoldByGuardianId: dto.hold ? relationship.guardianId : null,
          status: newStatus as any,
        },
        update: {
          isParentHold: dto.hold,
          parentHoldReason: dto.hold ? (dto.reason || null) : null,
          parentHoldAt: dto.hold ? now : null,
          parentHoldByGuardianId: dto.hold ? relationship.guardianId : null,
          status: newStatus as any,
        },
      });

      return {
        success: true,
        isParentHold: dto.hold,
        status: newStatus,
        message: dto.hold
          ? "Parental hold successfully applied. Student logins paused."
          : "Parental hold successfully released. Student access resumed.",
      };
    } catch (err: any) {
      if (err?.code === "42P01" || err?.message?.includes("relation") || err?.message?.includes("does not exist")) {
        throw new ServiceUnavailableException(
          "Database migration pending owner approval: table 'student_portal_accesses' required to persist parental hold."
        );
      }
      throw err;
    }
  }

  /**
   * Generates Password Recovery slip for ward.
   */
  async generateRecoverySlip(userId: string, wardId: string, schoolId?: string) {
    const { student, relationship } = await this.resolveGuardianWardCustody(userId, wardId, schoolId);

    const authority = evaluateGuardianCredentialAuthority(relationship as any);
    if (!authority.isAuthorized) {
      throw new ForbiddenException(`Guardian credential authority denied: ${authority.reason}`);
    }

    const policy = await this.resolveSchoolPolicy(student.tenantId, student.schoolId);
    if (!policy.isStudentPortalEnabled) {
      throw new ForbiddenException("Student portal access is disabled by school policy.");
    }
    if (!policy.allowGuardianManagedAccess) {
      throw new ForbiddenException("Guardian-managed student access is disabled by school policy.");
    }

    const pin = this.cryptoService.generateSecurePin();
    const pinHash = await this.cryptoService.hashPin(pin);
    const referenceCode = `REC-${Date.now().toString(36).toUpperCase()}-${this.cryptoService.generateSecurePin(4)}`;
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24 hours

    try {
      const now = new Date();
      const access = await db.studentPortalAccess.upsert({
        where: {
          tenantId_schoolId_studentId: {
            tenantId: student.tenantId,
            schoolId: student.schoolId,
            studentId: student.id,
          },
        },
        create: {
          tenantId: student.tenantId,
          schoolId: student.schoolId,
          studentId: student.id,
          provisionedUserId: student.userId ?? null,
          status: (student.userId ? StudentAccessStatus.ACTIVE : StudentAccessStatus.NOT_INVITED) as any,
        },
        update: {},
      });

      await db.studentAccessSlip.create({
        data: {
          tenantId: student.tenantId,
          schoolId: student.schoolId,
          studentId: student.id,
          accessId: access.id,
          referenceCode,
          pinHash,
          purpose: "PASSWORD_RECOVERY" as any,
          status: "ISSUED" as any,
          expiresAt,
          issuedByGuardianId: relationship.guardianId,
          createdAt: now,
          updatedAt: now,
        },
      });

      return {
        id: referenceCode,
        referenceCode,
        pin,
        expiresAt: expiresAt.toISOString(),
        studentNumber: student.studentNumber,
        studentName: `${student.firstName} ${student.lastName}`,
        schoolName: student.school.name,
        purpose: "PASSWORD_RECOVERY" as SlipPurpose,
      };
    } catch (err: any) {
      if (err?.code === "42P01" || err?.message?.includes("relation") || err?.message?.includes("does not exist")) {
        throw new ServiceUnavailableException(
          "Database migration pending owner approval: table 'student_access_slips' required to persist recovery slips."
        );
      }
      throw err;
    }
  }

  /**
   * Administrator: lists pending student access approval requests.
   */
  async getApprovalQueue(adminUserId: string, schoolId: string) {
    try {
      const rows: any[] = await db.$queryRawUnsafe(
        `SELECT
           spa."id",
           spa."studentId",
           spa."approvalRequestedAt",
           s."studentNumber",
           s."firstName" AS "studentFirstName",
           s."lastName" AS "studentLastName",
           c."name" AS "className",
           g."id" AS "guardianId",
           u."firstName" AS "guardianFirstName",
           u."lastName" AS "guardianLastName",
           u."email" AS "guardianEmail"
         FROM "student_portal_accesses" spa
         JOIN "students" s ON s."id" = spa."studentId"
         LEFT JOIN "student_enrollments" se ON se."studentId" = s."id" AND se."status" = 'ACTIVE'
         LEFT JOIN "classes" c ON c."id" = se."classId"
         LEFT JOIN "guardians" g ON g."id" = spa."requestedByGuardianId"
         LEFT JOIN "users" u ON u."id" = g."userId"
         WHERE spa."schoolId" = $1 AND spa."status" = 'PENDING_APPROVAL'
         ORDER BY spa."approvalRequestedAt" ASC;`,
        schoolId
      );

      return rows.map((r) => ({
        id: r.id,
        studentId: r.studentId,
        studentNumber: r.studentNumber,
        studentName: `${r.studentFirstName} ${r.studentLastName}`,
        className: r.className || "Unassigned",
        guardianName: r.guardianFirstName ? `${r.guardianFirstName} ${r.guardianLastName}` : "Guardian",
        guardianEmail: r.guardianEmail || "",
        requestedAt: r.approvalRequestedAt ? new Date(r.approvalRequestedAt).toISOString() : new Date().toISOString(),
      }));
    } catch {
      return [];
    }
  }

  /**
   * Administrator: decides on pending student access request.
   */
  async decideApproval(
    adminUserId: string,
    schoolId: string,
    requestId: string,
    dto: AdminAccessDecisionDto
  ) {
    try {
      const now = new Date();
      const newStatus = dto.decision === "APPROVE" ? StudentAccessStatus.NOT_INVITED : StudentAccessStatus.DECLINED;

      await db.studentPortalAccess.updateMany({
        where: { id: requestId, schoolId },
        data: {
          status: newStatus as any,
          authorizedAt: dto.decision === "APPROVE" ? now : null,
          authorizedByUserId: dto.decision === "APPROVE" ? adminUserId : null,
          updatedAt: now,
        },
      });

      return {
        success: true,
        decision: dto.decision,
        status: newStatus,
        message: dto.decision === "APPROVE"
          ? "Student access request approved. Guardian may now activate account."
          : "Student access request declined by administration.",
      };
    } catch (err: any) {
      if (err?.code === "42P01" || err?.message?.includes("relation") || err?.message?.includes("does not exist")) {
        throw new ServiceUnavailableException(
          "Database migration pending owner approval: table 'student_portal_accesses' required to record administrative approval decision."
        );
      }
      throw err;
    }
  }

  // ---------------------------------------------------------------------------
  // ADMINISTRATOR POLICY GOVERNANCE (STEP 4.4 PERSISTENCE)
  // ---------------------------------------------------------------------------

  async authorizeAdminAccess(userId: string, schoolId: string) {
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
        schoolAccess: true,
      },
    });

    if (!user) {
      throw new ForbiddenException("Authenticated identity not found.");
    }

    const school = await db.school.findUnique({ where: { id: schoolId } });
    if (!school) {
      throw new NotFoundException("School not found.");
    }

    if ((user as any).platformRole === "SUPER_ADMIN") {
      return { user, school };
    }

    const membership = user.tenantMemberships.find((m) => m.tenantId === school.tenantId);
    if (!membership) {
      throw new ForbiddenException("User does not belong to this tenant organization.");
    }

    const roleCodes = extractRolesForSchool(membership.roleAssignments, schoolId, school.tenantId);
    const isAuthorized =
      roleCodes.includes("TENANT_ADMIN") ||
      (roleCodes.includes("SCHOOL_ADMIN") && user.schoolAccess.some((sa) => sa.schoolId === schoolId));

    if (!isAuthorized) {
      throw new ForbiddenException("Administrative access required for school portal policy.");
    }

    return { user, school };
  }

  async getSchoolPolicyForAdmin(adminUserId: string, schoolId: string) {
    const { school } = await this.authorizeAdminAccess(adminUserId, schoolId);
    return this.resolveSchoolPolicy(school.tenantId, school.id);
  }

  async updateSchoolPolicyForAdmin(
    adminUserId: string,
    schoolId: string,
    dto: UpdateStudentPortalPolicyDto
  ) {
    const { school } = await this.authorizeAdminAccess(adminUserId, schoolId);

    await db.portalSchoolConfig.upsert({
      where: {
        tenantId_schoolId: {
          tenantId: school.tenantId,
          schoolId: school.id,
        },
      },
      create: {
        tenantId: school.tenantId,
        schoolId: school.id,
        allowGuardianManagedAccess: dto.allowGuardianManagedAccess ?? false,
        allowStudentSelfServiceAccess: dto.allowStudentSelfServiceAccess ?? false,
        approvalPolicy: dto.approvalPolicy ?? StudentAccessApprovalPolicy.MANDATORY_ADMIN_APPROVAL,
        studentEligibilityMode: dto.studentEligibilityMode ?? StudentEligibilityMode.STAGE_GRADE_FILTER,
        minimumClassDisplayOrder: dto.minimumClassDisplayOrder ?? null,
        requireGuardianEmailForIndependent: dto.requireGuardianEmailForIndependent ?? true,
        updatedByUserId: adminUserId,
      },
      update: {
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

    return this.resolveSchoolPolicy(school.tenantId, school.id);
  }

  // ---------------------------------------------------------------------------
  // PUBLIC STUDENT ACTIVATION & RECOVERY SLIP REDEMPTION (/activate/student)
  // ---------------------------------------------------------------------------

  async verifyStudentActivationSlip(dto: VerifyStudentSlipDto) {
    const referenceCode = dto.referenceCode.trim().toUpperCase();
    const enteredPin = dto.pin.trim().toUpperCase();

    const slip = await db.studentAccessSlip.findUnique({
      where: { referenceCode },
      include: {
        student: {
          include: {
            school: { select: { id: true, name: true } },
          },
        },
        access: true,
      },
    });

    if (!slip) {
      return { valid: false, error: "Invalid Reference Code or PIN. Please check your activation slip." };
    }

    if (slip.status === "USED") {
      return { valid: false, error: "This activation slip has already been used." };
    }
    if (slip.status === "REVOKED") {
      return { valid: false, error: "This activation slip has been revoked." };
    }

    const policy = await this.resolveSchoolPolicy(slip.tenantId, slip.schoolId);
    if (!policy.isStudentPortalEnabled) {
      return { valid: false, error: "Student portal access is currently disabled by school policy." };
    }

    if (slip.access?.isSuspended || slip.access?.status === "SUSPENDED") {
      return { valid: false, error: "Student portal access is suspended by school administration." };
    }
    if (slip.access?.status === "DEPROVISIONED") {
      return { valid: false, error: "Student portal account has been deprovisioned." };
    }

    const attempt = await this.cryptoService.verifySlipPinAttempt(
      {
        id: slip.id,
        status: slip.status as SlipStatus,
        expiresAt: slip.expiresAt,
        pinAttempts: slip.pinAttempts,
        maxAttempts: slip.maxAttempts,
        lockoutUntil: slip.lockoutUntil,
      },
      enteredPin,
      slip.pinHash
    );

    if (!attempt.isSuccess) {
      await db.studentAccessSlip.update({
        where: { id: slip.id },
        data: {
          pinAttempts: attempt.newAttemptsCount,
          status: attempt.nextStatus as any,
          lockoutUntil: attempt.lockoutUntil ?? slip.lockoutUntil,
        },
      });
      return {
        valid: false,
        error: attempt.error || "Invalid Reference Code or PIN. Please check your activation slip.",
      };
    }

    return {
      valid: true,
      studentName: `${slip.student.firstName} ${slip.student.lastName}`,
      studentNumber: slip.student.studentNumber,
      schoolName: slip.student.school.name,
      purpose: slip.purpose,
      expiresAt: slip.expiresAt.toISOString(),
    };
  }

  async completeStudentActivationWithSlip(dto: CompleteStudentSlipActivationDto) {
    const passwordCheck = validateServerPasswordPolicy(dto.password, dto.confirmPassword);
    if (!passwordCheck.isValid) {
      throw new BadRequestException(passwordCheck.error);
    }

    const referenceCode = dto.referenceCode.trim().toUpperCase();
    const enteredPin = dto.pin.trim().toUpperCase();

    const slip = await db.studentAccessSlip.findUnique({
      where: { referenceCode },
      include: {
        student: true,
        access: true,
      },
    });

    if (!slip) {
      throw new BadRequestException("Invalid Reference Code or PIN.");
    }
    if (slip.status === "USED") {
      throw new BadRequestException("This activation slip has already been used.");
    }
    if (slip.status === "REVOKED") {
      throw new BadRequestException("This activation slip has been revoked.");
    }

    const policy = await this.resolveSchoolPolicy(slip.tenantId, slip.schoolId);
    if (!policy.isStudentPortalEnabled) {
      throw new ForbiddenException("Student portal access is currently disabled by school policy.");
    }
    if (slip.purpose === "INITIAL_ACTIVATION" && !policy.allowStudentSelfServiceAccess) {
      throw new ForbiddenException("Student self-service activation is disabled by school policy.");
    }

    const attempt = await this.cryptoService.verifySlipPinAttempt(
      {
        id: slip.id,
        status: slip.status as SlipStatus,
        expiresAt: slip.expiresAt,
        pinAttempts: slip.pinAttempts,
        maxAttempts: slip.maxAttempts,
        lockoutUntil: slip.lockoutUntil,
      },
      enteredPin,
      slip.pinHash
    );

    if (!attempt.isSuccess) {
      await db.studentAccessSlip.update({
        where: { id: slip.id },
        data: {
          pinAttempts: attempt.newAttemptsCount,
          status: attempt.nextStatus as any,
          lockoutUntil: attempt.lockoutUntil ?? slip.lockoutUntil,
        },
      });
      throw new BadRequestException(attempt.error || "Invalid Reference Code or PIN.");
    }

    const passwordHash = await this.cryptoService.hashPassword(dto.password);
    const now = new Date();
    const student = slip.student;

    await db.$transaction(async (tx) => {
      let targetUserId = student.userId;

      if (targetUserId) {
        await tx.user.update({
          where: { id: targetUserId },
          data: {
            passwordHash,
            isActive: true,
            failedLoginAttempts: 0,
            lockoutUntil: null,
          },
        });
      } else {
        const newUser = await tx.user.create({
          data: {
            email: `${student.studentNumber.toLowerCase().replace(/[^a-z0-9]/g, "_")}@student.portal.internal`,
            passwordHash,
            firstName: student.firstName,
            lastName: student.lastName,
            platformRole: "USER" as any,
            isActive: true,
          },
        });
        targetUserId = newUser.id;

        await tx.student.update({
          where: { id: student.id },
          data: { userId: targetUserId },
        });

        await tx.userSchoolAccess.create({
          data: {
            userId: targetUserId,
            tenantId: student.tenantId,
            schoolId: student.schoolId,
            status: "ACTIVE",
          },
        });

        const studentRole = await tx.role.findFirst({
          where: { code: "STUDENT" },
        });
        if (studentRole) {
          const membership = await tx.tenantMembership.create({
            data: {
              tenantId: student.tenantId,
              userId: targetUserId,
              status: "ACTIVE",
            },
          });
          await assignMemberRole({
            membershipId: membership.id,
            roleId: studentRole.id,
            roleCode: "STUDENT",
            schoolId: student.schoolId,
            tx,
          });
        }
      }

      await tx.studentAccessSlip.update({
        where: { id: slip.id },
        data: {
          status: "USED" as any,
          usedAt: now,
        },
      });

      await tx.studentPortalAccess.update({
        where: { id: slip.accessId },
        data: {
          provisionedUserId: targetUserId,
          status: "ACTIVE" as any,
          authorizationSource:
            slip.purpose === "INITIAL_ACTIVATION"
              ? ("SLIP_ACTIVATION" as any)
              : undefined,
          activatedAt: slip.access?.activatedAt ?? now,
          lastActivatedSlipId: slip.id,
        },
      });
    });

    return {
      success: true,
      message:
        slip.purpose === "PASSWORD_RECOVERY"
          ? "Password updated successfully. You may now sign in with your Student ID."
          : "Student account activated successfully. You may now sign in with your Student ID.",
    };
  }
}
