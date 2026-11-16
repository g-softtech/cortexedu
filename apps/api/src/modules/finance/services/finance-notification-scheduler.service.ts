import { Injectable, Logger, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { db, FinNotificationStatus } from '@schoolos/database';
import { FinanceNotificationsService } from './finance-notifications.service.js';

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
    // Only start timer if scheduler is enabled (default enabled)
    const isEnabled = process.env.ENABLE_FINANCE_NOTIFICATION_SCHEDULER !== 'false';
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
   * Complete scheduled cycle:
   * 1. Automatic invoice reminders (upcoming & overdue)
   * 2. Asynchronous bounded retries with exponential backoff
   */
  async runScheduledCycle() {
    if (this.isProcessing) {
      this.logger.warn('[FinanceNotificationScheduler] Prior cycle still running, skipping overlap.');
      return { skipped: true, reason: 'CONCURRENCY_MUTEX_LOCKED' };
    }

    this.isProcessing = true;
    try {
      const remindersResult = await this.processAllSchoolsReminders();
      const retriesResult = await this.processFailedNotificationRetries();
      return {
        success: true,
        reminders: remindersResult,
        retries: retriesResult,
      };
    } finally {
      this.isProcessing = false;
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
          const retried = await this.notificationsService.retryNotification(notif.id);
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

