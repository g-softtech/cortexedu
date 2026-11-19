import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsEnum,
  IsNumber,
  IsPositive,
  IsEmail,
} from "class-validator";
import { FinGatewayProvider } from "@schoolos/database";

export class InitializeGatewayPaymentDto {
  @IsEnum(FinGatewayProvider)
  @IsNotEmpty()
  provider!: FinGatewayProvider;

  @IsString()
  @IsOptional()
  invoiceId?: string;

  @IsString()
  @IsNotEmpty()
  studentId!: string;

  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  amount!: number;

  @IsString()
  @IsNotEmpty()
  payerName!: string;

  @IsEmail()
  @IsOptional()
  payerEmail?: string;

  @IsString()
  @IsOptional()
  payerPhone?: string;

  @IsString()
  @IsOptional()
  callbackUrl?: string;

  @IsString()
  @IsOptional()
  channel?: "CARD" | "BANK_TRANSFER" | "USSD";

  @IsNumber({ maxDecimalPlaces: 2 })
  @IsOptional()
  eligibleTuitionAmount?: number;
}

export class VerifyGatewayPaymentDto {
  @IsString()
  @IsNotEmpty()
  reference!: string;
}

export class GatewaySettlementReconciliationDto {
  @IsEnum(FinGatewayProvider)
  @IsNotEmpty()
  provider!: FinGatewayProvider;

  @IsString()
  @IsNotEmpty()
  payoutReference!: string;

  @IsString()
  @IsNotEmpty()
  subaccountCode!: string;

  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  totalAmount!: number;

  @IsNumber({ maxDecimalPlaces: 2 })
  totalFees!: number;

  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  netAmount!: number;

  @IsString()
  @IsOptional()
  settlementDate?: string;
}

