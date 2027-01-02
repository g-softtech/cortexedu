import { Body, Controller, Get, Param, Patch, Post, Query, Req, UseGuards } from "@nestjs/common";
import { JwtAuthGuard } from "../../identity/guards/jwt-auth.guard.js";
import { AdmissionsService } from "../services/admissions.service.js";
import { AdmissionsDocumentsService } from "../services/admissions-documents.service.js";
import {
  CreateAdmissionCycleDto,
  PublishAdmissionFormDto,
  ReviewAdmissionDocumentDto,
  SubmitAdmissionReviewDto,
  UpdateAdmissionCycleDto,
  UpdateAdmissionCycleStatusDto,
  UpdatePublishedAdmissionFormDto,
} from "../dto/admissions.dto.js";

@Controller("api/v1/admissions")
@UseGuards(JwtAuthGuard)
export class AdmissionsController {
  constructor(
    private readonly service: AdmissionsService,
    private readonly documentsService: AdmissionsDocumentsService
  ) {}

  private getActor(req: any) {
    return {
      userId: req.user?.sub || req.user?.id,
      tenantId: req.user?.tenantId,
      platformRole: req.user?.platformRole,
    };
  }

  @Post("cycles")
  async createCycle(@Req() req: any, @Body() dto: CreateAdmissionCycleDto) {
    const auth = await this.service.assertAuthorizedSchoolAccess(this.getActor(req), dto.schoolId, true);
    const data = await this.service.createCycle(auth.tenantId, auth.userId, dto);
    return { success: true, data };
  }

  @Get("cycles")
  async listCycles(@Req() req: any, @Query("schoolId") schoolId: string) {
    const auth = await this.service.assertAuthorizedSchoolAccess(this.getActor(req), schoolId, false);
    const data = await this.service.listCycles(auth.tenantId, schoolId);
    return { success: true, data };
  }

  @Patch("cycles/:cycleId/status")
  async updateCycleStatus(
    @Req() req: any,
    @Param("cycleId") cycleId: string,
    @Body() dto: UpdateAdmissionCycleStatusDto
  ) {
    const auth = await this.service.assertAuthorizedSchoolAccess(this.getActor(req), dto.schoolId, true);
    const data = await this.service.updateCycleStatus(auth.tenantId, dto.schoolId, cycleId, dto.status, auth.userId);
    return { success: true, data };
  }

  @Patch("cycles/:cycleId")
  async updateCycle(
    @Req() req: any,
    @Param("cycleId") cycleId: string,
    @Body() dto: UpdateAdmissionCycleDto
  ) {
    const auth = await this.service.assertAuthorizedSchoolAccess(this.getActor(req), dto.schoolId, true);
    const data = await this.service.updateCycle(auth.tenantId, dto.schoolId, cycleId, dto, auth.userId);
    return { success: true, data };
  }

  @Post("forms/publish")
  async publishForm(@Req() req: any, @Body() dto: PublishAdmissionFormDto) {
    const auth = await this.service.assertAuthorizedSchoolAccess(this.getActor(req), dto.schoolId, true);
    const data = await this.service.publishForm(auth.tenantId, auth.userId, dto);
    return { success: true, data };
  }

  @Get("forms")
  async listForms(@Req() req: any, @Query("schoolId") schoolId: string) {
    const auth = await this.service.assertAuthorizedSchoolAccess(this.getActor(req), schoolId, false);
    const data = await this.service.listForms(auth.tenantId, schoolId);
    return { success: true, data };
  }

  @Patch("forms/:formId")
  async updateForm(
    @Req() req: any,
    @Param("formId") formId: string,
    @Body() dto: UpdatePublishedAdmissionFormDto
  ) {
    const auth = await this.service.assertAuthorizedSchoolAccess(this.getActor(req), dto.schoolId, true);
    const data = await this.service.updatePublishedForm(auth.tenantId, dto.schoolId, formId, auth.userId, dto);
    return { success: true, data };
  }

  @Get("applications")
  async listApplications(
    @Req() req: any,
    @Query("schoolId") schoolId: string,
    @Query("status") status?: string
  ) {
    const auth = await this.service.assertAuthorizedSchoolAccess(this.getActor(req), schoolId, false);
    const data = await this.service.listApplications(auth.tenantId, schoolId, status);
    return { success: true, data };
  }

  @Get("applications/:id")
  async getApplication(
    @Req() req: any,
    @Param("id") id: string,
    @Query("schoolId") schoolId: string
  ) {
    const auth = await this.service.assertAuthorizedSchoolAccess(this.getActor(req), schoolId, false);
    const data = await this.service.getApplicationDetail(auth.tenantId, schoolId, id);
    return { success: true, data };
  }

  @Post("applications/:id/acknowledge")
  async acknowledgeApplication(
    @Req() req: any,
    @Param("id") id: string,
    @Body("schoolId") schoolId: string
  ) {
    const auth = await this.service.assertAuthorizedSchoolAccess(this.getActor(req), schoolId, true);
    const data = await this.service.acknowledgeApplication(auth.tenantId, schoolId, id, auth.userId);
    return { success: true, data };
  }

  @Post("applications/:id/reviews")
  async submitReview(
    @Req() req: any,
    @Param("id") id: string,
    @Body() dto: SubmitAdmissionReviewDto
  ) {
    const auth = await this.service.assertAuthorizedSchoolAccess(this.getActor(req), dto.schoolId, true);
    const data = await this.service.submitReview(auth.tenantId, dto.schoolId, id, auth.userId, dto);
    return { success: true, data };
  }

  @Post("applications/:id/reissue-tracking-token")
  async reissueTrackingToken(
    @Req() req: any,
    @Param("id") id: string,
    @Body("schoolId") schoolId: string
  ) {
    const auth = await this.service.assertAuthorizedSchoolAccess(this.getActor(req), schoolId, true);
    const data = await this.service.reissueTrackingToken(auth.tenantId, schoolId, id, auth.userId);
    return { success: true, data };
  }

  @Get("applications/:id/documents")
  async listApplicationDocuments(
    @Req() req: any,
    @Param("id") id: string,
    @Query("schoolId") schoolId: string
  ) {
    const auth = await this.service.assertAuthorizedSchoolAccess(this.getActor(req), schoolId, false);
    const data = await this.documentsService.listDocumentsForAdmin(auth.tenantId, schoolId, id);
    return { success: true, data };
  }

  @Get("applications/:id/documents/:documentId/download-url")
  async getAdminDocumentDownloadUrl(
    @Req() req: any,
    @Param("id") id: string,
    @Param("documentId") documentId: string,
    @Query("schoolId") schoolId: string
  ) {
    const auth = await this.service.assertAuthorizedSchoolAccess(this.getActor(req), schoolId, false);
    const data = await this.documentsService.getAdminDownloadUrl(auth.tenantId, schoolId, id, documentId);
    return { success: true, data };
  }

  @Post("applications/:id/documents/:documentId/review")
  async reviewApplicationDocument(
    @Req() req: any,
    @Param("id") id: string,
    @Param("documentId") documentId: string,
    @Body() dto: ReviewAdmissionDocumentDto
  ) {
    const auth = await this.service.assertAuthorizedSchoolAccess(this.getActor(req), dto.schoolId, true);
    const data = await this.documentsService.reviewDocument(
      auth.tenantId,
      dto.schoolId,
      id,
      documentId,
      auth.userId,
      dto
    );
    return { success: true, data };
  }
}
