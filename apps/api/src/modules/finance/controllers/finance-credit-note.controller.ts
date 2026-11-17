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
import { CreditNotesService } from "../services/credit-notes.service.js";
import {
  CreateCreditNoteDto,
  VoidCreditNoteDto,
  QueryCreditNotesDto,
} from "../dto/refund-credit-note.dto.js";

@Controller("api/v1/finance/credit-notes")
@UseGuards(JwtAuthGuard)
export class FinanceCreditNoteController {
  constructor(private readonly creditNotesService: CreditNotesService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  async createCreditNote(@Req() req: any, @Body() dto: CreateCreditNoteDto) {
    const data = await this.creditNotesService.createCreditNote(req.user.sub, dto);
    return { success: true, data };
  }

  @Get()
  async listCreditNotes(@Req() req: any, @Query() query: QueryCreditNotesDto) {
    const data = await this.creditNotesService.listCreditNotes(req.user.sub, query);
    return { success: true, ...data };
  }

  @Get(":id")
  async getCreditNote(@Req() req: any, @Param("id") id: string) {
    const data = await this.creditNotesService.getCreditNote(req.user.sub, id);
    return { success: true, data };
  }

  @Get(":id/pdf")
  async downloadCreditNotePdf(
    @Req() req: any,
    @Res() res: Response,
    @Param("id") id: string
  ) {
    const buffer = await this.creditNotesService.getCreditNotePdf(req.user.sub, id);
    res.set({
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="credit-note-${id}.pdf"`,
      "Content-Length": buffer.length,
    });
    res.end(buffer);
  }

  @Post(":id/void")
  @HttpCode(HttpStatus.OK)
  async voidCreditNote(
    @Req() req: any,
    @Param("id") id: string,
    @Body() dto: VoidCreditNoteDto
  ) {
    const data = await this.creditNotesService.voidCreditNote(req.user.sub, id, dto);
    return { success: true, data };
  }
}

