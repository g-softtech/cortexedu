import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Body,
  Param,
  Query,
  UseGuards,
  Headers,
  BadRequestException,
} from "@nestjs/common";
import { HomeworkService } from "../services/homework.service.js";
import {
  CreateHomeworkDto,
  UpdateHomeworkDto,
  ReturnHomeworkDto,
  CreateSubmissionDto,
  GradeSubmissionDto,
  UpdateSchoolPolicyDto,
  QueryHomeworkDto,
  UploadAttachmentDto,
} from "../dto/homework.dto.js";

@Controller("api/v1/homework")
export class HomeworkController {
  constructor(private readonly service: HomeworkService) {}

  private extractAuth(headers: Record<string, string | undefined>) {
    const userId = headers["x-user-id"];
    const schoolId = headers["x-school-id"];
    if (!userId || !schoolId) {
      throw new BadRequestException("x-user-id and x-school-id headers are required.");
    }
    return { userId, schoolId };
  }

  // -------------------------------------------------------------
  // SCHOOL POLICY
  // -------------------------------------------------------------
  @Get("policy")
  async getPolicy(@Headers() headers: Record<string, string | undefined>) {
    const { userId, schoolId } = this.extractAuth(headers);
    return this.service.getSchoolPolicy(userId, schoolId);
  }

  @Put("policy")
  async updatePolicy(
    @Headers() headers: Record<string, string | undefined>,
    @Body() dto: UpdateSchoolPolicyDto
  ) {
    const { userId, schoolId } = this.extractAuth(headers);
    return this.service.updateSchoolPolicy(userId, schoolId, dto);
  }

  // -------------------------------------------------------------
  // TEACHER AUTHORING
  // -------------------------------------------------------------
  @Get()
  async getTeacherHomework(
    @Headers() headers: Record<string, string | undefined>,
    @Query() query: QueryHomeworkDto
  ) {
    const { userId, schoolId } = this.extractAuth(headers);
    return this.service.getTeacherHomeworkList(userId, schoolId, query);
  }

  @Post()
  async createHomework(
    @Headers() headers: Record<string, string | undefined>,
    @Body() dto: CreateHomeworkDto
  ) {
    const { userId, schoolId } = this.extractAuth(headers);
    return this.service.createHomework(userId, schoolId, dto);
  }

  @Get(":id")
  async getHomeworkDetail(
    @Headers() headers: Record<string, string | undefined>,
    @Param("id") id: string
  ) {
    const { userId, schoolId } = this.extractAuth(headers);
    return this.service.getHomeworkDetail(userId, schoolId, id);
  }

  @Put(":id")
  async updateHomework(
    @Headers() headers: Record<string, string | undefined>,
    @Param("id") id: string,
    @Body() dto: UpdateHomeworkDto
  ) {
    const { userId, schoolId } = this.extractAuth(headers);
    return this.service.updateHomework(userId, schoolId, id, dto);
  }

  @Post(":id/publish")
  async publishHomework(
    @Headers() headers: Record<string, string | undefined>,
    @Param("id") id: string
  ) {
    const { userId, schoolId } = this.extractAuth(headers);
    return this.service.publishOrSubmitHomework(userId, schoolId, id);
  }

  @Post(":id/close")
  async closeHomework(
    @Headers() headers: Record<string, string | undefined>,
    @Param("id") id: string
  ) {
    const { userId, schoolId } = this.extractAuth(headers);
    return this.service.closeHomework(userId, schoolId, id);
  }

  // -------------------------------------------------------------
  // ADMINISTRATOR APPROVAL QUEUE
  // -------------------------------------------------------------
  @Get("admin/approvals")
  async getApprovalQueue(@Headers() headers: Record<string, string | undefined>) {
    const { userId, schoolId } = this.extractAuth(headers);
    return this.service.getApprovalQueue(userId, schoolId);
  }

  @Post(":id/approve")
  async approveHomework(
    @Headers() headers: Record<string, string | undefined>,
    @Param("id") id: string
  ) {
    const { userId, schoolId } = this.extractAuth(headers);
    return this.service.approveHomework(userId, schoolId, id);
  }

  @Post(":id/return")
  async returnHomework(
    @Headers() headers: Record<string, string | undefined>,
    @Param("id") id: string,
    @Body() dto: ReturnHomeworkDto
  ) {
    const { userId, schoolId } = this.extractAuth(headers);
    return this.service.returnHomeworkForCorrection(userId, schoolId, id, dto);
  }

  // -------------------------------------------------------------
  // STUDENT WORKSPACE
  // -------------------------------------------------------------
  @Get("student/my-homework")
  async getStudentHomework(@Headers() headers: Record<string, string | undefined>) {
    const { userId, schoolId } = this.extractAuth(headers);
    return this.service.getStudentHomeworkList(userId, schoolId);
  }

  @Post(":id/submit")
  async submitHomework(
    @Headers() headers: Record<string, string | undefined>,
    @Param("id") id: string,
    @Body() dto: CreateSubmissionDto
  ) {
    const { userId, schoolId } = this.extractAuth(headers);
    return this.service.submitHomework(userId, schoolId, id, dto);
  }

  // -------------------------------------------------------------
  // GUARDIAN WARD WORKSPACE
  // -------------------------------------------------------------
  @Get("guardian/ward/:wardId")
  async getGuardianWardHomework(
    @Headers() headers: Record<string, string | undefined>,
    @Param("wardId") wardId: string
  ) {
    const { userId, schoolId } = this.extractAuth(headers);
    return this.service.getGuardianWardHomework(userId, schoolId, wardId);
  }

  // -------------------------------------------------------------
  // GRADING CONSOLE
  // -------------------------------------------------------------
  @Get(":id/submissions")
  async getSubmissions(
    @Headers() headers: Record<string, string | undefined>,
    @Param("id") id: string
  ) {
    const { userId, schoolId } = this.extractAuth(headers);
    return this.service.getAssignmentSubmissions(userId, schoolId, id);
  }

  @Post("submissions/:submissionId/grade")
  async gradeSubmission(
    @Headers() headers: Record<string, string | undefined>,
    @Param("submissionId") submissionId: string,
    @Body() dto: GradeSubmissionDto
  ) {
    const { userId, schoolId } = this.extractAuth(headers);
    return this.service.gradeSubmission(userId, schoolId, submissionId, dto);
  }

  // -------------------------------------------------------------
  // ATTACHMENTS
  // -------------------------------------------------------------
  @Post(":id/attachments")
  async addAttachment(
    @Headers() headers: Record<string, string | undefined>,
    @Param("id") id: string,
    @Body() dto: UploadAttachmentDto
  ) {
    const { userId, schoolId } = this.extractAuth(headers);
    return this.service.addAttachment(userId, schoolId, id, dto);
  }

  @Delete("attachments/:attachmentId")
  async removeAttachment(
    @Headers() headers: Record<string, string | undefined>,
    @Param("attachmentId") attachmentId: string
  ) {
    const { userId, schoolId } = this.extractAuth(headers);
    return this.service.removeAttachment(userId, schoolId, attachmentId);
  }
}
