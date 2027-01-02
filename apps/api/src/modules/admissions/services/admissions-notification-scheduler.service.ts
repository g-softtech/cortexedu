import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import { AdmissionsNotificationsService } from "./admissions-notifications.service.js";

@Injectable()
export class AdmissionsNotificationSchedulerService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(AdmissionsNotificationSchedulerService.name);
  private timer: NodeJS.Timeout | null = null;
  private isProcessing = false;
  private readonly intervalMs = Number(process.env.ADMISSIONS_SCHEDULER_INTERVAL_MS) || 60_000;

  constructor(private readonly notificationsService: AdmissionsNotificationsService) {}

  onModuleInit() {
    const isServerless = process.env.VERCEL === "1";
    const isEnabled = !isServerless && process.env.ENABLE_ADMISSIONS_NOTIFICATION_SCHEDULER !== "false";
    if (!isEnabled) {
      this.logger.log("[AdmissionsNotificationScheduler] Background worker disabled via environment flag");
      return;
    }

    this.logger.log(`[AdmissionsNotificationScheduler] Starting background worker (interval: ${this.intervalMs}ms)`);
    this.timer = setInterval(() => {
      this.runScheduledCycle().catch((err) => {
        this.logger.error(`[AdmissionsNotificationScheduler] Cycle error: ${err?.message || err}`);
      });
    }, this.intervalMs);

    if (this.timer.unref) {
      this.timer.unref();
    }
  }

  onModuleDestroy() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  async runScheduledCycle() {
    if (this.isProcessing) {
      return;
    }
    this.isProcessing = true;
    try {
      await this.notificationsService.processPendingNotifications(25);
    } finally {
      this.isProcessing = false;
    }
  }
}
