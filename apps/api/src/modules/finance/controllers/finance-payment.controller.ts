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
} from "@nestjs/common";
import { JwtAuthGuard } from "../../identity/guards/jwt-auth.guard.js";
import { PaymentsService } from "../services/payments.service.js";
import {
  RecordPaymentDto,
  ConfirmPaymentDto,
  AllocatePaymentDto,
  QueryPaymentsDto,
  IssueReceiptDto,
  CashierSettlementDto,
  QueryEligibleInvoicesDto,
} from "../dto/payment.dto.js";

@Controller("api/v1/finance/payments")
@UseGuards(JwtAuthGuard)
export class FinancePaymentController {
  constructor(private readonly paymentsService: PaymentsService) {}

  @Post("cashier-settlement")
  @HttpCode(HttpStatus.CREATED)
  async settleCashierInvoices(@Req() req: any, @Body() dto: CashierSettlementDto) {
    const data = await this.paymentsService.settleCashierInvoices(req.user.sub, dto);
    return { success: true, data };
  }

  @Get("eligible-invoices")
  async getEligibleInvoices(
    @Req() req: any,
    @Query() query: QueryEligibleInvoicesDto
  ) {
    const data = await this.paymentsService.getEligibleInvoicesForSettlement(req.user.sub, query);
    return { success: true, data };
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  async recordPayment(@Req() req: any, @Body() dto: RecordPaymentDto) {
    const data = await this.paymentsService.recordPayment(req.user.sub, dto);
    return { success: true, data };
  }

  @Get()
  async listPayments(@Req() req: any, @Query() query: QueryPaymentsDto) {
    const data = await this.paymentsService.listPayments(req.user.sub, query);
    return { success: true, data };
  }

  @Get(":id")
  async getPayment(
    @Req() req: any,
    @Param("id") id: string,
    @Query("schoolId") schoolId: string
  ) {
    const data = await this.paymentsService.getPayment(req.user.sub, schoolId, id);
    return { success: true, data };
  }

  @Post(":id/confirm")
  @HttpCode(HttpStatus.OK)
  async confirmPayment(
    @Req() req: any,
    @Param("id") id: string,
    @Body() dto: ConfirmPaymentDto
  ) {
    const data = await this.paymentsService.confirmPayment(req.user.sub, id, dto);
    return { success: true, data };
  }

  @Post(":id/allocate")
  @HttpCode(HttpStatus.OK)
  async allocatePayment(
    @Req() req: any,
    @Param("id") id: string,
    @Body() dto: AllocatePaymentDto
  ) {
    const data = await this.paymentsService.allocatePayment(req.user.sub, id, dto);
    return { success: true, data };
  }

  @Post(":id/receipt")
  @HttpCode(HttpStatus.CREATED)
  async issueReceipt(
    @Req() req: any,
    @Param("id") id: string,
    @Body() dto: IssueReceiptDto
  ) {
    const data = await this.paymentsService.issueReceipt(req.user.sub, id, dto);
    return { success: true, data };
  }

  @Get(":id/receipt")
  async getPaymentReceipt(@Req() req: any, @Param("id") id: string) {
    const data = await this.paymentsService.getPaymentReceipt(req.user.sub, id);
    return { success: true, data };
  }
}

