import {
  Controller,
  Post,
  Body,
  Req,
  Res,
  HttpCode,
  HttpStatus,
  HttpException,
  Header,
} from "@nestjs/common";
import { Response } from "express";
import { StaffService } from "../services/staff.service.js";
import {
  VerifyStaffInvitationDto,
  ActivateStaffInvitationDto,
} from "../dto/staff.dto.js";

// In-memory sliding-window rate limiter for staff activation endpoints
const rateLimitMap = new Map<string, { count: number; expiresAt: number }>();
const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000; // 15 minutes
const MAX_ATTEMPTS_PER_WINDOW = 10;

function checkRateLimit(key: string) {
  const now = Date.now();
  const record = rateLimitMap.get(key);

  if (!record || record.expiresAt < now) {
    rateLimitMap.set(key, { count: 1, expiresAt: now + RATE_LIMIT_WINDOW_MS });
    return;
  }

  if (record.count >= MAX_ATTEMPTS_PER_WINDOW) {
    throw new HttpException(
      "Too many activation attempts. Please wait 15 minutes before retrying.",
      HttpStatus.TOO_MANY_REQUESTS
    );
  }

  record.count += 1;
}

@Controller("api/v1/staff/invitations")
export class StaffActivationController {
  constructor(private readonly staffService: StaffService) {}

  @Post("verify")
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  async verifyInvitation(
    @Req() req: any,
    @Res({ passthrough: true }) res: Response,
    @Body() dto: VerifyStaffInvitationDto,
  ) {
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, private");
    const clientIp = req.ip || req.connection?.remoteAddress || "unknown";
    checkRateLimit(`verify:${clientIp}`);

    const data = await this.staffService.verifyStaffInvitation(dto);
    return { success: true, data };
  }

  @Post("activate")
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  async activateInvitation(
    @Req() req: any,
    @Res({ passthrough: true }) res: Response,
    @Body() dto: ActivateStaffInvitationDto,
  ) {
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, private");
    const clientIp = req.ip || req.connection?.remoteAddress || "unknown";
    checkRateLimit(`activate:${clientIp}`);

    const data = await this.staffService.activateStaffInvitation(dto, {
      ip: clientIp,
      userAgent: req.headers?.["user-agent"],
    });
    return { success: true, data };
  }
}
