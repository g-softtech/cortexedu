/**
 * SchoolOS v2 — Website Navigation Controller
 *
 * Provides administrative endpoints for navigation menu items,
 * hierarchical tree generation, reordering, and circular reference detection.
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
  BadRequestException,
} from "@nestjs/common";
import { JwtAuthGuard } from "../../identity/guards/jwt-auth.guard.js";
import { WebsiteAuthService, WebsiteAuthContext } from "../services/website-auth.service.js";
import { WebsiteNavigationService } from "../services/website-navigation.service.js";
import {
  CreateNavigationItemDto,
  UpdateNavigationItemDto,
  ReorderNavigationDto,
} from "../dto/navigation.dto.js";

@Controller("api/v1/website/navigation")
@UseGuards(JwtAuthGuard)
export class WebsiteNavigationController {
  constructor(
    private readonly authService: WebsiteAuthService,
    private readonly navigationService: WebsiteNavigationService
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
    itemId?: string,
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

    if (itemId) {
      return this.authService.resolveResourceContext(userId, itemId, "NAVIGATION");
    }

    throw new BadRequestException("School identifier (schoolId) or site identifier (siteId) is required.");
  }

  /**
   * GET /api/v1/website/navigation
   * Retrieves navigation menu tree for a site.
   */
  @Get()
  async getMenu(
    @Req() req: any,
    @Query("siteId") siteId: string,
    @Query("schoolId") querySchoolId?: string,
    @Query("location") location?: string
  ) {
    if (!siteId) {
      throw new BadRequestException("Query parameter 'siteId' is required.");
    }

    const auth = await this.resolveAuth(req, undefined, siteId, querySchoolId);
    const menu = await this.navigationService.getMenu(
      auth.tenantId,
      auth.schoolId,
      siteId,
      location
    );

    return {
      success: true,
      data: menu,
    };
  }

  /**
   * POST /api/v1/website/navigation
   * Creates a new navigation item.
   */
  @Post()
  @HttpCode(HttpStatus.CREATED)
  async createItem(
    @Req() req: any,
    @Body() dto: CreateNavigationItemDto & { siteId?: string },
    @Query("siteId") querySiteId?: string,
    @Query("schoolId") querySchoolId?: string
  ) {
    const siteId = dto.siteId || querySiteId;
    if (!siteId) {
      throw new BadRequestException("Parameter 'siteId' is required.");
    }

    const auth = await this.resolveAuth(req, undefined, siteId, querySchoolId);
    const item = await this.navigationService.createItem(
      auth.tenantId,
      auth.schoolId,
      siteId,
      dto,
      auth.userId,
      this.getReqMeta(req)
    );

    return {
      success: true,
      data: item,
    };
  }

  /**
   * GET /api/v1/website/navigation/:id
   * Retrieves a single navigation item.
   */
  @Get(":id")
  async getItem(
    @Req() req: any,
    @Param("id") itemId: string,
    @Query("schoolId") querySchoolId?: string,
    @Query("siteId") querySiteId?: string
  ) {
    const auth = await this.resolveAuth(req, itemId, querySiteId, querySchoolId);
    const item = await this.navigationService.getItemById(
      auth.tenantId,
      auth.schoolId,
      itemId
    );

    return {
      success: true,
      data: item,
    };
  }

  /**
   * PUT /api/v1/website/navigation/:id
   * Updates an existing navigation item.
   */
  @Put(":id")
  async updateItem(
    @Req() req: any,
    @Param("id") itemId: string,
    @Body() dto: UpdateNavigationItemDto,
    @Query("schoolId") querySchoolId?: string,
    @Query("siteId") querySiteId?: string
  ) {
    const auth = await this.resolveAuth(req, itemId, querySiteId, querySchoolId);
    const updated = await this.navigationService.updateItem(
      auth.tenantId,
      auth.schoolId,
      itemId,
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
   * DELETE /api/v1/website/navigation/:id
   * Deletes a navigation item (Tier 3 full DML).
   */
  @Delete(":id")
  @HttpCode(HttpStatus.OK)
  async deleteItem(
    @Req() req: any,
    @Param("id") itemId: string,
    @Query("schoolId") querySchoolId?: string,
    @Query("siteId") querySiteId?: string
  ) {
    const auth = await this.resolveAuth(req, itemId, querySiteId, querySchoolId);
    await this.navigationService.deleteItem(
      auth.tenantId,
      auth.schoolId,
      itemId,
      auth.userId,
      this.getReqMeta(req)
    );

    return {
      success: true,
      message: "Navigation item deleted successfully.",
    };
  }

  /**
   * POST /api/v1/website/navigation/reorder
   * Reorders navigation items.
   */
  @Post("reorder")
  @HttpCode(HttpStatus.OK)
  async reorderItems(
    @Req() req: any,
    @Body() dto: ReorderNavigationDto & { siteId: string },
    @Query("schoolId") querySchoolId?: string
  ) {
    if (!dto.siteId) {
      throw new BadRequestException("Property 'siteId' is required.");
    }

    const auth = await this.resolveAuth(req, undefined, dto.siteId, querySchoolId);
    await this.navigationService.reorderItems(
      auth.tenantId,
      auth.schoolId,
      dto.siteId,
      dto,
      auth.userId,
      this.getReqMeta(req)
    );

    return {
      success: true,
      message: "Navigation items reordered successfully.",
    };
  }
}
