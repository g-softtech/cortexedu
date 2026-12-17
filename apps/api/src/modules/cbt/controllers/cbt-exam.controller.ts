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
  BadRequestException,
} from "@nestjs/common";
import { CBTExamService } from "../services/cbt-exam.service.js";
import { CBTQuestionService } from "../services/cbt-question.service.js";
import { CBTPublicationService } from "../services/cbt-publication.service.js";
import { CBTApprovalService } from "../services/cbt-approval.service.js";
import { CreateExamDto } from "../dto/create-exam.dto.js";
import { UpdateExamDto } from "../dto/update-exam.dto.js";
import { SyncQuestionsDto } from "../dto/sync-questions.dto.js";
import { QueryExamsDto } from "../dto/query-exams.dto.js";
import {
  SubmitExamDto,
  ApproveExamDto,
  ReturnExamDto,
  QueryApprovalQueueDto,
} from "../dto/workflow-actions.dto.js";
import { SyncGradebookDto } from "../dto/sync-gradebook.dto.js";
import { JwtAuthGuard } from "../../identity/guards/jwt-auth.guard.js";

@Controller("api/v1/cbt/exams")
@UseGuards(JwtAuthGuard)
export class CBTExamController {
  constructor(
    private readonly examService: CBTExamService,
    private readonly questionService: CBTQuestionService,
    private readonly publicationService: CBTPublicationService,
    private readonly approvalService: CBTApprovalService
  ) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  async createDraftExam(@Req() req: any, @Body() dto: CreateExamDto) {
    const data = await this.examService.createDraftExam(req.user.sub, dto);
    return { success: true, data };
  }

  @Get()
  async listExams(@Req() req: any, @Query() query: QueryExamsDto) {
    if (!query.schoolId) {
      throw new BadRequestException("Query parameter 'schoolId' is required.");
    }
    const data = await this.examService.listExams(req.user.sub, query);
    return { success: true, data };
  }

  @Get("approval-queue")
  async getApprovalQueue(@Req() req: any, @Query() query: QueryApprovalQueueDto) {
    if (!query.schoolId) {
      throw new BadRequestException("Query parameter 'schoolId' is required.");
    }
    const data = await this.approvalService.getApprovalQueue(
      req.user.sub,
      query.schoolId,
      query
    );
    return { success: true, data };
  }

  @Get(":id")
  async getExamById(
    @Req() req: any,
    @Param("id") id: string,
    @Query("schoolId") schoolId: string
  ) {
    if (!schoolId) {
      throw new BadRequestException("Query parameter 'schoolId' is required.");
    }
    const data = await this.examService.getExamById(req.user.sub, schoolId, id);
    return { success: true, data };
  }

  @Get(":id/sync-status")
  async getSyncStatus(
    @Req() req: any,
    @Param("id") id: string,
    @Query("schoolId") querySchoolId?: string
  ) {
    const data = await this.examService.getSyncStatus(
      req.user.sub,
      querySchoolId,
      id
    );
    return { success: true, data };
  }

  @Get(":id/results")
  async getExamResults(
    @Req() req: any,
    @Param("id") id: string,
    @Query("schoolId") querySchoolId?: string
  ) {
    const data = await this.examService.getExamResults(
      req.user.sub,
      querySchoolId,
      id
    );
    return { success: true, data };
  }

  @Get(":id/attempts/:attemptId")
  async getAttemptInspection(
    @Req() req: any,
    @Param("id") id: string,
    @Param("attemptId") attemptId: string,
    @Query("schoolId") querySchoolId?: string
  ) {
    const data = await this.examService.getAttemptInspection(
      req.user.sub,
      querySchoolId,
      id,
      attemptId
    );
    return { success: true, data };
  }

  @Put(":id")
  async updateDraftExam(
    @Req() req: any,
    @Param("id") id: string,
    @Body() dto: UpdateExamDto
  ) {
    const data = await this.examService.updateDraftExam(req.user.sub, id, dto);
    return { success: true, data };
  }

  @Put(":id/questions")
  async syncQuestions(
    @Req() req: any,
    @Param("id") id: string,
    @Body() dto: SyncQuestionsDto
  ) {
    const data = await this.questionService.syncQuestions(req.user.sub, id, dto);
    return { success: true, data };
  }

  @Post(":id/submit")
  @HttpCode(HttpStatus.OK)
  async submitExam(
    @Req() req: any,
    @Param("id") id: string,
    @Body() dto: SubmitExamDto,
    @Query("schoolId") querySchoolId?: string
  ) {
    const schoolId = dto?.schoolId || querySchoolId;
    if (!schoolId) {
      throw new BadRequestException(
        "Parameter 'schoolId' is required in request body or query."
      );
    }
    const data = await this.approvalService.submitForApproval(
      req.user.sub,
      schoolId,
      id,
      dto
    );
    return { success: true, data };
  }

  @Post(":id/resubmit")
  @HttpCode(HttpStatus.OK)
  async resubmitExam(
    @Req() req: any,
    @Param("id") id: string,
    @Body() dto: SubmitExamDto,
    @Query("schoolId") querySchoolId?: string
  ) {
    const schoolId = dto?.schoolId || querySchoolId;
    if (!schoolId) {
      throw new BadRequestException(
        "Parameter 'schoolId' is required in request body or query."
      );
    }
    const data = await this.approvalService.submitForApproval(
      req.user.sub,
      schoolId,
      id,
      dto
    );
    return { success: true, data };
  }

  @Post(":id/approve")
  @HttpCode(HttpStatus.OK)
  async approveExam(
    @Req() req: any,
    @Param("id") id: string,
    @Body() dto: ApproveExamDto,
    @Query("schoolId") querySchoolId?: string
  ) {
    const schoolId = dto?.schoolId || querySchoolId;
    if (!schoolId) {
      throw new BadRequestException(
        "Parameter 'schoolId' is required in request body or query."
      );
    }
    const data = await this.approvalService.approveExam(
      req.user.sub,
      schoolId,
      id,
      dto
    );
    return { success: true, data };
  }

  @Post(":id/return")
  @HttpCode(HttpStatus.OK)
  async returnExam(
    @Req() req: any,
    @Param("id") id: string,
    @Body() dto: ReturnExamDto,
    @Query("schoolId") querySchoolId?: string
  ) {
    const schoolId = dto?.schoolId || querySchoolId;
    if (!schoolId) {
      throw new BadRequestException(
        "Parameter 'schoolId' is required in request body or query."
      );
    }
    const data = await this.approvalService.returnExamForCorrection(
      req.user.sub,
      schoolId,
      id,
      dto
    );
    return { success: true, data };
  }

  @Post(":id/publish")
  @HttpCode(HttpStatus.OK)
  async publishExam(
    @Req() req: any,
    @Param("id") id: string,
    @Body() body: { schoolId?: string },
    @Query("schoolId") querySchoolId?: string
  ) {
    const schoolId = body.schoolId || querySchoolId;
    if (!schoolId) {
      throw new BadRequestException(
        "Parameter 'schoolId' is required in request body or query."
      );
    }
    const data = await this.publicationService.publishExam(
      req.user.sub,
      schoolId,
      id
    );
    return { success: true, data };
  }

  @Post(":id/close")
  @HttpCode(HttpStatus.OK)
  async closeExam(
    @Req() req: any,
    @Param("id") id: string,
    @Body()
    body?: {
      schoolId?: string;
      forceClose?: boolean;
      reason?: string;
      expectedVersion?: number;
    },
    @Query("schoolId") querySchoolId?: string
  ) {
    const schoolId = body?.schoolId || querySchoolId;
    if (!schoolId) {
      throw new BadRequestException(
        "Parameter 'schoolId' is required in request body or query."
      );
    }
    const data = await this.examService.closeExam(req.user.sub, schoolId, id, {
      forceClose: body?.forceClose,
      reason: body?.reason,
      expectedVersion: body?.expectedVersion,
    });
    return { success: true, data };
  }

  @Post(":id/sync-gradebook")
  @HttpCode(HttpStatus.OK)
  async syncGradebook(
    @Req() req: any,
    @Param("id") id: string,
    @Body() body?: SyncGradebookDto,
    @Query("schoolId") querySchoolId?: string
  ) {
    const schoolId = body?.schoolId || querySchoolId;
    if (!schoolId) {
      throw new BadRequestException(
        "Parameter 'schoolId' is required in request body or query."
      );
    }
    const data = await this.examService.syncGradebook(
      req.user.sub,
      schoolId,
      id,
      body
    );
    return { success: true, data };
  }
}
