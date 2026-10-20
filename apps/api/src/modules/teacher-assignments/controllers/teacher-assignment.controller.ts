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
  HttpStatus,
} from "@nestjs/common";
import { TeacherAssignmentService } from "../services/teacher-assignment.service.js";
import {
  CreateTeacherAssignmentDto,
  UpdateTeacherAssignmentDto,
  TeacherAssignmentQueryDto,
} from "../dto/teacher-assignment.dto.js";
import { JwtAuthGuard } from "../../identity/guards/jwt-auth.guard.js";

@Controller("api/v1/teacher-assignments")
@UseGuards(JwtAuthGuard)
export class TeacherAssignmentController {
  constructor(private readonly service: TeacherAssignmentService) {}

  @Get()
  async getAssignments(
    @Req() req: any,
    @Query("schoolId") schoolId: string,
    @Query() query: TeacherAssignmentQueryDto
  ) {
    const data = await this.service.getAssignments(req.user.sub, schoolId, query);
    return { success: true, data };
  }

  @Get("my-assignments")
  async getMyAssignments(
    @Req() req: any,
    @Query("schoolId") schoolId: string,
    @Query("academicYearId") academicYearId?: string
  ) {
    const data = await this.service.getMyAssignments(req.user.sub, schoolId, academicYearId);
    return { success: true, data };
  }

  @Get(":id")
  async getAssignmentById(
    @Req() req: any,
    @Param("id") id: string,
    @Query("schoolId") schoolId: string
  ) {
    const data = await this.service.getAssignmentById(req.user.sub, schoolId, id);
    return { success: true, data };
  }

  @Post()
  async createAssignment(
    @Req() req: any,
    @Query("schoolId") schoolId: string,
    @Body() dto: CreateTeacherAssignmentDto
  ) {
    const data = await this.service.createAssignment(req.user.sub, schoolId, dto);
    return { success: true, data };
  }

  @Patch(":id")
  async updateAssignment(
    @Req() req: any,
    @Param("id") id: string,
    @Query("schoolId") schoolId: string,
    @Body() dto: UpdateTeacherAssignmentDto
  ) {
    const data = await this.service.updateAssignment(req.user.sub, schoolId, id, dto);
    return { success: true, data };
  }

  @Post(":id/deactivate")
  @HttpCode(HttpStatus.OK)
  async deactivateAssignment(
    @Req() req: any,
    @Param("id") id: string,
    @Query("schoolId") schoolId: string
  ) {
    const data = await this.service.deactivateAssignment(req.user.sub, schoolId, id);
    return { success: true, data };
  }

  @Post(":id/reactivate")
  @HttpCode(HttpStatus.OK)
  async reactivateAssignment(
    @Req() req: any,
    @Param("id") id: string,
    @Query("schoolId") schoolId: string
  ) {
    const data = await this.service.reactivateAssignment(req.user.sub, schoolId, id);
    return { success: true, data };
  }

  @Delete(":id")
  async deleteAssignment(
    @Req() req: any,
    @Param("id") id: string,
    @Query("schoolId") schoolId: string
  ) {
    await this.service.deleteAssignment(req.user.sub, schoolId, id);
  }
}
