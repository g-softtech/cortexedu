import {
  Controller,
  Get,
  Put,
  Patch,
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
import { PortalAccessService } from "../services/portal-access.service.js";
import {
  PortalContextQueryDto,
  WardQueryDto,
  WardAttendanceQueryDto,
  WardResultsQueryDto,
  WardFinanceQueryDto,
  WardTimetableQueryDto,
  StudentAttendanceQueryDto,
  StudentResultsQueryDto,
  StudentFinanceQueryDto,
  StudentLearningQueryDto,
  StudentTimetableQueryDto,
  UpdatePortalSchoolConfigDto,
  TeacherDashboardQueryDto,
  TeacherCohortsQueryDto,
  TeacherCohortRosterQueryDto,
} from "../dto/portal-access.dto.js";

@Controller("api/v1/portal")
@UseGuards(JwtAuthGuard)
export class PortalAccessController {
  constructor(private readonly portalAccessService: PortalAccessService) {}

  // ---------------------------------------------------------------------------
  // CONTEXT RESOLUTION
  // ---------------------------------------------------------------------------

  @Get("context")
  async getContext(@Req() req: any, @Query() query: PortalContextQueryDto) {
    const userId = req.user.sub || req.user.id;
    const data = await this.portalAccessService.resolvePortalContext(userId, query);
    return {
      success: true,
      data,
    };
  }

  // ---------------------------------------------------------------------------
  // GUARDIAN PORTAL ENDPOINTS
  // ---------------------------------------------------------------------------

  @Get("guardian/dashboard")
  async getGuardianDashboard(@Req() req: any, @Query("schoolId") schoolId?: string) {
    const userId = req.user.sub || req.user.id;
    const data = await this.portalAccessService.getGuardianDashboard(userId, schoolId);
    return {
      success: true,
      data,
    };
  }

  @Get("guardian/wards")
  async getGuardianLinkedWards(@Req() req: any, @Query("schoolId") schoolId?: string) {
    const userId = req.user.sub || req.user.id;
    const data = await this.portalAccessService.getGuardianLinkedWards(userId, schoolId);
    return {
      success: true,
      data,
    };
  }

  @Get("guardian/wards/:wardId/profile")
  async getWardProfile(
    @Req() req: any,
    @Param("wardId") wardId: string,
    @Query("schoolId") schoolId?: string
  ) {
    const userId = req.user.sub || req.user.id;
    const data = await this.portalAccessService.getWardProfile(userId, wardId, schoolId);
    return {
      success: true,
      data,
    };
  }

  @Get("guardian/wards/:wardId/attendance")
  async getWardAttendance(
    @Req() req: any,
    @Param("wardId") wardId: string,
    @Query() query: WardAttendanceQueryDto
  ) {
    const userId = req.user.sub || req.user.id;
    const data = await this.portalAccessService.getWardAttendance(userId, wardId, query);
    return {
      success: true,
      data,
    };
  }

  @Get("guardian/wards/:wardId/results")
  async getWardResults(
    @Req() req: any,
    @Param("wardId") wardId: string,
    @Query() query: WardResultsQueryDto
  ) {
    const userId = req.user.sub || req.user.id;
    const data = await this.portalAccessService.getWardResults(userId, wardId, query);
    return {
      success: true,
      data,
    };
  }

  @Get("guardian/wards/:wardId/finance")
  async getWardFinance(
    @Req() req: any,
    @Param("wardId") wardId: string,
    @Query("schoolId") schoolId?: string
  ) {
    const userId = req.user.sub || req.user.id;
    const data = await this.portalAccessService.getWardFinance(userId, wardId, schoolId);
    return {
      success: true,
      data,
    };
  }

  @Get("guardian/wards/:wardId/timetable")
  async getWardTimetable(
    @Req() req: any,
    @Param("wardId") wardId: string,
    @Query() query: WardTimetableQueryDto
  ) {
    const userId = req.user.sub || req.user.id;
    const data = await this.portalAccessService.getWardTimetable(userId, wardId, query);
    return {
      success: true,
      data,
    };
  }

  // ---------------------------------------------------------------------------
  // STUDENT PORTAL ENDPOINTS
  // ---------------------------------------------------------------------------

  @Get("student/dashboard")
  async getStudentDashboard(@Req() req: any, @Query("schoolId") schoolId?: string) {
    const userId = req.user.sub || req.user.id;
    const data = await this.portalAccessService.getStudentDashboard(userId, schoolId);
    return {
      success: true,
      data,
    };
  }

  @Get("student/profile")
  async getStudentProfile(@Req() req: any, @Query("schoolId") schoolId?: string) {
    const userId = req.user.sub || req.user.id;
    const data = await this.portalAccessService.getStudentProfile(userId, schoolId);
    return {
      success: true,
      data,
    };
  }

  @Get("student/attendance")
  async getStudentAttendance(@Req() req: any, @Query() query: StudentAttendanceQueryDto) {
    const userId = req.user.sub || req.user.id;
    const data = await this.portalAccessService.getStudentAttendance(userId, query);
    return {
      success: true,
      data,
    };
  }

  @Get("student/results")
  async getStudentResults(@Req() req: any, @Query() query: StudentResultsQueryDto) {
    const userId = req.user.sub || req.user.id;
    const data = await this.portalAccessService.getStudentResults(userId, query);
    return {
      success: true,
      data,
    };
  }

  @Get("student/finance")
  async getStudentFinance(@Req() req: any, @Query("schoolId") schoolId?: string) {
    const userId = req.user.sub || req.user.id;
    const data = await this.portalAccessService.getStudentFinance(userId, schoolId);
    return {
      success: true,
      data,
    };
  }

  @Get("student/learning")
  async getStudentLearning(@Req() req: any, @Query() query: StudentLearningQueryDto) {
    const userId = req.user.sub || req.user.id;
    const data = await this.portalAccessService.getStudentLearning(userId, query);
    return {
      success: true,
      data,
    };
  }

  @Get("student/timetable")
  async getStudentTimetable(@Req() req: any, @Query() query: StudentTimetableQueryDto) {
    const userId = req.user.sub || req.user.id;
    const data = await this.portalAccessService.getStudentTimetable(userId, query);
    return {
      success: true,
      data,
    };
  }

  // ---------------------------------------------------------------------------
  // TEACHER PORTAL ENDPOINTS
  // ---------------------------------------------------------------------------

  @Get("teacher/dashboard")
  async getTeacherDashboard(@Req() req: any, @Query() query: TeacherDashboardQueryDto) {
    const userId = req.user.sub || req.user.id;
    const data = await this.portalAccessService.getTeacherDashboard(userId, query.schoolId, query.date);
    return {
      success: true,
      data,
    };
  }

  @Get("teacher/cohorts")
  async getTeacherCohorts(@Req() req: any, @Query() query: TeacherCohortsQueryDto) {
    const userId = req.user.sub || req.user.id;
    const data = await this.portalAccessService.getTeacherCohorts(userId, query.schoolId, query.date);
    return {
      success: true,
      data,
    };
  }

  @Get("teacher/timetable")
  async getTeacherTimetable(@Req() req: any, @Query() query: StudentTimetableQueryDto) {
    const userId = req.user.sub || req.user.id;
    const data = await this.portalAccessService.getTeacherTimetable(
      userId,
      query.schoolId,
      query.termId || query.academicTermId
    );
    return {
      success: true,
      data,
    };
  }

  @Get("teacher/cohorts/:classId/roster")
  async getTeacherCohortRoster(
    @Req() req: any,
    @Param("classId") classId: string,
    @Query() query: TeacherCohortRosterQueryDto
  ) {
    const userId = req.user.sub || req.user.id;
    const data = await this.portalAccessService.getTeacherCohortRoster(
      userId,
      classId,
      query.classArmId,
      query.schoolId
    );
    return {
      success: true,
      data,
    };
  }

  // ---------------------------------------------------------------------------
  // ADMIN SCHOOL CONFIGURATION ENDPOINTS
  // ---------------------------------------------------------------------------

  @Get("admin/school-config")
  async getSchoolPortalConfig(@Req() req: any, @Query("schoolId") schoolId: string) {
    if (!schoolId) {
      throw new BadRequestException("schoolId query parameter is required.");
    }
    const adminUserId = req.user.sub || req.user.id;
    const data = await this.portalAccessService.getPortalSchoolConfigForAdmin(
      adminUserId,
      schoolId
    );
    return {
      success: true,
      data,
    };
  }

  @Patch("admin/school-config")
  @HttpCode(HttpStatus.OK)
  async patchSchoolPortalConfig(@Req() req: any, @Body() dto: UpdatePortalSchoolConfigDto) {
    const adminUserId = req.user.sub || req.user.id;
    const data = await this.portalAccessService.updatePortalSchoolConfig(adminUserId, dto);
    return {
      success: true,
      message: "Portal school configuration updated successfully",
      data,
    };
  }

  @Put("admin/school-config")
  @HttpCode(HttpStatus.OK)
  async updateSchoolPortalConfig(@Req() req: any, @Body() dto: UpdatePortalSchoolConfigDto) {
    const adminUserId = req.user.sub || req.user.id;
    const data = await this.portalAccessService.updatePortalSchoolConfig(adminUserId, dto);
    return {
      success: true,
      message: "Portal school configuration updated successfully",
      data,
    };
  }
}
