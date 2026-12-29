import { Body, Controller, Get, Param, Post, Put, Query, Req, UseGuards } from "@nestjs/common";
import { JwtAuthGuard } from "../../identity/guards/jwt-auth.guard.js";
import { StudentPathwaysService } from "../services/student-pathways.service.js";

@Controller("api/v1/students/pathways")
@UseGuards(JwtAuthGuard)
export class StudentPathwaysController {
  constructor(private readonly service: StudentPathwaysService) {}

  private getActor(req: any) {
    return {
      userId: req.user?.sub || req.user?.id,
      tenantId: req.user?.tenantId,
      platformRole: req.user?.platformRole,
    };
  }

  @Get("class-config")
  async getClassConfig(
    @Req() req: any,
    @Query("schoolId") schoolId: string,
    @Query("academicYearId") academicYearId: string,
    @Query("classId") classId: string
  ) {
    const actor = this.getActor(req);
    const auth = await this.service.assertAuthorizedSchoolAccess(actor, schoolId, false);
    const data = await this.service.getClassPathwayConfig(auth.tenantId, schoolId, academicYearId, classId);
    return { success: true, data };
  }

  @Put("class-config")
  async upsertClassConfig(
    @Req() req: any,
    @Body() body: { schoolId: string; academicYearId: string; classId: string; requiresPathway: boolean }
  ) {
    const actor = this.getActor(req);
    const auth = await this.service.assertAuthorizedSchoolAccess(actor, body.schoolId, true);
    const data = await this.service.upsertClassPathwayConfig(
      auth.tenantId,
      body.schoolId,
      body.academicYearId,
      body.classId,
      Boolean(body.requiresPathway)
    );
    return { success: true, data };
  }

  @Post("enrollments/:enrollmentId/assign")
  async assignPathway(
    @Req() req: any,
    @Param("enrollmentId") enrollmentId: string,
    @Body() body: { schoolId: string; subjectGroupId: string | null; reason?: string }
  ) {
    const actor = this.getActor(req);
    const auth = await this.service.assertAuthorizedSchoolAccess(actor, body.schoolId, true);
    const data = await this.service.assignOrTransferPathway(
      auth.tenantId,
      body.schoolId,
      enrollmentId,
      body.subjectGroupId ?? null,
      body.reason,
      actor.userId
    );
    return { success: true, data };
  }

  @Get("enrollments/:enrollmentId/history")
  async getHistory(
    @Req() req: any,
    @Param("enrollmentId") enrollmentId: string,
    @Query("schoolId") schoolId: string
  ) {
    const actor = this.getActor(req);
    const auth = await this.service.assertAuthorizedSchoolAccess(actor, schoolId, false);
    const data = await this.service.getPathwayHistory(auth.tenantId, schoolId, enrollmentId);
    return { success: true, data };
  }

  @Get("enrollments/:enrollmentId/electives")
  async getElectives(
    @Req() req: any,
    @Param("enrollmentId") enrollmentId: string,
    @Query("schoolId") schoolId: string
  ) {
    const actor = this.getActor(req);
    const auth = await this.service.assertAuthorizedSchoolAccess(actor, schoolId, false);
    const data = await this.service.getEnrollmentElectives(auth.tenantId, schoolId, enrollmentId);
    return { success: true, data };
  }

  @Post("enrollments/:enrollmentId/electives")
  async selectElective(
    @Req() req: any,
    @Param("enrollmentId") enrollmentId: string,
    @Body() body: { schoolId: string; classSubjectOfferingId: string }
  ) {
    const actor = this.getActor(req);
    const auth = await this.service.assertAuthorizedSchoolAccess(actor, body.schoolId, true);
    const data = await this.service.selectElective(
      auth.tenantId,
      body.schoolId,
      enrollmentId,
      body.classSubjectOfferingId,
      actor.userId
    );
    return { success: true, data };
  }

  @Post("enrollments/:enrollmentId/electives/drop")
  async dropElective(
    @Req() req: any,
    @Param("enrollmentId") enrollmentId: string,
    @Body() body: { schoolId: string; classSubjectOfferingId: string }
  ) {
    const actor = this.getActor(req);
    const auth = await this.service.assertAuthorizedSchoolAccess(actor, body.schoolId, true);
    const data = await this.service.dropElective(
      auth.tenantId,
      body.schoolId,
      enrollmentId,
      body.classSubjectOfferingId
    );
    return { success: true, data };
  }
}
