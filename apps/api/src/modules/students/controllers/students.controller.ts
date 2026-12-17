import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  Query,
  Req,
  UseGuards,
  HttpCode,
} from "@nestjs/common";
import { StudentsService } from "../services/students.service.js";
import {
  CreateStudentDto,
  UpdateStudentDto,
  CreateGuardianDto,
  UpdateGuardianDto,
  LinkGuardianDto,
  UpdateGuardianAuthorityDto,
  CreateEnrollmentDto,
  TransferEnrollmentDto,
  WithdrawEnrollmentDto,
} from "../dto/students.dto.js";
import { JwtAuthGuard } from "../../identity/guards/jwt-auth.guard.js";

@Controller("api/v1/students")
@UseGuards(JwtAuthGuard)
export class StudentsController {
  constructor(private readonly studentsService: StudentsService) {}

  // -------------------------------------------------------------
  // STUDENTS DIRECTORY & PROFILE
  // -------------------------------------------------------------

  @Get()
  async getStudents(
    @Req() req: any,
    @Query("schoolId") schoolId: string,
    @Query("campusId") campusId?: string,
    @Query("status") status?: string,
    @Query("search") search?: string,
    @Query("page") page?: string,
    @Query("limit") limit?: string,
  ) {
    const data = await this.studentsService.getStudents(req.user.sub, schoolId, {
      campusId,
      status,
      search,
      page: page ? parseInt(page, 10) : 1,
      limit: limit ? parseInt(limit, 10) : 50,
    });
    return { success: true, data };
  }

  @Post()
  async createStudent(
    @Req() req: any,
    @Query("schoolId") schoolId: string,
    @Body() dto: CreateStudentDto,
  ) {
    const data = await this.studentsService.createStudent(req.user.sub, schoolId, dto);
    return { success: true, data };
  }

  @Get("guardians/search")
  async searchGuardians(
    @Req() req: any,
    @Query("schoolId") schoolId: string,
    @Query("search") search?: string,
    @Query("page") page?: string,
    @Query("limit") limit?: string,
  ) {
    const data = await this.studentsService.searchGuardians(
      req.user.sub,
      schoolId,
      search,
      page ? parseInt(page, 10) : 1,
      limit ? parseInt(limit, 10) : 50,
    );
    return { success: true, data };
  }

  @Post("guardians")
  async createGuardian(
    @Req() req: any,
    @Query("schoolId") schoolId: string,
    @Body() dto: CreateGuardianDto,
  ) {
    const result = await this.studentsService.createGuardian(req.user.sub, schoolId, dto);
    return { success: true, data: result.guardian, warning: result.duplicateWarning };
  }

  @Get("guardians/:guardianId")
  async getGuardianById(
    @Req() req: any,
    @Param("guardianId") guardianId: string,
    @Query("schoolId") schoolId: string,
  ) {
    const data = await this.studentsService.getGuardianById(req.user.sub, schoolId, guardianId);
    return { success: true, data };
  }

  @Patch("guardians/:guardianId")
  async updateGuardian(
    @Req() req: any,
    @Param("guardianId") guardianId: string,
    @Query("schoolId") schoolId: string,
    @Body() dto: UpdateGuardianDto,
  ) {
    const data = await this.studentsService.updateGuardian(req.user.sub, schoolId, guardianId, dto);
    return { success: true, data, message: "Guardian profile updated successfully" };
  }

  @Get(":id")
  async getStudentById(
    @Req() req: any,
    @Param("id") studentId: string,
    @Query("schoolId") schoolId: string,
  ) {
    const data = await this.studentsService.getStudentById(req.user.sub, schoolId, studentId);
    return { success: true, data };
  }

  @Patch(":id")
  async updateStudent(
    @Req() req: any,
    @Param("id") studentId: string,
    @Query("schoolId") schoolId: string,
    @Body() dto: UpdateStudentDto,
  ) {
    const data = await this.studentsService.updateStudent(req.user.sub, schoolId, studentId, dto);
    return { success: true, data };
  }

  @Post(":id/guardians/link")
  async linkGuardian(
    @Req() req: any,
    @Param("id") studentId: string,
    @Query("schoolId") schoolId: string,
    @Body() dto: LinkGuardianDto,
  ) {
    const data = await this.studentsService.linkGuardian(req.user.sub, schoolId, studentId, dto);
    return { success: true, data };
  }

  @Delete(":id/guardians/:guardianId")
  @HttpCode(200)
  async unlinkGuardian(
    @Req() req: any,
    @Param("id") studentId: string,
    @Param("guardianId") guardianId: string,
    @Query("schoolId") schoolId: string,
  ) {
    await this.studentsService.unlinkGuardian(req.user.sub, schoolId, studentId, guardianId);
    return { success: true, message: "Guardian unlinked successfully" };
  }

  @Post(":id/guardians/:guardianId/authority")
  @HttpCode(200)
  async updateGuardianAuthority(
    @Req() req: any,
    @Param("id") studentId: string,
    @Param("guardianId") guardianId: string,
    @Query("schoolId") schoolId: string,
    @Body() dto: UpdateGuardianAuthorityDto,
  ) {
    const data = await this.studentsService.updateGuardianAuthority(
      req.user.sub,
      schoolId,
      studentId,
      guardianId,
      dto
    );
    return {
      success: true,
      message: dto.grant
        ? "Guardian credential management authority successfully granted"
        : "Guardian credential management authority successfully revoked",
      data,
    };
  }

  // -------------------------------------------------------------
  // ENROLLMENTS & PLACEMENTS (Step 5B)
  // -------------------------------------------------------------

  @Get(":id/enrollments")
  async getEnrollments(
    @Req() req: any,
    @Param("id") studentId: string,
    @Query("schoolId") schoolId: string,
  ) {
    const data = await this.studentsService.getStudentEnrollments(req.user.sub, schoolId, studentId);
    return { success: true, data };
  }

  @Post(":id/enrollments")
  async createEnrollment(
    @Req() req: any,
    @Param("id") studentId: string,
    @Query("schoolId") schoolId: string,
    @Body() dto: CreateEnrollmentDto,
  ) {
    const data = await this.studentsService.createEnrollment(req.user.sub, schoolId, studentId, dto);
    return { success: true, data, message: "Student enrolled successfully" };
  }

  @Post(":id/enrollments/transfer")
  @HttpCode(200)
  async transferEnrollment(
    @Req() req: any,
    @Param("id") studentId: string,
    @Query("schoolId") schoolId: string,
    @Body() dto: TransferEnrollmentDto,
  ) {
    const data = await this.studentsService.transferEnrollment(req.user.sub, schoolId, studentId, dto);
    return { success: true, data, message: "Student transferred successfully" };
  }

  @Post(":id/enrollments/withdraw")
  @HttpCode(200)
  async withdrawEnrollment(
    @Req() req: any,
    @Param("id") studentId: string,
    @Query("schoolId") schoolId: string,
    @Body() dto: WithdrawEnrollmentDto,
  ) {
    const data = await this.studentsService.withdrawEnrollment(req.user.sub, schoolId, studentId, dto);
    return { success: true, data, message: "Student withdrawn successfully" };
  }
}
