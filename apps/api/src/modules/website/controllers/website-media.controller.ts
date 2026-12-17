/**
 * SchoolOS v2 — Website Media Controller
 *
 * Provides administrative endpoints for direct-to-cloud presigned upload generation,
 * server-side verification and confirmation, metadata retrieval, display updates,
 * and reference-safe deletion.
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
import {
  WebsiteAuthService,
  WebsiteAuthContext,
} from "../services/website-auth.service.js";
import { WebsiteMediaService } from "../services/website-media.service.js";
import {
  PresignMediaUploadDto,
  ConfirmMediaUploadDto,
  UpdateMediaAssetDto,
  ListMediaAssetsQueryDto,
} from "../dto/media.dto.js";

@Controller("api/v1/website/media")
@UseGuards(JwtAuthGuard)
export class WebsiteMediaController {
  constructor(
    private readonly authService: WebsiteAuthService,
    private readonly mediaService: WebsiteMediaService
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
    assetId?: string,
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

    if (assetId) {
      return this.authService.resolveResourceContext(userId, assetId, "MEDIA");
    }

    throw new BadRequestException(
      "School identifier (schoolId) or site identifier (siteId) is required."
    );
  }

  /**
   * POST /api/v1/website/media/presign
   * Generates a direct presigned upload URL (15-min TTL) with strict tenant/school storage key.
   */
  @Post("presign")
  @HttpCode(HttpStatus.OK)
  async presign(
    @Req() req: any,
    @Body() dto: PresignMediaUploadDto,
    @Query("schoolId") querySchoolId?: string
  ) {
    if (!dto.siteId) {
      throw new BadRequestException("Property 'siteId' is required.");
    }

    const auth = await this.resolveAuth(req, undefined, dto.siteId, querySchoolId);
    const result = await this.mediaService.presignUpload(
      auth.tenantId,
      auth.schoolId,
      dto.siteId,
      dto,
      auth.userId,
      this.getReqMeta(req)
    );

    return {
      success: true,
      data: result,
    };
  }

  /**
   * POST /api/v1/website/media/confirm
   * Verifies uploaded binary via HeadObject and byte-range magic bytes, size limits,
   * purges corrupted/SVG uploads, and persists valid media asset record.
   */
  @Post("confirm")
  @HttpCode(HttpStatus.CREATED)
  async confirm(
    @Req() req: any,
    @Body() dto: ConfirmMediaUploadDto,
    @Query("schoolId") querySchoolId?: string
  ) {
    if (!dto.siteId) {
      throw new BadRequestException("Property 'siteId' is required.");
    }

    const auth = await this.resolveAuth(req, undefined, dto.siteId, querySchoolId);
    const asset = await this.mediaService.confirmUpload(
      auth.tenantId,
      auth.schoolId,
      dto.siteId,
      dto,
      auth.userId,
      this.getReqMeta(req)
    );

    return {
      success: true,
      data: asset,
    };
  }

  /**
   * GET /api/v1/website/media
   * Lists media assets for a site with resolved public URLs.
   */
  @Get()
  async list(
    @Req() req: any,
    @Query() query: ListMediaAssetsQueryDto,
    @Query("schoolId") querySchoolId?: string
  ) {
    if (!query.siteId) {
      throw new BadRequestException("Query parameter 'siteId' is required.");
    }

    const auth = await this.resolveAuth(req, undefined, query.siteId, querySchoolId);
    const result = await this.mediaService.listAssets(
      auth.tenantId,
      auth.schoolId,
      query.siteId,
      query
    );

    return {
      success: true,
      data: result.items,
      pagination: {
        total: result.total,
        limit: result.limit,
        offset: result.offset,
      },
    };
  }

  /**
   * GET /api/v1/website/media/:id
   * Retrieves a single media asset by ID with resolved public URL.
   */
  @Get(":id")
  async getById(
    @Req() req: any,
    @Param("id") assetId: string,
    @Query("siteId") querySiteId?: string,
    @Query("schoolId") querySchoolId?: string
  ) {
    const auth = await this.resolveAuth(req, assetId, querySiteId, querySchoolId);
    const asset = await this.mediaService.getAssetById(
      auth.tenantId,
      auth.schoolId,
      assetId
    );

    return {
      success: true,
      data: asset,
    };
  }

  /**
   * PUT /api/v1/website/media/:id
   * Updates metadata for an existing media asset (altText, caption).
   */
  @Put(":id")
  async update(
    @Req() req: any,
    @Param("id") assetId: string,
    @Body() dto: UpdateMediaAssetDto,
    @Query("siteId") querySiteId?: string,
    @Query("schoolId") querySchoolId?: string
  ) {
    const auth = await this.resolveAuth(req, assetId, querySiteId, querySchoolId);
    const updated = await this.mediaService.updateAsset(
      auth.tenantId,
      auth.schoolId,
      assetId,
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
   * DELETE /api/v1/website/media/:id
   * Deletes a media asset with referential safety.
   * Rejects deletion with 409 Conflict if actively referenced by any section block.
   */
  @Delete(":id")
  @HttpCode(HttpStatus.OK)
  async delete(
    @Req() req: any,
    @Param("id") assetId: string,
    @Query("siteId") querySiteId?: string,
    @Query("schoolId") querySchoolId?: string
  ) {
    const auth = await this.resolveAuth(req, assetId, querySiteId, querySchoolId);
    await this.mediaService.deleteAsset(
      auth.tenantId,
      auth.schoolId,
      assetId,
      auth.userId,
      this.getReqMeta(req)
    );

    return {
      success: true,
      message: "Media asset deleted successfully.",
    };
  }
}
