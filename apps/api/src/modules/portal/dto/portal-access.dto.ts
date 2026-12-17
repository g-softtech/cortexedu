import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsBoolean,
  IsEnum,
  IsInt,
  IsDateString,
  Matches,
  registerDecorator,
  ValidationOptions,
  ValidationArguments,
} from "class-validator";
import {
  StudentAccessApprovalPolicy,
  StudentEligibilityMode,
} from "./student-access-governance.dto.js";

/**
 * Validates that a string is strictly in YYYY-MM-DD format AND represents a real
 * Gregorian calendar date without month/day rollovers (rejects 2026-02-29, 2026-04-31, etc.).
 */
export function isValidGregorianDate(dateStr: string | null | undefined): boolean {
  if (!dateStr || typeof dateStr !== "string") {
    return false;
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    return false;
  }

  const parts = dateStr.split("-");
  const year = parseInt(parts[0], 10);
  const month = parseInt(parts[1], 10);
  const day = parseInt(parts[2], 10);

  if (year < 1000 || year > 9999 || month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }

  const dateObj = new Date(Date.UTC(year, month - 1, day));
  return (
    dateObj.getUTCFullYear() === year &&
    dateObj.getUTCMonth() === month - 1 &&
    dateObj.getUTCDate() === day
  );
}

export function IsStrictCalendarDate(validationOptions?: ValidationOptions) {
  return function (object: Object, propertyName: string) {
    registerDecorator({
      name: "isStrictCalendarDate",
      target: object.constructor,
      propertyName: propertyName,
      options: validationOptions,
      validator: {
        validate(value: any, _args: ValidationArguments) {
          if (value === undefined || value === null || value === "") return true;
          return isValidGregorianDate(value);
        },
        defaultMessage(args: ValidationArguments) {
          return `${args.property} must be a valid Gregorian calendar date in YYYY-MM-DD format`;
        },
      },
    });
  };
}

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

export class WardTimetableQueryDto {
  @IsString()
  @IsOptional()
  schoolId?: string;

  @IsString()
  @IsOptional()
  termId?: string;

  @IsString()
  @IsOptional()
  academicTermId?: string;
}

export class StudentTimetableQueryDto {
  @IsString()
  @IsOptional()
  schoolId?: string;

  @IsString()
  @IsOptional()
  termId?: string;

  @IsString()
  @IsOptional()
  academicTermId?: string;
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

  // Step 4.4 Governance Policy Fields
  @IsBoolean()
  @IsOptional()
  allowGuardianManagedAccess?: boolean;

  @IsBoolean()
  @IsOptional()
  allowStudentSelfServiceAccess?: boolean;

  @IsEnum(StudentAccessApprovalPolicy)
  @IsOptional()
  approvalPolicy?: StudentAccessApprovalPolicy;

  @IsEnum(StudentEligibilityMode)
  @IsOptional()
  studentEligibilityMode?: StudentEligibilityMode;

  @IsInt()
  @IsOptional()
  minimumClassDisplayOrder?: number | null;

  @IsBoolean()
  @IsOptional()
  requireGuardianEmailForIndependent?: boolean;
}

export class TeacherDashboardQueryDto {
  @IsString()
  @IsOptional()
  schoolId?: string;

  @IsStrictCalendarDate({ message: "date must be a valid Gregorian calendar date in YYYY-MM-DD format" })
  @IsOptional()
  date?: string;
}

export class TeacherCohortsQueryDto {
  @IsString()
  @IsOptional()
  schoolId?: string;

  @IsStrictCalendarDate({ message: "date must be a valid Gregorian calendar date in YYYY-MM-DD format" })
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
