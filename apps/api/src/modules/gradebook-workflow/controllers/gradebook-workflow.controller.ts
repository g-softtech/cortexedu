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
import { GradebookWorkflowService } from "../services/gradebook-workflow.service.js";
import {
  WorkflowActionDto,
  RejectGradebookDto,
  ReopenGradebookDto,
  QuerySubmissionsDto,
} from "../dto/workflow-action.dto.js";
import { JwtAuthGuard } from "../../identity/guards/jwt-auth.guard.js";

@Controller("api/v1/academics/gradebook-workflow")
@UseGuards(JwtAuthGuard)
export class GradebookWorkflowController {
  constructor(private readonly service: GradebookWorkflowService) {}

  @Get("submissions")
  async getSubmissions(@Req() req: any, @Query() query: QuerySubmissionsDto) {
    const data = await this.service.getSubmissions(req.user.sub, query);
    return { success: true, data };
  }

  @Get("submissions/:id")
  async getSubmissionById(
    @Req() req: any,
    @Param("id") id: string,
    @Query("schoolId") schoolId: string
  ) {
    const data = await this.service.getSubmissionById(req.user.sub, schoolId, id);
    return { success: true, data };
  }

  @Post("submissions/:id/approve")
  @HttpCode(HttpStatus.OK)
  async approveSubmission(
    @Req() req: any,
    @Param("id") id: string,
    @Body() dto: WorkflowActionDto
  ) {
    const data = await this.service.approveSubmission(req.user.sub, dto.schoolId, id);
    return { success: true, data };
  }

  @Post("submissions/:id/reject")
  @HttpCode(HttpStatus.OK)
  async rejectSubmission(
    @Req() req: any,
    @Param("id") id: string,
    @Body() dto: RejectGradebookDto
  ) {
    const data = await this.service.rejectSubmission(req.user.sub, dto.schoolId, id, dto);
    return { success: true, data };
  }

  @Post("submissions/:id/publish")
  @HttpCode(HttpStatus.OK)
  async publishSubmission(
    @Req() req: any,
    @Param("id") id: string,
    @Body() dto: WorkflowActionDto
  ) {
    const data = await this.service.publishSubmission(req.user.sub, dto.schoolId, id);
    return { success: true, data };
  }

  @Post("submissions/:id/reopen")
  @HttpCode(HttpStatus.OK)
  async reopenSubmission(
    @Req() req: any,
    @Param("id") id: string,
    @Body() dto: ReopenGradebookDto
  ) {
    const data = await this.service.reopenSubmission(req.user.sub, dto.schoolId, id, dto);
    return { success: true, data };
  }
}

@Controller("api/v1/academics/results")
@UseGuards(JwtAuthGuard)
export class StudentResultsVisibilityController {
  constructor(private readonly service: GradebookWorkflowService) {}

  @Get("student/:studentId")
  async getStudentResults(
    @Req() req: any,
    @Param("studentId") studentId: string,
    @Query("schoolId") schoolId: string,
    @Query("academicYearId") academicYearId?: string,
    @Query("termId") termId?: string
  ) {
    const data = await this.service.getStudentPublishedResults({
      tenantId: req.user.tenantId,
      schoolId,
      studentId,
      academicYearId,
      termId,
    });
    return { success: true, data };
  }
}
