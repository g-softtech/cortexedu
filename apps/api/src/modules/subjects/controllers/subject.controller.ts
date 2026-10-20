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
import { SubjectService } from "../services/subject.service.js";
import {
  CreateSubjectDto,
  UpdateSubjectDto,
  SubjectQueryDto,
} from "../dto/subject.dto.js";
import { JwtAuthGuard } from "../../identity/guards/jwt-auth.guard.js";

@Controller("api/v1/subjects")
@UseGuards(JwtAuthGuard)
export class SubjectController {
  constructor(private readonly subjectService: SubjectService) {}

  @Get()
  async getSubjects(
    @Req() req: any,
    @Query("schoolId") schoolId: string,
    @Query() query: SubjectQueryDto,
  ) {
    const data = await this.subjectService.getSubjects(
      req.user.sub,
      schoolId,
      query,
    );
    return { success: true, data };
  }

  @Post()
  async createSubject(
    @Req() req: any,
    @Query("schoolId") schoolId: string,
    @Body() dto: CreateSubjectDto,
  ) {
    const data = await this.subjectService.createSubject(
      req.user.sub,
      schoolId,
      dto,
    );
    return { success: true, data };
  }

  @Get(":id")
  async getSubjectById(
    @Req() req: any,
    @Param("id") id: string,
    @Query("schoolId") schoolId: string,
  ) {
    const data = await this.subjectService.getSubjectById(
      req.user.sub,
      schoolId,
      id,
    );
    return { success: true, data };
  }

  @Patch(":id")
  async updateSubject(
    @Req() req: any,
    @Param("id") id: string,
    @Query("schoolId") schoolId: string,
    @Body() dto: UpdateSubjectDto,
  ) {
    const data = await this.subjectService.updateSubject(
      req.user.sub,
      schoolId,
      id,
      dto,
    );
    return { success: true, data };
  }

  @Post(":id/archive")
  @HttpCode(HttpStatus.OK)
  async archiveSubject(
    @Req() req: any,
    @Param("id") id: string,
    @Query("schoolId") schoolId: string,
  ) {
    const data = await this.subjectService.archiveSubject(
      req.user.sub,
      schoolId,
      id,
    );
    return { success: true, data };
  }

  @Post(":id/unarchive")
  @HttpCode(HttpStatus.OK)
  async unarchiveSubject(
    @Req() req: any,
    @Param("id") id: string,
    @Query("schoolId") schoolId: string,
  ) {
    const data = await this.subjectService.unarchiveSubject(
      req.user.sub,
      schoolId,
      id,
    );
    return { success: true, data };
  }

  @Delete(":id")
  async deleteSubject(
    @Req() req: any,
    @Param("id") id: string,
    @Query("schoolId") schoolId: string,
  ) {
    await this.subjectService.deleteSubject(
      req.user.sub,
      schoolId,
      id,
    );
  }
}
