import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Query,
  Req,
  Res,
  UseGuards,
  HttpCode,
  HttpStatus,
} from "@nestjs/common";
import { Response } from "express";
import { JwtAuthGuard } from "../../identity/guards/jwt-auth.guard.js";
import { GuardianFinanceService } from "../services/guardian-finance.service.js";
import {
  QueryGuardianInvoicesDto,
  GuardianSpendWalletDto,
  GuardianWalletTopUpDto,
  GuardianInvoicePaymentDto,
  QueryGuardianTransactionsDto,
  QueryGuardianReceiptsDto,
} from "../dto/guardian-finance.dto.js";

@Controller("api/v1/finance/guardian")
@UseGuards(JwtAuthGuard)
export class GuardianFinanceController {
  constructor(private readonly guardianFinanceService: GuardianFinanceService) {}

  private getUserId(req: any): string {
    return req.user?.sub || req.user?.id;
  }

  @Get("overview")
  async getOverview(@Req() req: any, @Query("schoolId") schoolId: string) {
    const data = await this.guardianFinanceService.getOverview(
      this.getUserId(req),
      schoolId
    );
    return { success: true, data };
  }

  @Get("refunds")
  async getRefunds(@Req() req: any, @Query("schoolId") schoolId: string) {
    const data = await this.guardianFinanceService.getRefunds(
      this.getUserId(req),
      schoolId
    );
    return { success: true, data };
  }

  @Get("invoices")
  async getInvoices(@Req() req: any, @Query() query: QueryGuardianInvoicesDto) {
    const result = await this.guardianFinanceService.getInvoices(
      this.getUserId(req),
      query
    );
    return { success: true, ...result };
  }

  @Get("invoices/:id")
  async getInvoiceDetails(
    @Req() req: any,
    @Param("id") id: string,
    @Query("schoolId") schoolId: string
  ) {
    const data = await this.guardianFinanceService.getInvoiceDetails(
      this.getUserId(req),
      schoolId,
      id
    );
    return { success: true, data };
  }

  @Get("invoices/:id/pdf")
  async downloadInvoicePdf(
    @Req() req: any,
    @Res() res: Response,
    @Param("id") id: string,
    @Query("schoolId") schoolId: string
  ) {
    const buffer = await this.guardianFinanceService.getGuardianInvoicePdf(
      this.getUserId(req),
      schoolId,
      id
    );
    res.set({
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="invoice-${id}.pdf"`,
      "Content-Length": buffer.length,
    });
    res.end(buffer);
  }

  @Post("invoices/pay-online")
  @HttpCode(HttpStatus.OK)
  async initializeInvoicePayment(
    @Req() req: any,
    @Body() dto: GuardianInvoicePaymentDto
  ) {
    const data = await this.guardianFinanceService.initializeInvoicePayment(
      this.getUserId(req),
      dto
    );
    return { success: true, data };
  }

  @Get("wallet")
  async getWallet(@Req() req: any, @Query("schoolId") schoolId: string) {
    const data = await this.guardianFinanceService.getWallet(
      this.getUserId(req),
      schoolId
    );
    return { success: true, data };
  }

  @Get("wallet/transactions")
  async getWalletTransactions(
    @Req() req: any,
    @Query() query: QueryGuardianTransactionsDto
  ) {
    const result = await this.guardianFinanceService.getWalletTransactions(
      this.getUserId(req),
      query
    );
    return { success: true, ...result };
  }

  @Post("wallet/top-up")
  @HttpCode(HttpStatus.OK)
  async initializeWalletTopUp(
    @Req() req: any,
    @Body() dto: GuardianWalletTopUpDto
  ) {
    const data = await this.guardianFinanceService.initializeWalletTopUp(
      this.getUserId(req),
      dto
    );
    return { success: true, data };
  }

  @Post("wallet/spend")
  @HttpCode(HttpStatus.OK)
  async spendWallet(@Req() req: any, @Body() dto: GuardianSpendWalletDto) {
    const data = await this.guardianFinanceService.spendWalletOnInvoice(
      this.getUserId(req),
      dto
    );
    return { success: true, data };
  }

  @Post("verify-payment/:reference")
  @HttpCode(HttpStatus.OK)
  async verifyPayment(
    @Req() req: any,
    @Param("reference") reference: string,
    @Query("schoolId") schoolId: string
  ) {
    const data = await this.guardianFinanceService.verifyPayment(
      this.getUserId(req),
      schoolId,
      reference
    );
    return { success: true, data };
  }

  @Get("receipts")
  async getReceipts(@Req() req: any, @Query() query: QueryGuardianReceiptsDto) {
    const result = await this.guardianFinanceService.getReceipts(
      this.getUserId(req),
      query
    );
    return { success: true, ...result };
  }

  @Get("receipts/:id")
  async getReceiptDetails(
    @Req() req: any,
    @Param("id") id: string,
    @Query("schoolId") schoolId: string
  ) {
    const data = await this.guardianFinanceService.getReceiptDetails(
      this.getUserId(req),
      schoolId,
      id
    );
    return { success: true, data };
  }

  @Get("receipts/:id/pdf")
  async downloadReceiptPdf(
    @Req() req: any,
    @Res() res: Response,
    @Param("id") id: string,
    @Query("schoolId") schoolId: string
  ) {
    const buffer = await this.guardianFinanceService.getGuardianReceiptPdf(
      this.getUserId(req),
      schoolId,
      id
    );
    res.set({
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="receipt-${id}.pdf"`,
      "Content-Length": buffer.length,
    });
    res.end(buffer);
  }

  @Get("statement")
  async getStatement(
    @Req() req: any,
    @Query("schoolId") schoolId: string,
    @Query("startDate") startDate?: string,
    @Query("endDate") endDate?: string
  ) {
    const data = await this.guardianFinanceService.getGuardianStatement(
      this.getUserId(req),
      schoolId,
      startDate,
      endDate
    );
    return { success: true, data };
  }

  @Get("statement/pdf")
  async downloadStatementPdf(
    @Req() req: any,
    @Res() res: Response,
    @Query("schoolId") schoolId: string,
    @Query("startDate") startDate?: string,
    @Query("endDate") endDate?: string
  ) {
    const buffer = await this.guardianFinanceService.getGuardianStatementPdf(
      this.getUserId(req),
      schoolId,
      startDate,
      endDate
    );
    res.set({
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="guardian-statement.pdf"`,
      "Content-Length": buffer.length,
    });
    res.end(buffer);
  }
}

