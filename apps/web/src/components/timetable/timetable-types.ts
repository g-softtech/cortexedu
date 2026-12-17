/**
 * SchoolOS v2 — Timetable Frontend Types & Contracts
 * Aligned with Section 48 & Stage 2 NestJS API Specification
 */

export type VenueType =
  | 'CLASSROOM'
  | 'LABORATORY'
  | 'WORKSHOP'
  | 'SPORTS_FACILITY'
  | 'HALL'
  | 'OTHER';

export type VenueStatus = 'AVAILABLE' | 'MAINTENANCE' | 'INACTIVE';

export type PeriodSlotType = 'LESSON' | 'BREAK' | 'ASSEMBLY' | 'HOMEROOM';

export type TimetableScheduleStatus = 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';

export type DayOfWeek =
  | 'MONDAY'
  | 'TUESDAY'
  | 'WEDNESDAY'
  | 'THURSDAY'
  | 'FRIDAY'
  | 'SATURDAY'
  | 'SUNDAY';

export type ConflictSeverity = 'HARD' | 'SOFT';

export type ConflictType =
  | 'TEACHER_COLLISION'
  | 'VENUE_COLLISION'
  | 'COHORT_COLLISION'
  | 'NON_TEACHING_SLOT'
  | 'CAMPUS_MISMATCH'
  | 'UNASSIGNED_TEACHER'
  | 'UNASSIGNED_VENUE'
  | 'CURRICULUM_PERIOD_MISMATCH'
  | 'TEACHER_OVERLOAD';

export interface CampusItem {
  id: string;
  name: string;
  code: string;
}

export interface ClassroomVenueItem {
  id: string;
  tenantId: string;
  schoolId: string;
  campusId: string;
  name: string;
  code?: string | null;
  type: VenueType;
  capacity?: number | null;
  status: VenueStatus;
  createdAt?: string;
  campus?: CampusItem | null;
}

export interface TimetableActivityTypeItem {
  id: string;
  tenantId: string;
  schoolId: string;
  name: string;
  baseSlotType: PeriodSlotType;
  isActive: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface PeriodSlotItem {
  id: string;
  tenantId: string;
  schoolId: string;
  bellScheduleId: string;
  name: string;
  periodOrder: number;
  slotType: PeriodSlotType;
  activityTypeId?: string | null;
  activityType?: {
    id: string;
    name: string;
    baseSlotType: PeriodSlotType;
    isActive?: boolean;
  } | null;
  dayOfWeek?: DayOfWeek | null;
  startTime: string; // "HH:mm"
  endTime: string;   // "HH:mm"
  startMinute: number;
  endMinute: number;
}

export interface BellScheduleItem {
  id: string;
  tenantId: string;
  schoolId: string;
  academicYearId: string;
  campusId?: string | null;
  name: string;
  description?: string | null;
  isDefault: boolean;
  createdAt: string;
  updatedAt: string;
  campus?: CampusItem | null;
  slots: PeriodSlotItem[];
}

export interface TimetableScheduleItem {
  id: string;
  tenantId: string;
  schoolId: string;
  academicYearId: string;
  academicTermId: string;
  campusId?: string | null;
  bellScheduleId: string;
  name: string;
  description?: string | null;
  status: TimetableScheduleStatus;
  publishedAt?: string | null;
  publishedBy?: string | null;
  archivedAt?: string | null;
  archivedBy?: string | null;
  createdAt: string;
  updatedAt: string;
  academicYear?: { id: string; name: string; code: string } | null;
  academicTerm?: { id: string; name: string; code: string } | null;
  campus?: CampusItem | null;
  bellSchedule?: BellScheduleItem | null;
  _count?: {
    timetableEntries?: number;
  };
}

export interface TimetableAllocationEntryItem {
  id: string;
  tenantId: string;
  schoolId: string;
  scheduleId: string;
  academicYearId: string;
  academicTermId: string;
  classId: string;
  classArmId?: string | null;
  subjectId: string;
  staffProfileId?: string | null;
  venueId?: string | null;
  periodSlotId: string;
  dayOfWeek: DayOfWeek;
  startTime: string;
  endTime: string;
  startMinute: number;
  endMinute: number;
  class?: { id: string; name: string; code?: string } | null;
  classArm?: { id: string; name: string } | null;
  subject?: { id: string; name: string; code?: string } | null;
  teacher?: { id: string; firstName: string; lastName: string; staffNumber?: string } | null;
  venue?: { id: string; name: string; code?: string | null; capacity?: number | null } | null;
  periodSlot?: {
    id: string;
    name: string;
    periodOrder: number;
    slotType: PeriodSlotType;
    activityTypeId?: string | null;
    activityType?: { id: string; name: string; baseSlotType: PeriodSlotType } | null;
  } | null;
}

export interface ConflictItem {
  type: ConflictType;
  severity: ConflictSeverity;
  message: string;
  entryId?: string;
  dayOfWeek?: DayOfWeek;
  periodSlotId?: string;
  periodName?: string;
  timeWindow?: string;
  classId?: string;
  className?: string;
  classArmId?: string;
  armName?: string;
  staffProfileId?: string;
  teacherName?: string;
  venueId?: string;
  venueName?: string;
  subjectId?: string;
  subjectName?: string;
  details?: Record<string, any>;
}

export interface ConflictAnalysisResult {
  scheduleId: string;
  scheduleName: string;
  status: TimetableScheduleStatus;
  totalEntriesAnalyzed: number;
  hardConflictCount: number;
  softConflictCount: number;
  canPublish: boolean;
  hardConflicts: ConflictItem[];
  softConflicts: ConflictItem[];
  checkedAt: string;
}

export interface GenerationSummaryResult {
  scheduleId: string;
  totalClassesProcessed: number;
  totalPeriodsScheduled: number;
  totalPeriodsRequired: number;
  unallocatedPeriods: number;
  classesSummary: Array<{
    classId: string;
    className: string;
    armId?: string | null;
    armName?: string | null;
    totalRequired: number;
    totalScheduled: number;
    subjects: Array<{
      subjectId: string;
      subjectName: string;
      requiredPeriods: number;
      scheduledPeriods: number;
      teacherId?: string | null;
      teacherName?: string | null;
    }>;
  }>;
}

export interface PublishedTimetableViewResult {
  schedule: {
    id: string;
    name: string;
    status: TimetableScheduleStatus;
    academicYearId: string;
    academicTermId: string;
  };
  classId?: string;
  className?: string;
  classArmId?: string | null;
  armName?: string | null;
  staffProfileId?: string;
  teacherName?: string;
  staffNumber?: string;
  weeklyWorkloadPeriods?: number;
  venueId?: string;
  venueName?: string;
  venueCode?: string | null;
  venueType?: VenueType;
  capacity?: number | null;
  entries: TimetableAllocationEntryItem[];
  gridSummary: {
    totalPeriods: number;
    uniqueSubjectsCount: number;
    daysCount: number;
  };
}

export const DAYS_OF_WEEK: DayOfWeek[] = [
  'MONDAY',
  'TUESDAY',
  'WEDNESDAY',
  'THURSDAY',
  'FRIDAY',
  'SATURDAY',
];

export const VENUE_TYPE_LABELS: Record<VenueType, string> = {
  CLASSROOM: 'Classroom',
  LABORATORY: 'Laboratory',
  WORKSHOP: 'Workshop',
  SPORTS_FACILITY: 'Sports Facility',
  HALL: 'Main Hall',
  OTHER: 'Other Venue',
};

export const SLOT_TYPE_LABELS: Record<PeriodSlotType, string> = {
  LESSON: 'Teaching Lesson',
  BREAK: 'Recess / Break',
  ASSEMBLY: 'Morning Assembly',
  HOMEROOM: 'Homeroom / Roll Call',
};
