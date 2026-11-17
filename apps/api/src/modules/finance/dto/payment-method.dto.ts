import {
  IsString,
  IsEnum,
  IsOptional,
  IsBoolean,
  IsInt,
  IsNotEmpty,
  Min,
  Max,
  IsEmail,
} from "class-validator";
import {
  FinGatewayProvider,
  FinPaymentMethodOwnershipType,
  FinPaymentMethodStatus,
  FinPaymentMethodVerificationStatus,
  FinMandateCaptureMethod,
} from "@schoolos/database";

export class RegisterPaymentMethodDto {
  @IsEnum(FinGatewayProvider)
  @IsNotEmpty()
  provider!: FinGatewayProvider;

  @IsString()
  @IsNotEmpty()
  token!: string; // Provider authorization token (e.g. AUTH_xxx or MNF_token_xxx)

  @IsEnum(FinPaymentMethodOwnershipType)
  @IsNotEmpty()
  ownershipType!: FinPaymentMethodOwnershipType;

  @IsString()
  @IsNotEmpty()
  cardholderName!: string;

  @IsOptional()
  @IsEmail()
  cardholderEmail?: string;

  @IsOptional()
  @IsString()
  cardholderPhone?: string;

  @IsString()
  @IsNotEmpty()
  cardholderRole!: string; // e.g. "PROPRIETOR", "DIRECTOR", "BURSAR", "SCHOOL_ENTITY"

  @IsOptional()
  @IsString()
  maskedPan?: string;

  @IsOptional()
  @IsString()
  last4?: string;

  @IsOptional()
  @IsString()
  cardBrand?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(12)
  expiryMonth?: number;

  @IsOptional()
  @IsInt()
  @Min(2024)
  @Max(2050)
  expiryYear?: number;

  @IsOptional()
  @IsBoolean()
  isDefault?: boolean;

  // Mandate Evidence
  @IsOptional()
  @IsString()
  termsVersion?: string;

  @IsString()
  @IsNotEmpty()
  termsSnapshot!: string; // The exact mandate terms presented and agreed to

  @IsBoolean()
  termsAccepted!: boolean;

  @IsOptional()
  @IsEnum(FinMandateCaptureMethod)
  captureMethod?: FinMandateCaptureMethod;

  // Personal card optional institutional authorization provided at registration
  @IsOptional()
  @IsString()
  schoolAuthorizationReference?: string;

  @IsOptional()
  @IsString()
  schoolAuthorizationDocumentRef?: string;

  @IsOptional()
  metadata?: any;
}

export class ReplacePaymentMethodDto {
  @IsNotEmpty()
  newMethod!: RegisterPaymentMethodDto;

  @IsOptional()
  @IsString()
  replacementReason?: string;
}

export class RevokePaymentMethodDto {
  @IsString()
  @IsNotEmpty()
  reason!: string;
}

export class AuthorizePersonalCardDto {
  @IsString()
  @IsNotEmpty()
  authorizationReference!: string; // e.g. Board resolution ID or Executive authorization ref

  @IsOptional()
  @IsString()
  authorizationDocumentRef?: string;

  @IsOptional()
  @IsString()
  notes?: string;
}

export class QueryPaymentMethodsDto {
  @IsOptional()
  @IsEnum(FinPaymentMethodStatus)
  status?: FinPaymentMethodStatus;

  @IsOptional()
  @IsEnum(FinPaymentMethodOwnershipType)
  ownershipType?: FinPaymentMethodOwnershipType;

  @IsOptional()
  @IsEnum(FinGatewayProvider)
  provider?: FinGatewayProvider;
}
