import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsBoolean,
  IsEnum,
  IsNumber,
  IsArray,
  ValidateNested,
  Min,
} from "class-validator";
import { Type } from "class-transformer";
import {
  FinAccountCategory,
  FinNormalBalance,
  FinAccountingPeriodStatus,
  FinJournalSourceType,
  FinFeeStructureStatus,
  FinFeeCategory,
} from "@schoolos/database";

// -------------------------------------------------------------
// CHART OF ACCOUNTS DTOs
// -------------------------------------------------------------

export class CreateAccountDto {
  @IsString()
  @IsNotEmpty()
  schoolId!: string;

  @IsString()
  @IsNotEmpty()
  code!: string;

  @IsString()
  @IsNotEmpty()
  name!: string;

  @IsEnum(FinAccountCategory)
  category!: FinAccountCategory;

  @IsEnum(FinNormalBalance)
  normalBalance!: FinNormalBalance;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsString()
  parentAccountId?: string;
}

export class QueryAccountsDto {
  @IsString()
  @IsNotEmpty()
  schoolId!: string;

  @IsOptional()
  @IsEnum(FinAccountCategory)
  category?: FinAccountCategory;
}

// -------------------------------------------------------------
// ACCOUNTING PERIOD DTOs
// -------------------------------------------------------------

export class CreateAccountingPeriodDto {
  @IsString()
  @IsNotEmpty()
  schoolId!: string;

  @IsString()
  @IsNotEmpty()
  academicYearId!: string;

  @IsString()
  @IsNotEmpty()
  name!: string;

  @IsString()
  @IsNotEmpty()
  startDate!: string;

  @IsString()
  @IsNotEmpty()
  endDate!: string;
}

export class QueryPeriodsDto {
  @IsString()
  @IsNotEmpty()
  schoolId!: string;

  @IsOptional()
  @IsString()
  academicYearId?: string;
}

// -------------------------------------------------------------
// GENERAL LEDGER & JOURNAL DTOs
// -------------------------------------------------------------

export class PostJournalLineDto {
  @IsString()
  @IsNotEmpty()
  accountId!: string;

  @IsNumber()
  @Min(0)
  debit!: number;

  @IsNumber()
  @Min(0)
  credit!: number;

  @IsOptional()
  @IsString()
  description?: string;
}

export class PostJournalEntryDto {
  @IsString()
  @IsNotEmpty()
  schoolId!: string;

  @IsString()
  @IsNotEmpty()
  periodId!: string;

  @IsOptional()
  @IsString()
  campusId?: string;

  @IsString()
  @IsNotEmpty()
  description!: string;

  @IsOptional()
  @IsString()
  entryDate?: string;

  @IsOptional()
  @IsEnum(FinJournalSourceType)
  sourceType?: FinJournalSourceType;

  @IsOptional()
  @IsString()
  sourceId?: string;

  @IsOptional()
  @IsString()
  idempotencyKey?: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => PostJournalLineDto)
  lines!: PostJournalLineDto[];
}

export class ReverseJournalEntryDto {
  @IsString()
  @IsNotEmpty()
  reason!: string;
}

export class QueryJournalsDto {
  @IsString()
  @IsNotEmpty()
  schoolId!: string;

  @IsOptional()
  @IsString()
  periodId?: string;

  @IsOptional()
  @IsString()
  campusId?: string;

  @IsOptional()
  @IsEnum(FinJournalSourceType)
  sourceType?: FinJournalSourceType;
}

// -------------------------------------------------------------
// FEE STRUCTURE DTOs
// -------------------------------------------------------------

export class CreateFeeStructureItemDto {
  @IsString()
  @IsNotEmpty()
  name!: string;

  @IsEnum(FinFeeCategory)
  category!: FinFeeCategory;

  @IsNumber()
  @Min(0)
  amount!: number;

  @IsBoolean()
  isMandatory!: boolean;

  @IsOptional()
  @IsString()
  targetAccountId?: string;

  @IsOptional()
  @IsNumber()
  orderIndex?: number;
}

export class CreateFeeStructureDto {
  @IsString()
  @IsNotEmpty()
  schoolId!: string;

  @IsString()
  @IsNotEmpty()
  academicYearId!: string;

  @IsString()
  @IsNotEmpty()
  termId!: string;

  @IsString()
  @IsNotEmpty()
  classId!: string;

  @IsOptional()
  @IsString()
  classArmId?: string;

  @IsOptional()
  @IsString()
  campusId?: string;

  @IsString()
  @IsNotEmpty()
  name!: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsEnum(FinFeeStructureStatus)
  status?: FinFeeStructureStatus;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CreateFeeStructureItemDto)
  items!: CreateFeeStructureItemDto[];
}

export class UpdateFeeStructureDto {
  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsEnum(FinFeeStructureStatus)
  status?: FinFeeStructureStatus;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CreateFeeStructureItemDto)
  items?: CreateFeeStructureItemDto[];
}

export class CloneFeeStructuresDto {
  @IsString()
  @IsNotEmpty()
  schoolId!: string;

  @IsString()
  @IsNotEmpty()
  academicYearId!: string;

  @IsString()
  @IsNotEmpty()
  sourceTermId!: string;

  @IsString()
  @IsNotEmpty()
  targetTermId!: string;

  @IsOptional()
  @IsString()
  campusId?: string;
}

export class QueryFeeStructuresDto {
  @IsString()
  @IsNotEmpty()
  schoolId!: string;

  @IsOptional()
  @IsString()
  academicYearId?: string;

  @IsOptional()
  @IsString()
  termId?: string;

  @IsOptional()
  @IsString()
  classId?: string;

  @IsOptional()
  @IsString()
  campusId?: string;

  @IsOptional()
  @IsEnum(FinFeeStructureStatus)
  status?: FinFeeStructureStatus;
}

export * from "./billing-run.dto.js";
export * from "./invoice.dto.js";

