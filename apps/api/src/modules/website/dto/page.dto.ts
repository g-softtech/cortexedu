/**
 * SchoolOS v2 — Website Page DTOs
 */

import {
  IsString,
  IsOptional,
  IsBoolean,
  IsInt,
  IsEnum,
  IsArray,
  ValidateNested,
  Matches,
  MaxLength,
  MinLength,
  Min,
} from "class-validator";
import { Type } from "class-transformer";
import { WebsiteStatusDto } from "./site.dto.js";

export const SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export class CreatePageDto {
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  title!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(100)
  @Matches(SLUG_REGEX, {
    message: "Slug must be lowercase alphanumeric with hyphens (e.g. 'about-us').",
  })
  slug!: string;

  @IsOptional()
  @IsBoolean()
  isHome?: boolean;

  @IsOptional()
  @IsEnum(WebsiteStatusDto)
  status?: WebsiteStatusDto;

  @IsOptional()
  @IsInt()
  @Min(0)
  displayOrder?: number;

  @IsOptional()
  @IsString()
  @MaxLength(150)
  metaTitle?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  metaDescription?: string;

  @IsOptional()
  @IsString()
  ogImageUrl?: string;
}

export class UpdatePageDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  title?: string;

  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  @Matches(SLUG_REGEX, {
    message: "Slug must be lowercase alphanumeric with hyphens (e.g. 'about-us').",
  })
  slug?: string;

  @IsOptional()
  @IsBoolean()
  isHome?: boolean;

  @IsOptional()
  @IsEnum(WebsiteStatusDto)
  status?: WebsiteStatusDto;

  @IsOptional()
  @IsInt()
  @Min(0)
  displayOrder?: number;

  @IsOptional()
  @IsString()
  @MaxLength(150)
  metaTitle?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  metaDescription?: string;

  @IsOptional()
  @IsString()
  ogImageUrl?: string;
}

export class PageOrderItemDto {
  @IsString()
  id!: string;

  @IsInt()
  @Min(0)
  displayOrder!: number;
}

export class ReorderPagesDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => PageOrderItemDto)
  pageOrders!: PageOrderItemDto[];
}
