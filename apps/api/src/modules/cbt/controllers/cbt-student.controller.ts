import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Query,
  Req,
  UseGuards,
  HttpCode,
  HttpStatus,
} from "@nestjs/common";
import { CBTCandidateAuthGuard } from "../guards/cbt-candidate-auth.guard.js";
import { CBTAttemptService } from "../services/cbt-attempt.service.js";
import { StartAttemptDto } from "../dto/start-attempt.dto.js";
import { SaveAnswerDto } from "../dto/save-answer.dto.js";

@Controller("api/v1/cbt/student")
@UseGuards(CBTCandidateAuthGuard)
export class CBTStudentController {
  constructor(private readonly attemptService: CBTAttemptService) {}

  /**
   * Start a new examination attempt or resume existing active attempt.
   */
  @Post("attempts/start")
  @HttpCode(HttpStatus.OK)
  async startAttempt(@Req() req: any, @Body() dto: StartAttemptDto) {
    const data = await this.attemptService.startAttempt(req.user, dto);
    return { success: true, data };
  }

  /**
   * Retrieve active attempt session, presentation questions, and saved answers.
   */
  @Get("attempts/:id")
  async getAttemptSession(
    @Req() req: any,
    @Param("id") attemptId: string,
    @Query("schoolId") schoolId: string
  ) {
    const data = await this.attemptService.getAttemptSession(
      req.user,
      schoolId,
      attemptId
    );
    return { success: true, data };
  }

  /**
   * Autosave an objective answer with database-enforced optimistic concurrency (CAS).
   */
  @Post("attempts/:id/save-answer")
  @HttpCode(HttpStatus.OK)
  async saveAnswer(
    @Req() req: any,
    @Param("id") attemptId: string,
    @Body() dto: SaveAnswerDto
  ) {
    const data = await this.attemptService.saveAnswer(
      req.user,
      attemptId,
      dto
    );
    return { success: true, data };
  }

  /**
   * Submit examination attempt and trigger atomic objective auto-grading.
   */
  @Post("attempts/:id/submit")
  @HttpCode(HttpStatus.OK)
  async submitAttempt(
    @Req() req: any,
    @Param("id") attemptId: string,
    @Body("schoolId") schoolId: string
  ) {
    const data = await this.attemptService.submitAttempt(
      req.user,
      schoolId,
      attemptId
    );
    return { success: true, data };
  }

  /**
   * Retrieve student examination result with privacy protection.
   */
  @Get("attempts/:id/result")
  async getAttemptResult(
    @Req() req: any,
    @Param("id") attemptId: string,
    @Query("schoolId") schoolId: string
  ) {
    const data = await this.attemptService.getAttemptResult(
      req.user,
      schoolId,
      attemptId
    );
    return { success: true, data };
  }
}
