import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import { AuditAction, db, SchoolApplicationStatus } from "@schoolos/database";

const RETENTION_BATCH_SIZE = 100;
const DAY_MS = 24 * 60 * 60 * 1000;

@Injectable()
export class SchoolApplicationRetentionService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(SchoolApplicationRetentionService.name);
  private timer: NodeJS.Timeout | null = null;

  onModuleInit() {
    if (
      process.env.NODE_ENV === "test" ||
      process.env.VERCEL === "1" ||
      process.env.ENABLE_RETENTION_SCHEDULER === "false"
    ) {
      return;
    }
    const intervalMs = 24 * 60 * 60 * 1000;
    this.timer = setInterval(() => {
      this.runRetentionSweep().catch((err) => {
        this.logger.error(`[SchoolApplicationRetention] Scheduled sweep failed: ${err?.message || err}`);
      });
    }, intervalMs);
    this.timer.unref?.();
  }

  onModuleDestroy() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  /**
   * Executes the four idempotent, concurrency-safe retention passes using FOR UPDATE SKIP LOCKED:
   *  1. Clear submittedIp 30 days after submission.
   *  2. Close abandoned PENDING_REVIEW/INFO_REQUESTED applications 90 days past statusTokenExpiresAt -> WITHDRAWN.
   *  3. Anonymise PII on REJECTED/WITHDRAWN applications 90 days after closedAt.
   *  4. Mask application-level PII on APPROVED applications 180 days after approvedAt.
   */
  async runRetentionSweep(now: Date = new Date()) {
    const ipCleared = await this.clearExpiredSubmittedIps(now);
    const abandonedClosed = await this.closeAbandonedApplications(now);
    const closedAnonymised = await this.anonymiseClosedApplications(now);
    const approvedMasked = await this.maskApprovedApplications(now);
    return { ipCleared, abandonedClosed, closedAnonymised, approvedMasked };
  }

  private async clearExpiredSubmittedIps(now: Date): Promise<number> {
    const cutoff = new Date(now.getTime() - 30 * DAY_MS);
    return db.$transaction(async (tx) => {
      const candidates = await tx.$queryRawUnsafe<{ id: string; applicationNumber: string }[]>(
        `SELECT id, "applicationNumber" FROM "public"."school_applications"
         WHERE "submittedIp" IS NOT NULL AND "createdAt" <= $1
         ORDER BY "createdAt" ASC
         LIMIT $2
         FOR UPDATE SKIP LOCKED`,
        cutoff,
        RETENTION_BATCH_SIZE
      );
      if (candidates.length === 0) return 0;

      const ids = candidates.map((c) => c.id);
      const updated = await tx.schoolApplication.updateMany({
        where: { id: { in: ids }, submittedIp: { not: null } },
        data: { submittedIp: null },
      });

      await tx.securityAuditLog.createMany({
        data: candidates.map((c) => ({
          action: AuditAction.SCHOOL_APPLICATION_IP_CLEARED,
          resource: `platform.school_application.${c.id}`,
          metadata: { applicationId: c.id, applicationNumber: c.applicationNumber },
        })),
      });
      return updated.count;
    });
  }

  private async closeAbandonedApplications(now: Date): Promise<number> {
    const cutoff = new Date(now.getTime() - 90 * DAY_MS);
    return db.$transaction(async (tx) => {
      const candidates = await tx.$queryRawUnsafe<{ id: string; applicationNumber: string }[]>(
        `SELECT id, "applicationNumber" FROM "public"."school_applications"
         WHERE "status" IN ('PENDING_REVIEW', 'INFO_REQUESTED')
           AND "statusTokenExpiresAt" IS NOT NULL
           AND "statusTokenExpiresAt" <= $1
         ORDER BY "statusTokenExpiresAt" ASC
         LIMIT $2
         FOR UPDATE SKIP LOCKED`,
        cutoff,
        RETENTION_BATCH_SIZE
      );
      if (candidates.length === 0) return 0;

      const ids = candidates.map((c) => c.id);
      const updated = await tx.schoolApplication.updateMany({
        where: {
          id: { in: ids },
          status: { in: [SchoolApplicationStatus.PENDING_REVIEW, SchoolApplicationStatus.INFO_REQUESTED] },
        },
        data: {
          status: SchoolApplicationStatus.WITHDRAWN,
          statusTokenHash: null,
          closedAt: now,
        },
      });

      await tx.securityAuditLog.createMany({
        data: candidates.map((c) => ({
          action: AuditAction.SCHOOL_APPLICATION_EXPIRED_WITHDRAWN,
          resource: `platform.school_application.${c.id}`,
          metadata: { applicationId: c.id, applicationNumber: c.applicationNumber },
        })),
      });
      return updated.count;
    });
  }

  private async anonymiseClosedApplications(now: Date): Promise<number> {
    const cutoff = new Date(now.getTime() - 90 * DAY_MS);
    return db.$transaction(async (tx) => {
      const candidates = await tx.$queryRawUnsafe<{ id: string; applicationNumber: string; status: string }[]>(
        `SELECT id, "applicationNumber", "status" FROM "public"."school_applications"
         WHERE "status" IN ('REJECTED', 'WITHDRAWN')
           AND "piiAnonymisedAt" IS NULL
           AND "closedAt" IS NOT NULL
           AND "closedAt" <= $1
         ORDER BY "closedAt" ASC
         LIMIT $2
         FOR UPDATE SKIP LOCKED`,
        cutoff,
        RETENTION_BATCH_SIZE
      );
      if (candidates.length === 0) return 0;

      const ids = candidates.map((c) => c.id);
      const updated = await tx.schoolApplication.updateMany({
        where: {
          id: { in: ids },
          piiAnonymisedAt: null,
          status: { in: [SchoolApplicationStatus.REJECTED, SchoolApplicationStatus.WITHDRAWN] },
        },
        data: {
          applicantFirstName: "REDACTED",
          applicantLastName: "REDACTED",
          applicantEmail: "redacted@anonymised.invalid",
          applicantPhone: "REDACTED",
          applicantRoleTitle: "REDACTED",
          applicantNotes: null,
          proposedAdminFirstName: "REDACTED",
          proposedAdminLastName: "REDACTED",
          proposedAdminEmail: "redacted@anonymised.invalid",
          proposedAdminPhone: null,
          publicRejectionDetail: null,
          reviewerPrompt: null,
          applicantResponse: null,
          withdrawalReason: null,
          internalNotes: null,
          submittedIp: null,
          statusTokenHash: null,
          piiAnonymisedAt: now,
        },
      });

      await tx.securityAuditLog.createMany({
        data: candidates.map((c) => ({
          action: AuditAction.SCHOOL_APPLICATION_PII_ANONYMISED,
          resource: `platform.school_application.${c.id}`,
          metadata: { applicationId: c.id, applicationNumber: c.applicationNumber, reason: c.status },
        })),
      });
      return updated.count;
    });
  }

  private async maskApprovedApplications(now: Date): Promise<number> {
    const cutoff = new Date(now.getTime() - 180 * DAY_MS);
    return db.$transaction(async (tx) => {
      const candidates = await tx.$queryRawUnsafe<{ id: string; applicationNumber: string }[]>(
        `SELECT id, "applicationNumber" FROM "public"."school_applications"
         WHERE "status" = 'APPROVED'
           AND "piiAnonymisedAt" IS NULL
           AND "approvedAt" IS NOT NULL
           AND "approvedAt" <= $1
         ORDER BY "approvedAt" ASC
         LIMIT $2
         FOR UPDATE SKIP LOCKED`,
        cutoff,
        RETENTION_BATCH_SIZE
      );
      if (candidates.length === 0) return 0;

      const ids = candidates.map((c) => c.id);
      const updated = await tx.schoolApplication.updateMany({
        where: {
          id: { in: ids },
          piiAnonymisedAt: null,
          status: SchoolApplicationStatus.APPROVED,
        },
        data: {
          applicantFirstName: "REDACTED",
          applicantLastName: "REDACTED",
          applicantEmail: "redacted@anonymised.invalid",
          applicantPhone: "REDACTED",
          applicantRoleTitle: "REDACTED",
          applicantNotes: null,
          proposedAdminFirstName: "REDACTED",
          proposedAdminLastName: "REDACTED",
          proposedAdminEmail: "redacted@anonymised.invalid",
          proposedAdminPhone: null,
          reviewerPrompt: null,
          applicantResponse: null,
          internalNotes: null,
          submittedIp: null,
          piiAnonymisedAt: now,
        },
      });

      await tx.securityAuditLog.createMany({
        data: candidates.map((c) => ({
          action: AuditAction.SCHOOL_APPLICATION_PII_ANONYMISED,
          resource: `platform.school_application.${c.id}`,
          metadata: { applicationId: c.id, applicationNumber: c.applicationNumber, reason: "APPROVED_180D" },
        })),
      });
      return updated.count;
    });
  }
}
