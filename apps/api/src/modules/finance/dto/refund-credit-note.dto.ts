import {
  IsString,
  IsNumber,
  IsPositive,
  IsOptional,
  IsUUID,
  IsEnum,
  MinLength,
  MaxLength,
  Min,
  Max,
} from "class-validator";
import { Type } from "class-transformer";
import { FinRefundStatus, FinCreditNoteStatus } from "@schoolos/database";

export class RequestRefundDto {
  @IsUUID()
  schoolId!: string;

  @IsOptional()
  @IsUUID()
  campusId?: string;

  @IsUUID()
  paymentId!: string;

  @IsOptional()
  @IsUUID()
  invoiceId?: string;

  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  amount!: number;

  @IsString()
  @MinLength(5)
  @MaxLength(255)
  reason!: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;
}

export class ApproveRefundDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;
}

export class RejectRefundDto {
  @IsString()
  @MinLength(5)
  @MaxLength(255)
  rejectionReason!: string;
}

export class DisburseRefundDto {
  @IsString()
  disbursementChannel!: string; // 'BANK_TRANSFER' | 'CASH' | 'CHEQUE'

  @IsString()
  @MinLength(3)
  @MaxLength(100)
  disbursementReference!: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;
}

export class QueryRefundsDto {
  @IsUUID()
  schoolId!: string;

  @IsOptional()
  @IsUUID()
  campusId?: string;

  @IsOptional()
  @IsUUID()
  paymentId?: string;

  @IsOptional()
  @IsUUID()
  studentId?: string;

  @IsOptional()
  @IsEnum(FinRefundStatus)
  status?: FinRefundStatus;

  @IsOptional()
  @IsString()
  search?: string;

  @IsOptional()
  @IsString()
  fromDate?: string;

  @IsOptional()
  @IsString()
  toDate?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  page?: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  @Max(100)
  limit?: number = 25;
}

export class CreateCreditNoteDto {
  @IsUUID()
  schoolId!: string;

  @IsOptional()
  @IsUUID()
  campusId?: string;

  @IsUUID()
  invoiceId!: string;

  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  amount!: number;

  @IsString()
  @MinLength(5)
  @MaxLength(255)
  reason!: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;
}

export class VoidCreditNoteDto {
  @IsString()
  @MinLength(10)
  @MaxLength(255)
  voidReason!: string;
}

export class QueryCreditNotesDto {
  @IsUUID()
  schoolId!: string;

  @IsOptional()
  @IsUUID()
  campusId?: string;

  @IsOptional()
  @IsUUID()
  invoiceId?: string;

  @IsOptional()
  @IsUUID()
  studentId?: string;

  @IsOptional()
  @IsEnum(FinCreditNoteStatus)
  status?: FinCreditNoteStatus;

  @IsOptional()
  @IsString()
  search?: string;

  @IsOptional()
  @IsString()
  fromDate?: string;

  @IsOptional()
  @IsString()
  toDate?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  page?: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  @Max(100)
  limit?: number = 25;
}

