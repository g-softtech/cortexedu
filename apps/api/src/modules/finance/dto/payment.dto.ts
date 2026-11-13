import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsEnum,
  IsNumber,
  IsPositive,
  IsBoolean,
  IsArray,
  ValidateNested,
  Min,
} from "class-validator";
import { Type } from "class-transformer";
import {
  FinPaymentChannel,
  FinPaymentSettlementStatus,
  FinPaymentVerificationMethod,
  FinPaymentReconciliationStatus,
} from "@schoolos/database";

export class PaymentAllocationItemDto {
  @IsString()
  @IsNotEmpty()
  invoiceId!: string;

  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  amount!: number;
}

export class RecordPaymentDto {
  @IsString()
  @IsNotEmpty()
  schoolId!: string;

  @IsString()
  @IsOptional()
  campusId?: string;

  @IsString()
  @IsNotEmpty()
  studentId!: string;

  @IsEnum(FinPaymentChannel)
  channel!: FinPaymentChannel;

  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  amount!: number;

  @IsString()
  @IsOptional()
  currency?: string;

  @IsString()
  @IsOptional()
  depositedAccountId?: string;

  @IsString()
  @IsOptional()
  transactionReference?: string;

  @IsString()
  @IsOptional()
  idempotencyKey?: string;

  @IsString()
  @IsNotEmpty()
  payerName!: string;

  @IsString()
  @IsOptional()
  payerPhone?: string;

  @IsString()
  @IsOptional()
  payerEmail?: string;

  @IsString()
  @IsOptional()
  payerRelationship?: string;

  @IsString()
  @IsOptional()
  paymentDate?: string;

  @IsString()
  @IsOptional()
  notes?: string;

  @IsBoolean()
  @IsOptional()
  autoAllocate?: boolean;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => PaymentAllocationItemDto)
  @IsOptional()
  allocations?: PaymentAllocationItemDto[];
}

export class ConfirmPaymentDto {
  @IsEnum(FinPaymentVerificationMethod)
  verificationMethod!: FinPaymentVerificationMethod;

  @IsString()
  @IsOptional()
  notes?: string;
}

export class AllocatePaymentDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => PaymentAllocationItemDto)
  allocations!: PaymentAllocationItemDto[];

  @IsString()
  @IsOptional()
  notes?: string;
}

export class QueryPaymentsDto {
  @IsString()
  @IsNotEmpty()
  schoolId!: string;

  @IsString()
  @IsOptional()
  campusId?: string;

  @IsString()
  @IsOptional()
  studentId?: string;

  @IsEnum(FinPaymentChannel)
  @IsOptional()
  channel?: FinPaymentChannel;

  @IsEnum(FinPaymentSettlementStatus)
  @IsOptional()
  settlementStatus?: FinPaymentSettlementStatus;

  @IsEnum(FinPaymentReconciliationStatus)
  @IsOptional()
  reconciliationStatus?: FinPaymentReconciliationStatus;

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

export class IssueReceiptDto {
  @IsString()
  @IsOptional()
  notes?: string;
}

export class QueryReceiptsDto {
  @IsString()
  @IsNotEmpty()
  schoolId!: string;

  @IsString()
  @IsOptional()
  campusId?: string;

  @IsString()
  @IsOptional()
  studentId?: string;

  @IsString()
  @IsOptional()
  search?: string;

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


