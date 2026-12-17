/**
 * SchoolOS v2 — Website Sites Service
 *
 * Implements site settings, theme management, subdomain validation,
 * and publication lifecycle gating.
 */

import {
  Injectable,
  Inject,
  Optional,
  NotFoundException,
  ConflictException,
  BadRequestException,
} from "@nestjs/common";
import {
  WebsiteSite,
  WebsiteSiteStatus,
  WebsiteTemplateTheme,
  WebsitePageStatus,
} from "@schoolos/database";
import { WebsiteRepository } from "../repositories/website.repository.js";
import { WebsiteAuditService } from "./website-audit.service.js";
import { CacheInvalidationService } from "./cache-invalidation.service.js";
import { UpdateSiteSettingsDto } from "../dto/site.dto.js";
import { IStorageProvider } from "../interfaces/storage.provider.interface.js";
import {
  RESERVED_SUBDOMAINS,
  SUBDOMAIN_REGEX,
  STORAGE_PROVIDER_TOKEN,
} from "../constants/website.constants.js";

const VALID_PAGE_BG_MODES = new Set(["DEFAULT_THEME", "PRIMARY", "SECONDARY", "CUSTOM"]);
const HEX_COLOR_REGEX = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

function normalizeHex(hex: string): string {
  const trimmed = hex.trim();
  if (trimmed.length === 4) {
    return `#${trimmed[1]}${trimmed[1]}${trimmed[2]}${trimmed[2]}${trimmed[3]}${trimmed[3]}`.toUpperCase();
  }
  return trimmed.toUpperCase();
}

export interface NormalizedWebsiteThemeConfig {
  websiteThemeMode?: "LIGHT" | "DARK";
  pageBackgroundMode: "DEFAULT_THEME" | "PRIMARY" | "SECONDARY" | "CUSTOM";
  pageBackgroundColor: string | null;
}

const VALID_THEME_MODES = new Set(["LIGHT", "DARK"]);

/**
 * Validates and normalizes site-level `themeConfig` payloads.
 * Merges with `existingConfig` so legacy fields (`pageBackgroundMode`, `pageBackgroundColor`)
 * are preserved when only `websiteThemeMode` is updated.
 * Returns `undefined` when omitted so existing configurations remain untouched.
 */
export function normalizeWebsiteThemeConfig(
  input: unknown,
  existingConfig?: unknown
): NormalizedWebsiteThemeConfig | undefined {
  if (input === undefined) {
    return undefined;
  }
  if (input === null) {
    return { pageBackgroundMode: "DEFAULT_THEME", pageBackgroundColor: null };
  }
  if (typeof input !== "object" || Array.isArray(input)) {
    throw new BadRequestException("themeConfig must be an object.");
  }

  const existingRecord =
    existingConfig && typeof existingConfig === "object" && !Array.isArray(existingConfig)
      ? (existingConfig as Record<string, unknown>)
      : {};
  const record = input as Record<string, unknown>;

  const rawThemeMode = record.websiteThemeMode ?? existingRecord.websiteThemeMode;
  let websiteThemeMode: "LIGHT" | "DARK" | undefined = undefined;
  if (rawThemeMode !== undefined && rawThemeMode !== null && rawThemeMode !== "") {
    if (typeof rawThemeMode !== "string" || !VALID_THEME_MODES.has(rawThemeMode)) {
      throw new BadRequestException("websiteThemeMode must be LIGHT or DARK.");
    }
    websiteThemeMode = rawThemeMode as "LIGHT" | "DARK";
  }

  const rawMode = record.pageBackgroundMode ?? existingRecord.pageBackgroundMode ?? "DEFAULT_THEME";
  if (typeof rawMode !== "string" || !VALID_PAGE_BG_MODES.has(rawMode)) {
    throw new BadRequestException(
      "pageBackgroundMode must be one of: DEFAULT_THEME, PRIMARY, SECONDARY, CUSTOM."
    );
  }
  const mode = rawMode as NormalizedWebsiteThemeConfig["pageBackgroundMode"];

  const rawColor =
    record.pageBackgroundColor !== undefined
      ? record.pageBackgroundColor
      : existingRecord.pageBackgroundColor;
  let normalizedColor: string | null = null;
  if (rawColor !== undefined && rawColor !== null && rawColor !== "") {
    if (typeof rawColor !== "string" || !HEX_COLOR_REGEX.test(rawColor.trim())) {
      throw new BadRequestException(
        "pageBackgroundColor must be a valid hex color (e.g. #0F172A)."
      );
    }
    normalizedColor = normalizeHex(rawColor);
  }

  if (mode === "CUSTOM" && !normalizedColor) {
    throw new BadRequestException(
      "pageBackgroundColor is required and must be a valid hex color when pageBackgroundMode is CUSTOM."
    );
  }

  return {
    ...(websiteThemeMode ? { websiteThemeMode } : {}),
    pageBackgroundMode: mode,
    pageBackgroundColor: normalizedColor,
  };
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

@Injectable()
export class WebsiteSitesService {
  constructor(
    private readonly repo: WebsiteRepository,
    private readonly auditService: WebsiteAuditService,
    @Optional()
    private readonly cacheInvalidationService?: CacheInvalidationService,
    @Optional()
    @Inject(STORAGE_PROVIDER_TOKEN)
    private readonly storageProvider?: IStorageProvider
  ) {}

  /**
   * Retrieves or lazily provisions a draft website configuration for a school.
   * Auto-derives an initial unique subdomain from the school name.
   */
  async getOrCreateSite(
    tenantId: string,
    schoolId: string,
    schoolName: string = "School Website",
    userId?: string
  ): Promise<WebsiteSite> {
    let site = await this.repo.findSiteBySchool(tenantId, schoolId);

    if (!site) {
      const baseSubdomain =
        schoolName
          .toLowerCase()
          .replace(/[^a-z0-9]/g, "-")
          .replace(/-+/g, "-")
          .replace(/^-|-$/g, "")
          .slice(0, 20) || "school";

      let candidateSubdomain = baseSubdomain;
      let counter = 1;
      while (
        RESERVED_SUBDOMAINS.has(candidateSubdomain) ||
        (await this.repo.findSiteBySubdomain(candidateSubdomain))
      ) {
        candidateSubdomain = `${baseSubdomain}-${counter}`;
        counter++;
      }

      site = await this.repo.transaction(async (txRepo) => {
        const created = await txRepo.createSite(tenantId, schoolId, {
          subdomain: candidateSubdomain,
          title: schoolName,
          tagline: "Inspiring Excellence",
          templateTheme: WebsiteTemplateTheme.ACADEMY_CLASSIC,
          status: WebsiteSiteStatus.DRAFT,
        });

        if (userId) {
          await this.auditService.log(
            {
              tenantId,
              schoolId,
              siteId: created.id,
              actorUserId: userId,
              action: "SITE_CREATED",
              resourceType: "SITE",
              resourceId: created.id,
              newState: created,
            },
            txRepo.prismaClient
          );
        }

        return created;
      });
    }

    return site;
  }

  /**
   * Retrieves site by ID with tenant verification.
   */
  async getSiteById(
    tenantId: string,
    schoolId: string,
    siteId: string
  ): Promise<WebsiteSite> {
    const site = await this.repo.findSiteById(tenantId, schoolId, siteId);
    if (!site) {
      throw new NotFoundException(`Website site with ID '${siteId}' not found.`);
    }
    return site;
  }

  /**
   * Validates subdomain availability against regex, reserved names, and active registrations.
   */
  async checkSubdomainAvailability(
    subdomain: string,
    excludeSiteId?: string
  ): Promise<{ available: boolean; subdomain: string; reason?: string }> {
    const rawSubdomain = (subdomain || "").trim();

    if (!rawSubdomain || rawSubdomain.length < 3) {
      return {
        available: false,
        subdomain: rawSubdomain,
        reason: "Subdomain must be at least 3 characters long.",
      };
    }

    if (rawSubdomain.length > 32) {
      return {
        available: false,
        subdomain: rawSubdomain,
        reason: "Subdomain cannot exceed 32 characters.",
      };
    }

    if (!SUBDOMAIN_REGEX.test(rawSubdomain)) {
      return {
        available: false,
        subdomain: rawSubdomain,
        reason: "Subdomain can only contain lowercase letters, numbers, and hyphens, and cannot start or end with a hyphen.",
      };
    }

    const cleanSubdomain = rawSubdomain.toLowerCase();

    if (RESERVED_SUBDOMAINS.has(cleanSubdomain)) {
      return {
        available: false,
        subdomain: cleanSubdomain,
        reason: "This subdomain is reserved by the platform and cannot be registered.",
      };
    }

    const existing = await this.repo.findSiteBySubdomain(cleanSubdomain);
    if (existing && existing.id !== excludeSiteId) {
      return {
        available: false,
        subdomain: cleanSubdomain,
        reason: "Subdomain is already registered to another school.",
      };
    }

    return {
      available: true,
      subdomain: cleanSubdomain,
    };
  }

  /**
   * Updates site settings, branding, theme, and SEO metadata.
   */
  async updateSite(
    tenantId: string,
    schoolId: string,
    siteId: string,
    dto: UpdateSiteSettingsDto & { subdomain?: string },
    userId: string,
    reqMeta?: { ip?: string; userAgent?: string }
  ): Promise<WebsiteSite> {
    const existing = await this.getSiteById(tenantId, schoolId, siteId);

    // Validate subdomain change if provided
    if (dto.subdomain && dto.subdomain.toLowerCase().trim() !== existing.subdomain) {
      const avail = await this.checkSubdomainAvailability(dto.subdomain, siteId);
      if (!avail.available) {
        throw new ConflictException(avail.reason || "Subdomain is not available.");
      }
    }

    // Validate theme if provided
    let themeEnum: WebsiteTemplateTheme | undefined = undefined;
    if (dto.templateTheme) {
      const validThemes = Object.values(WebsiteTemplateTheme);
      if (!validThemes.includes(dto.templateTheme as any)) {
        throw new BadRequestException(
          `Invalid templateTheme. Must be one of: ${validThemes.join(", ")}`
        );
      }
      themeEnum = dto.templateTheme as WebsiteTemplateTheme;
    }

    // Validate themeConfig if provided (preserving legacy keys when updating websiteThemeMode)
    const resolvedThemeConfig = normalizeWebsiteThemeConfig(
      dto.themeConfig,
      (existing as any).themeConfig
    );

    const updated = await this.repo.transaction(async (txRepo) => {
      let resolvedLogoUrl: string | null | undefined = undefined;
      if (dto.branding?.logoAssetId !== undefined) {
        if (dto.branding.logoAssetId === null || dto.branding.logoAssetId === "") {
          resolvedLogoUrl = null;
        } else {
          resolvedLogoUrl = await this.resolveBrandingAssetUrl(
            txRepo,
            tenantId,
            schoolId,
            siteId,
            dto.branding.logoAssetId,
            "logoAssetId"
          );
        }
      }

      let resolvedFaviconUrl: string | null | undefined = dto.faviconUrl;
      if (dto.branding?.faviconAssetId !== undefined) {
        if (dto.branding.faviconAssetId === null || dto.branding.faviconAssetId === "") {
          resolvedFaviconUrl = null;
        } else {
          resolvedFaviconUrl = await this.resolveBrandingAssetUrl(
            txRepo,
            tenantId,
            schoolId,
            siteId,
            dto.branding.faviconAssetId,
            "faviconAssetId"
          );
        }
      }

      const updatedSite = await txRepo.updateSite(tenantId, schoolId, siteId, {
        subdomain: dto.subdomain,
        title: dto.title,
        tagline: dto.tagline,
        description: dto.description,
        templateTheme: themeEnum,
        ...(resolvedThemeConfig !== undefined ? { themeConfig: resolvedThemeConfig } : {}),
        faviconUrl: resolvedFaviconUrl,
        socialLinks: dto.socialLinks,
        analyticsId: dto.analyticsId,
      });

      if (
        resolvedLogoUrl !== undefined ||
        dto.branding?.primaryColor !== undefined ||
        dto.branding?.secondaryColor !== undefined ||
        dto.branding?.accentColor !== undefined
      ) {
        await txRepo.upsertSchoolBranding(tenantId, schoolId, {
          logoUrl: resolvedLogoUrl,
          primaryColor: dto.branding?.primaryColor,
          secondaryColor: dto.branding?.secondaryColor,
          accentColor: dto.branding?.accentColor,
        });
      }

      const isThemeChange =
        (dto.templateTheme && dto.templateTheme !== existing.templateTheme) ||
        (resolvedThemeConfig !== undefined &&
          JSON.stringify(resolvedThemeConfig) !== JSON.stringify((existing as any).themeConfig ?? null));
      await this.auditService.log(
        {
          tenantId,
          schoolId,
          siteId,
          actorUserId: userId,
          action: isThemeChange ? "THEME_CHANGED" : "SITE_SETTINGS_UPDATED",
          resourceType: "SITE",
          resourceId: siteId,
          previousState: existing,
          newState: updatedSite,
          ipAddress: reqMeta?.ip,
          userAgent: reqMeta?.userAgent,
        },
        txRepo.prismaClient
      );

      return updatedSite;
    });

    if (this.cacheInvalidationService) {
      const isThemeChange =
        (dto.templateTheme && dto.templateTheme !== existing.templateTheme) ||
        (resolvedThemeConfig !== undefined &&
          JSON.stringify(resolvedThemeConfig) !== JSON.stringify((existing as any).themeConfig ?? null));
      await this.cacheInvalidationService.invalidateSite(
        siteId,
        updated.subdomain,
        isThemeChange ? "THEME_CHANGED" : "SITE_SETTINGS_UPDATED"
      );
    }

    return updated;
  }

  /**
   * Publishes the website to make it publicly accessible.
   * Mandates that the site has at least one published home page.
   */
  async publishSite(
    tenantId: string,
    schoolId: string,
    siteId: string,
    userId: string,
    reqMeta?: { ip?: string; userAgent?: string }
  ): Promise<WebsiteSite> {
    const site = await this.getSiteById(tenantId, schoolId, siteId);

    const updated = await this.repo.transaction(async (txRepo) => {
      // Acquire exclusive site lock to serialize against concurrent page archiving or home-page modifications
      await txRepo.lockSiteForUpdate(tenantId, schoolId, siteId);

      // Check for a published home page under lock
      const homePage = await txRepo.findHomePage(tenantId, schoolId, siteId);
      if (!homePage || homePage.status !== WebsitePageStatus.PUBLISHED) {
        throw new BadRequestException(
          "Cannot publish site: a published Home page (isHome = true, status = PUBLISHED) is required."
        );
      }

      const updatedSite = await txRepo.updateSite(tenantId, schoolId, siteId, {
        status: WebsiteSiteStatus.PUBLISHED,
        publishedAt: new Date(),
      });

      await this.auditService.log(
        {
          tenantId,
          schoolId,
          siteId,
          actorUserId: userId,
          action: "SITE_PUBLISHED",
          resourceType: "SITE",
          resourceId: siteId,
          previousState: site,
          newState: updatedSite,
          ipAddress: reqMeta?.ip,
          userAgent: reqMeta?.userAgent,
        },
        txRepo.prismaClient
      );

      return updatedSite;
    });

    if (this.cacheInvalidationService) {
      await this.cacheInvalidationService.invalidateSite(
        siteId,
        updated.subdomain,
        "SITE_PUBLISHED"
      );
    }

    return updated;
  }

  /**
   * Unpublishes the website (returns it to DRAFT status).
   */
  async unpublishSite(
    tenantId: string,
    schoolId: string,
    siteId: string,
    userId: string,
    reqMeta?: { ip?: string; userAgent?: string }
  ): Promise<WebsiteSite> {
    const site = await this.getSiteById(tenantId, schoolId, siteId);

    const updated = await this.repo.transaction(async (txRepo) => {
      const updatedSite = await txRepo.updateSite(tenantId, schoolId, siteId, {
        status: WebsiteSiteStatus.DRAFT,
      });

      await this.auditService.log(
        {
          tenantId,
          schoolId,
          siteId,
          actorUserId: userId,
          action: "SITE_UNPUBLISHED",
          resourceType: "SITE",
          resourceId: siteId,
          previousState: site,
          newState: updatedSite,
          ipAddress: reqMeta?.ip,
          userAgent: reqMeta?.userAgent,
        },
        txRepo.prismaClient
      );

      return updatedSite;
    });

    if (this.cacheInvalidationService) {
      await this.cacheInvalidationService.invalidateSite(
        siteId,
        updated.subdomain,
        "SITE_UNPUBLISHED"
      );
    }

    return updated;
  }

  private async resolveBrandingAssetUrl(
    txRepo: WebsiteRepository,
    tenantId: string,
    schoolId: string,
    siteId: string,
    assetId: string,
    fieldName: string
  ): Promise<string> {
    if (!UUID_REGEX.test(assetId)) {
      throw new BadRequestException(`${fieldName} must be a valid UUID.`);
    }

    const asset = await txRepo.findMediaAssetById(tenantId, schoolId, assetId);
    if (!asset || asset.siteId !== siteId) {
      throw new BadRequestException(
        `Referenced ${fieldName} media asset '${assetId}' was not found or belongs to a different school/site.`
      );
    }

    if (!asset.mimeType?.startsWith("image/") || (asset as any).isUsable === false) {
      throw new BadRequestException(
        `Referenced ${fieldName} media asset '${assetId}' must be an eligible image.`
      );
    }

    return this.storageProvider
      ? this.storageProvider.getPublicUrl(asset.storageKey)
      : asset.storageKey;
  }
}
