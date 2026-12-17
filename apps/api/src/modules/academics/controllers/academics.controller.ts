import {
  Controller,
  Get,
  Post,
  Put,
  Patch,
  Delete,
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
  UpdateAcademicYearDto,
  CreateAcademicTermDto,
  UpdateAcademicTermDto,
  CreateClassDto,
  UpdateClassDto,
  CreateClassArmDto,
  UpdateClassArmDto,
  CreateCampusDto,
  UpdateCampusDto,
  AssignCampusUserDto,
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

  @Patch("years/:id")
  async updateYear(
    @Req() req: any,
    @Param("id") yearId: string,
    @Query("schoolId") schoolId: string,
    @Body() dto: UpdateAcademicYearDto,
  ) {
    const data = await this.academicsService.updateAcademicYear(req.user.sub, schoolId, yearId, dto);
    return { success: true, data };
  }

  @Delete("years/:id")
  async deleteYear(
    @Req() req: any,
    @Param("id") yearId: string,
    @Query("schoolId") schoolId: string,
  ) {
    const data = await this.academicsService.deleteAcademicYear(req.user.sub, schoolId, yearId);
    return { success: true, data };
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

  @Patch("terms/:id")
  async updateTerm(
    @Req() req: any,
    @Param("id") termId: string,
    @Query("schoolId") schoolId: string,
    @Body() dto: UpdateAcademicTermDto,
  ) {
    const data = await this.academicsService.updateTerm(req.user.sub, schoolId, termId, dto);
    return { success: true, data };
  }

  @Delete("terms/:id")
  async deleteTerm(
    @Req() req: any,
    @Param("id") termId: string,
    @Query("schoolId") schoolId: string,
  ) {
    const data = await this.academicsService.deleteTerm(req.user.sub, schoolId, termId);
    return { success: true, data };
  }

  // -------------------------------------------------------------
  // CLASSES & ARMS
  // -------------------------------------------------------------

  @Get("classes")
  async getClasses(
    @Req() req: any,
    @Query("schoolId") schoolId: string,
    @Query("status") status?: string,
  ) {
    const data = await this.academicsService.getClasses(req.user.sub, schoolId, status);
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
    @Query("status") status?: string,
  ) {
    const data = await this.academicsService.getArms(req.user.sub, schoolId, classId, status);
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

  @Patch("classes/:classId")
  async updateClass(
    @Req() req: any,
    @Param("classId") classId: string,
    @Query("schoolId") schoolId: string,
    @Body() dto: UpdateClassDto,
  ) {
    const data = await this.academicsService.updateClass(req.user.sub, schoolId, classId, dto);
    return { success: true, data };
  }

  @Delete("classes/:classId")
  async deleteClass(
    @Req() req: any,
    @Param("classId") classId: string,
    @Query("schoolId") schoolId: string,
  ) {
    const data = await this.academicsService.deleteClass(req.user.sub, schoolId, classId);
    return { success: true, data };
  }

  @Patch("arms/:armId")
  async updateArm(
    @Req() req: any,
    @Param("armId") armId: string,
    @Query("schoolId") schoolId: string,
    @Body() dto: UpdateClassArmDto,
  ) {
    const data = await this.academicsService.updateArm(req.user.sub, schoolId, armId, dto);
    return { success: true, data };
  }

  @Delete("arms/:armId")
  async deleteArm(
    @Req() req: any,
    @Param("armId") armId: string,
    @Query("schoolId") schoolId: string,
  ) {
    const data = await this.academicsService.deleteArm(req.user.sub, schoolId, armId);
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

  @Get("campuses/:id")
  async getCampusById(
    @Req() req: any,
    @Param("id") campusId: string,
    @Query("schoolId") schoolId: string,
  ) {
    const data = await this.academicsService.getCampusById(req.user.sub, schoolId, campusId);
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

  @Put("campuses/:id")
  async updateCampus(
    @Req() req: any,
    @Param("id") campusId: string,
    @Query("schoolId") schoolId: string,
    @Body() dto: UpdateCampusDto,
  ) {
    const data = await this.academicsService.updateCampus(req.user.sub, schoolId, campusId, dto);
    return { success: true, data, message: "Campus updated successfully" };
  }

  @Get("campuses/:id/users")
  async getCampusUsers(
    @Req() req: any,
    @Param("id") campusId: string,
    @Query("schoolId") schoolId: string,
  ) {
    const data = await this.academicsService.getCampusUsers(req.user.sub, schoolId, campusId);
    return { success: true, data };
  }

  @Post("campuses/:id/users")
  async assignCampusUser(
    @Req() req: any,
    @Param("id") campusId: string,
    @Query("schoolId") schoolId: string,
    @Body() dto: AssignCampusUserDto,
  ) {
    const data = await this.academicsService.assignCampusUser(
      req.user.sub,
      schoolId,
      campusId,
      dto.userId,
      dto.roleCode
    );
    return { success: true, data, message: "User assigned to campus successfully" };
  }

  @Delete("campuses/:id/users/:userId")
  async revokeCampusUser(
    @Req() req: any,
    @Param("id") campusId: string,
    @Param("userId") targetUserId: string,
    @Query("schoolId") schoolId: string,
  ) {
    const data = await this.academicsService.revokeCampusUser(req.user.sub, schoolId, campusId, targetUserId);
    return { success: true, data, message: "Campus access revoked successfully" };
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

