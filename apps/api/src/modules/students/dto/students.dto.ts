import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsEnum,
  IsDateString,
  IsBoolean,
} from "class-validator";
import { StudentStatus, Gender, GuardianRelationship } from "@schoolos/database";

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
