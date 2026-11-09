import {
  Controller,
  Get,
  Post,
  Put,
  Patch,
  Body,
  Param,
  Query,
  Req,
  UseGuards,
  HttpCode,
  HttpStatus,
} from "@nestjs/common";
import { JwtAuthGuard } from "../../identity/guards/jwt-auth.guard.js";
import { AttendanceService } from "../services/attendance.service.js";
import { AttendancePolicyService } from "../services/attendance-policy.service.js";
import {
  QueryAttendanceRegistersDto,
  GetEligibleStudentsQueryDto,
  BulkCreateAttendanceRegisterDto,
  FinalizeAttendanceRegisterDto,
  ReopenAttendanceRegisterDto,
  StudentAttendanceHistoryQueryDto,
  GetAttendancePolicyQueryDto,
  UpdateAttendancePolicyDto,
  GetStudentAttendanceSummaryQueryDto,
  GetCohortAttendanceSummaryQueryDto,
  GetSchoolAttendanceSummaryQueryDto,
} from "../dto/attendance.dto.js";

@Controller("api/v1/attendance")
@UseGuards(JwtAuthGuard)
export class AttendanceController {
  constructor(
    private readonly attendanceService: AttendanceService,
    private readonly policyService: AttendancePolicyService,
  ) {}

  /**
   * GET /api/v1/attendance/policy
   */
  @Get("policy")
  async getSchoolPolicy(@Req() req: any, @Query() query: GetAttendancePolicyQueryDto) {
    const data = await this.policyService.getPolicy(req.user.sub, query.schoolId);
    return { success: true, data };
  }

  /**
   * PUT /api/v1/attendance/policy
   */
  @Put("policy")
  @HttpCode(HttpStatus.OK)
  async updateSchoolPolicy(@Req() req: any, @Body() dto: UpdateAttendancePolicyDto) {
    const data = await this.policyService.updatePolicy(req.user.sub, dto);
    return { success: true, data };
  }

  /**
   * GET /api/v1/attendance/eligible-students
   */
  @Get("eligible-students")
  async getEligibleStudents(@Req() req: any, @Query() query: GetEligibleStudentsQueryDto) {
    const data = await this.attendanceService.getEligibleStudents(req.user.sub, query);
    return { success: true, data };
  }

  /**
   * GET /api/v1/attendance/registers
   */
  @Get("registers")
  async getRegisters(@Req() req: any, @Query() query: QueryAttendanceRegistersDto) {
    const data = await this.attendanceService.getRegisters(req.user.sub, query);
    return { success: true, data };
  }

  /**
   * GET /api/v1/attendance/registers/:id
   */
  @Get("registers/:id")
  async getRegisterById(
    @Req() req: any,
    @Param("id") id: string,
    @Query("schoolId") schoolId: string,
  ) {
    const data = await this.attendanceService.getRegisterById(req.user.sub, schoolId, id);
    return { success: true, data };
  }

  /**
   * POST /api/v1/attendance/registers/bulk
   */
  @Post("registers/bulk")
  @HttpCode(HttpStatus.OK)
  async bulkSaveRegister(@Req() req: any, @Body() dto: BulkCreateAttendanceRegisterDto) {
    const data = await this.attendanceService.bulkSaveRegister(req.user.sub, dto);
    return { success: true, data };
  }

  /**
   * PATCH /api/v1/attendance/registers/:id/finalize
   */
  @Patch("registers/:id/finalize")
  @HttpCode(HttpStatus.OK)
  async finalizeRegister(
    @Req() req: any,
    @Param("id") id: string,
    @Body() dto: FinalizeAttendanceRegisterDto,
  ) {
    const schoolId = dto.schoolId || req.query.schoolId;
    const data = await this.attendanceService.finalizeRegister(req.user.sub, schoolId, id);
    return { success: true, data };
  }

  /**
   * POST /api/v1/attendance/registers/:id/reopen
   */
  @Post("registers/:id/reopen")
  @HttpCode(HttpStatus.OK)
  async reopenRegister(
    @Req() req: any,
    @Param("id") id: string,
    @Body() dto: ReopenAttendanceRegisterDto,
  ) {
    const schoolId = dto.schoolId || req.query.schoolId;
    if (!dto.reopenReason && dto.reason) {
      dto.reopenReason = dto.reason;
    }
    const data = await this.attendanceService.reopenRegister(req.user.sub, schoolId, id, dto);
    return { success: true, data };
  }

  /**
   * GET /api/v1/attendance/students/:studentId
   */
  @Get("students/:studentId")
  async getStudentHistory(
    @Req() req: any,
    @Param("studentId") studentId: string,
    @Query() query: StudentAttendanceHistoryQueryDto,
  ) {
    const data = await this.attendanceService.getStudentAttendanceHistory(
      req.user.sub,
      query.schoolId,
      studentId,
      query,
    );
    return { success: true, data };
  }

  /**
   * GET /api/v1/attendance/summary/student/:studentId
   */
  @Get("summary/student/:studentId")
  async getStudentSummary(
    @Req() req: any,
    @Param("studentId") studentId: string,
    @Query() query: GetStudentAttendanceSummaryQueryDto,
  ) {
    const data = await this.attendanceService.getStudentAttendanceSummary(
      req.user.sub,
      query.schoolId,
      studentId,
      query,
    );
    return { success: true, data };
  }

  /**
   * GET /api/v1/attendance/summary/cohort
   */
  @Get("summary/cohort")
  async getCohortSummary(@Req() req: any, @Query() query: GetCohortAttendanceSummaryQueryDto) {
    const data = await this.attendanceService.getCohortAttendanceSummary(
      req.user.sub,
      query.schoolId,
      query,
    );
    return { success: true, data };
  }

  /**
   * GET /api/v1/attendance/summary/school
   */
  @Get("summary/school")
  async getSchoolSummary(@Req() req: any, @Query() query: GetSchoolAttendanceSummaryQueryDto) {
    const data = await this.attendanceService.getSchoolAttendanceSummary(
      req.user.sub,
      query.schoolId,
      query,
    );
    return { success: true, data };
  }
}

