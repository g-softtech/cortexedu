import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsEnum,
  IsDateString,
  IsBoolean,
  IsUUID,
} from "class-validator";
import { StudentStatus, Gender, GuardianRelationship, GuardianAuthorityBasis } from "@schoolos/database";

export class CreateStudentDto {
  @IsString()
  @IsNotEmpty({ message: "First name is required" })
  firstName!: string;

  @IsString()
  @IsNotEmpty({ message: "Last name is required" })
  lastName!: string;

  @IsString()
  @IsOptional()
  middleName?: string;

  @IsEnum(Gender)
  @IsOptional()
  gender?: Gender;

  @IsDateString()
  @IsOptional()
  dateOfBirth?: string;

  @IsDateString()
  @IsOptional()
  admissionDate?: string;

  @IsString()
  @IsOptional()
  nationality?: string;

  @IsString()
  @IsOptional()
  currentCampusId?: string;

  @IsString()
  @IsOptional()
  customStudentNumber?: string;

  @IsString()
  @IsOptional()
  enrollmentAcademicYearId?: string;

  @IsString()
  @IsOptional()
  enrollmentClassId?: string;

  @IsString()
  @IsOptional()
  enrollmentClassArmId?: string;
}

export class UpdateStudentDto {
  @IsString()
  @IsOptional()
  firstName?: string;

  @IsString()
  @IsOptional()
  lastName?: string;

  @IsString()
  @IsOptional()
  middleName?: string;

  @IsEnum(Gender)
  @IsOptional()
  gender?: Gender;

  @IsDateString()
  @IsOptional()
  dateOfBirth?: string;

  @IsDateString()
  @IsOptional()
  admissionDate?: string;

  @IsString()
  @IsOptional()
  nationality?: string;

  @IsEnum(StudentStatus)
  @IsOptional()
  status?: StudentStatus;

  @IsString()
  @IsOptional()
  currentCampusId?: string;
}

export class CreateGuardianDto {
  @IsString()
  @IsNotEmpty({ message: "First name is required" })
  firstName!: string;

  @IsString()
  @IsNotEmpty({ message: "Last name is required" })
  lastName!: string;

  @IsString()
  @IsOptional()
  email?: string;

  @IsString()
  @IsOptional()
  phone?: string;

  @IsString()
  @IsOptional()
  address?: string;

  @IsString()
  @IsOptional()
  occupation?: string;
}

export class UpdateGuardianDto {
  @IsString()
  @IsOptional()
  firstName?: string;

  @IsString()
  @IsOptional()
  lastName?: string;

  @IsString()
  @IsOptional()
  email?: string;

  @IsString()
  @IsOptional()
  phone?: string;

  @IsString()
  @IsOptional()
  address?: string;

  @IsString()
  @IsOptional()
  occupation?: string;

  @IsBoolean()
  @IsOptional()
  syncUserAccountEmail?: boolean;
}

export class LinkGuardianDto {
  @IsString()
  @IsNotEmpty({ message: "Guardian ID is required" })
  guardianId!: string;

  @IsEnum(GuardianRelationship)
  relationship!: GuardianRelationship;

  @IsBoolean()
  @IsOptional()
  isPrimary?: boolean;

  @IsBoolean()
  @IsOptional()
  isEmergencyContact?: boolean;
}

export class UpdateGuardianAuthorityDto {
  @IsBoolean()
  grant!: boolean;

  @IsEnum(GuardianAuthorityBasis)
  @IsOptional()
  authorityBasis?: GuardianAuthorityBasis;

  @IsString()
  @IsOptional()
  revocationReason?: string;
}

export class CreateEnrollmentDto {
  @IsString()
  @IsNotEmpty({ message: "Academic Year ID is required" })
  academicYearId!: string;

  @IsString()
  @IsNotEmpty({ message: "Class ID is required" })
  classId!: string;

  @IsString()
  @IsOptional()
  classArmId?: string;

  @IsString()
  @IsNotEmpty({ message: "Campus ID is required" })
  campusId!: string;

  @IsDateString()
  @IsOptional()
  enrollmentDate?: string;

  @IsString()
  @IsOptional()
  notes?: string;

  @IsUUID(undefined, { message: "Academic Pathway ID must be a valid UUID" })
  @IsOptional()
  subjectGroupId?: string | null;
}

export class TransferEnrollmentDto {
  @IsUUID(undefined, { message: "Destination Academic Year ID must be a valid UUID" })
  @IsOptional()
  destinationAcademicYearId?: string;

  @IsString()
  @IsNotEmpty({ message: "Destination Class ID is required" })
  destinationClassId!: string;

  @IsString()
  @IsOptional()
  destinationClassArmId?: string;

  @IsString()
  @IsNotEmpty({ message: "Destination Campus ID is required" })
  destinationCampusId!: string;

  @IsUUID(undefined, { message: "Academic Pathway ID must be a valid UUID" })
  @IsOptional()
  subjectGroupId?: string | null;

  @IsDateString()
  @IsOptional()
  transferDate?: string;

  @IsString()
  @IsOptional()
  reason?: string;
}

export class WithdrawEnrollmentDto {
  @IsString()
  @IsNotEmpty({ message: "Withdrawal reason is required" })
  reason!: string;

  @IsDateString()
  @IsOptional()
  exitDate?: string;

  @IsString()
  @IsOptional()
  notes?: string;

  @IsUUID(undefined, { message: "Academic Pathway ID must be a valid UUID" })
  @IsOptional()
  subjectGroupId?: string | null;
}
