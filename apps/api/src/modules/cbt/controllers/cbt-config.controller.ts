import {
  Controller,
  Get,
  Put,
  Body,
  Param,
  Req,
  UseGuards,
  HttpCode,
  HttpStatus,
  BadRequestException,
} from "@nestjs/common";
import { JwtAuthGuard } from "../../identity/guards/jwt-auth.guard.js";
import { CBTConfigService } from "../services/cbt-config.service.js";
import { UpdateCBTPolicyDto } from "../dto/cbt-policy.dto.js";

@Controller("api/v1/cbt/schools")
@UseGuards(JwtAuthGuard)
export class CBTConfigController {
  constructor(private readonly configService: CBTConfigService) {}

  @Get(":schoolId/policy")
  @HttpCode(HttpStatus.OK)
  async getSchoolPolicy(@Req() req: any, @Param("schoolId") schoolId: string) {
    if (!schoolId) {
      throw new BadRequestException("Parameter 'schoolId' is required.");
    }
    const data = await this.configService.getSchoolPolicy(req.user.sub, schoolId);
    return { success: true, data };
  }

  @Put(":schoolId/policy")
  @HttpCode(HttpStatus.OK)
  async updateSchoolPolicy(
    @Req() req: any,
    @Param("schoolId") schoolId: string,
    @Body() dto: UpdateCBTPolicyDto
  ) {
    if (!schoolId) {
      throw new BadRequestException("Parameter 'schoolId' is required.");
    }
    const data = await this.configService.updateSchoolPolicy(req.user.sub, schoolId, dto);
    return { success: true, data };
  }
}
