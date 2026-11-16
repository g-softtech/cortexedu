import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Query,
  Req,
  Headers,
  UseGuards,
  HttpCode,
  HttpStatus,
} from "@nestjs/common";
import { JwtAuthGuard } from "../../identity/guards/jwt-auth.guard.js";
import { PaymentGatewayService } from "../services/payment-gateway.service.js";
import { SaveGatewayConfigDto } from "../dto/gateway-config.dto.js";
import {
  InitializeGatewayPaymentDto,
  GatewaySettlementReconciliationDto,
} from "../dto/gateway-payment.dto.js";
import { FinGatewayProvider } from "@schoolos/database";

@Controller("api/v1/finance/gateway")
export class FinanceGatewayController {
  constructor(private readonly gatewayService: PaymentGatewayService) {}

  // ---------------------------------------------------------------------------
  // AUTHENTICATED ENDPOINTS
  // ---------------------------------------------------------------------------

  @Post("config")
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  async saveConfig(
    @Req() req: any,
    @Query("schoolId") schoolId: string,
    @Body() dto: SaveGatewayConfigDto
  ) {
    const effectiveSchoolId = schoolId || req.user.schoolId;
    const data = await this.gatewayService.saveConfig(req.user.sub, effectiveSchoolId, dto);
    return { success: true, data };
  }

  @Get("config")
  @UseGuards(JwtAuthGuard)
  async getConfig(
    @Req() req: any,
    @Query("schoolId") schoolId: string,
    @Query("provider") provider: FinGatewayProvider
  ) {
    const effectiveSchoolId = schoolId || req.user.schoolId;
    const data = await this.gatewayService.getConfig(
      req.user.sub,
      effectiveSchoolId,
      provider || FinGatewayProvider.PAYSTACK
    );
    return { success: true, data };
  }

  @Post("calculate-fee")
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  async calculateFee(
    @Body()
    body: {
      provider: FinGatewayProvider;
      amount?: number;
      netAmount?: number;
      channel?: "CARD" | "BANK_TRANSFER" | "USSD";
      pricingRules?: any;
    }
  ) {
    const data = this.gatewayService.calculateFeeBreakdown({
      provider: body.provider || FinGatewayProvider.PAYSTACK,
      netAmount: Number(body.amount ?? body.netAmount ?? 0),
      channel: body.channel,
      pricingRules: body.pricingRules,
    });
    return { success: true, data };
  }

  @Post("initialize")
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.CREATED)
  async initializePayment(
    @Req() req: any,
    @Query("schoolId") schoolId: string,
    @Body() dto: InitializeGatewayPaymentDto
  ) {
    const effectiveSchoolId = schoolId || req.user.schoolId;
    const data = await this.gatewayService.initializePayment(
      req.user.sub,
      effectiveSchoolId,
      dto
    );
    return { success: true, data };
  }

  @Post("verify/:reference")
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  async verifyPayment(
    @Req() req: any,
    @Query("schoolId") schoolId: string,
    @Param("reference") reference: string
  ) {
    const effectiveSchoolId = schoolId || req.user.schoolId;
    const data = await this.gatewayService.verifyPayment(
      req.user.sub,
      effectiveSchoolId,
      reference
    );
    return { success: true, data };
  }

  @Post("settlement/reconcile")
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  async reconcileSettlement(
    @Req() req: any,
    @Query("schoolId") schoolId: string,
    @Body() dto: GatewaySettlementReconciliationDto
  ) {
    const effectiveSchoolId = schoolId || req.user.schoolId;
    const data = await this.gatewayService.reconcileGatewaySettlement(
      req.user.sub,
      effectiveSchoolId,
      dto
    );
    return { success: true, data };
  }

  // ---------------------------------------------------------------------------
  // PUBLIC WEBHOOK ENDPOINTS (HMAC-SHA512 VERIFIED)
  // ---------------------------------------------------------------------------

  @Post("webhooks/paystack")
  @HttpCode(HttpStatus.OK)
  async paystackWebhook(
    @Headers("x-paystack-signature") signature: string,
    @Body() payload: any,
    @Req() req: any
  ) {
    const rawBody = req.rawBody || JSON.stringify(payload);
    const data = await this.gatewayService.processPaystackWebhook(
      rawBody,
      signature,
      payload
    );
    return { status: "success", data };
  }

  @Post("webhooks/monnify")
  @HttpCode(HttpStatus.OK)
  async monnifyWebhook(
    @Headers("monnify-signature") signature: string,
    @Body() payload: any,
    @Req() req: any
  ) {
    const rawBody = req.rawBody || JSON.stringify(payload);
    const data = await this.gatewayService.processMonnifyWebhook(
      rawBody,
      signature,
      payload
    );
    return { status: "success", data };
  }
}
