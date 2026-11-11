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
import { GeneralLedgerService } from "../services/general-ledger.service.js";
import {
  CreateAccountDto,
  QueryAccountsDto,
  CreateAccountingPeriodDto,
  QueryPeriodsDto,
  PostJournalEntryDto,
  ReverseJournalEntryDto,
  QueryJournalsDto,
} from "../dto/finance.dto.js";

@Controller("api/v1/finance")
@UseGuards(JwtAuthGuard)
export class FinanceLedgerController {
  constructor(private readonly glService: GeneralLedgerService) {}

  // -----------------------------------------------------------
  // CHART OF ACCOUNTS
  // -----------------------------------------------------------

  @Get("accounts")
  async getAccounts(@Req() req: any, @Query() query: QueryAccountsDto) {
    const data = await this.glService.getAccounts(req.user.sub, query);
    return { success: true, data };
  }

  @Post("accounts/seed")
  @HttpCode(HttpStatus.OK)
  async seedStandardAccounts(@Req() req: any, @Body("schoolId") schoolId: string) {
    const data = await this.glService.seedStandardAccounts(req.user.sub, schoolId);
    return { success: true, data };
  }

  @Post("accounts")
  @HttpCode(HttpStatus.CREATED)
  async createAccount(@Req() req: any, @Body() dto: CreateAccountDto) {
    const data = await this.glService.createAccount(req.user.sub, dto);
    return { success: true, data };
  }

  // -----------------------------------------------------------
  // ACCOUNTING PERIODS
  // -----------------------------------------------------------

  @Get("periods")
  async getPeriods(@Req() req: any, @Query() query: QueryPeriodsDto) {
    const data = await this.glService.getPeriods(req.user.sub, query);
    return { success: true, data };
  }

  @Post("periods")
  @HttpCode(HttpStatus.CREATED)
  async createPeriod(@Req() req: any, @Body() dto: CreateAccountingPeriodDto) {
    const data = await this.glService.createPeriod(req.user.sub, dto);
    return { success: true, data };
  }

  @Post("periods/:id/close")
  @HttpCode(HttpStatus.OK)
  async closePeriod(
    @Req() req: any,
    @Param("id") id: string,
    @Body("schoolId") schoolId: string
  ) {
    const data = await this.glService.closePeriod(req.user.sub, schoolId, id);
    return { success: true, data };
  }

  @Post("periods/:id/reopen")
  @HttpCode(HttpStatus.OK)
  async reopenPeriod(
    @Req() req: any,
    @Param("id") id: string,
    @Body("schoolId") schoolId: string
  ) {
    const data = await this.glService.reopenPeriod(req.user.sub, schoolId, id);
    return { success: true, data };
  }

  // -----------------------------------------------------------
  // JOURNALS & GENERAL LEDGER
  // -----------------------------------------------------------

  @Get("journals")
  async getJournals(@Req() req: any, @Query() query: QueryJournalsDto) {
    const data = await this.glService.getJournalEntries(req.user.sub, query);
    return { success: true, data };
  }

  @Get("journals/:id")
  async getJournalById(
    @Req() req: any,
    @Param("id") id: string,
    @Query("schoolId") schoolId: string
  ) {
    const data = await this.glService.getJournalEntryById(req.user.sub, schoolId, id);
    return { success: true, data };
  }

  @Post("journals")
  @HttpCode(HttpStatus.CREATED)
  async postJournal(@Req() req: any, @Body() dto: PostJournalEntryDto) {
    const data = await this.glService.postJournalEntry(req.user.sub, dto);
    return { success: true, data };
  }

  @Post("journals/:id/reverse")
  @HttpCode(HttpStatus.OK)
  async reverseJournal(
    @Req() req: any,
    @Param("id") id: string,
    @Query("schoolId") schoolId: string,
    @Body() dto: ReverseJournalEntryDto
  ) {
    const data = await this.glService.reverseJournalEntry(req.user.sub, schoolId, id, dto);
    return { success: true, data };
  }

  @Get("trial-balance")
  async getTrialBalance(
    @Req() req: any,
    @Query("schoolId") schoolId: string,
    @Query("periodId") periodId?: string
  ) {
    const data = await this.glService.getTrialBalance(req.user.sub, schoolId, periodId);
    return { success: true, data };
  }
}

