import {
  Controller,
  Get,
  Post,
  Put,
  Patch,
  Delete,
  Query,
  Req,
  UseGuards,
  ForbiddenException,
} from "@nestjs/common";
import { JwtAuthGuard } from "../../identity/guards/jwt-auth.guard.js";
import { PortalAccessService } from "../../portal/services/portal-access.service.js";
import { MarketCatalogService } from "../services/market-catalog.service.js";
import { QueryMarketCatalogDto } from "../dto/market.dto.js";

@Controller("api/v1/marketplace/student")
@UseGuards(JwtAuthGuard)
export class MarketStudentController {
  constructor(
    private readonly portalAccessService: PortalAccessService,
    private readonly catalogService: MarketCatalogService
  ) {}

  private getUserId(req: any): string {
    return req.user?.sub || req.user?.id;
  }

  /**
   * Student Marketplace Access:
   * Explicitly disabled until separate school-level policy toggle is approved in a future schema migration.
   */
  @Get("catalog")
  async browseCatalog(@Req() req: any, @Query() query: QueryMarketCatalogDto) {
    throw new ForbiddenException(
      "STUDENT_MARKETPLACE_ACCESS_DISABLED: Student marketplace catalog access is disabled pending school-level policy configuration."
    );
  }

  @Get("categories")
  async listCategories(@Req() req: any, @Query("schoolId") schoolId: string) {
    throw new ForbiddenException(
      "STUDENT_MARKETPLACE_ACCESS_DISABLED: Student marketplace category access is disabled pending school-level policy configuration."
    );
  }

  // -------------------------------------------------------------
  // STRICT WRITE MUTATION DENIAL (STUDENTS CANNOT PURCHASE)
  // -------------------------------------------------------------

  @Post("*")
  denyPostPurchases() {
    throw new ForbiddenException(
      "Student purchasing is strictly prohibited. Marketplace purchases can only be initiated by authorized guardians."
    );
  }

  @Put("*")
  denyPutPurchases() {
    throw new ForbiddenException(
      "Student purchasing is strictly prohibited. Marketplace purchases can only be initiated by authorized guardians."
    );
  }

  @Patch("*")
  denyPatchPurchases() {
    throw new ForbiddenException(
      "Student purchasing is strictly prohibited. Marketplace purchases can only be initiated by authorized guardians."
    );
  }

  @Delete("*")
  denyDeletePurchases() {
    throw new ForbiddenException(
      "Student purchasing is strictly prohibited. Marketplace purchases can only be initiated by authorized guardians."
    );
  }
}
