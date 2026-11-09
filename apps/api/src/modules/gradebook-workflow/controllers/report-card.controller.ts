import {
  Controller,
  Get,
  Post,
  Body,
  HttpCode,
  HttpStatus,
  Param,
  Query,
  Req,
  UseGuards,
} from "@nestjs/common";
import { JwtAuthGuard } from "../../identity/guards/jwt-auth.guard.js";
import { ReportCardService } from "../services/report-card.service.js";
import { GetStudentReportCardDto, GetCohortReportCardsDto, RepublishReportCardDto } from "../dto/report-card.dto.js";

@Controller("api/v1/academics/report-cards")
@UseGuards(JwtAuthGuard)
export class ReportCardController {
  constructor(private readonly reportCardService: ReportCardService) {}

  @Get("student/:studentId")
  async getStudentReportCard(
    @Req() req: any,
    @Param("studentId") studentId: string,
    @Query() query: GetStudentReportCardDto
  ) {
    const data = await this.reportCardService.getStudentReportCard(
      req.user,
      studentId,
      query
    );
    return { success: true, data };
  }

  @Get("cohort")
  async getCohortReportCards(
    @Req() req: any,
    @Query() query: GetCohortReportCardsDto
  ) {
    const data = await this.reportCardService.getCohortReportCards(
      req.user,
      query
    );
    return { success: true, data, count: data.length };
  }

  @Get("my-students")
  async getMyStudents(
    @Req() req: any,
    @Query("schoolId") schoolId?: string
  ) {
    const data = await this.reportCardService.getAuthorizedStudents(
      req.user,
      schoolId
    );
    return { success: true, data };
  }

  @Post("republish")
  @HttpCode(HttpStatus.OK)
  async republishReportCard(
    @Req() req: any,
    @Body() dto: RepublishReportCardDto
  ) {
    const data = await this.reportCardService.republishReportCard(req.user, dto);
    return { success: true, data };
  }
}

