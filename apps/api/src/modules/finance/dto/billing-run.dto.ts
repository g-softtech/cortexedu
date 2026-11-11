import {
  IsUUID,
  IsEnum,
  IsString,
  IsOptional,
  IsDateString,
  IsBoolean,
  IsInt,
  Min,
} from "class-validator";
import { Type } from "class-transformer";
import { FinBillingTargetType, FinBillingRunStatus } from "@schoolos/database";

export class CreateCohortBillingRunDto {
  @IsUUID()
  schoolId!: string;

  @IsUUID()
  academicYearId!: string;

  @IsUUID()
  termId!: string;

  @IsUUID()
  feeStructureId!: string;

  @IsEnum(FinBillingTargetType)
  targetType!: FinBillingTargetType;

  @IsString()
  targetScopeId!: string; // classId, classArmId, campusId, or "SCHOOL_WIDE"

  @IsOptional()
  @IsUUID()
  campusId?: string;

  @IsOptional()
  @IsDateString()
  effectiveDate?: string;

  @IsDateString()
  dueDate!: string;

  @IsOptional()
  @IsString()
  idempotencyKey?: string;

  @IsOptional()
  @IsBoolean()
  allowReplacementOfVoided?: boolean = false;

  @IsOptional()
  @IsString()
  notes?: string;
}

export class RetryBillingRunDto {
  @IsUUID()
  schoolId!: string;

  @IsOptional()
  @IsUUID("4", { each: true })
  studentIds?: string[];
}

export class QueryBillingRunsDto {
  @IsUUID()
  schoolId!: string;

  @IsOptional()
  @IsUUID()
  academicYearId?: string;

  @IsOptional()
  @IsUUID()
  termId?: string;

  @IsOptional()
  @IsUUID()
  campusId?: string;

  @IsOptional()
  @IsEnum(FinBillingRunStatus)
  status?: FinBillingRunStatus;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  limit?: number = 50;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  offset?: number = 0;
}
