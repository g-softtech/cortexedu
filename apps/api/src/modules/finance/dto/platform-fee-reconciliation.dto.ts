import {
  IsString,
  IsNumber,
  IsOptional,
  IsEnum,
  IsUUID,
  Min,
  IsDateString,
  IsNotEmpty,
} from "class-validator";
import {
  FinSuspenseReason,
  FinSuspenseStatus,
  FinSuspenseResolutionType,
  FinDisputeType,
  FinDisputeStatus,
  FinDisputeDecision,
  FinReconciliationCategory,
  FinExceptionSeverity,
  FinExceptionStatus,
  FinManualRemittanceStatus,
  FinGatewayProvider,
} from "@schoolos/database";

export class QuerySuspenseDto {
  @IsOptional()
  @IsString()
  schoolId?: string;

  @IsOptional()
  @IsEnum(FinSuspenseStatus)
  status?: FinSuspenseStatus;

  @IsOptional()
  @IsEnum(FinSuspenseReason)
  reason?: FinSuspenseReason;

  @IsOptional()
  @IsString()
  academicTermId?: string;

  @IsOptional()
  limit?: string;

  @IsOptional()
  offset?: string;
}

export class ResolveSuspenseRefundDto {
  @IsEnum(FinSuspenseResolutionType)
  resolutionType!: FinSuspenseResolutionType; // Must be REFUND

  @IsNumber()
  @Min(0.01)
  refundAmount!: number;

  @IsString()
  @IsNotEmpty()
  refundReference!: string;

  @IsOptional()
  @IsString()
  reasonNotes?: string;
}

export class ResolveSuspenseReallocateDto {
  @IsEnum(FinSuspenseResolutionType)
  resolutionType!: FinSuspenseResolutionType; // Must be REALLOCATE_ASSESSMENT

  @IsUUID()
  targetAssessmentId!: string;

  @IsNumber()
  @Min(0.01)
  reallocateAmount!: number;

  @IsString()
  @IsNotEmpty()
  clientReference!: string;

  @IsOptional()
  @IsString()
  reasonNotes?: string;
}

export class ResolveSuspenseCreditDto {
  @IsEnum(FinSuspenseResolutionType)
  resolutionType!: FinSuspenseResolutionType; // Must be CREDIT_BALANCE

  @IsNumber()
  @Min(0.01)
  creditAmount!: number;

  @IsString()
  @IsNotEmpty()
  creditReference!: string;

  @IsOptional()
  @IsString()
  reasonNotes?: string;
}

export class OpenDisputeDto {
  @IsUUID()
  allocationId!: string;

  @IsEnum(FinDisputeType)
  disputeType!: FinDisputeType;

  @IsNumber()
  @Min(0.01)
  disputedAmount!: number;

  @IsString()
  @IsNotEmpty()
  disputeReference!: string;

  @IsOptional()
  @IsString()
  providerDisputeRef?: string;

  @IsOptional()
  @IsEnum(FinGatewayProvider)
  provider?: FinGatewayProvider;

  @IsOptional()
  @IsDateString()
  evidenceDeadline?: string;

  @IsOptional()
  @IsString()
  notes?: string;
}

export class ResolveDisputeDto {
  @IsEnum(FinDisputeDecision)
  decision!: FinDisputeDecision; // ACCEPT_LIABILITY_RESTORED or REJECT_MAINTAIN_RECOVERY

  @IsString()
  @IsNotEmpty()
  resolutionNotes!: string;

  @IsOptional()
  @IsString()
  compensatingClientRef?: string;
}

export class QueryDisputesDto {
  @IsOptional()
  @IsString()
  schoolId?: string;

  @IsOptional()
  @IsEnum(FinDisputeStatus)
  status?: FinDisputeStatus;

  @IsOptional()
  @IsEnum(FinDisputeType)
  disputeType?: FinDisputeType;

  @IsOptional()
  limit?: string;

  @IsOptional()
  offset?: string;
}

export class SubmitManualRemittanceClaimDto {
  @IsOptional()
  @IsUUID()
  assessmentId?: string;

  @IsOptional()
  @IsString()
  academicTermId?: string;

  @IsNumber()
  @Min(0.01)
  claimedAmount!: number;

  @IsString()
  @IsNotEmpty()
  depositorName!: string;

  @IsString()
  @IsNotEmpty()
  bankName!: string;

  @IsOptional()
  @IsString()
  bankAccountNumber?: string;

  @IsString()
  @IsNotEmpty()
  tellerOrTransactionRef!: string;

  @IsDateString()
  paymentDate!: string;

  @IsOptional()
  @IsString()
  notes?: string;
}

export class VerifyManualRemittanceClaimDto {
  @IsString()
  @IsNotEmpty()
  verificationEvidence!: string; // Bank statement transaction entry ref / teller confirmation

  @IsOptional()
  @IsUUID()
  targetAssessmentId?: string;

  @IsOptional()
  @IsString()
  notes?: string;
}

export class RejectManualRemittanceClaimDto {
  @IsString()
  @IsNotEmpty()
  rejectionReason!: string;
}

export class QueryManualRemittancesDto {
  @IsOptional()
  @IsString()
  schoolId?: string;

  @IsOptional()
  @IsEnum(FinManualRemittanceStatus)
  status?: FinManualRemittanceStatus;

  @IsOptional()
  limit?: string;

  @IsOptional()
  offset?: string;
}

export class RunSweeperDto {
  @IsOptional()
  @IsString()
  schoolId?: string;

  @IsOptional()
  @IsNumber()
  staleMinutesThreshold?: number;
}

export class QueryReconciliationExceptionsDto {
  @IsOptional()
  @IsString()
  schoolId?: string;

  @IsOptional()
  @IsEnum(FinReconciliationCategory)
  category?: FinReconciliationCategory;

  @IsOptional()
  @IsEnum(FinExceptionSeverity)
  severity?: FinExceptionSeverity;

  @IsOptional()
  @IsEnum(FinExceptionStatus)
  status?: FinExceptionStatus;

  @IsOptional()
  limit?: string;

  @IsOptional()
  offset?: string;
}
