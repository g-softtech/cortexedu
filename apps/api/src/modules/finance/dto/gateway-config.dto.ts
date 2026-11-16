import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsEnum,
  IsBoolean,
} from "class-validator";
import { FinGatewayProvider } from "@schoolos/database";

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
  metadata?: any;
}

