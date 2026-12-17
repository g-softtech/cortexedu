import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Param,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
} from "@nestjs/common";
import { Response } from "express";
import { JwtAuthGuard } from "../../identity/guards/jwt-auth.guard.js";
import {
  checkApplicationRateLimit,
  extractTrustedClientIp,
  SchoolApplicationsService,
} from "../services/school-applications.service.js";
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

@Controller("api/v1/public/school-applications")
export class PublicSchoolApplicationsController {
  constructor(private readonly service: SchoolApplicationsService) {}

  @Post()
  @HttpCode(201)
  @Header("Cache-Control", "no-store")
  async submit(
    @Req() req: any,
    @Res({ passthrough: true }) res: Response,
    @Body() dto: SubmitSchoolApplicationDto
  ) {
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, private");
    const ip = extractTrustedClientIp(req);
    checkApplicationRateLimit(`school-app-submit:${ip}`, 5);
    const data = await this.service.submitApplication(dto, {
      ip,
      userAgent: req.headers?.["user-agent"],
    });
    return { success: true, data };
  }

  @Post("status")
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  async lookupStatus(
    @Req() req: any,
    @Res({ passthrough: true }) res: Response,
    @Body() dto: LookupApplicationStatusDto
  ) {
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, private");
    const ip = extractTrustedClientIp(req);
    checkApplicationRateLimit(`school-app-status:${ip}`, 10);
    const data = await this.service.lookupStatus(dto);
    return { success: true, data };
  }

  @Post("respond")
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  async respond(
    @Req() req: any,
    @Res({ passthrough: true }) res: Response,
    @Body() dto: RespondToApplicationDto
  ) {
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, private");
    const ip = extractTrustedClientIp(req);
    checkApplicationRateLimit(`school-app-respond:${ip}`, 10);
    const data = await this.service.respondToInfoRequest(dto, {
      ip,
      userAgent: req.headers?.["user-agent"],
    });
    return { success: true, data };
  }

  @Post("withdraw")
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  async withdraw(
    @Req() req: any,
    @Res({ passthrough: true }) res: Response,
    @Body() dto: WithdrawApplicationDto
  ) {
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, private");
    const ip = extractTrustedClientIp(req);
    checkApplicationRateLimit(`school-app-withdraw:${ip}`, 10);
    const data = await this.service.withdrawApplication(dto, {
      ip,
      userAgent: req.headers?.["user-agent"],
    });
    return { success: true, data };
  }
}

@Controller("api/v1/platform/school-applications")
@UseGuards(JwtAuthGuard)
export class PlatformSchoolApplicationsController {
  constructor(private readonly service: SchoolApplicationsService) {}

  @Get()
  async list(@Req() req: any, @Query("status") status?: string) {
    const userId = req.user?.sub || req.user?.id;
    const data = await this.service.listApplications(userId, status);
    return { success: true, data };
  }

  @Get(":id")
  async getOne(@Req() req: any, @Param("id") id: string) {
    const userId = req.user?.sub || req.user?.id;
    const data = await this.service.getApplicationDetail(userId, id);
    return { success: true, data };
  }

  @Post(":id/request-info")
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  async requestInfo(
    @Req() req: any,
    @Param("id") id: string,
    @Body() dto: RequestApplicationInfoDto
  ) {
    const userId = req.user?.sub || req.user?.id;
    const data = await this.service.requestInfo(userId, id, dto, {
      ip: extractTrustedClientIp(req),
      userAgent: req.headers?.["user-agent"],
    });
    return { success: true, data };
  }

  @Post(":id/status-token/reissue")
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  async reissueStatusToken(
    @Req() req: any,
    @Param("id") id: string,
    @Body() dto: ReissueStatusTokenDto
  ) {
    const userId = req.user?.sub || req.user?.id;
    const data = await this.service.reissueStatusToken(userId, id, dto, {
      ip: extractTrustedClientIp(req),
      userAgent: req.headers?.["user-agent"],
    });
    return { success: true, data };
  }

  @Post(":id/reject")
  @HttpCode(200)
  async reject(
    @Req() req: any,
    @Param("id") id: string,
    @Body() dto: RejectApplicationDto
  ) {
    const userId = req.user?.sub || req.user?.id;
    const data = await this.service.rejectApplication(userId, id, dto, {
      ip: extractTrustedClientIp(req),
      userAgent: req.headers?.["user-agent"],
    });
    return { success: true, data };
  }

  @Post(":id/approve")
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  async approve(
    @Req() req: any,
    @Param("id") id: string,
    @Body() dto: ApproveApplicationDto
  ) {
    const userId = req.user?.sub || req.user?.id;
    const data = await this.service.approveApplication(userId, id, dto, {
      ip: extractTrustedClientIp(req),
      userAgent: req.headers?.["user-agent"],
    });
    return { success: true, data };
  }

  @Post(":id/invitation/reissue")
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  async reissueInvitation(@Req() req: any, @Param("id") id: string) {
    const userId = req.user?.sub || req.user?.id;
    const data = await this.service.reissueApprovedInvitation(userId, id, {
      ip: extractTrustedClientIp(req),
      userAgent: req.headers?.["user-agent"],
    });
    return { success: true, data };
  }
}
