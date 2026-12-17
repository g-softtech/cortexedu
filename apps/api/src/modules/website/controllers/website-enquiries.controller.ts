/**
 * SchoolOS v2 — Website Enquiries Administrative Controller
 *
 * Provides administrative endpoints for viewing, triaging, and converting
 * parent enquiries, and enforces Tier 2 non-deletable entity rules.
 */

import {
  Controller,
  Get,
  Patch,
  Post,
  Delete,
  Body,
  Param,
  Query,
  Req,
  UseGuards,
  ForbiddenException,
  BadRequestException,
} from "@nestjs/common";
import { JwtAuthGuard } from "../../identity/guards/jwt-auth.guard.js";
import { WebsiteAuthService, WebsiteAuthContext } from "../services/website-auth.service.js";
import { WebsiteEnquiriesService } from "../services/website-enquiries.service.js";
import {
  TriageEnquiryDto,
  LinkExistingAdmissionDto,
  WebsiteEnquiryStatusDto,
} from "../dto/enquiry.dto.js";

@Controller("api/v1/website/enquiries")
@UseGuards(JwtAuthGuard)
export class WebsiteEnquiriesController {
  constructor(
    private readonly authService: WebsiteAuthService,
    private readonly enquiriesService: WebsiteEnquiriesService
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
    enquiryId?: string,
    querySiteId?: string,
    querySchoolId?: string
  ): Promise<WebsiteAuthContext> {
    const userId = this.getUserId(req);

    if (enquiryId) {
      return this.authService.resolveResourceContext(userId, enquiryId, "ENQUIRY");
    }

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

    throw new BadRequestException("School identifier (schoolId) or site identifier (siteId) is required.");
  }

  @Get()
  async listEnquiries(
    @Req() req: any,
    @Query("siteId") querySiteId?: string,
    @Query("schoolId") querySchoolId?: string,
    @Query("status") status?: WebsiteEnquiryStatusDto,
    @Query("page") page?: number,
    @Query("limit") limit?: number
  ) {
    const auth = await this.resolveAuth(req, undefined, querySiteId, querySchoolId);
    const siteId = querySiteId || (auth as any).site?.id;
    if (!siteId) {
      throw new BadRequestException("Query parameter 'siteId' is required.");
    }

    const result = await this.enquiriesService.listEnquiries(
      auth.tenantId,
      auth.schoolId,
      siteId,
      { status, page: Number(page) || 1, limit: Number(limit) || 50 }
    );

    return {
      success: true,
      data: result,
    };
  }

  @Get(":id")
  async getEnquiry(
    @Param("id") id: string,
    @Req() req: any
  ) {
    const auth = await this.resolveAuth(req, id);
    const enquiry = await this.enquiriesService.getEnquiryById(
      auth.tenantId,
      auth.schoolId,
      id
    );

    return {
      success: true,
      data: enquiry,
    };
  }

  @Patch(":id/status")
  async triageEnquiry(
    @Param("id") id: string,
    @Body() dto: TriageEnquiryDto,
    @Req() req: any
  ) {
    const auth = await this.resolveAuth(req, id);
    const updated = await this.enquiriesService.triageEnquiry(
      auth.tenantId,
      auth.schoolId,
      id,
      dto,
      auth.userId,
      this.getReqMeta(req)
    );

    return {
      success: true,
      data: updated,
    };
  }

  @Post(":id/convert/link-existing")
  async convertEnquiry(
    @Param("id") id: string,
    @Body() dto: LinkExistingAdmissionDto,
    @Req() req: any
  ) {
    const auth = await this.resolveAuth(req, id);
    const converted = await this.enquiriesService.convertEnquiryLinkExisting(
      auth.tenantId,
      auth.schoolId,
      id,
      dto,
      auth.userId,
      this.getReqMeta(req)
    );

    return {
      success: true,
      data: converted,
    };
  }

  @Delete(":id")
  async deleteEnquiry(): Promise<void> {
    throw new ForbiddenException(
      "Website enquiries cannot be hard deleted. Archive the enquiry instead."
    );
  }
}
