/**
 * SchoolOS v2 — Website Builder Repository Layer
 *
 * Implements strict tenant- and school-scoped data access for Website Builder entities.
 * Strictly enforces composite [tenantId, schoolId] filters on all queries,
 * and adheres to Tier 2 non-deletable entity rules (sites and pages).
 */

import { Injectable, Optional } from "@nestjs/common";
import {
  db,
  WebsiteSite,
  WebsitePage,
  WebsiteSection,
  WebsiteNavigationItem,
  WebsiteMediaAsset,
  WebsiteEnquiry,
  WebsitePageStatus,
  WebsiteSiteStatus,
  WebsiteTemplateTheme,
  WebsiteSectionType,
  WebsiteEnquiryStatus,
  EnrollmentStatus,
} from "@schoolos/database";

@Injectable()
export class WebsiteRepository {
  constructor(@Optional() private readonly prisma: any = db) {}

  get prismaClient(): any {
    return this.prisma;
  }

  /**
   * Runs the provided callback inside a transactional repository client.
   * Enables atomic business mutation and audit log recording.
   */
  async transaction<T>(fn: (txRepo: WebsiteRepository) => Promise<T>): Promise<T> {
    if (this.prisma.$transaction) {
      return this.prisma.$transaction(async (tx: any) => {
        const txRepo = new WebsiteRepository(tx);
        return fn(txRepo);
      });
    }
    return fn(this);
  }

  /**
   * Acquires an exclusive row-level lock (FOR UPDATE) on the parent website site record.
   * Serializes concurrent structural mutations (home page exclusivity, navigation tree changes)
   * within the target website to prevent race conditions at READ COMMITTED isolation.
   */
  async lockSiteForUpdate(
    tenantId: string,
    schoolId: string,
    siteId: string
  ): Promise<void> {
    if (this.prisma.$queryRawUnsafe) {
      await this.prisma.$queryRawUnsafe(
        `SELECT "id" FROM "public"."website_sites" WHERE "id" = $1 AND "tenantId" = $2 AND "schoolId" = $3 FOR UPDATE`,
        siteId,
        tenantId,
        schoolId
      );
    }
  }

  // =========================================================================
  // WEBSITE SITE (Tier 2 Entity — 1 Per School)
  // =========================================================================

  async findSiteBySchool(
    tenantId: string,
    schoolId: string
  ): Promise<WebsiteSite | null> {
    return this.prisma.websiteSite.findFirst({
      where: {
        tenantId,
        schoolId,
      },
    });
  }

  async findSiteById(
    tenantId: string,
    schoolId: string,
    siteId: string
  ): Promise<WebsiteSite | null> {
    return this.prisma.websiteSite.findFirst({
      where: {
        id: siteId,
        tenantId,
        schoolId,
      },
    });
  }

  async findSiteBySubdomain(subdomain: string): Promise<WebsiteSite | null> {
    return this.prisma.websiteSite.findUnique({
      where: {
        subdomain: subdomain.toLowerCase().trim(),
      },
    });
  }

  async createSite(
    tenantId: string,
    schoolId: string,
    data: {
      subdomain: string;
      title: string;
      tagline?: string;
      description?: string;
      templateTheme?: WebsiteTemplateTheme;
      status?: WebsiteSiteStatus;
      faviconUrl?: string;
      socialLinks?: Record<string, string>;
      analyticsId?: string;
    }
  ): Promise<WebsiteSite> {
    return this.prisma.websiteSite.create({
      data: {
        tenantId,
        schoolId,
        subdomain: data.subdomain.toLowerCase().trim(),
        title: data.title,
        tagline: data.tagline,
        description: data.description,
        templateTheme: data.templateTheme || WebsiteTemplateTheme.ACADEMY_CLASSIC,
        status: data.status || WebsiteSiteStatus.DRAFT,
        faviconUrl: data.faviconUrl,
        socialLinks: data.socialLinks,
        analyticsId: data.analyticsId,
      },
    });
  }

  async updateSite(
    tenantId: string,
    schoolId: string,
    siteId: string,
    data: Partial<{
      subdomain: string;
      title: string;
      tagline: string;
      description: string;
      templateTheme: WebsiteTemplateTheme;
      themeConfig: any;
      status: WebsiteSiteStatus;
      publishedAt: Date | null;
      faviconUrl: string | null;
      socialLinks: Record<string, string>;
      analyticsId: string;
    }>
  ): Promise<WebsiteSite> {
    return this.prisma.websiteSite.update({
      where: {
        tenantId_schoolId_id: {
          tenantId,
          schoolId,
          id: siteId,
        },
      },
      data: {
        ...data,
        subdomain: data.subdomain ? data.subdomain.toLowerCase().trim() : undefined,
      },
    });
  }

  // =========================================================================
  // WEBSITE PAGE (Tier 2 Entity — Decommissioned via Status ARCHIVED)
  // =========================================================================

  async findPagesBySite(
    tenantId: string,
    schoolId: string,
    siteId: string,
    includeArchived: boolean = false
  ): Promise<WebsitePage[]> {
    return this.prisma.websitePage.findMany({
      where: {
        tenantId,
        schoolId,
        siteId,
        ...(includeArchived ? {} : { status: { not: WebsitePageStatus.ARCHIVED } }),
      },
      orderBy: {
        displayOrder: "asc",
      },
    });
  }

  async findPageById(
    tenantId: string,
    schoolId: string,
    pageId: string
  ): Promise<(WebsitePage & { sections: WebsiteSection[] }) | null> {
    return this.prisma.websitePage.findFirst({
      where: {
        id: pageId,
        tenantId,
        schoolId,
      },
      include: {
        sections: {
          orderBy: {
            displayOrder: "asc",
          },
        },
      },
    });
  }

  async findPageBySlug(
    tenantId: string,
    schoolId: string,
    siteId: string,
    slug: string
  ): Promise<WebsitePage | null> {
    return this.prisma.websitePage.findUnique({
      where: {
        tenantId_schoolId_siteId_slug: {
          tenantId,
          schoolId,
          siteId,
          slug: slug.toLowerCase().trim(),
        },
      },
    });
  }

  async findHomePage(
    tenantId: string,
    schoolId: string,
    siteId: string
  ): Promise<WebsitePage | null> {
    return this.prisma.websitePage.findFirst({
      where: {
        tenantId,
        schoolId,
        siteId,
        isHome: true,
        status: { not: WebsitePageStatus.ARCHIVED },
      },
    });
  }

  async createPage(
    tenantId: string,
    schoolId: string,
    siteId: string,
    data: {
      title: string;
      slug: string;
      isHome?: boolean;
      status?: WebsitePageStatus;
      displayOrder?: number;
      metaTitle?: string;
      metaDescription?: string;
      ogImageUrl?: string;
    }
  ): Promise<WebsitePage> {
    return this.prisma.websitePage.create({
      data: {
        tenantId,
        schoolId,
        siteId,
        title: data.title,
        slug: data.slug.toLowerCase().trim(),
        isHome: data.isHome || false,
        status: data.status || WebsitePageStatus.DRAFT,
        displayOrder: data.displayOrder ?? 0,
        metaTitle: data.metaTitle,
        metaDescription: data.metaDescription,
        ogImageUrl: data.ogImageUrl,
      },
    });
  }

  async updatePage(
    tenantId: string,
    schoolId: string,
    pageId: string,
    data: Partial<{
      title: string;
      slug: string;
      isHome: boolean;
      status: WebsitePageStatus;
      publishedAt: Date | null;
      displayOrder: number;
      metaTitle: string;
      metaDescription: string;
      ogImageUrl: string;
    }>
  ): Promise<WebsitePage> {
    return this.prisma.websitePage.update({
      where: {
        tenantId_schoolId_id: {
          tenantId,
          schoolId,
          id: pageId,
        },
      },
      data: {
        ...data,
        slug: data.slug ? data.slug.toLowerCase().trim() : undefined,
      },
    });
  }

  async clearOtherHomePages(
    tenantId: string,
    schoolId: string,
    siteId: string,
    exceptPageId: string
  ): Promise<void> {
    await this.prisma.websitePage.updateMany({
      where: {
        tenantId,
        schoolId,
        siteId,
        isHome: true,
        id: { not: exceptPageId },
      },
      data: {
        isHome: false,
      },
    });
  }

  async reorderPages(
    tenantId: string,
    schoolId: string,
    siteId: string,
    pageOrders: { id: string; displayOrder: number }[]
  ): Promise<void> {
    const ops = pageOrders.map((po) =>
      this.prisma.websitePage.updateMany({
        where: {
          id: po.id,
          tenantId,
          schoolId,
          siteId,
        },
        data: {
          displayOrder: po.displayOrder,
        },
      })
    );
    if (this.prisma.$transaction) {
      await this.prisma.$transaction(ops);
    } else {
      await Promise.all(ops);
    }
  }

  // =========================================================================
  // WEBSITE SECTION (Tier 3 Entity — Full DML Composable Blocks)
  // =========================================================================

  async findSectionsByPage(
    tenantId: string,
    schoolId: string,
    pageId: string
  ): Promise<WebsiteSection[]> {
    return this.prisma.websiteSection.findMany({
      where: {
        tenantId,
        schoolId,
        pageId,
      },
      orderBy: {
        displayOrder: "asc",
      },
    });
  }

  async findSectionById(
    tenantId: string,
    schoolId: string,
    sectionId: string
  ): Promise<WebsiteSection | null> {
    return this.prisma.websiteSection.findFirst({
      where: {
        id: sectionId,
        tenantId,
        schoolId,
      },
    });
  }

  async createSection(
    tenantId: string,
    schoolId: string,
    pageId: string,
    data: {
      type: WebsiteSectionType | string;
      title?: string;
      displayOrder?: number;
      isVisible?: boolean;
      content: Record<string, any>;
      styles?: Record<string, any>;
    }
  ): Promise<WebsiteSection> {
    const canonicalToPrisma: Record<string, WebsiteSectionType> = {
      HERO: WebsiteSectionType.HERO_BANNER,
      FEATURES: WebsiteSectionType.FEATURES_GRID,
      TEXT_MEDIA: WebsiteSectionType.ABOUT_INTRO,
      IMAGE_GALLERY: WebsiteSectionType.PHOTO_GALLERY,
      CTA_BANNER: WebsiteSectionType.ADMISSIONS_CTA,
      FAQ: WebsiteSectionType.FAQ_ACCORDION,
      TESTIMONIALS: WebsiteSectionType.TESTIMONIALS,
      CONTACT_INFO: WebsiteSectionType.CONTACT_LOCATION,
      STATS_COUNTER: WebsiteSectionType.STATS_COUNTER,
      STAFF_TEAM: WebsiteSectionType.STAFF_GRID,
      FEE_TABLE: WebsiteSectionType.ACADEMICS_SHOWCASE,
      NEWS_FEED: WebsiteSectionType.RICH_TEXT,
    };

    const persistedType: WebsiteSectionType =
      canonicalToPrisma[data.type] ??
      (data.type as WebsiteSectionType);

    return this.prisma.websiteSection.create({
      data: {
        tenantId,
        schoolId,
        pageId,
        type: persistedType,
        title: data.title,
        displayOrder: data.displayOrder ?? 0,
        isVisible: data.isVisible !== false,
        content: data.content,
        styles: data.styles,
      },
    });
  }

  async updateSection(
    tenantId: string,
    schoolId: string,
    sectionId: string,
    data: Partial<{
      title: string;
      displayOrder: number;
      isVisible: boolean;
      content: Record<string, any>;
      styles: Record<string, any>;
    }>
  ): Promise<WebsiteSection> {
    return this.prisma.websiteSection.update({
      where: {
        tenantId_schoolId_id: {
          tenantId,
          schoolId,
          id: sectionId,
        },
      },
      data,
    });
  }

  async deleteSection(
    tenantId: string,
    schoolId: string,
    sectionId: string
  ): Promise<void> {
    await this.prisma.websiteSection.delete({
      where: {
        tenantId_schoolId_id: {
          tenantId,
          schoolId,
          id: sectionId,
        },
      },
    });
  }

  async reorderSections(
    tenantId: string,
    schoolId: string,
    pageId: string,
    sectionOrders: { id: string; displayOrder: number }[]
  ): Promise<void> {
    const ops = sectionOrders.map((so) =>
      this.prisma.websiteSection.updateMany({
        where: {
          id: so.id,
          tenantId,
          schoolId,
          pageId,
        },
        data: {
          displayOrder: so.displayOrder,
        },
      })
    );
    if (this.prisma.$transaction) {
      await this.prisma.$transaction(ops);
    } else {
      await Promise.all(ops);
    }
  }

  // =========================================================================
  // WEBSITE NAVIGATION ITEM (Tier 3 Entity — Full DML Menu Hierarchy)
  // =========================================================================

  async findNavigationItemsBySite(
    tenantId: string,
    schoolId: string,
    siteId: string,
    location?: string
  ): Promise<WebsiteNavigationItem[]> {
    return this.prisma.websiteNavigationItem.findMany({
      where: {
        tenantId,
        schoolId,
        siteId,
        ...(location && location !== "BOTH"
          ? { location: { in: [location, "BOTH"] } }
          : {}),
      },
      orderBy: {
        displayOrder: "asc",
      },
    });
  }

  async findNavigationItemById(
    tenantId: string,
    schoolId: string,
    itemId: string
  ): Promise<WebsiteNavigationItem | null> {
    return this.prisma.websiteNavigationItem.findFirst({
      where: {
        id: itemId,
        tenantId,
        schoolId,
      },
    });
  }

  async createNavigationItem(
    tenantId: string,
    schoolId: string,
    siteId: string,
    data: {
      label: string;
      url: string;
      target?: string;
      location?: string;
      displayOrder?: number;
      parentItemId?: string | null;
    }
  ): Promise<WebsiteNavigationItem> {
    return this.prisma.websiteNavigationItem.create({
      data: {
        tenantId,
        schoolId,
        siteId,
        label: data.label,
        url: data.url,
        target: data.target || "_self",
        location: data.location || "HEADER",
        displayOrder: data.displayOrder ?? 0,
        parentItemId: data.parentItemId || null,
      },
    });
  }

  async updateNavigationItem(
    tenantId: string,
    schoolId: string,
    itemId: string,
    data: Partial<{
      label: string;
      url: string;
      target: string;
      location: string;
      displayOrder: number;
      parentItemId: string | null;
    }>
  ): Promise<WebsiteNavigationItem> {
    return this.prisma.websiteNavigationItem.update({
      where: {
        tenantId_schoolId_id: {
          tenantId,
          schoolId,
          id: itemId,
        },
      },
      data,
    });
  }

  async deleteNavigationItem(
    tenantId: string,
    schoolId: string,
    itemId: string
  ): Promise<void> {
    await this.prisma.websiteNavigationItem.delete({
      where: {
        tenantId_schoolId_id: {
          tenantId,
          schoolId,
          id: itemId,
        },
      },
    });
  }

  async reorderNavigationItems(
    tenantId: string,
    schoolId: string,
    siteId: string,
    itemOrders: { id: string; displayOrder: number }[]
  ): Promise<void> {
    const ops = itemOrders.map((io) =>
      this.prisma.websiteNavigationItem.updateMany({
        where: {
          id: io.id,
          tenantId,
          schoolId,
          siteId,
        },
        data: {
          displayOrder: io.displayOrder,
        },
      })
    );
    if (this.prisma.$transaction) {
      await this.prisma.$transaction(ops);
    } else {
      await Promise.all(ops);
    }
  }

  // =========================================================================
  // WEBSITE MEDIA ASSET (Tier 3 Entity — Composable Media Library)
  // =========================================================================

  async findMediaAssetById(
    tenantId: string,
    schoolId: string,
    assetId: string
  ): Promise<WebsiteMediaAsset | null> {
    return this.prisma.websiteMediaAsset.findFirst({
      where: {
        id: assetId,
        tenantId,
        schoolId,
      },
    });
  }

  async findMediaAssetByStorageKey(
    tenantId: string,
    schoolId: string,
    storageKey: string
  ): Promise<WebsiteMediaAsset | null> {
    return this.prisma.websiteMediaAsset.findFirst({
      where: {
        storageKey,
        tenantId,
        schoolId,
      },
    });
  }

  async findMediaAssetsBySite(
    tenantId: string,
    schoolId: string,
    siteId: string,
    options?: {
      mimeType?: string;
      search?: string;
      limit?: number;
      offset?: number;
    }
  ): Promise<{ assets: WebsiteMediaAsset[]; total: number }> {
    const where: any = {
      tenantId,
      schoolId,
      siteId,
    };

    if (options?.mimeType) {
      where.mimeType = options.mimeType;
    }

    if (options?.search) {
      where.originalFileName = {
        contains: options.search,
        mode: "insensitive",
      };
    }

    const [assets, total] = await Promise.all([
      this.prisma.websiteMediaAsset.findMany({
        where,
        orderBy: {
          createdAt: "desc",
        },
        take: options?.limit ?? 50,
        skip: options?.offset ?? 0,
      }),
      this.prisma.websiteMediaAsset.count({ where }),
    ]);

    return { assets, total };
  }

  async createMediaAsset(
    tenantId: string,
    schoolId: string,
    siteId: string,
    data: {
      id?: string;
      originalFileName: string;
      storedFileName: string;
      storageKey: string;
      storageDriver?: string;
      mimeType: string;
      fileSizeBytes: number;
      width?: number;
      height?: number;
      altText?: string;
      caption?: string;
    }
  ): Promise<WebsiteMediaAsset> {
    return this.prisma.websiteMediaAsset.create({
      data: {
        ...(data.id ? { id: data.id } : {}),
        tenantId,
        schoolId,
        siteId,
        originalFileName: data.originalFileName,
        storedFileName: data.storedFileName,
        storageKey: data.storageKey,
        storageDriver: data.storageDriver || "R2",
        mimeType: data.mimeType,
        fileSizeBytes: data.fileSizeBytes,
        width: data.width,
        height: data.height,
        altText: data.altText,
        caption: data.caption,
      },
    });
  }

  async updateMediaAsset(
    tenantId: string,
    schoolId: string,
    assetId: string,
    data: Partial<{
      altText: string;
      caption: string;
    }>
  ): Promise<WebsiteMediaAsset> {
    return this.prisma.websiteMediaAsset.update({
      where: {
        tenantId_schoolId_id: {
          tenantId,
          schoolId,
          id: assetId,
        },
      },
      data,
    });
  }

  async deleteMediaAsset(
    tenantId: string,
    schoolId: string,
    assetId: string
  ): Promise<void> {
    await this.prisma.websiteMediaAsset.delete({
      where: {
        tenantId_schoolId_id: {
          tenantId,
          schoolId,
          id: assetId,
        },
      },
    });
  }

  /**
   * Acquires a row-level lock FOR SHARE on a media asset.
   * Executed when sections attach or update references to this asset,
   * guaranteeing that a concurrent deletion (FOR UPDATE) is blocked until the reference commits.
   */
  async lockMediaAssetForShare(
    tenantId: string,
    schoolId: string,
    assetId: string
  ): Promise<void> {
    if (this.prisma.$queryRawUnsafe) {
      await this.prisma.$queryRawUnsafe(
        `SELECT "id" FROM "public"."website_media_assets" WHERE "id" = $1 AND "tenantId" = $2 AND "schoolId" = $3 FOR SHARE`,
        assetId,
        tenantId,
        schoolId
      );
    }
  }

  /**
   * Acquires an exclusive row-level lock FOR UPDATE on a media asset.
   * Executed prior to asset deletion, ensuring any concurrent section update
   * attaching this asset is serialized before active references are evaluated.
   */
  async lockMediaAssetForUpdate(
    tenantId: string,
    schoolId: string,
    assetId: string
  ): Promise<void> {
    if (this.prisma.$queryRawUnsafe) {
      await this.prisma.$queryRawUnsafe(
        `SELECT "id" FROM "public"."website_media_assets" WHERE "id" = $1 AND "tenantId" = $2 AND "schoolId" = $3 FOR UPDATE`,
        assetId,
        tenantId,
        schoolId
      );
    }
  }

  /**
   * Finds all sections within the tenant/school referencing a given assetId in their content.
   */
  async findSectionsReferencingAsset(
    tenantId: string,
    schoolId: string,
    assetId: string
  ): Promise<WebsiteSection[]> {
    if (this.prisma.$queryRawUnsafe) {
      return this.prisma.$queryRawUnsafe(
        `SELECT * FROM "public"."website_sections" WHERE "tenantId" = $1 AND "schoolId" = $2 AND "content"::text LIKE '%' || $3 || '%'`,
        tenantId,
        schoolId,
        assetId
      );
    }
    const all = await this.prisma.websiteSection.findMany({
      where: { tenantId, schoolId },
    });
    return all.filter((s: any) => JSON.stringify(s.content).includes(assetId));
  }

  // =========================================================================
  // PUBLIC WEBSITE DELIVERY (Published-Only Query Projections)
  // =========================================================================

  async findPublishedSiteBySubdomain(subdomain: string): Promise<WebsiteSite | null> {
    return this.prisma.websiteSite.findFirst({
      where: {
        subdomain: subdomain.toLowerCase().trim(),
        status: WebsiteSiteStatus.PUBLISHED,
      },
    });
  }

  async findPublishedSiteById(siteId: string): Promise<WebsiteSite | null> {
    return this.prisma.websiteSite.findFirst({
      where: {
        id: siteId,
        status: WebsiteSiteStatus.PUBLISHED,
      },
    });
  }

  async findPublishedPageBySlug(
    siteId: string,
    slug: string
  ): Promise<WebsitePage | null> {
    return this.prisma.websitePage.findFirst({
      where: {
        siteId,
        slug: slug.toLowerCase().trim(),
        status: WebsitePageStatus.PUBLISHED,
      },
    });
  }

  async findPublishedHomePage(siteId: string): Promise<WebsitePage | null> {
    return this.prisma.websitePage.findFirst({
      where: {
        siteId,
        isHome: true,
        status: WebsitePageStatus.PUBLISHED,
      },
    });
  }

  async findPublishedSectionsByPage(
    siteId: string,
    pageId: string
  ): Promise<WebsiteSection[]> {
    return this.prisma.websiteSection.findMany({
      where: {
        pageId,
        isVisible: true,
      },
      orderBy: {
        displayOrder: "asc",
      },
    });
  }

  async findPublishedNavigationItems(
    siteId: string,
    location?: string
  ): Promise<WebsiteNavigationItem[]> {
    return this.prisma.websiteNavigationItem.findMany({
      where: {
        siteId,
        ...(location ? { location } : {}),
      },
      orderBy: {
        displayOrder: "asc",
      },
    });
  }

  async findSchoolBranding(
    tenantId: string,
    schoolId: string
  ): Promise<{ name: string; logoUrl?: string; settings?: any } | null> {
    if (this.prisma.school) {
      const school = await this.prisma.school.findFirst({
        where: { id: schoolId, tenantId },
        select: {
          name: true,
          branding: {
            select: {
              logoUrl: true,
              primaryColor: true,
              secondaryColor: true,
              accentColor: true,
              motto: true,
            },
          },
        },
      });
      if (!school) return null;
      return {
        name: school.name,
        logoUrl: school.branding?.logoUrl || undefined,
        settings: school.branding || undefined,
      };
    }
    return null;
  }

  async upsertSchoolBranding(
    tenantId: string,
    schoolId: string,
    data: {
      logoUrl?: string | null;
      primaryColor?: string;
      secondaryColor?: string;
      accentColor?: string;
    }
  ): Promise<any> {
    if (!this.prisma.schoolBranding) {
      return null;
    }

    const updateData: Record<string, any> = {};
    if (data.logoUrl !== undefined) updateData.logoUrl = data.logoUrl;
    if (data.primaryColor !== undefined) updateData.primaryColor = data.primaryColor;
    if (data.secondaryColor !== undefined) updateData.secondaryColor = data.secondaryColor;
    if (data.accentColor !== undefined) updateData.accentColor = data.accentColor;

    const existing = await this.prisma.schoolBranding.findFirst({
      where: { schoolId },
    });

    if (existing) {
      if (Object.keys(updateData).length === 0) return existing;
      return this.prisma.schoolBranding.update({
        where: { id: existing.id },
        data: updateData,
      });
    }

    return this.prisma.schoolBranding.create({
      data: {
        tenantId,
        schoolId,
        ...updateData,
      },
    });
  }

  // =============================================================
  // STAGE 3E: WEBSITE ENQUIRIES & ADMISSIONS CONVERSION
  // =============================================================

  /**
   * Creates a new public website enquiry record.
   */
  async createEnquiry(
    tenantId: string,
    schoolId: string,
    siteId: string,
    data: {
      enquiryType?: string;
      senderName: string;
      senderEmail: string;
      senderPhone?: string;
      childName?: string;
      childAge?: number;
      targetGrade?: string;
      message: string;
      ipAddress?: string;
      userAgent?: string;
    }
  ): Promise<WebsiteEnquiry> {
    return this.prisma.websiteEnquiry.create({
      data: {
        tenantId,
        schoolId,
        siteId,
        enquiryType: data.enquiryType || "ADMISSIONS",
        senderName: data.senderName,
        senderEmail: data.senderEmail,
        senderPhone: data.senderPhone || null,
        childName: data.childName || null,
        childAge: data.childAge ?? null,
        targetGrade: data.targetGrade || null,
        message: data.message,
        status: WebsiteEnquiryStatus.NEW,
        ipAddress: data.ipAddress || null,
        userAgent: data.userAgent || null,
      },
    });
  }

  /**
   * Finds a website enquiry by ID scoped to tenant and school.
   */
  async findEnquiryById(
    tenantId: string,
    schoolId: string,
    enquiryId: string
  ): Promise<WebsiteEnquiry | null> {
    return this.prisma.websiteEnquiry.findFirst({
      where: {
        id: enquiryId,
        tenantId,
        schoolId,
      },
    });
  }

  /**
   * Retrieves enquiries for a site with pagination and optional status filter.
   */
  async findEnquiriesBySite(
    tenantId: string,
    schoolId: string,
    siteId: string,
    options?: {
      status?: WebsiteEnquiryStatus;
      skip?: number;
      take?: number;
    }
  ): Promise<WebsiteEnquiry[]> {
    return this.prisma.websiteEnquiry.findMany({
      where: {
        siteId,
        tenantId,
        schoolId,
        ...(options?.status ? { status: options.status } : {}),
      },
      orderBy: {
        createdAt: "desc",
      },
      skip: options?.skip ?? 0,
      take: options?.take ?? 50,
    });
  }

  /**
   * Counts total enquiries for a site with optional status filter.
   */
  async countEnquiriesBySite(
    tenantId: string,
    schoolId: string,
    siteId: string,
    status?: WebsiteEnquiryStatus
  ): Promise<number> {
    return this.prisma.websiteEnquiry.count({
      where: {
        siteId,
        tenantId,
        schoolId,
        ...(status ? { status } : {}),
      },
    });
  }

  /**
   * Acquires row-level exclusive lock on enquiry for conversion.
   */
  async lockEnquiryForUpdate(
    tenantId: string,
    schoolId: string,
    enquiryId: string
  ): Promise<void> {
    if (this.prisma.$queryRawUnsafe) {
      await this.prisma.$queryRawUnsafe(
        `SELECT id, status FROM website_enquiries WHERE "tenantId" = $1 AND "schoolId" = $2 AND id = $3 FOR UPDATE`,
        tenantId,
        schoolId,
        enquiryId
      );
    }
  }

  /**
   * Updates enquiry triage status and appends admin notes.
   */
  async updateEnquiryStatus(
    tenantId: string,
    schoolId: string,
    enquiryId: string,
    status: WebsiteEnquiryStatus,
    adminNotes?: string
  ): Promise<WebsiteEnquiry> {
    return this.prisma.websiteEnquiry.update({
      where: {
        tenantId_schoolId_id: {
          tenantId,
          schoolId,
          id: enquiryId,
        },
      },
      data: {
        status,
        ...(adminNotes ? { adminNotes } : {}),
      },
    });
  }

  /**
   * Converts an enquiry by linking an existing student and active enrollment.
   * Adheres strictly to CK_website_enquiries_conversion_pair and CK_website_enquiries_converted_status.
   */
  async convertEnquiry(
    tenantId: string,
    schoolId: string,
    enquiryId: string,
    studentId: string,
    enrollmentId: string,
    adminNotes?: string
  ): Promise<WebsiteEnquiry> {
    return this.prisma.websiteEnquiry.update({
      where: {
        tenantId_schoolId_id: {
          tenantId,
          schoolId,
          id: enquiryId,
        },
      },
      data: {
        status: WebsiteEnquiryStatus.CONVERTED,
        convertedStudentId: studentId,
        convertedEnrollmentId: enrollmentId,
        ...(adminNotes ? { adminNotes } : {}),
      },
    });
  }

  /**
   * Validates that a student and an active enrollment exist within the tenant and school.
   */
  async findStudentWithActiveEnrollment(
    tenantId: string,
    schoolId: string,
    studentId: string,
    enrollmentId: string
  ): Promise<{ student: any; enrollment: any } | null> {
    if (this.prisma.studentEnrollment) {
      const enrollment = await this.prisma.studentEnrollment.findFirst({
        where: {
          id: enrollmentId,
          studentId,
          tenantId,
          schoolId,
          status: EnrollmentStatus.ACTIVE,
        },
        include: {
          student: true,
        },
      });

      if (enrollment && enrollment.student) {
        return {
          student: enrollment.student,
          enrollment,
        };
      }
    }
    return null;
  }
}
