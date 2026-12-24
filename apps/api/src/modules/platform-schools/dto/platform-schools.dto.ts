import { Transform } from "class-transformer";
import {
  IsEmail,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  MinLength,
} from "class-validator";

export class ProvisionSchoolDto {
  @IsNotEmpty({ message: "idempotencyKey is required." })
  @IsUUID("4", { message: "idempotencyKey must be a valid UUID v4." })
  idempotencyKey!: string;

  @IsString()
  @IsNotEmpty()
  @MinLength(2)
  @MaxLength(120)
  tenantName!: string;

  @IsString()
  @IsNotEmpty()
  @MinLength(2)
  @MaxLength(64)
  @Matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, {
    message: "tenantSlug must be lowercase alphanumeric with hyphens.",
  })
  tenantSlug!: string;

  @IsString()
  @IsNotEmpty()
  @MinLength(2)
  @MaxLength(120)
  schoolName!: string;

  @Transform(({ value }) => (typeof value === "string" ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MinLength(2)
  @MaxLength(24)
  @Matches(/^[A-Za-z0-9_-]+$/, {
    message: "schoolCode must be alphanumeric with optional hyphens or underscores.",
  })
  schoolCode!: string;

  @IsString()
  @IsNotEmpty()
  @MinLength(2)
  @MaxLength(120)
  primaryCampusName!: string;

  @Transform(({ value }) => (typeof value === "string" ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MinLength(2)
  @MaxLength(24)
  @Matches(/^[A-Za-z0-9_-]+$/, {
    message: "primaryCampusCode must be alphanumeric with optional hyphens or underscores.",
  })
  primaryCampusCode!: string;

  @IsString()
  @IsNotEmpty()
  @MinLength(1)
  @MaxLength(80)
  adminFirstName!: string;

  @IsString()
  @IsNotEmpty()
  @MinLength(1)
  @MaxLength(80)
  adminLastName!: string;

  @IsEmail()
  @IsNotEmpty()
  adminEmail!: string;
}

export class VerifySchoolAdminInvitationDto {
  @IsString()
  @IsNotEmpty()
  token!: string;
}

export class ActivateSchoolAdminInvitationDto {
  @IsString()
  @IsNotEmpty()
  token!: string;

  @IsString()
  @MinLength(8, { message: "Password must be at least 8 characters long." })
  @MaxLength(128)
  password!: string;
}

export class RenameTenantDto {
  @IsString()
  @IsNotEmpty()
  @MinLength(2)
  @MaxLength(120)
  tenantName!: string;
}

export class ProvisionSchoolInTenantDto {
  @IsOptional()
  @IsUUID("4", { message: "idempotencyKey must be a valid UUID v4." })
  idempotencyKey?: string;

  @IsString()
  @IsNotEmpty()
  @MinLength(2)
  @MaxLength(120)
  schoolName!: string;

  @Transform(({ value }) => (typeof value === "string" ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MinLength(2)
  @MaxLength(24)
  @Matches(/^[A-Za-z0-9_-]+$/, {
    message: "schoolCode must be alphanumeric with optional hyphens or underscores.",
  })
  schoolCode!: string;

  @IsString()
  @IsNotEmpty()
  @MinLength(2)
  @MaxLength(120)
  primaryCampusName!: string;

  @Transform(({ value }) => (typeof value === "string" ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MinLength(2)
  @MaxLength(24)
  @Matches(/^[A-Za-z0-9_-]+$/, {
    message: "primaryCampusCode must be alphanumeric with optional hyphens or underscores.",
  })
  primaryCampusCode!: string;

  @IsString()
  @IsNotEmpty()
  @MinLength(1)
  @MaxLength(80)
  adminFirstName!: string;

  @IsString()
  @IsNotEmpty()
  @MinLength(1)
  @MaxLength(80)
  adminLastName!: string;

  @IsEmail()
  @IsNotEmpty()
  adminEmail!: string;
}
