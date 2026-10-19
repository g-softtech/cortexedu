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
import { DepartmentService } from "../services/department.service.js";
import {
  CreateDepartmentDto,
  UpdateDepartmentDto,
  DepartmentQueryDto,
} from "../dto/department.dto.js";
import { JwtAuthGuard } from "../../identity/guards/jwt-auth.guard.js";

@Controller("api/v1/departments")
@UseGuards(JwtAuthGuard)
export class DepartmentController {
  constructor(private readonly departmentService: DepartmentService) {}

  @Get()
  async getDepartments(
    @Req() req: any,
    @Query("schoolId") schoolId: string,
    @Query() query: DepartmentQueryDto,
  ) {
    const data = await this.departmentService.getDepartments(
      req.user.sub,
      schoolId,
      query,
    );
    return { success: true, data };
  }

  @Post()
  async createDepartment(
    @Req() req: any,
    @Query("schoolId") schoolId: string,
    @Body() dto: CreateDepartmentDto,
  ) {
    const data = await this.departmentService.createDepartment(
      req.user.sub,
      schoolId,
      dto,
    );
    return { success: true, data };
  }

  @Get(":id")
  async getDepartmentById(
    @Req() req: any,
    @Param("id") id: string,
    @Query("schoolId") schoolId: string,
  ) {
    const data = await this.departmentService.getDepartmentById(
      req.user.sub,
      schoolId,
      id,
    );
    return { success: true, data };
  }

  @Patch(":id")
  async updateDepartment(
    @Req() req: any,
    @Param("id") id: string,
    @Query("schoolId") schoolId: string,
    @Body() dto: UpdateDepartmentDto,
  ) {
    const data = await this.departmentService.updateDepartment(
      req.user.sub,
      schoolId,
      id,
      dto,
    );
    return { success: true, data };
  }

  @Post(":id/archive")
  @HttpCode(HttpStatus.OK)
  async archiveDepartment(
    @Req() req: any,
    @Param("id") id: string,
    @Query("schoolId") schoolId: string,
  ) {
    const data = await this.departmentService.archiveDepartment(
      req.user.sub,
      schoolId,
      id,
    );
    return { success: true, data };
  }

  @Post(":id/unarchive")
  @HttpCode(HttpStatus.OK)
  async unarchiveDepartment(
    @Req() req: any,
    @Param("id") id: string,
    @Query("schoolId") schoolId: string,
  ) {
    const data = await this.departmentService.unarchiveDepartment(
      req.user.sub,
      schoolId,
      id,
    );
    return { success: true, data };
  }

  @Delete(":id")
  async deleteDepartment(
    @Req() req: any,
    @Param("id") id: string,
    @Query("schoolId") schoolId: string,
  ) {
    await this.departmentService.deleteDepartment(
      req.user.sub,
      schoolId,
      id,
    );
  }
}
