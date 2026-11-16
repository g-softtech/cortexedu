import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsEnum,
  IsBoolean,
  IsNumber,
  Min,
  Max,
  ValidateNested,
} from "class-validator";
import { Type } from "class-transformer";
import { FinGatewayProvider } from "@schoolos/database";

export class ChannelPricingRuleDto {
  @IsNumber()
  @Min(0)
  @Max(0.15)
  @IsOptional()
  feeRate?: number; // e.g. 0.015 for 1.5%

  @IsNumber()
  @Min(0)
  @Max(50000)
  @IsOptional()
  flatFee?: number; // e.g. 100 for ₦100 or 500 for ₦500

  @IsNumber()
  @Min(0)
  @Max(100000)
  @IsOptional()
  feeCap?: number; // e.g. 2000 for ₦2,000

  @IsNumber()
  @Min(0)
  @Max(0.25)
  @IsOptional()
  vatRate?: number; // e.g. 0.075 for 7.5%

  @IsBoolean()
  @IsOptional()
  vatIncludedInFee?: boolean; // false: VAT is additional on top; true: VAT is included in fee

  @IsNumber()
  @Min(0)
  @Max(500000)
  @IsOptional()
  flatFeeWaiverThreshold?: number; // e.g. 2500 for ₦2,500
}

export class GatewayPricingRulesDto {
  @IsNumber()
  @Min(0)
  @Max(0.15) // Maximum 15% fee rate (0.15)
  @IsOptional()
  feeRate?: number; // e.g. 0.015 for 1.5%

  @IsNumber()
  @Min(0)
  @Max(50000) // Maximum ₦50,000 flat fee
  @IsOptional()
  flatFee?: number; // e.g. 100 for ₦100

  @IsNumber()
  @Min(0)
  @Max(100000) // Maximum ₦100,000 cap
  @IsOptional()
  feeCap?: number; // e.g. 2000 for ₦2,000

  @IsNumber()
  @Min(0)
  @Max(0.25) // Maximum 25% VAT rate
  @IsOptional()
  vatRate?: number; // e.g. 0.075 for 7.5%

  @IsBoolean()
  @IsOptional()
  vatIncludedInFee?: boolean; // false: VAT is additional on top of base fee; true: VAT is included in fee

  @IsNumber()
  @Min(0)
  @Max(500000) // Maximum ₦500,000 waiver threshold
  @IsOptional()
  flatFeeWaiverThreshold?: number; // e.g. 2500 for ₦2,500

  @IsOptional()
  channelPricing?: Record<string, ChannelPricingRuleDto>;
}

export class SaveGatewayConfigDto {
  @IsEnum(FinGatewayProvider)
  @IsNotEmpty()
  provider!: FinGatewayProvider;

  @IsBoolean()
  @IsOptional()
  isEnabled?: boolean;

  @IsBoolean()
  @IsOptional()
  isTestMode?: boolean;

  @IsString()
  @IsOptional()
  publicKey?: string;

  @IsString()
  @IsOptional()
  secretKey?: string;

  @IsString()
  @IsOptional()
  webhookSecret?: string;

  @IsString()
  @IsOptional()
  subaccountCode?: string;

  @IsString()
  @IsOptional()
  feeBearer?: string;

  @IsString()
  @IsOptional()
  splitType?: string;

  @IsBoolean()
  @IsOptional()
  virtualAccountEnabled?: boolean;

  @IsOptional()
  @ValidateNested()
  @Type(() => GatewayPricingRulesDto)
  pricingRules?: GatewayPricingRulesDto;
}

