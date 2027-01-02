import {
  Controller,
  Headers,
  Post,
  UnauthorizedException,
} from "@nestjs/common";
import { timingSafeEqual } from "crypto";
import { AdmissionsNotificationsService } from "../services/admissions-notifications.service.js";

@Controller("api/v1/internal/admissions/notifications")
export class InternalAdmissionsNotificationsController {
  constructor(
    private readonly notificationsService: AdmissionsNotificationsService
  ) {}

  @Post("process")
  async processNotifications(@Headers("authorization") authHeader?: string) {
    const expectedSecret = process.env.CRON_SECRET;
    if (!expectedSecret || !authHeader || !authHeader.startsWith("Bearer ")) {
      throw new UnauthorizedException("Unauthorized.");
    }

    const provided = Buffer.from(authHeader.slice("Bearer ".length));
    const expected = Buffer.from(expectedSecret);
    if (provided.length !== expected.length || !timingSafeEqual(provided, expected)) {
      throw new UnauthorizedException("Unauthorized.");
    }

    const result = await this.notificationsService.processPendingNotifications(25);
    return {
      success: true,
      data: {
        processed: result.processed,
        sent: result.sent,
        failed: result.failed,
      },
    };
  }
}
