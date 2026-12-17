import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Query,
  Req,
  UseGuards,
  HttpCode,
  HttpStatus,
  ForbiddenException,
  NotFoundException,
} from "@nestjs/common";
import { db } from "@schoolos/database";
import { JwtAuthGuard } from "../../identity/guards/jwt-auth.guard.js";
import { GuardianFinanceService } from "../../finance/services/guardian-finance.service.js";
import { MarketCatalogService } from "../services/market-catalog.service.js";
import { MarketCheckoutService } from "../services/market-checkout.service.js";
import { MarketOrderService } from "../services/market-order.service.js";
import { MarketFulfillmentService } from "../services/market-fulfillment.service.js";
import {
  CheckoutOrderDto,
  CheckoutItemDto,
  QueryMarketCatalogDto,
  QueryMarketOrdersDto,
  CancelOrderDto,
} from "../dto/market.dto.js";

@Controller("api/v1/marketplace/guardian")
@UseGuards(JwtAuthGuard)
export class MarketGuardianController {
  constructor(
    private readonly guardianFinanceService: GuardianFinanceService,
    private readonly catalogService: MarketCatalogService,
    private readonly checkoutService: MarketCheckoutService,
    private readonly orderService: MarketOrderService,
    private readonly fulfillmentService: MarketFulfillmentService
  ) {}

  private getUserId(req: any): string {
    return req.user?.sub || req.user?.id;
  }

  @Get("catalog")
  async browseCatalog(@Req() req: any, @Query() query: QueryMarketCatalogDto) {
    const auth = await this.guardianFinanceService.authorizeGuardian(
      this.getUserId(req),
      query.schoolId
    );

    const data = await this.catalogService.queryCatalog(
      auth.tenantId,
      auth.schoolId,
      query,
      {
        publishedOnly: true,
        targetClassId: query.classId,
      }
    );
    return { success: true, ...data };
  }

  @Get("catalog/:id")
  async getCatalogProduct(
    @Req() req: any,
    @Param("id") id: string,
    @Query("schoolId") schoolId: string
  ) {
    const auth = await this.guardianFinanceService.authorizeGuardian(
      this.getUserId(req),
      schoolId
    );
    const data = await this.catalogService.getProductById(auth.tenantId, auth.schoolId, id);
    return { success: true, data };
  }

  @Get("categories")
  async listCategories(@Req() req: any, @Query("schoolId") schoolId: string) {
    const auth = await this.guardianFinanceService.authorizeGuardian(
      this.getUserId(req),
      schoolId
    );
    const data = await this.catalogService.getCategories(auth.tenantId, auth.schoolId, true);
    return { success: true, data };
  }

  @Post("cart/validate")
  @HttpCode(HttpStatus.OK)
  async validateCart(
    @Req() req: any,
    @Query("schoolId") schoolId: string,
    @Body("items") items: CheckoutItemDto[]
  ) {
    const auth = await this.guardianFinanceService.authorizeGuardian(
      this.getUserId(req),
      schoolId
    );
    const data = await this.checkoutService.validateCart(
      auth.tenantId,
      auth.schoolId,
      auth.userId,
      items
    );
    return { success: true, data };
  }

  @Post("checkout")
  @HttpCode(HttpStatus.CREATED)
  async checkout(@Req() req: any, @Body() dto: CheckoutOrderDto) {
    const auth = await this.guardianFinanceService.authorizeGuardian(
      this.getUserId(req),
      dto.schoolId
    );
    const data = await this.checkoutService.checkoutOrder(
      auth.tenantId,
      auth.userId,
      dto
    );
    return { success: true, data };
  }

  @Get("orders")
  async listOrders(@Req() req: any, @Query() query: QueryMarketOrdersDto) {
    const auth = await this.guardianFinanceService.authorizeGuardian(
      this.getUserId(req),
      query.schoolId
    );
    const data = await this.orderService.listGuardianOrders(
      auth.tenantId,
      auth.schoolId,
      auth.userId,
      query
    );
    return { success: true, ...data };
  }

  @Get("orders/:id")
  async getOrderReceipt(
    @Req() req: any,
    @Param("id") id: string,
    @Query("schoolId") schoolId: string
  ) {
    const auth = await this.guardianFinanceService.authorizeGuardian(
      this.getUserId(req),
      schoolId
    );
    const data = await this.orderService.getGuardianOrderReceipt(
      auth.tenantId,
      auth.schoolId,
      auth.userId,
      id
    );
    return { success: true, data };
  }

  @Post("orders/:id/regenerate-pin")
  @HttpCode(HttpStatus.OK)
  async regeneratePin(
    @Req() req: any,
    @Param("id") id: string,
    @Query("schoolId") schoolId: string
  ) {
    const auth = await this.guardianFinanceService.authorizeGuardian(
      this.getUserId(req),
      schoolId
    );
    const data = await this.fulfillmentService.regeneratePin(
      auth.userId,
      auth.schoolId,
      id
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
    const auth = await this.guardianFinanceService.authorizeGuardian(
      this.getUserId(req),
      dto.schoolId
    );
    const guardian = await db.guardian.findFirst({
      where: { userId: auth.userId, tenantId: auth.tenantId },
    });
    if (!guardian) throw new ForbiddenException("Guardian profile not found.");

    const order = await db.marketOrder.findFirst({
      where: { id, tenantId: auth.tenantId, schoolId: auth.schoolId, guardianId: guardian.id },
    });
    if (!order) throw new NotFoundException("Order not found.");

    const data = await this.orderService.cancelOrder(
      auth.userId,
      id,
      dto
    );
    return { success: true, data };
  }
}
