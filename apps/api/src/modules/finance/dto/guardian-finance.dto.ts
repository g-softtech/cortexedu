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
  FinInvoiceStatus,
  FinWalletTransactionType,
  FinGatewayProvider,
} from "@schoolos/database";
import { InvoiceItemAllocationDto } from "./payment.dto.js";

export class QueryGuardianOverviewDto {
  @IsString()
  @IsNotEmpty()
  schoolId!: string;
}

export class QueryGuardianInvoicesDto {
  @IsString()
  @IsNotEmpty()
  schoolId!: string;

  @IsString()
  @IsOptional()
  studentId?: string;

  @IsEnum(FinInvoiceStatus)
  @IsOptional()
  status?: FinInvoiceStatus;

  @IsNumber()
  @IsOptional()
  @Min(1)
  @Type(() => Number)
  page?: number = 1;

  @IsNumber()
  @IsOptional()
  @Min(1)
  @Type(() => Number)
  limit?: number = 20;
}

export class GuardianSpendWalletDto {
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
}

export class GuardianWalletTopUpDto {
  @IsString()
  @IsNotEmpty()
  schoolId!: string;

  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  amount!: number;

  @IsEnum(FinGatewayProvider)
  @IsNotEmpty()
  provider!: FinGatewayProvider;

  @IsString()
  @IsOptional()
  channel?: "CARD" | "BANK_TRANSFER" | "USSD";

  @IsString()
  @IsOptional()
  callbackUrl?: string;
}

export class GuardianInvoicePaymentDto {
  @IsString()
  @IsNotEmpty()
  schoolId!: string;

  @IsString()
  @IsNotEmpty()
  invoiceId!: string;

  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  @IsOptional()
  amount?: number;

  @IsEnum(FinGatewayProvider)
  @IsNotEmpty()
  provider!: FinGatewayProvider;

  @IsString()
  @IsOptional()
  channel?: "CARD" | "BANK_TRANSFER" | "USSD";

  @IsString()
  @IsOptional()
  callbackUrl?: string;

  @IsNumber({ maxDecimalPlaces: 2 })
  @IsOptional()
  eligibleTuitionAmount?: number;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => InvoiceItemAllocationDto)
  @IsOptional()
  itemAllocations?: InvoiceItemAllocationDto[];
}

export class QueryGuardianTransactionsDto {
  @IsString()
  @IsNotEmpty()
  schoolId!: string;

  @IsEnum(FinWalletTransactionType)
  @IsOptional()
  type?: FinWalletTransactionType;

  @IsNumber()
  @IsOptional()
  @Min(1)
  @Type(() => Number)
  page?: number = 1;

  @IsNumber()
  @IsOptional()
  @Min(1)
  @Type(() => Number)
  limit?: number = 20;
}

export class QueryGuardianReceiptsDto {
  @IsString()
  @IsNotEmpty()
  schoolId!: string;

  @IsString()
  @IsOptional()
  studentId?: string;

  @IsNumber()
  @IsOptional()
  @Min(1)
  @Type(() => Number)
  page?: number = 1;

  @IsNumber()
  @IsOptional()
  @Min(1)
  @Type(() => Number)
  limit?: number = 20;
}

