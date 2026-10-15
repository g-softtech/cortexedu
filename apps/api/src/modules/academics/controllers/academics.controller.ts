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
} from "@nestjs/common";
import { AcademicsService } from "../services/academics.service.js";
import {
  CreateAcademicYearDto,
  CreateAcademicTermDto,
  CreateClassDto,
  CreateClassArmDto,
  CreateCampusDto,
} from "../dto/academics.dto.js";
import { JwtAuthGuard } from "../../identity/guards/jwt-auth.guard.js";

@Controller("api/v1/academics")
@UseGuards(JwtAuthGuard)
export class AcademicsController {
  constructor(private readonly academicsService: AcademicsService) {}

  // -------------------------------------------------------------
  // ACADEMIC YEARS
  // -------------------------------------------------------------

  @Get("years")
  async getYears(@Req() req: any, @Query("schoolId") schoolId: string) {
    const data = await this.academicsService.getAcademicYears(req.user.sub, schoolId);
    return { success: true, data };
  }

  @Post("years")
  async createYear(
    @Req() req: any,
    @Query("schoolId") schoolId: string,
    @Body() dto: CreateAcademicYearDto,
  ) {
    const data = await this.academicsService.createAcademicYear(req.user.sub, schoolId, dto);
    return { success: true, data };
  }

  @Post("years/:id/set-current")
  @HttpCode(200)
  async setCurrentYear(
    @Req() req: any,
    @Param("id") yearId: string,
    @Query("schoolId") schoolId: string,
  ) {
    const data = await this.academicsService.setCurrentAcademicYear(req.user.sub, schoolId, yearId);
    return { success: true, data, message: "Academic Year marked as current" };
  }

  // -------------------------------------------------------------
  // ACADEMIC TERMS
  // -------------------------------------------------------------

  @Get("terms")
  async getTerms(
    @Req() req: any,
    @Query("schoolId") schoolId: string,
    @Query("academicYearId") academicYearId?: string,
  ) {
    const data = await this.academicsService.getTerms(req.user.sub, schoolId, academicYearId);
    return { success: true, data };
  }

  @Post("terms")
  async createTerm(
    @Req() req: any,
    @Query("schoolId") schoolId: string,
    @Body() dto: CreateAcademicTermDto,
  ) {
    const data = await this.academicsService.createTerm(req.user.sub, schoolId, dto);
    return { success: true, data };
  }

  @Post("terms/:id/set-current")
  @HttpCode(200)
  async setCurrentTerm(
    @Req() req: any,
    @Param("id") termId: string,
    @Query("schoolId") schoolId: string,
  ) {
    const data = await this.academicsService.setCurrentTerm(req.user.sub, schoolId, termId);
    return { success: true, data, message: "Academic Term marked as current" };
  }

  // -------------------------------------------------------------
  // CLASSES & ARMS
  // -------------------------------------------------------------

  @Get("classes")
  async getClasses(@Req() req: any, @Query("schoolId") schoolId: string) {
    const data = await this.academicsService.getClasses(req.user.sub, schoolId);
    return { success: true, data };
  }

  @Post("classes")
  async createClass(
    @Req() req: any,
    @Query("schoolId") schoolId: string,
    @Body() dto: CreateClassDto,
  ) {
    const data = await this.academicsService.createClass(req.user.sub, schoolId, dto);
    return { success: true, data };
  }

  @Get("classes/:classId/arms")
  async getArms(
    @Req() req: any,
    @Param("classId") classId: string,
    @Query("schoolId") schoolId: string,
  ) {
    const data = await this.academicsService.getArms(req.user.sub, schoolId, classId);
    return { success: true, data };
  }

  @Post("classes/:classId/arms")
  async createArm(
    @Req() req: any,
    @Param("classId") classId: string,
    @Query("schoolId") schoolId: string,
    @Body() dto: CreateClassArmDto,
  ) {
    const data = await this.academicsService.createArm(req.user.sub, schoolId, classId, dto);
    return { success: true, data };
  }

  // -------------------------------------------------------------
  // CAMPUSES
  // -------------------------------------------------------------

  @Get("campuses")
  async getCampuses(@Req() req: any, @Query("schoolId") schoolId: string) {
    const data = await this.academicsService.getCampuses(req.user.sub, schoolId);
    return { success: true, data };
  }

  @Post("campuses")
  async createCampus(
    @Req() req: any,
    @Query("schoolId") schoolId: string,
    @Body() dto: CreateCampusDto,
  ) {
    const data = await this.academicsService.createCampus(req.user.sub, schoolId, dto);
    return { success: true, data };
  }

  // -------------------------------------------------------------
  // CLASS ROSTER (Step 5B)
  // -------------------------------------------------------------

  @Get("classes/:classId/roster")
  async getClassRoster(
    @Req() req: any,
    @Param("classId") classId: string,
    @Query("schoolId") schoolId: string,
    @Query("academicYearId") academicYearId?: string,
    @Query("classArmId") classArmId?: string,
    @Query("campusId") campusId?: string,
    @Query("search") search?: string,
    @Query("page") page?: string,
    @Query("limit") limit?: string,
  ) {
    const data = await this.academicsService.getClassRoster(req.user.sub, schoolId, classId, {
      academicYearId,
      classArmId,
      campusId,
      search,
      page: page ? parseInt(page, 10) : undefined,
      limit: limit ? parseInt(limit, 10) : undefined,
    });
    return { success: true, data };
  }
}

