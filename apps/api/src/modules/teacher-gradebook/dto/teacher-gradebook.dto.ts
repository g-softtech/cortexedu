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
