import { Body, Controller, Get, Post, Query, Req, UseGuards } from "@nestjs/common";
import { IsArray, IsNotEmpty, IsString } from "class-validator";
import { JwtAuthGuard } from "../guards/jwt-auth.guard.js";
import { RoleProvisioningService } from "../services/role-provisioning.service.js";

export class ProvisionOperationalRolesDto {
  @IsArray()
  @IsString({ each: true })
  @IsNotEmpty({ each: true })
  roleCodes!: string[];
}

@Controller("api/v1/identity/roles")
@UseGuards(JwtAuthGuard)
export class RolesController {
  constructor(private readonly roleProvisioningService: RoleProvisioningService) {}

  @Get("operational")
  async getOperationalRoles(@Req() req: any, @Query("schoolId") schoolId: string) {
    const actorUserId = req.user?.sub || req.user?.userId || req.user?.id;
    const data = await this.roleProvisioningService.getOperationalRoleStatus(
      actorUserId,
      schoolId
    );
    return { success: true, data };
  }

  @Post("provision")
  async provisionOperationalRoles(
    @Req() req: any,
    @Query("schoolId") schoolId: string,
    @Body() dto: ProvisionOperationalRolesDto
  ) {
    const actorUserId = req.user?.sub || req.user?.userId || req.user?.id;
    const data = await this.roleProvisioningService.provisionOperationalRoles(
      actorUserId,
      schoolId,
      dto.roleCodes,
      {
        ip: req.ip || req.headers["x-forwarded-for"],
        userAgent: req.headers["user-agent"],
      }
    );
    return { success: true, data };
  }
}
