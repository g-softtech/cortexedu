import {
  Controller,
  Get,
  Post,
  Patch,
  Body,
  Param,
  Query,
  Req,
  UseGuards,
  HttpCode,
  HttpStatus,
} from "@nestjs/common";
import { JwtAuthGuard } from "../../identity/guards/jwt-auth.guard.js";
import { WalletsService } from "../services/wallets.service.js";
import {
  CreateWalletDto,
  TopUpWalletDto,
  SpendWalletDto,
  WithdrawWalletDto,
  UpdateWalletStatusDto,
  QueryWalletsDto,
  QueryWalletTransactionsDto,
} from "../dto/wallet.dto.js";

@Controller("api/v1/finance/wallets")
@UseGuards(JwtAuthGuard)
export class FinanceWalletController {
  constructor(private readonly walletsService: WalletsService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  async createWallet(@Req() req: any, @Body() dto: CreateWalletDto) {
    const data = await this.walletsService.createWallet(req.user.sub, dto);
    return { success: true, data };
  }

  @Get()
  async listWallets(@Req() req: any, @Query() query: QueryWalletsDto) {
    const data = await this.walletsService.getWallets(req.user.sub, query);
    return { success: true, ...data };
  }

  @Get("guardians/eligible")
  async getEligibleGuardians(
    @Req() req: any,
    @Query("schoolId") schoolId: string,
    @Query("search") search?: string
  ) {
    const data = await this.walletsService.getEligibleGuardians(req.user.sub, schoolId, search);
    return { success: true, data };
  }

  @Get(":id")
  async getWallet(
    @Req() req: any,
    @Param("id") id: string,
    @Query("schoolId") schoolId: string
  ) {
    const data = await this.walletsService.getWalletById(req.user.sub, schoolId, id);
    return { success: true, data };
  }

  @Get(":id/transactions")
  async getTransactions(
    @Req() req: any,
    @Param("id") id: string,
    @Query() query: QueryWalletTransactionsDto
  ) {
    const data = await this.walletsService.getWalletTransactions(req.user.sub, {
      ...query,
      walletId: id,
    });
    return { success: true, ...data };
  }

  @Get(":id/eligible-invoices")
  async getEligibleInvoices(
    @Req() req: any,
    @Param("id") id: string,
    @Query("schoolId") schoolId: string
  ) {
    const data = await this.walletsService.getEligibleInvoices(req.user.sub, schoolId, id);
    return { success: true, data };
  }

  @Post(":id/top-up")
  @HttpCode(HttpStatus.OK)
  async topUpWallet(
    @Req() req: any,
    @Param("id") id: string,
    @Body() dto: TopUpWalletDto
  ) {
    const data = await this.walletsService.topUpWallet(req.user.sub, id, dto);
    return { success: true, data };
  }

  @Post(":id/spend")
  @HttpCode(HttpStatus.OK)
  async spendWallet(
    @Req() req: any,
    @Param("id") id: string,
    @Body() dto: SpendWalletDto
  ) {
    const data = await this.walletsService.spendWallet(req.user.sub, id, dto);
    return { success: true, data };
  }

  @Post(":id/withdraw")
  @HttpCode(HttpStatus.OK)
  async withdrawWallet(
    @Req() req: any,
    @Param("id") id: string,
    @Body() dto: WithdrawWalletDto
  ) {
    const data = await this.walletsService.withdrawWallet(req.user.sub, id, dto);
    return { success: true, data };
  }

  @Patch(":id/status")
  @HttpCode(HttpStatus.OK)
  async updateWalletStatus(
    @Req() req: any,
    @Param("id") id: string,
    @Body() dto: UpdateWalletStatusDto
  ) {
    const data = await this.walletsService.updateWalletStatus(req.user.sub, id, dto);
    return { success: true, data };
  }
}

