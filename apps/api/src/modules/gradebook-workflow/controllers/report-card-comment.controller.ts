import {
  Controller,
  Get,
  Post,
  Put,
  Body,
  Param,
  Query,
  Req,
  UseGuards,
  HttpCode,
  HttpStatus,
} from "@nestjs/common";
import { JwtAuthGuard } from "../../identity/guards/jwt-auth.guard.js";
import { IndividualizedCommentsService } from "../services/individualized-comments.service.js";
import {
  GenerateReportCardCommentsDto,
  UpdateReportCardCommentDto,
  QueryReportCardCommentsDto,
} from "../dto/report-card-comment.dto.js";

@Controller("api/v1/academics/report-cards/comments")
@UseGuards(JwtAuthGuard)
export class ReportCardCommentController {
  constructor(private readonly commentsService: IndividualizedCommentsService) {}

  /**
   * Deterministically generate individualized comments for a student or cohort.
   */
  @Post("generate")
  @HttpCode(HttpStatus.OK)
  async generateComments(
    @Req() req: any,
    @Body() dto: GenerateReportCardCommentsDto
  ) {
    const data = await this.commentsService.generateComments(req.user, dto);
    return {
      success: true,
      message: `Successfully evaluated performance and generated comments for ${data.length} student(s).`,
      data,
      count: data.length,
    };
  }

  /**
   * Retrieve individualized comment for a single student.
   */
  @Get("student/:studentId")
  async getStudentComment(
    @Req() req: any,
    @Param("studentId") studentId: string,
    @Query("schoolId") schoolId: string,
    @Query("academicYearId") academicYearId: string,
    @Query("termId") termId: string
  ) {
    const data = await this.commentsService.getStudentComment(
      req.user,
      schoolId,
      studentId,
      academicYearId,
      termId
    );
    return { success: true, data };
  }

  /**
   * Query comments for a cohort for teacher/admin review and editing.
   */
  @Get("cohort")
  async getCohortComments(
    @Req() req: any,
    @Query() query: QueryReportCardCommentsDto
  ) {
    const data = await this.commentsService.getCohortComments(req.user, query);
    return { success: true, data, count: data.length };
  }

  /**
   * Edit comment narrative (Teacher or Admin review workflow).
   */
  @Put(":id")
  async updateComment(
    @Req() req: any,
    @Param("id") commentId: string,
    @Query("schoolId") schoolId: string,
    @Body() dto: UpdateReportCardCommentDto
  ) {
    const data = await this.commentsService.updateComment(
      req.user,
      commentId,
      schoolId,
      dto
    );
    return {
      success: true,
      message: "Comment successfully updated.",
      data,
    };
  }

  /**
   * Formally approve comment (School Admin or higher).
   */
  @Post(":id/approve")
  @HttpCode(HttpStatus.OK)
  async approveComment(
    @Req() req: any,
    @Param("id") commentId: string,
    @Query("schoolId") schoolId: string
  ) {
    const data = await this.commentsService.approveComment(
      req.user,
      commentId,
      schoolId
    );
    return {
      success: true,
      message: "Comment formally approved for publication.",
      data,
    };
  }
}
