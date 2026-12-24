import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpException,
  HttpStatus,
  Param,
  Patch,
  Post,
  Req,
  Res,
  UseGuards,
} from "@nestjs/common";
import { Response } from "express";
import { JwtAuthGuard } from "../../identity/guards/jwt-auth.guard.js";
import { PlatformSchoolsService } from "../services/platform-schools.service.js";
import {
  ActivateSchoolAdminInvitationDto,
  ProvisionSchoolDto,
  ProvisionSchoolInTenantDto,
  RenameTenantDto,
  VerifySchoolAdminInvitationDto,
} from "../dto/platform-schools.dto.js";

export const rateLimitMap = new Map<string, { count: number; expiresAt: number }>();
const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS_PER_WINDOW = 10;
export const MAX_RATE_LIMIT_ENTRIES = 1000;

export function checkRateLimit(key: string) {
  const now = Date.now();
  if (rateLimitMap.size > MAX_RATE_LIMIT_ENTRIES) {
    for (const [k, entry] of rateLimitMap.entries()) {
      if (entry.expiresAt < now) {
        rateLimitMap.delete(k);
      }
    }
  }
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

@Controller("api/v1/platform/schools")
export class PlatformSchoolsController {
  constructor(private readonly service: PlatformSchoolsService) {}

  @Get()
  @UseGuards(JwtAuthGuard)
  async listSchools(@Req() req: any) {
    const userId = req.user?.sub || req.user?.id;
    const data = await this.service.listSchools(userId);
    return { success: true, data };
  }

  @Post()
  @UseGuards(JwtAuthGuard)
  @HttpCode(201)
  @Header("Cache-Control", "no-store")
  async provisionSchool(@Req() req: any, @Body() dto: ProvisionSchoolDto) {
    const userId = req.user?.sub || req.user?.id;
    const data = await this.service.provisionSchool(userId, dto, {
      ip: req.ip || req.connection?.remoteAddress,
      userAgent: req.headers?.["user-agent"],
    });
    return { success: true, data };
  }

  @Patch("tenants/:tenantId")
  @UseGuards(JwtAuthGuard)
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  async renameTenant(
    @Req() req: any,
    @Param("tenantId") tenantId: string,
    @Body() dto: RenameTenantDto
  ) {
    const userId = req.user?.sub || req.user?.id;
    const data = await this.service.renameTenant(userId, tenantId, dto, {
      ip: req.ip || req.connection?.remoteAddress,
      userAgent: req.headers?.["user-agent"],
    });
    return { success: true, data };
  }

  @Post("tenants/:tenantId/schools")
  @UseGuards(JwtAuthGuard)
  @HttpCode(201)
  @Header("Cache-Control", "no-store")
  async provisionSchoolInTenant(
    @Req() req: any,
    @Param("tenantId") tenantId: string,
    @Body() dto: ProvisionSchoolInTenantDto
  ) {
    const userId = req.user?.sub || req.user?.id;
    const data = await this.service.provisionSchoolInTenant(userId, tenantId, dto, {
      ip: req.ip || req.connection?.remoteAddress,
      userAgent: req.headers?.["user-agent"],
    });
    return { success: true, data };
  }

  @Post(":schoolId/admin-invitation/resend")
  @UseGuards(JwtAuthGuard)
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  async resendAdminInvitation(@Req() req: any, @Param("schoolId") schoolId: string) {
    const userId = req.user?.sub || req.user?.id;
    const data = await this.service.resendAdminInvitation(userId, schoolId, {
      ip: req.ip || req.connection?.remoteAddress,
      userAgent: req.headers?.["user-agent"],
    });
    return { success: true, data };
  }

  @Post("invitations/verify")
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  async verifyInvitation(
    @Req() req: any,
    @Res({ passthrough: true }) res: Response,
    @Body() dto: VerifySchoolAdminInvitationDto
  ) {
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, private");
    const clientIp = req.ip || req.connection?.remoteAddress || "unknown";
    checkRateLimit(`platform-admin-verify:${clientIp}`);

    const data = await this.service.verifySchoolAdminInvitation(dto);
    return { success: true, data };
  }

  @Post("invitations/activate")
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  async activateInvitation(
    @Req() req: any,
    @Res({ passthrough: true }) res: Response,
    @Body() dto: ActivateSchoolAdminInvitationDto
  ) {
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, private");
    const clientIp = req.ip || req.connection?.remoteAddress || "unknown";
    checkRateLimit(`platform-admin-activate:${clientIp}`);

    const data = await this.service.activateSchoolAdminInvitation(dto, {
      ip: clientIp,
      userAgent: req.headers?.["user-agent"],
    });
    return { success: true, data };
  }
}
