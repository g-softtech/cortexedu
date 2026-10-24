import {
  IsUUID,
  IsNotEmpty,
  IsOptional,
  IsEnum,
  IsString,
  MaxLength,
  IsInt,
  Min,
  Max,
} from "class-validator";
import { Type } from "class-transformer";
import { AssignmentRole, AssignmentStatus } from "@schoolos/database";

export class CreateTeacherAssignmentDto {
  @IsUUID(undefined, { message: "academicYearId must be a valid UUID" })
  @IsNotEmpty({ message: "academicYearId is required" })
  academicYearId!: string;

  @IsUUID(undefined, { message: "staffProfileId must be a valid UUID" })
  @IsNotEmpty({ message: "staffProfileId is required" })
  staffProfileId!: string;

  @IsUUID(undefined, { message: "subjectId must be a valid UUID" })
  @IsNotEmpty({ message: "subjectId is required" })
  subjectId!: string;

  @IsUUID(undefined, { message: "classId must be a valid UUID" })
  @IsNotEmpty({ message: "classId is required" })
  classId!: string;

  @IsUUID(undefined, { message: "classArmId must be a valid UUID if provided" })
  @IsOptional()
  classArmId?: string | null;

  @IsEnum(AssignmentRole, { message: "role must be PRIMARY, CO_TEACHER, or ASSISTANT" })
  @IsOptional()
  role?: AssignmentRole;

  @IsString()
  @MaxLength(500, { message: "notes cannot exceed 500 characters" })
  @IsOptional()
  notes?: string | null;
}

export class UpdateTeacherAssignmentDto {
  @IsEnum(AssignmentRole, { message: "role must be PRIMARY, CO_TEACHER, or ASSISTANT" })
  @IsOptional()
  role?: AssignmentRole;

  @IsString()
  @MaxLength(500, { message: "notes cannot exceed 500 characters" })
  @IsOptional()
  notes?: string | null;
}

export class TeacherAssignmentQueryDto {
  @IsUUID(undefined, { message: "schoolId must be a valid UUID" })
  @IsOptional()
  schoolId?: string;

  @IsUUID(undefined, { message: "campusId must be a valid UUID" })
  @IsOptional()
  campusId?: string;

  @IsUUID(undefined, { message: "academicYearId must be a valid UUID" })
  @IsOptional()
  academicYearId?: string;

  @IsUUID(undefined, { message: "subjectId must be a valid UUID" })
  @IsOptional()
  subjectId?: string;

  @IsUUID(undefined, { message: "classId must be a valid UUID" })
  @IsOptional()
  classId?: string;

  @IsString()
  @IsOptional()
  classArmId?: string; // can be uuid or 'null' for class-wide

  @IsUUID(undefined, { message: "staffProfileId must be a valid UUID" })
  @IsOptional()
  staffProfileId?: string;

  @IsEnum(AssignmentRole)
  @IsOptional()
  role?: AssignmentRole;

  @IsString()
  @IsOptional()
  status?: string; // 'ACTIVE', 'INACTIVE', or 'ALL'

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 10;
}
