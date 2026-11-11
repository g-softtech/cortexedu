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
import { BillingEngineService } from "../services/billing-engine.service.js";
import {
  CreateCohortBillingRunDto,
  RetryBillingRunDto,
  QueryBillingRunsDto,
} from "../dto/billing-run.dto.js";

@Controller("api/v1/finance/billing-runs")
@UseGuards(JwtAuthGuard)
export class FinanceBillingRunController {
  constructor(private readonly billingEngine: BillingEngineService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  async createBillingRun(@Req() req: any, @Body() dto: CreateCohortBillingRunDto) {
    const data = await this.billingEngine.createAndExecuteBillingRun(req.user.sub, dto);
    return { success: true, data };
  }

  @Get()
  async getBillingRuns(@Req() req: any, @Query() query: QueryBillingRunsDto) {
    const data = await this.billingEngine.getBillingRuns(req.user.sub, query);
    return { success: true, data };
  }

  @Get(":id")
  async getBillingRunById(
    @Req() req: any,
    @Param("id") id: string,
    @Query("schoolId") schoolId: string
  ) {
    const data = await this.billingEngine.getBillingRunById(req.user.sub, schoolId, id);
    return { success: true, data };
  }

  @Post(":id/retry")
  @HttpCode(HttpStatus.OK)
  async retryBillingRun(
    @Req() req: any,
    @Param("id") id: string,
    @Body() dto: RetryBillingRunDto
  ) {
    const data = await this.billingEngine.retryBillingRun(req.user.sub, id, dto);
    return { success: true, data };
  }
}
