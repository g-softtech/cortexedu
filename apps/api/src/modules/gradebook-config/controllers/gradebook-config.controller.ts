import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Body,
  Param,
  Query,
  Req,
  UseGuards,
  HttpCode,
} from "@nestjs/common";
import { JwtAuthGuard } from "../../identity/guards/jwt-auth.guard.js";
import { GradingScaleService } from "../services/grading-scale.service.js";
import { AssessmentTypeService } from "../services/assessment-type.service.js";
import { AssessmentComponentService } from "../services/assessment-component.service.js";
import { SchoolBrandingService } from "../services/school-branding.service.js";
import { UpdateSchoolBrandingDto } from "../dto/school-branding.dto.js";
import {
  CreateGradingScaleDto,
  UpdateGradingScaleDto,
  BindAcademicGradingConfigDto,
} from "../dto/grading-scale.dto.js";
import {
  CreateAssessmentTypeDto,
  UpdateAssessmentTypeDto,
} from "../dto/assessment-type.dto.js";
import {
  CreateAssessmentComponentDto,
  UpdateAssessmentComponentDto,
  BatchAssessmentComponentsDto,
  QueryAssessmentComponentsDto,
} from "../dto/assessment-component.dto.js";

@Controller("api/v1/academics")
@UseGuards(JwtAuthGuard)
export class GradebookConfigController {
  constructor(
    private readonly scaleService: GradingScaleService,
    private readonly typeService: AssessmentTypeService,
    private readonly componentService: AssessmentComponentService,
    private readonly brandingService: SchoolBrandingService
  ) {}

  // -------------------------------------------------------------
  // GRADING SCALES
  // -------------------------------------------------------------

  @Get("grading-scales")
  async getGradingScales(@Req() req: any, @Query("schoolId") schoolId: string) {
    const data = await this.scaleService.getGradingScales(req.user.sub, schoolId || req.query.schoolId);
    return { success: true, data };
  }

  @Get("grading-scales/:id")
  async getGradingScaleById(
    @Req() req: any,
    @Param("id") id: string,
    @Query("schoolId") schoolId: string
  ) {
    const data = await this.scaleService.getGradingScaleById(req.user.sub, schoolId || req.query.schoolId, id);
    return { success: true, data };
  }

  @Post("grading-scales")
  async createGradingScale(
    @Req() req: any,
    @Query("schoolId") schoolId: string,
    @Body() dto: CreateGradingScaleDto
  ) {
    const targetSchoolId = schoolId || (req.body as any)?.schoolId;
    const data = await this.scaleService.createGradingScale(req.user.sub, targetSchoolId, dto);
    return { success: true, data, message: "Grading scale created successfully" };
  }

  @Put("grading-scales/:id")
  async updateGradingScale(
    @Req() req: any,
    @Param("id") id: string,
    @Query("schoolId") schoolId: string,
    @Body() dto: UpdateGradingScaleDto
  ) {
    const targetSchoolId = schoolId || (req.body as any)?.schoolId;
    const data = await this.scaleService.updateGradingScale(req.user.sub, targetSchoolId, id, dto);
    return { success: true, data, message: "Grading scale updated successfully" };
  }

  @Delete("grading-scales/:id")
  async deleteGradingScale(
    @Req() req: any,
    @Param("id") id: string,
    @Query("schoolId") schoolId: string
  ) {
    const targetSchoolId = schoolId || (req.body as any)?.schoolId;
    const data = await this.scaleService.deleteGradingScale(req.user.sub, targetSchoolId, id);
    return { success: true, data };
  }

  // -------------------------------------------------------------
  // ACADEMIC GRADING CONFIGURATIONS
  // -------------------------------------------------------------

  @Get("grading-configs")
  async getAcademicGradingConfigs(
    @Req() req: any,
    @Query("schoolId") schoolId: string,
    @Query("academicYearId") academicYearId?: string,
    @Query("termId") termId?: string
  ) {
    const data = await this.scaleService.getAcademicGradingConfigs(
      req.user.sub,
      schoolId || req.query.schoolId,
      { academicYearId, termId }
    );
    return { success: true, data };
  }

  @Post("grading-configs")
  async bindAcademicGradingConfig(
    @Req() req: any,
    @Query("schoolId") schoolId: string,
    @Body() dto: BindAcademicGradingConfigDto
  ) {
    const targetSchoolId = schoolId || (req.body as any)?.schoolId;
    const data = await this.scaleService.bindAcademicGradingConfig(req.user.sub, targetSchoolId, dto);
    return { success: true, data, message: "Academic grading configuration saved successfully" };
  }

  // -------------------------------------------------------------
  // ASSESSMENT TYPES CATALOG
  // -------------------------------------------------------------

  @Get("assessment-types")
  async getAssessmentTypes(@Req() req: any, @Query("schoolId") schoolId: string) {
    const data = await this.typeService.getAssessmentTypes(req.user.sub, schoolId || req.query.schoolId);
    return { success: true, data };
  }

  @Get("assessment-types/:id")
  async getAssessmentTypeById(
    @Req() req: any,
    @Param("id") id: string,
    @Query("schoolId") schoolId: string
  ) {
    const data = await this.typeService.getAssessmentTypeById(req.user.sub, schoolId || req.query.schoolId, id);
    return { success: true, data };
  }

  @Post("assessment-types")
  async createAssessmentType(
    @Req() req: any,
    @Query("schoolId") schoolId: string,
    @Body() dto: CreateAssessmentTypeDto
  ) {
    const targetSchoolId = schoolId || (req.body as any)?.schoolId;
    const data = await this.typeService.createAssessmentType(req.user.sub, targetSchoolId, dto);
    return { success: true, data, message: "Assessment type created successfully" };
  }

  @Post("assessment-types/seed-defaults")
  async seedDefaultAssessmentTypes(
    @Req() req: any,
    @Query("schoolId") schoolId: string
  ) {
    const targetSchoolId = schoolId || (req.body as any)?.schoolId;
    const data = await this.typeService.seedDefaultAssessmentTypes(req.user.sub, targetSchoolId);
    return { success: true, data, message: "Default assessment types seeded successfully" };
  }

  @Put("assessment-types/:id")
  async updateAssessmentType(
    @Req() req: any,
    @Param("id") id: string,
    @Query("schoolId") schoolId: string,
    @Body() dto: UpdateAssessmentTypeDto
  ) {
    const targetSchoolId = schoolId || (req.body as any)?.schoolId;
    const data = await this.typeService.updateAssessmentType(req.user.sub, targetSchoolId, id, dto);
    return { success: true, data, message: "Assessment type updated successfully" };
  }

  @Delete("assessment-types/:id")
  async deleteAssessmentType(
    @Req() req: any,
    @Param("id") id: string,
    @Query("schoolId") schoolId: string
  ) {
    const targetSchoolId = schoolId || (req.body as any)?.schoolId;
    const data = await this.typeService.deleteAssessmentType(req.user.sub, targetSchoolId, id);
    return { success: true, data };
  }

  // -------------------------------------------------------------
  // ASSESSMENT COMPONENTS
  // -------------------------------------------------------------

  @Get("assessment-components")
  async getApplicableComponents(
    @Req() req: any,
    @Query("schoolId") schoolId: string,
    @Query("academicYearId") academicYearId: string,
    @Query("termId") termId: string,
    @Query("classId") classId: string,
    @Query("subjectId") subjectId: string,
    @Query("classArmId") classArmId?: string
  ) {
    const targetSchoolId = schoolId || req.query.schoolId;
    const cleanArmId = (classArmId && classArmId.trim() !== "" && classArmId !== "null" && classArmId !== "undefined") ? classArmId : undefined;
    const data = await this.componentService.getApplicableComponents(req.user.sub, targetSchoolId, {
      academicYearId,
      termId,
      classId,
      subjectId,
      classArmId: cleanArmId,
    });
    return { success: true, data };
  }

  @Post("assessment-components/batch")
  @HttpCode(200)
  async batchSaveComponents(
    @Req() req: any,
    @Query("schoolId") schoolId: string,
    @Body() dto: BatchAssessmentComponentsDto
  ) {
    const targetSchoolId = schoolId || (req.body as any)?.schoolId;
    const data = await this.componentService.batchSaveComponents(req.user.sub, targetSchoolId, dto);
    return { success: true, data, message: "Assessment components configured and validated successfully" };
  }

  @Post("assessment-components")
  async createComponent(
    @Req() req: any,
    @Query("schoolId") schoolId: string,
    @Body() dto: CreateAssessmentComponentDto
  ) {
    const targetSchoolId = schoolId || (req.body as any)?.schoolId;
    const data = await this.componentService.createComponent(req.user.sub, targetSchoolId, dto);
    return { success: true, data, message: "Assessment component created successfully" };
  }

  @Put("assessment-components/:id")
  async updateComponent(
    @Req() req: any,
    @Param("id") id: string,
    @Query("schoolId") schoolId: string,
    @Body() dto: UpdateAssessmentComponentDto
  ) {
    const targetSchoolId = schoolId || (req.body as any)?.schoolId;
    const data = await this.componentService.updateComponent(req.user.sub, targetSchoolId, id, dto);
    return { success: true, data, message: "Assessment component updated successfully" };
  }

  @Delete("assessment-components/:id")
  async deleteComponent(
    @Req() req: any,
    @Param("id") id: string,
    @Query("schoolId") schoolId: string
  ) {
    const targetSchoolId = schoolId || (req.body as any)?.schoolId;
    const data = await this.componentService.deleteComponent(req.user.sub, targetSchoolId, id);
    return { success: true, data };
  }

  // -------------------------------------------------------------
  // SCHOOL BRANDING & REPORT CARD SETTINGS / SCHOOL SETTINGS
  // -------------------------------------------------------------

  @Get(["school-branding", "school-settings"])
  async getSchoolBranding(@Req() req: any, @Query("schoolId") schoolId: string) {
    const targetSchoolId = schoolId || req.query?.schoolId;
    const data = await this.brandingService.getBranding(req.user.sub, targetSchoolId);
    return { success: true, data };
  }

  @Put(["school-branding", "school-settings"])
  async updateSchoolBranding(
    @Req() req: any,
    @Query("schoolId") schoolId: string,
    @Body() dto: UpdateSchoolBrandingDto
  ) {
    const targetSchoolId = schoolId || req.query?.schoolId || (req.body as any)?.schoolId;
    const data = await this.brandingService.updateBranding(req.user.sub, targetSchoolId, dto);
    return { success: true, data, message: "School settings updated successfully" };
  }
}
