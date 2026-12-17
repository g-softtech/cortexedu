/**
 * SchoolOS v2 — Website Media DTOs
 */

import {
  IsString,
  IsInt,
  IsOptional,
  IsIn,
  Min,
  Max,
  MaxLength,
  MinLength,
} from "class-validator";
import {
  ALL_ALLOWED_MIMES,
  MAX_DOCUMENT_SIZE_BYTES,
} from "../constants/website.constants.js";

export class PresignMediaUploadDto {
  @IsString()
  siteId!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(255)
  originalFileName!: string;

  @IsString()
  @IsIn(ALL_ALLOWED_MIMES as any, {
    message: "Invalid MIME type. Whitelisted: JPEG, PNG, WebP, PDF. SVG is strictly forbidden.",
  })
  mimeType!: string;

  @IsInt()
  @Min(1)
  @Max(MAX_DOCUMENT_SIZE_BYTES, {
    message: "File size exceeds the maximum allowed limit (15 MB for PDFs, 5 MB for images).",
  })
  fileSizeBytes!: number;
}

export class ConfirmMediaUploadDto {
  @IsString()
  siteId!: string;

  @IsString()
  @MinLength(5)
  @MaxLength(500)
  storageKey!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(255)
  originalFileName!: string;

  @IsString()
  @IsIn(ALL_ALLOWED_MIMES as any, {
    message: "Invalid MIME type. Whitelisted: JPEG, PNG, WebP, PDF. SVG is strictly forbidden.",
  })
  mimeType!: string;

  @IsInt()
  @Min(1)
  @Max(MAX_DOCUMENT_SIZE_BYTES)
  fileSizeBytes!: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  width?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  height?: number;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  altText?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  caption?: string;
}

export class UpdateMediaAssetDto {
  @IsOptional()
  @IsString()
  @MaxLength(200)
  altText?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  caption?: string;
}

export class ListMediaAssetsQueryDto {
  @IsString()
  siteId!: string;

  @IsOptional()
  @IsString()
  mimeType?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  offset?: number;
}
