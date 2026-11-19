import {
  IsUUID,
  IsEnum,
  IsString,
  IsOptional,
  IsDateString,
  IsArray,
  ArrayMinSize,
  ArrayUnique,
  ValidateNested,
  IsInt,
  IsNumber,
  Min,
  MinLength,
} from "class-validator";
import { Type } from "class-transformer";
import { FinFeeCategory, FinInvoiceStatus } from "@schoolos/database";

export class AdHocInvoiceItemDto {
  @IsString()
  name!: string;

  @IsEnum(FinFeeCategory)
  category!: FinFeeCategory;

  @IsOptional()
  @IsInt()
  @Min(1)
  quantity?: number = 1;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  unitAmount!: number;

  @IsUUID()
  revenueAccountId!: string;

  @IsOptional()
  @IsString()
  description?: string;
}

export class CreateAdHocInvoiceDto {
  @IsUUID()
  schoolId!: string;

  @IsUUID()
  studentId!: string;

  @IsUUID()
  academicYearId!: string;

  @IsUUID()
  termId!: string;

  @IsOptional()
  @IsUUID()
  campusId?: string;

  @IsDateString()
  dueDate!: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => AdHocInvoiceItemDto)
  items!: AdHocInvoiceItemDto[];

  @IsOptional()
  @IsString()
  idempotencyKey?: string;

  @IsOptional()
  @IsUUID()
  replacedInvoiceId?: string;

  @IsOptional()
  @IsString()
  justification?: string;

  @IsOptional()
  @IsString()
  notes?: string;
}

export class VoidInvoiceDto {
  @IsUUID()
  schoolId!: string;

  @IsString()
  @MinLength(10, { message: "Audit void reason must be at least 10 characters long" })
  reason!: string;
}

export class QueryInvoicesDto {
  @IsUUID()
  schoolId!: string;

  @IsOptional()
  @IsUUID()
  studentId?: string;

  @IsOptional()
  @IsUUID()
  academicYearId?: string;

  @IsOptional()
  @IsUUID()
  termId?: string;

  @IsOptional()
  @IsUUID()
  campusId?: string;

  @IsOptional()
  @IsUUID()
  classId?: string;

  @IsOptional()
  @IsEnum(FinInvoiceStatus)
  status?: FinInvoiceStatus;

  @IsOptional()
  @IsUUID()
  billingRunId?: string;

  @IsOptional()
  @IsString()
  search?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  limit?: number = 50;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  offset?: number = 0;
}

export class HistoricalAllocationItemDto {
  @IsUUID()
  invoiceItemId!: string;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  amount!: number;
}

export class ReconcileHistoricalInvoiceDto {
  @IsUUID()
  schoolId!: string;

  @IsString()
  @MinLength(3)
  reason!: string;

  @IsOptional()
  @IsString()
  evidenceReference?: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayUnique((o: HistoricalAllocationItemDto) => o.invoiceItemId, {
    message: "Each invoiceItemId in allocations must be unique",
  })
  @ValidateNested({ each: true })
  @Type(() => HistoricalAllocationItemDto)
  allocations!: HistoricalAllocationItemDto[];
}
