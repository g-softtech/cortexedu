/**
 * SchoolOS v2 — Website Pages & Sections Controller
 *
 * Provides administrative endpoints for page hierarchy, slug management,
 * publication status, display reordering, and composable section blocks.
 */

import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Body,
  Param,
  Query,
  Req,
  UseGuards,
  HttpCode,
  HttpStatus,
  ForbiddenException,
  BadRequestException,
} from "@nestjs/common";
import { JwtAuthGuard } from "../../identity/guards/jwt-auth.guard.js";
import { WebsiteAuthService, WebsiteAuthContext } from "../services/website-auth.service.js";
import { WebsitePagesService } from "../services/website-pages.service.js";
import { WebsiteSectionsService } from "../services/website-sections.service.js";
import { CreatePageDto, UpdatePageDto, ReorderPagesDto } from "../dto/page.dto.js";
import { CreateSectionDto, UpdateSectionDto, ReorderSectionsDto } from "../dto/section.dto.js";

@Controller("api/v1/website/pages")
@UseGuards(JwtAuthGuard)
export class WebsitePagesController {
  constructor(
    private readonly authService: WebsiteAuthService,
    private readonly pagesService: WebsitePagesService,
    private readonly sectionsService: WebsiteSectionsService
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

  private async resolveAuth(
    req: any,
    pageId?: string,
    querySiteId?: string,
    querySchoolId?: string
  ): Promise<WebsiteAuthContext> {
    const userId = this.getUserId(req);
    const siteId =
      querySiteId ||
      req.headers?.["x-site-id"] ||
      req.headers?.["site-id"];

    if (siteId) {
      return this.authService.authorizeSiteAdmin(userId, siteId);
    }

    const schoolId =
      querySchoolId ||
      req.headers?.["x-school-id"] ||
      req.headers?.["school-id"] ||
      req.user?.schoolId;

    if (schoolId) {
      return this.authService.authorizeSchoolAdmin(userId, schoolId);
    }

    if (pageId) {
      return this.authService.resolveResourceContext(userId, pageId, "PAGE");
    }

    throw new BadRequestException("School identifier (schoolId) or site identifier (siteId) is required.");
  }

  // =========================================================================
  // PAGE MANAGEMENT ENDPOINTS
  // =========================================================================

  /**
   * GET /api/v1/website/pages
   * Lists all pages for a given site.
   */
  @Get()
  async listPages(
    @Req() req: any,
    @Query("siteId") siteId: string,
    @Query("schoolId") querySchoolId?: string,
    @Query("includeArchived") includeArchived?: string
  ) {
    if (!siteId) {
      throw new BadRequestException("Query parameter 'siteId' is required.");
    }

    const auth = await this.resolveAuth(req, undefined, siteId, querySchoolId);
    const pages = await this.pagesService.listPages(
      auth.tenantId,
      auth.schoolId,
      siteId,
      includeArchived === "true"
    );

    return {
      success: true,
      data: pages,
    };
  }

  /**
   * POST /api/v1/website/pages
   * Creates a new page within a site.
   */
  @Post()
  @HttpCode(HttpStatus.CREATED)
  async createPage(
    @Req() req: any,
    @Body() dto: CreatePageDto & { siteId?: string },
    @Query("siteId") querySiteId?: string,
    @Query("schoolId") querySchoolId?: string
  ) {
    const siteId = dto.siteId || querySiteId;
    if (!siteId) {
      throw new BadRequestException("Parameter 'siteId' is required.");
    }

    const auth = await this.resolveAuth(req, undefined, siteId, querySchoolId);
    const page = await this.pagesService.createPage(
      auth.tenantId,
      auth.schoolId,
      siteId,
      dto,
      auth.userId,
      this.getReqMeta(req)
    );

    return {
      success: true,
      data: page,
    };
  }

  /**
   * GET /api/v1/website/pages/:id
   * Retrieves a page with its ordered sections.
   */
  @Get(":id")
  async getPage(
    @Req() req: any,
    @Param("id") pageId: string,
    @Query("schoolId") querySchoolId?: string,
    @Query("siteId") querySiteId?: string
  ) {
    const auth = await this.resolveAuth(req, pageId, querySiteId, querySchoolId);
    const page = await this.pagesService.getPageById(
      auth.tenantId,
      auth.schoolId,
      pageId
    );

    return {
      success: true,
      data: page,
    };
  }

  /**
   * PUT /api/v1/website/pages/:id
   * Updates an existing page.
   */
  @Put(":id")
  async updatePage(
    @Req() req: any,
    @Param("id") pageId: string,
    @Body() dto: UpdatePageDto,
    @Query("schoolId") querySchoolId?: string,
    @Query("siteId") querySiteId?: string
  ) {
    const auth = await this.resolveAuth(req, pageId, querySiteId, querySchoolId);
    const updated = await this.pagesService.updatePage(
      auth.tenantId,
      auth.schoolId,
      pageId,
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
   * POST /api/v1/website/pages/:id/archive
   * Decommissions a page via status archiving.
   */
  @Post(":id/archive")
  @HttpCode(HttpStatus.OK)
  async archivePage(
    @Req() req: any,
    @Param("id") pageId: string,
    @Query("schoolId") querySchoolId?: string,
    @Query("siteId") querySiteId?: string
  ) {
    const auth = await this.resolveAuth(req, pageId, querySiteId, querySchoolId);
    const archived = await this.pagesService.archivePage(
      auth.tenantId,
      auth.schoolId,
      pageId,
      auth.userId,
      this.getReqMeta(req)
    );

    return {
      success: true,
      data: archived,
    };
  }

  /**
   * DELETE /api/v1/website/pages/:id
   * Rejects hard deletion of Tier 2 page entity.
   */
  @Delete(":id")
  deletePage() {
    throw new ForbiddenException(
      "Pages are Tier 2 entities and cannot be hard-deleted. Use POST /api/v1/website/pages/:id/archive to decommission a page."
    );
  }

  /**
   * POST /api/v1/website/pages/reorder
   * Reorders pages within a site.
   */
  @Post("reorder")
  @HttpCode(HttpStatus.OK)
  async reorderPages(
    @Req() req: any,
    @Body() dto: ReorderPagesDto & { siteId: string },
    @Query("schoolId") querySchoolId?: string
  ) {
    if (!dto.siteId) {
      throw new BadRequestException("Property 'siteId' is required.");
    }

    const auth = await this.resolveAuth(req, undefined, dto.siteId, querySchoolId);
    await this.pagesService.reorderPages(
      auth.tenantId,
      auth.schoolId,
      dto.siteId,
      dto,
      auth.userId,
      this.getReqMeta(req)
    );

    return {
      success: true,
      message: "Pages reordered successfully.",
    };
  }

  // =========================================================================
  // SUBORDINATE SECTION BLOCK ENDPOINTS
  // =========================================================================

  /**
   * GET /api/v1/website/pages/:pageId/sections
   * Lists all sections for a page.
   */
  @Get(":pageId/sections")
  async listSections(
    @Req() req: any,
    @Param("pageId") pageId: string,
    @Query("schoolId") querySchoolId?: string,
    @Query("siteId") querySiteId?: string
  ) {
    const auth = await this.resolveAuth(req, pageId, querySiteId, querySchoolId);
    const sections = await this.sectionsService.listSections(
      auth.tenantId,
      auth.schoolId,
      pageId
    );

    return {
      success: true,
      data: sections,
    };
  }

  /**
   * POST /api/v1/website/pages/:pageId/sections
   * Creates a new section block on a page.
   */
  @Post(":pageId/sections")
  @HttpCode(HttpStatus.CREATED)
  async createSection(
    @Req() req: any,
    @Param("pageId") pageId: string,
    @Body() dto: CreateSectionDto,
    @Query("schoolId") querySchoolId?: string,
    @Query("siteId") querySiteId?: string
  ) {
    const auth = await this.resolveAuth(req, pageId, querySiteId, querySchoolId);
    const section = await this.sectionsService.createSection(
      auth.tenantId,
      auth.schoolId,
      pageId,
      dto,
      auth.userId,
      this.getReqMeta(req)
    );

    return {
      success: true,
      data: section,
    };
  }

  /**
   * GET /api/v1/website/pages/:pageId/sections/:sectionId
   * Retrieves a single section block.
   */
  @Get(":pageId/sections/:sectionId")
  async getSection(
    @Req() req: any,
    @Param("pageId") pageId: string,
    @Param("sectionId") sectionId: string,
    @Query("schoolId") querySchoolId?: string,
    @Query("siteId") querySiteId?: string
  ) {
    const auth = await this.resolveAuth(req, pageId, querySiteId, querySchoolId);
    const section = await this.sectionsService.getSectionById(
      auth.tenantId,
      auth.schoolId,
      sectionId
    );

    return {
      success: true,
      data: section,
    };
  }

  /**
   * PUT /api/v1/website/pages/:pageId/sections/:sectionId
   * Updates an existing section block.
   */
  @Put(":pageId/sections/:sectionId")
  async updateSection(
    @Req() req: any,
    @Param("pageId") pageId: string,
    @Param("sectionId") sectionId: string,
    @Body() dto: UpdateSectionDto,
    @Query("schoolId") querySchoolId?: string,
    @Query("siteId") querySiteId?: string
  ) {
    const auth = await this.resolveAuth(req, pageId, querySiteId, querySchoolId);
    const updated = await this.sectionsService.updateSection(
      auth.tenantId,
      auth.schoolId,
      sectionId,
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
   * DELETE /api/v1/website/pages/:pageId/sections/:sectionId
   * Deletes a section block (Tier 3 full DML).
   */
  @Delete(":pageId/sections/:sectionId")
  @HttpCode(HttpStatus.OK)
  async deleteSection(
    @Req() req: any,
    @Param("pageId") pageId: string,
    @Param("sectionId") sectionId: string,
    @Query("schoolId") querySchoolId?: string,
    @Query("siteId") querySiteId?: string
  ) {
    const auth = await this.resolveAuth(req, pageId, querySiteId, querySchoolId);
    await this.sectionsService.deleteSection(
      auth.tenantId,
      auth.schoolId,
      sectionId,
      auth.userId,
      this.getReqMeta(req)
    );

    return {
      success: true,
      message: "Section deleted successfully.",
    };
  }

  /**
   * POST /api/v1/website/pages/:pageId/sections/reorder
   * Reorders section blocks on a page.
   */
  @Post(":pageId/sections/reorder")
  @HttpCode(HttpStatus.OK)
  async reorderSections(
    @Req() req: any,
    @Param("pageId") pageId: string,
    @Body() dto: ReorderSectionsDto,
    @Query("schoolId") querySchoolId?: string,
    @Query("siteId") querySiteId?: string
  ) {
    const auth = await this.resolveAuth(req, pageId, querySiteId, querySchoolId);
    await this.sectionsService.reorderSections(
      auth.tenantId,
      auth.schoolId,
      pageId,
      dto,
      auth.userId,
      this.getReqMeta(req)
    );

    return {
      success: true,
      message: "Sections reordered successfully.",
    };
  }
}
