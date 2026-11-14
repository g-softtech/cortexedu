import {
  IsString,
  IsOptional,
  IsEnum,
  IsArray,
  IsDateString,
  IsNumber,
  Min,
  ArrayMinSize,
} from "class-validator";
import {
  FinPaymentChannel,
  FinPaymentReconciliationStatus,
} from "@schoolos/database";

export class ReconcilePaymentDto {
  @IsEnum(FinPaymentReconciliationStatus)
  status!: FinPaymentReconciliationStatus;

  @IsOptional()
  @IsString()
  notes?: string;

  @IsOptional()
  @IsString()
  statementReference?: string;

  @IsOptional()
  @IsDateString()
  statementDate?: string;
}

export class BatchReconcilePaymentsDto {
  @IsArray()
  @ArrayMinSize(1)
  @IsString({ each: true })
  paymentIds!: string[];

  @IsEnum(FinPaymentReconciliationStatus)
  status!: FinPaymentReconciliationStatus;

  @IsOptional()
  @IsString()
  notes?: string;
}

export class QueryDailyCashbookDto {
  @IsString()
  schoolId!: string;

  @IsOptional()
  @IsString()
  campusId?: string;

  @IsOptional()
  @IsDateString()
  startDate?: string;

  @IsOptional()
  @IsDateString()
  endDate?: string;

  @IsOptional()
  @IsEnum(FinPaymentChannel)
  channel?: FinPaymentChannel;

  @IsOptional()
  @IsString()
  cashierId?: string;

  @IsOptional()
  @IsEnum(FinPaymentReconciliationStatus)
  reconciliationStatus?: FinPaymentReconciliationStatus;
}

export class QueryDebtorAgingDto {
  @IsString()
  schoolId!: string;

  @IsOptional()
  @IsString()
  campusId?: string;

  @IsOptional()
  @IsDateString()
  asOfDate?: string;

  @IsOptional()
  @IsString()
  classArmId?: string;

  @IsOptional()
  @IsString()
  search?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  minOverdueDays?: number;
}

export class QuerySubledgerAuditDto {
  @IsString()
  schoolId!: string;

  @IsOptional()
  @IsString()
  campusId?: string;

  @IsOptional()
  @IsString()
  periodId?: string;
}

export class QueryFeeCollectionSummaryDto {
  @IsString()
  schoolId!: string;

  @IsOptional()
  @IsString()
  campusId?: string;

  @IsOptional()
  @IsString()
  academicYearId?: string;

  @IsOptional()
  @IsString()
  termId?: string;
}
