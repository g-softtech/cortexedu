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
import { RefundsService } from "../services/refunds.service.js";
import {
  RequestRefundDto,
  ApproveRefundDto,
  RejectRefundDto,
  DisburseRefundDto,
  QueryRefundsDto,
} from "../dto/refund-credit-note.dto.js";

@Controller("api/v1/finance/refunds")
@UseGuards(JwtAuthGuard)
export class FinanceRefundController {
  constructor(private readonly refundsService: RefundsService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  async requestRefund(@Req() req: any, @Body() dto: RequestRefundDto) {
    const data = await this.refundsService.requestRefund(req.user.sub, dto);
    return { success: true, data };
  }

  @Get()
  async listRefunds(@Req() req: any, @Query() query: QueryRefundsDto) {
    const data = await this.refundsService.listRefunds(req.user.sub, query);
    return { success: true, ...data };
  }

  @Get(":id")
  async getRefund(@Req() req: any, @Param("id") id: string) {
    const data = await this.refundsService.getRefund(req.user.sub, id);
    return { success: true, data };
  }

  @Post(":id/approve")
  @HttpCode(HttpStatus.OK)
  async approveRefund(
    @Req() req: any,
    @Param("id") id: string,
    @Body() dto: ApproveRefundDto
  ) {
    const data = await this.refundsService.approveRefund(req.user.sub, id, dto);
    return { success: true, data };
  }

  @Post(":id/reject")
  @HttpCode(HttpStatus.OK)
  async rejectRefund(
    @Req() req: any,
    @Param("id") id: string,
    @Body() dto: RejectRefundDto
  ) {
    const data = await this.refundsService.rejectRefund(req.user.sub, id, dto);
    return { success: true, data };
  }

  @Post(":id/disburse")
  @HttpCode(HttpStatus.OK)
  async disburseRefund(
    @Req() req: any,
    @Param("id") id: string,
    @Body() dto: DisburseRefundDto
  ) {
    const data = await this.refundsService.disburseRefund(req.user.sub, id, dto);
    return { success: true, data };
  }

  @Post(":id/fail")
  @HttpCode(HttpStatus.OK)
  async failRefund(
    @Req() req: any,
    @Param("id") id: string,
    @Body() dto: { failureReason: string }
  ) {
    const data = await this.refundsService.failRefund(
      req.user.sub,
      id,
      dto.failureReason || "Refund processing failed"
    );
    return { success: true, data };
  }
}

