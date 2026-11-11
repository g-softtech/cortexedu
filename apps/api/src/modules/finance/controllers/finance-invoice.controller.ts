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
import { InvoiceService } from "../services/invoice.service.js";
import {
  CreateAdHocInvoiceDto,
  VoidInvoiceDto,
  QueryInvoicesDto,
} from "../dto/invoice.dto.js";

@Controller("api/v1/finance/invoices")
@UseGuards(JwtAuthGuard)
export class FinanceInvoiceController {
  constructor(private readonly invoiceService: InvoiceService) {}

  @Get()
  async getInvoices(@Req() req: any, @Query() query: QueryInvoicesDto) {
    const data = await this.invoiceService.getInvoices(req.user.sub, query);
    return { success: true, data };
  }

  @Get("student/:studentId/summary")
  async getStudentDebtorSummary(
    @Req() req: any,
    @Param("studentId") studentId: string,
    @Query("schoolId") schoolId: string,
    @Query("termId") termId?: string
  ) {
    const data = await this.invoiceService.getStudentDebtorSummary(
      req.user.sub,
      schoolId,
      studentId,
      termId
    );
    return { success: true, data };
  }

  @Get(":id")
  async getInvoiceById(
    @Req() req: any,
    @Param("id") id: string,
    @Query("schoolId") schoolId: string
  ) {
    const data = await this.invoiceService.getInvoiceById(req.user.sub, schoolId, id);
    return { success: true, data };
  }

  @Post("ad-hoc")
  @HttpCode(HttpStatus.CREATED)
  async createAdHocInvoice(@Req() req: any, @Body() dto: CreateAdHocInvoiceDto) {
    const data = await this.invoiceService.createAdHocInvoice(req.user.sub, dto);
    return { success: true, data };
  }

  @Post(":id/void")
  @HttpCode(HttpStatus.OK)
  async voidInvoice(
    @Req() req: any,
    @Param("id") id: string,
    @Body() dto: VoidInvoiceDto
  ) {
    const data = await this.invoiceService.voidInvoice(req.user.sub, id, dto);
    return { success: true, data };
  }
}
