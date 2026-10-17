import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsEnum,
  IsDateString,
  IsUUID,
  IsEmail,
  IsObject,
  MinLength,
  IsInt,
} from "class-validator";
import { Gender, StaffType, StaffStatus } from "@schoolos/database";

export class CreateStaffDto {
  @IsString()
  @IsNotEmpty({ message: "First name is required" })
  firstName!: string;

  @IsString()
  @IsNotEmpty({ message: "Last name is required" })
  lastName!: string;

  @IsString()
  @IsOptional()
  middleName?: string;

  @IsEnum(Gender, { message: "Invalid gender value" })
  @IsNotEmpty({ message: "Gender is required" })
  gender!: Gender;

  @IsDateString({}, { message: "dateOfBirth must be a valid ISO date string" })
  @IsNotEmpty({ message: "dateOfBirth is mandatory" })
  dateOfBirth!: string;

  @IsDateString({}, { message: "joiningDate must be a valid ISO date string" })
  @IsNotEmpty({ message: "joiningDate is mandatory" })
  joiningDate!: string;

  @IsString()
  @IsOptional()
  phone?: string;

  @IsEmail({}, { message: "email must be a valid email address" })
  @IsOptional()
  email?: string;

  @IsEnum(StaffType, { message: "Invalid staffType value" })
  @IsOptional()
  staffType?: StaffType;

  @IsUUID(undefined, { message: "primaryCampusId must be a valid UUID" })
  @IsNotEmpty({ message: "primaryCampusId is required" })
  primaryCampusId!: string;
}

export class UpdateStaffProfileDto {
  @IsString()
  @IsOptional()
  firstName?: string;

  @IsString()
  @IsOptional()
  lastName?: string;

  @IsString()
  @IsOptional()
  middleName?: string;

  @IsEnum(Gender, { message: "Invalid gender value" })
  @IsOptional()
  gender?: Gender;

  @IsString()
  @IsOptional()
  phone?: string;

  @IsEmail({}, { message: "email must be a valid email address" })
  @IsOptional()
  email?: string;

  @IsEnum(StaffType, { message: "Invalid staffType value" })
  @IsOptional()
  staffType?: StaffType;
}

export class ReassignPrimaryCampusDto {
  @IsUUID(undefined, { message: "primaryCampusId must be a valid UUID" })
  @IsNotEmpty({ message: "primaryCampusId is required" })
  primaryCampusId!: string;

  @IsString()
  @IsOptional()
  roleTitle?: string;
}

export class AllocateCampusDto {
  @IsUUID(undefined, { message: "campusId must be a valid UUID" })
  @IsNotEmpty({ message: "campusId is required" })
  campusId!: string;

  @IsString()
  @IsOptional()
  roleTitle?: string;
}

export class UpdateStaffStatusDto {
  @IsEnum(StaffStatus, { message: "Invalid status value" })
  @IsNotEmpty({ message: "status is required" })
  status!: StaffStatus;

  @IsEnum(StaffStatus, { message: "Invalid expectedStatus value" })
  @IsOptional()
  expectedStatus?: StaffStatus;

  @IsString()
  @IsOptional()
  reason?: string;

  @IsDateString({}, { message: "exitDate must be a valid ISO date string" })
  @IsOptional()
  exitDate?: string;

  @IsDateString({}, { message: "effectiveDate must be a valid ISO date string" })
  @IsOptional()
  effectiveDate?: string;

  @IsObject()
  @IsOptional()
  metadata?: Record<string, any>;
}

export class ReactivateStaffDto {
  @IsString({ message: "Reactivation reason must be a string" })
  @IsNotEmpty({ message: "Reactivation reason is mandatory" })
  @MinLength(10, { message: "Reactivation reason must be at least 10 characters long" })
  reason!: string;

  @IsInt({ message: "expectedCycle must be an integer" })
  @IsOptional()
  expectedCycle?: number;

  @IsDateString({}, { message: "effectiveDate must be a valid ISO date string" })
  @IsOptional()
  effectiveDate?: string;

  @IsObject()
  @IsOptional()
  metadata?: Record<string, any>;
}

export class LinkStaffUserDto {
  @IsUUID(undefined, { message: "userId must be a valid UUID" })
  @IsNotEmpty({ message: "userId is required" })
  userId!: string;
}
