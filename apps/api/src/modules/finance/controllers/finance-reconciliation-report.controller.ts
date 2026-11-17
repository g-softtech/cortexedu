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
import { ReconciliationReportsService } from "../services/reconciliation-reports.service.js";
import {
  ReconcilePaymentDto,
  BatchReconcilePaymentsDto,
  QueryDailyCashbookDto,
  QueryDebtorAgingDto,
  QuerySubledgerAuditDto,
  QueryFeeCollectionSummaryDto,
} from "../dto/reconciliation-reports.dto.js";

@Controller("api/v1/finance")
@UseGuards(JwtAuthGuard)
export class FinanceReconciliationReportController {
  constructor(private readonly service: ReconciliationReportsService) {}

  // -------------------------------------------------------------
  // RECONCILIATION ACTIONS
  // -------------------------------------------------------------

  @Post("reconciliation/payments/batch")
  @HttpCode(HttpStatus.OK)
  async batchReconcilePayments(
    @Req() req: any,
    @Query("schoolId") schoolId: string,
    @Body() dto: BatchReconcilePaymentsDto
  ) {
    const data = await this.service.batchReconcilePayments(req.user.sub, schoolId, dto);
    return { success: true, data };
  }

  @Post("reconciliation/payments/:id")
  @HttpCode(HttpStatus.OK)
  async reconcilePayment(
    @Req() req: any,
    @Param("id") id: string,
    @Query("schoolId") schoolId: string,
    @Body() dto: ReconcilePaymentDto
  ) {
    const data = await this.service.reconcilePayment(req.user.sub, schoolId, id, dto);
    return { success: true, data };
  }

  // -------------------------------------------------------------
  // AUDIT & FINANCIAL REPORTS
  // -------------------------------------------------------------

  @Get("reports/daily-cashbook")
  async getDailyCashbook(@Req() req: any, @Query() query: QueryDailyCashbookDto) {
    const data = await this.service.getDailyCashbook(req.user.sub, query);
    return { success: true, data };
  }

  @Get("reports/daily-cashbook/pdf")
  async downloadDailyCashbookPdf(
    @Req() req: any,
    @Res() res: Response,
    @Query() query: QueryDailyCashbookDto
  ) {
    const buffer = await this.service.getCashbookPdf(req.user.sub, query);
    res.set({
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="daily-cashbook.pdf"`,
      "Content-Length": buffer.length,
    });
    res.end(buffer);
  }

  @Get("reports/debtor-aging")
  async getDebtorAging(@Req() req: any, @Query() query: QueryDebtorAgingDto) {
    const data = await this.service.getDebtorAging(req.user.sub, query);
    return { success: true, data };
  }

  @Get("reports/subledger-audit")
  async getSubledgerAudit(@Req() req: any, @Query() query: QuerySubledgerAuditDto) {
    const data = await this.service.getSubledgerGlAudit(req.user.sub, query);
    return { success: true, data };
  }

  @Get("reports/subledger-audit/pdf")
  async downloadSubledgerAuditPdf(
    @Req() req: any,
    @Res() res: Response,
    @Query() query: QuerySubledgerAuditDto
  ) {
    const buffer = await this.service.getSubledgerAuditPdf(req.user.sub, query);
    res.set({
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="subledger-audit.pdf"`,
      "Content-Length": buffer.length,
    });
    res.end(buffer);
  }

  @Get("reports/fee-collection-summary")
  async getFeeCollectionSummary(
    @Req() req: any,
    @Query() query: QueryFeeCollectionSummaryDto
  ) {
    const data = await this.service.getFeeCollectionSummary(req.user.sub, query);
    return { success: true, data };
  }
}
