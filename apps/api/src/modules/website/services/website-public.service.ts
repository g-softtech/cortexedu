/**
 * SchoolOS v2 — Website Public Delivery Service
 *
 * Implements high-performance, published-only public payload delivery,
 * domain & subdomain resolution, media asset URL resolution,
 * and strict data sanitization (zero draft/hidden data leakage).
 */

import { Injectable, Inject, NotFoundException } from "@nestjs/common";
import { WebsiteSite, WebsitePage, WebsiteSection, WebsiteNavigationItem, WebsiteSiteStatus } from "@schoolos/database";
import { WebsiteRepository } from "../repositories/website.repository.js";
import { IStorageProvider } from "../interfaces/storage.provider.interface.js";
import { STORAGE_PROVIDER_TOKEN, RESERVED_SUBDOMAINS } from "../constants/website.constants.js";

export interface PublicNavigationNode extends WebsiteNavigationItem {
  children: PublicNavigationNode[];
}

export interface PublicSitePayload {
  site: {
    id: string;
    subdomain: string;
    title: string;
    tagline?: string | null;
    description?: string | null;
    templateTheme: string;
    themeConfig?: any;
    faviconUrl?: string | null;
    socialLinks?: any;
    analyticsId?: string | null;
    publishedAt?: Date | null;
    school?: {
      name: string;
      logoUrl?: string;
      settings?: any;
    } | null;
  };
  homePage: {
    id: string;
    title: string;
    slug: string;
    metaTitle?: string | null;
    metaDescription?: string | null;
    ogImageUrl?: string | null;
    publishedAt?: Date | null;
    sections: Array<{
      id: string;
      type: string;
      title?: string | null;
      displayOrder: number;
      content: any;
      styles?: any;
    }>;
  };
  navigation: {
    header: PublicNavigationNode[];
    footer: PublicNavigationNode[];
  };
}

export interface PublicPagePayload {
  siteId: string;
  subdomain: string;
  page: {
    id: string;
    title: string;
    slug: string;
    isHome: boolean;
    metaTitle?: string | null;
    metaDescription?: string | null;
    ogImageUrl?: string | null;
    publishedAt?: Date | null;
    sections: Array<{
      id: string;
      type: string;
      title?: string | null;
      displayOrder: number;
      content: any;
      styles?: any;
    }>;
  };
}

@Injectable()
export class WebsitePublicService {
  constructor(
    private readonly repo: WebsiteRepository,
    @Inject(STORAGE_PROVIDER_TOKEN)
    private readonly storageProvider: IStorageProvider
  ) {}

  /**
   * Resolves subdomain from query parameters, Host headers, or school slug fallbacks.
   * Canonical public routing:
   * 1. Subdomain: `<slug>.schoolos.site` -> `slug`
   * 2. Path: `/schools/[slug]` -> `slug`
   */
  extractSubdomain(
    identifierOrDomain?: string | {
      domain?: string;
      subdomain?: string;
      schoolSlug?: string;
      host?: string;
    },
    domain?: string,
    schoolSlug?: string
  ): string | null {
    const sanitize = (candidate: string): string | null => {
      const clean = candidate.toLowerCase().trim();
      if (RESERVED_SUBDOMAINS.has(clean)) {
        return null;
      }
      return clean;
    };

    if (typeof identifierOrDomain === "string") {
      const cleanHost = identifierOrDomain.toLowerCase().trim().split(":")[0];
      const parts = cleanHost.split(".");
      if (
        parts.length >= 3 &&
        (parts.slice(1).join(".") === "schoolos.site" || parts[parts.length - 1] === "localhost")
      ) {
        return sanitize(parts[0]);
      }
      if (parts.length === 2 && parts[1] === "localhost") {
        return sanitize(parts[0]);
      }
      if (parts.length === 1 && !parts[0].includes("/") && !parts[0].includes(".")) {
        return sanitize(parts[0]);
      }
      return null;
    }

    const identifier = identifierOrDomain || {};
    if (identifier.subdomain && identifier.subdomain.trim()) {
      return sanitize(identifier.subdomain);
    }
    if (identifier.schoolSlug && identifier.schoolSlug.trim()) {
      return sanitize(identifier.schoolSlug);
    }
    if (schoolSlug && schoolSlug.trim()) {
      return sanitize(schoolSlug);
    }
    const dom = identifier.domain || identifier.host || domain;
    if (dom && dom.trim()) {
      return this.extractSubdomain(dom);
    }
    return null;
  }

  /**
   * Resolves published website configuration and published home page payload.
   * Strictly filters out draft sites and pages (throws 404).
   */
  async resolveSite(identifier: {
    domain?: string;
    subdomain?: string;
    schoolSlug?: string;
    host?: string;
  }): Promise<PublicSitePayload> {
    const candidateSubdomain = this.extractSubdomain(identifier);
    if (!candidateSubdomain) {
      throw new NotFoundException("Unable to resolve school subdomain or identifier from request.");
    }

    // 1. Query published site by subdomain (Strict published-only filter)
    const site = await this.repo.findPublishedSiteBySubdomain(candidateSubdomain);
    if (!site || site.status !== WebsiteSiteStatus.PUBLISHED) {
      throw new NotFoundException(`Published website for '${candidateSubdomain}' not found.`);
    }

    // 2. Query published home page (isHome = true AND status = 'PUBLISHED')
    const homePage = await this.repo.findPublishedHomePage(site.id);
    if (!homePage || homePage.status !== "PUBLISHED") {
      throw new NotFoundException("No published Home page found for this website.");
    }

    // 3. Query published sections for home page (isVisible = true)
    const rawSections = await this.repo.findPublishedSectionsByPage(site.id, homePage.id);
    const resolvedSections = await Promise.all(
      rawSections.map(async (sec) => ({
        id: sec.id,
        type: sec.type,
        title: sec.title,
        displayOrder: sec.displayOrder,
        content: await this.resolveMediaInContent(sec.tenantId, sec.schoolId, sec.content),
        styles: sec.styles,
      }))
    );

    // 4. Query published navigation items and build trees
    const navItems = await this.repo.findPublishedNavigationItems(site.id);
    const headerTree = this.buildNavigationTree(navItems.filter((i) => i.location === "HEADER" || i.location === "BOTH"));
    const footerTree = this.buildNavigationTree(navItems.filter((i) => i.location === "FOOTER" || i.location === "BOTH"));

    // 5. Query school branding
    const schoolBranding = await this.repo.findSchoolBranding(site.tenantId, site.schoolId);

    return {
      site: {
        id: site.id,
        subdomain: site.subdomain,
        title: site.title,
        tagline: site.tagline,
        description: site.description,
        templateTheme: site.templateTheme,
        themeConfig: (site as any).themeConfig ?? null,
        faviconUrl: site.faviconUrl,
        socialLinks: site.socialLinks,
        analyticsId: site.analyticsId,
        publishedAt: site.publishedAt,
        school: schoolBranding,
      },
      homePage: {
        id: homePage.id,
        title: homePage.title,
        slug: homePage.slug,
        metaTitle: homePage.metaTitle,
        metaDescription: homePage.metaDescription,
        ogImageUrl: homePage.ogImageUrl,
        publishedAt: homePage.publishedAt,
        sections: resolvedSections,
      },
      navigation: {
        header: headerTree,
        footer: footerTree,
      },
    };
  }

  /**
   * Resolves a published page by slug within a published site.
   * Guarantees zero draft leakage: draft and archived pages return 404.
   */
  async resolvePage(
    siteIdentifier: {
      siteId?: string;
      subdomain?: string;
      schoolSlug?: string;
      domain?: string;
      host?: string;
    },
    slug?: string
  ): Promise<PublicPagePayload> {
    // 1. Resolve published site
    let site: WebsiteSite | null = null;
    if (siteIdentifier.siteId) {
      site = await this.repo.findPublishedSiteById(siteIdentifier.siteId);
    } else {
      const candidateSubdomain = this.extractSubdomain(siteIdentifier);
      if (candidateSubdomain) {
        site = await this.repo.findPublishedSiteBySubdomain(candidateSubdomain);
      }
    }

    if (!site || site.status !== WebsiteSiteStatus.PUBLISHED) {
      throw new NotFoundException("Published website not found.");
    }

    // 2. Query published page (home page if slug omitted or 'home')
    let page: WebsitePage | null = null;
    if (!slug || slug === "home") {
      page = await this.repo.findPublishedHomePage(site.id);
      if (!page || page.status !== "PUBLISHED") {
        throw new NotFoundException("No published Home page found for this website.");
      }
    } else {
      const cleanSlug = slug.toLowerCase().trim();
      page = await this.repo.findPublishedPageBySlug(site.id, cleanSlug);
      if (!page || page.status !== "PUBLISHED") {
        throw new NotFoundException(`Published page '${cleanSlug}' not found.`);
      }
    }

    // 3. Query published sections (isVisible = true)
    const rawSections = await this.repo.findPublishedSectionsByPage(site.id, page.id);
    const resolvedSections = await Promise.all(
      rawSections.map(async (sec) => ({
        id: sec.id,
        type: sec.type,
        title: sec.title,
        displayOrder: sec.displayOrder,
        content: await this.resolveMediaInContent(sec.tenantId, sec.schoolId, sec.content),
        styles: sec.styles,
      }))
    );

    return {
      siteId: site.id,
      subdomain: site.subdomain,
      page: {
        id: page.id,
        title: page.title,
        slug: page.slug,
        isHome: page.isHome,
        metaTitle: page.metaTitle,
        metaDescription: page.metaDescription,
        ogImageUrl: page.ogImageUrl,
        publishedAt: page.publishedAt,
        sections: resolvedSections,
      },
    };
  }

  /**
   * Resolves the navigation menu tree for a published site.
   */
  async resolveMenu(
    siteIdentifier: {
      siteId?: string;
      subdomain?: string;
      schoolSlug?: string;
      domain?: string;
      host?: string;
    },
    location?: string
  ): Promise<{ siteId: string; items: PublicNavigationNode[] }> {
    let site: WebsiteSite | null = null;
    if (siteIdentifier.siteId) {
      site = await this.repo.findPublishedSiteById(siteIdentifier.siteId);
    } else {
      const candidateSubdomain = this.extractSubdomain(siteIdentifier);
      if (candidateSubdomain) {
        site = await this.repo.findPublishedSiteBySubdomain(candidateSubdomain);
      }
    }

    if (!site || site.status !== WebsiteSiteStatus.PUBLISHED) {
      throw new NotFoundException("Published website not found.");
    }

    const items = await this.repo.findPublishedNavigationItems(site.id, location);
    const tree = this.buildNavigationTree(items);

    return {
      siteId: site.id,
      items: tree,
    };
  }

  /**
   * Traverses section content JSONB and resolves media references ({ assetId: string })
   * to authoritative public CDN access URLs via the injected storage provider.
   */
  private async resolveMediaInContent(
    tenantId: string,
    schoolId: string,
    content: any
  ): Promise<any> {
    if (!content || typeof content !== "object") {
      return content;
    }

    if (Array.isArray(content)) {
      return Promise.all(
        content.map((item) => this.resolveMediaInContent(tenantId, schoolId, item))
      );
    }

    // Check if this object is an AuthoritativeMediaRef
    if (typeof content.assetId === "string" && content.assetId.trim()) {
      const asset = await this.repo.findMediaAssetById(tenantId, schoolId, content.assetId.trim());
      if (asset) {
        const publicUrl = await this.storageProvider.getPublicUrl(asset.storageKey);
        return {
          ...content,
          url: publicUrl,
          storedFileName: asset.storedFileName,
          mimeType: asset.mimeType,
          fileSizeBytes: asset.fileSizeBytes,
          width: asset.width,
          height: asset.height,
        };
      }
    }

    const result: Record<string, any> = {};
    for (const [key, value] of Object.entries(content)) {
      result[key] = await this.resolveMediaInContent(tenantId, schoolId, value);
    }
    return result;
  }

  /**
   * Builds a sorted hierarchical menu tree from flat navigation items.
   */
  private buildNavigationTree(items: WebsiteNavigationItem[]): PublicNavigationNode[] {
    const itemMap = new Map<string, PublicNavigationNode>();
    const roots: PublicNavigationNode[] = [];

    for (const item of items) {
      itemMap.set(item.id, { ...item, children: [] });
    }

    for (const item of items) {
      const node = itemMap.get(item.id)!;
      if (item.parentItemId && itemMap.has(item.parentItemId)) {
        itemMap.get(item.parentItemId)!.children.push(node);
      } else {
        roots.push(node);
      }
    }

    roots.sort((a, b) => a.displayOrder - b.displayOrder);
    for (const node of itemMap.values()) {
      node.children.sort((a, b) => a.displayOrder - b.displayOrder);
    }

    return roots;
  }
}
