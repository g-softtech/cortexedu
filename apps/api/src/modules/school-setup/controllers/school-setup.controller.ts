import { Controller, Get, Query, Req, UseGuards } from "@nestjs/common";
import { JwtAuthGuard } from "../../identity/guards/jwt-auth.guard.js";
import { SchoolSetupService } from "../services/school-setup.service.js";

@Controller("api/v1/school-setup")
@UseGuards(JwtAuthGuard)
export class SchoolSetupController {
  constructor(private readonly service: SchoolSetupService) {}

  @Get("progress")
  async getProgress(@Req() req: any, @Query("schoolId") schoolId: string) {
    const userId = req.user?.sub || req.user?.id;
    const data = await this.service.getSchoolSetupProgress(userId, schoolId);
    return { success: true, data };
  }
}
