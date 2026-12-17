import {
  IsBoolean,
  IsEmail,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from "class-validator";
import { SchoolApplicationRejectionCode } from "@schoolos/database";

export class SubmitSchoolApplicationDto {
  @IsString()
  @IsNotEmpty()
  @MinLength(2)
  @MaxLength(120)
  schoolName!: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  organizationName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  schoolType?: string;

  @IsString()
  @IsNotEmpty()
  @MinLength(2)
  @MaxLength(120)
  primaryCampusName!: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100000)
  estimatedStudentCount?: number;

  @IsString()
  @IsNotEmpty()
  @MinLength(2)
  @MaxLength(120)
  countryState!: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  websiteUrl?: string;

  @IsString()
  @IsNotEmpty()
  @MinLength(1)
  @MaxLength(80)
  applicantFirstName!: string;

  @IsString()
  @IsNotEmpty()
  @MinLength(1)
  @MaxLength(80)
  applicantLastName!: string;

  @IsEmail()
  @IsNotEmpty()
  applicantEmail!: string;

  @IsString()
  @IsNotEmpty()
  @MinLength(7)
  @MaxLength(30)
  applicantPhone!: string;

  @IsString()
  @IsNotEmpty()
  @MinLength(2)
  @MaxLength(80)
  applicantRoleTitle!: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  applicantNotes?: string;

  @IsBoolean()
  @IsOptional()
  proposedAdminSameAsApplicant?: boolean;

  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  proposedAdminFirstName?: string;

  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  proposedAdminLastName?: string;

  @IsOptional()
  @IsEmail()
  proposedAdminEmail?: string;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  proposedAdminPhone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  website_hp?: string;

  @IsOptional()
  @IsString()
  @MaxLength(4096)
  turnstileToken?: string;
}

export class LookupApplicationStatusDto {
  @IsString()
  @IsNotEmpty()
  applicationNumber!: string;

  @IsString()
  @IsNotEmpty()
  token!: string;
}

export class RespondToApplicationDto {
  @IsString()
  @IsNotEmpty()
  applicationNumber!: string;

  @IsString()
  @IsNotEmpty()
  token!: string;

  @IsString()
  @IsNotEmpty()
  @MinLength(2)
  @MaxLength(2000)
  responseText!: string;

  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  schoolName?: string;

  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  primaryCampusName?: string;

  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  proposedAdminFirstName?: string;

  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  proposedAdminLastName?: string;

  @IsOptional()
  @IsEmail()
  proposedAdminEmail?: string;
}

export class WithdrawApplicationDto {
  @IsString()
  @IsNotEmpty()
  applicationNumber!: string;

  @IsString()
  @IsNotEmpty()
  token!: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  withdrawalReason?: string;
}

export class RequestApplicationInfoDto {
  @IsString()
  @IsNotEmpty()
  @MinLength(5)
  @MaxLength(1000)
  reviewerPrompt!: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  internalNotes?: string;
}

export class RejectApplicationDto {
  @IsEnum(SchoolApplicationRejectionCode)
  rejectionCode!: SchoolApplicationRejectionCode;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  publicRejectionDetail?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  internalNotes?: string;
}

export class ApproveApplicationDto {
  @IsString()
  @IsNotEmpty()
  @MinLength(2)
  @MaxLength(64)
  @Matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, {
    message: "assignedTenantSlug must be lowercase alphanumeric with hyphens.",
  })
  assignedTenantSlug!: string;

  @IsString()
  @IsNotEmpty()
  @MinLength(2)
  @MaxLength(24)
  @Matches(/^[A-Za-z0-9_-]+$/, {
    message: "assignedSchoolCode must be alphanumeric with optional hyphens or underscores.",
  })
  assignedSchoolCode!: string;

  @IsString()
  @IsNotEmpty()
  @MinLength(2)
  @MaxLength(24)
  @Matches(/^[A-Za-z0-9_-]+$/, {
    message: "assignedCampusCode must be alphanumeric with optional hyphens or underscores.",
  })
  assignedCampusCode!: string;

  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  organizationName?: string;

  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  proposedAdminFirstName?: string;

  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  proposedAdminLastName?: string;

  @IsOptional()
  @IsEmail()
  proposedAdminEmail?: string;

  @IsOptional()
  @IsBoolean()
  confirmExistingAdminAppointment?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  internalNotes?: string;
}

export class ReissueStatusTokenDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  internalNotes?: string;
}
