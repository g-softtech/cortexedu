import {
  IsString,
  IsOptional,
  IsUUID,
  IsBoolean,
  IsArray,
  MaxLength,
} from "class-validator";

export class GenerateTimetableDto {
  @IsOptional()
  @IsArray()
  @IsUUID("4", { each: true })
  classIds?: string[];

  @IsOptional()
  @IsBoolean()
  preserveExistingEntries?: boolean = true;

  @IsOptional()
  @IsUUID()
  defaultVenueId?: string;

  @IsOptional()
  @IsBoolean()
  enforceCurriculumWorkload?: boolean = true;
}

export class GenerationSummaryResult {
  scheduleId!: string;
  totalClassesProcessed!: number;
  totalPeriodsScheduled!: number;
  totalPeriodsRequired!: number;
  unallocatedPeriods!: number;
  classesSummary!: Array<{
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
  unallocatedDetails!: Array<{
    classId: string;
    subjectId: string;
    subjectName: string;
    remainingPeriods: number;
    reason: string;
  }>;
}
