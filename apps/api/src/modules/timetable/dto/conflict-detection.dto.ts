export enum ConflictSeverity {
  HARD = "HARD",
  SOFT = "SOFT",
}

export enum ConflictType {
  TEACHER_COLLISION = "TEACHER_COLLISION",
  VENUE_COLLISION = "VENUE_COLLISION",
  COHORT_COLLISION = "COHORT_COLLISION",
  NON_TEACHING_SLOT = "NON_TEACHING_SLOT",
  CAMPUS_MISMATCH = "CAMPUS_MISMATCH",
  UNASSIGNED_TEACHER = "UNASSIGNED_TEACHER",
  UNASSIGNED_VENUE = "UNASSIGNED_VENUE",
  CURRICULUM_PERIOD_MISMATCH = "CURRICULUM_PERIOD_MISMATCH",
  EXCESSIVE_WORKLOAD = "EXCESSIVE_WORKLOAD",
}

export interface ConflictItem {
  type: ConflictType;
  severity: ConflictSeverity;
  message: string;
  entryIds?: string[];
  dayOfWeek?: string;
  timeSlot?: string;
  details?: Record<string, any>;
}

export class ConflictAnalysisResult {
  scheduleId!: string;
  scheduleName!: string;
  status!: string;
  isPublishable!: boolean;
  canPublish?: boolean;
  totalEntries!: number;
  hardConflictCount!: number;
  softConflictCount!: number;
  hardConflicts!: ConflictItem[];
  softConflicts!: ConflictItem[];
  auditsPassed!: {
    singlePublishedCheck: boolean;
    breakSlotTeachingCheck: boolean;
    venueCapacityCheck: boolean;
    teacherAvailabilityCheck: boolean;
    cohortSeparationCheck: boolean;
  };
}
