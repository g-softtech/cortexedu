import { Injectable, Logger } from "@nestjs/common";
import { randomUUID } from "crypto";
import { db } from "@schoolos/database";
import { EmailAdapter } from "../../finance/notifications/adapters/email.adapter.js";
import {
  AdmissionsEmailEventType,
  AdmissionsEmailTemplateContext,
  buildAdmissionsEmailTemplate,
} from "../notifications/admissions-email-templates.js";
import {
  decryptTrackingToken,
  encryptTrackingToken,
} from "../notifications/tracking-token-crypto.js";

export interface EnqueueAdmissionsNotificationParams {
  tenantId: string;
  schoolId: string;
  applicationId: string;
  recipientEmail: string;
  eventType: AdmissionsEmailEventType;
  idempotencyKey: string;
  templateContext: AdmissionsEmailTemplateContext;
  rawTrackingToken?: string;
}

@Injectable()
export class AdmissionsNotificationsService {
  private readonly logger = new Logger(AdmissionsNotificationsService.name);

  constructor(private readonly emailAdapter: EmailAdapter) {}

  async enqueueNotification(tx: any, params: EnqueueAdmissionsNotificationParams) {
    if (!tx?.admNotificationOutbox?.create) {
      return null;
    }
    const { subject, body } = buildAdmissionsEmailTemplate(
      params.eventType,
      params.templateContext
    );

    const encryptedTrackingToken = params.rawTrackingToken
      ? encryptTrackingToken(params.rawTrackingToken)
      : null;

    try {
      return await tx.admNotificationOutbox.create({
        data: {
          tenantId: params.tenantId,
          schoolId: params.schoolId,
          applicationId: params.applicationId,
          recipientEmail: params.recipientEmail,
          eventType: params.eventType,
          idempotencyKey: params.idempotencyKey,
          subject,
          body,
          encryptedTrackingToken,
          status: "PENDING",
          attemptCount: 0,
          maxAttempts: 3,
        },
      });
    } catch (err: any) {
      if (err?.code === "P2002") {
        this.logger.debug(
          `Duplicate admissions notification skipped (idempotencyKey=${params.idempotencyKey})`
        );
        return null;
      }
      throw err;
    }
  }

  /**
   * Atomically claims up to `limit` pending, retry-eligible FAILED, or abandoned PROCESSING
   * (> 15 minutes) outbox rows using PostgreSQL FOR UPDATE SKIP LOCKED, then immediately
   * releases the DB transaction before any external email provider call.
   */
  async claimPendingNotifications(
    limit = 25,
    client: any = db,
    workerId = `worker-${randomUUID().slice(0, 8)}`
  ) {
    if (typeof client?.$transaction === "function") {
      return client.$transaction(async (tx: any) => {
        const rows = await tx.$queryRawUnsafe(
          `
          WITH candidates AS (
            SELECT id
            FROM adm_notification_outbox
            WHERE status = 'PENDING'
               OR (status = 'FAILED' AND "attemptCount" < "maxAttempts" AND "nextRetryAt" <= NOW())
               OR (status = 'PROCESSING' AND "claimedAt" <= NOW() - INTERVAL '15 minutes')
            ORDER BY "createdAt" ASC
            LIMIT $1
            FOR UPDATE SKIP LOCKED
          )
          UPDATE adm_notification_outbox o
          SET status = 'PROCESSING',
              "claimedAt" = NOW(),
              "claimedBy" = $2,
              "updatedAt" = NOW()
          FROM candidates c
          WHERE o.id = c.id
          RETURNING o.id, o."recipientEmail", o.subject, o.body, o."encryptedTrackingToken", o."attemptCount", o."maxAttempts"
          `,
          limit,
          workerId
        );
        return Array.isArray(rows) ? rows : [];
      });
    }

    // Fallback for lightweight unit-test mocks without $transaction/$queryRawUnsafe
    const now = new Date();
    const staleBefore = new Date(Date.now() - 15 * 60_000);
    return client.admNotificationOutbox.findMany({
      where: {
        OR: [
          { status: "PENDING" },
          { status: "FAILED", attemptCount: { lt: 3 }, nextRetryAt: { lte: now } },
          { status: "PROCESSING", claimedAt: { lte: staleBefore } },
        ],
      },
      orderBy: { createdAt: "asc" },
      take: limit,
    });
  }

  async processPendingNotifications(limit = 25, client: any = db) {
    const claimed = await this.claimPendingNotifications(limit, client);

    let sent = 0;
    let failed = 0;
    const isProd = process.env.NODE_ENV === "production";

    for (const item of claimed) {
      const nextAttempt = (item.attemptCount || 0) + 1;
      const maxAttempts = item.maxAttempts || 3;

      if (isProd && !this.emailAdapter.hasProviderCredentials) {
        const backoffMs = Math.pow(2, nextAttempt) * 60_000;
        const canRetry = nextAttempt < maxAttempts;
        await client.admNotificationOutbox.update({
          where: { id: item.id },
          data: {
            status: "FAILED",
            attemptCount: nextAttempt,
            claimedAt: null,
            claimedBy: null,
            lastError:
              "No email provider credentials configured in production (SENDGRID_API_KEY, POSTMARK_API_KEY, or SMTP_*).",
            nextRetryAt: canRetry ? new Date(Date.now() + backoffMs) : null,
          },
        });
        failed += 1;
        continue;
      }

      let emailBody = item.body;
      if (item.encryptedTrackingToken) {
        try {
          const rawToken = decryptTrackingToken(item.encryptedTrackingToken);
          const baseUrl = (
            process.env.FRONTEND_URL ||
            process.env.WEB_URL ||
            "https://edu.thecortexsystems.com"
          ).replace(/\/+$/, "");
          emailBody = `${emailBody}\n\nTrack your application here: ${baseUrl}/admissions/track/${encodeURIComponent(rawToken)}`;
        } catch (err: any) {
          const backoffMs = Math.pow(2, nextAttempt) * 60_000;
          const canRetry = nextAttempt < maxAttempts;
          await client.admNotificationOutbox.update({
            where: { id: item.id },
            data: {
              status: "FAILED",
              attemptCount: nextAttempt,
              claimedAt: null,
              claimedBy: null,
              lastError: err?.message || "Failed to decrypt tracking token.",
              nextRetryAt: canRetry ? new Date(Date.now() + backoffMs) : null,
            },
          });
          failed += 1;
          continue;
        }
      }

      const result = await this.emailAdapter.send({
        notificationId: item.id,
        recipient: item.recipientEmail,
        subject: item.subject,
        title: item.subject,
        body: emailBody,
      });

      if (result.success) {
        await client.admNotificationOutbox.update({
          where: { id: item.id },
          data: {
            status: "SENT",
            attemptCount: nextAttempt,
            claimedAt: null,
            claimedBy: null,
            encryptedTrackingToken: null,
            provider: result.provider,
            providerMessageId: result.providerMessageId,
            sentAt: new Date(),
            lastError: null,
          },
        });
        sent += 1;
      } else {
        const isRetryable = result.isRetryable && nextAttempt < maxAttempts;
        const backoffMs = Math.pow(2, nextAttempt) * 60_000;
        await client.admNotificationOutbox.update({
          where: { id: item.id },
          data: {
            status: "FAILED",
            attemptCount: isRetryable ? nextAttempt : maxAttempts,
            claimedAt: null,
            claimedBy: null,
            provider: result.provider,
            providerMessageId: result.providerMessageId,
            lastError: result.failureReason || "Delivery failed",
            nextRetryAt: isRetryable ? new Date(Date.now() + backoffMs) : null,
          },
        });
        failed += 1;
      }
    }

    return { processed: claimed.length, sent, failed };
  }
}
