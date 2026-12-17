import {
  IsString,
  IsOptional,
  IsEnum,
  IsInt,
  Min,
  IsUUID,
  MaxLength,
} from "class-validator";
import { VenueType, VenueStatus } from "@schoolos/database";

export class CreateClassroomVenueDto {
  @IsString()
  @MaxLength(100)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  code?: string;

  @IsOptional()
  @IsEnum(VenueType)
  type?: VenueType;

  @IsOptional()
  @IsInt()
  @Min(1)
  capacity?: number;

  @IsOptional()
  @IsEnum(VenueStatus)
  status?: VenueStatus;

  @IsUUID()
  campusId!: string;
}

export class UpdateClassroomVenueDto {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  code?: string;

  @IsOptional()
  @IsEnum(VenueType)
  type?: VenueType;

  @IsOptional()
  @IsInt()
  @Min(1)
  capacity?: number;

  @IsOptional()
  @IsEnum(VenueStatus)
  status?: VenueStatus;
}

export class ClassroomVenueQueryDto {
  @IsOptional()
  @IsUUID()
  schoolId?: string;

  @IsOptional()
  @IsUUID()
  campusId?: string;

  @IsOptional()
  @IsEnum(VenueType)
  type?: VenueType;

  @IsOptional()
  @IsEnum(VenueStatus)
  status?: VenueStatus;
}
