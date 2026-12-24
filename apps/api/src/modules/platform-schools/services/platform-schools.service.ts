import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import * as crypto from "crypto";
import * as argon2 from "argon2";
import { assignMemberRole } from "../../common/auth/role-resolution.helper.js";
import {
  AuditAction,
  db,
  InvitationDeliveryStatus,
  InvitationStatus,
  MembershipStatus,
  PlatformProvisioningStatus,
  PlatformRole,
  PortalTargetType,
  Prisma,
  SchoolStatus,
  TenantStatus,
} from "@schoolos/database";
import { TransactionalEmailService } from "../../common/email/transactional-email.service.js";
import {
  ActivateSchoolAdminInvitationDto,
  ProvisionSchoolDto,
  ProvisionSchoolInTenantDto,
  RenameTenantDto,
  VerifySchoolAdminInvitationDto,
} from "../dto/platform-schools.dto.js";

export const SCHOOL_ADMIN_DEFAULT_PERMISSIONS = [
  "portal:student_access:read",
  "portal:student_access:manage_policy",
  "portal:student_access:decide_approval",
  "portal:student_access:deprovision",
] as const;

const INVITATION_TTL_HOURS = 72;

@Injectable()
export class PlatformSchoolsService {
  private readonly transactionalEmail = new TransactionalEmailService();

  /**
   * Strict Platform Super Admin authorization gate.
   * School Admins, Tenant Admins, and all non-SUPER_ADMIN identities are rejected with 403.
   */
  async assertSuperAdmin(userId: string) {
    if (!userId) {
      throw new ForbiddenException("Platform Super Admin authorization is required.");
    }
    const user = await db.user.findUnique({
      where: { id: userId },
      select: { id: true, email: true, platformRole: true, isActive: true, isSuspended: true },
    });
    if (!user || !user.isActive || user.isSuspended || user.platformRole !== PlatformRole.SUPER_ADMIN) {
      throw new ForbiddenException(
        "Forbidden: Only an active Platform Super Admin may manage platform schools."
      );
    }
    return user;
  }

  private computeRequestHash(dto: ProvisionSchoolDto): string {
    const normalized = {
      tenantName: dto.tenantName.trim(),
      tenantSlug: dto.tenantSlug.trim().toLowerCase(),
      schoolName: dto.schoolName.trim(),
      schoolCode: dto.schoolCode.trim().toUpperCase(),
      primaryCampusName: dto.primaryCampusName.trim(),
      primaryCampusCode: dto.primaryCampusCode.trim().toUpperCase(),
      adminFirstName: dto.adminFirstName.trim(),
      adminLastName: dto.adminLastName.trim(),
      adminEmail: dto.adminEmail.trim().toLowerCase(),
    };
    return crypto.createHash("sha256").update(JSON.stringify(normalized)).digest("hex");
  }

  public generateActivationToken(): { rawToken: string; tokenHash: string } {
    const rawToken = crypto.randomBytes(32).toString("hex");
    const tokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");
    return { rawToken, tokenHash };
  }

  public async getSchoolSummary(schoolId: string) {
    const school = await db.school.findUnique({
      where: { id: schoolId },
      include: {
        tenant: { select: { id: true, name: true, slug: true, status: true } },
        campuses: { select: { id: true, name: true, code: true, status: true }, orderBy: { createdAt: "asc" } },
      },
    });
    if (!school) return null;

    const latestInvitation = await db.portalInvitation.findFirst({
      where: {
        tenantId: school.tenantId,
        schoolId: school.id,
        targetType: PortalTargetType.SCHOOL_ADMIN,
      },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        targetRecordId: true,
        recipientEmail: true,
        status: true,
        expiresAt: true,
        acceptedAt: true,
        revokedAt: true,
        deliveryStatus: true,
        deliveryAttempts: true,
        lastDeliveryAttemptAt: true,
        lastDeliveryError: true,
        deliveryProvider: true,
        createdAt: true,
      },
    });

    const adminUser = latestInvitation
      ? await db.user.findUnique({
          where: { id: latestInvitation.targetRecordId },
          select: { id: true, email: true, firstName: true, lastName: true, isActive: true },
        })
      : null;

    return {
      school: {
        id: school.id,
        name: school.name,
        code: school.code,
        status: school.status,
        createdAt: school.createdAt,
      },
      tenant: school.tenant,
      primaryCampus: school.campuses[0] || null,
      campusCount: school.campuses.length,
      initialAdmin: adminUser,
      invitation: latestInvitation,
    };
  }

  async listSchools(superAdminUserId: string) {
    await this.assertSuperAdmin(superAdminUserId);

    const schools = await db.school.findMany({
      include: {
        tenant: { select: { id: true, name: true, slug: true, status: true } },
        campuses: { select: { id: true, name: true, code: true, status: true }, orderBy: { createdAt: "asc" } },
      },
      orderBy: { createdAt: "desc" },
    });

    const schoolIds = schools.map((s) => s.id);
    const invitations = schoolIds.length
      ? await db.portalInvitation.findMany({
          where: {
            schoolId: { in: schoolIds },
            targetType: PortalTargetType.SCHOOL_ADMIN,
          },
          orderBy: { createdAt: "desc" },
          select: {
            id: true,
            schoolId: true,
            targetRecordId: true,
            recipientEmail: true,
            status: true,
            expiresAt: true,
            acceptedAt: true,
            revokedAt: true,
            deliveryStatus: true,
            deliveryAttempts: true,
            lastDeliveryAttemptAt: true,
            lastDeliveryError: true,
            deliveryProvider: true,
            createdAt: true,
          },
        })
      : [];

    const latestBySchool = new Map<string, (typeof invitations)[number]>();
    for (const inv of invitations) {
      if (inv.schoolId && !latestBySchool.has(inv.schoolId)) {
        latestBySchool.set(inv.schoolId, inv);
      }
    }

    const adminIds = Array.from(
      new Set(Array.from(latestBySchool.values()).map((i) => i.targetRecordId))
    );
    const adminUsers = adminIds.length
      ? await db.user.findMany({
          where: { id: { in: adminIds } },
          select: { id: true, email: true, firstName: true, lastName: true, isActive: true },
        })
      : [];
    const adminMap = new Map(adminUsers.map((u) => [u.id, u]));

    return schools.map((school) => {
      const inv = latestBySchool.get(school.id) || null;
      const admin = inv ? adminMap.get(inv.targetRecordId) || null : null;
      return {
        school: {
          id: school.id,
          name: school.name,
          code: school.code,
          status: school.status,
          createdAt: school.createdAt,
        },
        tenant: school.tenant,
        primaryCampus: school.campuses[0] || null,
        campusCount: school.campuses.length,
        initialAdmin: admin,
        invitation: inv,
      };
    });
  }

  /**
   * Atomically and idempotently provisions:
   *  Tenant -> School -> Primary Campus -> Default Tenant Roles & SCHOOL_ADMIN Permissions
   *  -> Initial SCHOOL_ADMIN User (inactive) -> TenantMembership (INVITED)
   *  -> MemberRoleAssignment (SCHOOL_ADMIN) -> School-wide UserSchoolAccess (INVITED)
   *  -> PortalInvitation (SCHOOL_ADMIN, SHA-256 tokenHash) -> SecurityAuditLog
   *
   * Invitation email delivery runs strictly AFTER transaction commit.
   */
  async provisionSchool(
    superAdminUserId: string,
    dto: ProvisionSchoolDto,
    meta?: { ip?: string; userAgent?: string }
  ) {
    const actor = await this.assertSuperAdmin(superAdminUserId);

    const idempotencyKey = dto.idempotencyKey?.trim();
    if (!idempotencyKey) {
      throw new BadRequestException("idempotencyKey is required.");
    }
    const requestHash = this.computeRequestHash(dto);
    const tenantName = dto.tenantName.trim();
    const tenantSlug = dto.tenantSlug.trim().toLowerCase();
    const schoolName = dto.schoolName.trim();
    const schoolCode = dto.schoolCode.trim().toUpperCase();
    const primaryCampusName = dto.primaryCampusName.trim();
    const primaryCampusCode = dto.primaryCampusCode.trim().toUpperCase();
    const adminFirstName = dto.adminFirstName.trim();
    const adminLastName = dto.adminLastName.trim();
    const adminEmail = dto.adminEmail.trim().toLowerCase();

    const { rawToken, tokenHash } = this.generateActivationToken();
    const expiresAt = new Date(Date.now() + INVITATION_TTL_HOURS * 60 * 60 * 1000);

    let txResult: {
      alreadyProvisioned: boolean;
      schoolId: string;
      tenantId: string;
      invitationId: string;
    };

    try {
      txResult = await db.$transaction(async (tx) => {
        // 1. Check idempotency key inside transaction
        const existingReq = await tx.platformProvisioningRequest.findUnique({
          where: { idempotencyKey },
        });
        if (existingReq) {
          if (existingReq.requestHash !== requestHash) {
            throw new ConflictException(
              "Idempotency key was already used with a different provisioning payload."
            );
          }
          if (existingReq.status === PlatformProvisioningStatus.COMPLETED && existingReq.schoolId && existingReq.tenantId && existingReq.invitationId) {
            return {
              alreadyProvisioned: true,
              schoolId: existingReq.schoolId,
              tenantId: existingReq.tenantId,
              invitationId: existingReq.invitationId,
            };
          }
          throw new ConflictException(
            `Provisioning request is already ${existingReq.status}. Please retry with a new idempotency key if the prior attempt failed.`
          );
        }

        // Claim idempotency key
        await tx.platformProvisioningRequest.create({
          data: {
            idempotencyKey,
            requestHash,
            status: PlatformProvisioningStatus.IN_PROGRESS,
            createdByUserId: actor.id,
          },
        });

        // 2. Natural-key collision checks & shared provisioning core
        return this.provisionSchoolCore(tx, {
          actorId: actor.id,
          idempotencyKey,
          requestHash,
          tenantName,
          tenantSlug,
          schoolName,
          schoolCode,
          primaryCampusName,
          primaryCampusCode,
          adminFirstName,
          adminLastName,
          adminEmail,
          tokenHash,
          expiresAt,
          allowExistingUser: false,
          meta,
        });
      });
    } catch (err: any) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
        // Concurrent request with same idempotencyKey or natural key collision
        const existingReq = await db.platformProvisioningRequest.findUnique({
          where: { idempotencyKey },
        });
        if (existingReq && existingReq.requestHash === requestHash && existingReq.status === PlatformProvisioningStatus.COMPLETED && existingReq.schoolId) {
          const summary = await this.getSchoolSummary(existingReq.schoolId);
          return {
            alreadyProvisioned: true,
            idempotencyKey,
            ...summary,
          };
        }
        throw new ConflictException("A school, tenant slug, or admin email with these details already exists.");
      }
      throw err;
    }

    if (txResult.alreadyProvisioned) {
      // Idempotent replay: never return raw activation token
      const summary = await this.getSchoolSummary(txResult.schoolId);
      return {
        alreadyProvisioned: true,
        idempotencyKey,
        ...summary,
      };
    }

    // 9. Post-commit invitation delivery (non-blocking; never compromises committed provisioning)
    await this.deliverSchoolAdminInvitation(
      txResult.invitationId,
      txResult.tenantId,
      actor.id,
      adminEmail,
      schoolName,
      `${adminFirstName} ${adminLastName}`,
      rawToken,
      meta
    );

    const summary = await this.getSchoolSummary(txResult.schoolId);
    return {
      alreadyProvisioned: false,
      idempotencyKey,
      ...summary,
      oneTimeActivation: {
        activationPath: `/activate/school-admin#token=${rawToken}`,
        expiresAt,
      },
    };
  }

  public async provisionSchoolCore(
    tx: Prisma.TransactionClient,
    params: {
      actorId: string;
      idempotencyKey: string;
      requestHash: string;
      tenantName: string;
      tenantSlug: string;
      schoolName: string;
      schoolCode: string;
      primaryCampusName: string;
      primaryCampusCode: string;
      adminFirstName: string;
      adminLastName: string;
      adminEmail: string;
      tokenHash: string;
      expiresAt: Date;
      allowExistingUser: boolean;
      meta?: { ip?: string; userAgent?: string };
    }
  ) {
    const existingTenant = await tx.tenant.findUnique({ where: { slug: params.tenantSlug } });
    if (existingTenant) {
      throw new ConflictException(`Organization slug '${params.tenantSlug}' is already in use.`);
    }

    const existingUser = await tx.user.findUnique({
      where: { email: params.adminEmail },
      select: { id: true, email: true, passwordHash: true, isActive: true, isSuspended: true },
    });

    if (existingUser && !params.allowExistingUser) {
      throw new ConflictException(`A user account with email '${params.adminEmail}' already exists.`);
    }
    if (existingUser && existingUser.isSuspended) {
      throw new ConflictException("The proposed administrator's global account is suspended and cannot be appointed.");
    }
    if (existingUser && !existingUser.isActive && Boolean(existingUser.passwordHash)) {
      throw new ConflictException("The proposed administrator's global account is disabled and cannot be appointed.");
    }

    const tenant = await tx.tenant.create({
      data: {
        name: params.tenantName,
        slug: params.tenantSlug,
        status: TenantStatus.ACTIVE,
      },
    });

    const school = await tx.school.create({
      data: {
        tenantId: tenant.id,
        name: params.schoolName,
        code: params.schoolCode,
        status: SchoolStatus.ACTIVE,
      },
    });

    const campus = await tx.campus.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        name: params.primaryCampusName,
        code: params.primaryCampusCode,
        status: SchoolStatus.ACTIVE,
      },
    });

    const schoolAdminRole = await tx.role.create({
      data: {
        tenantId: tenant.id,
        code: "SCHOOL_ADMIN",
        name: "School Administrator",
        description: "Full administrative governance for the provisioned school.",
        isSystem: true,
      },
    });

    await tx.role.createMany({
      data: [
        {
          tenantId: tenant.id,
          code: "TEACHER",
          name: "Teacher",
          description: "Faculty Member & Subject Instructor",
          isSystem: true,
        },
        {
          tenantId: tenant.id,
          code: "BURSAR",
          name: "Bursar",
          description: "Finance & Billing Operations",
          isSystem: true,
        },
        {
          tenantId: tenant.id,
          code: "ACCOUNTANT",
          name: "Accountant",
          description: "General Ledger & Financial Reporting",
          isSystem: true,
        },
      ],
    });

    const defaultPermissions = await tx.permission.findMany({
      where: { code: { in: [...SCHOOL_ADMIN_DEFAULT_PERMISSIONS] } },
      select: { id: true },
    });
    if (defaultPermissions.length > 0) {
      await tx.rolePermission.createMany({
        data: defaultPermissions.map((p) => ({
          roleId: schoolAdminRole.id,
          permissionId: p.id,
        })),
        skipDuplicates: true,
      });
    }

    const adminUser = existingUser
      ? existingUser
      : await tx.user.create({
          data: {
            email: params.adminEmail,
            passwordHash: "",
            firstName: params.adminFirstName,
            lastName: params.adminLastName,
            platformRole: PlatformRole.USER,
            isActive: false,
            isSuspended: false,
          },
          select: { id: true, email: true, passwordHash: true, isActive: true, isSuspended: true },
        });

    const membership = await tx.tenantMembership.create({
      data: {
        tenantId: tenant.id,
        userId: adminUser.id,
        status: MembershipStatus.INVITED,
      },
    });

    await assignMemberRole({
      membershipId: membership.id,
      roleId: schoolAdminRole.id,
      roleCode: "SCHOOL_ADMIN",
      schoolId: school.id,
      tx,
    });

    await tx.userSchoolAccess.create({
      data: {
        userId: adminUser.id,
        tenantId: tenant.id,
        schoolId: school.id,
        campusId: null,
        status: MembershipStatus.INVITED,
      },
    });

    const invitation = await tx.portalInvitation.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        targetType: PortalTargetType.SCHOOL_ADMIN,
        targetRecordId: adminUser.id,
        recipientEmail: params.adminEmail,
        tokenHash: params.tokenHash,
        status: InvitationStatus.PENDING,
        deliveryStatus: InvitationDeliveryStatus.PENDING,
        expiresAt: params.expiresAt,
        createdByUserId: params.actorId,
      },
    });

    await tx.securityAuditLog.createMany({
      data: [
        {
          tenantId: tenant.id,
          userId: params.actorId,
          action: AuditAction.SCHOOL_PROVISIONED,
          resource: `platform.school.${school.id}`,
          ipAddress: params.meta?.ip,
          userAgent: params.meta?.userAgent,
          metadata: {
            schoolId: school.id,
            schoolCode: school.code,
            campusId: campus.id,
            adminUserId: adminUser.id,
            existingUserAppointed: Boolean(existingUser),
            idempotencyKey: params.idempotencyKey,
          },
        },
        {
          tenantId: tenant.id,
          userId: params.actorId,
          action: AuditAction.SCHOOL_ADMIN_INVITATION_CREATED,
          resource: `platform.school.invitation.${invitation.id}`,
          ipAddress: params.meta?.ip,
          userAgent: params.meta?.userAgent,
          metadata: {
            invitationId: invitation.id,
            schoolId: school.id,
            recipientEmail: params.adminEmail,
            expiresAt: params.expiresAt.toISOString(),
          },
        },
      ],
    });

    await tx.platformProvisioningRequest.update({
      where: { idempotencyKey: params.idempotencyKey },
      data: {
        status: PlatformProvisioningStatus.COMPLETED,
        tenantId: tenant.id,
        schoolId: school.id,
        campusId: campus.id,
        adminUserId: adminUser.id,
        invitationId: invitation.id,
      },
    });

    return {
      alreadyProvisioned: false,
      schoolId: school.id,
      tenantId: tenant.id,
      campusId: campus.id,
      adminUserId: adminUser.id,
      invitationId: invitation.id,
    };
  }

  public async deliverSchoolAdminInvitation(
    invitationId: string,
    tenantId: string,
    actorUserId: string,
    recipientEmail: string,
    schoolName: string,
    adminName: string,
    rawToken: string,
    meta?: { ip?: string; userAgent?: string }
  ) {
    const frontendBase = process.env.FRONTEND_URL || "http://localhost:3002";
    const activationUrl = `${frontendBase}/activate/school-admin#token=${rawToken}`;

    let deliveryStatus: InvitationDeliveryStatus = InvitationDeliveryStatus.MANUAL_ONLY;
    let deliveryProvider: string | null = "MANUAL_LINK";
    let providerMessageId: string | null = null;
    let lastDeliveryError: string | null = null;

    try {
      const textBody = `Hello ${adminName},\n\nYour school workspace (${schoolName}) has been provisioned on CortexEdu.\n\nActivate your School Administrator account within ${INVITATION_TTL_HOURS} hours:\n${activationUrl}\n`;
      const htmlBody = `<p>Hello ${adminName},</p><p>Your school workspace (<strong>${schoolName}</strong>) has been provisioned on CortexEdu.</p><p>Activate your School Administrator account within ${INVITATION_TTL_HOURS} hours:</p><p><a href="${activationUrl}">Activate School Administrator Account</a></p>`;

      const result = await this.transactionalEmail.send({
        recipient: recipientEmail,
        recipientName: adminName,
        subject: `Activate your CortexEdu Administrator Account for ${schoolName}`,
        text: textBody,
        html: htmlBody,
      });

      deliveryProvider = result.provider;
      providerMessageId = result.providerMessageId;
      lastDeliveryError = result.failureReason;
      deliveryStatus = InvitationDeliveryStatus[result.deliveryStatus];
    } catch (err: any) {
      deliveryStatus = InvitationDeliveryStatus.FAILED;
      deliveryProvider = "TRANSACTIONAL_EMAIL_ERROR";
      lastDeliveryError = err?.message || "Unexpected email delivery failure.";
    }

    const updated = await db.portalInvitation.update({
      where: { id: invitationId },
      data: {
        deliveryStatus,
        deliveryAttempts: { increment: 1 },
        lastDeliveryAttemptAt: new Date(),
        lastDeliveryError,
        deliveryProvider,
        providerMessageId,
      },
      select: { deliveryAttempts: true },
    });

    await db.securityAuditLog.create({
      data: {
        tenantId,
        userId: actorUserId,
        action: AuditAction.SCHOOL_ADMIN_INVITATION_DELIVERY,
        resource: `platform.school.invitation.${invitationId}`,
        ipAddress: meta?.ip,
        userAgent: meta?.userAgent,
        metadata: {
          invitationId,
          deliveryStatus,
          deliveryProvider,
          attempt: updated.deliveryAttempts,
          failureReason: lastDeliveryError,
        },
      },
    });
  }

  async resendAdminInvitation(
    superAdminUserId: string,
    schoolId: string,
    meta?: { ip?: string; userAgent?: string }
  ) {
    const actor = await this.assertSuperAdmin(superAdminUserId);

    const school = await db.school.findUnique({
      where: { id: schoolId },
      select: { id: true, tenantId: true, name: true },
    });
    if (!school) {
      throw new NotFoundException("School not found.");
    }

    const latestInv = await db.portalInvitation.findFirst({
      where: {
        tenantId: school.tenantId,
        schoolId: school.id,
        targetType: PortalTargetType.SCHOOL_ADMIN,
      },
      orderBy: { createdAt: "desc" },
    });
    if (!latestInv) {
      throw new NotFoundException("No initial School Admin invitation found for this school.");
    }

    const adminUser = await db.user.findUnique({
      where: { id: latestInv.targetRecordId },
      select: { id: true, email: true, firstName: true, lastName: true, isActive: true, isSuspended: true },
    });
    if (!adminUser) {
      throw new NotFoundException("Associated School Admin account not found.");
    }
    if (adminUser.isSuspended) {
      throw new ConflictException("Associated School Administrator account is suspended.");
    }

    const { rawToken, tokenHash } = this.generateActivationToken();
    const expiresAt = new Date(Date.now() + INVITATION_TTL_HOURS * 60 * 60 * 1000);
    const now = new Date();

    const newInvitation = await db.$transaction(async (tx) => {
      // Serialize with concurrent activation on the target TenantMembership row
      await tx.$queryRawUnsafe(
        `SELECT id FROM "public"."tenant_memberships" WHERE "tenantId" = $1 AND "userId" = $2 FOR UPDATE`,
        school.tenantId,
        adminUser.id
      );

      const membership = await tx.tenantMembership.findUnique({
        where: {
          tenantId_userId: {
            tenantId: school.tenantId,
            userId: adminUser.id,
          },
        },
        select: { status: true },
      });

      const acceptedInv = await tx.portalInvitation.findFirst({
        where: {
          tenantId: school.tenantId,
          schoolId: school.id,
          targetType: PortalTargetType.SCHOOL_ADMIN,
          targetRecordId: adminUser.id,
          status: InvitationStatus.ACCEPTED,
        },
        select: { id: true },
      });

      if (membership?.status === MembershipStatus.ACTIVE || acceptedInv) {
        throw new ConflictException("This School Administrator appointment has already been activated.");
      }

      await tx.portalInvitation.updateMany({
        where: {
          tenantId: school.tenantId,
          schoolId: school.id,
          targetType: PortalTargetType.SCHOOL_ADMIN,
          status: InvitationStatus.PENDING,
        },
        data: {
          status: InvitationStatus.REVOKED,
          revokedAt: now,
          revokedByUserId: actor.id,
        },
      });

      const created = await tx.portalInvitation.create({
        data: {
          tenantId: school.tenantId,
          schoolId: school.id,
          targetType: PortalTargetType.SCHOOL_ADMIN,
          targetRecordId: adminUser.id,
          recipientEmail: adminUser.email,
          tokenHash,
          status: InvitationStatus.PENDING,
          deliveryStatus: InvitationDeliveryStatus.PENDING,
          expiresAt,
          createdByUserId: actor.id,
        },
      });

      await tx.securityAuditLog.create({
        data: {
          tenantId: school.tenantId,
          userId: actor.id,
          action: AuditAction.SCHOOL_ADMIN_INVITATION_CREATED,
          resource: `platform.school.invitation.${created.id}`,
          ipAddress: meta?.ip,
          userAgent: meta?.userAgent,
          metadata: {
            invitationId: created.id,
            schoolId: school.id,
            recipientEmail: adminUser.email,
            resent: true,
            expiresAt: expiresAt.toISOString(),
          },
        },
      });

      return created;
    });

    await this.deliverSchoolAdminInvitation(
      newInvitation.id,
      school.tenantId,
      actor.id,
      adminUser.email,
      school.name,
      `${adminUser.firstName} ${adminUser.lastName}`,
      rawToken,
      meta
    );

    const summary = await this.getSchoolSummary(school.id);
    return {
      ...summary,
      oneTimeActivation: {
        activationPath: `/activate/school-admin#token=${rawToken}`,
        expiresAt,
      },
    };
  }

  async verifySchoolAdminInvitation(dto: VerifySchoolAdminInvitationDto) {
    const token = dto.token?.trim();
    if (!token) {
      throw new BadRequestException("Activation token is required.");
    }

    const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
    const invitation = await db.portalInvitation.findUnique({
      where: { tokenHash },
      include: {
        tenant: { select: { id: true, name: true, slug: true } },
        school: { select: { id: true, name: true, code: true } },
      },
    });

    if (!invitation || invitation.targetType !== PortalTargetType.SCHOOL_ADMIN) {
      throw new BadRequestException("Invalid School Administrator activation link.");
    }
    if (invitation.status === InvitationStatus.ACCEPTED) {
      throw new BadRequestException("This activation link has already been used.");
    }
    if (invitation.status === InvitationStatus.REVOKED) {
      throw new BadRequestException("This activation link has been revoked by a platform administrator.");
    }
    if (invitation.expiresAt <= new Date()) {
      throw new BadRequestException("This activation link has expired. Please request a new invitation.");
    }

    const adminUser = await db.user.findUnique({
      where: { id: invitation.targetRecordId },
      select: { id: true, email: true, firstName: true, lastName: true, isActive: true, isSuspended: true, passwordHash: true },
    });
    if (!adminUser) {
      throw new NotFoundException("Associated School Administrator account not found.");
    }
    if (adminUser.isSuspended) {
      throw new BadRequestException("This School Administrator account is suspended.");
    }
    if (!adminUser.isActive && Boolean(adminUser.passwordHash)) {
      throw new BadRequestException("This School Administrator account is disabled.");
    }

    const requiresExistingPasswordVerification = Boolean(adminUser.isActive && adminUser.passwordHash);

    return {
      tenantName: invitation.tenant.name,
      schoolName: invitation.school?.name || "School Workspace",
      schoolCode: invitation.school?.code || "",
      adminFirstName: adminUser.firstName,
      adminLastName: adminUser.lastName,
      adminEmail: adminUser.email,
      requiresExistingPasswordVerification,
      expiresAt: invitation.expiresAt,
    };
  }

  async activateSchoolAdminInvitation(
    dto: ActivateSchoolAdminInvitationDto,
    meta?: { ip?: string; userAgent?: string }
  ) {
    const token = dto.token?.trim();
    if (!token) {
      throw new BadRequestException("Activation token is required.");
    }
    if (!dto.password || dto.password.length < 8) {
      throw new BadRequestException("Password must be at least 8 characters long.");
    }

    const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
    const newPasswordHash = await argon2.hash(dto.password, {
      type: argon2.argon2id,
    });
    const now = new Date();

    return db.$transaction(async (tx) => {
      const preInv = await tx.portalInvitation.findUnique({
        where: { tokenHash },
      });

      if (preInv && preInv.targetType === PortalTargetType.SCHOOL_ADMIN) {
        // Serialize strictly with concurrent reissue on the target TenantMembership row
        await tx.$queryRawUnsafe(
          `SELECT id FROM "public"."tenant_memberships" WHERE "tenantId" = $1 AND "userId" = $2 FOR UPDATE`,
          preInv.tenantId,
          preInv.targetRecordId
        );
      }

      // Atomic single-use token consumption
      const consumed = await tx.portalInvitation.updateMany({
        where: {
          tokenHash,
          targetType: PortalTargetType.SCHOOL_ADMIN,
          status: InvitationStatus.PENDING,
          expiresAt: { gt: now },
        },
        data: {
          status: InvitationStatus.ACCEPTED,
          acceptedAt: now,
        },
      });

      const invitation = await tx.portalInvitation.findUnique({
        where: { tokenHash },
      });

      if (consumed.count !== 1) {
        if (!invitation || invitation.targetType !== PortalTargetType.SCHOOL_ADMIN) {
          throw new BadRequestException("Invalid School Administrator activation link.");
        }
        if (invitation.status === InvitationStatus.ACCEPTED) {
          throw new BadRequestException("This activation link has already been used.");
        }
        if (invitation.status === InvitationStatus.REVOKED) {
          throw new BadRequestException("This activation link has been revoked.");
        }
        if (invitation.expiresAt <= now) {
          throw new BadRequestException("This activation link has expired.");
        }
        throw new BadRequestException("Activation link could not be consumed.");
      }

      if (!invitation || !invitation.schoolId) {
        throw new BadRequestException("Invalid School Administrator invitation context.");
      }

      const adminUser = await tx.user.findUnique({
        where: { id: invitation.targetRecordId },
      });
      if (!adminUser) {
        throw new NotFoundException("Associated School Administrator account not found.");
      }
      if (adminUser.isSuspended) {
        throw new ConflictException("This School Administrator account is suspended.");
      }
      if (!adminUser.isActive && Boolean(adminUser.passwordHash)) {
        throw new ConflictException("This School Administrator account is disabled.");
      }

      const isExistingAccount = Boolean(adminUser.isActive && adminUser.passwordHash);
      if (isExistingAccount) {
        // Existing global user must prove account ownership; NEVER overwrite passwordHash
        const verified = await argon2.verify(adminUser.passwordHash, dto.password).catch(() => false);
        if (!verified) {
          throw new BadRequestException("Incorrect existing SchoolOS account password.");
        }
      } else {
        await tx.user.update({
          where: { id: adminUser.id },
          data: {
            passwordHash: newPasswordHash,
            isActive: true,
          },
        });
      }

      await tx.tenantMembership.updateMany({
        where: {
          tenantId: invitation.tenantId,
          userId: adminUser.id,
        },
        data: { status: MembershipStatus.ACTIVE },
      });

      await tx.userSchoolAccess.updateMany({
        where: {
          tenantId: invitation.tenantId,
          schoolId: invitation.schoolId,
          userId: adminUser.id,
        },
        data: { status: MembershipStatus.ACTIVE },
      });

      await tx.portalInvitation.update({
        where: { id: invitation.id },
        data: { acceptedByUserId: adminUser.id },
      });

      await tx.securityAuditLog.create({
        data: {
          tenantId: invitation.tenantId,
          userId: adminUser.id,
          action: AuditAction.SCHOOL_ADMIN_ACTIVATED,
          resource: `platform.school.invitation.${invitation.id}`,
          ipAddress: meta?.ip,
          userAgent: meta?.userAgent,
          metadata: {
            invitationId: invitation.id,
            schoolId: invitation.schoolId,
            adminEmail: adminUser.email,
          },
        },
      });

      return {
        activated: true,
        email: adminUser.email,
        schoolId: invitation.schoolId,
        tenantId: invitation.tenantId,
      };
    });
  }

  async renameTenant(
    superAdminUserId: string,
    tenantId: string,
    dto: RenameTenantDto,
    meta?: { ip?: string; userAgent?: string }
  ) {
    const actor = await this.assertSuperAdmin(superAdminUserId);
    const tenantName = dto.tenantName.trim();
    if (tenantName.length < 2) {
      throw new BadRequestException("Organization name must be at least 2 characters.");
    }

    const existing = await db.tenant.findUnique({
      where: { id: tenantId },
      select: { id: true, name: true, slug: true, status: true },
    });
    if (!existing) {
      throw new NotFoundException("Organization (Tenant) not found.");
    }

    const updated = await db.$transaction(async (tx) => {
      const tenant = await tx.tenant.update({
        where: { id: tenantId },
        data: { name: tenantName },
        select: { id: true, name: true, slug: true, status: true, updatedAt: true },
      });

      await tx.securityAuditLog.create({
        data: {
          tenantId: tenant.id,
          userId: actor.id,
          action: AuditAction.SCHOOL_PROVISIONED,
          resource: `platform.tenant.${tenant.id}.rename`,
          ipAddress: meta?.ip,
          userAgent: meta?.userAgent,
          metadata: {
            previousName: existing.name,
            newName: tenant.name,
          },
        },
      });

      return tenant;
    });

    return updated;
  }

  async provisionSchoolInTenant(
    superAdminUserId: string,
    tenantId: string,
    dto: ProvisionSchoolInTenantDto,
    meta?: { ip?: string; userAgent?: string }
  ) {
    const actor = await this.assertSuperAdmin(superAdminUserId);
    const idempotencyKey = dto.idempotencyKey?.trim();
    const schoolName = dto.schoolName.trim();
    const schoolCode = dto.schoolCode.trim().toUpperCase();
    const primaryCampusName = dto.primaryCampusName.trim();
    const primaryCampusCode = dto.primaryCampusCode.trim().toUpperCase();
    const adminFirstName = dto.adminFirstName.trim();
    const adminLastName = dto.adminLastName.trim();
    const adminEmail = dto.adminEmail.trim().toLowerCase();
    const requestHash = crypto
      .createHash("sha256")
      .update(
        JSON.stringify({
          tenantId,
          schoolName,
          schoolCode,
          primaryCampusName,
          primaryCampusCode,
          adminEmail,
          adminFirstName,
          adminLastName,
        })
      )
      .digest("hex");

    const buildReplayResult = async (existingSchoolId: string) => {
      const [tenant, school, campus] = await Promise.all([
        db.tenant.findUnique({ where: { id: tenantId } }),
        db.school.findUnique({ where: { id: existingSchoolId } }),
        db.campus.findFirst({ where: { tenantId, schoolId: existingSchoolId } }),
      ]);
      if (tenant && school) {
        return {
          alreadyProvisioned: true,
          tenant,
          school,
          campus: campus || null,
          adminEmail,
          invitationSent: false,
        };
      }
      return null;
    };

    if (idempotencyKey) {
      const existingRecord = await db.platformProvisioningRequest.findUnique({
        where: { idempotencyKey },
      });
      if (existingRecord?.status === PlatformProvisioningStatus.COMPLETED && existingRecord.schoolId) {
        if (existingRecord.requestHash && existingRecord.requestHash !== requestHash) {
          throw new ConflictException("Idempotency key has already been used with a different provisioning payload.");
        }
        const replay = await buildReplayResult(existingRecord.schoolId);
        if (replay) {
          return replay;
        }
      }
    }

    const { rawToken, tokenHash } = this.generateActivationToken();
    const expiresAt = new Date(Date.now() + INVITATION_TTL_HOURS * 60 * 60 * 1000);

    let result;
    try {
      result = await db.$transaction(async (tx) => {
      const tenant = await tx.tenant.findUnique({
        where: { id: tenantId },
        select: { id: true, name: true, slug: true, status: true },
      });
      if (!tenant) {
        throw new NotFoundException("Organization (Tenant) not found.");
      }
      if (tenant.status !== TenantStatus.ACTIVE) {
        throw new ConflictException(`Organization '${tenant.name}' is not active.`);
      }

      const existingSchool = await tx.school.findUnique({
        where: { tenantId_code: { tenantId: tenant.id, code: schoolCode } },
        select: { id: true },
      });
      if (existingSchool) {
        throw new ConflictException(`School code '${schoolCode}' already exists in this organization.`);
      }

      const existingUser = await tx.user.findUnique({
        where: { email: adminEmail },
        select: { id: true, email: true, passwordHash: true, isActive: true, isSuspended: true },
      });
      if (existingUser && existingUser.isSuspended) {
        throw new ConflictException("The proposed administrator's global account is suspended and cannot be appointed.");
      }
      if (existingUser && !existingUser.isActive && Boolean(existingUser.passwordHash)) {
        throw new ConflictException("The proposed administrator's global account is disabled and cannot be appointed.");
      }

      const school = await tx.school.create({
        data: {
          tenantId: tenant.id,
          name: schoolName,
          code: schoolCode,
          status: SchoolStatus.ACTIVE,
        },
      });

      const campus = await tx.campus.create({
        data: {
          tenantId: tenant.id,
          schoolId: school.id,
          name: primaryCampusName,
          code: primaryCampusCode,
          status: SchoolStatus.ACTIVE,
        },
      });

      // Reuse existing SCHOOL_ADMIN role in this tenant, or create if absent
      let schoolAdminRole = await tx.role.findUnique({
        where: { tenantId_code: { tenantId: tenant.id, code: "SCHOOL_ADMIN" } },
        select: { id: true },
      });
      if (!schoolAdminRole) {
        schoolAdminRole = await tx.role.create({
          data: {
            tenantId: tenant.id,
            code: "SCHOOL_ADMIN",
            name: "School Administrator",
            description: "Full administrative governance for the provisioned school.",
            isSystem: true,
          },
          select: { id: true },
        });
      }

      const adminUser = existingUser
        ? existingUser
        : await tx.user.create({
            data: {
              email: adminEmail,
              passwordHash: "",
              firstName: adminFirstName,
              lastName: adminLastName,
              platformRole: PlatformRole.USER,
              isActive: false,
              isSuspended: false,
            },
            select: { id: true, email: true, passwordHash: true, isActive: true, isSuspended: true },
          });

      // Reuse existing TenantMembership if the user already belongs to this tenant
      let membership = await tx.tenantMembership.findUnique({
        where: { tenantId_userId: { tenantId: tenant.id, userId: adminUser.id } },
        select: { id: true, status: true },
      });
      if (!membership) {
        membership = await tx.tenantMembership.create({
          data: {
            tenantId: tenant.id,
            userId: adminUser.id,
            status: MembershipStatus.INVITED,
          },
          select: { id: true, status: true },
        });
      }

      await assignMemberRole({
        membershipId: membership.id,
        roleId: schoolAdminRole.id,
        roleCode: "SCHOOL_ADMIN",
        schoolId: school.id,
        tx,
      });

      await tx.userSchoolAccess.create({
        data: {
          userId: adminUser.id,
          tenantId: tenant.id,
          schoolId: school.id,
        },
      });

      const needsActivation = membership.status !== MembershipStatus.ACTIVE;
      let invitation: { id: string } | null = null;
      if (needsActivation) {
        invitation = await tx.portalInvitation.create({
          data: {
            tenantId: tenant.id,
            schoolId: school.id,
            targetType: PortalTargetType.SCHOOL_ADMIN,
            targetRecordId: adminUser.id,
            recipientEmail: adminEmail,
            tokenHash,
            status: InvitationStatus.PENDING,
            deliveryStatus: InvitationDeliveryStatus.PENDING,
            expiresAt,
            createdByUserId: actor.id,
          },
          select: { id: true },
        });
      }

      await tx.securityAuditLog.create({
        data: {
          tenantId: tenant.id,
          userId: actor.id,
          action: AuditAction.SCHOOL_PROVISIONED,
          resource: `platform.school.${school.id}`,
          ipAddress: meta?.ip,
          userAgent: meta?.userAgent,
          metadata: {
            tenantId: tenant.id,
            schoolId: school.id,
            schoolCode,
            campusId: campus.id,
            adminUserId: adminUser.id,
            adminEmail,
            reusedTenant: true,
            ...(idempotencyKey ? { idempotencyKey } : {}),
          },
        },
      });

      if (idempotencyKey) {
        await tx.platformProvisioningRequest.upsert({
          where: { idempotencyKey },
          create: {
            idempotencyKey,
            requestHash,
            tenantId: tenant.id,
            schoolId: school.id,
            status: PlatformProvisioningStatus.COMPLETED,
            createdByUserId: actor.id,
          },
          update: {
            tenantId: tenant.id,
            schoolId: school.id,
            status: PlatformProvisioningStatus.COMPLETED,
          },
        });
      }

      return { tenant, school, campus, adminUser, invitation };
    });
    } catch (err: any) {
      if (idempotencyKey && err?.code === "P2002") {
        const existingRecord = await db.platformProvisioningRequest.findUnique({
          where: { idempotencyKey },
        });
        if (existingRecord?.status === PlatformProvisioningStatus.COMPLETED && existingRecord.schoolId) {
          if (existingRecord.requestHash && existingRecord.requestHash !== requestHash) {
            throw new ConflictException("Idempotency key has already been used with a different provisioning payload.");
          }
          const replay = await buildReplayResult(existingRecord.schoolId);
          if (replay) {
            return replay;
          }
        }
      }
      throw err;
    }

    if (result.invitation) {
      await this.deliverSchoolAdminInvitation(
        result.invitation.id,
        result.tenant.id,
        actor.id,
        adminEmail,
        schoolName,
        `${adminFirstName} ${adminLastName}`,
        rawToken,
        meta
      );
    }

    return {
      tenant: result.tenant,
      school: result.school,
      campus: result.campus,
      adminEmail,
      invitationSent: Boolean(result.invitation),
    };
  }
}
