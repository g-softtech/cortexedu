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
  Headers,
  BadRequestException,
} from "@nestjs/common";
import { TimetableService } from "../services/timetable.service.js";
import {
  CreateClassroomVenueDto,
  UpdateClassroomVenueDto,
  ClassroomVenueQueryDto,
} from "../dto/classroom-venue.dto.js";
import {
  CreateBellScheduleDto,
  UpdateBellScheduleDto,
  BellScheduleQueryDto,
  CreateTimetableActivityTypeDto,
} from "../dto/bell-schedule.dto.js";
import {
  CreateTimetableScheduleDto,
  UpdateTimetableScheduleDto,
  PublishTimetableScheduleDto,
  TimetableScheduleQueryDto,
} from "../dto/timetable-schedule.dto.js";
import {
  CreateAllocationEntryDto,
  UpdateAllocationEntryDto,
  BatchAllocationEntriesDto,
  AllocationEntryQueryDto,
} from "../dto/timetable-entry.dto.js";
import { GenerateTimetableDto } from "../dto/timetable-generation.dto.js";

@Controller("api/v1/timetable")
export class TimetableController {
  constructor(private readonly service: TimetableService) {}

  private extractAuth(
    headers: Record<string, string | undefined>,
    querySchoolId?: string
  ): { userId: string; schoolId: string } {
    let userId = headers["x-user-id"] || headers["user-id"];
    let schoolId = querySchoolId || headers["x-school-id"] || headers["school-id"];

    const authHeader = headers["authorization"] || headers["Authorization"];
    if (!userId && authHeader && authHeader.startsWith("Bearer ")) {
      try {
        const token = authHeader.substring(7);
        const parts = token.split(".");
        if (parts.length === 3) {
          const payload = JSON.parse(
            Buffer.from(parts[1], "base64").toString("utf8")
          );
          userId = payload.sub || payload.userId || payload.id;
          if (!schoolId && payload.schoolId) {
            schoolId = payload.schoolId;
          }
        }
      } catch {
        // ignore
      }
    }

    if (!userId || !schoolId) {
      throw new BadRequestException(
        "Missing authentication context (x-user-id and x-school-id headers required)."
      );
    }

    return { userId, schoolId };
  }

  // ---------------------------------------------------------------------------
  // CLASSROOM VENUES
  // ---------------------------------------------------------------------------
  @Post("venues")
  async createVenue(
    @Headers() headers: Record<string, string | undefined>,
    @Query("schoolId") querySchoolId: string | undefined,
    @Body() dto: CreateClassroomVenueDto
  ) {
    const { userId, schoolId } = this.extractAuth(headers, querySchoolId);
    return this.service.createVenue(userId, schoolId, dto);
  }

  @Get("venues")
  async getVenues(
    @Headers() headers: Record<string, string | undefined>,
    @Query("schoolId") querySchoolId: string | undefined,
    @Query() query: ClassroomVenueQueryDto
  ) {
    const { userId, schoolId } = this.extractAuth(headers, querySchoolId);
    return this.service.getVenues(userId, schoolId, query);
  }

  @Get("venues/:id")
  async getVenueById(
    @Headers() headers: Record<string, string | undefined>,
    @Query("schoolId") querySchoolId: string | undefined,
    @Param("id") id: string
  ) {
    const { userId, schoolId } = this.extractAuth(headers, querySchoolId);
    return this.service.getVenueById(userId, schoolId, id);
  }

  @Patch("venues/:id")
  async updateVenue(
    @Headers() headers: Record<string, string | undefined>,
    @Query("schoolId") querySchoolId: string | undefined,
    @Param("id") id: string,
    @Body() dto: UpdateClassroomVenueDto
  ) {
    const { userId, schoolId } = this.extractAuth(headers, querySchoolId);
    return this.service.updateVenue(userId, schoolId, id, dto);
  }

  @Delete("venues/:id")
  async deleteVenue(
    @Headers() headers: Record<string, string | undefined>,
    @Query("schoolId") querySchoolId: string | undefined,
    @Param("id") id: string
  ) {
    const { userId, schoolId } = this.extractAuth(headers, querySchoolId);
    return this.service.deleteVenue(userId, schoolId, id);
  }

  // ---------------------------------------------------------------------------
  // SCHOOL TIMETABLE ACTIVITY TYPES
  // ---------------------------------------------------------------------------
  @Get("activity-types")
  async getActivityTypes(
    @Headers() headers: Record<string, string | undefined>,
    @Query("schoolId") querySchoolId: string | undefined,
    @Query("includeInactive") includeInactive?: string
  ) {
    const { userId, schoolId } = this.extractAuth(headers, querySchoolId);
    return this.service.getActivityTypes(userId, schoolId, includeInactive === "true");
  }

  @Post("activity-types")
  async createActivityType(
    @Headers() headers: Record<string, string | undefined>,
    @Query("schoolId") querySchoolId: string | undefined,
    @Body() dto: CreateTimetableActivityTypeDto
  ) {
    const { userId, schoolId } = this.extractAuth(headers, querySchoolId);
    return this.service.createActivityType(userId, schoolId, dto);
  }

  @Delete("activity-types/:id")
  async deactivateActivityType(
    @Headers() headers: Record<string, string | undefined>,
    @Query("schoolId") querySchoolId: string | undefined,
    @Param("id") id: string
  ) {
    const { userId, schoolId } = this.extractAuth(headers, querySchoolId);
    return this.service.deactivateActivityType(userId, schoolId, id);
  }

  // ---------------------------------------------------------------------------
  // BELL SCHEDULES
  // ---------------------------------------------------------------------------
  @Post("bell-schedules")
  async createBellSchedule(
    @Headers() headers: Record<string, string | undefined>,
    @Query("schoolId") querySchoolId: string | undefined,
    @Body() dto: CreateBellScheduleDto
  ) {
    const { userId, schoolId } = this.extractAuth(headers, querySchoolId);
    return this.service.createBellSchedule(userId, schoolId, dto);
  }

  @Get("bell-schedules")
  async getBellSchedules(
    @Headers() headers: Record<string, string | undefined>,
    @Query("schoolId") querySchoolId: string | undefined,
    @Query() query: BellScheduleQueryDto
  ) {
    const { userId, schoolId } = this.extractAuth(headers, querySchoolId);
    return this.service.getBellSchedules(userId, schoolId, query);
  }

  @Get("bell-schedules/:id")
  async getBellScheduleById(
    @Headers() headers: Record<string, string | undefined>,
    @Query("schoolId") querySchoolId: string | undefined,
    @Param("id") id: string
  ) {
    const { userId, schoolId } = this.extractAuth(headers, querySchoolId);
    return this.service.getBellScheduleById(userId, schoolId, id);
  }

  @Patch("bell-schedules/:id")
  async updateBellSchedule(
    @Headers() headers: Record<string, string | undefined>,
    @Query("schoolId") querySchoolId: string | undefined,
    @Param("id") id: string,
    @Body() dto: UpdateBellScheduleDto
  ) {
    const { userId, schoolId } = this.extractAuth(headers, querySchoolId);
    return this.service.updateBellSchedule(userId, schoolId, id, dto);
  }

  @Delete("bell-schedules/:id")
  async deleteBellSchedule(
    @Headers() headers: Record<string, string | undefined>,
    @Query("schoolId") querySchoolId: string | undefined,
    @Param("id") id: string
  ) {
    const { userId, schoolId } = this.extractAuth(headers, querySchoolId);
    return this.service.deleteBellSchedule(userId, schoolId, id);
  }

  // ---------------------------------------------------------------------------
  // TIMETABLE SCHEDULES
  // ---------------------------------------------------------------------------
  @Post("schedules")
  async createSchedule(
    @Headers() headers: Record<string, string | undefined>,
    @Query("schoolId") querySchoolId: string | undefined,
    @Body() dto: CreateTimetableScheduleDto
  ) {
    const { userId, schoolId } = this.extractAuth(headers, querySchoolId);
    return this.service.createSchedule(userId, schoolId, dto);
  }

  @Get("schedules")
  async getSchedules(
    @Headers() headers: Record<string, string | undefined>,
    @Query("schoolId") querySchoolId: string | undefined,
    @Query() query: TimetableScheduleQueryDto
  ) {
    const { userId, schoolId } = this.extractAuth(headers, querySchoolId);
    return this.service.getSchedules(userId, schoolId, query);
  }

  @Get("schedules/:id")
  async getScheduleById(
    @Headers() headers: Record<string, string | undefined>,
    @Query("schoolId") querySchoolId: string | undefined,
    @Param("id") id: string
  ) {
    const { userId, schoolId } = this.extractAuth(headers, querySchoolId);
    return this.service.getScheduleById(userId, schoolId, id);
  }

  @Patch("schedules/:id")
  async updateSchedule(
    @Headers() headers: Record<string, string | undefined>,
    @Query("schoolId") querySchoolId: string | undefined,
    @Param("id") id: string,
    @Body() dto: UpdateTimetableScheduleDto
  ) {
    const { userId, schoolId } = this.extractAuth(headers, querySchoolId);
    return this.service.updateSchedule(userId, schoolId, id, dto);
  }

  @Delete("schedules/:id")
  async deleteSchedule(
    @Headers() headers: Record<string, string | undefined>,
    @Query("schoolId") querySchoolId: string | undefined,
    @Param("id") id: string
  ) {
    const { userId, schoolId } = this.extractAuth(headers, querySchoolId);
    return this.service.deleteSchedule(userId, schoolId, id);
  }

  // ---------------------------------------------------------------------------
  // ALLOCATION ENTRIES
  // ---------------------------------------------------------------------------
  @Post("schedules/:id/entries")
  async createEntry(
    @Headers() headers: Record<string, string | undefined>,
    @Query("schoolId") querySchoolId: string | undefined,
    @Param("id") scheduleId: string,
    @Body() dto: CreateAllocationEntryDto
  ) {
    const { userId, schoolId } = this.extractAuth(headers, querySchoolId);
    return this.service.createEntry(userId, schoolId, scheduleId, dto);
  }

  @Post("schedules/:id/entries/batch")
  async batchCreateEntries(
    @Headers() headers: Record<string, string | undefined>,
    @Query("schoolId") querySchoolId: string | undefined,
    @Param("id") scheduleId: string,
    @Body() dto: BatchAllocationEntriesDto
  ) {
    const { userId, schoolId } = this.extractAuth(headers, querySchoolId);
    return this.service.batchCreateEntries(userId, schoolId, scheduleId, dto);
  }

  @Get("schedules/:id/entries")
  async getEntries(
    @Headers() headers: Record<string, string | undefined>,
    @Query("schoolId") querySchoolId: string | undefined,
    @Param("id") scheduleId: string,
    @Query() query: AllocationEntryQueryDto
  ) {
    const { userId, schoolId } = this.extractAuth(headers, querySchoolId);
    return this.service.getEntries(userId, schoolId, scheduleId, query);
  }

  @Patch("schedules/:id/entries/:entryId")
  async updateEntry(
    @Headers() headers: Record<string, string | undefined>,
    @Query("schoolId") querySchoolId: string | undefined,
    @Param("id") scheduleId: string,
    @Param("entryId") entryId: string,
    @Body() dto: UpdateAllocationEntryDto
  ) {
    const { userId, schoolId } = this.extractAuth(headers, querySchoolId);
    return this.service.updateEntry(userId, schoolId, scheduleId, entryId, dto);
  }

  @Delete("schedules/:id/entries/:entryId")
  async deleteEntry(
    @Headers() headers: Record<string, string | undefined>,
    @Query("schoolId") querySchoolId: string | undefined,
    @Param("id") scheduleId: string,
    @Param("entryId") entryId: string
  ) {
    const { userId, schoolId } = this.extractAuth(headers, querySchoolId);
    return this.service.deleteEntry(userId, schoolId, scheduleId, entryId);
  }

  // ---------------------------------------------------------------------------
  // CONFLICTS & AUTOMATED GENERATION
  // ---------------------------------------------------------------------------
  @Post("schedules/:id/conflicts")
  async analyzeConflicts(
    @Headers() headers: Record<string, string | undefined>,
    @Query("schoolId") querySchoolId: string | undefined,
    @Param("id") scheduleId: string
  ) {
    const { userId, schoolId } = this.extractAuth(headers, querySchoolId);
    return this.service.analyzeConflicts(userId, schoolId, scheduleId);
  }

  @Post("schedules/:id/generate")
  async generateTimetable(
    @Headers() headers: Record<string, string | undefined>,
    @Query("schoolId") querySchoolId: string | undefined,
    @Param("id") scheduleId: string,
    @Body() dto: GenerateTimetableDto
  ) {
    const { userId, schoolId } = this.extractAuth(headers, querySchoolId);
    return this.service.generateTimetable(userId, schoolId, scheduleId, dto);
  }

  // ---------------------------------------------------------------------------
  // LIFECYCLE (STORED PROCEDURES)
  // ---------------------------------------------------------------------------
  @Post("schedules/:id/publish")
  async publishSchedule(
    @Headers() headers: Record<string, string | undefined>,
    @Query("schoolId") querySchoolId: string | undefined,
    @Param("id") scheduleId: string,
    @Body() dto: PublishTimetableScheduleDto
  ) {
    const { userId, schoolId } = this.extractAuth(headers, querySchoolId);
    return this.service.publishSchedule(userId, schoolId, scheduleId, dto);
  }

  @Post("schedules/:id/archive")
  async archiveSchedule(
    @Headers() headers: Record<string, string | undefined>,
    @Query("schoolId") querySchoolId: string | undefined,
    @Param("id") scheduleId: string
  ) {
    const { userId, schoolId } = this.extractAuth(headers, querySchoolId);
    return this.service.archiveSchedule(userId, schoolId, scheduleId);
  }

  // ---------------------------------------------------------------------------
  // TIMETABLE VIEWS
  // ---------------------------------------------------------------------------
  @Get("view/class/:classId")
  async getClassTimetable(
    @Req() req: any,
    @Headers() headers: Record<string, string | undefined>,
    @Query("schoolId") querySchoolId: string | undefined,
    @Query("termId") queryTermId: string | undefined,
    @Query("academicTermId") queryAcademicTermId: string | undefined,
    @Query("armId") armId: string | undefined,
    @Param("classId") classId: string
  ) {
    const { userId, schoolId } = this.extractAuth(headers, querySchoolId);
    const termId = queryTermId || queryAcademicTermId;
    if (!termId) throw new BadRequestException("termId query parameter required.");
    const authenticatedStudentId = req?.user?.studentId;
    return this.service.getClassTimetable(userId, schoolId, termId, classId, armId, authenticatedStudentId);
  }

  @Get("view/teacher/:staffProfileId")
  async getTeacherTimetable(
    @Headers() headers: Record<string, string | undefined>,
    @Query("schoolId") querySchoolId: string | undefined,
    @Query("termId") queryTermId: string | undefined,
    @Query("academicTermId") queryAcademicTermId: string | undefined,
    @Param("staffProfileId") staffProfileId: string
  ) {
    const { userId, schoolId } = this.extractAuth(headers, querySchoolId);
    const termId = queryTermId || queryAcademicTermId;
    if (!termId) throw new BadRequestException("termId query parameter required.");
    return this.service.getTeacherTimetable(userId, schoolId, termId, staffProfileId);
  }

  @Get("view/venue/:venueId")
  async getVenueTimetable(
    @Headers() headers: Record<string, string | undefined>,
    @Query("schoolId") querySchoolId: string | undefined,
    @Query("termId") queryTermId: string | undefined,
    @Query("academicTermId") queryAcademicTermId: string | undefined,
    @Param("venueId") venueId: string
  ) {
    const { userId, schoolId } = this.extractAuth(headers, querySchoolId);
    const termId = queryTermId || queryAcademicTermId;
    if (!termId) throw new BadRequestException("termId query parameter required.");
    return this.service.getVenueTimetable(userId, schoolId, termId, venueId);
  }
}
