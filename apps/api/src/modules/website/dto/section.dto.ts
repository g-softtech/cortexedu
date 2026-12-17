/**
 * SchoolOS v2 — Website Section DTOs
 */

import {
  IsString,
  IsOptional,
  IsBoolean,
  IsInt,
  IsIn,
  IsObject,
  IsArray,
  ValidateNested,
  MaxLength,
  MinLength,
  Min,
} from "class-validator";
import { Type } from "class-transformer";
import {
  CANONICAL_SECTION_TYPES,
  CanonicalSectionType,
} from "../constants/website.constants.js";

export class CreateSectionDto {
  @IsString()
  pageId!: string;

  @IsString()
  @IsIn(CANONICAL_SECTION_TYPES as any, {
    message: `Invalid section type. Must be one of: ${CANONICAL_SECTION_TYPES.join(", ")}`,
  })
  type!: CanonicalSectionType;

  @IsOptional()
  @IsString()
  @MaxLength(150)
  title?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  displayOrder?: number;

  @IsOptional()
  @IsBoolean()
  isVisible?: boolean;

  @IsObject()
  content!: Record<string, any>;

  @IsOptional()
  @IsObject()
  styles?: Record<string, any>;
}

export class UpdateSectionDto {
  @IsOptional()
  @IsString()
  @MaxLength(150)
  title?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  displayOrder?: number;

  @IsOptional()
  @IsBoolean()
  isVisible?: boolean;

  @IsOptional()
  @IsObject()
  content?: Record<string, any>;

  @IsOptional()
  @IsObject()
  styles?: Record<string, any>;
}

export class SectionOrderItemDto {
  @IsString()
  id!: string;

  @IsInt()
  @Min(0)
  displayOrder!: number;
}

export class ReorderSectionsDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SectionOrderItemDto)
  sectionOrders!: SectionOrderItemDto[];
}
