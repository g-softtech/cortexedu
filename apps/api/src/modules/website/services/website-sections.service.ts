/**
 * SchoolOS v2 — Website Sections Service
 *
 * Implements section block management, schema validation for all 12 canonical blocks,
 * display reordering, and Tier 3 full DML capabilities.
 */

import {
  Injectable,
  Optional,
  NotFoundException,
  BadRequestException,
} from "@nestjs/common";
import { WebsiteSection, WebsiteSectionType } from "@schoolos/database";
import { WebsiteRepository } from "../repositories/website.repository.js";
import { WebsiteAuditService } from "./website-audit.service.js";
import { CacheInvalidationService } from "./cache-invalidation.service.js";
import { SectionSchemaValidator } from "../validators/section-schema.validator.js";
import { CANONICAL_SECTION_TYPES } from "../constants/website.constants.js";
import {
  CreateSectionDto,
  UpdateSectionDto,
  ReorderSectionsDto,
} from "../dto/section.dto.js";

/**
 * Recursively traverses a section content object to collect all referenced assetIds.
 */
function extractReferencedAssetIds(content: any): string[] {
  const assetIds: string[] = [];
  function traverse(node: any) {
    if (!node || typeof node !== "object") return;
    if (typeof node.assetId === "string" && node.assetId.trim()) {
      assetIds.push(node.assetId.trim());
    }
    for (const key of Object.keys(node)) {
      traverse(node[key]);
    }
  }
  traverse(content);
  return Array.from(new Set(assetIds));
}

@Injectable()
export class WebsiteSectionsService {
  constructor(
    private readonly repo: WebsiteRepository,
    private readonly auditService: WebsiteAuditService,
    @Optional()
    private readonly cacheInvalidationService?: CacheInvalidationService
  ) {}

  /**
   * Lists all sections for a page, ordered by displayOrder asc.
   */
  async listSections(
    tenantId: string,
    schoolId: string,
    pageId: string
  ): Promise<WebsiteSection[]> {
    const page = await this.repo.findPageById(tenantId, schoolId, pageId);
    if (!page) {
      throw new NotFoundException(`Website page with ID '${pageId}' not found.`);
    }
    return this.repo.findSectionsByPage(tenantId, schoolId, pageId);
  }

  /**
   * Retrieves a single section by ID.
   */
  async getSectionById(
    tenantId: string,
    schoolId: string,
    sectionId: string
  ): Promise<WebsiteSection> {
    const section = await this.repo.findSectionById(tenantId, schoolId, sectionId);
    if (!section) {
      throw new NotFoundException(`Website section with ID '${sectionId}' not found.`);
    }
    return section;
  }

  /**
   * Creates a new section block on a page.
   * Runs schema validation and ensures authoritative assetId references.
   */
  async createSection(
    tenantId: string,
    schoolId: string,
    pageId: string,
    dto: CreateSectionDto,
    userId: string,
    reqMeta?: { ip?: string; userAgent?: string }
  ): Promise<WebsiteSection> {
    const page = await this.repo.findPageById(tenantId, schoolId, pageId);
    if (!page) {
      throw new NotFoundException(`Website page with ID '${pageId}' not found.`);
    }

    if (!CANONICAL_SECTION_TYPES.includes(dto.type as any)) {
      throw new BadRequestException(
        `Invalid section type '${dto.type}'. Must be one of: ${CANONICAL_SECTION_TYPES.join(", ")}`
      );
    }

    // Deep validation of section block content (rejects client URLs/keys, enforces assetId)
    const validatedContent = SectionSchemaValidator.validate(dto.type, dto.content);
    const assetIds = extractReferencedAssetIds(validatedContent);

    const section = await this.repo.transaction(async (txRepo) => {
      // Concurrency safety: acquire FOR SHARE on referenced media assets to serialize against concurrent deletion
      for (const assetId of assetIds) {
        if (typeof txRepo.lockMediaAssetForShare === "function") {
          await txRepo.lockMediaAssetForShare(tenantId, schoolId, assetId);
        }
        if (typeof txRepo.findMediaAssetById === "function") {
          const asset = await txRepo.findMediaAssetById(tenantId, schoolId, assetId);
          if (asset && asset.siteId !== page.siteId) {
            throw new BadRequestException(
              `Referenced media asset with ID '${assetId}' belongs to a different website site.`
            );
          }
        }
      }

      const section = await txRepo.createSection(tenantId, schoolId, pageId, {
        type: dto.type as WebsiteSectionType,
        title: dto.title?.trim(),
        displayOrder: dto.displayOrder ?? 0,
        isVisible: dto.isVisible !== false,
        content: validatedContent,
        styles: dto.styles,
      });

      await this.auditService.log(
        {
          tenantId,
          schoolId,
          siteId: page.siteId,
          actorUserId: userId,
          action: "SECTION_CREATED",
          resourceType: "SECTION",
          resourceId: section.id,
          newState: section,
          ipAddress: reqMeta?.ip,
          userAgent: reqMeta?.userAgent,
        },
        txRepo.prismaClient
      );

      return section;
    });

    if (this.cacheInvalidationService && page) {
      const site = await this.repo.findSiteById(tenantId, schoolId, page.siteId);
      if (site && site.subdomain) {
        await this.cacheInvalidationService.invalidatePage(
          page.siteId,
          site.subdomain,
          page.id,
          page.slug,
          page.isHome,
          "SECTION_CREATED"
        );
      }
    }

    return section;
  }

  /**
   * Updates an existing section block.
   */
  async updateSection(
    tenantId: string,
    schoolId: string,
    sectionId: string,
    dto: UpdateSectionDto,
    userId: string,
    reqMeta?: { ip?: string; userAgent?: string }
  ): Promise<WebsiteSection> {
    const existing = await this.getSectionById(tenantId, schoolId, sectionId);

    let validatedContent = undefined;
    if (dto.content !== undefined) {
      validatedContent = SectionSchemaValidator.validate(
        existing.type as any,
        dto.content
      );
    }

    // Resolve page to get siteId for audit log
    const page = await this.repo.findPageById(tenantId, schoolId, existing.pageId);
    const assetIds = validatedContent ? extractReferencedAssetIds(validatedContent) : [];

    const updated = await this.repo.transaction(async (txRepo) => {
      // Concurrency safety: acquire FOR SHARE on referenced media assets to serialize against concurrent deletion
      for (const assetId of assetIds) {
        if (typeof txRepo.lockMediaAssetForShare === "function") {
          await txRepo.lockMediaAssetForShare(tenantId, schoolId, assetId);
        }
        if (typeof txRepo.findMediaAssetById === "function") {
          const asset = await txRepo.findMediaAssetById(tenantId, schoolId, assetId);
          if (asset && page && asset.siteId !== page.siteId) {
            throw new BadRequestException(
              `Referenced media asset with ID '${assetId}' belongs to a different website site.`
            );
          }
        }
      }

      const updated = await txRepo.updateSection(tenantId, schoolId, sectionId, {
        title: dto.title?.trim(),
        displayOrder: dto.displayOrder,
        isVisible: dto.isVisible,
        content: validatedContent,
        styles: dto.styles,
      });

      if (page) {
        await this.auditService.log(
          {
            tenantId,
            schoolId,
            siteId: page.siteId,
            actorUserId: userId,
            action: "SECTION_UPDATED",
            resourceType: "SECTION",
            resourceId: sectionId,
            previousState: existing,
            newState: updated,
            ipAddress: reqMeta?.ip,
            userAgent: reqMeta?.userAgent,
          },
          txRepo.prismaClient
        );
      }

      return updated;
    });

    if (this.cacheInvalidationService && page) {
      const site = await this.repo.findSiteById(tenantId, schoolId, page.siteId);
      if (site && site.subdomain) {
        await this.cacheInvalidationService.invalidatePage(
          page.siteId,
          site.subdomain,
          page.id,
          page.slug,
          page.isHome,
          "SECTION_UPDATED"
        );
      }
    }

    return updated;
  }

  /**
   * Deletes a section block.
   * Permitted under Tier 3 rules (composable configuration blocks).
   */
  async deleteSection(
    tenantId: string,
    schoolId: string,
    sectionId: string,
    userId: string,
    reqMeta?: { ip?: string; userAgent?: string }
  ): Promise<void> {
    const section = await this.getSectionById(tenantId, schoolId, sectionId);
    const page = await this.repo.findPageById(tenantId, schoolId, section.pageId);

    await this.repo.transaction(async (txRepo) => {
      await txRepo.deleteSection(tenantId, schoolId, sectionId);

      if (page) {
        await this.auditService.log(
          {
            tenantId,
            schoolId,
            siteId: page.siteId,
            actorUserId: userId,
            action: "SECTION_DELETED",
            resourceType: "SECTION",
            resourceId: sectionId,
            previousState: section,
            ipAddress: reqMeta?.ip,
            userAgent: reqMeta?.userAgent,
          },
          txRepo.prismaClient
        );
      }
    });

    if (this.cacheInvalidationService && page) {
      const site = await this.repo.findSiteById(tenantId, schoolId, page.siteId);
      if (site && site.subdomain) {
        await this.cacheInvalidationService.invalidatePage(
          page.siteId,
          site.subdomain,
          page.id,
          page.slug,
          page.isHome,
          "SECTION_DELETED"
        );
      }
    }
  }

  /**
   * Reorders section blocks on a page.
   */
  async reorderSections(
    tenantId: string,
    schoolId: string,
    pageId: string,
    dto: ReorderSectionsDto,
    userId: string,
    reqMeta?: { ip?: string; userAgent?: string }
  ): Promise<void> {
    const page = await this.repo.findPageById(tenantId, schoolId, pageId);
    if (!page) {
      throw new NotFoundException(`Website page with ID '${pageId}' not found.`);
    }

    await this.repo.transaction(async (txRepo) => {
      await txRepo.reorderSections(tenantId, schoolId, pageId, dto.sectionOrders);

      await this.auditService.log(
        {
          tenantId,
          schoolId,
          siteId: page.siteId,
          actorUserId: userId,
          action: "SECTION_REORDERED",
          resourceType: "SECTION",
          resourceId: pageId,
          newState: dto.sectionOrders,
          ipAddress: reqMeta?.ip,
          userAgent: reqMeta?.userAgent,
        },
        txRepo.prismaClient
      );
    });

    if (this.cacheInvalidationService && page) {
      const site = await this.repo.findSiteById(tenantId, schoolId, page.siteId);
      if (site && site.subdomain) {
        await this.cacheInvalidationService.invalidatePage(
          page.siteId,
          site.subdomain,
          page.id,
          page.slug,
          page.isHome,
          "SECTION_REORDERED"
        );
      }
    }
  }
}
