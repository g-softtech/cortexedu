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

export class InitializeTokenizationSetupDto {
  @IsEnum(FinGatewayProvider)
  @IsNotEmpty()
  provider!: FinGatewayProvider;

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
  returnUrl?: string;

  @IsOptional()
  metadata?: any;
}

export class VerifyTokenizationSetupDto {
  @IsString()
  @IsNotEmpty()
  setupReference!: string;

  @IsEnum(FinGatewayProvider)
  @IsNotEmpty()
  provider!: FinGatewayProvider;

  @IsNotEmpty()
  providerResponse!: any; // Gateway authorization object or cardDetails

  @IsOptional()
  @IsString()
  termsSnapshot?: string;

  @IsOptional()
  @IsBoolean()
  termsAccepted?: boolean;

  @IsOptional()
  @IsString()
  schoolAuthorizationReference?: string;

  @IsOptional()
  @IsString()
  schoolAuthorizationDocumentRef?: string;

  @IsOptional()
  metadata?: any;
}

export class RecordCardholderConsentDto {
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
  cardholderRole!: string;

  @IsBoolean()
  @IsNotEmpty()
  termsAccepted!: boolean;

  @IsString()
  @IsNotEmpty()
  termsSnapshot!: string;

  @IsOptional()
  @IsString()
  termsVersion?: string;

  @IsOptional()
  @IsEnum(FinMandateCaptureMethod)
  captureMethod?: FinMandateCaptureMethod;

  @IsOptional()
  signatureMetadata?: any;
}

export class AuthorizePaymentMethodSchoolDto {
  @IsString()
  @IsNotEmpty()
  authorizationReference!: string; // e.g. Board resolution ID or Executive authorization ref

  @IsOptional()
  @IsString()
  authorizationDocumentRef?: string;

  @IsOptional()
  @IsString()
  governingBodyNotes?: string;

  @IsOptional()
  @IsString()
  notes?: string;
}

// Retain alias for backward-compatibility with Phase 2E.6A callers
export class AuthorizePersonalCardDto extends AuthorizePaymentMethodSchoolDto {}

export class VerifyProviderTokenDto {
  @IsOptional()
  @IsString()
  verificationChannel?: string;

  @IsOptional()
  @IsString()
  notes?: string;
}

export class EvaluateEligibilityDto {
  @IsOptional()
  @IsBoolean()
  forceRecheck?: boolean;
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
