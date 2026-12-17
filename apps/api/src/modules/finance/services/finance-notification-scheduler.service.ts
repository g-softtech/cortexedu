import { Injectable, Logger, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import * as crypto from 'crypto';
import { db, FinNotificationStatus } from '@schoolos/database';
import { FinanceNotificationsService } from './finance-notifications.service.js';

const FINANCE_CYCLE_JOB_NAME = 'finance_notification_cycle';
const LEASE_TTL_MS = 10 * 60 * 1000;
const STALE_PROCESSING_MS = 15 * 60 * 1000;

@Injectable()
export class FinanceNotificationSchedulerService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(FinanceNotificationSchedulerService.name);
  private timer: NodeJS.Timeout | null = null;
  private isProcessing = false;

  // Interval: default 1 hour in production, configurable via env
  private readonly intervalMs = Number(process.env.FINANCE_SCHEDULER_INTERVAL_MS) || 60 * 60 * 1000;

  constructor(private readonly notificationsService: FinanceNotificationsService) {}

  private get prisma() {
    return db;
  }

  onModuleInit() {
    // Disable in-process interval in Vercel/serverless mode or when explicitly disabled
    const isServerless = process.env.VERCEL === '1';
    const isEnabled = !isServerless && process.env.ENABLE_FINANCE_NOTIFICATION_SCHEDULER !== 'false';
    if (isEnabled) {
      this.logger.log(`[FinanceNotificationScheduler] Initializing automated background worker (Interval: ${this.intervalMs}ms)`);
      this.timer = setInterval(() => {
        this.runScheduledCycle().catch((err) => {
          this.logger.error(`[FinanceNotificationScheduler] Error during scheduled cycle: ${err.message}`, err.stack);
        });
      }, this.intervalMs);
      // Unref timer so it does not block node process shutdown
      if (this.timer.unref) {
        this.timer.unref();
      }
    } else {
      this.logger.log('[FinanceNotificationScheduler] Automated background worker disabled via environment flag');
    }
  }

  onModuleDestroy() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
      this.logger.log('[FinanceNotificationScheduler] Background worker timer stopped');
    }
  }

  /**
   * Atomically acquires a distributed DB-backed lease for the given job.
   * Safe under Neon PgBouncer transaction pooling.
   */
  async acquireLease(jobName: string, ownerId: string, ttlMs: number = LEASE_TTL_MS): Promise<boolean> {
    const expiresAt = new Date(Date.now() + ttlMs);
    const affected = await this.prisma.$executeRaw`
      INSERT INTO "scheduler_leases" ("job_name", "owner_id", "expires_at", "updated_at")
      VALUES (${jobName}, ${ownerId}, ${expiresAt}, NOW())
      ON CONFLICT ("job_name") DO UPDATE
      SET "owner_id" = EXCLUDED."owner_id",
          "expires_at" = EXCLUDED."expires_at",
          "updated_at" = NOW()
      WHERE "scheduler_leases"."expires_at" < NOW()
    `;
    return Number(affected) === 1;
  }

  /**
   * Renews an active lease only if still owned by ownerId.
   */
  async renewLease(jobName: string, ownerId: string, ttlMs: number = LEASE_TTL_MS): Promise<boolean> {
    const expiresAt = new Date(Date.now() + ttlMs);
    const affected = await this.prisma.$executeRaw`
      UPDATE "scheduler_leases"
      SET "expires_at" = ${expiresAt}, "updated_at" = NOW()
      WHERE "job_name" = ${jobName}
        AND "owner_id" = ${ownerId}
        AND "expires_at" >= NOW()
    `;
    return Number(affected) === 1;
  }

  /**
   * Releases the lease only if still owned by ownerId.
   */
  async releaseLease(jobName: string, ownerId: string): Promise<boolean> {
    const affected = await this.prisma.$executeRaw`
      DELETE FROM "scheduler_leases"
      WHERE "job_name" = ${jobName} AND "owner_id" = ${ownerId}
    `;
    return Number(affected) === 1;
  }

  /**
   * Complete scheduled cycle protected by a distributed DB lease.
   * Delivery is at-least-once: if an external provider accepts a message and the
   * serverless function crashes before persisting SENT, a stale claim may be retried.
   */
  async runScheduledCycle() {
    if (this.isProcessing) {
      this.logger.warn('[FinanceNotificationScheduler] Prior cycle still running, skipping overlap.');
      return { skipped: true, reason: 'CONCURRENCY_MUTEX_LOCKED' };
    }

    const ownerId = crypto.randomUUID();
    const acquired = await this.acquireLease(FINANCE_CYCLE_JOB_NAME, ownerId, LEASE_TTL_MS);
    if (!acquired) {
      this.logger.warn('[FinanceNotificationScheduler] Lease held by another instance, skipping.');
      return { skipped: true, reason: 'LEASE_HELD_BY_OTHER_INSTANCE' };
    }

    this.isProcessing = true;
    try {
      const remindersResult = await this.processAllSchoolsReminders();
      const renewed = await this.renewLease(FINANCE_CYCLE_JOB_NAME, ownerId, LEASE_TTL_MS);
      if (!renewed) {
        this.logger.warn('[FinanceNotificationScheduler] Lost lease before retry phase; aborting safely.');
        return {
          success: false,
          aborted: true,
          reason: 'LEASE_LOST',
          reminders: remindersResult,
        };
      }
      const retriesResult = await this.processFailedNotificationRetries();
      return {
        success: true,
        reminders: remindersResult,
        retries: retriesResult,
      };
    } finally {
      this.isProcessing = false;
      await this.releaseLease(FINANCE_CYCLE_JOB_NAME, ownerId).catch((err: any) => {
        this.logger.warn(`[FinanceNotificationScheduler] Lease release failed: ${err?.message || err}`);
      });
    }
  }

  /**
   * Scans all active schools and runs upcoming (3 days) and overdue (1 day) reminders.
   * Excludes paid/cancelled/voided invoices and suppresses intra-day duplicates.
   */
  async processAllSchoolsReminders() {
    const schools = await this.prisma.school.findMany({
      select: { id: true, name: true },
    });

    let totalUpcomingDispatched = 0;
    let totalOverdueDispatched = 0;

    for (const school of schools) {
      try {
        const upcoming = await this.notificationsService.triggerUpcomingInvoiceReminders(school.id, 3);
        const overdue = await this.notificationsService.triggerOverdueInvoiceReminders(school.id, 1);
        totalUpcomingDispatched += upcoming.dispatchedCount || 0;
        totalOverdueDispatched += overdue.dispatchedCount || 0;
      } catch (err: any) {
        this.logger.error(`[FinanceNotificationScheduler] Reminder error for school ${school.name} (${school.id}): ${err.message}`);
      }
    }

    return {
      schoolsProcessed: schools.length,
      upcomingDispatched: totalUpcomingDispatched,
      overdueDispatched: totalOverdueDispatched,
    };
  }

  /**
   * Asynchronously processes bounded retries for failed notifications.
   * Enforces exponential backoff:
   *   Retry 1: after 1 minute (or 0s in fast-test mode)
   *   Retry 2: after 5 minutes
   *   Retry 3: after 15 minutes
   * Once retryCount >= maxRetries, retry is halted permanently.
   */
  async processFailedNotificationRetries(forceImmediate = false) {
    const now = Date.now();
    const staleCutoff = new Date(now - STALE_PROCESSING_MS);

    // Recover stale PROCESSING claims from crashed/timed-out invocations
    await this.prisma.finNotification.updateMany({
      where: {
        status: FinNotificationStatus.PROCESSING,
        updatedAt: { lt: staleCutoff },
      },
      data: {
        status: FinNotificationStatus.RETRYING,
      },
    });

    // Query failed or retrying notifications that haven't exhausted maxRetries
    const failedNotifications = await this.prisma.finNotification.findMany({
      where: {
        status: { in: [FinNotificationStatus.FAILED, FinNotificationStatus.RETRYING] },
      },
    });

    const eligible = failedNotifications.filter((n: any) => n.retryCount < n.maxRetries);

    let retriedCount = 0;
    let permanentlyFailedCount = 0;
    const results = [];

    for (const notif of eligible) {
      const backoffDelaysMs = [60 * 1000, 5 * 60 * 1000, 15 * 60 * 1000];
      const delayRequired = backoffDelaysMs[Math.min(notif.retryCount, backoffDelaysMs.length - 1)];
      const lastAttemptTime = notif.failedAt ? new Date(notif.failedAt).getTime() : new Date(notif.updatedAt).getTime();

      const isDue = forceImmediate || (now - lastAttemptTime >= delayRequired);

      if (isDue) {
        try {
          // Atomic conditional claim so overlapping instances cannot retry the same notification twice
          const claim = await this.prisma.finNotification.updateMany({
            where: {
              id: notif.id,
              status: { in: [FinNotificationStatus.FAILED, FinNotificationStatus.RETRYING] },
              retryCount: { lt: notif.maxRetries },
            },
            data: {
              status: FinNotificationStatus.PROCESSING,
            },
          });
          if (claim.count !== 1) {
            continue;
          }
          const retried = await this.notificationsService.retryNotification(notif.id, {
            fromClaimedScheduler: true,
          });
          results.push(retried);
          retriedCount++;
        } catch (err: any) {
          this.logger.error(`[FinanceNotificationScheduler] Retry failed for notification ${notif.id}: ${err.message}`);
        }
      }
    }

    const exhausted = failedNotifications.filter((n: any) => n.retryCount >= n.maxRetries);
    permanentlyFailedCount = exhausted.length;

    return {
      scannedCount: failedNotifications.length,
      eligibleCount: eligible.length,
      retriedCount,
      permanentlyFailedCount,
      results,
    };
  }
}

