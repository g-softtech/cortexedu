import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import * as crypto from "crypto";
import {
  AuditAction,
  db,
  InvitationDeliveryStatus,
  PlatformProvisioningStatus,
  Prisma,
  SchoolApplicationRejectionCode,
  SchoolApplicationStatus,
} from "@schoolos/database";
import { TransactionalEmailService } from "../../common/email/transactional-email.service.js";
import { PlatformSchoolsService } from "./platform-schools.service.js";
import {
  ApproveApplicationDto,
  LookupApplicationStatusDto,
  ReissueStatusTokenDto,
  RejectApplicationDto,
  RequestApplicationInfoDto,
  RespondToApplicationDto,
  SubmitSchoolApplicationDto,
  WithdrawApplicationDto,
} from "../dto/school-applications.dto.js";

const INITIAL_STATUS_TOKEN_DAYS = 30;
const REISSUE_STATUS_TOKEN_DAYS = 14;
const INVITATION_TTL_HOURS = 72;

export const REJECTION_CODE_PUBLIC_LABELS: Record<SchoolApplicationRejectionCode, string> = {
  INCOMPLETE_OR_UNVERIFIED_INFO:
    "The submitted school or contact information could not be verified or was incomplete.",
  DUPLICATE_OR_EXISTING_SCHOOL:
    "An existing application or school record already covers this request.",
  INELIGIBLE_INSTITUTION:
    "This institution does not currently meet SchoolOS onboarding eligibility requirements.",
  APPLICANT_NON_RESPONSE:
    "Requested follow-up information was not received within the review window.",
  POLICY_OR_COMPLIANCE:
    "This application could not be approved under current platform onboarding policies.",
  OTHER:
    "This application was not approved at this time.",
};

export const applicationRateLimitMap = new Map<string, { count: number; expiresAt: number }>();
const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
const MAX_APPLICATION_RATE_ENTRIES = 1000;

export function checkApplicationRateLimit(key: string, maxAttempts: number) {
  const now = Date.now();
  if (applicationRateLimitMap.size > MAX_APPLICATION_RATE_ENTRIES) {
    for (const [k, entry] of applicationRateLimitMap.entries()) {
      if (entry.expiresAt < now) {
        applicationRateLimitMap.delete(k);
      }
    }
  }
  const record = applicationRateLimitMap.get(key);
  if (!record || record.expiresAt < now) {
    applicationRateLimitMap.set(key, { count: 1, expiresAt: now + RATE_LIMIT_WINDOW_MS });
    return;
  }
  if (record.count >= maxAttempts) {
    throw new HttpException(
      "Too many requests. Please wait 15 minutes before trying again.",
      HttpStatus.TOO_MANY_REQUESTS
    );
  }
  record.count += 1;
}

export function extractTrustedClientIp(req: any): string {
  const directIp =
    req?.socket?.remoteAddress ||
    req?.connection?.remoteAddress ||
    req?.ip ||
    "127.0.0.1";
  const normalize = (raw: string) => (raw.startsWith("::ffff:") ? raw.slice(7) : raw);
  const normalizedDirect = normalize(String(directIp).trim());

  const trustedEnv = process.env.TRUSTED_PROXY_IPS;
  if (!trustedEnv || !trustedEnv.trim()) {
    return normalizedDirect;
  }

  const trustedSet = new Set(
    trustedEnv
      .split(",")
      .map((s) => normalize(s.trim()))
      .filter(Boolean)
  );
  if (!trustedSet.has(normalizedDirect)) {
    return normalizedDirect;
  }

  const xff = req?.headers?.["x-forwarded-for"];
  if (!xff || typeof xff !== "string") {
    return normalizedDirect;
  }

  const hops = xff
    .split(",")
    .map((s) => normalize(s.trim()))
    .filter(Boolean);
  for (let i = hops.length - 1; i >= 0; i--) {
    if (!trustedSet.has(hops[i])) {
      return hops[i];
    }
  }
  return normalizedDirect;
}

function slugifySchoolName(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  return slug.length >= 2 ? slug : `school-${Date.now().toString().slice(-4)}`;
}

function deriveSchoolCode(name: string): string {
  const words = name
    .trim()
    .split(/\s+/)
    .filter((w) => /[A-Za-z0-9]/.test(w));
  const initials = words
    .map((w) => w.replace(/[^A-Za-z0-9]/g, "")[0] || "")
    .join("")
    .toUpperCase()
    .slice(0, 6);
  if (initials.length >= 2) return initials;
  const cleaned = name.replace(/[^A-Za-z0-9]/g, "").toUpperCase().slice(0, 6);
  return cleaned.length >= 2 ? cleaned : "SCH";
}

function deriveCampusCode(name: string): string {
  const cleaned = name
    .trim()
    .split(/\s+/)
    .map((w) => w.replace(/[^A-Za-z0-9]/g, "")[0] || "")
    .join("")
    .toUpperCase()
    .slice(0, 6);
  return cleaned.length >= 2 ? cleaned : "MAIN";
}

@Injectable()
export class SchoolApplicationsService {
  private readonly transactionalEmail = new TransactionalEmailService();

  constructor(private readonly platformSchools: PlatformSchoolsService) {}

  private generateStatusToken(days: number): { rawToken: string; tokenHash: string; expiresAt: Date } {
    const rawToken = crypto.randomBytes(32).toString("hex");
    const tokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");
    const expiresAt = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
    return { rawToken, tokenHash, expiresAt };
  }

  private hashToken(rawToken: string): string {
    return crypto.createHash("sha256").update(rawToken.trim()).digest("hex");
  }

  private async verifyTurnstileIfConfigured(token: string | undefined, clientIp: string) {
    const secret = (process.env.TURNSTILE_SECRET_KEY || "").trim();
    const required = process.env.TURNSTILE_REQUIRED === "true";
    if (!secret) {
      if (required) {
        throw new BadRequestException("Verification service is not configured.");
      }
      return;
    }
    if (!token || !token.trim()) {
      throw new BadRequestException("Please complete the human verification challenge.");
    }
    try {
      const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          secret,
          response: token.trim(),
          remoteip: clientIp,
        }),
      });
      const data = (await res.json()) as { success?: boolean };
      if (!data?.success) {
        throw new BadRequestException("Human verification challenge failed.");
      }
    } catch (err) {
      if (err instanceof BadRequestException) throw err;
      throw new BadRequestException("Unable to verify human challenge.");
    }
  }

  private sanitizePublicApplication(app: any) {
    return {
      applicationNumber: app.applicationNumber,
      status: app.status,
      schoolName: app.schoolName,
      organizationName: app.organizationName,
      primaryCampusName: app.primaryCampusName,
      countryState: app.countryState,
      reviewerPrompt: app.status === SchoolApplicationStatus.INFO_REQUESTED ? app.reviewerPrompt : null,
      rejectionCode: app.status === SchoolApplicationStatus.REJECTED ? app.rejectionCode : null,
      rejectionMessage:
        app.status === SchoolApplicationStatus.REJECTED && app.rejectionCode
          ? REJECTION_CODE_PUBLIC_LABELS[app.rejectionCode as SchoolApplicationRejectionCode]
          : null,
      publicRejectionDetail: app.status === SchoolApplicationStatus.REJECTED ? app.publicRejectionDetail : null,
      createdAt: app.createdAt,
      updatedAt: app.updatedAt,
      closedAt: app.closedAt,
      approvedAt: app.approvedAt,
    };
  }

  // ---------------------------------------------------------------------------
  // PUBLIC WORKFLOWS
  // ---------------------------------------------------------------------------

  async submitApplication(
    dto: SubmitSchoolApplicationDto,
    meta: { ip: string; userAgent?: string }
  ) {
    // 1. Silent honeypot trap (zero DB writes, zero audit logs)
    if (dto.website_hp && dto.website_hp.trim() !== "") {
      return {
        applicationNumber: `APP-${new Date().getUTCFullYear()}-00000`,
        status: SchoolApplicationStatus.PENDING_REVIEW,
        ackDeliveryStatus: InvitationDeliveryStatus.SENT,
        message: "Your school application has been received. Please check your email for status tracking details.",
      };
    }

    await this.verifyTurnstileIfConfigured(dto.turnstileToken, meta.ip);

    const sameAsApplicant = Boolean(dto.proposedAdminSameAsApplicant);
    const applicantFirstName = dto.applicantFirstName.trim();
    const applicantLastName = dto.applicantLastName.trim();
    const applicantEmail = dto.applicantEmail.trim().toLowerCase();
    const applicantPhone = dto.applicantPhone.trim();
    const applicantRoleTitle = dto.applicantRoleTitle.trim();

    const proposedAdminFirstName = sameAsApplicant
      ? applicantFirstName
      : (dto.proposedAdminFirstName || "").trim();
    const proposedAdminLastName = sameAsApplicant
      ? applicantLastName
      : (dto.proposedAdminLastName || "").trim();
    const proposedAdminEmail = sameAsApplicant
      ? applicantEmail
      : (dto.proposedAdminEmail || "").trim().toLowerCase();
    const proposedAdminPhone = sameAsApplicant
      ? applicantPhone
      : dto.proposedAdminPhone?.trim() || null;

    if (!proposedAdminFirstName || !proposedAdminLastName || !proposedAdminEmail) {
      throw new BadRequestException(
        "Proposed initial School Administrator first name, last name, and email are required."
      );
    }

    const { rawToken, tokenHash, expiresAt } = this.generateStatusToken(INITIAL_STATUS_TOKEN_DAYS);
    const provisioningIdempotencyKey = crypto.randomUUID();
    const year = new Date().getUTCFullYear();

    const created = await db.$transaction(async (tx) => {
      const seqRows = await tx.$queryRawUnsafe<{ seq: bigint | number | string }[]>(
        `SELECT nextval('public.school_application_number_seq') AS seq`
      );
      const seqNum = Number(seqRows[0]?.seq || 1);
      const applicationNumber = `APP-${year}-${String(seqNum).padStart(5, "0")}`;

      const app = await tx.schoolApplication.create({
        data: {
          applicationNumber,
          statusTokenHash: tokenHash,
          statusTokenExpiresAt: expiresAt,
          organizationName: dto.organizationName?.trim() || null,
          schoolName: dto.schoolName.trim(),
          schoolType: dto.schoolType?.trim() || null,
          primaryCampusName: dto.primaryCampusName.trim(),
          estimatedStudentCount: dto.estimatedStudentCount ?? null,
          countryState: dto.countryState.trim(),
          websiteUrl: dto.websiteUrl?.trim() || null,
          applicantFirstName,
          applicantLastName,
          applicantEmail,
          applicantPhone,
          applicantRoleTitle,
          applicantNotes: dto.applicantNotes?.trim() || null,
          proposedAdminSameAsApplicant: sameAsApplicant,
          proposedAdminFirstName,
          proposedAdminLastName,
          proposedAdminEmail,
          proposedAdminPhone,
          status: SchoolApplicationStatus.PENDING_REVIEW,
          provisioningIdempotencyKey,
          submittedIp: meta.ip,
        },
      });

      await tx.securityAuditLog.create({
        data: {
          action: AuditAction.SCHOOL_APPLICATION_SUBMITTED,
          resource: `platform.school_application.${app.id}`,
          ipAddress: meta.ip,
          userAgent: meta.userAgent,
          metadata: {
            applicationId: app.id,
            applicationNumber: app.applicationNumber,
            status: app.status,
          },
        },
      });

      return app;
    });

    // Post-commit acknowledgement email containing the secret status link (exclusively to applicantEmail)
    const frontendBase = process.env.FRONTEND_URL || "http://localhost:3002";
    const statusUrl = `${frontendBase}/apply/status?app=${encodeURIComponent(created.applicationNumber)}#token=${rawToken}`;

    let ackDeliveryStatus: InvitationDeliveryStatus = InvitationDeliveryStatus.MANUAL_ONLY;
    let ackLastDeliveryError: string | null = null;
    try {
      const res = await this.transactionalEmail.send({
        recipient: applicantEmail,
        recipientName: `${applicantFirstName} ${applicantLastName}`,
        subject: `CortexEdu Application Received (${created.applicationNumber})`,
        text: `Hello ${applicantFirstName},\n\nWe have received the onboarding application for ${created.schoolName} (Reference: ${created.applicationNumber}).\n\nTrack your application status using your private link:\n${statusUrl}\n`,
        html: `<p>Hello ${applicantFirstName},</p><p>We have received the onboarding application for <strong>${created.schoolName}</strong> (Reference: <strong>${created.applicationNumber}</strong>).</p><p><a href="${statusUrl}">Track Application Status</a></p>`,
      });
      ackDeliveryStatus = InvitationDeliveryStatus[res.deliveryStatus];
      ackLastDeliveryError = res.failureReason;
    } catch (err: any) {
      ackDeliveryStatus = InvitationDeliveryStatus.FAILED;
      ackLastDeliveryError = err?.message || "Unexpected email delivery failure.";
    }

    await db.schoolApplication.update({
      where: { id: created.id },
      data: {
        ackDeliveryStatus,
        ackDeliveryAttempts: { increment: 1 },
        ackLastDeliveryError,
      },
    });

    // CRITICAL: NEVER return rawToken or token-bearing URL in public submission response
    return {
      applicationNumber: created.applicationNumber,
      status: created.status,
      ackDeliveryStatus,
      message:
        ackDeliveryStatus === InvitationDeliveryStatus.SENT
          ? "Your application has been submitted. A private status-tracking link has been sent to the applicant email address."
          : "Your application has been submitted. Save your application reference number and contact platform support if you do not receive your tracking email.",
    };
  }

  async lookupStatus(dto: LookupApplicationStatusDto) {
    const applicationNumber = dto.applicationNumber.trim().toUpperCase();
    const tokenHash = this.hashToken(dto.token);
    const now = new Date();

    const app = await db.schoolApplication.findFirst({
      where: {
        applicationNumber,
        statusTokenHash: tokenHash,
      },
    });

    if (!app) {
      throw new ForbiddenException("Invalid application reference or status token.");
    }
    if (!app.statusTokenExpiresAt || app.statusTokenExpiresAt <= now) {
      throw new ForbiddenException("This status link has expired. Please contact platform support to reissue a tracking link.");
    }

    return this.sanitizePublicApplication(app);
  }

  async respondToInfoRequest(
    dto: RespondToApplicationDto,
    meta: { ip: string; userAgent?: string }
  ) {
    const applicationNumber = dto.applicationNumber.trim().toUpperCase();
    const tokenHash = this.hashToken(dto.token);
    const now = new Date();

    const updated = await db.$transaction(async (tx) => {
      const rows = await tx.$queryRawUnsafe<{ id: string }[]>(
        `SELECT id FROM "public"."school_applications"
         WHERE "applicationNumber" = $1 AND "statusTokenHash" = $2
         FOR UPDATE`,
        applicationNumber,
        tokenHash
      );
      if (rows.length === 0) {
        throw new ForbiddenException("Invalid application reference or status token.");
      }

      const app = await tx.schoolApplication.findUnique({ where: { id: rows[0].id } });
      if (!app || !app.statusTokenExpiresAt || app.statusTokenExpiresAt <= now) {
        throw new ForbiddenException("This status link has expired.");
      }
      if (app.status !== SchoolApplicationStatus.INFO_REQUESTED) {
        throw new ConflictException("Additional information is not currently requested for this application.");
      }

      const nextApp = await tx.schoolApplication.update({
        where: { id: app.id },
        data: {
          status: SchoolApplicationStatus.PENDING_REVIEW,
          applicantResponse: dto.responseText.trim(),
          schoolName: dto.schoolName?.trim() || app.schoolName,
          primaryCampusName: dto.primaryCampusName?.trim() || app.primaryCampusName,
          proposedAdminFirstName: dto.proposedAdminFirstName?.trim() || app.proposedAdminFirstName,
          proposedAdminLastName: dto.proposedAdminLastName?.trim() || app.proposedAdminLastName,
          proposedAdminEmail: dto.proposedAdminEmail?.trim().toLowerCase() || app.proposedAdminEmail,
        },
      });

      await tx.securityAuditLog.create({
        data: {
          action: AuditAction.SCHOOL_APPLICATION_RESPONSE_SUBMITTED,
          resource: `platform.school_application.${app.id}`,
          ipAddress: meta.ip,
          userAgent: meta.userAgent,
          metadata: {
            applicationId: app.id,
            applicationNumber: app.applicationNumber,
            status: nextApp.status,
          },
        },
      });

      return nextApp;
    });

    return this.sanitizePublicApplication(updated);
  }

  async withdrawApplication(
    dto: WithdrawApplicationDto,
    meta: { ip: string; userAgent?: string }
  ) {
    const applicationNumber = dto.applicationNumber.trim().toUpperCase();
    const tokenHash = this.hashToken(dto.token);
    const now = new Date();

    const updated = await db.$transaction(async (tx) => {
      const rows = await tx.$queryRawUnsafe<{ id: string }[]>(
        `SELECT id FROM "public"."school_applications"
         WHERE "applicationNumber" = $1 AND "statusTokenHash" = $2
         FOR UPDATE`,
        applicationNumber,
        tokenHash
      );
      if (rows.length === 0) {
        throw new ForbiddenException("Invalid application reference or status token.");
      }

      const app = await tx.schoolApplication.findUnique({ where: { id: rows[0].id } });
      if (!app || !app.statusTokenExpiresAt || app.statusTokenExpiresAt <= now) {
        throw new ForbiddenException("This status link has expired.");
      }
      if (
        app.status !== SchoolApplicationStatus.PENDING_REVIEW &&
        app.status !== SchoolApplicationStatus.INFO_REQUESTED
      ) {
        throw new ConflictException(`Application cannot be withdrawn in status '${app.status}'.`);
      }

      const nextApp = await tx.schoolApplication.update({
        where: { id: app.id },
        data: {
          status: SchoolApplicationStatus.WITHDRAWN,
          withdrawalReason: dto.withdrawalReason?.trim() || null,
          statusTokenHash: null,
          closedAt: now,
        },
      });

      await tx.securityAuditLog.create({
        data: {
          action: AuditAction.SCHOOL_APPLICATION_WITHDRAWN,
          resource: `platform.school_application.${app.id}`,
          ipAddress: meta.ip,
          userAgent: meta.userAgent,
          metadata: {
            applicationId: app.id,
            applicationNumber: app.applicationNumber,
          },
        },
      });

      return nextApp;
    });

    return this.sanitizePublicApplication(updated);
  }

  // ---------------------------------------------------------------------------
  // SUPER ADMIN REVIEW & PROVISIONING WORKFLOWS
  // ---------------------------------------------------------------------------

  async listApplications(superAdminUserId: string, statusFilter?: string) {
    await this.platformSchools.assertSuperAdmin(superAdminUserId);

    const where: Prisma.SchoolApplicationWhereInput = {};
    if (statusFilter && Object.values(SchoolApplicationStatus).includes(statusFilter as SchoolApplicationStatus)) {
      where.status = statusFilter as SchoolApplicationStatus;
    }

    const apps = await db.schoolApplication.findMany({
      where,
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        applicationNumber: true,
        schoolName: true,
        organizationName: true,
        primaryCampusName: true,
        countryState: true,
        applicantFirstName: true,
        applicantLastName: true,
        applicantEmail: true,
        proposedAdminFirstName: true,
        proposedAdminLastName: true,
        proposedAdminEmail: true,
        status: true,
        rejectionCode: true,
        ackDeliveryStatus: true,
        outcomeDeliveryStatus: true,
        provisionedSchoolId: true,
        provisioningAttemptCount: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    return apps;
  }

  async getApplicationDetail(superAdminUserId: string, id: string) {
    await this.platformSchools.assertSuperAdmin(superAdminUserId);

    const app = await db.schoolApplication.findUnique({ where: { id } });
    if (!app) {
      throw new NotFoundException("School application not found.");
    }

    const suggestedSlug = app.assignedTenantSlug || slugifySchoolName(app.organizationName || app.schoolName);
    const suggestedSchoolCode = app.assignedSchoolCode || deriveSchoolCode(app.schoolName);
    const suggestedCampusCode = app.assignedCampusCode || deriveCampusCode(app.primaryCampusName);

    const [matchingApps, slugInUse, existingUser] = await Promise.all([
      db.schoolApplication.findMany({
        where: {
          id: { not: app.id },
          status: { in: [SchoolApplicationStatus.PENDING_REVIEW, SchoolApplicationStatus.INFO_REQUESTED, SchoolApplicationStatus.APPROVED] },
          OR: [
            { applicantEmail: app.applicantEmail },
            { proposedAdminEmail: app.proposedAdminEmail },
            { schoolName: { equals: app.schoolName, mode: "insensitive" } },
          ],
        },
        select: { id: true, applicationNumber: true, schoolName: true, status: true, createdAt: true },
        take: 10,
      }),
      db.tenant.findUnique({ where: { slug: suggestedSlug }, select: { id: true, slug: true } }),
      db.user.findUnique({
        where: { email: app.proposedAdminEmail },
        select: { id: true, isActive: true, isSuspended: true },
      }),
    ]);

    const { statusTokenHash: _omitHash, ...safeApp } = app;

    return {
      application: safeApp,
      suggestedIdentifiers: {
        assignedTenantSlug: suggestedSlug,
        assignedSchoolCode: suggestedSchoolCode,
        assignedCampusCode: suggestedCampusCode,
      },
      reviewIndicators: {
        duplicateApplications: matchingApps,
        suggestedSlugInUse: Boolean(slugInUse),
        existingAdminAccount: existingUser
          ? {
              matched: true,
              isActive: existingUser.isActive,
              isSuspended: existingUser.isSuspended,
            }
          : null,
      },
    };
  }

  async requestInfo(
    superAdminUserId: string,
    id: string,
    dto: RequestApplicationInfoDto,
    meta?: { ip?: string; userAgent?: string }
  ) {
    const actor = await this.platformSchools.assertSuperAdmin(superAdminUserId);
    const { rawToken, tokenHash, expiresAt } = this.generateStatusToken(REISSUE_STATUS_TOKEN_DAYS);
    const now = new Date();

    const updated = await db.$transaction(async (tx) => {
      const rows = await tx.$queryRawUnsafe<{ id: string }[]>(
        `SELECT id FROM "public"."school_applications" WHERE id = $1 FOR UPDATE`,
        id
      );
      if (rows.length === 0) {
        throw new NotFoundException("School application not found.");
      }
      const app = await tx.schoolApplication.findUnique({ where: { id } });
      if (
        !app ||
        (app.status !== SchoolApplicationStatus.PENDING_REVIEW &&
          app.status !== SchoolApplicationStatus.INFO_REQUESTED)
      ) {
        throw new ConflictException(`Cannot request information for application in status '${app?.status}'.`);
      }

      const nextApp = await tx.schoolApplication.update({
        where: { id },
        data: {
          status: SchoolApplicationStatus.INFO_REQUESTED,
          reviewerPrompt: dto.reviewerPrompt.trim(),
          internalNotes: dto.internalNotes !== undefined ? dto.internalNotes.trim() || null : app.internalNotes,
          reviewedByUserId: actor.id,
          reviewedAt: now,
          statusTokenHash: tokenHash,
          statusTokenExpiresAt: expiresAt,
        },
      });

      await tx.securityAuditLog.create({
        data: {
          userId: actor.id,
          action: AuditAction.SCHOOL_APPLICATION_INFO_REQUESTED,
          resource: `platform.school_application.${app.id}`,
          ipAddress: meta?.ip,
          userAgent: meta?.userAgent,
          metadata: {
            applicationId: app.id,
            applicationNumber: app.applicationNumber,
            expiresAt: expiresAt.toISOString(),
          },
        },
      });

      return nextApp;
    });

    const frontendBase = process.env.FRONTEND_URL || "http://localhost:3002";
    const statusPath = `/apply/status?app=${encodeURIComponent(updated.applicationNumber)}#token=${rawToken}`;
    const statusUrl = `${frontendBase}${statusPath}`;

    let deliveryStatus: InvitationDeliveryStatus = InvitationDeliveryStatus.MANUAL_ONLY;
    let deliveryError: string | null = null;
    try {
      const res = await this.transactionalEmail.send({
        recipient: updated.applicantEmail,
        recipientName: `${updated.applicantFirstName} ${updated.applicantLastName}`,
        subject: `Additional Information Requested (${updated.applicationNumber})`,
        text: `Hello ${updated.applicantFirstName},\n\nWe need additional information for your CortexEdu application (${updated.applicationNumber} — ${updated.schoolName}):\n\n${updated.reviewerPrompt}\n\nRespond securely here:\n${statusUrl}\n`,
        html: `<p>Hello ${updated.applicantFirstName},</p><p>Additional information is requested for <strong>${updated.schoolName}</strong> (${updated.applicationNumber}):</p><blockquote>${updated.reviewerPrompt}</blockquote><p><a href="${statusUrl}">Submit Response</a></p>`,
      });
      deliveryStatus = InvitationDeliveryStatus[res.deliveryStatus];
      deliveryError = res.failureReason;
    } catch (err: any) {
      deliveryStatus = InvitationDeliveryStatus.FAILED;
      deliveryError = err?.message || "Unexpected email delivery failure.";
    }

    const { statusTokenHash: _omitHash, ...safeApp } = updated;
    return {
      application: safeApp,
      deliveryStatus,
      deliveryError,
      oneTimeStatusLink:
        deliveryStatus === InvitationDeliveryStatus.SENT
          ? undefined
          : { statusPath, expiresAt },
    };
  }

  async reissueStatusToken(
    superAdminUserId: string,
    id: string,
    dto: ReissueStatusTokenDto,
    meta?: { ip?: string; userAgent?: string }
  ) {
    const actor = await this.platformSchools.assertSuperAdmin(superAdminUserId);
    const { rawToken, tokenHash, expiresAt } = this.generateStatusToken(REISSUE_STATUS_TOKEN_DAYS);

    const result = await db.$transaction(async (tx) => {
      const rows = await tx.$queryRawUnsafe<{ id: string }[]>(
        `SELECT id FROM "public"."school_applications" WHERE id = $1 FOR UPDATE`,
        id
      );
      if (rows.length === 0) {
        throw new NotFoundException("School application not found.");
      }
      const app = await tx.schoolApplication.findUnique({ where: { id } });
      if (
        !app ||
        (app.status !== SchoolApplicationStatus.PENDING_REVIEW &&
          app.status !== SchoolApplicationStatus.INFO_REQUESTED)
      ) {
        throw new ConflictException(`Status token cannot be reissued for application in status '${app?.status}'.`);
      }

      const previousTokenExpired = !app.statusTokenExpiresAt || app.statusTokenExpiresAt <= new Date();

      const nextApp = await tx.schoolApplication.update({
        where: { id },
        data: {
          statusTokenHash: tokenHash,
          statusTokenExpiresAt: expiresAt,
          internalNotes: dto.internalNotes !== undefined ? dto.internalNotes.trim() || null : app.internalNotes,
        },
      });

      await tx.securityAuditLog.create({
        data: {
          userId: actor.id,
          action: AuditAction.SCHOOL_APPLICATION_STATUS_TOKEN_REISSUED,
          resource: `platform.school_application.${app.id}`,
          ipAddress: meta?.ip,
          userAgent: meta?.userAgent,
          metadata: {
            applicationId: app.id,
            applicationNumber: app.applicationNumber,
            previousTokenExpired,
            expiresAt: expiresAt.toISOString(),
          },
        },
      });

      return nextApp;
    });

    const frontendBase = process.env.FRONTEND_URL || "http://localhost:3002";
    const statusPath = `/apply/status?app=${encodeURIComponent(result.applicationNumber)}#token=${rawToken}`;
    const statusUrl = `${frontendBase}${statusPath}`;

    let deliveryStatus: InvitationDeliveryStatus = InvitationDeliveryStatus.MANUAL_ONLY;
    let deliveryError: string | null = null;
    try {
      const res = await this.transactionalEmail.send({
        recipient: result.applicantEmail,
        recipientName: `${result.applicantFirstName} ${result.applicantLastName}`,
        subject: `Your CortexEdu Application Tracking Link (${result.applicationNumber})`,
        text: `Hello ${result.applicantFirstName},\n\nHere is your updated tracking link for ${result.schoolName} (${result.applicationNumber}):\n${statusUrl}\n`,
        html: `<p>Hello ${result.applicantFirstName},</p><p>Here is your updated tracking link for <strong>${result.schoolName}</strong> (${result.applicationNumber}):</p><p><a href="${statusUrl}">Track Application Status</a></p>`,
      });
      deliveryStatus = InvitationDeliveryStatus[res.deliveryStatus];
      deliveryError = res.failureReason;
    } catch (err: any) {
      deliveryStatus = InvitationDeliveryStatus.FAILED;
      deliveryError = err?.message || "Unexpected email delivery failure.";
    }

    return {
      applicationNumber: result.applicationNumber,
      deliveryStatus,
      deliveryError,
      expiresAt,
      oneTimeStatusLink:
        deliveryStatus === InvitationDeliveryStatus.SENT
          ? undefined
          : { statusPath, expiresAt },
    };
  }

  async rejectApplication(
    superAdminUserId: string,
    id: string,
    dto: RejectApplicationDto,
    meta?: { ip?: string; userAgent?: string }
  ) {
    const actor = await this.platformSchools.assertSuperAdmin(superAdminUserId);
    const now = new Date();

    const updated = await db.$transaction(async (tx) => {
      const rows = await tx.$queryRawUnsafe<{ id: string }[]>(
        `SELECT id FROM "public"."school_applications" WHERE id = $1 FOR UPDATE`,
        id
      );
      if (rows.length === 0) {
        throw new NotFoundException("School application not found.");
      }
      const app = await tx.schoolApplication.findUnique({ where: { id } });
      if (
        !app ||
        (app.status !== SchoolApplicationStatus.PENDING_REVIEW &&
          app.status !== SchoolApplicationStatus.INFO_REQUESTED)
      ) {
        throw new ConflictException(`Cannot reject application in status '${app?.status}'.`);
      }

      const nextApp = await tx.schoolApplication.update({
        where: { id },
        data: {
          status: SchoolApplicationStatus.REJECTED,
          rejectionCode: dto.rejectionCode,
          publicRejectionDetail: dto.publicRejectionDetail?.trim() || null,
          internalNotes: dto.internalNotes !== undefined ? dto.internalNotes.trim() || null : app.internalNotes,
          reviewedByUserId: actor.id,
          reviewedAt: now,
          closedAt: now,
          statusTokenHash: null,
        },
      });

      await tx.securityAuditLog.create({
        data: {
          userId: actor.id,
          action: AuditAction.SCHOOL_APPLICATION_REJECTED,
          resource: `platform.school_application.${app.id}`,
          ipAddress: meta?.ip,
          userAgent: meta?.userAgent,
          metadata: {
            applicationId: app.id,
            applicationNumber: app.applicationNumber,
            rejectionCode: dto.rejectionCode,
          },
        },
      });

      return nextApp;
    });

    let outcomeDeliveryStatus: InvitationDeliveryStatus = InvitationDeliveryStatus.MANUAL_ONLY;
    let outcomeLastDeliveryError: string | null = null;
    try {
      const label = REJECTION_CODE_PUBLIC_LABELS[dto.rejectionCode];
      const detail = updated.publicRejectionDetail ? `\n\nDetails: ${updated.publicRejectionDetail}` : "";
      const res = await this.transactionalEmail.send({
        recipient: updated.applicantEmail,
        recipientName: `${updated.applicantFirstName} ${updated.applicantLastName}`,
        subject: `CortexEdu Application Update (${updated.applicationNumber})`,
        text: `Hello ${updated.applicantFirstName},\n\nYour onboarding application for ${updated.schoolName} (${updated.applicationNumber}) was not approved.\n\nReason: ${label}${detail}\n`,
      });
      outcomeDeliveryStatus = InvitationDeliveryStatus[res.deliveryStatus];
      outcomeLastDeliveryError = res.failureReason;
    } catch (err: any) {
      outcomeDeliveryStatus = InvitationDeliveryStatus.FAILED;
      outcomeLastDeliveryError = err?.message || "Unexpected email delivery failure.";
    }

    const saved = await db.schoolApplication.update({
      where: { id: updated.id },
      data: { outcomeDeliveryStatus, outcomeLastDeliveryError },
    });

    const { statusTokenHash: _omitHash, ...safeApp } = saved;
    return { application: safeApp };
  }

  async approveApplication(
    superAdminUserId: string,
    id: string,
    dto: ApproveApplicationDto,
    meta?: { ip?: string; userAgent?: string }
  ) {
    const actor = await this.platformSchools.assertSuperAdmin(superAdminUserId);

    const assignedTenantSlug = dto.assignedTenantSlug.trim().toLowerCase();
    const assignedSchoolCode = dto.assignedSchoolCode.trim().toUpperCase();
    const assignedCampusCode = dto.assignedCampusCode.trim().toUpperCase();
    const { rawToken, tokenHash } = this.platformSchools.generateActivationToken();
    const expiresAt = new Date(Date.now() + INVITATION_TTL_HOURS * 60 * 60 * 1000);
    const now = new Date();

    let txOutcome: {
      alreadyProvisioned: boolean;
      schoolId: string;
      tenantId: string;
      invitationId: string;
      application: any;
    };

    try {
      txOutcome = await db.$transaction(async (tx) => {
        const rows = await tx.$queryRawUnsafe<{ id: string }[]>(
          `SELECT id FROM "public"."school_applications" WHERE id = $1 FOR UPDATE`,
          id
        );
        if (rows.length === 0) {
          throw new NotFoundException("School application not found.");
        }

        const app = await tx.schoolApplication.findUnique({ where: { id } });
        if (!app) {
          throw new NotFoundException("School application not found.");
        }

        if (app.status === SchoolApplicationStatus.APPROVED && app.provisionedSchoolId) {
          return {
            alreadyProvisioned: true,
            schoolId: app.provisionedSchoolId,
            tenantId: app.provisionedTenantId!,
            invitationId: app.provisionedInvitationId!,
            application: app,
          };
        }

        if (
          app.status !== SchoolApplicationStatus.PENDING_REVIEW &&
          app.status !== SchoolApplicationStatus.INFO_REQUESTED
        ) {
          throw new ConflictException(`Cannot approve application in status '${app.status}'.`);
        }

        const organizationName = dto.organizationName?.trim() || app.organizationName || app.schoolName;
        const adminFirstName = dto.proposedAdminFirstName?.trim() || app.proposedAdminFirstName;
        const adminLastName = dto.proposedAdminLastName?.trim() || app.proposedAdminLastName;
        const adminEmail = dto.proposedAdminEmail?.trim().toLowerCase() || app.proposedAdminEmail;

        const existingUser = await tx.user.findUnique({
          where: { email: adminEmail },
          select: { id: true, isSuspended: true, isActive: true, passwordHash: true },
        });
        if (existingUser) {
          if (existingUser.isSuspended) {
            throw new BadRequestException("The proposed administrator's global account is suspended and cannot be appointed.");
          }
          if (!dto.confirmExistingAdminAppointment) {
            throw new BadRequestException(
              "The proposed administrator email matches an existing SchoolOS account. Explicit Super Admin confirmation is required."
            );
          }
        }

        const requestHash = crypto
          .createHash("sha256")
          .update(
            JSON.stringify({
              applicationId: app.id,
              tenantName: organizationName,
              tenantSlug: assignedTenantSlug,
              schoolName: app.schoolName,
              schoolCode: assignedSchoolCode,
              primaryCampusName: app.primaryCampusName,
              primaryCampusCode: assignedCampusCode,
              adminFirstName,
              adminLastName,
              adminEmail,
            })
          )
          .digest("hex");

        await tx.platformProvisioningRequest.create({
          data: {
            idempotencyKey: app.provisioningIdempotencyKey,
            requestHash,
            status: PlatformProvisioningStatus.IN_PROGRESS,
            createdByUserId: actor.id,
          },
        });

        const provisioned = await this.platformSchools.provisionSchoolCore(tx, {
          actorId: actor.id,
          idempotencyKey: app.provisioningIdempotencyKey,
          requestHash,
          tenantName: organizationName,
          tenantSlug: assignedTenantSlug,
          schoolName: app.schoolName,
          schoolCode: assignedSchoolCode,
          primaryCampusName: app.primaryCampusName,
          primaryCampusCode: assignedCampusCode,
          adminFirstName,
          adminLastName,
          adminEmail,
          tokenHash,
          expiresAt,
          allowExistingUser: true,
          meta,
        });

        const updatedApp = await tx.schoolApplication.update({
          where: { id: app.id },
          data: {
            status: SchoolApplicationStatus.APPROVED,
            organizationName,
            proposedAdminFirstName: adminFirstName,
            proposedAdminLastName: adminLastName,
            proposedAdminEmail: adminEmail,
            assignedTenantSlug,
            assignedSchoolCode,
            assignedCampusCode,
            internalNotes: dto.internalNotes !== undefined ? dto.internalNotes.trim() || null : app.internalNotes,
            reviewedByUserId: actor.id,
            reviewedAt: now,
            approvedAt: now,
            statusTokenHash: null,
            provisioningAttemptCount: { increment: 1 },
            lastProvisioningAttemptAt: now,
            lastProvisioningError: null,
            provisionedTenantId: provisioned.tenantId,
            provisionedSchoolId: provisioned.schoolId,
            provisionedCampusId: provisioned.campusId,
            provisionedAdminUserId: provisioned.adminUserId,
            provisionedInvitationId: provisioned.invitationId,
          },
        });

        await tx.securityAuditLog.create({
          data: {
            tenantId: provisioned.tenantId,
            userId: actor.id,
            action: AuditAction.SCHOOL_APPLICATION_APPROVED,
            resource: `platform.school_application.${app.id}`,
            ipAddress: meta?.ip,
            userAgent: meta?.userAgent,
            metadata: {
              applicationId: app.id,
              applicationNumber: app.applicationNumber,
              provisionedTenantId: provisioned.tenantId,
              provisionedSchoolId: provisioned.schoolId,
            },
          },
        });

        return {
          alreadyProvisioned: false,
          schoolId: provisioned.schoolId,
          tenantId: provisioned.tenantId,
          invitationId: provisioned.invitationId,
          application: updatedApp,
        };
      });
    } catch (err: any) {
      // Record failed attempt outside rolled-back transaction (only if application exists and wasn't already terminal)
      if (!(err instanceof NotFoundException) && !(err instanceof ConflictException && err.message.includes("Cannot approve application"))) {
        const errorMsg = err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002"
          ? "Provisioning conflict: organization slug or identifier already exists."
          : err?.message || "Provisioning failed.";

        await db.schoolApplication
          .updateMany({
            where: {
              id,
              status: { in: [SchoolApplicationStatus.PENDING_REVIEW, SchoolApplicationStatus.INFO_REQUESTED] },
            },
            data: {
              provisioningAttemptCount: { increment: 1 },
              lastProvisioningAttemptAt: now,
              lastProvisioningError: errorMsg,
            },
          })
          .catch(() => {});

        await db.securityAuditLog
          .create({
            data: {
              userId: actor.id,
              action: AuditAction.SCHOOL_APPLICATION_PROVISION_FAILED,
              resource: `platform.school_application.${id}`,
              ipAddress: meta?.ip,
              userAgent: meta?.userAgent,
              metadata: { applicationId: id, error: errorMsg },
            },
          })
          .catch(() => {});

        if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
          throw new ConflictException(errorMsg);
        }
      }
      throw err;
    }

    if (txOutcome.alreadyProvisioned) {
      const summary = await this.platformSchools.getSchoolSummary(txOutcome.schoolId);
      const { statusTokenHash: _omitHash, ...safeApp } = txOutcome.application;
      return {
        alreadyProvisioned: true,
        application: safeApp,
        schoolSummary: summary,
      };
    }

    const app = txOutcome.application;

    // Post-commit invitation email to proposedAdminEmail
    await this.platformSchools.deliverSchoolAdminInvitation(
      txOutcome.invitationId,
      txOutcome.tenantId,
      actor.id,
      app.proposedAdminEmail,
      app.schoolName,
      `${app.proposedAdminFirstName} ${app.proposedAdminLastName}`,
      rawToken,
      meta
    );

    // Post-commit outcome email to applicantEmail (without raw activation token)
    let outcomeDeliveryStatus: InvitationDeliveryStatus = InvitationDeliveryStatus.MANUAL_ONLY;
    let outcomeLastDeliveryError: string | null = null;
    try {
      const res = await this.transactionalEmail.send({
        recipient: app.applicantEmail,
        recipientName: `${app.applicantFirstName} ${app.applicantLastName}`,
        subject: `CortexEdu Application Approved (${app.applicationNumber})`,
        text: `Hello ${app.applicantFirstName},\n\nCongratulations! The onboarding application for ${app.schoolName} (${app.applicationNumber}) has been approved.\n\nAn administrator activation invitation has been issued for the designated initial School Administrator.\n`,
      });
      outcomeDeliveryStatus = InvitationDeliveryStatus[res.deliveryStatus];
      outcomeLastDeliveryError = res.failureReason;
    } catch (err: any) {
      outcomeDeliveryStatus = InvitationDeliveryStatus.FAILED;
      outcomeLastDeliveryError = err?.message || "Unexpected email delivery failure.";
    }

    const finalApp = await db.schoolApplication.update({
      where: { id: app.id },
      data: { outcomeDeliveryStatus, outcomeLastDeliveryError },
    });

    const summary = await this.platformSchools.getSchoolSummary(txOutcome.schoolId);
    const { statusTokenHash: _omitHash, ...safeApp } = finalApp;

    return {
      alreadyProvisioned: false,
      application: safeApp,
      schoolSummary: summary,
      oneTimeActivation: {
        activationPath: `/activate/school-admin#token=${rawToken}`,
        expiresAt,
      },
    };
  }

  async reissueApprovedInvitation(
    superAdminUserId: string,
    id: string,
    meta?: { ip?: string; userAgent?: string }
  ) {
    await this.platformSchools.assertSuperAdmin(superAdminUserId);

    const app = await db.schoolApplication.findUnique({ where: { id } });
    if (!app) {
      throw new NotFoundException("School application not found.");
    }
    if (app.status !== SchoolApplicationStatus.APPROVED || !app.provisionedSchoolId) {
      throw new ConflictException("Invitation recovery is only available for approved and provisioned applications.");
    }

    return this.platformSchools.resendAdminInvitation(superAdminUserId, app.provisionedSchoolId, meta);
  }
}
