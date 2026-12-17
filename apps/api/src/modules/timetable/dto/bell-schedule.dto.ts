import {
  IsString,
  IsOptional,
  IsEnum,
  IsInt,
  IsBoolean,
  Min,
  IsUUID,
  Matches,
  MaxLength,
  MinLength,
  IsArray,
  ValidateNested,
  ValidateIf,
  ArrayMinSize,
} from "class-validator";
import { Type } from "class-transformer";
import { PeriodSlotType, DayOfWeek } from "@schoolos/database";

export class CreateTimetableActivityTypeDto {
  @IsString()
  @MinLength(2)
  @MaxLength(60)
  name!: string;

  @IsEnum(PeriodSlotType)
  baseSlotType!: PeriodSlotType;
}

export class CreatePeriodSlotDto {
  @IsString()
  name!: string;

  @IsInt()
  @Min(1)
  periodOrder!: number;

  @IsOptional()
  @IsEnum(PeriodSlotType)
  slotType?: PeriodSlotType = PeriodSlotType.LESSON;

  @IsOptional()
  @ValidateIf((o) => o.activityTypeId !== null && o.activityTypeId !== "")
  @IsUUID()
  activityTypeId?: string | null;

  @IsOptional()
  @IsEnum(DayOfWeek)
  dayOfWeek?: DayOfWeek;

  @IsString()
  @Matches(/^([0-1]?[0-9]|2[0-3]):[0-5][0-9]$/, {
    message: "startTime must be in HH:mm format (e.g. 08:30)",
  })
  startTime!: string;

  @IsString()
  @Matches(/^([0-1]?[0-9]|2[0-3]):[0-5][0-9]$/, {
    message: "endTime must be in HH:mm format (e.g. 09:15)",
  })
  endTime!: string;
}

export class CreateBellScheduleDto {
  @IsUUID()
  academicYearId!: string;

  @IsOptional()
  @IsUUID()
  campusId?: string;

  @IsString()
  name!: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsBoolean()
  isDefault?: boolean = false;

  @IsArray()
  @ValidateNested({ each: true })
  @ArrayMinSize(1)
  @Type(() => CreatePeriodSlotDto)
  slots!: CreatePeriodSlotDto[];
}

export class UpdateBellScheduleDto {
  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsBoolean()
  isDefault?: boolean;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CreatePeriodSlotDto)
  slots?: CreatePeriodSlotDto[];
}

export class BellScheduleQueryDto {
  @IsOptional()
  @IsUUID()
  schoolId?: string;

  @IsOptional()
  @IsUUID()
  academicYearId?: string;

  @IsOptional()
  @IsUUID()
  campusId?: string;
}
