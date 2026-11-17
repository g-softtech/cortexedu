import {
  Controller,
  Get,
  Param,
  Query,
  Req,
  Res,
  UseGuards,
} from "@nestjs/common";
import { Response } from "express";
import { JwtAuthGuard } from "../../identity/guards/jwt-auth.guard.js";
import { PaymentsService } from "../services/payments.service.js";
import { QueryReceiptsDto } from "../dto/payment.dto.js";

@Controller("api/v1/finance/receipts")
@UseGuards(JwtAuthGuard)
export class FinanceReceiptController {
  constructor(private readonly paymentsService: PaymentsService) {}

  @Get()
  async listReceipts(@Req() req: any, @Query() query: QueryReceiptsDto) {
    const data = await this.paymentsService.listReceipts(req.user.sub, query);
    return { success: true, data };
  }

  @Get(":id")
  async getReceipt(@Req() req: any, @Param("id") id: string) {
    const data = await this.paymentsService.getReceipt(req.user.sub, id);
    return { success: true, data };
  }

  @Get(":id/pdf")
  async downloadReceiptPdf(
    @Req() req: any,
    @Res() res: Response,
    @Param("id") id: string
  ) {
    const buffer = await this.paymentsService.getReceiptPdf(req.user.sub, id);
    res.set({
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="receipt-${id}.pdf"`,
      "Content-Length": buffer.length,
    });
    res.end(buffer);
  }
}
