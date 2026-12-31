import { Body, Controller, Get, Param, Post } from "@nestjs/common";
import { AdmissionsService } from "../services/admissions.service.js";
import { SubmitPublicApplicationDto } from "../dto/admissions.dto.js";

@Controller("api/v1/public/admissions")
export class PublicAdmissionsController {
  constructor(private readonly service: AdmissionsService) {}

  @Get("forms/:publicToken")
  async getPublicForm(@Param("publicToken") publicToken: string) {
    const data = await this.service.getPublicForm(publicToken);
    return { success: true, data };
  }

  @Post("applications/:publicToken")
  async submitApplication(
    @Param("publicToken") publicToken: string,
    @Body() dto: SubmitPublicApplicationDto
  ) {
    const data = await this.service.submitPublicApplication(publicToken, dto);
    return { success: true, data };
  }

  @Get("tracking/:trackingToken")
  async trackApplication(@Param("trackingToken") trackingToken: string) {
    const data = await this.service.trackByToken(trackingToken);
    return { success: true, data };
  }
}
