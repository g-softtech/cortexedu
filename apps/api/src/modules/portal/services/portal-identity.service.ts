import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
  ConflictException,
} from "@nestjs/common";
import { extractRolesForSchool, isTenantAdminAssignment, assignMemberRole } from "../../common/auth/role-resolution.helper.js";
import { TransactionalEmailService } from "../../common/email/transactional-email.service.js";
import * as crypto from "crypto";
import * as argon2 from "argon2";
import {
  db,
  PlatformRole,
  PortalTargetType,
  InvitationStatus,
  MembershipStatus,
  AuditAction,
  StudentStatus,
  GuardianRelationship,
} from "@schoolos/database";
import {
  CreateGuardianInvitationDto,
  AcceptGuardianInvitationDto,
  ProvisionStudentAccessDto,
  CreateStudentActivationSlipDto,
  ActivateStudentWithSlipDto,
  AdminLinkIdentityDto,
  AdminUnlinkIdentityDto,
  CustodyManagementDto,
  SuspendAccessDto,
} from "../dto/portal-identity.dto.js";

@Injectable()
export class PortalIdentityService {
  /**
   * Helper: Hash invitation/activation token using SHA-256
   */
  private hashToken(rawToken: string): string {
    return crypto.createHash("sha256").update(rawToken.trim()).digest("hex");
  }

  /**
   * Helper: Verify caller has administrative authorization (SUPER_ADMIN, TENANT_ADMIN, or SCHOOL_ADMIN with school access) for the tenant
   */
  async authorizeTenantAdmin(userId: string, tenantId: string) {
    const user = await db.user.findUnique({
      where: { id: userId },
      include: {
        tenantMemberships: {
          where: { tenantId, status: MembershipStatus.ACTIVE },
          include: {
            roleAssignments: {
              include: { role: true },
            },
          },
        },
        schoolAccess: {
          where: { tenantId, status: MembershipStatus.ACTIVE },
        },
      },
    });

    if (!user) {
      throw new ForbiddenException("Authenticated identity not found");
    }

    if (user.platformRole === PlatformRole.SUPER_ADMIN) {
      return {
        user,
        isSuperAdmin: true,
        isTenantAdmin: true,
        isSchoolAdmin: false,
        adminSchoolIds: [] as string[],
      };
    }

    const membership = user.tenantMemberships[0];
    if (!membership) {
      throw new ForbiddenException("User has no active membership in this tenant organization");
    }

    const isTenantAdmin = isTenantAdminAssignment(membership.roleAssignments);
    const adminSchoolIds: string[] = user.schoolAccess
      ? user.schoolAccess
        .filter((sa) => extractRolesForSchool(membership.roleAssignments, sa.schoolId).includes("SCHOOL_ADMIN"))
        .map((sa) => sa.schoolId)
      : [];
    const isSchoolAdmin = adminSchoolIds.length > 0;
    const hasSchoolAccess = adminSchoolIds.length > 0;

    if (!isTenantAdmin && !(isSchoolAdmin && hasSchoolAccess)) {
      throw new ForbiddenException("Administrative privilege required: TENANT_ADMIN or SCHOOL_ADMIN role missing");
    }

    return {
      user,
      isSuperAdmin: false,
      isTenantAdmin,
      isSchoolAdmin,
      adminSchoolIds,
      membership,
    };
  }

  /**
   * Helper: Verify caller has administrative authorization for target school
   */
  async authorizeSchoolAdmin(userId: string, schoolId: string) {
    const school = await db.school.findUnique({ where: { id: schoolId } });
    if (!school) {
      throw new NotFoundException("School not found");
    }

    const user = await db.user.findUnique({
      where: { id: userId },
      include: {
        tenantMemberships: {
          where: { tenantId: school.tenantId, status: MembershipStatus.ACTIVE },
          include: {
            roleAssignments: {
              include: { role: true },
            },
          },
        },
        schoolAccess: {
          where: { schoolId, status: MembershipStatus.ACTIVE },
        },
      },
    });

    if (!user) {
      throw new ForbiddenException("Authenticated identity not found");
    }

    if (user.platformRole === PlatformRole.SUPER_ADMIN) {
      return { user, school, tenantId: school.tenantId };
    }

    const membership = user.tenantMemberships[0];
    if (!membership) {
      throw new ForbiddenException("User has no active membership in school's tenant organization");
    }

    const roles = extractRolesForSchool(membership.roleAssignments, schoolId, school.tenantId);
    const isTenantAdmin = roles.includes("TENANT_ADMIN");
    const isSchoolAdmin = roles.includes("SCHOOL_ADMIN");
    const hasSchoolAccess = user.schoolAccess.length > 0;

    if (!isTenantAdmin && !(isSchoolAdmin && hasSchoolAccess)) {
      throw new ForbiddenException("User lacks administrative authorization for this school");
    }

    return { user, school, tenantId: school.tenantId };
  }

  /**
   * Helper: Find or provision standard system role in tenant
   */
  private async getOrCreateRole(tenantId: string, roleCode: "GUARDIAN" | "STUDENT") {
    // 1. Try global canonical role (tenantId = null)
    let role = await db.role.findFirst({
      where: { code: roleCode, tenantId: null },
    });

    // 2. Try tenant-scoped role
    if (!role) {
      role = await db.role.findFirst({
        where: { code: roleCode, tenantId },
      });
    }

    // 3. Fallback: Create tenant-scoped system role
    if (!role) {
      role = await db.role.create({
        data: {
          tenantId,
          code: roleCode,
          name: roleCode === "GUARDIAN" ? "Guardian" : "Student",
          isSystem: true,
        },
      });
    }

    return role;
  }

  // =========================================================================
  // 1. GUARDIAN INVITATION & ACTIVATION LIFECYCLE
  // =========================================================================

  /**
   * Step 1A: Administrator issues single-use invitation for Guardian profile
   */
  async createGuardianInvitation(
    adminUserId: string,
    tenantId: string,
    dto: CreateGuardianInvitationDto,
    meta?: { ip?: string; userAgent?: string }
  ) {
    const auth = await this.authorizeTenantAdmin(adminUserId, tenantId);

    const guardian = await db.guardian.findFirst({
      where: { id: dto.guardianId, tenantId },
      include: { user: true, students: { include: { student: true } } },
    });

    if (!guardian) {
      throw new NotFoundException("Guardian profile not found in this tenant");
    }

    // Exact school scoping: If School Admin, must have active access to at least one school of the guardian's wards
    if (!auth.isSuperAdmin && !auth.isTenantAdmin && auth.isSchoolAdmin) {
      const associatedSchoolIds = [...new Set(guardian.students.map((s) => s.student.schoolId))];
      const canManage =
        associatedSchoolIds.length === 0 ||
        associatedSchoolIds.some((sId) => auth.adminSchoolIds.includes(sId));
      if (!canManage) {
        throw new ForbiddenException(
          "Administrative privilege required: School Admin does not have authorization for this guardian's school(s)"
        );
      }
    }

    if (guardian.userId) {
      throw new ConflictException(
        `Guardian is already linked to User account (${guardian.user?.email || guardian.userId}). Unlink first to re-invite.`
      );
    }

    if (!guardian.email || !guardian.email.trim()) {
      throw new BadRequestException("Guardian record lacks a valid email address for invitation dispatch");
    }

    const normalizedEmail = guardian.email.trim().toLowerCase();
    const expiryDays = dto.expiresInDays || 7;
    const expiresAt = new Date(Date.now() + expiryDays * 24 * 60 * 60 * 1000);

    // Invalidate existing pending invitations for this guardian
    await db.portalInvitation.updateMany({
      where: {
        tenantId,
        targetRecordId: guardian.id,
        targetType: PortalTargetType.GUARDIAN,
        status: InvitationStatus.PENDING,
      },
      data: {
        status: InvitationStatus.REVOKED,
        revokedAt: new Date(),
        revokedByUserId: adminUserId,
      },
    });

    // Generate cryptographic 32-byte single-use token
    const rawToken = crypto.randomBytes(32).toString("hex");
    const tokenHash = this.hashToken(rawToken);

    const invitation = await db.portalInvitation.create({
      data: {
        tenantId,
        targetType: PortalTargetType.GUARDIAN,
        targetRecordId: guardian.id,
        recipientEmail: normalizedEmail,
        tokenHash,
        status: InvitationStatus.PENDING,
        expiresAt,
        createdByUserId: adminUserId,
      },
    });

    await db.securityAuditLog.create({
      data: {
        tenantId,
        userId: adminUserId,
        action: AuditAction.MEMBERSHIP_CREATED,
        resource: "portal.invitation.guardian",
        ipAddress: meta?.ip,
        userAgent: meta?.userAgent,
        metadata: {
          invitationId: invitation.id,
          guardianId: guardian.id,
          recipientEmail: normalizedEmail,
          expiresAt: expiresAt.toISOString(),
        },
      },
    });

    const webBaseUrl = (
      process.env.WEB_APP_URL ||
      process.env.NEXT_PUBLIC_APP_URL ||
      "http://localhost:3002"
    ).replace(/\/+$/, "");
    const activationUrl = `${webBaseUrl}/activate/guardian?token=${rawToken}`;

    let deliveryStatus: "SENT" | "FAILED" | "MANUAL_ONLY" = "MANUAL_ONLY";
    let deliveryProvider = "MANUAL_LINK_ONLY";
    let deliveryFailureReason: string | null = null;

    try {
      const emailResult = await new TransactionalEmailService().send({
        recipient: normalizedEmail,
        subject: "You have been invited to CortexEdu Parent/Guardian Portal",
        text: [
          `Hello,`,
          ``,
          `You have been invited to activate your CortexEdu Parent/Guardian Portal account.`,
          `Activate your account using the link below:`,
          activationUrl,
          ``,
          `If you did not expect this invitation, please ignore this email.`,
        ].join("\n"),
      });
      deliveryStatus = emailResult.deliveryStatus;
      deliveryProvider = emailResult.provider;
      deliveryFailureReason = emailResult.failureReason;
    } catch (err: any) {
      deliveryStatus = "FAILED";
      deliveryProvider = "SENDER";
      deliveryFailureReason = err?.message ? String(err.message).slice(0, 300) : "Email dispatch failed";
    }

    // Return the raw token strictly once at creation time (never stored in DB plaintext)
    return {
      invitationId: invitation.id,
      guardianId: guardian.id,
      recipientEmail: normalizedEmail,
      expiresAt: invitation.expiresAt,
      invitationToken: rawToken,
      activationUrl,
      deliveryStatus,
      deliveryProvider,
      deliveryFailureReason,
    };
  }

  /**
   * Step 1B: Guardian accepts invitation, verifies credentials, and activates portal access
   */
  async acceptGuardianInvitation(
    dto: AcceptGuardianInvitationDto,
    meta?: { ip?: string; userAgent?: string }
  ) {
    if (!dto.token || !dto.token.trim()) {
      throw new BadRequestException("Invitation token is required");
    }

    const tokenHash = this.hashToken(dto.token);
    const invitation = await db.portalInvitation.findUnique({
      where: { tokenHash },
      include: { tenant: true },
    });

    if (!invitation || invitation.targetType !== PortalTargetType.GUARDIAN) {
      throw new NotFoundException("Invalid or unrecognized invitation token");
    }

    // Replay & Expiry Checks
    if (invitation.status === InvitationStatus.ACCEPTED) {
      throw new BadRequestException("This invitation has already been accepted and cannot be reused");
    }

    if (invitation.status === InvitationStatus.REVOKED) {
      throw new BadRequestException("This invitation has been revoked by school administration");
    }

    if (invitation.expiresAt < new Date()) {
      await db.portalInvitation.update({
        where: { id: invitation.id },
        data: { status: InvitationStatus.EXPIRED },
      });
      throw new BadRequestException("This invitation has expired. Please request a new invitation from your school.");
    }

    const tenantId = invitation.tenantId;
    const guardianId = invitation.targetRecordId;
    const email = invitation.recipientEmail!;

    const guardianRole = await this.getOrCreateRole(tenantId, "GUARDIAN");

    // Execute atomic binding inside transaction
    const result = await db.$transaction(async (tx) => {
      // 1. Find or create global User
      let user = await tx.user.findUnique({ where: { email } });
      const passwordHash = await argon2.hash(dto.password);

      if (!user) {
        user = await tx.user.create({
          data: {
            email,
            passwordHash,
            firstName: dto.firstName || "Guardian",
            lastName: dto.lastName || "Account",
            isActive: true,
            platformRole: PlatformRole.USER,
          },
        });
      } else {
        if (user.isSuspended) {
          throw new ForbiddenException("Associated user account is suspended. Contact school administration.");
        }
        // Activate user and establish their new password
        user = await tx.user.update({
          where: { id: user.id },
          data: {
            passwordHash,
            isActive: true,
            ...(dto.firstName ? { firstName: dto.firstName } : {}),
            ...(dto.lastName ? { lastName: dto.lastName } : {}),
          },
        });
      }

      // 2. Enforce/upsert TenantMembership
      let membership = await tx.tenantMembership.findUnique({
        where: { tenantId_userId: { tenantId, userId: user.id } },
      });

      if (!membership) {
        membership = await tx.tenantMembership.create({
          data: {
            tenantId,
            userId: user.id,
            status: MembershipStatus.ACTIVE,
          },
        });
      } else if (membership.status !== MembershipStatus.ACTIVE) {
        membership = await tx.tenantMembership.update({
          where: { id: membership.id },
          data: { status: MembershipStatus.ACTIVE },
        });
      }

      // 3. Assign GUARDIAN role (school-scoped via invitation.schoolId or ward schools)
      const guardianSchoolIds = new Set<string>();
      if (invitation.schoolId) {
        guardianSchoolIds.add(invitation.schoolId);
      } else {
        const gWards = await tx.studentGuardian.findMany({
          where: { guardianId },
          select: { student: { select: { schoolId: true } } },
        });
        for (const w of gWards) guardianSchoolIds.add(w.student.schoolId);
      }
      for (const gSchoolId of guardianSchoolIds) {
        await assignMemberRole({
          membershipId: membership.id,
          roleId: guardianRole.id,
          roleCode: "GUARDIAN",
          schoolId: gSchoolId,
          tx,
        });
      }

      // 4. Bind Guardian profile
      const targetGuardian = await tx.guardian.findUnique({
        where: { id: guardianId },
      });

      if (!targetGuardian || targetGuardian.tenantId !== tenantId) {
        throw new NotFoundException("Guardian profile no longer exists in this tenant");
      }

      if (targetGuardian.userId && targetGuardian.userId !== user.id) {
        throw new ConflictException("Guardian profile is already linked to another user account");
      }

      await tx.guardian.update({
        where: { id: guardianId },
        data: { userId: user.id },
      });

      // 5. Multi-school ward aggregation & UserSchoolAccess provisioning
      const wardLinks = await tx.studentGuardian.findMany({
        where: { guardianId },
        include: { student: true },
      });

      const uniqueSchoolIds = [...new Set(wardLinks.map((wl) => wl.student.schoolId))];

      for (const schoolId of uniqueSchoolIds) {
        const existingAccess = await tx.userSchoolAccess.findFirst({
          where: {
            userId: user.id,
            tenantId,
            schoolId,
            campusId: null,
          },
        });

        if (!existingAccess) {
          await tx.userSchoolAccess.create({
            data: {
              userId: user.id,
              tenantId,
              schoolId,
              campusId: null,
              status: MembershipStatus.ACTIVE,
            },
          });
        } else if (existingAccess.status !== MembershipStatus.ACTIVE) {
          await tx.userSchoolAccess.update({
            where: { id: existingAccess.id },
            data: { status: MembershipStatus.ACTIVE },
          });
        }
      }

      // 6. Seal invitation atomically (prevents concurrent double-acceptance race condition)
      const sealed = await tx.portalInvitation.updateMany({
        where: { id: invitation.id, status: InvitationStatus.PENDING },
        data: {
          status: InvitationStatus.ACCEPTED,
          acceptedAt: new Date(),
          acceptedByUserId: user.id,
        },
      });

      if (sealed.count === 0) {
        throw new ConflictException("This invitation has already been accepted or is no longer valid");
      }

      // 7. Security audit log
      await tx.securityAuditLog.create({
        data: {
          tenantId,
          userId: user.id,
          action: AuditAction.PORTAL_IDENTITY_LINKED,
          resource: "portal.guardian.activate",
          ipAddress: meta?.ip,
          userAgent: meta?.userAgent,
          metadata: {
            invitationId: invitation.id,
            guardianId,
            linkedUserId: user.id,
            schoolsProvisioned: uniqueSchoolIds,
          },
        },
      });

      return {
        success: true,
        userId: user.id,
        tenantId,
        schoolsCount: uniqueSchoolIds.length,
      };
    });

    return result;
  }

  /**
   * Guardian verifies invitation token before setting password
   */
  async verifyGuardianInvitation(rawToken: string) {
    if (!rawToken || !rawToken.trim()) {
      throw new BadRequestException("Invitation token is required");
    }
    const tokenHash = this.hashToken(rawToken);
    const invitation = await db.portalInvitation.findUnique({
      where: { tokenHash },
      include: { tenant: true },
    });

    if (!invitation || invitation.targetType !== PortalTargetType.GUARDIAN) {
      throw new NotFoundException("Invalid or unrecognized invitation token");
    }

    if (invitation.status === InvitationStatus.ACCEPTED) {
      throw new BadRequestException("This invitation has already been accepted and cannot be reused");
    }

    if (invitation.status === InvitationStatus.REVOKED) {
      throw new BadRequestException("This invitation has been revoked by school administration");
    }

    if (invitation.expiresAt < new Date()) {
      await db.portalInvitation.update({
        where: { id: invitation.id },
        data: { status: InvitationStatus.EXPIRED },
      });
      throw new BadRequestException("This invitation has expired. Please request a new invitation from your school.");
    }

    const guardian = await db.guardian.findUnique({
      where: { id: invitation.targetRecordId },
      include: {
        students: {
          include: {
            student: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                studentNumber: true,
              },
            },
          },
        },
      },
    });

    return {
      valid: true,
      email: invitation.recipientEmail,
      guardianName: guardian ? `${guardian.firstName} ${guardian.lastName}` : "Guardian",
      organizationName: invitation.tenant?.name || "Greenfield Academy",
      expiresAt: invitation.expiresAt,
      linkedWards: guardian?.students?.map((s) => ({
        id: s.student.id,
        name: `${s.student.firstName} ${s.student.lastName}`,
        studentNumber: s.student.studentNumber,
      })) || [],
    };
  }

  // =========================================================================
  // 2. STUDENT PROVISIONING & ACTIVATION LIFECYCLE
  // =========================================================================

  /**
   * Step 2A: Direct school-controlled student account provisioning
   */
  async provisionStudentAccess(
    adminUserId: string,
    schoolId: string,
    dto: ProvisionStudentAccessDto,
    meta?: { ip?: string; userAgent?: string }
  ) {
    const { school, tenantId } = await this.authorizeSchoolAdmin(adminUserId, schoolId);

    const student = await db.student.findFirst({
      where: { id: dto.studentId, schoolId },
      include: { user: true },
    });

    if (!student) {
      throw new NotFoundException("Student record not found in this school");
    }

    if (student.status !== StudentStatus.ACTIVE) {
      throw new BadRequestException(`Cannot provision portal access: Student enrollment is ${student.status}`);
    }

    if (student.userId) {
      throw new ConflictException(
        `Student is already provisioned and linked to User account (${student.user?.email || student.userId})`
      );
    }

    // Determine verified student login email (no synthetic emails allowed per Phase guardrails)
    const loginEmail = (dto.email || dto.customEmail || "").trim().toLowerCase();
    if (!loginEmail || !loginEmail.includes("@")) {
      throw new BadRequestException("A valid deliverable email address is required for student account creation. Synthetic emails are strictly prohibited.");
    }

    const existingUser = await db.user.findUnique({ where: { email: loginEmail } });
    if (existingUser) {
      throw new ConflictException(`User identifier ${loginEmail} is already in use. Please specify a custom email.`);
    }

    const studentRole = await this.getOrCreateRole(tenantId, "STUDENT");
    const passwordHash = await argon2.hash(dto.initialPassword);

    const result = await db.$transaction(async (tx) => {
      // 1. Create User account
      const user = await tx.user.create({
        data: {
          email: loginEmail!,
          passwordHash,
          firstName: student.firstName,
          lastName: student.lastName,
          isActive: true,
          platformRole: PlatformRole.USER,
        },
      });

      // 2. Create TenantMembership
      const membership = await tx.tenantMembership.create({
        data: {
          tenantId,
          userId: user.id,
          status: MembershipStatus.ACTIVE,
        },
      });

      // 3. Assign STUDENT role
      await assignMemberRole({
        membershipId: membership.id,
        roleId: studentRole.id,
        roleCode: "STUDENT",
        schoolId: student.schoolId,
        tx,
      });

      // 4. Provision UserSchoolAccess (scoped to student's school and campus)
      await tx.userSchoolAccess.create({
        data: {
          userId: user.id,
          tenantId,
          schoolId,
          campusId: student.currentCampusId || null,
          status: MembershipStatus.ACTIVE,
        },
      });

      // 5. Link Student.userId
      await tx.student.update({
        where: { id: student.id },
        data: { userId: user.id },
      });

      // 6. Audit log
      await tx.securityAuditLog.create({
        data: {
          tenantId,
          userId: adminUserId,
          action: AuditAction.PORTAL_IDENTITY_LINKED,
          resource: "portal.student.provision",
          ipAddress: meta?.ip,
          userAgent: meta?.userAgent,
          metadata: {
            studentId: student.id,
            studentNumber: student.studentNumber,
            provisionedUserId: user.id,
            loginEmail,
          },
        },
      });

      return {
        success: true,
        studentId: student.id,
        studentNumber: student.studentNumber,
        userId: user.id,
        loginEmail,
      };
    });

    return result;
  }

  /**
   * Step 2B: Generate single-use Student Activation Slip (for student self-activation)
   */
  async createStudentActivationSlip(
    adminUserId: string,
    schoolId: string,
    dto: CreateStudentActivationSlipDto,
    meta?: { ip?: string; userAgent?: string }
  ) {
    const { school, tenantId } = await this.authorizeSchoolAdmin(adminUserId, schoolId);

    const student = await db.student.findFirst({
      where: { id: dto.studentId, schoolId },
    });

    if (!student) {
      throw new NotFoundException("Student record not found in this school");
    }

    if (student.status !== StudentStatus.ACTIVE) {
      throw new BadRequestException(`Cannot issue activation slip: Student status is ${student.status}`);
    }

    if (student.userId) {
      throw new ConflictException("Student is already linked to a User account. Reset credentials instead.");
    }

    const expiryDays = dto.expiresInDays || 30;
    const expiresAt = new Date(Date.now() + expiryDays * 24 * 60 * 60 * 1000);

    // Invalidate existing pending activation slips
    await db.portalInvitation.updateMany({
      where: {
        tenantId,
        schoolId,
        targetRecordId: student.id,
        targetType: PortalTargetType.STUDENT,
        status: InvitationStatus.PENDING,
      },
      data: {
        status: InvitationStatus.REVOKED,
        revokedAt: new Date(),
        revokedByUserId: adminUserId,
      },
    });

    const rawToken = crypto.randomBytes(32).toString("hex");
    const tokenHash = this.hashToken(rawToken);

    const slip = await db.portalInvitation.create({
      data: {
        tenantId,
        schoolId,
        targetType: PortalTargetType.STUDENT,
        targetRecordId: student.id,
        tokenHash,
        status: InvitationStatus.PENDING,
        expiresAt,
        createdByUserId: adminUserId,
      },
    });

    await db.securityAuditLog.create({
      data: {
        tenantId,
        userId: adminUserId,
        action: AuditAction.MEMBERSHIP_CREATED,
        resource: "portal.student.slip",
        ipAddress: meta?.ip,
        userAgent: meta?.userAgent,
        metadata: {
          invitationId: slip.id,
          studentId: student.id,
          studentNumber: student.studentNumber,
          expiresAt: expiresAt.toISOString(),
        },
      },
    });

    return {
      slipId: slip.id,
      studentId: student.id,
      studentNumber: student.studentNumber,
      schoolCode: school.code,
      expiresAt: slip.expiresAt,
      activationToken: rawToken,
    };
  }

  /**
   * Step 2C: Student activates account using Activation Slip
   */
  async activateStudentWithSlip(
    dto: ActivateStudentWithSlipDto,
    meta?: { ip?: string; userAgent?: string }
  ) {
    if (!dto.token || !dto.token.trim()) {
      throw new BadRequestException("Activation token is required");
    }

    const tokenHash = this.hashToken(dto.token);
    const slip = await db.portalInvitation.findUnique({
      where: { tokenHash },
      include: { school: true },
    });

    if (!slip || slip.targetType !== PortalTargetType.STUDENT) {
      throw new NotFoundException("Invalid or unrecognized student activation token");
    }

    if (slip.status === InvitationStatus.ACCEPTED) {
      throw new BadRequestException("This activation slip has already been used");
    }

    if (slip.status === InvitationStatus.REVOKED) {
      throw new BadRequestException("This activation slip has been revoked by administration");
    }

    if (slip.expiresAt < new Date()) {
      await db.portalInvitation.update({
        where: { id: slip.id },
        data: { status: InvitationStatus.EXPIRED },
      });
      throw new BadRequestException("Activation slip has expired. Request a new slip from your school bursary/office.");
    }

    const student = await db.student.findUnique({
      where: { id: slip.targetRecordId },
    });

    if (!student || student.status !== StudentStatus.ACTIVE) {
      throw new BadRequestException("Student enrollment is no longer active");
    }

    if (student.userId) {
      throw new ConflictException("Student is already linked to an existing account");
    }

    const tenantId = slip.tenantId;
    const schoolId = slip.schoolId!;

    const config = await db.portalSchoolConfig.findUnique({
      where: { tenantId_schoolId: { tenantId, schoolId } },
    });
    if (!config?.isStudentPortalEnabled) {
      throw new ForbiddenException("Student portal access is disabled by school policy.");
    }
    if (!(config as any)?.allowStudentSelfServiceAccess) {
      throw new ForbiddenException("Independent student self-service access is disabled by school policy.");
    }

    const loginEmail = dto.email ? dto.email.trim().toLowerCase() : "";
    if (!loginEmail || !loginEmail.includes("@")) {
      throw new BadRequestException("A valid deliverable email address is required for student account activation. Synthetic emails are strictly prohibited.");
    }

    const existingUser = await db.user.findUnique({ where: { email: loginEmail } });
    if (existingUser) {
      throw new ConflictException(`User identifier ${loginEmail} is already registered.`);
    }

    const passwordHash = await argon2.hash(dto.password);
    const studentRole = await this.getOrCreateRole(tenantId, "STUDENT");

    const result = await db.$transaction(async (tx) => {
      // 1. Create User
      const user = await tx.user.create({
        data: {
          email: loginEmail,
          passwordHash,
          firstName: student.firstName,
          lastName: student.lastName,
          isActive: true,
          platformRole: PlatformRole.USER,
        },
      });

      // 2. Create TenantMembership
      const membership = await tx.tenantMembership.create({
        data: {
          tenantId,
          userId: user.id,
          status: MembershipStatus.ACTIVE,
        },
      });

      // 3. Assign role
      await assignMemberRole({
        membershipId: membership.id,
        roleId: studentRole.id,
        roleCode: "STUDENT",
        schoolId,
        tx,
      });

      // 4. Provision school access
      await tx.userSchoolAccess.create({
        data: {
          userId: user.id,
          tenantId,
          schoolId,
          campusId: student.currentCampusId || null,
          status: MembershipStatus.ACTIVE,
        },
      });

      // 5. Link Student
      await tx.student.update({
        where: { id: student.id },
        data: { userId: user.id },
      });

      // 6. Seal slip atomically (prevents concurrent double-acceptance race condition)
      const sealed = await tx.portalInvitation.updateMany({
        where: { id: slip.id, status: InvitationStatus.PENDING },
        data: {
          status: InvitationStatus.ACCEPTED,
          acceptedAt: new Date(),
          acceptedByUserId: user.id,
        },
      });

      if (sealed.count === 0) {
        throw new ConflictException("This activation slip has already been used or is no longer valid");
      }

      // 7. Audit log
      await tx.securityAuditLog.create({
        data: {
          tenantId,
          userId: user.id,
          action: AuditAction.PORTAL_IDENTITY_LINKED,
          resource: "portal.student.activate_slip",
          ipAddress: meta?.ip,
          userAgent: meta?.userAgent,
          metadata: {
            slipId: slip.id,
            studentId: student.id,
            studentNumber: student.studentNumber,
            userId: user.id,
          },
        },
      });

      return {
        success: true,
        userId: user.id,
        studentId: student.id,
        studentNumber: student.studentNumber,
        loginEmail,
      };
    });

    return result;
  }

  // =========================================================================
  // 3. EXPLICIT IDENTITY LINKING & UNLINKING
  // =========================================================================

  /**
   * Explicit administrator-assisted identity linking
   */
  async linkIdentity(
    adminUserId: string,
    dto: AdminLinkIdentityDto,
    meta?: { ip?: string; userAgent?: string }
  ) {
    await this.authorizeTenantAdmin(adminUserId, dto.tenantId);

    const targetUser = await db.user.findUnique({
      where: { id: dto.targetUserId },
      include: {
        tenantMemberships: {
          where: { tenantId: dto.tenantId, status: MembershipStatus.ACTIVE },
        },
      },
    });

    if (!targetUser || !targetUser.isActive || targetUser.isSuspended) {
      throw new BadRequestException("Target user account not found or is inactive/suspended");
    }

    if (targetUser.tenantMemberships.length === 0) {
      throw new BadRequestException("Target user account lacks an active membership in this tenant");
    }

    const membership = targetUser.tenantMemberships[0];

    if (dto.domainType === PortalTargetType.GUARDIAN) {
      const guardian = await db.guardian.findFirst({
        where: { id: dto.domainRecordId, tenantId: dto.tenantId },
      });

      if (!guardian) {
        throw new NotFoundException("Guardian record not found in this tenant");
      }

      if (guardian.userId) {
        throw new ConflictException("Guardian record is already linked to a user account");
      }

      // Check if user already holds a guardian record in this tenant (compound uniqueness @@unique([tenantId, userId]))
      const existingUserGuardian = await db.guardian.findFirst({
        where: { tenantId: dto.tenantId, userId: dto.targetUserId },
      });

      if (existingUserGuardian) {
        throw new ConflictException("Target user is already linked to another Guardian profile in this tenant");
      }

      const guardianRole = await this.getOrCreateRole(dto.tenantId, "GUARDIAN");

      return db.$transaction(async (tx) => {
        // 1. Link guardian
        await tx.guardian.update({
          where: { id: guardian.id },
          data: { userId: targetUser.id },
        });

        // 2. Provision UserSchoolAccess and school-scoped GUARDIAN role for all ward schools
        const wardLinks = await tx.studentGuardian.findMany({
          where: { guardianId: guardian.id },
          include: { student: true },
        });
        for (const wl of wardLinks) {
          await assignMemberRole({
            membershipId: membership.id,
            roleId: guardianRole.id,
            roleCode: "GUARDIAN",
            schoolId: wl.student.schoolId,
            tx,
          });
        }

        const uniqueSchoolIds = [...new Set(wardLinks.map((wl) => wl.student.schoolId))];
        for (const schoolId of uniqueSchoolIds) {
          const hasAccess = await tx.userSchoolAccess.findFirst({
            where: { userId: targetUser.id, tenantId: dto.tenantId, schoolId, campusId: null },
          });
          if (!hasAccess) {
            await tx.userSchoolAccess.create({
              data: {
                userId: targetUser.id,
                tenantId: dto.tenantId,
                schoolId,
                campusId: null,
                status: MembershipStatus.ACTIVE,
              },
            });
          } else if (hasAccess.status !== MembershipStatus.ACTIVE) {
            await tx.userSchoolAccess.update({
              where: { id: hasAccess.id },
              data: { status: MembershipStatus.ACTIVE },
            });
          }
        }

        // 4. Audit
        await tx.securityAuditLog.create({
          data: {
            tenantId: dto.tenantId,
            userId: adminUserId,
            action: AuditAction.PORTAL_IDENTITY_LINKED,
            resource: "portal.admin.link_guardian",
            ipAddress: meta?.ip,
            userAgent: meta?.userAgent,
            metadata: {
              guardianId: guardian.id,
              targetUserId: targetUser.id,
              justification: dto.justificationReason,
            },
          },
        });

        return { success: true, domainType: "GUARDIAN", domainRecordId: guardian.id, userId: targetUser.id };
      });
    }

    if (dto.domainType === PortalTargetType.STUDENT) {
      const student = await db.student.findFirst({
        where: { id: dto.domainRecordId, tenantId: dto.tenantId },
      });

      if (!student) {
        throw new NotFoundException("Student record not found in this tenant");
      }

      if (student.userId) {
        throw new ConflictException("Student record is already linked to a user account");
      }

      if (student.status !== StudentStatus.ACTIVE) {
        throw new BadRequestException(`Cannot link student with status: ${student.status}`);
      }

      // Check compound uniqueness @@unique([schoolId, userId])
      const existingUserStudentInSchool = await db.student.findFirst({
        where: { schoolId: student.schoolId, userId: dto.targetUserId },
      });

      if (existingUserStudentInSchool) {
        throw new ConflictException("Target user is already linked to another Student record in this school");
      }

      const studentRole = await this.getOrCreateRole(dto.tenantId, "STUDENT");

      return db.$transaction(async (tx) => {
        // 1. Link student
        await tx.student.update({
          where: { id: student.id },
          data: { userId: targetUser.id },
        });

        // 2. Assign role if missing
        await assignMemberRole({
          membershipId: membership.id,
          roleId: studentRole.id,
          roleCode: "STUDENT",
          schoolId: student.schoolId,
          tx,
        });

        // 3. Provision school access
        const hasAccess = await tx.userSchoolAccess.findFirst({
          where: { userId: targetUser.id, tenantId: dto.tenantId, schoolId: student.schoolId },
        });
        if (!hasAccess) {
          await tx.userSchoolAccess.create({
            data: {
              userId: targetUser.id,
              tenantId: dto.tenantId,
              schoolId: student.schoolId,
              campusId: student.currentCampusId || null,
              status: MembershipStatus.ACTIVE,
            },
          });
        }

        // 4. Audit
        await tx.securityAuditLog.create({
          data: {
            tenantId: dto.tenantId,
            userId: adminUserId,
            action: AuditAction.PORTAL_IDENTITY_LINKED,
            resource: "portal.admin.link_student",
            ipAddress: meta?.ip,
            userAgent: meta?.userAgent,
            metadata: {
              studentId: student.id,
              targetUserId: targetUser.id,
              justification: dto.justificationReason,
            },
          },
        });

        return { success: true, domainType: "STUDENT", domainRecordId: student.id, userId: targetUser.id };
      });
    }

    throw new BadRequestException("Unsupported domain type");
  }

  /**
   * Explicit administrator-assisted identity unlinking (with multi-role safety checks)
   */
  async unlinkIdentity(
    adminUserId: string,
    dto: AdminUnlinkIdentityDto,
    meta?: { ip?: string; userAgent?: string }
  ) {
    const auth = await this.authorizeTenantAdmin(adminUserId, dto.tenantId);

    if (dto.domainType === PortalTargetType.GUARDIAN) {
      const guardian = await db.guardian.findFirst({
        where: { id: dto.domainRecordId, tenantId: dto.tenantId },
        include: { user: true, students: { include: { student: true } } },
      });

      if (!guardian) {
        throw new NotFoundException("Guardian profile not found in this tenant");
      }

      if (!guardian.userId) {
        throw new BadRequestException("Guardian profile is not linked to any user account");
      }

      if (guardian.user && guardian.user.isActive) {
        throw new BadRequestException(
          "Active portal user accounts cannot be unlinked via placeholder removal. Suspend or deactivate the user account first."
        );
      }

      const unlinkedUserId = guardian.userId;
      const associatedSchoolIds = [...new Set(guardian.students.map((s) => s.student.schoolId))];

      // Exact school scoping: If School Admin, must have active access to at least one school of the guardian's wards
      if (!auth.isSuperAdmin && !auth.isTenantAdmin && auth.isSchoolAdmin) {
        const canManage =
          associatedSchoolIds.length === 0 ||
          associatedSchoolIds.some((sId) => auth.adminSchoolIds.includes(sId));
        if (!canManage) {
          throw new ForbiddenException(
            "Administrative privilege required: School Admin does not have authorization for this guardian's school(s)"
          );
        }
      }

      return db.$transaction(async (tx) => {
        // 1. Unlink guardian
        await tx.guardian.update({
          where: { id: guardian.id },
          data: { userId: null },
        });

        // 2. Multi-Role Safety Check: Does the user require UserSchoolAccess for other roles?
        for (const schoolId of associatedSchoolIds) {
          const hasStaffProfile = await tx.staffProfile.findFirst({
            where: { userId: unlinkedUserId, schoolId },
          });

          const hasOtherStudentProfile = await tx.student.findFirst({
            where: { userId: unlinkedUserId, schoolId },
          });

          const hasOtherGuardianWards = await tx.studentGuardian.findFirst({
            where: {
              guardian: { userId: unlinkedUserId, tenantId: dto.tenantId },
              student: { schoolId },
            },
          });

          // Only revoke school access if user has ZERO other legitimate reasons to access this school
          if (!hasStaffProfile && !hasOtherStudentProfile && !hasOtherGuardianWards) {
            await tx.userSchoolAccess.updateMany({
              where: { userId: unlinkedUserId, tenantId: dto.tenantId, schoolId },
              data: { status: MembershipStatus.REVOKED },
            });
          }
        }

        // 3. Audit log
        await tx.securityAuditLog.create({
          data: {
            tenantId: dto.tenantId,
            userId: adminUserId,
            action: AuditAction.PORTAL_IDENTITY_UNLINKED,
            resource: "portal.admin.unlink_guardian",
            ipAddress: meta?.ip,
            userAgent: meta?.userAgent,
            metadata: {
              guardianId: guardian.id,
              unlinkedUserId,
              justification: dto.justificationReason,
            },
          },
        });

        return { success: true, domainType: "GUARDIAN", domainRecordId: guardian.id, unlinkedUserId };
      });
    }

    if (dto.domainType === PortalTargetType.STUDENT) {
      const student = await db.student.findFirst({
        where: { id: dto.domainRecordId, tenantId: dto.tenantId },
        include: { user: true },
      });

      if (!student) {
        throw new NotFoundException("Student record not found in this tenant");
      }

      if (!student.userId) {
        throw new BadRequestException("Student record is not linked to any user account");
      }

      if (student.user && student.user.isActive) {
        throw new BadRequestException(
          "Active student portal accounts cannot be unlinked via placeholder removal. Suspend or deactivate the user account first."
        );
      }

      // Exact school scoping: If School Admin, must have active access to the student's school
      if (!auth.isSuperAdmin && !auth.isTenantAdmin && auth.isSchoolAdmin) {
        if (!auth.adminSchoolIds.includes(student.schoolId)) {
          throw new ForbiddenException(
            "Administrative privilege required: School Admin does not have authorization for this student's school"
          );
        }
      }

      const unlinkedUserId = student.userId;

      return db.$transaction(async (tx) => {
        // 1. Unlink student
        await tx.student.update({
          where: { id: student.id },
          data: { userId: null },
        });

        // 2. Multi-Role Safety Check
        const hasStaffProfile = await tx.staffProfile.findFirst({
          where: { userId: unlinkedUserId, schoolId: student.schoolId },
        });

        const hasGuardianWards = await tx.studentGuardian.findFirst({
          where: {
            guardian: { userId: unlinkedUserId, tenantId: dto.tenantId },
            student: { schoolId: student.schoolId },
          },
        });

        if (!hasStaffProfile && !hasGuardianWards) {
          await tx.userSchoolAccess.updateMany({
            where: { userId: unlinkedUserId, tenantId: dto.tenantId, schoolId: student.schoolId },
            data: { status: MembershipStatus.REVOKED },
          });
        }

        // 3. Audit log
        await tx.securityAuditLog.create({
          data: {
            tenantId: dto.tenantId,
            userId: adminUserId,
            action: AuditAction.PORTAL_IDENTITY_UNLINKED,
            resource: "portal.admin.unlink_student",
            ipAddress: meta?.ip,
            userAgent: meta?.userAgent,
            metadata: {
              studentId: student.id,
              unlinkedUserId,
              justification: dto.justificationReason,
            },
          },
        });

        return { success: true, domainType: "STUDENT", domainRecordId: student.id, unlinkedUserId };
      });
    }

    throw new BadRequestException("Unsupported domain type");
  }

  // =========================================================================
  // 4. MULTI-WARD CUSTODY LIFECYCLE
  // =========================================================================

  /**
   * Link a new ward to a guardian
   */
  async linkWard(adminUserId: string, tenantId: string, dto: CustodyManagementDto) {
    await this.authorizeTenantAdmin(adminUserId, tenantId);

    const guardian = await db.guardian.findFirst({ where: { id: dto.guardianId, tenantId } });
    if (!guardian) throw new NotFoundException("Guardian not found in this tenant");

    const student = await db.student.findFirst({ where: { id: dto.studentId, tenantId } });
    if (!student) throw new NotFoundException("Student not found in this tenant");

    const existing = await db.studentGuardian.findUnique({
      where: { studentId_guardianId: { studentId: student.id, guardianId: guardian.id } },
    });
    if (existing) throw new ConflictException("Student is already linked to this guardian");

    const link = await db.$transaction(async (tx) => {
      const created = await tx.studentGuardian.create({
        data: {
          tenantId,
          schoolId: student.schoolId,
          guardianId: guardian.id,
          studentId: student.id,
          relationship: dto.relationship || GuardianRelationship.GUARDIAN,
        },
      });

      // If guardian already has a User account, provision UserSchoolAccess for the student's school
      if (guardian.userId) {
        const hasAccess = await tx.userSchoolAccess.findFirst({
          where: { userId: guardian.userId, tenantId, schoolId: student.schoolId, campusId: null },
        });

        if (!hasAccess) {
          await tx.userSchoolAccess.create({
            data: {
              userId: guardian.userId,
              tenantId,
              schoolId: student.schoolId,
              campusId: null,
              status: MembershipStatus.ACTIVE,
            },
          });
        } else if (hasAccess.status !== MembershipStatus.ACTIVE) {
          await tx.userSchoolAccess.update({
            where: { id: hasAccess.id },
            data: { status: MembershipStatus.ACTIVE },
          });
        }
      }

      return created;
    });

    return link;
  }

  /**
   * Remove a ward from a guardian (custody revocation with multi-school safety)
   */
  async unlinkWard(adminUserId: string, tenantId: string, guardianId: string, studentId: string) {
    await this.authorizeTenantAdmin(adminUserId, tenantId);

    const link = await db.studentGuardian.findUnique({
      where: { studentId_guardianId: { studentId, guardianId } },
      include: { student: true, guardian: true },
    });

    if (!link || link.tenantId !== tenantId) {
      throw new NotFoundException("Student-Guardian custody relationship not found in this tenant");
    }

    const schoolId = link.student.schoolId;
    const guardianUserId = link.guardian.userId;

    await db.$transaction(async (tx) => {
      // 1. Delete custody row
      await tx.studentGuardian.delete({
        where: { id: link.id },
      });

      // 2. Safe UserSchoolAccess update: Check remaining wards at this school
      if (guardianUserId) {
        const remainingWardsAtSchool = await tx.studentGuardian.count({
          where: {
            guardianId,
            student: { schoolId },
          },
        });

        if (remainingWardsAtSchool === 0) {
          // Check if user has staff or other profiles in this school
          const hasStaffProfile = await tx.staffProfile.findFirst({
            where: { userId: guardianUserId, schoolId },
          });

          if (!hasStaffProfile) {
            await tx.userSchoolAccess.updateMany({
              where: { userId: guardianUserId, tenantId, schoolId },
              data: { status: MembershipStatus.REVOKED },
            });
          }
        }
      }

      // 3. Historical records (grades, invoices, attendance) remain untouched
    });

    return { success: true, guardianId, studentId };
  }

  // =========================================================================
  // 5. ACCESS SUSPENSION & REACTIVATION
  // =========================================================================

  /**
   * Suspend portal access for a domain profile (preserves shared user account)
   */
  async suspendPortalAccess(adminUserId: string, dto: SuspendAccessDto) {
    await this.authorizeTenantAdmin(adminUserId, dto.tenantId);

    if (dto.domainType === PortalTargetType.GUARDIAN) {
      const guardian = await db.guardian.findFirst({
        where: { id: dto.domainRecordId, tenantId: dto.tenantId },
        include: { students: { include: { student: true } } },
      });

      if (!guardian || !guardian.userId) {
        throw new NotFoundException("Active linked guardian profile not found");
      }

      // Suspend school access records associated with this guardian
      const schoolIds = [...new Set(guardian.students.map((s) => s.student.schoolId))];
      await db.userSchoolAccess.updateMany({
        where: {
          userId: guardian.userId,
          tenantId: dto.tenantId,
          schoolId: { in: schoolIds },
        },
        data: { status: MembershipStatus.SUSPENDED },
      });

      await db.securityAuditLog.create({
        data: {
          tenantId: dto.tenantId,
          userId: adminUserId,
          action: AuditAction.USER_SUSPENDED,
          resource: "portal.access.guardian",
          metadata: {
            guardianId: guardian.id,
            userId: guardian.userId,
            reason: dto.reason,
          },
        },
      });

      return { success: true, status: "SUSPENDED", guardianId: guardian.id };
    }

    if (dto.domainType === PortalTargetType.STUDENT) {
      const student = await db.student.findFirst({
        where: { id: dto.domainRecordId, tenantId: dto.tenantId },
      });

      if (!student || !student.userId) {
        throw new NotFoundException("Active linked student profile not found");
      }

      await db.student.update({
        where: { id: student.id },
        data: { status: StudentStatus.SUSPENDED },
      });

      await db.userSchoolAccess.updateMany({
        where: { userId: student.userId, schoolId: student.schoolId },
        data: { status: MembershipStatus.SUSPENDED },
      });

      await db.securityAuditLog.create({
        data: {
          tenantId: dto.tenantId,
          userId: adminUserId,
          action: AuditAction.USER_SUSPENDED,
          resource: "portal.access.student",
          metadata: {
            studentId: student.id,
            userId: student.userId,
            reason: dto.reason,
          },
        },
      });

      return { success: true, status: "SUSPENDED", studentId: student.id };
    }

    throw new BadRequestException("Unsupported domain type");
  }

  /**
   * Reactivate suspended portal access
   */
  async reactivatePortalAccess(
    adminUserId: string,
    tenantId: string,
    domainType: PortalTargetType,
    domainRecordId: string,
    reason?: string,
  ) {
    await this.authorizeTenantAdmin(adminUserId, tenantId);

    if (domainType === PortalTargetType.GUARDIAN) {
      const guardian = await db.guardian.findFirst({
        where: { id: domainRecordId, tenantId },
        include: { students: { include: { student: true } } },
      });

      if (!guardian || !guardian.userId) {
        throw new NotFoundException("Linked guardian profile not found");
      }

      const schoolIds = [...new Set(guardian.students.map((s) => s.student.schoolId))];
      await db.userSchoolAccess.updateMany({
        where: {
          userId: guardian.userId,
          tenantId,
          schoolId: { in: schoolIds },
        },
        data: { status: MembershipStatus.ACTIVE },
      });

      await db.securityAuditLog.create({
        data: {
          tenantId,
          userId: adminUserId,
          action: AuditAction.USER_ACTIVATED,
          resource: "portal.access.guardian",
          metadata: {
            guardianId: guardian.id,
            userId: guardian.userId,
            reason: reason || "Administrative reactivation",
          },
        },
      });

      return { success: true, status: "ACTIVE", guardianId: guardian.id };
    }

    if (domainType === PortalTargetType.STUDENT) {
      const student = await db.student.findFirst({
        where: { id: domainRecordId, tenantId },
      });

      if (!student || !student.userId) {
        throw new NotFoundException("Linked student profile not found");
      }

      await db.student.update({
        where: { id: student.id },
        data: { status: StudentStatus.ACTIVE },
      });

      await db.userSchoolAccess.updateMany({
        where: { userId: student.userId, schoolId: student.schoolId },
        data: { status: MembershipStatus.ACTIVE },
      });

      await db.securityAuditLog.create({
        data: {
          tenantId,
          userId: adminUserId,
          action: AuditAction.USER_ACTIVATED,
          resource: "portal.access.student",
          metadata: {
            studentId: student.id,
            userId: student.userId,
            reason: reason || "Administrative reactivation",
          },
        },
      });

      return { success: true, status: "ACTIVE", studentId: student.id };
    }

    throw new BadRequestException("Unsupported domain type");
  }
}
