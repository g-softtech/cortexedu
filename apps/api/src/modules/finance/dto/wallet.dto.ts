import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsEnum,
  IsNumber,
  IsPositive,
  IsArray,
  ValidateNested,
  Min,
} from "class-validator";
import { Type } from "class-transformer";
import {
  FinWalletStatus,
  FinWalletTransactionType,
  FinWalletTransactionStatus,
  FinPaymentChannel,
} from "@schoolos/database";
import { InvoiceItemAllocationDto } from "./payment.dto.js";

export class CreateWalletDto {
  @IsString()
  @IsNotEmpty()
  schoolId!: string;

  @IsString()
  @IsNotEmpty()
  guardianId!: string;
}

export class TopUpWalletDto {
  @IsString()
  @IsNotEmpty()
  schoolId!: string;

  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  amount!: number;

  @IsEnum(FinPaymentChannel)
  channel!: FinPaymentChannel;

  @IsString()
  @IsOptional()
  reference?: string;

  @IsString()
  @IsOptional()
  paymentId?: string;

  @IsString()
  @IsOptional()
  idempotencyKey?: string;

  @IsString()
  @IsOptional()
  notes?: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => InvoiceItemAllocationDto)
  @IsOptional()
  itemAllocations?: InvoiceItemAllocationDto[];
}

export class SpendWalletDto {
  @IsString()
  @IsNotEmpty()
  schoolId!: string;

  @IsString()
  @IsNotEmpty()
  invoiceId!: string;

  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  amount!: number;

  @IsString()
  @IsOptional()
  idempotencyKey?: string;

  @IsString()
  @IsOptional()
  notes?: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => InvoiceItemAllocationDto)
  @IsOptional()
  itemAllocations?: InvoiceItemAllocationDto[];
}

export class WithdrawWalletDto {
  @IsString()
  @IsNotEmpty()
  schoolId!: string;

  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  amount!: number;

  @IsEnum(FinPaymentChannel)
  channel!: FinPaymentChannel;

  @IsString()
  @IsOptional()
  reference?: string;

  @IsString()
  @IsOptional()
  paymentId?: string;

  @IsString()
  @IsOptional()
  idempotencyKey?: string;

  @IsString()
  @IsOptional()
  notes?: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => InvoiceItemAllocationDto)
  @IsOptional()
  itemAllocations?: InvoiceItemAllocationDto[];
}

export class UpdateWalletStatusDto {
  @IsString()
  @IsNotEmpty()
  schoolId!: string;

  @IsEnum(FinWalletStatus)
  status!: FinWalletStatus;

  @IsString()
  @IsNotEmpty()
  reason!: string;
}

export class QueryWalletsDto {
  @IsString()
  @IsNotEmpty()
  schoolId!: string;

  @IsString()
  @IsOptional()
  guardianId?: string;

  @IsEnum(FinWalletStatus)
  @IsOptional()
  status?: FinWalletStatus;

  @IsString()
  @IsOptional()
  search?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  page?: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  limit?: number = 20;
}

export class QueryWalletTransactionsDto {
  @IsString()
  @IsNotEmpty()
  schoolId!: string;

  @IsString()
  @IsOptional()
  walletId?: string;

  @IsEnum(FinWalletTransactionType)
  @IsOptional()
  type?: FinWalletTransactionType;

  @IsEnum(FinWalletTransactionStatus)
  @IsOptional()
  status?: FinWalletTransactionStatus;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  page?: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  limit?: number = 20;
}

