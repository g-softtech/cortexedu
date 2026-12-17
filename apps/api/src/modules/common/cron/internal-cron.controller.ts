import { Controller, Get, Post, Headers, UnauthorizedException } from "@nestjs/common";
import * as crypto from "crypto";
import { FinanceNotificationSchedulerService } from "../../finance/services/finance-notification-scheduler.service.js";
import { SchoolApplicationRetentionService } from "../../platform-schools/services/school-application-retention.service.js";

@Controller("api/v1/internal/cron")
export class InternalCronController {
  constructor(
    private readonly financeScheduler: FinanceNotificationSchedulerService,
    private readonly retentionService: SchoolApplicationRetentionService,
  ) {}

  private assertCronAuthorized(authHeader?: string): void {
    const expectedSecret = (process.env.CRON_SECRET || "").trim();
    if (!expectedSecret) {
      throw new UnauthorizedException("CRON_SECRET is not configured.");
    }
    const token = (authHeader || "").replace(/^Bearer\s+/i, "").trim();
    const expectedBuf = Buffer.from(expectedSecret, "utf8");
    const providedBuf = Buffer.from(token, "utf8");
    if (
      expectedBuf.length !== providedBuf.length ||
      !crypto.timingSafeEqual(expectedBuf, providedBuf)
    ) {
      throw new UnauthorizedException("Invalid cron authorization token.");
    }
  }

  @Get("finance-notifications")
  @Post("finance-notifications")
  async runFinanceNotifications(@Headers("authorization") authHeader?: string) {
    this.assertCronAuthorized(authHeader);
    return this.financeScheduler.runScheduledCycle();
  }

  @Get("application-retention")
  @Post("application-retention")
  async runApplicationRetention(@Headers("authorization") authHeader?: string) {
    this.assertCronAuthorized(authHeader);
    return this.retentionService.runRetentionSweep();
  }
}
