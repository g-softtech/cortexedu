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
import { CashierShiftsService } from "../services/cashier-shifts.service.js";
import {
  OpenCashierShiftDto,
  CloseCashierShiftDto,
  ReconcileCashierShiftDto,
  QueryCashierShiftsDto,
} from "../dto/cashier-shift.dto.js";

@Controller("api/v1/finance/cashier-shifts")
@UseGuards(JwtAuthGuard)
export class FinanceCashierShiftController {
  constructor(private readonly shiftsService: CashierShiftsService) {}

  @Post("open")
  @HttpCode(HttpStatus.CREATED)
  async openShift(@Req() req: any, @Body() dto: OpenCashierShiftDto) {
    const data = await this.shiftsService.openShift(req.user.sub, dto);
    return { success: true, data };
  }

  @Get("current")
  async getCurrentShift(
    @Req() req: any,
    @Query("schoolId") schoolId: string,
    @Query("campusId") campusId?: string
  ) {
    const data = await this.shiftsService.getCurrentShift(req.user.sub, schoolId, campusId);
    return { success: true, data };
  }

  @Get()
  async listShifts(@Req() req: any, @Query() query: QueryCashierShiftsDto) {
    const data = await this.shiftsService.listShifts(req.user.sub, query);
    return { success: true, data };
  }

  @Get(":id")
  async getShift(
    @Req() req: any,
    @Param("id") id: string,
    @Query("schoolId") schoolId: string
  ) {
    const data = await this.shiftsService.getShift(req.user.sub, schoolId, id);
    return { success: true, data };
  }

  @Post(":id/close")
  @HttpCode(HttpStatus.OK)
  async closeShift(
    @Req() req: any,
    @Param("id") id: string,
    @Body() dto: CloseCashierShiftDto
  ) {
    const data = await this.shiftsService.closeShift(req.user.sub, id, dto);
    return { success: true, data };
  }

  @Post(":id/reconcile")
  @HttpCode(HttpStatus.OK)
  async reconcileShift(
    @Req() req: any,
    @Param("id") id: string,
    @Body() dto: ReconcileCashierShiftDto
  ) {
    const data = await this.shiftsService.reconcileShift(req.user.sub, id, dto);
    return { success: true, data };
  }
}

