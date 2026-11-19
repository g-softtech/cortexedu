import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsBoolean,
  IsDateString,
  Matches,
} from "class-validator";

export class PortalContextQueryDto {
  @IsString()
  @IsOptional()
  schoolId?: string;

  @IsString()
  @IsOptional()
  role?: "GUARDIAN" | "STUDENT" | "TEACHER" | "STAFF";
}

export class WardQueryDto {
  @IsString()
  @IsOptional()
  schoolId?: string;
}

export class WardAttendanceQueryDto {
  @IsString()
  @IsOptional()
  schoolId?: string;

  @IsString()
  @IsOptional()
  academicYearId?: string;

  @IsString()
  @IsOptional()
  termId?: string;

  @IsDateString()
  @IsOptional()
  startDate?: string;

  @IsDateString()
  @IsOptional()
  endDate?: string;
}

export class WardResultsQueryDto {
  @IsString()
  @IsOptional()
  schoolId?: string;

  @IsString()
  @IsOptional()
  academicYearId?: string;

  @IsString()
  @IsOptional()
  termId?: string;
}

export class WardFinanceQueryDto {
  @IsString()
  @IsOptional()
  schoolId?: string;
}

export class StudentAttendanceQueryDto {
  @IsString()
  @IsOptional()
  schoolId?: string;

  @IsString()
  @IsOptional()
  academicYearId?: string;

  @IsString()
  @IsOptional()
  termId?: string;

  @IsDateString()
  @IsOptional()
  startDate?: string;

  @IsDateString()
  @IsOptional()
  endDate?: string;
}

export class StudentResultsQueryDto {
  @IsString()
  @IsOptional()
  schoolId?: string;

  @IsString()
  @IsOptional()
  academicYearId?: string;

  @IsString()
  @IsOptional()
  termId?: string;
}

export class StudentFinanceQueryDto {
  @IsString()
  @IsOptional()
  schoolId?: string;
}

export class StudentLearningQueryDto {
  @IsString()
  @IsOptional()
  schoolId?: string;

  @IsString()
  @IsOptional()
  academicYearId?: string;

  @IsString()
  @IsOptional()
  termId?: string;
}

export class UpdatePortalSchoolConfigDto {
  @IsString()
  @IsNotEmpty()
  schoolId!: string;

  @IsBoolean()
  @IsOptional()
  isStudentPortalEnabled?: boolean;

  @IsBoolean()
  @IsOptional()
  allowStudentFinancials?: boolean;

  @IsBoolean()
  @IsOptional()
  allowStudentAttendanceView?: boolean;

  @IsBoolean()
  @IsOptional()
  allowStudentReportCardView?: boolean;
}

export class TeacherDashboardQueryDto {
  @IsString()
  @IsOptional()
  schoolId?: string;

  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: "date must follow YYYY-MM-DD format" })
  @IsOptional()
  date?: string;
}

export class TeacherCohortsQueryDto {
  @IsString()
  @IsOptional()
  schoolId?: string;

  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: "date must follow YYYY-MM-DD format" })
  @IsOptional()
  date?: string;
}

export class TeacherCohortRosterQueryDto {
  @IsString()
  @IsOptional()
  schoolId?: string;

  @IsString()
  @IsOptional()
  classArmId?: string;
}
