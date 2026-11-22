import {
  IsString,
  IsOptional,
  IsEnum,
  IsUUID,
  MaxLength,
} from "class-validator";
import { TimetableScheduleStatus } from "@schoolos/database";

export class CreateTimetableScheduleDto {
  @IsUUID()
  academicYearId!: string;

  @IsUUID()
  academicTermId!: string;

  @IsOptional()
  @IsUUID()
  campusId?: string;

  @IsUUID()
  bellScheduleId!: string;

  @IsString()
  @MaxLength(100)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;
}

export class UpdateTimetableScheduleDto {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @IsOptional()
  @IsUUID()
  bellScheduleId?: string;
}

export class PublishTimetableScheduleDto {
  @IsOptional()
  @IsUUID()
  expectedPredecessorId?: string;
}

export class TimetableScheduleQueryDto {
  @IsOptional()
  @IsUUID()
  schoolId?: string;

  @IsOptional()
  @IsUUID()
  academicYearId?: string;

  @IsOptional()
  @IsUUID()
  academicTermId?: string;

  @IsOptional()
  @IsUUID()
  campusId?: string;

  @IsOptional()
  @IsEnum(TimetableScheduleStatus)
  status?: TimetableScheduleStatus;
}
