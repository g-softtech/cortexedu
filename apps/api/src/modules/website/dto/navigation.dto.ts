/**
 * SchoolOS v2 — Website Navigation DTOs
 */

import {
  IsString,
  IsOptional,
  IsInt,
  IsEnum,
  IsArray,
  ValidateNested,
  MaxLength,
  MinLength,
  Min,
} from "class-validator";
import { Type } from "class-transformer";

export enum WebsiteNavLocationDto {
  HEADER = "HEADER",
  FOOTER = "FOOTER",
  BOTH = "BOTH",
}

export class CreateNavigationItemDto {
  @IsString()
  @MinLength(1)
  @MaxLength(60)
  label!: string;

  @IsString()
  @MaxLength(255)
  url!: string;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  target?: string; // '_self' | '_blank'

  @IsEnum(WebsiteNavLocationDto)
  location!: WebsiteNavLocationDto;

  @IsOptional()
  @IsInt()
  @Min(0)
  displayOrder?: number;

  @IsOptional()
  @IsString()
  parentItemId?: string | null;
}

export class UpdateNavigationItemDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(60)
  label?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  url?: string;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  target?: string;

  @IsOptional()
  @IsEnum(WebsiteNavLocationDto)
  location?: WebsiteNavLocationDto;

  @IsOptional()
  @IsInt()
  @Min(0)
  displayOrder?: number;

  @IsOptional()
  @IsString()
  parentItemId?: string | null;
}

export class NavigationOrderItemDto {
  @IsString()
  id!: string;

  @IsInt()
  @Min(0)
  displayOrder!: number;

  @IsOptional()
  @IsString()
  parentItemId?: string | null;
}

export class ReorderNavigationDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => NavigationOrderItemDto)
  itemOrders!: NavigationOrderItemDto[];
}
