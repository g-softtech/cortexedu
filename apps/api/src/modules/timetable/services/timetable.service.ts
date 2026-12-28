import { TimetablePathwayService } from "./timetable-pathway.service.js";
import {
  Injectable,
  Optional,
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
import { assertActiveClassAndArmScope } from "../../common/validation/academic-scope.validator.js";
import { extractRolesForSchool } from "../../common/auth/role-resolution.helper.js";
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
  CreateTimetableActivityTypeDto,
  CreatePeriodSlotDto,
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

export interface ActivityTypeSummary {
  id: string;
  name: string;
  baseSlotType: PeriodSlotType;
  isActive?: boolean;
}

/**
 * Resolves each period slot's effective `slotType` and `activityTypeId`.
 * When `activityTypeId` is provided, verifies ownership against `schoolActivityTypes`
 * and derives `slotType` from the activity's `baseSlotType`.
 */
export function resolvePeriodSlotsWithActivityTypes(
  slots: CreatePeriodSlotDto[],
  schoolActivityTypes: ActivityTypeSummary[]
) {
  const activityMap = new Map(schoolActivityTypes.map((a) => [a.id, a]));
  return slots.map((s) => {
    const rawActivityId =
      typeof s.activityTypeId === "string" && s.activityTypeId.trim().length > 0
        ? s.activityTypeId.trim()
        : null;

    if (rawActivityId) {
      const activity = activityMap.get(rawActivityId);
      if (!activity) {
        throw new BadRequestException(
          "Selected custom activity type does not belong to this school or does not exist."
        );
      }
      return {
        name: s.name,
        periodOrder: s.periodOrder,
        slotType: activity.baseSlotType,
        activityTypeId: activity.id,
        dayOfWeek: s.dayOfWeek,
        startTime: s.startTime,
        endTime: s.endTime,
      };
    }

    return {
      name: s.name,
      periodOrder: s.periodOrder,
      slotType: s.slotType || PeriodSlotType.LESSON,
      activityTypeId: null,
      dayOfWeek: s.dayOfWeek,
      startTime: s.startTime,
      endTime: s.endTime,
    };
  });
}

import { SupportAccessService } from "../../common/auth/support-access.service.js";

@Injectable()
export class TimetableService {
  constructor(
    private readonly repo: TimetableRepository,
    private readonly conflictDetector: ConflictDetectorService,
    private readonly generator: TimetableGeneratorService,
    private readonly supportAccessService: SupportAccessService,
    private readonly pathwayService: TimetablePathwayService
  ) { }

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
        await this.supportAccessService.assertSupportReadAccess(userId, schoolId, {
          resource: "timetable",
          sensitive: false,
        });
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
    const roles = extractRolesForSchool(membership?.roleAssignments, schoolId, tenantId);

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
  async getActivityTypes(
    userId: string,
    schoolId: string,
    includeInactive = false
  ) {
    const auth = await this.authorizeUser(userId, schoolId);
    return this.repo.findActivityTypes(auth.tenantId, schoolId, includeInactive);
  }

  async createActivityType(
    userId: string,
    schoolId: string,
    dto: CreateTimetableActivityTypeDto
  ) {
    const auth = await this.authorizeUser(userId, schoolId);
    if (!auth.isAdmin) {
      throw new ForbiddenException("Only administrators can manage timetable activity types.");
    }
    const cleanName = dto.name.trim();
    if (!cleanName) {
      throw new BadRequestException("Activity name is required.");
    }

    const existing = await this.repo.findActivityTypeByName(auth.tenantId, schoolId, cleanName);
    if (existing) {
      if (existing.isActive) {
        throw new ConflictException(`Activity "${cleanName}" already exists for this school.`);
      }
      return this.repo.reactivateActivityType(auth.tenantId, schoolId, existing.id, {
        name: cleanName,
        baseSlotType: dto.baseSlotType,
      });
    }

    return this.repo.createActivityType(auth.tenantId, schoolId, {
      name: cleanName,
      baseSlotType: dto.baseSlotType,
    });
  }

  async deactivateActivityType(userId: string, schoolId: string, id: string) {
    const auth = await this.authorizeUser(userId, schoolId);
    if (!auth.isAdmin) {
      throw new ForbiddenException("Only administrators can manage timetable activity types.");
    }
    const res = await this.repo.deactivateActivityType(auth.tenantId, schoolId, id);
    if (res.count === 0) {
      throw new NotFoundException("Timetable activity type not found.");
    }
    return { success: true };
  }

  async createBellSchedule(
    userId: string,
    schoolId: string,
    dto: CreateBellScheduleDto
  ) {
    const auth = await this.authorizeUser(userId, schoolId);
    if (!auth.isAdmin) {
      throw new ForbiddenException("Only administrators can manage bell schedules.");
    }

    const activityIds = Array.from(
      new Set(
        dto.slots
          .map((s) => s.activityTypeId)
          .filter((id): id is string => typeof id === "string" && id.trim().length > 0)
      )
    );
    const activityTypes = await this.repo.findActivityTypesByIds(auth.tenantId, schoolId, activityIds);
    const slots = resolvePeriodSlotsWithActivityTypes(dto.slots, activityTypes).map((s) => ({
      ...s,
      startMinute: parseTimeToMinutes(s.startTime),
      endMinute: parseTimeToMinutes(s.endTime),
    }));

    const bell = await this.repo.createBellSchedule(auth.tenantId, schoolId, {
      ...dto,
      slots,
    });
    return bell ? { ...bell, slots: (bell as any).periodSlots || [] } : bell;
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

    const existing = await this.repo.findBellScheduleById(auth.tenantId, schoolId, id);
    if (!existing) {
      throw new NotFoundException("Bell schedule not found.");
    }

    let slots:
      | Array<{
        name: string;
        periodOrder: number;
        slotType: PeriodSlotType;
        activityTypeId: string | null;
        dayOfWeek?: DayOfWeek;
        startTime: string;
        endTime: string;
        startMinute: number;
        endMinute: number;
      }>
      | undefined;

    if (dto.slots) {
      const referencedEntries = await this.repo.countEntriesByBellSchedule(
        auth.tenantId,
        schoolId,
        id
      );
      if (referencedEntries > 0) {
        throw new BadRequestException(
          "Cannot replace period slots for this bell schedule while existing timetable allocations reference its slots."
        );
      }

      const activityIds = Array.from(
        new Set(
          dto.slots
            .map((s) => s.activityTypeId)
            .filter((aid): aid is string => typeof aid === "string" && aid.trim().length > 0)
        )
      );
      const activityTypes = await this.repo.findActivityTypesByIds(auth.tenantId, schoolId, activityIds);
      slots = resolvePeriodSlotsWithActivityTypes(dto.slots, activityTypes).map((s) => ({
        ...s,
        startMinute: parseTimeToMinutes(s.startTime),
        endMinute: parseTimeToMinutes(s.endTime),
      }));
    }

    const bell = await this.repo.updateBellSchedule(auth.tenantId, schoolId, id, {
      ...dto,
      slots,
    });
    return bell ? { ...bell, slots: (bell as any).periodSlots || [] } : bell;
  }

  async deleteBellSchedule(userId: string, schoolId: string, id: string) {
    const auth = await this.authorizeUser(userId, schoolId);
    if (!auth.isAdmin) {
      throw new ForbiddenException("Only administrators can delete bell schedules.");
    }
    const bell = await this.repo.findBellScheduleById(auth.tenantId, schoolId, id);
    if (!bell) {
      throw new NotFoundException("Bell schedule not found.");
    }
    if (((bell as any)._count?.schedules ?? 0) > 0) {
      throw new BadRequestException(
        "Cannot delete a bell schedule that is referenced by existing timetable schedules."
      );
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
    const res = await this.repo.deleteSchedule(auth.tenantId, schoolId, id);
    if ((res as any)?.blockedByCascade) {
      throw new BadRequestException(
        "Cannot delete a DRAFT schedule that already contains entries until fn_delete_draft_timetable_schedule is installed on the database."
      );
    }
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

    await assertActiveClassAndArmScope({
      tenantId: auth.tenantId,
      schoolId,
      classId: dto.classId,
      classArmId: dto.classArmId,
    });

    const offering = await this.pathwayService.validateOfferingForAllocation({
      tenantId: auth.tenantId,
      schoolId,
      academicYearId: schedule.academicYearId,
      classId: dto.classId,
      classArmId: dto.classArmId ?? null,
      subjectId: dto.subjectId,
      classSubjectOfferingId: (dto as any).classSubjectOfferingId,
    });
    const slotCheck = this.pathwayService.hasSlotConflict((schedule as any).entries || [], {
      classId: dto.classId,
      classArmId: dto.classArmId ?? null,
      dayOfWeek: dto.dayOfWeek,
      periodSlotId: dto.periodSlotId,
      staffProfileId: dto.staffProfileId ?? null,
      venueId: dto.venueId ?? null,
      subjectGroupId: offering.subjectGroupId ?? null,
    });
    if (slotCheck.conflict) {
      throw new ConflictException(`Timetable slot conflict: ${slotCheck.reason}`);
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

    const seenScopes = new Set<string>();
    for (const e of dto.entries) {
      const key = `${e.classId}:${e.classArmId || ""}`;
      if (!seenScopes.has(key)) {
        seenScopes.add(key);
        await assertActiveClassAndArmScope({
          tenantId: auth.tenantId,
          schoolId,
          classId: e.classId,
          classArmId: e.classArmId,
        });
      }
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

    if (dto.classId !== undefined || dto.classArmId !== undefined) {
      await assertActiveClassAndArmScope({
        tenantId: auth.tenantId,
        schoolId,
        classId: dto.classId ?? entry.classId,
        classArmId: dto.classArmId !== undefined ? dto.classArmId : entry.classArmId,
      });
    }

    let resolvedSubjectGroupId: string | null = (entry as any).classSubjectOffering?.subjectGroupId ?? null;
    if ((dto as any).classSubjectOfferingId !== undefined || entry.classSubjectOfferingId) {
      const validatedOffering = await this.pathwayService.validateOfferingForAllocation({
        tenantId: auth.tenantId,
        schoolId,
        academicYearId: schedule.academicYearId,
        classId: dto.classId ?? entry.classId,
        classArmId: dto.classArmId !== undefined ? dto.classArmId : entry.classArmId,
        subjectId: dto.subjectId ?? entry.subjectId,
        classSubjectOfferingId:
          (dto as any).classSubjectOfferingId !== undefined
            ? (dto as any).classSubjectOfferingId
            : entry.classSubjectOfferingId,
      });
      resolvedSubjectGroupId = validatedOffering.subjectGroupId ?? null;
    }

    const otherEntries = ((schedule as any).entries || []).filter((e: any) => e.id !== entryId);
    const updateSlotCheck = this.pathwayService.hasSlotConflict(otherEntries, {
      classId: dto.classId ?? entry.classId,
      classArmId: dto.classArmId !== undefined ? dto.classArmId : entry.classArmId,
      dayOfWeek: dto.dayOfWeek ?? entry.dayOfWeek,
      periodSlotId: dto.periodSlotId ?? entry.periodSlotId,
      staffProfileId: dto.staffProfileId !== undefined ? dto.staffProfileId : entry.staffProfileId,
      venueId: dto.venueId !== undefined ? dto.venueId : entry.venueId,
      subjectGroupId: resolvedSubjectGroupId,
    });
    if (updateSlotCheck.conflict) {
      throw new ConflictException(`Timetable slot conflict: ${updateSlotCheck.reason}`);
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

    const entry = await this.repo.findEntryById(auth.tenantId, schoolId, entryId);
    if (!entry || entry.scheduleId !== scheduleId) {
      throw new NotFoundException("Allocation entry not found.");
    }

    const result = await this.repo.deleteEntry(auth.tenantId, schoolId, entryId);
    if ((result as any)?.blockedByPermission) {
      throw new BadRequestException(
        "Individual draft entry deletion is blocked by database table permissions (timetable_entries is read/insert/update only). Edit the entry in place or create a new draft schedule."
      );
    }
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
    classArmId?: string,
    studentId?: string
  ) {
    const auth = await this.authorizeUser(userId, schoolId);
    const entries = await this.repo.findPublishedEntriesByClass(
      auth.tenantId,
      schoolId,
      academicTermId,
      classId,
      classArmId
    );
    if (!studentId) {
      return entries;
    }
    const enrollment = await db.studentEnrollment.findFirst({
      where: { tenantId: auth.tenantId, schoolId, studentId, classId, status: "ACTIVE" },
      select: { id: true, classId: true, classArmId: true, subjectGroupId: true },
    });
    if (!enrollment) {
      return [];
    }
    const selections = await db.studentSubjectSelection.findMany({
      where: { enrollmentId: enrollment.id, status: "ACTIVE" },
      select: { classSubjectOfferingId: true },
    });
    return this.pathwayService.filterStudentTimetableEntries(
      enrollment,
      entries as any,
      new Set(selections.map((s) => s.classSubjectOfferingId))
    );
  }

  async getTeacherTimetable(
    userId: string,
    schoolId: string,
    academicTermId: string,
    staffProfileId: string
  ) {
    const auth = await this.authorizeUser(userId, schoolId);
    return this.repo.findPublishedEntriesByTeacher(
      auth.tenantId,
      schoolId,
      academicTermId,
      staffProfileId
    );
  }

  async getVenueTimetable(
    userId: string,
    schoolId: string,
    academicTermId: string,
    venueId: string
  ) {
    const auth = await this.authorizeUser(userId, schoolId);
    return this.repo.findPublishedEntriesByVenue(
      auth.tenantId,
      schoolId,
      academicTermId,
      venueId
    );
  }
}
