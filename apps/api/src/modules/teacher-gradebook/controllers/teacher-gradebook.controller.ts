import {
  Controller,
  Get,
  Post,
  Body,
  Query,
  Req,
  UseGuards,
  HttpCode,
  HttpStatus,
} from "@nestjs/common";
import { TeacherGradebookService } from "../services/teacher-gradebook.service.js";
import {
  GetGradebookMatrixQueryDto,
  SaveDraftGradebookDto,
  SubmitGradebookDto,
  GetScoreAuditHistoryDto,
  HistoricalCorrectionDto,
} from "../dto/teacher-gradebook.dto.js";
import { JwtAuthGuard } from "../../identity/guards/jwt-auth.guard.js";

@Controller("api/v1/academics/teacher-gradebook")
@UseGuards(JwtAuthGuard)
export class TeacherGradebookController {
  constructor(private readonly service: TeacherGradebookService) {}

  @Get("context-options")
  async getContextOptions(
    @Req() req: any,
    @Query("schoolId") schoolId: string,
    @Query("academicYearId") academicYearId?: string
  ) {
    const data = await this.service.getContextOptions(req.user.sub, schoolId, academicYearId);
    return { success: true, data };
  }

  @Get("matrix")
  async getMatrix(
    @Req() req: any,
    @Query() query: GetGradebookMatrixQueryDto
  ) {
    const data = await this.service.getMatrix(req.user.sub, query);
    return { success: true, data };
  }

  @Post("save-draft")
  @HttpCode(HttpStatus.OK)
  async saveDraft(
    @Req() req: any,
    @Body() dto: SaveDraftGradebookDto
  ) {
    const data = await this.service.saveDraft(req.user.sub, dto);
    return { success: true, data };
  }

  @Post("submit")
  @HttpCode(HttpStatus.OK)
  async submitGradebook(
    @Req() req: any,
    @Body() dto: SubmitGradebookDto
  ) {
    const data = await this.service.submitGradebook(req.user.sub, dto);
    return { success: true, data };
  }

  @Get("score-audit-history")
  async getScoreAuditHistory(
    @Req() req: any,
    @Query() query: GetScoreAuditHistoryDto
  ) {
    const data = await this.service.getScoreAuditHistory(req.user.sub, query);
    return { success: true, data };
  }

  @Post("historical-correction")
  @HttpCode(HttpStatus.OK)
  async historicalCorrection(
    @Req() req: any,
    @Body() dto: HistoricalCorrectionDto
  ) {
    const data = await this.service.historicalCorrection(req.user.sub, dto);
    return { success: true, data };
  }
}
