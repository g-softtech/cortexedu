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
import { SubjectGroupService } from "../services/subject-group.service.js";
import {
  CreateSubjectGroupDto,
  UpdateSubjectGroupDto,
  SubjectGroupQueryDto,
} from "../dto/subject-group.dto.js";
import { JwtAuthGuard } from "../../identity/guards/jwt-auth.guard.js";

@Controller("api/v1/academics/subject-groups")
@UseGuards(JwtAuthGuard)
export class SubjectGroupController {
  constructor(private readonly service: SubjectGroupService) {}

  @Get()
  async getSubjectGroups(
    @Req() req: any,
    @Query("schoolId") schoolId: string,
    @Query() query: SubjectGroupQueryDto
  ) {
    const data = await this.service.getSubjectGroups(req.user.sub, schoolId, query);
    return { success: true, data };
  }

  @Get(":id")
  async getSubjectGroupById(
    @Req() req: any,
    @Param("id") id: string,
    @Query("schoolId") schoolId: string
  ) {
    const data = await this.service.getSubjectGroupById(req.user.sub, schoolId, id);
    return { success: true, data };
  }

  @Post()
  async createSubjectGroup(
    @Req() req: any,
    @Query("schoolId") schoolId: string,
    @Body() dto: CreateSubjectGroupDto
  ) {
    const data = await this.service.createSubjectGroup(req.user.sub, schoolId, dto);
    return { success: true, data };
  }

  @Patch(":id")
  async updateSubjectGroup(
    @Req() req: any,
    @Param("id") id: string,
    @Query("schoolId") schoolId: string,
    @Body() dto: UpdateSubjectGroupDto
  ) {
    const data = await this.service.updateSubjectGroup(req.user.sub, schoolId, id, dto);
    return { success: true, data };
  }

  @Post(":id/archive")
  @HttpCode(HttpStatus.OK)
  async archiveSubjectGroup(
    @Req() req: any,
    @Param("id") id: string,
    @Query("schoolId") schoolId: string
  ) {
    const data = await this.service.archiveSubjectGroup(req.user.sub, schoolId, id);
    return { success: true, data };
  }

  @Delete(":id")
  async deleteSubjectGroup(
    @Req() req: any,
    @Param("id") id: string,
    @Query("schoolId") schoolId: string
  ) {
    await this.service.deleteSubjectGroup(req.user.sub, schoolId, id);
  }
}
