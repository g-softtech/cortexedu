import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Query, Req, UseGuards } from "@nestjs/common";
import { IsNotEmpty, IsString, MaxLength, MinLength } from "class-validator";
import { JwtAuthGuard } from "../../identity/guards/jwt-auth.guard";
import { SupportAccessService } from "../../common/auth/support-access.service";

export class StartSupportAccessDto {
  @IsString()
  @IsNotEmpty()
  schoolId!: string;

  @IsString()
  @MinLength(10)
  @MaxLength(500)
  reason!: string;
}

@Controller("api/v1/platform/support-access")
@UseGuards(JwtAuthGuard)
export class SupportAccessController {
  constructor(private readonly supportAccessService: SupportAccessService) {}

  @Get("current")
  async getCurrent(@Req() req: any) {
    return this.supportAccessService.getCurrentSession(req.user?.userId || req.user?.id || req.user?.sub);
  }

  @Post("start")
  @HttpCode(HttpStatus.CREATED)
  async start(@Req() req: any, @Body() body: StartSupportAccessDto) {
    return this.supportAccessService.startSession({
      operatorUserId: req.user?.userId || req.user?.id || req.user?.sub,
      schoolId: body?.schoolId,
      reason: body?.reason,
      ipAddress: req.ip,
      userAgent: req.headers?.["user-agent"],
    });
  }

  @Post("end")
  @HttpCode(HttpStatus.OK)
  async end(@Req() req: any) {
    return this.supportAccessService.endSession(
      req.user?.userId || req.user?.id || req.user?.sub,
      req.ip,
      req.headers?.["user-agent"],
    );
  }

  @Post(":id/revoke")
  @HttpCode(HttpStatus.OK)
  async revoke(@Req() req: any, @Param("id") id: string) {
    return this.supportAccessService.revokeSession(
      id,
      req.user?.userId || req.user?.id || req.user?.sub,
      req.ip,
      req.headers?.["user-agent"],
    );
  }

  @Get("audits")
  async listAudits(@Req() req: any, @Query("limit") limit?: string) {
    const parsed = limit ? parseInt(limit, 10) : 50;
    return this.supportAccessService.listAudits(
      req.user?.userId || req.user?.id || req.user?.sub,
      Number.isFinite(parsed) ? parsed : 50,
    );
  }
}
