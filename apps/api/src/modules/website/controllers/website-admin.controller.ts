/**
 * SchoolOS v2 — Website Admin Controller
 *
 * Provides administrative endpoints for site settings, branding,
 * theme management, subdomain verification, and publication lifecycle.
 */

import {
  Controller,
  Get,
  Put,
  Post,
  Delete,
  Body,
  Query,
  Req,
  UseGuards,
  HttpCode,
  HttpStatus,
  ForbiddenException,
  BadRequestException,
} from "@nestjs/common";
import { JwtAuthGuard } from "../../identity/guards/jwt-auth.guard.js";
import { WebsiteAuthService } from "../services/website-auth.service.js";
import { WebsiteSitesService } from "../services/website-sites.service.js";
import { UpdateSiteSettingsDto, CheckSubdomainDto } from "../dto/site.dto.js";

@Controller("api/v1/website/site")
@UseGuards(JwtAuthGuard)
export class WebsiteAdminController {
  constructor(
    private readonly authService: WebsiteAuthService,
    private readonly sitesService: WebsiteSitesService
  ) {}

  private getUserId(req: any): string {
    return req.user?.sub || req.user?.id;
  }

  private getReqMeta(req: any) {
    return {
      ip: req.ip || req.socket?.remoteAddress,
      userAgent: req.headers?.["user-agent"],
    };
  }

  private extractSchoolId(req: any, querySchoolId?: string, bodySchoolId?: string): string {
    const schoolId =
      querySchoolId ||
      bodySchoolId ||
      req.headers?.["x-school-id"] ||
      req.headers?.["school-id"];

    if (!schoolId) {
      throw new BadRequestException("School identifier (schoolId) is required.");
    }
    return String(schoolId);
  }

  /**
   * GET /api/v1/website/site
   * Retrieves the website configuration for a school, auto-provisioning draft if missing.
   */
  @Get()
  async getSite(@Req() req: any, @Query("schoolId") querySchoolId?: string) {
    const schoolId = this.extractSchoolId(req, querySchoolId);
    const auth = await this.authService.authorizeSchoolAdmin(
      this.getUserId(req),
      schoolId
    );

    const site = await this.sitesService.getOrCreateSite(
      auth.tenantId,
      auth.schoolId,
      "School Website",
      auth.userId
    );

    return {
      success: true,
      data: site,
    };
  }

  /**
   * PUT /api/v1/website/site
   * Updates site settings, branding, theme, or subdomain.
   */
  @Put()
  async updateSite(
    @Req() req: any,
    @Body() dto: UpdateSiteSettingsDto & { schoolId?: string; subdomain?: string },
    @Query("schoolId") querySchoolId?: string
  ) {
    const schoolId = this.extractSchoolId(req, querySchoolId, dto.schoolId);
    const auth = await this.authService.authorizeSchoolAdmin(
      this.getUserId(req),
      schoolId
    );

    const site = await this.sitesService.getOrCreateSite(
      auth.tenantId,
      auth.schoolId,
      "School Website",
      auth.userId
    );

    const updated = await this.sitesService.updateSite(
      auth.tenantId,
      auth.schoolId,
      site.id,
      dto,
      auth.userId,
      this.getReqMeta(req)
    );

    return {
      success: true,
      data: updated,
    };
  }

  /**
   * POST /api/v1/website/site/publish
   * Publishes the website (requires a published Home page).
   */
  @Post("publish")
  @HttpCode(HttpStatus.OK)
  async publishSite(
    @Req() req: any,
    @Body() body: { schoolId?: string; siteId?: string },
    @Query("schoolId") querySchoolId?: string
  ) {
    const schoolId = this.extractSchoolId(req, querySchoolId, body?.schoolId);
    const auth = await this.authService.authorizeSchoolAdmin(
      this.getUserId(req),
      schoolId
    );

    const site = body?.siteId
      ? await this.sitesService.getSiteById(auth.tenantId, auth.schoolId, body.siteId)
      : await this.sitesService.getOrCreateSite(auth.tenantId, auth.schoolId);

    const published = await this.sitesService.publishSite(
      auth.tenantId,
      auth.schoolId,
      site.id,
      auth.userId,
      this.getReqMeta(req)
    );

    return {
      success: true,
      data: published,
    };
  }

  /**
   * POST /api/v1/website/site/unpublish
   * Reverts website to draft status.
   */
  @Post("unpublish")
  @HttpCode(HttpStatus.OK)
  async unpublishSite(
    @Req() req: any,
    @Body() body: { schoolId?: string; siteId?: string },
    @Query("schoolId") querySchoolId?: string
  ) {
    const schoolId = this.extractSchoolId(req, querySchoolId, body?.schoolId);
    const auth = await this.authService.authorizeSchoolAdmin(
      this.getUserId(req),
      schoolId
    );

    const site = body?.siteId
      ? await this.sitesService.getSiteById(auth.tenantId, auth.schoolId, body.siteId)
      : await this.sitesService.getOrCreateSite(auth.tenantId, auth.schoolId);

    const unpublished = await this.sitesService.unpublishSite(
      auth.tenantId,
      auth.schoolId,
      site.id,
      auth.userId,
      this.getReqMeta(req)
    );

    return {
      success: true,
      data: unpublished,
    };
  }

  /**
   * GET /api/v1/website/site/check-subdomain
   * Checks subdomain availability against regex, reserved list, and database uniqueness.
   */
  @Get("check-subdomain")
  async checkSubdomain(
    @Query("subdomain") subdomain: string,
    @Query("siteId") siteId?: string
  ) {
    if (!subdomain) {
      throw new BadRequestException("Query parameter 'subdomain' is required.");
    }

    const result = await this.sitesService.checkSubdomainAvailability(subdomain, siteId);
    return {
      success: true,
      data: result,
    };
  }

  /**
   * DELETE /api/v1/website/site
   * Enforces Tier 2 non-deletable policy: hard deletion is strictly prohibited.
   */
  @Delete()
  deleteSite() {
    throw new ForbiddenException(
      "Website sites are Tier 2 configuration entities and cannot be hard-deleted."
    );
  }
}
