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
  BadRequestException,
} from "@nestjs/common";
import { JwtAuthGuard } from "../../identity/guards/jwt-auth.guard.js";
import { CBTAccessService } from "../services/cbt-access.service.js";
import {
  IssueCredentialsDto,
  RevokeCredentialDto,
  VerifyCandidateDto,
  CandidateAccessLoginDto,
} from "../dto/cbt-access.dto.js";

@Controller("api/v1/cbt")
export class CBTAccessController {
  constructor(private readonly accessService: CBTAccessService) {}

  /**
   * Public endpoint: returns non-sensitive exam metadata for /cbt/access?examId=...
   */
  @Get("access/exams/:examId")
  async getPublicExamInfo(@Param("examId") examId: string) {
    const data = await this.accessService.getPublicExamAccessInfo(examId);
    return { success: true, data };
  }

  /**
   * Public endpoint: authenticates a candidate with exam-specific username + PIN,
   * returns a short-lived exam-scoped CBT_CANDIDATE token and active attemptId.
   */
  @Post("access/login")
  @HttpCode(HttpStatus.OK)
  async candidateLogin(@Body() dto: CandidateAccessLoginDto) {
    const data = await this.accessService.authenticateCandidate(dto);
    return { success: true, data };
  }

  /**
   * Staff/Admin endpoint: list exam credentials, sitting verification, and attempt status.
   */
  @Get("exams/:examId/credentials")
  @UseGuards(JwtAuthGuard)
  async listCredentials(
    @Req() req: any,
    @Param("examId") examId: string,
    @Query("schoolId") schoolId: string
  ) {
    if (!schoolId) {
      throw new BadRequestException("Query parameter 'schoolId' is required.");
    }
    const data = await this.accessService.listExamCredentials(req.user.sub, schoolId, examId);
    return { success: true, data };
  }

  /**
   * Staff/Admin endpoint: issue or rotate exam-specific credentials for eligible students.
   */
  @Post("exams/:examId/credentials/issue")
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  async issueCredentials(
    @Req() req: any,
    @Param("examId") examId: string,
    @Body() dto: IssueCredentialsDto
  ) {
    const data = await this.accessService.issueCredentials(req.user.sub, examId, dto);
    return { success: true, data };
  }

  /**
   * Staff/Admin endpoint: revoke a student's exam credential immediately.
   */
  @Post("exams/:examId/credentials/:credentialId/revoke")
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  async revokeCredential(
    @Req() req: any,
    @Param("examId") examId: string,
    @Param("credentialId") credentialId: string,
    @Body() dto: RevokeCredentialDto
  ) {
    const data = await this.accessService.revokeCredential(
      req.user.sub,
      examId,
      credentialId,
      dto
    );
    return { success: true, data };
  }

  /**
   * Staff/Invigilator endpoint: verify candidate identity for a single sitting.
   */
  @Post("exams/:examId/verify-candidate")
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  async verifyCandidate(
    @Req() req: any,
    @Param("examId") examId: string,
    @Body() dto: VerifyCandidateDto
  ) {
    const data = await this.accessService.verifyCandidateForSitting(req.user.sub, examId, dto);
    return { success: true, data };
  }
}
