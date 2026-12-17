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

  @IsString()
  @IsOptional()
  designation?: string;

  @IsUUID(undefined, { message: "departmentId must be a valid UUID" })
  @IsOptional()
  departmentId?: string;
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

  @IsString()
  @IsOptional()
  designation?: string | null;

  @IsOptional()
  departmentId?: string | null;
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

/**
 * DTO for updating staff employment status.
 *
 * Supports optional Optimistic Concurrency Control (OCC) via `expectedStatus`.
 * - When `expectedStatus` is supplied: If the current profile status differs from `expectedStatus`,
 *   the API returns HTTP 409 Conflict.
 * - When `expectedStatus` is omitted: In-flight transactional race conditions are atomically protected
 *   via database predicates (returning HTTP 409 Conflict), while sequential requests with invalid state
 *   transitions return HTTP 400 Bad Request per the lifecycle state machine.
 */
export class UpdateStaffStatusDto {
  @IsEnum(StaffStatus, { message: "Invalid status value" })
  @IsNotEmpty({ message: "status is required" })
  status!: StaffStatus;

  /**
   * Optional OCC precondition: The status that the caller expects the profile to be in currently.
   * If the persisted status does not match, HTTP 409 Conflict is returned.
   */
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

/**
 * DTO for reactivating an exited staff member (TERMINATED or RESIGNED).
 *
 * Supports optional Optimistic Concurrency Control (OCC) via `expectedCycle`.
 * - When `expectedCycle` is supplied: If the profile has already been reactivated or its employment
 *   cycle does not match `expectedCycle`, the API returns HTTP 409 Conflict.
 * - When `expectedCycle` is omitted: Stale or invalid reactivation requests (e.g. attempting to
 *   reactivate an ACTIVE staff member) return HTTP 400 Bad Request. In-flight race collisions still
 *   return HTTP 409 Conflict via atomic database predicates.
 */
export class ReactivateStaffDto {
  @IsString({ message: "Reactivation reason must be a string" })
  @IsNotEmpty({ message: "Reactivation reason is mandatory" })
  @MinLength(10, { message: "Reactivation reason must be at least 10 characters long" })
  reason!: string;

  /**
   * Optional OCC precondition: The employment cycle counter that the caller expects the profile to have currently.
   * If the cycle has advanced or the staff member is already active, HTTP 409 Conflict is returned.
   */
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

export class CreateStaffInvitationDto {
  @IsEmail({}, { message: "nominatedEmail must be a valid email address" })
  @IsNotEmpty({ message: "nominatedEmail is required" })
  nominatedEmail!: string;

  @IsString({ message: "roleCode must be a string" })
  @IsNotEmpty({ message: "roleCode is required" })
  roleCode!: string;
}

export class VerifyStaffInvitationDto {
  @IsString({ message: "token must be a string" })
  @IsNotEmpty({ message: "token is required" })
  token!: string;
}

export class ActivateStaffInvitationDto {
  @IsString({ message: "token must be a string" })
  @IsNotEmpty({ message: "token is required" })
  token!: string;

  @IsString({ message: "password must be a string" })
  @IsNotEmpty({ message: "password is required" })
  @MinLength(8, { message: "Password must be at least 8 characters long" })
  password!: string;
}

