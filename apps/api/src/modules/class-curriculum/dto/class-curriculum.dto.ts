import {
  IsUUID,
  IsNotEmpty,
  IsOptional,
  IsEnum,
  IsInt,
  Min,
  Max,
  IsString,
  MaxLength,
} from "class-validator";
import { Type } from "class-transformer";
import { OfferingType, OfferingStatus } from "@schoolos/database";

export { OfferingType, OfferingStatus };

export class CreateClassSubjectOfferingDto {
  @IsUUID(undefined, { message: "academicYearId must be a valid UUID" })
  @IsNotEmpty({ message: "academicYearId is required" })
  academicYearId!: string;

  @IsUUID(undefined, { message: "classId must be a valid UUID" })
  @IsNotEmpty({ message: "classId is required" })
  classId!: string;

  @IsUUID(undefined, { message: "classArmId must be a valid UUID if provided" })
  @IsOptional()
  classArmId?: string | null;

  @IsUUID(undefined, { message: "subjectId must be a valid UUID" })
  @IsNotEmpty({ message: "subjectId is required" })
  subjectId!: string;

  @IsUUID(undefined, { message: "subjectGroupId must be a valid UUID if provided" })
  @IsOptional()
  subjectGroupId?: string | null;

  @IsEnum(OfferingType, { message: "offeringType must be COMPULSORY, ELECTIVE, or REMEDIAL" })
  @IsOptional()
  offeringType?: OfferingType = OfferingType.COMPULSORY;

  @Type(() => Number)
  @IsInt({ message: "periodsPerWeek must be a positive integer" })
  @Min(1, { message: "periodsPerWeek must be at least 1" })
  @Max(2147483647, { message: "periodsPerWeek exceeds integer storage capacity" })
  @IsNotEmpty({ message: "periodsPerWeek is required" })
  periodsPerWeek!: number;

  @IsString()
  @MaxLength(500, { message: "notes cannot exceed 500 characters" })
  @IsOptional()
  notes?: string;
}

export class UpdateClassSubjectOfferingDto {
  @IsUUID(undefined, { message: "subjectGroupId must be a valid UUID if provided" })
  @IsOptional()
  subjectGroupId?: string | null;

  @IsEnum(OfferingType, { message: "offeringType must be COMPULSORY, ELECTIVE, or REMEDIAL" })
  @IsOptional()
  offeringType?: OfferingType;

  @Type(() => Number)
  @IsInt({ message: "periodsPerWeek must be a positive integer" })
  @Min(1, { message: "periodsPerWeek must be at least 1" })
  @Max(2147483647, { message: "periodsPerWeek exceeds integer storage capacity" })
  @IsOptional()
  periodsPerWeek?: number;

  @IsString()
  @MaxLength(500, { message: "notes cannot exceed 500 characters" })
  @IsOptional()
  notes?: string;
}

export class ClassSubjectOfferingQueryDto {
  @IsOptional()
  @IsString()
  schoolId?: string;

  @IsOptional()
  @IsUUID(undefined, { message: "campusId must be a valid UUID" })
  campusId?: string;

  @IsOptional()
  @IsUUID()
  academicYearId?: string;

  @IsOptional()
  @IsUUID()
  classId?: string;

  @IsOptional()
  @IsString()
  classArmId?: string; // UUID or 'class-wide' or undefined

  @IsOptional()
  @IsUUID()
  subjectId?: string;

  @IsOptional()
  @IsUUID()
  subjectGroupId?: string;

  @IsOptional()
  @IsString()
  offeringType?: string; // COMPULSORY, ELECTIVE, REMEDIAL, or ALL

  @IsOptional()
  @IsString()
  status?: string; // ACTIVE, INACTIVE, ALL

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  limit?: number = 50;
}

export class ReconciliationReportQueryDto {
  @IsOptional()
  @IsString()
  schoolId?: string;

  @IsOptional()
  @IsUUID()
  academicYearId?: string;

  @IsOptional()
  @IsUUID()
  classId?: string;

  @IsOptional()
  @IsString()
  findingType?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  limit?: number = 50;
}
