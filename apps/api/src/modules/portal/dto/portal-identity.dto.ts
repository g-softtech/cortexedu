import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsEmail,
  IsEnum,
  MinLength,
  IsInt,
  Min,
  Max,
} from "class-validator";
import { GuardianRelationship, PortalTargetType } from "@schoolos/database";

export class CreateGuardianInvitationDto {
  @IsString()
  @IsOptional()
  tenantId?: string;

  @IsString()
  @IsNotEmpty()
  guardianId!: string;

  @IsInt()
  @IsOptional()
  @Min(1)
  @Max(30)
  expiresInDays?: number;
}

export class AcceptGuardianInvitationDto {
  @IsString()
  @IsNotEmpty()
  token!: string;

  @IsString()
  @IsNotEmpty()
  @MinLength(8, { message: "Password must be at least 8 characters" })
  password!: string;

  @IsString()
  @IsOptional()
  firstName?: string;

  @IsString()
  @IsOptional()
  lastName?: string;
}

export class ProvisionStudentAccessDto {
  @IsString()
  @IsOptional()
  schoolId?: string;

  @IsString()
  @IsNotEmpty()
  studentId!: string;

  @IsEmail({}, { message: "A valid deliverable email address is required" })
  @IsNotEmpty()
  email!: string;

  @IsString()
  @IsNotEmpty()
  @MinLength(8, { message: "Password must be at least 8 characters" })
  initialPassword!: string;

  @IsEmail({}, { message: "Optional custom email must be valid" })
  @IsOptional()
  customEmail?: string;
}

export class CreateStudentActivationSlipDto {
  @IsString()
  @IsOptional()
  schoolId?: string;

  @IsString()
  @IsNotEmpty()
  studentId!: string;

  @IsInt()
  @IsOptional()
  @Min(1)
  @Max(90)
  expiresInDays?: number;
}

export class ActivateStudentWithSlipDto {
  @IsString()
  @IsNotEmpty()
  token!: string;

  @IsEmail({}, { message: "A valid deliverable email address is required" })
  @IsNotEmpty()
  email!: string;

  @IsString()
  @IsNotEmpty()
  @MinLength(8, { message: "Password must be at least 8 characters" })
  password!: string;
}

export class AdminLinkIdentityDto {
  @IsString()
  @IsNotEmpty()
  tenantId!: string;

  @IsEnum(PortalTargetType, { message: "domainType must be GUARDIAN or STUDENT" })
  domainType!: PortalTargetType;

  @IsString()
  @IsNotEmpty()
  domainRecordId!: string;

  @IsString()
  @IsNotEmpty()
  targetUserId!: string;

  @IsString()
  @IsNotEmpty()
  justificationReason!: string;
}

export class AdminUnlinkIdentityDto {
  @IsString()
  @IsNotEmpty()
  tenantId!: string;

  @IsEnum(PortalTargetType, { message: "domainType must be GUARDIAN or STUDENT" })
  domainType!: PortalTargetType;

  @IsString()
  @IsNotEmpty()
  domainRecordId!: string;

  @IsString()
  @IsNotEmpty()
  justificationReason!: string;
}

export class CustodyManagementDto {
  @IsString()
  @IsOptional()
  tenantId?: string;

  @IsString()
  @IsNotEmpty()
  guardianId!: string;

  @IsString()
  @IsNotEmpty()
  studentId!: string;

  @IsEnum(GuardianRelationship)
  @IsOptional()
  relationship?: GuardianRelationship;
}

export class UnlinkWardDto {
  @IsString()
  @IsOptional()
  tenantId?: string;

  @IsString()
  @IsNotEmpty()
  guardianId!: string;

  @IsString()
  @IsNotEmpty()
  studentId!: string;
}

export class SuspendAccessDto {
  @IsString()
  @IsNotEmpty()
  tenantId!: string;

  @IsEnum(PortalTargetType)
  domainType!: PortalTargetType;

  @IsString()
  @IsNotEmpty()
  domainRecordId!: string;

  @IsString()
  @IsNotEmpty()
  reason!: string;
}

export class ReactivateAccessDto {
  @IsString()
  @IsNotEmpty()
  tenantId!: string;

  @IsEnum(PortalTargetType)
  domainType!: PortalTargetType;

  @IsString()
  @IsNotEmpty()
  domainRecordId!: string;

  @IsString()
  @IsNotEmpty()
  reason!: string;
}
