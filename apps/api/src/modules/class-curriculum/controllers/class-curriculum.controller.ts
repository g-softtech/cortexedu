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
import { ClassCurriculumService } from "../services/class-curriculum.service.js";
import {
  CreateClassSubjectOfferingDto,
  UpdateClassSubjectOfferingDto,
  ClassSubjectOfferingQueryDto,
  ReconciliationReportQueryDto,
} from "../dto/class-curriculum.dto.js";
import { JwtAuthGuard } from "../../identity/guards/jwt-auth.guard.js";

@Controller("api/v1/academics/class-offerings")
@UseGuards(JwtAuthGuard)
export class ClassCurriculumController {
  constructor(private readonly service: ClassCurriculumService) {}

  @Get()
  async getOfferings(
    @Req() req: any,
    @Query("schoolId") schoolId: string,
    @Query() query: ClassSubjectOfferingQueryDto
  ) {
    const data = await this.service.getOfferings(req.user.sub, schoolId, query);
    return { success: true, data };
  }

  @Get("my-offerings")
  async getMyOfferings(
    @Req() req: any,
    @Query("schoolId") schoolId: string,
    @Query("academicYearId") academicYearId?: string
  ) {
    const data = await this.service.getMyOfferings(req.user.sub, schoolId, academicYearId);
    return { success: true, data };
  }

  @Get("reconciliation-report")
  async getReconciliationReport(
    @Req() req: any,
    @Query("schoolId") schoolId: string,
    @Query() query: ReconciliationReportQueryDto
  ) {
    const data = await this.service.getReconciliationReport(req.user.sub, schoolId, query);
    return { success: true, data };
  }

  @Get(":id")
  async getOfferingById(
    @Req() req: any,
    @Param("id") id: string,
    @Query("schoolId") schoolId: string
  ) {
    const data = await this.service.getOfferingById(req.user.sub, schoolId, id);
    return { success: true, data };
  }

  @Post()
  async createOffering(
    @Req() req: any,
    @Query("schoolId") schoolId: string,
    @Body() dto: CreateClassSubjectOfferingDto
  ) {
    const data = await this.service.createOffering(req.user.sub, schoolId, dto);
    return { success: true, data };
  }

  @Patch(":id")
  async updateOffering(
    @Req() req: any,
    @Param("id") id: string,
    @Query("schoolId") schoolId: string,
    @Body() dto: UpdateClassSubjectOfferingDto
  ) {
    const data = await this.service.updateOffering(req.user.sub, schoolId, id, dto);
    return { success: true, data };
  }

  @Post(":id/deactivate")
  @HttpCode(HttpStatus.OK)
  async deactivateOffering(
    @Req() req: any,
    @Param("id") id: string,
    @Query("schoolId") schoolId: string
  ) {
    const data = await this.service.deactivateOffering(req.user.sub, schoolId, id);
    return { success: true, data };
  }

  @Post(":id/reactivate")
  @HttpCode(HttpStatus.OK)
  async reactivateOffering(
    @Req() req: any,
    @Param("id") id: string,
    @Query("schoolId") schoolId: string
  ) {
    const data = await this.service.reactivateOffering(req.user.sub, schoolId, id);
    return { success: true, data };
  }

  @Delete(":id")
  async deleteOffering(
    @Req() req: any,
    @Param("id") id: string,
    @Query("schoolId") schoolId: string
  ) {
    await this.service.deleteOffering(req.user.sub, schoolId, id);
  }
}
