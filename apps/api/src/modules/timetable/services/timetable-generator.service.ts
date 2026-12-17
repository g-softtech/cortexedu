import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from "@nestjs/common";
import {
  DayOfWeek,
  PeriodSlotType,
  TimetableScheduleStatus,
} from "@schoolos/database";
import { TimetableRepository } from "../repositories/timetable.repository.js";
import {
  GenerateTimetableDto,
  GenerationSummaryResult,
} from "../dto/timetable-generation.dto.js";

interface TeachingSlot {
  id: string;
  dayOfWeek: DayOfWeek;
  periodOrder: number;
  startTime: string;
  endTime: string;
  startMinute: number;
  endMinute: number;
}

@Injectable()
export class TimetableGeneratorService {
  constructor(private readonly repo: TimetableRepository) {}

  /**
   * Automatically generate timetable allocations for a draft schedule
   * respecting the 40-period class curriculum model.
   */
  async generateSchedule(
    tenantId: string,
    schoolId: string,
    scheduleId: string,
    dto: GenerateTimetableDto
  ): Promise<GenerationSummaryResult> {
    const schedule = await this.repo.findScheduleById(tenantId, schoolId, scheduleId);
    if (!schedule) {
      throw new NotFoundException("Timetable schedule not found.");
    }
    if (schedule.status !== TimetableScheduleStatus.DRAFT) {
      throw new BadRequestException(
        "Automated generation is only permitted on DRAFT schedules."
      );
    }

    // 1. Fetch Bell Schedule & Period Slots
    const bellSchedule = await this.repo.findBellScheduleById(
      tenantId,
      schoolId,
      schedule.bellScheduleId
    );
    if (!bellSchedule || !bellSchedule.periodSlots || bellSchedule.periodSlots.length === 0) {
      throw new BadRequestException(
        "The assigned Bell Schedule has no configured period slots."
      );
    }

    // Filter teaching slots (slotType === LESSON)
    const rawSlots = bellSchedule.periodSlots.filter(
      (s) => s.slotType === PeriodSlotType.LESSON
    );
    if (rawSlots.length === 0) {
      throw new BadRequestException(
        "The assigned Bell Schedule has zero teaching (LESSON) slots configured."
      );
    }

    // Standard days of week
    const schoolDays: DayOfWeek[] = [
      DayOfWeek.MONDAY,
      DayOfWeek.TUESDAY,
      DayOfWeek.WEDNESDAY,
      DayOfWeek.THURSDAY,
      DayOfWeek.FRIDAY,
    ];

    // Build grid of teaching slots across days
    const teachingSlots: TeachingSlot[] = [];
    for (const slot of rawSlots) {
      if (slot.dayOfWeek) {
        teachingSlots.push({
          id: slot.id,
          dayOfWeek: slot.dayOfWeek,
          periodOrder: slot.periodOrder,
          startTime: slot.startTime,
          endTime: slot.endTime,
          startMinute: slot.startMinute,
          endMinute: slot.endMinute,
        });
      } else {
        // If slot has no day specified, repeat across standard 5 school days
        for (const day of schoolDays) {
          teachingSlots.push({
            id: slot.id,
            dayOfWeek: day,
            periodOrder: slot.periodOrder,
            startTime: slot.startTime,
            endTime: slot.endTime,
            startMinute: slot.startMinute,
            endMinute: slot.endMinute,
          });
        }
      }
    }

    teachingSlots.sort((a, b) => {
      const dayOrder = schoolDays.indexOf(a.dayOfWeek) - schoolDays.indexOf(b.dayOfWeek);
      if (dayOrder !== 0) return dayOrder;
      return a.periodOrder - b.periodOrder;
    });

    // 2. Fetch Classes with Active Curriculum Offerings
    const classes = await this.repo.findClassesWithCurriculum(
      tenantId,
      schoolId,
      schedule.academicYearId,
      dto.classIds
    );

    if (!classes || classes.length === 0) {
      throw new BadRequestException(
        "No classes found with active curriculum offerings for this academic year."
      );
    }

    // 3. Fetch Teacher Assignments
    const teacherAssignments = await this.repo.findTeacherAssignments(
      tenantId,
      schoolId,
      schedule.academicYearId
    );

    // Map: classId:subjectId:armId? -> staffProfileId
    const teacherMap = new Map<string, string>();
    for (const ta of teacherAssignments) {
      if (ta.classArmId) {
        teacherMap.set(`${ta.classId}:${ta.subjectId}:${ta.classArmId}`, ta.staffProfileId);
      }
      teacherMap.set(`${ta.classId}:${ta.subjectId}`, ta.staffProfileId);
    }

    // 4. Fetch Available Venues
    const venues = await this.repo.findVenues(tenantId, schoolId, {
      campusId: schedule.campusId || undefined,
    });
    const defaultVenueId = dto.defaultVenueId || (venues.length > 0 ? venues[0].id : undefined);

    // 5. Existing Entries Handling
    if (!dto.preserveExistingEntries) {
      const existingEntries = await this.repo.findEntries(tenantId, schoolId, scheduleId, {});
      if (existingEntries.length > 0) {
        const deleteResult = await this.repo.deleteEntriesBySchedule(
          tenantId,
          schoolId,
          scheduleId
        );
        if (
          (deleteResult as any)?.blockedByPermission ||
          (deleteResult?.count ?? 0) === 0
        ) {
          throw new BadRequestException(
            "Cannot clear existing draft entries before regeneration because direct deletion on timetable_entries is restricted. Enable 'Preserve existing entries' or create a new draft schedule."
          );
        }
      }
    }

    // State trackers to enforce zero hard collisions during generation
    // Key format: `${dayOfWeek}:${startMinute}`
    const teacherOccupied = new Map<string, Set<string>>(); // slotKey -> Set<teacherId>
    const venueOccupied = new Map<string, Set<string>>(); // slotKey -> Set<venueId>
    const cohortOccupied = new Map<string, Set<string>>(); // slotKey -> Set<cohortKey>

    const getSlotKey = (day: DayOfWeek, startMinute: number) => `${day}:${startMinute}`;

    // Populate existing entries if preserving
    if (dto.preserveExistingEntries) {
      const existingEntries = await this.repo.findEntries(tenantId, schoolId, scheduleId, {});
      for (const e of existingEntries) {
        const key = getSlotKey(e.dayOfWeek, e.startMinute);
        if (e.staffProfileId) {
          if (!teacherOccupied.has(key)) teacherOccupied.set(key, new Set());
          teacherOccupied.get(key)!.add(e.staffProfileId);
        }
        if (e.venueId) {
          if (!venueOccupied.has(key)) venueOccupied.set(key, new Set());
          venueOccupied.get(key)!.add(e.venueId);
        }
        const cohortKey = e.classArmId ? `${e.classId}:${e.classArmId}` : `${e.classId}`;
        if (!cohortOccupied.has(key)) cohortOccupied.set(key, new Set());
        cohortOccupied.get(key)!.add(cohortKey);
      }
    }

    // 6. Generation Loop
    const generatedEntries: Array<{
      scheduleId: string;
      academicYearId: string;
      academicTermId: string;
      classId: string;
      classArmId?: string;
      subjectId: string;
      staffProfileId?: string;
      venueId?: string;
      periodSlotId: string;
      dayOfWeek: DayOfWeek;
      startTime: string;
      endTime: string;
      startMinute: number;
      endMinute: number;
    }> = [];

    const summaryResult: GenerationSummaryResult = {
      scheduleId,
      totalClassesProcessed: classes.length,
      totalPeriodsScheduled: 0,
      totalPeriodsRequired: 0,
      unallocatedPeriods: 0,
      classesSummary: [],
      unallocatedDetails: [],
    };

    for (const cls of classes) {
      const offerings = cls.subjectOfferings || [];
      if (offerings.length === 0) continue;

      // Group by class or by arm
      const targets =
        cls.arms && cls.arms.length > 0
          ? cls.arms.map((arm) => ({ classId: cls.id, className: cls.name, armId: arm.id, armName: arm.name }))
          : [{ classId: cls.id, className: cls.name, armId: null, armName: null }];

      for (const target of targets) {
        let classRequired = 0;
        let classScheduled = 0;
        const subjectsSummary: any[] = [];

        // Sort offerings: heavier subjects (higher periodsPerWeek) first
        const sortedOfferings = [...offerings].sort(
          (a, b) => b.periodsPerWeek - a.periodsPerWeek
        );

        for (const offering of sortedOfferings) {
          const periodsNeeded = offering.periodsPerWeek;
          classRequired += periodsNeeded;

          // Lookup teacher
          const teacherId =
            (target.armId
              ? teacherMap.get(`${target.classId}:${offering.subjectId}:${target.armId}`)
              : null) || teacherMap.get(`${target.classId}:${offering.subjectId}`) || null;

          let periodsAllocated = 0;

          // Round-robin over days to spread subject evenly
          const daySpread = [...schoolDays];
          // Rotate start day based on subject hash to avoid all subjects starting Monday
          const hashOffset = offering.subjectId.charCodeAt(0) % daySpread.length;
          const rotatedDays = [
            ...daySpread.slice(hashOffset),
            ...daySpread.slice(0, hashOffset),
          ];

          let dayIdx = 0;
          let attemptCount = 0;
          const maxAttempts = teachingSlots.length * 2;

          while (periodsAllocated < periodsNeeded && attemptCount < maxAttempts) {
            attemptCount++;
            const targetDay = rotatedDays[dayIdx % rotatedDays.length];
            dayIdx++;

            // Find candidate slots on targetDay
            const candidateSlots = teachingSlots.filter(
              (s) => s.dayOfWeek === targetDay
            );

            let slotChosen: TeachingSlot | null = null;

            for (const slot of candidateSlots) {
              const slotKey = getSlotKey(slot.dayOfWeek, slot.startMinute);

              // 1. Check cohort collision
              const cohortKey = target.armId
                ? `${target.classId}:${target.armId}`
                : `${target.classId}`;
              const classWideKey = `${target.classId}`;

              const cohortSet = cohortOccupied.get(slotKey);
              if (cohortSet) {
                if (cohortSet.has(cohortKey) || cohortSet.has(classWideKey)) {
                  continue; // Cohort already has a lesson
                }
              }

              // 2. Check teacher collision
              if (teacherId) {
                const teacherSet = teacherOccupied.get(slotKey);
                if (teacherSet && teacherSet.has(teacherId)) {
                  continue; // Teacher double-booked
                }
              }

              // 3. Check venue collision
              let venueToAssign = defaultVenueId;
              if (venueToAssign) {
                const venueSet = venueOccupied.get(slotKey);
                if (venueSet && venueSet.has(venueToAssign)) {
                  // Default venue busy, check alternate venues
                  const altVenue = venues.find(
                    (v) => !venueSet.has(v.id)
                  );
                  venueToAssign = altVenue ? altVenue.id : undefined;
                }
              }

              // Collision-free slot found!
              slotChosen = slot;

              // Mark occupied
              if (!cohortOccupied.has(slotKey)) cohortOccupied.set(slotKey, new Set());
              cohortOccupied.get(slotKey)!.add(cohortKey);
              if (!target.armId) {
                cohortOccupied.get(slotKey)!.add(classWideKey);
              }

              if (teacherId) {
                if (!teacherOccupied.has(slotKey)) teacherOccupied.set(slotKey, new Set());
                teacherOccupied.get(slotKey)!.add(teacherId);
              }

              if (venueToAssign) {
                if (!venueOccupied.has(slotKey)) venueOccupied.set(slotKey, new Set());
                venueOccupied.get(slotKey)!.add(venueToAssign);
              }

              generatedEntries.push({
                scheduleId,
                academicYearId: schedule.academicYearId,
                academicTermId: schedule.academicTermId,
                classId: target.classId,
                classArmId: target.armId || undefined,
                subjectId: offering.subjectId,
                staffProfileId: teacherId || undefined,
                venueId: venueToAssign,
                periodSlotId: slot.id,
                dayOfWeek: slot.dayOfWeek,
                startTime: slot.startTime,
                endTime: slot.endTime,
                startMinute: slot.startMinute,
                endMinute: slot.endMinute,
              });

              periodsAllocated++;
              break;
            }
          }

          classScheduled += periodsAllocated;

          subjectsSummary.push({
            subjectId: offering.subjectId,
            subjectName: offering.subject?.name || "Subject",
            requiredPeriods: periodsNeeded,
            scheduledPeriods: periodsAllocated,
            teacherId,
          });

          if (periodsAllocated < periodsNeeded) {
            summaryResult.unallocatedDetails.push({
              classId: target.classId,
              subjectId: offering.subjectId,
              subjectName: offering.subject?.name || "Subject",
              remainingPeriods: periodsNeeded - periodsAllocated,
              reason:
                periodsAllocated === 0
                  ? "All teaching slots exhausted or conflicted for this subject."
                  : `Only ${periodsAllocated} of ${periodsNeeded} periods could be allocated without collisions.`,
            });
          }
        }

        summaryResult.totalPeriodsRequired += classRequired;
        summaryResult.totalPeriodsScheduled += classScheduled;

        summaryResult.classesSummary.push({
          classId: target.classId,
          className: target.className,
          armId: target.armId,
          armName: target.armName,
          totalRequired: classRequired,
          totalScheduled: classScheduled,
          subjects: subjectsSummary,
        });
      }
    }

    summaryResult.unallocatedPeriods =
      summaryResult.totalPeriodsRequired - summaryResult.totalPeriodsScheduled;

    // Persist all generated entries
    if (generatedEntries.length > 0) {
      await this.repo.createManyEntries(tenantId, schoolId, generatedEntries);
    }

    return summaryResult;
  }
}
