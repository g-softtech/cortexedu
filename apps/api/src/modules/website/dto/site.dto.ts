/**
 * SchoolOS v2 — Website Site DTOs
 */

import {
  IsString,
  IsOptional,
  IsEnum,
  IsObject,
  IsUUID,
  Matches,
  MaxLength,
  MinLength,
  ValidateNested,
  ValidateIf,
} from "class-validator";
import { Type } from "class-transformer";
import {
  SUBDOMAIN_REGEX,
  RESERVED_SUBDOMAINS,
} from "../constants/website.constants.js";

export enum WebsiteStatusDto {
  DRAFT = "DRAFT",
  PUBLISHED = "PUBLISHED",
  ARCHIVED = "ARCHIVED",
}

export enum SitePageBackgroundModeDto {
  DEFAULT_THEME = "DEFAULT_THEME",
  PRIMARY = "PRIMARY",
  SECONDARY = "SECONDARY",
  CUSTOM = "CUSTOM",
}

export enum SiteWebsiteThemeModeDto {
  LIGHT = "LIGHT",
  DARK = "DARK",
}

const HEX_COLOR_REGEX = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

export class SiteThemeConfigDto {
  @IsOptional()
  @IsEnum(SiteWebsiteThemeModeDto, {
    message: "websiteThemeMode must be LIGHT or DARK.",
  })
  websiteThemeMode?: SiteWebsiteThemeModeDto;

  @IsOptional()
  @IsEnum(SitePageBackgroundModeDto, {
    message: "pageBackgroundMode must be DEFAULT_THEME, PRIMARY, SECONDARY, or CUSTOM.",
  })
  pageBackgroundMode?: SitePageBackgroundModeDto;

  @IsOptional()
  @ValidateIf((o) => o.pageBackgroundColor !== null && o.pageBackgroundColor !== "")
  @IsString()
  @Matches(HEX_COLOR_REGEX, {
    message: "pageBackgroundColor must be a valid hex color (e.g. #0F172A).",
  })
  pageBackgroundColor?: string | null;
}

export class SiteBrandingDto {
  @IsOptional()
  @IsString()
  @Matches(HEX_COLOR_REGEX, { message: "primaryColor must be a valid hex color (e.g. #1E3A8A)." })
  primaryColor?: string;

  @IsOptional()
  @IsString()
  @Matches(HEX_COLOR_REGEX, { message: "secondaryColor must be a valid hex color (e.g. #D97706)." })
  secondaryColor?: string;

  @IsOptional()
  @IsString()
  @Matches(HEX_COLOR_REGEX, { message: "accentColor must be a valid hex color (e.g. #0D9488)." })
  accentColor?: string;

  @IsOptional()
  @ValidateIf((o) => o.logoAssetId !== null && o.logoAssetId !== "")
  @IsUUID("4", { message: "logoAssetId must be a valid UUID." })
  logoAssetId?: string | null;

  @IsOptional()
  @ValidateIf((o) => o.faviconAssetId !== null && o.faviconAssetId !== "")
  @IsUUID("4", { message: "faviconAssetId must be a valid UUID." })
  faviconAssetId?: string | null;
}

export class UpdateSiteSettingsDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  title?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  tagline?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @IsOptional()
  @IsString()
  templateTheme?: string;

  @IsOptional()
  @IsString()
  faviconUrl?: string;

  @IsOptional()
  @IsObject()
  socialLinks?: Record<string, string>;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  analyticsId?: string;

  @IsOptional()
  @IsEnum(WebsiteStatusDto)
  status?: WebsiteStatusDto;

  @IsOptional()
  @ValidateNested()
  @Type(() => SiteBrandingDto)
  branding?: SiteBrandingDto;

  @IsOptional()
  @ValidateIf((o) => o.themeConfig !== null)
  @ValidateNested()
  @Type(() => SiteThemeConfigDto)
  themeConfig?: SiteThemeConfigDto | null;
}

export class CheckSubdomainDto {
  @IsString()
  @MinLength(3)
  @MaxLength(32)
  @Matches(SUBDOMAIN_REGEX, {
    message:
      "Subdomain must be lowercase alphanumeric with hyphens, 3-32 chars, cannot start or end with hyphen.",
  })
  subdomain!: string;

  isValidSubdomain(): boolean {
    if (!this.subdomain || typeof this.subdomain !== "string") {
      return false;
    }
    const raw = this.subdomain.trim();
    return SUBDOMAIN_REGEX.test(raw) && !RESERVED_SUBDOMAINS.has(raw.toLowerCase());
  }
}
