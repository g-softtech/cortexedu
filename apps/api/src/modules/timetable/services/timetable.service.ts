import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
  ConflictException,
} from "@nestjs/common";
import {
  PlatformRole,
  TimetableScheduleStatus,
  DayOfWeek,
  PeriodSlotType,
  db,
} from "@schoolos/database";
import { TimetableRepository } from "../repositories/timetable.repository.js";
import { ConflictDetectorService } from "./conflict-detector.service.js";
import { TimetableGeneratorService } from "./timetable-generator.service.js";
import {
  CreateClassroomVenueDto,
  UpdateClassroomVenueDto,
  ClassroomVenueQueryDto,
} from "../dto/classroom-venue.dto.js";
import {
  CreateBellScheduleDto,
  UpdateBellScheduleDto,
  BellScheduleQueryDto,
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

function parseTimeToMinutes(timeStr: string): number {
  const [hours, minutes] = timeStr.split(":").map(Number);
  return hours * 60 + minutes;
}

@Injectable()
export class TimetableService {
  constructor(
    private readonly repo: TimetableRepository,
    private readonly conflictDetector: ConflictDetectorService,
    private readonly generator: TimetableGeneratorService
  ) {}

  // ---------------------------------------------------------------------------
  // AUTH & TENANCY AUTHORIZATION
  // ---------------------------------------------------------------------------
  async authorizeUser(userId: string, schoolId: string) {
    const user = await this.repo.findUserWithRoles(userId);
    if (!user) throw new ForbiddenException("User not found.");

    const isSuperAdmin = user.platformRole === PlatformRole.SUPER_ADMIN;
    const access = user.schoolAccess.find((a) => a.schoolId === schoolId);

    let tenantId: string;
    if (!access) {
      if (isSuperAdmin) {
        const school = await db.school.findUnique({ where: { id: schoolId } });
        if (!school) throw new NotFoundException("School not found.");
        tenantId = school.tenantId;
      } else {
        throw new ForbiddenException("No access to this school.");
      }
    } else {
      tenantId = access.tenantId;
    }

    const membership = user.tenantMemberships.find((m) => m.tenantId === tenantId);
    const roles =
      membership?.roleAssignments
        .flatMap((ra) => [
          ra.role.code?.toUpperCase(),
          ra.role.name?.toUpperCase(),
        ])
        .filter(Boolean) as string[] || [];

    const isTenantAdmin =
      roles.includes("TENANT_ADMIN") || roles.includes("TENANT ADMIN");
    const isSchoolAdmin =
      roles.includes("SCHOOL_ADMIN") ||
      roles.includes("SCHOOL ADMIN") ||
      roles.includes("ADMIN") ||
      roles.includes("PRINCIPAL") ||
      roles.includes("HEAD_TEACHER");
    const isTeacher = roles.includes("TEACHER");
    const isAdmin = isSuperAdmin || isTenantAdmin || isSchoolAdmin;

    return {
      userId,
      tenantId,
      schoolId,
      isAdmin,
      isTeacher,
      roles,
    };
  }

  // ---------------------------------------------------------------------------
  // CLASSROOM VENUES
  // ---------------------------------------------------------------------------
  async createVenue(userId: string, schoolId: string, dto: CreateClassroomVenueDto) {
    const auth = await this.authorizeUser(userId, schoolId);
    if (!auth.isAdmin) {
      throw new ForbiddenException("Only administrators can manage classroom venues.");
    }
    return this.repo.createVenue(auth.tenantId, schoolId, dto);
  }

  async getVenues(userId: string, schoolId: string, query: ClassroomVenueQueryDto) {
    const auth = await this.authorizeUser(userId, schoolId);
    return this.repo.findVenues(auth.tenantId, schoolId, query);
  }

  async getVenueById(userId: string, schoolId: string, id: string) {
    const auth = await this.authorizeUser(userId, schoolId);
    const venue = await this.repo.findVenueById(auth.tenantId, schoolId, id);
    if (!venue) throw new NotFoundException("Classroom venue not found.");
    return venue;
  }

  async updateVenue(
    userId: string,
    schoolId: string,
    id: string,
    dto: UpdateClassroomVenueDto
  ) {
    const auth = await this.authorizeUser(userId, schoolId);
    if (!auth.isAdmin) {
      throw new ForbiddenException("Only administrators can manage classroom venues.");
    }
    await this.repo.updateVenue(auth.tenantId, schoolId, id, dto);
    return this.getVenueById(userId, schoolId, id);
  }

  async deleteVenue(userId: string, schoolId: string, id: string) {
    const auth = await this.authorizeUser(userId, schoolId);
    if (!auth.isAdmin) {
      throw new ForbiddenException("Only administrators can delete classroom venues.");
    }
    await this.repo.deleteVenue(auth.tenantId, schoolId, id);
    return { success: true };
  }

  // ---------------------------------------------------------------------------
  // BELL SCHEDULES & SLOTS
  // ---------------------------------------------------------------------------
  async createBellSchedule(
    userId: string,
    schoolId: string,
    dto: CreateBellScheduleDto
  ) {
    const auth = await this.authorizeUser(userId, schoolId);
    if (!auth.isAdmin) {
      throw new ForbiddenException("Only administrators can manage bell schedules.");
    }

    const slots = dto.slots.map((s) => ({
      name: s.name,
      periodOrder: s.periodOrder,
      slotType: s.slotType || PeriodSlotType.LESSON,
      dayOfWeek: s.dayOfWeek,
      startTime: s.startTime,
      endTime: s.endTime,
      startMinute: parseTimeToMinutes(s.startTime),
      endMinute: parseTimeToMinutes(s.endTime),
    }));

    const bell = await this.repo.createBellSchedule(auth.tenantId, schoolId, {
      ...dto,
      slots,
    });
    if (bell) {
      return {
        ...bell,
        slots: (bell as any).periodSlots || [],
      };
    }
    return bell;
  }

  async getBellSchedules(
    userId: string,
    schoolId: string,
    query: BellScheduleQueryDto
  ) {
    const auth = await this.authorizeUser(userId, schoolId);
    const bells = await this.repo.findBellSchedules(auth.tenantId, schoolId, query);
    return bells.map((b: any) => ({
      ...b,
      slots: b.periodSlots || [],
    }));
  }

  async getBellScheduleById(userId: string, schoolId: string, id: string) {
    const auth = await this.authorizeUser(userId, schoolId);
    const bell = await this.repo.findBellScheduleById(auth.tenantId, schoolId, id);
    if (!bell) throw new NotFoundException("Bell schedule not found.");
    return {
      ...bell,
      slots: (bell as any).periodSlots || [],
    };
  }

  async updateBellSchedule(
    userId: string,
    schoolId: string,
    id: string,
    dto: UpdateBellScheduleDto
  ) {
    const auth = await this.authorizeUser(userId, schoolId);
    if (!auth.isAdmin) {
      throw new ForbiddenException("Only administrators can manage bell schedules.");
    }

    const slots = dto.slots?.map((s) => ({
      name: s.name,
      periodOrder: s.periodOrder,
      slotType: s.slotType || PeriodSlotType.LESSON,
      dayOfWeek: s.dayOfWeek,
      startTime: s.startTime,
      endTime: s.endTime,
      startMinute: parseTimeToMinutes(s.startTime),
      endMinute: parseTimeToMinutes(s.endTime),
    }));

    const bell = await this.repo.updateBellSchedule(auth.tenantId, schoolId, id, {
      ...dto,
      slots,
    });
    if (bell) {
      return {
        ...bell,
        slots: (bell as any).periodSlots || [],
      };
    }
    return bell;
  }

  async deleteBellSchedule(userId: string, schoolId: string, id: string) {
    const auth = await this.authorizeUser(userId, schoolId);
    if (!auth.isAdmin) {
      throw new ForbiddenException("Only administrators can delete bell schedules.");
    }
    await this.repo.deleteBellSchedule(auth.tenantId, schoolId, id);
    return { success: true };
  }

  // ---------------------------------------------------------------------------
  // TIMETABLE SCHEDULES (MASTER HEADER & LIFECYCLE)
  // ---------------------------------------------------------------------------
  async createSchedule(
    userId: string,
    schoolId: string,
    dto: CreateTimetableScheduleDto
  ) {
    const auth = await this.authorizeUser(userId, schoolId);
    if (!auth.isAdmin) {
      throw new ForbiddenException("Only administrators can create timetable schedules.");
    }
    return this.repo.createSchedule(auth.tenantId, schoolId, dto);
  }

  async getSchedules(
    userId: string,
    schoolId: string,
    query: TimetableScheduleQueryDto
  ) {
    const auth = await this.authorizeUser(userId, schoolId);
    return this.repo.findSchedules(auth.tenantId, schoolId, query);
  }

  async getScheduleById(userId: string, schoolId: string, id: string) {
    const auth = await this.authorizeUser(userId, schoolId);
    const schedule = await this.repo.findScheduleById(auth.tenantId, schoolId, id);
    if (!schedule) throw new NotFoundException("Timetable schedule not found.");
    return schedule;
  }

  async updateSchedule(
    userId: string,
    schoolId: string,
    id: string,
    dto: UpdateTimetableScheduleDto
  ) {
    const auth = await this.authorizeUser(userId, schoolId);
    if (!auth.isAdmin) {
      throw new ForbiddenException("Only administrators can update timetable schedules.");
    }
    const schedule = await this.getScheduleById(userId, schoolId, id);
    if (schedule.status !== TimetableScheduleStatus.DRAFT) {
      throw new BadRequestException("Only DRAFT schedules can be updated.");
    }
    await this.repo.updateSchedule(auth.tenantId, schoolId, id, dto);
    return this.getScheduleById(userId, schoolId, id);
  }

  async deleteSchedule(userId: string, schoolId: string, id: string) {
    const auth = await this.authorizeUser(userId, schoolId);
    if (!auth.isAdmin) {
      throw new ForbiddenException("Only administrators can delete timetable schedules.");
    }
    const schedule = await this.getScheduleById(userId, schoolId, id);
    if (schedule.status !== TimetableScheduleStatus.DRAFT) {
      throw new BadRequestException("Only DRAFT schedules can be deleted.");
    }
    await this.repo.deleteSchedule(auth.tenantId, schoolId, id);
    return { success: true };
  }

  // ---------------------------------------------------------------------------
  // ALLOCATION ENTRIES
  // ---------------------------------------------------------------------------
  async createEntry(
    userId: string,
    schoolId: string,
    scheduleId: string,
    dto: CreateAllocationEntryDto
  ) {
    const auth = await this.authorizeUser(userId, schoolId);
    if (!auth.isAdmin) {
      throw new ForbiddenException("Only administrators can modify timetable allocations.");
    }

    const schedule = await this.getScheduleById(userId, schoolId, scheduleId);
    if (schedule.status !== TimetableScheduleStatus.DRAFT) {
      throw new BadRequestException("Allocations can only be added to DRAFT schedules.");
    }

    const startMinute = parseTimeToMinutes(dto.startTime);
    const endMinute = parseTimeToMinutes(dto.endTime);
    if (startMinute >= endMinute) {
      throw new BadRequestException("startTime must be earlier than endTime.");
    }

    return this.repo.createEntry(auth.tenantId, schoolId, {
      ...dto,
      scheduleId,
      academicYearId: schedule.academicYearId,
      academicTermId: schedule.academicTermId,
      startMinute,
      endMinute,
    });
  }

  async batchCreateEntries(
    userId: string,
    schoolId: string,
    scheduleId: string,
    dto: BatchAllocationEntriesDto
  ) {
    const auth = await this.authorizeUser(userId, schoolId);
    if (!auth.isAdmin) {
      throw new ForbiddenException("Only administrators can modify timetable allocations.");
    }

    const schedule = await this.getScheduleById(userId, schoolId, scheduleId);
    if (schedule.status !== TimetableScheduleStatus.DRAFT) {
      throw new BadRequestException("Allocations can only be added to DRAFT schedules.");
    }

    const prepared = dto.entries.map((e) => {
      const startMinute = parseTimeToMinutes(e.startTime);
      const endMinute = parseTimeToMinutes(e.endTime);
      if (startMinute >= endMinute) {
        throw new BadRequestException(`startTime ${e.startTime} must be earlier than endTime ${e.endTime}`);
      }
      return {
        ...e,
        scheduleId,
        academicYearId: schedule.academicYearId,
        academicTermId: schedule.academicTermId,
        startMinute,
        endMinute,
      };
    });

    const result = await this.repo.createManyEntries(auth.tenantId, schoolId, prepared);
    return { count: result.count, success: true };
  }

  async getEntries(
    userId: string,
    schoolId: string,
    scheduleId: string,
    query: AllocationEntryQueryDto
  ) {
    const auth = await this.authorizeUser(userId, schoolId);
    await this.getScheduleById(userId, schoolId, scheduleId);
    return this.repo.findEntries(auth.tenantId, schoolId, scheduleId, query);
  }

  async updateEntry(
    userId: string,
    schoolId: string,
    scheduleId: string,
    entryId: string,
    dto: UpdateAllocationEntryDto
  ) {
    const auth = await this.authorizeUser(userId, schoolId);
    if (!auth.isAdmin) {
      throw new ForbiddenException("Only administrators can modify timetable allocations.");
    }

    const schedule = await this.getScheduleById(userId, schoolId, scheduleId);
    if (schedule.status !== TimetableScheduleStatus.DRAFT) {
      throw new BadRequestException("Allocations can only be modified on DRAFT schedules.");
    }

    const entry = await this.repo.findEntryById(auth.tenantId, schoolId, entryId);
    if (!entry || entry.scheduleId !== scheduleId) {
      throw new NotFoundException("Allocation entry not found.");
    }

    const updateData: any = { ...dto };
    if (dto.startTime) updateData.startMinute = parseTimeToMinutes(dto.startTime);
    if (dto.endTime) updateData.endMinute = parseTimeToMinutes(dto.endTime);

    return this.repo.updateEntry(auth.tenantId, schoolId, entryId, updateData);
  }

  async deleteEntry(
    userId: string,
    schoolId: string,
    scheduleId: string,
    entryId: string
  ) {
    const auth = await this.authorizeUser(userId, schoolId);
    if (!auth.isAdmin) {
      throw new ForbiddenException("Only administrators can modify timetable allocations.");
    }

    const schedule = await this.getScheduleById(userId, schoolId, scheduleId);
    if (schedule.status !== TimetableScheduleStatus.DRAFT) {
      throw new BadRequestException("Allocations can only be deleted from DRAFT schedules.");
    }

    await this.repo.deleteEntry(auth.tenantId, schoolId, entryId);
    return { success: true };
  }

  // ---------------------------------------------------------------------------
  // CONFLICT DETECTION & PUBLISHABLE AUDIT
  // ---------------------------------------------------------------------------
  async analyzeConflicts(userId: string, schoolId: string, scheduleId: string) {
    const auth = await this.authorizeUser(userId, schoolId);
    const schedule = await this.getScheduleById(userId, schoolId, scheduleId);
    const entries = await this.repo.findEntries(auth.tenantId, schoolId, scheduleId, {});

    // Lookup curriculum offerings for soft conflict checks
    const classes = await this.repo.findClassesWithCurriculum(
      auth.tenantId,
      schoolId,
      schedule.academicYearId
    );

    const curriculumOfferings: any[] = [];
    for (const c of classes) {
      for (const off of c.subjectOfferings || []) {
        curriculumOfferings.push({
          classId: c.id,
          subjectId: off.subjectId,
          periodsPerWeek: off.periodsPerWeek,
          className: c.name,
          subjectName: off.subject?.name,
        });
      }
    }

    return this.conflictDetector.analyzeSchedule({
      id: schedule.id,
      name: schedule.name,
      status: schedule.status,
      campusId: schedule.campusId,
      entries,
      curriculumOfferings,
    });
  }

  // ---------------------------------------------------------------------------
  // TIMETABLE GENERATION ENGINE (40-PERIOD MODEL)
  // ---------------------------------------------------------------------------
  async generateTimetable(
    userId: string,
    schoolId: string,
    scheduleId: string,
    dto: GenerateTimetableDto
  ) {
    const auth = await this.authorizeUser(userId, schoolId);
    if (!auth.isAdmin) {
      throw new ForbiddenException("Only administrators can run automated timetable generation.");
    }
    return this.generator.generateSchedule(auth.tenantId, schoolId, scheduleId, dto);
  }

  // ---------------------------------------------------------------------------
  // SCHEDULE PUBLICATION & ARCHIVAL (STORED PROCEDURES)
  // ---------------------------------------------------------------------------
  async publishSchedule(
    userId: string,
    schoolId: string,
    scheduleId: string,
    dto: PublishTimetableScheduleDto
  ) {
    const auth = await this.authorizeUser(userId, schoolId);
    if (!auth.isAdmin) {
      throw new ForbiddenException("Only administrators can publish timetable schedules.");
    }

    const schedule = await this.getScheduleById(userId, schoolId, scheduleId);
    if (schedule.status !== TimetableScheduleStatus.DRAFT) {
      throw new BadRequestException("Only DRAFT schedules can be published.");
    }

    // Preflight: run conflict analysis
    const conflictResult = await this.analyzeConflicts(userId, schoolId, scheduleId);
    if (conflictResult.hardConflictCount > 0) {
      throw new BadRequestException({
        message: "Cannot publish timetable schedule with blocking hard conflicts.",
        conflicts: conflictResult.hardConflicts,
      });
    }

    // Call verified database stored procedure
    try {
      const published = await this.repo.publishScheduleViaProcedure(
        auth.tenantId,
        schoolId,
        schedule.academicTermId,
        scheduleId,
        userId,
        dto.expectedPredecessorId || null
      );
      return published;
    } catch (err: any) {
      throw new ConflictException(
        `Database publication procedure failed: ${err.message}`
      );
    }
  }

  async archiveSchedule(userId: string, schoolId: string, scheduleId: string) {
    const auth = await this.authorizeUser(userId, schoolId);
    if (!auth.isAdmin) {
      throw new ForbiddenException("Only administrators can archive timetable schedules.");
    }

    const schedule = await this.getScheduleById(userId, schoolId, scheduleId);
    if (schedule.status !== TimetableScheduleStatus.PUBLISHED) {
      throw new BadRequestException("Only PUBLISHED schedules can be archived.");
    }

    // Call verified database stored procedure
    try {
      const archived = await this.repo.archiveScheduleViaProcedure(
        auth.tenantId,
        schoolId,
        scheduleId,
        userId
      );
      return archived;
    } catch (err: any) {
      throw new ConflictException(
        `Database archival procedure failed: ${err.message}`
      );
    }
  }

  // ---------------------------------------------------------------------------
  // PUBLISHED TIMETABLE VIEWS
  // ---------------------------------------------------------------------------
  async getClassTimetable(
    userId: string,
    schoolId: string,
    academicTermId: string,
    classId: string,
    classArmId?: string
  ) {
    const auth = await this.authorizeUser(userId, schoolId);
    const entries = await this.repo.findPublishedEntriesByClass(
      auth.tenantId,
      schoolId,
      academicTermId,
      classId,
      classArmId
    );
    const schedule =
      entries.length > 0 && (entries[0] as any).schedule
        ? (entries[0] as any).schedule
        : await this.repo
            .findSchedules(auth.tenantId, schoolId, {
              academicTermId,
              status: TimetableScheduleStatus.PUBLISHED,
            })
            .then((s) => s[0] || null);

    return {
      classId,
      classArmId: classArmId || null,
      schedule,
      entries,
      gridSummary: {
        totalPeriods: entries.length,
      },
    };
  }

  async getTeacherTimetable(
    userId: string,
    schoolId: string,
    academicTermId: string,
    staffProfileId: string
  ) {
    const auth = await this.authorizeUser(userId, schoolId);
    const entries = await this.repo.findPublishedEntriesByTeacher(
      auth.tenantId,
      schoolId,
      academicTermId,
      staffProfileId
    );
    return {
      staffProfileId,
      entries,
      weeklyWorkloadPeriods: entries.length,
    };
  }

  async getVenueTimetable(
    userId: string,
    schoolId: string,
    academicTermId: string,
    venueId: string
  ) {
    const auth = await this.authorizeUser(userId, schoolId);
    const entries = await this.repo.findPublishedEntriesByVenue(
      auth.tenantId,
      schoolId,
      academicTermId,
      venueId
    );
    return {
      venueId,
      entries,
      totalBookings: entries.length,
    };
  }
}
