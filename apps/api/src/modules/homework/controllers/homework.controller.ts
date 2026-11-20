import {
  Controller,
  Get,
  Post,
  Put,
  Patch,
  Delete,
  Body,
  Param,
  Query,
  Headers,
  BadRequestException,
  Res,
} from "@nestjs/common";
import { Response } from "express";
import { HomeworkService } from "../services/homework.service.js";
import {
  CreateHomeworkDto,
  UpdateHomeworkDto,
  ReturnHomeworkDto,
  CreateSubmissionDto,
  GradeSubmissionDto,
  RequestResubmissionDto,
  UpdateSchoolPolicyDto,
  QueryHomeworkDto,
  UploadAttachmentDto,
  UploadAttachmentBinaryDto,
} from "../dto/homework.dto.js";

@Controller("api/v1/homework")
export class HomeworkController {
  constructor(private readonly service: HomeworkService) {}

  private async extractAuth(
    headers: Record<string, string | undefined>,
    querySchoolId?: string
  ) {
    let userId = headers["x-user-id"] || headers["user-id"];
    let schoolId = querySchoolId || headers["x-school-id"] || headers["school-id"];

    const authHeader = headers["authorization"] || headers["Authorization"];
    if (!userId && authHeader && authHeader.startsWith("Bearer ")) {
      try {
        const token = authHeader.substring(7);
        const parts = token.split(".");
        if (parts.length === 3) {
          const payload = JSON.parse(Buffer.from(parts[1], "base64").toString("utf8"));
          userId = payload.sub || payload.userId || payload.id;
          if (!schoolId && payload.schoolId) {
            schoolId = payload.schoolId;
          }
        }
      } catch {
        // ignore
      }
    }

    if (!schoolId && userId) {
      const student = await this.service.findStudentSchool(userId);
      if (student) {
        schoolId = student.schoolId;
      } else {
        const guardian = await this.service.findGuardianSchool(userId);
        if (guardian) schoolId = guardian.schoolId;
      }
    }

    if (!userId || !schoolId) {
      throw new BadRequestException("x-user-id and x-school-id headers are required.");
    }
    return { userId, schoolId };
  }

  // -------------------------------------------------------------
  // SCHOOL POLICY
  // -------------------------------------------------------------
  @Get("policy")
  async getPolicy(
    @Headers() headers: Record<string, string | undefined>,
    @Query("schoolId") schoolId?: string
  ) {
    const auth = await this.extractAuth(headers, schoolId);
    return this.service.getSchoolPolicy(auth.userId, auth.schoolId);
  }

  @Get("school-policy")
  async getSchoolPolicy(
    @Headers() headers: Record<string, string | undefined>,
    @Query("schoolId") schoolId?: string
  ) {
    const auth = await this.extractAuth(headers, schoolId);
    return this.service.getSchoolPolicy(auth.userId, auth.schoolId);
  }

  @Put("policy")
  async updatePolicy(
    @Headers() headers: Record<string, string | undefined>,
    @Body() dto: UpdateSchoolPolicyDto,
    @Query("schoolId") schoolId?: string
  ) {
    const auth = await this.extractAuth(headers, schoolId);
    return this.service.updateSchoolPolicy(auth.userId, auth.schoolId, dto);
  }

  @Patch("policy")
  async updatePolicyPatch(
    @Headers() headers: Record<string, string | undefined>,
    @Body() dto: UpdateSchoolPolicyDto,
    @Query("schoolId") schoolId?: string
  ) {
    const auth = await this.extractAuth(headers, schoolId);
    return this.service.updateSchoolPolicy(auth.userId, auth.schoolId, dto);
  }

  @Put("school-policy")
  async updateSchoolPolicy(
    @Headers() headers: Record<string, string | undefined>,
    @Body() dto: UpdateSchoolPolicyDto,
    @Query("schoolId") schoolId?: string
  ) {
    const auth = await this.extractAuth(headers, schoolId);
    return this.service.updateSchoolPolicy(auth.userId, auth.schoolId, dto);
  }

  @Patch("school-policy")
  async updateSchoolPolicyPatch(
    @Headers() headers: Record<string, string | undefined>,
    @Body() dto: UpdateSchoolPolicyDto,
    @Query("schoolId") schoolId?: string
  ) {
    const auth = await this.extractAuth(headers, schoolId);
    return this.service.updateSchoolPolicy(auth.userId, auth.schoolId, dto);
  }

  // -------------------------------------------------------------
  // TEACHER AUTHORING
  // -------------------------------------------------------------
  @Get()
  async getTeacherHomework(
    @Headers() headers: Record<string, string | undefined>,
    @Query() query: QueryHomeworkDto
  ) {
    const auth = await this.extractAuth(headers, query.schoolId);
    return this.service.getTeacherHomeworkList(auth.userId, auth.schoolId, query);
  }

  @Post()
  async createHomework(
    @Headers() headers: Record<string, string | undefined>,
    @Body() dto: CreateHomeworkDto,
    @Query("schoolId") schoolId?: string
  ) {
    const auth = await this.extractAuth(headers, schoolId);
    return this.service.createHomework(auth.userId, auth.schoolId, dto);
  }

  @Get(":id")
  async getHomeworkDetail(
    @Headers() headers: Record<string, string | undefined>,
    @Param("id") id: string,
    @Query("schoolId") schoolId?: string
  ) {
    const auth = await this.extractAuth(headers, schoolId);
    return this.service.getHomeworkDetail(auth.userId, auth.schoolId, id);
  }

  @Put(":id")
  async updateHomework(
    @Headers() headers: Record<string, string | undefined>,
    @Param("id") id: string,
    @Body() dto: UpdateHomeworkDto,
    @Query("schoolId") schoolId?: string
  ) {
    const auth = await this.extractAuth(headers, schoolId);
    return this.service.updateHomework(auth.userId, auth.schoolId, id, dto);
  }

  @Patch(":id")
  async updateHomeworkPatch(
    @Headers() headers: Record<string, string | undefined>,
    @Param("id") id: string,
    @Body() dto: UpdateHomeworkDto,
    @Query("schoolId") schoolId?: string
  ) {
    const auth = await this.extractAuth(headers, schoolId);
    return this.service.updateHomework(auth.userId, auth.schoolId, id, dto);
  }

  @Post(":id/publish")
  async publishHomework(
    @Headers() headers: Record<string, string | undefined>,
    @Param("id") id: string,
    @Query("schoolId") schoolId?: string
  ) {
    const auth = await this.extractAuth(headers, schoolId);
    return this.service.publishOrSubmitHomework(auth.userId, auth.schoolId, id);
  }

  @Post(":id/close")
  async closeHomework(
    @Headers() headers: Record<string, string | undefined>,
    @Param("id") id: string,
    @Query("schoolId") schoolId?: string
  ) {
    const auth = await this.extractAuth(headers, schoolId);
    return this.service.closeHomework(auth.userId, auth.schoolId, id);
  }

  // -------------------------------------------------------------
  // ADMINISTRATOR APPROVAL QUEUE
  // -------------------------------------------------------------
  @Get("admin/approvals")
  async getApprovalQueue(
    @Headers() headers: Record<string, string | undefined>,
    @Query("schoolId") schoolId?: string
  ) {
    const auth = await this.extractAuth(headers, schoolId);
    return this.service.getApprovalQueue(auth.userId, auth.schoolId);
  }

  @Post(":id/approve")
  async approveHomework(
    @Headers() headers: Record<string, string | undefined>,
    @Param("id") id: string,
    @Query("schoolId") schoolId?: string
  ) {
    const auth = await this.extractAuth(headers, schoolId);
    return this.service.approveHomework(auth.userId, auth.schoolId, id);
  }

  @Post(":id/return")
  async returnHomework(
    @Headers() headers: Record<string, string | undefined>,
    @Param("id") id: string,
    @Body() dto: ReturnHomeworkDto,
    @Query("schoolId") schoolId?: string
  ) {
    const auth = await this.extractAuth(headers, schoolId);
    return this.service.returnHomeworkForCorrection(auth.userId, auth.schoolId, id, dto);
  }

  // -------------------------------------------------------------
  // STUDENT WORKSPACE
  // -------------------------------------------------------------
  @Get("student/my-homework")
  async getStudentHomework(
    @Headers() headers: Record<string, string | undefined>,
    @Query("schoolId") schoolId?: string
  ) {
    const auth = await this.extractAuth(headers, schoolId);
    return this.service.getStudentHomeworkList(auth.userId, auth.schoolId);
  }

  @Post(":id/submit")
  async submitHomework(
    @Headers() headers: Record<string, string | undefined>,
    @Param("id") id: string,
    @Body() dto: CreateSubmissionDto,
    @Query("schoolId") schoolId?: string
  ) {
    const auth = await this.extractAuth(headers, schoolId);
    return this.service.submitHomework(auth.userId, auth.schoolId, id, dto);
  }

  // -------------------------------------------------------------
  // GUARDIAN WARD WORKSPACE
  // -------------------------------------------------------------
  @Get("guardian/ward/:wardId")
  async getGuardianWardHomework(
    @Headers() headers: Record<string, string | undefined>,
    @Param("wardId") wardId: string,
    @Query("schoolId") schoolId?: string
  ) {
    const auth = await this.extractAuth(headers, schoolId);
    return this.service.getGuardianWardHomework(auth.userId, auth.schoolId, wardId);
  }

  // -------------------------------------------------------------
  // GRADING CONSOLE
  // -------------------------------------------------------------
  @Get(":id/submissions")
  async getSubmissions(
    @Headers() headers: Record<string, string | undefined>,
    @Param("id") id: string,
    @Query("schoolId") schoolId?: string
  ) {
    const auth = await this.extractAuth(headers, schoolId);
    return this.service.getAssignmentSubmissions(auth.userId, auth.schoolId, id);
  }

  @Post("submissions/:submissionId/grade")
  async gradeSubmission(
    @Headers() headers: Record<string, string | undefined>,
    @Param("submissionId") submissionId: string,
    @Body() dto: GradeSubmissionDto,
    @Query("schoolId") schoolId?: string
  ) {
    const auth = await this.extractAuth(headers, schoolId);
    return this.service.gradeSubmission(auth.userId, auth.schoolId, submissionId, dto);
  }

  @Post(":id/submissions/:submissionId/grade")
  async gradeSubmissionNested(
    @Headers() headers: Record<string, string | undefined>,
    @Param("id") assignmentId: string,
    @Param("submissionId") submissionId: string,
    @Body() dto: GradeSubmissionDto,
    @Query("schoolId") schoolId?: string
  ) {
    const auth = await this.extractAuth(headers, schoolId);
    return this.service.gradeSubmission(auth.userId, auth.schoolId, submissionId, dto, assignmentId);
  }

  @Post("submissions/:submissionId/resubmit-request")
  async requestResubmission(
    @Headers() headers: Record<string, string | undefined>,
    @Param("submissionId") submissionId: string,
    @Body() dto: RequestResubmissionDto,
    @Query("schoolId") schoolId?: string
  ) {
    const auth = await this.extractAuth(headers, schoolId);
    return this.service.requestResubmission(auth.userId, auth.schoolId, submissionId, dto);
  }

  @Post(":id/submissions/:submissionId/resubmit-request")
  async requestResubmissionNested(
    @Headers() headers: Record<string, string | undefined>,
    @Param("id") assignmentId: string,
    @Param("submissionId") submissionId: string,
    @Body() dto: RequestResubmissionDto,
    @Query("schoolId") schoolId?: string
  ) {
    const auth = await this.extractAuth(headers, schoolId);
    return this.service.requestResubmission(auth.userId, auth.schoolId, submissionId, dto, assignmentId);
  }

  // -------------------------------------------------------------
  // ATTACHMENTS
  // -------------------------------------------------------------
  @Post(":id/attachments")
  async addAttachment(
    @Headers() headers: Record<string, string | undefined>,
    @Param("id") id: string,
    @Body() dto: UploadAttachmentDto,
    @Query("schoolId") schoolId?: string
  ) {
    const auth = await this.extractAuth(headers, schoolId);
    return this.service.addAttachment(auth.userId, auth.schoolId, id, dto);
  }

  @Post(":id/upload-binary")
  async uploadBinaryAttachment(
    @Headers() headers: Record<string, string | undefined>,
    @Param("id") id: string,
    @Body() dto: UploadAttachmentBinaryDto,
    @Query("schoolId") schoolId?: string
  ) {
    const auth = await this.extractAuth(headers, schoolId);
    return this.service.uploadBinaryAttachment(auth.userId, auth.schoolId, id, dto);
  }

  @Get("attachments/:attachmentId/download")
  async downloadAttachment(
    @Headers() headers: Record<string, string | undefined>,
    @Param("attachmentId") attachmentId: string,
    @Res() res: Response,
    @Query("schoolId") schoolId?: string
  ) {
    const auth = await this.extractAuth(headers, schoolId);
    const file = await this.service.getAttachmentForDownload(
      auth.userId,
      auth.schoolId,
      attachmentId
    );

    res.set({
      "Content-Type": file.mimeType,
      "Content-Disposition": `attachment; filename="${encodeURIComponent(file.originalFileName)}"`,
      "Content-Length": file.fileSize.toString(),
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-cache, no-store, must-revalidate",
    });

    res.end(file.buffer);
  }

  @Delete("attachments/:attachmentId")
  async removeAttachment(
    @Headers() headers: Record<string, string | undefined>,
    @Param("attachmentId") attachmentId: string,
    @Query("schoolId") schoolId?: string
  ) {
    const auth = await this.extractAuth(headers, schoolId);
    return this.service.removeAttachment(auth.userId, auth.schoolId, attachmentId);
  }
}
