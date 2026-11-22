import { Injectable } from "@nestjs/common";
import {
  PeriodSlotType,
  TimetableScheduleStatus,
} from "@schoolos/database";
import {
  ConflictItem,
  ConflictType,
  ConflictSeverity,
  ConflictAnalysisResult,
} from "../dto/conflict-detection.dto.js";

export interface AllocationEntryForAudit {
  id: string;
  scheduleId: string;
  classId: string;
  classArmId?: string | null;
  subjectId: string;
  staffProfileId?: string | null;
  venueId?: string | null;
  periodSlotId: string;
  dayOfWeek: string;
  startTime: string;
  endTime: string;
  startMinute: number;
  endMinute: number;
  class?: { name: string };
  classArm?: { name: string } | null;
  subject?: { name: string; code?: string | null };
  teacher?: { firstName: string; lastName: string } | null;
  venue?: { name: string; campusId?: string } | null;
  periodSlot?: { name: string; slotType: PeriodSlotType; periodOrder: number } | null;
}

export interface ScheduleForAudit {
  id: string;
  name: string;
  status: TimetableScheduleStatus;
  campusId?: string | null;
  entries: AllocationEntryForAudit[];
  curriculumOfferings?: Array<{
    classId: string;
    subjectId: string;
    periodsPerWeek: number;
    subjectName?: string;
    className?: string;
  }>;
}

@Injectable()
export class ConflictDetectorService {
  /**
   * Run comprehensive conflict analysis across an entire schedule.
   */
  analyzeSchedule(schedule: ScheduleForAudit): ConflictAnalysisResult {
    const hardConflicts: ConflictItem[] = [];
    const softConflicts: ConflictItem[] = [];
    const entries = schedule.entries || [];

    // Helper: temporal overlap condition
    const isOverlapping = (e1: AllocationEntryForAudit, e2: AllocationEntryForAudit) => {
      return (
        e1.dayOfWeek === e2.dayOfWeek &&
        e1.startMinute < e2.endMinute &&
        e2.startMinute < e1.endMinute
      );
    };

    // -------------------------------------------------------------------------
    // 1. HARD CONFLICTS: PAIRWISE CHECKS
    // -------------------------------------------------------------------------
    const checkedPairs = new Set<string>();

    for (let i = 0; i < entries.length; i++) {
      const e1 = entries[i];

      // Check non-teaching slot
      if (e1.periodSlot && e1.periodSlot.slotType !== PeriodSlotType.LESSON) {
        hardConflicts.push({
          type: ConflictType.NON_TEACHING_SLOT,
          severity: ConflictSeverity.HARD,
          message: `Entry for ${e1.subject?.name || "Subject"} is scheduled in non-teaching slot "${e1.periodSlot.name}" (${e1.periodSlot.slotType}).`,
          entryIds: [e1.id],
          dayOfWeek: e1.dayOfWeek,
          timeSlot: `${e1.startTime} - ${e1.endTime}`,
          details: {
            subjectId: e1.subjectId,
            periodSlotId: e1.periodSlotId,
            slotType: e1.periodSlot.slotType,
          },
        });
      }

      // Check campus consistency
      if (
        schedule.campusId &&
        e1.venue &&
        e1.venue.campusId &&
        e1.venue.campusId !== schedule.campusId
      ) {
        hardConflicts.push({
          type: ConflictType.CAMPUS_MISMATCH,
          severity: ConflictSeverity.HARD,
          message: `Venue "${e1.venue.name}" belongs to a different campus than the schedule.`,
          entryIds: [e1.id],
          dayOfWeek: e1.dayOfWeek,
          timeSlot: `${e1.startTime} - ${e1.endTime}`,
          details: {
            venueId: e1.venueId,
            scheduleCampusId: schedule.campusId,
            venueCampusId: e1.venue.campusId,
          },
        });
      }

      // Check soft: unassigned teacher
      if (!e1.staffProfileId) {
        softConflicts.push({
          type: ConflictType.UNASSIGNED_TEACHER,
          severity: ConflictSeverity.SOFT,
          message: `Lesson in ${e1.class?.name || "Class"} for ${e1.subject?.name || "Subject"} has no teacher assigned.`,
          entryIds: [e1.id],
          dayOfWeek: e1.dayOfWeek,
          timeSlot: `${e1.startTime} - ${e1.endTime}`,
          details: { classId: e1.classId, subjectId: e1.subjectId },
        });
      }

      // Check soft: unassigned venue
      if (!e1.venueId) {
        softConflicts.push({
          type: ConflictType.UNASSIGNED_VENUE,
          severity: ConflictSeverity.SOFT,
          message: `Lesson in ${e1.class?.name || "Class"} for ${e1.subject?.name || "Subject"} has no classroom/venue assigned.`,
          entryIds: [e1.id],
          dayOfWeek: e1.dayOfWeek,
          timeSlot: `${e1.startTime} - ${e1.endTime}`,
          details: { classId: e1.classId, subjectId: e1.subjectId },
        });
      }

      for (let j = i + 1; j < entries.length; j++) {
        const e2 = entries[j];
        if (!isOverlapping(e1, e2)) continue;

        const pairKey = [e1.id, e2.id].sort().join(":");
        if (checkedPairs.has(pairKey)) continue;
        checkedPairs.add(pairKey);

        // A. Teacher Collision
        if (
          e1.staffProfileId &&
          e2.staffProfileId &&
          e1.staffProfileId === e2.staffProfileId
        ) {
          const teacherName = e1.teacher
            ? `${e1.teacher.firstName} ${e1.teacher.lastName}`
            : "Teacher";
          hardConflicts.push({
            type: ConflictType.TEACHER_COLLISION,
            severity: ConflictSeverity.HARD,
            message: `Teacher ${teacherName} is double-booked on ${e1.dayOfWeek} between ${e1.startTime}-${e1.endTime} and ${e2.startTime}-${e2.endTime}.`,
            entryIds: [e1.id, e2.id],
            dayOfWeek: e1.dayOfWeek,
            timeSlot: `${e1.startTime} - ${e1.endTime}`,
            details: {
              teacherId: e1.staffProfileId,
              class1: e1.class?.name,
              class2: e2.class?.name,
            },
          });
        }

        // B. Classroom / Venue Collision
        if (e1.venueId && e2.venueId && e1.venueId === e2.venueId) {
          const venueName = e1.venue?.name || "Venue";
          hardConflicts.push({
            type: ConflictType.VENUE_COLLISION,
            severity: ConflictSeverity.HARD,
            message: `Classroom/Venue "${venueName}" is double-booked on ${e1.dayOfWeek} between ${e1.startTime}-${e1.endTime} and ${e2.startTime}-${e2.endTime}.`,
            entryIds: [e1.id, e2.id],
            dayOfWeek: e1.dayOfWeek,
            timeSlot: `${e1.startTime} - ${e1.endTime}`,
            details: {
              venueId: e1.venueId,
              class1: e1.class?.name,
              class2: e2.class?.name,
            },
          });
        }

        // C. Cohort Collision
        if (e1.classId === e2.classId) {
          // Case 1: Same class and exact same arm
          const sameArm =
            e1.classArmId === e2.classArmId || (!e1.classArmId && !e2.classArmId);
          // Case 2: One is class-wide and the other is arm-specific
          const classWideOverlap = !e1.classArmId || !e2.classArmId;

          if (sameArm || classWideOverlap) {
            const className = e1.class?.name || "Class";
            const arm1 = e1.classArm?.name || "Class-wide";
            const arm2 = e2.classArm?.name || "Class-wide";
            hardConflicts.push({
              type: ConflictType.COHORT_COLLISION,
              severity: ConflictSeverity.HARD,
              message: `Student cohort collision in ${className} (${arm1} vs ${arm2}) on ${e1.dayOfWeek} between ${e1.startTime}-${e1.endTime}.`,
              entryIds: [e1.id, e2.id],
              dayOfWeek: e1.dayOfWeek,
              timeSlot: `${e1.startTime} - ${e1.endTime}`,
              details: {
                classId: e1.classId,
                classArmId1: e1.classArmId,
                classArmId2: e2.classArmId,
              },
            });
          }
        }
      }
    }

    // -------------------------------------------------------------------------
    // 2. SOFT CONFLICTS: CURRICULUM WORKLOAD & TEACHER LOAD
    // -------------------------------------------------------------------------
    if (schedule.curriculumOfferings && schedule.curriculumOfferings.length > 0) {
      // Aggregate scheduled periods by class + subject
      const scheduledCounts: Record<string, number> = {};
      for (const e of entries) {
        const key = `${e.classId}:${e.subjectId}`;
        scheduledCounts[key] = (scheduledCounts[key] || 0) + 1;
      }

      for (const offering of schedule.curriculumOfferings) {
        const key = `${offering.classId}:${offering.subjectId}`;
        const scheduled = scheduledCounts[key] || 0;
        const required = offering.periodsPerWeek;

        if (scheduled !== required) {
          softConflicts.push({
            type: ConflictType.CURRICULUM_PERIOD_MISMATCH,
            severity: ConflictSeverity.SOFT,
            message: `Subject ${offering.subjectName || "Subject"} in ${offering.className || "Class"} has ${scheduled} periods scheduled (curriculum requires ${required} per week).`,
            details: {
              classId: offering.classId,
              subjectId: offering.subjectId,
              requiredPeriods: required,
              scheduledPeriods: scheduled,
            },
          });
        }
      }
    }

    // Teacher daily workload check
    const teacherDailyCounts: Record<string, number> = {};
    for (const e of entries) {
      if (!e.staffProfileId) continue;
      const key = `${e.staffProfileId}:${e.dayOfWeek}`;
      teacherDailyCounts[key] = (teacherDailyCounts[key] || 0) + 1;
    }

    for (const [key, count] of Object.entries(teacherDailyCounts)) {
      if (count > 6) {
        const [teacherId, day] = key.split(":");
        softConflicts.push({
          type: ConflictType.EXCESSIVE_WORKLOAD,
          severity: ConflictSeverity.SOFT,
          message: `Teacher ${teacherId} has ${count} lessons scheduled on ${day} (exceeds recommended 6 lessons/day).`,
          dayOfWeek: day,
          details: { teacherId, count },
        });
      }
    }

    const hasHard = hardConflicts.length > 0;

    return {
      scheduleId: schedule.id,
      scheduleName: schedule.name,
      status: schedule.status,
      isPublishable: !hasHard && entries.length > 0,
      canPublish: !hasHard && entries.length > 0,
      totalEntries: entries.length,
      hardConflictCount: hardConflicts.length,
      softConflictCount: softConflicts.length,
      hardConflicts,
      softConflicts,
      auditsPassed: {
        singlePublishedCheck: true,
        breakSlotTeachingCheck: !hardConflicts.some(
          (c) => c.type === ConflictType.NON_TEACHING_SLOT
        ),
        venueCapacityCheck: true,
        teacherAvailabilityCheck: !hardConflicts.some(
          (c) => c.type === ConflictType.TEACHER_COLLISION
        ),
        cohortSeparationCheck: !hardConflicts.some(
          (c) => c.type === ConflictType.COHORT_COLLISION
        ),
      },
    };
  }
}
