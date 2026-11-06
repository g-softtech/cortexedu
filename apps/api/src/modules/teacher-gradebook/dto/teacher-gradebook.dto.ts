import {
  IsString,
  IsUUID,
  IsOptional,
  IsArray,
  ValidateNested,
  IsNumber,
  IsBoolean,
  Min,
} from "class-validator";
import { Type } from "class-transformer";

export class GetGradebookMatrixQueryDto {
  @IsUUID()
  schoolId!: string;

  @IsUUID()
  academicYearId!: string;

  @IsUUID()
  termId!: string;

  @IsUUID()
  classId!: string;

  @IsOptional()
  @IsUUID()
  classArmId?: string;

  @IsUUID()
  subjectId!: string;
}

export class SaveDraftScoreItemDto {
  @IsUUID()
  assessmentComponentId!: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  score?: number | null;

  @IsBoolean()
  isAbsent!: boolean;

  @IsBoolean()
  isExempt!: boolean;

  @IsOptional()
  @IsString()
  reason?: string;
}

export class SaveDraftStudentEntryDto {
  @IsUUID()
  studentId!: string;

  @IsUUID()
  enrollmentId!: string;

  @IsNumber()
  @Min(1)
  expectedVersion!: number;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SaveDraftScoreItemDto)
  scores!: SaveDraftScoreItemDto[];
}

export class SaveDraftFlatScoreDto {
  @IsUUID()
  studentId!: string;

  @IsOptional()
  @IsUUID()
  enrollmentId?: string;

  @IsUUID()
  assessmentComponentId!: string;

  @IsOptional()
  @IsNumber()
  score?: number | null;

  @IsBoolean()
  isAbsent!: boolean;

  @IsBoolean()
  isExempt!: boolean;

  @IsOptional()
  @IsNumber()
  expectedVersion?: number;

  @IsOptional()
  @IsString()
  reason?: string;
}

export class SaveDraftGradebookDto {
  @IsUUID()
  schoolId!: string;

  @IsUUID()
  academicYearId!: string;

  @IsUUID()
  termId!: string;

  @IsUUID()
  classId!: string;

  @IsOptional()
  @IsUUID()
  classArmId?: string;

  @IsUUID()
  subjectId!: string;

  @IsOptional()
  @IsString()
  reason?: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SaveDraftStudentEntryDto)
  entries?: SaveDraftStudentEntryDto[];

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SaveDraftFlatScoreDto)
  scores?: SaveDraftFlatScoreDto[];
}

export class SubmitGradebookDto {
  @IsUUID()
  schoolId!: string;

  @IsUUID()
  academicYearId!: string;

  @IsUUID()
  termId!: string;

  @IsUUID()
  classId!: string;

  @IsOptional()
  @IsUUID()
  classArmId?: string;

  @IsUUID()
  subjectId!: string;
}

export class GetScoreAuditHistoryDto {
  @IsUUID()
  schoolId!: string;

  @IsUUID()
  studentId!: string;

  @IsUUID()
  academicYearId!: string;

  @IsUUID()
  termId!: string;

  @IsUUID()
  classId!: string;

  @IsOptional()
  @IsUUID()
  classArmId?: string;

  @IsUUID()
  subjectId!: string;

  @IsOptional()
  @IsUUID()
  assessmentComponentId?: string;
}

export class HistoricalCorrectionDto {
  @IsUUID()
  schoolId!: string;

  @IsUUID()
  studentId!: string;

  @IsUUID()
  assessmentComponentId!: string;

  @IsUUID()
  academicYearId!: string;

  @IsUUID()
  termId!: string;

  @IsUUID()
  classId!: string;

  @IsOptional()
  @IsUUID()
  classArmId?: string;

  @IsUUID()
  subjectId!: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  newScore?: number | null;

  @IsBoolean()
  isAbsent!: boolean;

  @IsBoolean()
  isExempt!: boolean;

  @IsString()
  correctionReason!: string;

  @IsNumber()
  @Min(1)
  expectedVersion!: number;
}
