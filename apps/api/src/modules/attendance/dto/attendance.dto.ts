import {
  IsArray,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from "class-validator";
import { Type } from "class-transformer";
import {
  AttendanceStatus,
  AttendanceRegisterStatus,
  AttendanceExcusedPolicy,
} from "@schoolos/database";

export class QueryAttendanceRegistersDto {
  @IsString()
  @IsNotEmpty()
  schoolId!: string;

  @IsString()
  @IsOptional()
  academicYearId?: string;

  @IsString()
  @IsOptional()
  termId?: string;

  @IsString()
  @IsOptional()
  classId?: string;

  @IsString()
  @IsOptional()
  classArmId?: string;

  @IsString()
  @IsOptional()
  campusId?: string;

  @IsEnum(AttendanceRegisterStatus)
  @IsOptional()
  status?: AttendanceRegisterStatus;

  @IsString()
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: "date must follow YYYY-MM-DD format" })
  date?: string;

  @IsString()
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: "startDate must follow YYYY-MM-DD format" })
  startDate?: string;

  @IsString()
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: "endDate must follow YYYY-MM-DD format" })
  endDate?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  skip: number = 0;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  take: number = 50;
}

export class GetEligibleStudentsQueryDto {
  @IsString()
  @IsNotEmpty()
  schoolId!: string;

  @IsString()
  @IsNotEmpty()
  academicYearId!: string;

  @IsString()
  @IsNotEmpty()
  classId!: string;

  @IsString()
  @IsOptional()
  classArmId?: string;

  @IsString()
  @IsOptional()
  campusId?: string;

  @IsString()
  @IsNotEmpty()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: "date must follow YYYY-MM-DD format" })
  date!: string;

  @IsEnum(AttendanceRegisterStatus)
  @IsOptional()
  status?: AttendanceRegisterStatus;
}

export class AttendanceRecordInputDto {
  @IsString()
  @IsNotEmpty()
  studentId!: string;

  @IsString()
  @IsNotEmpty()
  enrollmentId!: string;

  @IsEnum(AttendanceStatus)
  status: AttendanceStatus = AttendanceStatus.UNMARKED;

  @IsString()
  @IsOptional()
  @MaxLength(255)
  excuseReason?: string | null;
}

export class BulkCreateAttendanceRegisterDto {
  @IsString()
  @IsNotEmpty()
  schoolId!: string;

  @IsString()
  @IsNotEmpty()
  academicYearId!: string;

  @IsString()
  @IsNotEmpty()
  termId!: string;

  @IsString()
  @IsNotEmpty()
  classId!: string;

  @IsString()
  @IsOptional()
  classArmId?: string | null;

  @IsString()
  @IsOptional()
  campusId?: string | null;

  @IsString()
  @IsNotEmpty()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: "date must follow YYYY-MM-DD format" })
  date!: string;

  @IsEnum(AttendanceRegisterStatus)
  @IsOptional()
  status?: AttendanceRegisterStatus;

  @IsArray()
  @IsOptional()
  @ValidateNested({ each: true })
  @Type(() => AttendanceRecordInputDto)
  records?: AttendanceRecordInputDto[];
}

export class FinalizeAttendanceRegisterDto {
  @IsString()
  @IsOptional()
  schoolId?: string;
}

export class ReopenAttendanceRegisterDto {
  @IsString()
  @IsOptional()
  schoolId?: string;

  @IsString()
  @IsOptional()
  reason?: string;

  @IsString()
  @IsOptional()
  @MinLength(5, { message: "reopenReason must be at least 5 characters long" })
  @MaxLength(500, { message: "reopenReason cannot exceed 500 characters" })
  reopenReason?: string;
}

export class StudentAttendanceHistoryQueryDto {
  @IsString()
  @IsNotEmpty()
  schoolId!: string;

  @IsString()
  @IsOptional()
  academicYearId?: string;

  @IsString()
  @IsOptional()
  termId?: string;

  @IsString()
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: "date must follow YYYY-MM-DD format" })
  date?: string;

  @IsString()
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: "startDate must follow YYYY-MM-DD format" })
  startDate?: string;

  @IsString()
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: "endDate must follow YYYY-MM-DD format" })
  endDate?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  skip: number = 0;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  take: number = 50;
}

export class GetAttendancePolicyQueryDto {
  @IsString()
  @IsNotEmpty()
  schoolId!: string;
}

export class UpdateAttendancePolicyDto {
  @IsString()
  @IsNotEmpty()
  schoolId!: string;

  @IsEnum(AttendanceExcusedPolicy)
  excusedPolicy!: AttendanceExcusedPolicy;
}

export class GetStudentAttendanceSummaryQueryDto {
  @IsString()
  @IsNotEmpty()
  schoolId!: string;

  @IsString()
  @IsNotEmpty()
  academicYearId!: string;

  @IsString()
  @IsNotEmpty()
  termId!: string;
}

export class GetCohortAttendanceSummaryQueryDto {
  @IsString()
  @IsNotEmpty()
  schoolId!: string;

  @IsString()
  @IsNotEmpty()
  academicYearId!: string;

  @IsString()
  @IsNotEmpty()
  termId!: string;

  @IsString()
  @IsNotEmpty()
  classId!: string;

  @IsString()
  @IsOptional()
  classArmId?: string;

  @IsString()
  @IsOptional()
  campusId?: string;
}

export class GetSchoolAttendanceSummaryQueryDto {
  @IsString()
  @IsNotEmpty()
  schoolId!: string;

  @IsString()
  @IsNotEmpty()
  academicYearId!: string;

  @IsString()
  @IsNotEmpty()
  termId!: string;

  @IsString()
  @IsOptional()
  campusId?: string;
}

