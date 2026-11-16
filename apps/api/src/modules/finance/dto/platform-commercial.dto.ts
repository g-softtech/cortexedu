import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsNumber,
  IsPositive,
  IsArray,
  IsDateString,
} from "class-validator";

export class UpdatePlatformCommercialPolicyDto {
  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  feePerStudent!: number;

  @IsString()
  @IsOptional()
  currency?: string;

  @IsString()
  @IsOptional()
  billingFrequency?: string;

  @IsString()
  @IsOptional()
  feePayer?: string;

  @IsString()
  @IsOptional()
  recoveryMethod?: string;

  @IsNumber({ maxDecimalPlaces: 2 })
  @IsOptional()
  staffFee?: number;

  @IsArray()
  @IsString({ each: true })
  @IsOptional()
  billableCategories?: string[];

  @IsDateString()
  @IsOptional()
  effectiveFrom?: string;

  @IsString()
  @IsNotEmpty()
  changeReason!: string;
}

export class AssessTermStudentsDto {
  @IsString()
  @IsNotEmpty()
  academicTermId!: string;
}

export class StudentWithdrawalAdjustmentDto {
  @IsString()
  @IsNotEmpty()
  studentId!: string;

  @IsString()
  @IsNotEmpty()
  academicTermId!: string;

  @IsDateString()
  @IsOptional()
  withdrawalDate?: string;

  @IsString()
  @IsNotEmpty()
  reason!: string;
}

export class RemitPlatformStatementDto {
  @IsString()
  @IsNotEmpty()
  statementId!: string;

  @IsString()
  @IsNotEmpty()
  remittanceReference!: string;

  @IsString()
  @IsOptional()
  paymentChannel?: string;

  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  @IsOptional()
  amountRemitted?: number;

  @IsString()
  @IsOptional()
  notes?: string;
}


