/**
 * SchoolOS v2 — Website Public Controller
 *
 * Provides unauthenticated public delivery endpoints for published website configurations,
 * home page payloads, individual published pages, and public navigation menus.
 *
 * Enforces strict published-only projections: draft sites, draft pages,
 * hidden sections, and unconfirmed assets are completely excluded at the database level.
 */

import {
  Controller,
  Get,
  Post,
  Body,
  Req,
  Query,
  Headers,
  Res,
  HttpStatus,
  BadRequestException,
  Optional,
} from "@nestjs/common";
import { WebsitePublicService } from "../services/website-public.service.js";
import { WebsiteEnquiriesService } from "../services/website-enquiries.service.js";
import { WebsiteRateLimiterService } from "../services/website-rate-limiter.service.js";
import { SubmitEnquiryDto } from "../dto/enquiry.dto.js";

@Controller("api/v1/public/website")
export class WebsitePublicController {
  constructor(
    private readonly publicService: WebsitePublicService,
    @Optional() private readonly enquiriesService?: WebsiteEnquiriesService,
    @Optional() private readonly rateLimiter?: WebsiteRateLimiterService
  ) {}

  /**
   * Sets standard edge-caching headers on public responses.
   */
  private setCacheHeaders(res: any) {
    if (res && typeof res.setHeader === "function") {
      res.setHeader(
        "Cache-Control",
        "public, s-maxage=60, stale-while-revalidate=300"
      );
    }
  }

  /**
   * GET /api/v1/public/website/resolve
   * Resolves published website configuration, branding, and home page payload
   * via subdomain (`<slug>.schoolos.site`), path (`/schools/[slug]`), or Host header.
   */
  @Get("resolve")
  async resolveSite(
    @Query("subdomain") querySubdomain?: string,
    @Query("schoolSlug") querySchoolSlug?: string,
    @Query("domain") queryDomain?: string,
    @Headers("host") hostHeader?: string,
    @Res({ passthrough: true }) res?: any
  ) {
    const domain = queryDomain || hostHeader;
    const result = await this.publicService.resolveSite({
      subdomain: querySubdomain,
      schoolSlug: querySchoolSlug,
      domain,
    });

    this.setCacheHeaders(res);
    return {
      success: true,
      data: result,
    };
  }

  /**
   * GET /api/v1/public/website/page
   * Resolves a published page by slug within a published site (or home page if slug is omitted).
   * Guarantees zero draft leakage: draft and archived pages return 404.
   */
  @Get("page")
  async resolvePage(
    @Query("slug") slug?: string,
    @Query("subdomain") subdomain?: string,
    @Query("schoolSlug") schoolSlug?: string,
    @Query("domain") domain?: string,
    @Query("siteId") siteId?: string,
    @Headers("host") hostHeader?: string,
    @Res({ passthrough: true }) res?: any
  ) {
    const candidateDomain = domain || hostHeader;
    const result = await this.publicService.resolvePage(
      { siteId, subdomain, schoolSlug, domain: candidateDomain },
      slug
    );

    this.setCacheHeaders(res);
    return {
      success: true,
      data: result,
    };
  }

  /**
   * GET /api/v1/public/website/menu
   * Resolves public navigation hierarchy tree for a published site.
   */
  @Get("menu")
  async resolveMenu(
    @Query("subdomain") subdomain?: string,
    @Query("schoolSlug") schoolSlug?: string,
    @Query("domain") domain?: string,
    @Query("siteId") siteId?: string,
    @Query("location") location?: string,
    @Headers("host") hostHeader?: string,
    @Res({ passthrough: true }) res?: any
  ) {
    const candidateDomain = domain || hostHeader;
    const result = await this.publicService.resolveMenu(
      { siteId, subdomain, schoolSlug, domain: candidateDomain },
      location
    );

    this.setCacheHeaders(res);
    return {
      success: true,
      data: result.items,
    };
  }

  /**
   * POST /api/v1/public/website/enquiries
   * Ingests a public parent enquiry with trusted proxy rate limiting and honeypot bot trap.
   */
  @Post("enquiries")
  async submitEnquiry(
    @Body() dto: SubmitEnquiryDto,
    @Req() req: any
  ) {
    if (!this.enquiriesService || !this.rateLimiter) {
      throw new BadRequestException("Enquiry ingestion service is not configured.");
    }

    const clientIp = this.rateLimiter.extractClientIp(req);
    const userAgent = req?.headers?.["user-agent"];

    return this.enquiriesService.submitPublicEnquiry(dto, clientIp, userAgent);
  }
}
