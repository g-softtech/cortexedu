import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsEnum,
  IsNumber,
  Min,
  IsArray,
  ValidateNested,
  IsUUID,
  IsBoolean,
} from "class-validator";
import { Type } from "class-transformer";
import {
  FinAllocationChannel,
  FinAllocationType,
  FinAllocationStatus,
  FinRecoveryStrategy,
  FinPaymentSettlementStatus,
} from "@schoolos/database";

export class SingleAssessmentAllocationItemDto {
  @IsUUID()
  @IsNotEmpty()
  assessmentId!: string;

  @IsNumber()
  @Min(0.01)
  amount!: number;
}

export class AllocateRecoveryDto {
  @IsUUID()
  @IsNotEmpty()
  assessmentId!: string;

  @IsEnum(FinAllocationChannel)
  @IsNotEmpty()
  channel!: FinAllocationChannel;

  @IsNumber()
  @Min(0.01)
  allocatedAmount!: number;

  @IsString()
  @IsNotEmpty()
  clientReference!: string;

  @IsString()
  @IsOptional()
  providerReference?: string;

  @IsString()
  @IsOptional()
  providerPaymentId?: string;

  @IsUUID()
  @IsOptional()
  paymentMethodId?: string;

  @IsString()
  @IsOptional()
  allocationBatchRef?: string;

  @IsString()
  @IsOptional()
  sourceEventId?: string;

  @IsString()
  @IsOptional()
  correlationId?: string;

  @IsEnum(FinAllocationStatus)
  @IsOptional()
  initialStatus?: FinAllocationStatus;

  @IsEnum(FinPaymentSettlementStatus)
  @IsOptional()
  initialSettlementStatus?: FinPaymentSettlementStatus;

  @IsString()
  @IsOptional()
  notes?: string;

  @IsBoolean()
  @IsOptional()
  routeExcessToSuspense?: boolean;

  @IsBoolean()
  @IsOptional()
  isDistinctSecondCollection?: boolean;

  @IsString()
  @IsOptional()
  independentCaptureEvidence?: string;
}

export class BatchAllocateRecoveryDto {
  @IsEnum(FinAllocationChannel)
  @IsNotEmpty()
  channel!: FinAllocationChannel;

  @IsString()
  @IsNotEmpty()
  batchReference!: string;

  @IsString()
  @IsOptional()
  providerReference?: string;

  @IsUUID()
  @IsOptional()
  paymentMethodId?: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SingleAssessmentAllocationItemDto)
  allocations!: SingleAssessmentAllocationItemDto[];

  @IsString()
  @IsOptional()
  sourceEventId?: string;

  @IsString()
  @IsOptional()
  correlationId?: string;

  @IsString()
  @IsOptional()
  notes?: string;

  @IsBoolean()
  @IsOptional()
  routeExcessToSuspense?: boolean;

  @IsBoolean()
  @IsOptional()
  isDistinctSecondCollection?: boolean;

  @IsString()
  @IsOptional()
  independentCaptureEvidence?: string;
}

export class CompensateAllocationDto {
  @IsEnum(FinAllocationType)
  @IsNotEmpty()
  compensationType!: FinAllocationType; // REVERSAL, REFUND, CHARGEBACK, ADJUSTMENT

  @IsNumber()
  @Min(0.01)
  amount!: number;

  @IsString()
  @IsNotEmpty()
  clientReference!: string;

  @IsString()
  @IsNotEmpty()
  reason!: string;

  @IsString()
  @IsOptional()
  disputeReference?: string;

  @IsString()
  @IsOptional()
  sourceEventId?: string;

  @IsString()
  @IsOptional()
  correlationId?: string;

  @IsString()
  @IsOptional()
  notes?: string;
}

export class EvaluateFallbackEligibilityDto {
  @IsUUID()
  @IsNotEmpty()
  schoolId!: string;

  @IsUUID()
  @IsOptional()
  academicTermId?: string;

  @IsUUID()
  @IsOptional()
  paymentMethodId?: string;
}

export class PrepareFallbackAttemptDto {
  @IsUUID()
  @IsNotEmpty()
  schoolId!: string;

  @IsUUID()
  @IsOptional()
  academicTermId?: string;

  @IsUUID()
  @IsOptional()
  paymentMethodId?: string;

  @IsEnum(FinRecoveryStrategy)
  @IsOptional()
  strategy?: FinRecoveryStrategy;

  @IsArray()
  @IsUUID("all", { each: true })
  @IsOptional()
  targetAssessmentIds?: string[];

  @IsString()
  @IsOptional()
  idempotencyKey?: string;

  @IsString()
  @IsOptional()
  notes?: string;
}

export class ResolveFallbackAttemptOutcomeDto {
  @IsString()
  @IsNotEmpty()
  attemptReference!: string;

  @IsEnum(FinAllocationStatus)
  @IsNotEmpty()
  outcomeStatus!: FinAllocationStatus; // TRANSACTION_SUCCEEDED, TRANSACTION_FAILED, OUTCOME_UNKNOWN, etc.

  @IsString()
  @IsOptional()
  providerReference?: string;

  @IsString()
  @IsOptional()
  failureReason?: string;

  @IsOptional()
  providerResponse?: any;
}

export class QueryPlatformOverviewDto {
  @IsUUID()
  @IsOptional()
  academicTermId?: string;

  @IsUUID()
  @IsOptional()
  academicYearId?: string;
}

export class QueryPlatformSchoolsDirectoryDto {
  @IsString()
  @IsOptional()
  searchQuery?: string;

  @IsString()
  @IsOptional()
  status?: string;

  @IsUUID()
  @IsOptional()
  academicTermId?: string;

  @IsUUID()
  @IsOptional()
  academicYearId?: string;

  @IsOptional()
  limit?: string | number;

  @IsOptional()
  offset?: string | number;
}

export class QuerySchoolAssessmentsDto {
  @IsUUID()
  @IsOptional()
  schoolId?: string;

  @IsUUID()
  @IsOptional()
  academicYearId?: string;

  @IsUUID()
  @IsOptional()
  academicTermId?: string;

  @IsString()
  @IsOptional()
  status?: string;

  @IsString()
  @IsOptional()
  searchQuery?: string;

  @IsOptional()
  limit?: string | number;

  @IsOptional()
  offset?: string | number;
}

export class QuerySchoolStatementReportDto {
  @IsUUID()
  @IsOptional()
  schoolId?: string;

  @IsUUID()
  @IsOptional()
  academicTermId?: string;

  @IsString()
  @IsOptional()
  format?: "json" | "csv";
}

export class QuerySchoolStatementPdfDto {
  @IsUUID()
  @IsOptional()
  schoolId?: string;

  @IsUUID()
  @IsOptional()
  academicTermId?: string;
}

export class QueryAllocationReceiptPdfDto {
  @IsUUID()
  @IsOptional()
  schoolId?: string;
}

export class QueryGraceStatusDto {
  @IsUUID()
  @IsOptional()
  schoolId?: string;
}
