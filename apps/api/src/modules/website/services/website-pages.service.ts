/**
 * SchoolOS v2 — Website Pages Service
 *
 * Implements page creation, hierarchy, slug uniqueness within site,
 * home page exclusivity, display reordering, and Tier 2 status-based archiving.
 */

import {
  Injectable,
  Optional,
  NotFoundException,
  ConflictException,
  BadRequestException,
} from "@nestjs/common";
import {
  WebsitePage,
  WebsitePageStatus,
  WebsiteSection,
} from "@schoolos/database";
import { WebsiteRepository } from "../repositories/website.repository.js";
import { WebsiteAuditService } from "./website-audit.service.js";
import { CacheInvalidationService } from "./cache-invalidation.service.js";
import { CreatePageDto, UpdatePageDto, ReorderPagesDto } from "../dto/page.dto.js";

@Injectable()
export class WebsitePagesService {
  constructor(
    private readonly repo: WebsiteRepository,
    private readonly auditService: WebsiteAuditService,
    @Optional()
    private readonly cacheInvalidationService?: CacheInvalidationService
  ) {}

  /**
   * Lists all pages for a site.
   */
  async listPages(
    tenantId: string,
    schoolId: string,
    siteId: string,
    includeArchived: boolean = false
  ): Promise<WebsitePage[]> {
    return this.repo.findPagesBySite(tenantId, schoolId, siteId, includeArchived);
  }

  /**
   * Retrieves page by ID along with its ordered block sections.
   */
  async getPageById(
    tenantId: string,
    schoolId: string,
    pageId: string
  ): Promise<WebsitePage & { sections: WebsiteSection[] }> {
    const page = await this.repo.findPageById(tenantId, schoolId, pageId);
    if (!page) {
      throw new NotFoundException(`Website page with ID '${pageId}' not found.`);
    }
    return page;
  }

  /**
   * Creates a new page within a site.
   * Enforces site-scoped slug uniqueness and home-page exclusivity.
   */
  async createPage(
    tenantId: string,
    schoolId: string,
    siteId: string,
    dto: CreatePageDto,
    userId: string,
    reqMeta?: { ip?: string; userAgent?: string }
  ): Promise<WebsitePage> {
    const normalizedSlug = dto.slug.toLowerCase().trim();

    // Check slug collision
    const existingSlug = await this.repo.findPageBySlug(
      tenantId,
      schoolId,
      siteId,
      normalizedSlug
    );
    if (existingSlug && existingSlug.status !== WebsitePageStatus.ARCHIVED) {
      throw new ConflictException(
        `A page with slug '${normalizedSlug}' already exists for this website.`
      );
    }

    const page = await this.repo.transaction(async (txRepo) => {
      // If designating as home page, acquire row-level lock on parent site to serialize concurrent designations
      if (dto.isHome) {
        await txRepo.lockSiteForUpdate(tenantId, schoolId, siteId);
      }

      const created = await txRepo.createPage(tenantId, schoolId, siteId, {
        title: dto.title.trim(),
        slug: normalizedSlug,
        isHome: dto.isHome || false,
        status: (dto.status as WebsitePageStatus) || WebsitePageStatus.DRAFT,
        displayOrder: dto.displayOrder ?? 0,
        metaTitle: dto.metaTitle?.trim(),
        metaDescription: dto.metaDescription?.trim(),
        ogImageUrl: dto.ogImageUrl,
      });

      // If marked as home page, clear isHome from any existing page in same transaction
      if (dto.isHome) {
        await txRepo.clearOtherHomePages(tenantId, schoolId, siteId, created.id);
      }

      await this.auditService.log(
        {
          tenantId,
          schoolId,
          siteId,
          actorUserId: userId,
          action: "PAGE_CREATED",
          resourceType: "PAGE",
          resourceId: created.id,
          newState: created,
          ipAddress: reqMeta?.ip,
          userAgent: reqMeta?.userAgent,
        },
        txRepo.prismaClient
      );

      return created;
    });

    if (this.cacheInvalidationService) {
      const site = await this.repo.findSiteById(tenantId, schoolId, siteId);
      if (site && site.subdomain) {
        await this.cacheInvalidationService.invalidatePage(
          siteId,
          site.subdomain,
          page.id,
          page.slug,
          page.isHome,
          "PAGE_CREATED"
        );
      }
    }

    return page;
  }

  /**
   * Updates an existing page.
   */
  async updatePage(
    tenantId: string,
    schoolId: string,
    pageId: string,
    dto: UpdatePageDto,
    userId: string,
    reqMeta?: { ip?: string; userAgent?: string }
  ): Promise<WebsitePage> {
    const existing = await this.getPageById(tenantId, schoolId, pageId);

    // If slug changed, verify uniqueness
    if (dto.slug) {
      const normalizedSlug = dto.slug.toLowerCase().trim();
      if (normalizedSlug !== existing.slug) {
        const slugCollision = await this.repo.findPageBySlug(
          tenantId,
          schoolId,
          existing.siteId,
          normalizedSlug
        );
        if (slugCollision && slugCollision.id !== pageId && slugCollision.status !== WebsitePageStatus.ARCHIVED) {
          throw new ConflictException(
            `A page with slug '${normalizedSlug}' already exists for this website.`
          );
        }
      }
    }

    const isPublishing =
      dto.status === (WebsitePageStatus.PUBLISHED as any) &&
      existing.status !== WebsitePageStatus.PUBLISHED;

    const updated = await this.repo.transaction(async (txRepo) => {
      // If setting or altering home page designation, acquire row-level lock on parent site to serialize concurrent mutations
      if (dto.isHome !== undefined) {
        await txRepo.lockSiteForUpdate(tenantId, schoolId, existing.siteId);
      }

      const updated = await txRepo.updatePage(tenantId, schoolId, pageId, {
        title: dto.title?.trim(),
        slug: dto.slug ? dto.slug.toLowerCase().trim() : undefined,
        isHome: dto.isHome,
        status: dto.status !== undefined ? (dto.status as WebsitePageStatus) : undefined,
        publishedAt: isPublishing ? new Date() : undefined,
        displayOrder: dto.displayOrder,
        metaTitle: dto.metaTitle?.trim(),
        metaDescription: dto.metaDescription?.trim(),
        ogImageUrl: dto.ogImageUrl,
      });

      // If marked as home, clear other home pages
      if (dto.isHome) {
        await txRepo.clearOtherHomePages(
          tenantId,
          schoolId,
          existing.siteId,
          pageId
        );
      }

      await this.auditService.log(
        {
          tenantId,
          schoolId,
          siteId: existing.siteId,
          actorUserId: userId,
          action: isPublishing ? "PAGE_PUBLISHED" : "PAGE_UPDATED",
          resourceType: "PAGE",
          resourceId: pageId,
          previousState: existing,
          newState: updated,
          ipAddress: reqMeta?.ip,
          userAgent: reqMeta?.userAgent,
        },
        txRepo.prismaClient
      );

      return updated;
    });

    if (this.cacheInvalidationService) {
      const site = await this.repo.findSiteById(tenantId, schoolId, existing.siteId);
      if (site && site.subdomain) {
        await this.cacheInvalidationService.invalidatePage(
          existing.siteId,
          site.subdomain,
          pageId,
          updated.slug,
          updated.isHome,
          isPublishing ? "PAGE_PUBLISHED" : "PAGE_UPDATED"
        );
      }
    }

    return updated;
  }

  /**
   * Decommissions a page via status archiving.
   * Adheres to Tier 2 non-deletable policy: hard deletion is strictly forbidden.
   */
  async archivePage(
    tenantId: string,
    schoolId: string,
    pageId: string,
    userId: string,
    reqMeta?: { ip?: string; userAgent?: string }
  ): Promise<WebsitePage> {
    const page = await this.getPageById(tenantId, schoolId, pageId);

    const archived = await this.repo.transaction(async (txRepo) => {
      // If archiving the home page, acquire site lock before checking publication status and unsetting isHome
      if (page.isHome) {
        await txRepo.lockSiteForUpdate(tenantId, schoolId, page.siteId);
        const site = await txRepo.findSiteById(tenantId, schoolId, page.siteId);
        if (site && site.status === "PUBLISHED") {
          throw new BadRequestException(
            "Cannot archive the active Home page of a published website. Please designate another Home page first."
          );
        }
      }

      const archivedPage = await txRepo.updatePage(tenantId, schoolId, pageId, {
        status: WebsitePageStatus.ARCHIVED,
        isHome: false,
      });

      await this.auditService.log(
        {
          tenantId,
          schoolId,
          siteId: page.siteId,
          actorUserId: userId,
          action: "PAGE_ARCHIVED",
          resourceType: "PAGE",
          resourceId: pageId,
          previousState: page,
          newState: archivedPage,
          ipAddress: reqMeta?.ip,
          userAgent: reqMeta?.userAgent,
        },
        txRepo.prismaClient
      );

      return archivedPage;
    });

    if (this.cacheInvalidationService) {
      const site = await this.repo.findSiteById(tenantId, schoolId, page.siteId);
      if (site && site.subdomain) {
        await this.cacheInvalidationService.invalidatePage(
          page.siteId,
          site.subdomain,
          pageId,
          page.slug,
          page.isHome,
          "PAGE_ARCHIVED"
        );
      }
    }

    return archived;
  }

  /**
   * Reorders pages within a site.
   */
  async reorderPages(
    tenantId: string,
    schoolId: string,
    siteId: string,
    dto: ReorderPagesDto,
    userId: string,
    reqMeta?: { ip?: string; userAgent?: string }
  ): Promise<void> {
    await this.repo.transaction(async (txRepo) => {
      await txRepo.reorderPages(tenantId, schoolId, siteId, dto.pageOrders);

      await this.auditService.log(
        {
          tenantId,
          schoolId,
          siteId,
          actorUserId: userId,
          action: "PAGE_REORDERED",
          resourceType: "PAGE",
          resourceId: siteId,
          newState: dto.pageOrders,
          ipAddress: reqMeta?.ip,
          userAgent: reqMeta?.userAgent,
        },
        txRepo.prismaClient
      );
    });

    if (this.cacheInvalidationService) {
      const site = await this.repo.findSiteById(tenantId, schoolId, siteId);
      if (site && site.subdomain) {
        await this.cacheInvalidationService.invalidateSite(
          siteId,
          site.subdomain,
          "PAGES_REORDERED"
        );
      }
    }
  }
}
