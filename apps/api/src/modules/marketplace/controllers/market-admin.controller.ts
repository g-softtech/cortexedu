import {
  Controller,
  Get,
  Post,
  Patch,
  Body,
  Param,
  Query,
  Req,
  UseGuards,
  HttpCode,
  HttpStatus,
  ForbiddenException,
} from "@nestjs/common";
import { JwtAuthGuard } from "../../identity/guards/jwt-auth.guard.js";
import { GeneralLedgerService } from "../../finance/services/general-ledger.service.js";
import { MarketCatalogService } from "../services/market-catalog.service.js";
import { MarketInventoryService } from "../services/market-inventory.service.js";
import { MarketOrderService } from "../services/market-order.service.js";
import { MarketFulfillmentService } from "../services/market-fulfillment.service.js";
import {
  CreateCategoryDto,
  UpdateCategoryDto,
  CreateProductDto,
  UpdateProductDto,
  CreateProductVariantDto,
  RestockInventoryDto,
  VerifyPickupPinDto,
  CancelOrderDto,
  QueryMarketCatalogDto,
  QueryMarketOrdersDto,
} from "../dto/market.dto.js";

@Controller("api/v1/marketplace/admin")
@UseGuards(JwtAuthGuard)
export class MarketAdminController {
  constructor(
    private readonly glService: GeneralLedgerService,
    private readonly catalogService: MarketCatalogService,
    private readonly inventoryService: MarketInventoryService,
    private readonly orderService: MarketOrderService,
    private readonly fulfillmentService: MarketFulfillmentService
  ) {}

  private getUserId(req: any): string {
    return req.user?.sub || req.user?.id;
  }

  // -------------------------------------------------------------
  // CATEGORIES
  // -------------------------------------------------------------

  @Post("categories")
  @HttpCode(HttpStatus.CREATED)
  async createCategory(@Req() req: any, @Body() dto: CreateCategoryDto) {
    const auth = await this.glService.authorizeFinanceAccess(this.getUserId(req), dto.schoolId);
    const data = await this.catalogService.createCategory(auth.tenantId, auth.schoolId, dto);
    return { success: true, data };
  }

  @Patch("categories/:id")
  @HttpCode(HttpStatus.OK)
  async updateCategory(
    @Req() req: any,
    @Param("id") id: string,
    @Body() dto: UpdateCategoryDto
  ) {
    const auth = await this.glService.authorizeFinanceAccess(this.getUserId(req), dto.schoolId);
    const data = await this.catalogService.updateCategory(auth.tenantId, auth.schoolId, id, dto);
    return { success: true, data };
  }

  @Get("categories")
  async listCategories(@Req() req: any, @Query("schoolId") schoolId: string) {
    const auth = await this.glService.authorizeFinanceAccess(this.getUserId(req), schoolId);
    const data = await this.catalogService.getCategories(auth.tenantId, auth.schoolId, false);
    return { success: true, data };
  }

  // -------------------------------------------------------------
  // PRODUCTS & VARIANTS
  // -------------------------------------------------------------

  @Post("products")
  @HttpCode(HttpStatus.CREATED)
  async createProduct(@Req() req: any, @Body() dto: CreateProductDto) {
    const auth = await this.glService.authorizeFinanceAccess(this.getUserId(req), dto.schoolId);
    const data = await this.catalogService.createProduct(auth.tenantId, auth.schoolId, dto);
    return { success: true, data };
  }

  @Patch("products/:id")
  @HttpCode(HttpStatus.OK)
  async updateProduct(
    @Req() req: any,
    @Param("id") id: string,
    @Body() dto: UpdateProductDto
  ) {
    const auth = await this.glService.authorizeFinanceAccess(this.getUserId(req), dto.schoolId);
    const data = await this.catalogService.updateProduct(auth.tenantId, auth.schoolId, id, dto);
    return { success: true, data };
  }

  @Post("products/:id/variants")
  @HttpCode(HttpStatus.CREATED)
  async addVariant(
    @Req() req: any,
    @Param("id") id: string,
    @Query("schoolId") schoolId: string,
    @Body() dto: CreateProductVariantDto
  ) {
    const auth = await this.glService.authorizeFinanceAccess(this.getUserId(req), schoolId);
    const data = await this.catalogService.addProductVariant(auth.tenantId, auth.schoolId, id, dto);
    return { success: true, data };
  }

  @Get("products")
  async listProducts(@Req() req: any, @Query() query: QueryMarketCatalogDto) {
    const auth = await this.glService.authorizeFinanceAccess(this.getUserId(req), query.schoolId);
    const data = await this.catalogService.queryCatalog(auth.tenantId, auth.schoolId, query, {
      publishedOnly: false,
    });
    return { success: true, ...data };
  }

  @Get("products/:id")
  async getProduct(
    @Req() req: any,
    @Param("id") id: string,
    @Query("schoolId") schoolId: string
  ) {
    const auth = await this.glService.authorizeFinanceAccess(this.getUserId(req), schoolId);
    const data = await this.catalogService.getProductById(auth.tenantId, auth.schoolId, id);
    return { success: true, data };
  }

  // -------------------------------------------------------------
  // INVENTORY OPERATIONS
  // -------------------------------------------------------------

  @Post("inventory/restock")
  @HttpCode(HttpStatus.OK)
  async restockInventory(@Req() req: any, @Body() dto: RestockInventoryDto) {
    const auth = await this.glService.authorizeFinanceAccess(this.getUserId(req), dto.schoolId);
    const data = await this.inventoryService.restockInventory(auth.tenantId, auth.schoolId, dto);
    return { success: true, data };
  }

  // -------------------------------------------------------------
  // ORDER FULFILLMENT DESK
  // -------------------------------------------------------------

  @Get("orders")
  async listOrders(@Req() req: any, @Query() query: QueryMarketOrdersDto) {
    const auth = await this.glService.authorizeFinanceAccess(this.getUserId(req), query.schoolId);
    const data = await this.orderService.listAdminOrders(auth.tenantId, auth.schoolId, query);
    return { success: true, ...data };
  }

  @Get("orders/:id")
  async getOrder(
    @Req() req: any,
    @Param("id") id: string,
    @Query("schoolId") schoolId: string
  ) {
    const auth = await this.glService.authorizeFinanceAccess(this.getUserId(req), schoolId);
    const data = await this.orderService.getAdminOrderById(auth.tenantId, auth.schoolId, id);
    return { success: true, data };
  }

  @Post("orders/:id/verify-pickup")
  @HttpCode(HttpStatus.OK)
  async verifyPickupAndFulfill(
    @Req() req: any,
    @Param("id") id: string,
    @Body() dto: VerifyPickupPinDto
  ) {
    const auth = await this.glService.authorizeFinanceAccess(this.getUserId(req), dto.schoolId);
    const data = await this.fulfillmentService.verifyPickupAndFulfill(
      auth.userId,
      id,
      dto
    );
    return { success: true, data };
  }

  @Post("orders/:id/cancel")
  @HttpCode(HttpStatus.OK)
  async cancelOrder(
    @Req() req: any,
    @Param("id") id: string,
    @Body() dto: CancelOrderDto
  ) {
    const auth = await this.glService.authorizeFinanceAccess(this.getUserId(req), dto.schoolId);
    const data = await this.orderService.cancelOrder(auth.userId, id, dto);
    return { success: true, data };
  }
}
