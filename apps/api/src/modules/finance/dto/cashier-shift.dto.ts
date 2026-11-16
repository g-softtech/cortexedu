import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsEnum,
  IsNumber,
  Min,
} from "class-validator";
import { Type } from "class-transformer";
import { FinCashierShiftStatus } from "@schoolos/database";

export class OpenCashierShiftDto {
  @IsString()
  @IsNotEmpty()
  schoolId!: string;

  @IsString()
  @IsOptional()
  campusId?: string;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @IsOptional()
  @Type(() => Number)
  openingFloat?: number;

  @IsString()
  @IsOptional()
  notes?: string;
}

export class CloseCashierShiftDto {
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Type(() => Number)
  closingCashActual!: number;

  @IsString()
  @IsOptional()
  notes?: string;

  @IsString()
  @IsOptional()
  handoverToUserId?: string;

  @IsString()
  @IsOptional()
  handoverNotes?: string;
}

export class ReconcileCashierShiftDto {
  @IsString()
  @IsOptional()
  notes?: string;
}

export class QueryCashierShiftsDto {
  @IsString()
  @IsNotEmpty()
  schoolId!: string;

  @IsString()
  @IsOptional()
  campusId?: string;

  @IsString()
  @IsOptional()
  cashierId?: string;

  @IsEnum(FinCashierShiftStatus)
  @IsOptional()
  status?: FinCashierShiftStatus;

  @IsString()
  @IsOptional()
  fromDate?: string;

  @IsString()
  @IsOptional()
  toDate?: string;

  @IsNumber()
  @IsOptional()
  @Min(1)
  @Type(() => Number)
  page?: number;

  @IsNumber()
  @IsOptional()
  @Min(1)
  @Type(() => Number)
  limit?: number;
}

