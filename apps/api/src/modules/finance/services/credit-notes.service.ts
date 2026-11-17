import { randomUUID } from "node:crypto";
import {
  Injectable,
  BadRequestException,
  NotFoundException,
  ForbiddenException,
  ConflictException,
} from "@nestjs/common";
import {
  db,
  Prisma,
  FinCreditNoteStatus,
  FinInvoiceStatus,
  FinJournalSourceType,
  FinAccountCategory,
} from "@schoolos/database";
import { GeneralLedgerService } from "./general-ledger.service.js";
import { SequenceService } from "./sequence.service.js";
import { FinancePdfEngineService } from "./finance-pdf-engine.service.js";
import { CreditNotesRepository } from "../repositories/credit-notes.repository.js";
import {
  CreateCreditNoteDto,
  VoidCreditNoteDto,
  QueryCreditNotesDto,
} from "../dto/refund-credit-note.dto.js";

@Injectable()
export class CreditNotesService {
  constructor(
    private readonly creditNotesRepo: CreditNotesRepository,
    private readonly glService: GeneralLedgerService,
    private readonly sequenceService: SequenceService,
    private readonly pdfEngine: FinancePdfEngineService
  ) {}

  /**
   * Create an authorized Credit Note against an eligible invoice.
   * Validates balances, deducts invoice remaining balance, allocates monotonic CRN sequence,
   * and posts double-entry GL journal: Debit Revenue / Credit 1200 Accounts Receivable.
   */
  async createCreditNote(userId: string, dto: CreateCreditNoteDto) {
    const auth = await this.glService.authorizeFinanceAccess(userId, dto.schoolId);

    const creditAmount = Number(dto.amount);
    if (creditAmount <= 0) {
      throw new BadRequestException("Credit note amount must be greater than zero.");
    }

    return db.$transaction(async (tx) => {
      // 1. Concurrency lock on target invoice
      const invoice = await this.creditNotesRepo.lockInvoiceForCreditNote(dto.invoiceId, tx);
      if (!invoice) {
        throw new NotFoundException(`Invoice ${dto.invoiceId} not found.`);
      }

      if (invoice.tenantId !== auth.tenantId || invoice.schoolId !== auth.schoolId) {
        throw new ForbiddenException("Invoice belongs to a different school or tenant.");
      }

      if (auth.isCampusRestricted && invoice.campusId && invoice.campusId !== auth.authorizedCampusId) {
        throw new ForbiddenException("Access denied: Invoice belongs to a different campus.");
      }

      // 2. Validate Invoice Status and Remaining Balance
      if (
        invoice.status === FinInvoiceStatus.VOIDED ||
        invoice.status === FinInvoiceStatus.DRAFT
      ) {
        throw new BadRequestException(
          `Cannot create credit note against invoice in ${invoice.status} status.`
        );
      }

      const balanceRemaining = Number(invoice.balanceRemaining);
      if (balanceRemaining <= 0) {
        throw new BadRequestException(
          `Cannot create credit note: Invoice ${invoice.invoiceNumber} has no outstanding balance remaining to credit.`
        );
      }

      if (creditAmount > balanceRemaining) {
        throw new BadRequestException(
          `Credit note amount (${creditAmount}) cannot exceed invoice remaining balance (${balanceRemaining}).`
        );
      }

      // Check cumulative non-voided credit notes against invoice total
      const existingCredits = await tx.finCreditNote.findMany({
        where: {
          invoiceId: invoice.id,
          status: { not: FinCreditNoteStatus.VOIDED },
        },
      });
      const cumulativeCredits = existingCredits.reduce(
        (sum, cn) => sum + Number(cn.amount),
        0
      );

      if (cumulativeCredits + creditAmount > Number(invoice.totalAmount)) {
        throw new BadRequestException(
          `Cumulative credit notes (${cumulativeCredits + creditAmount}) would exceed invoice total amount (${invoice.totalAmount}).`
        );
      }

      // 3. Resolve Accounts (Debit Revenue, Credit 1200 Accounts Receivable)
      const coaList = await tx.finAccount.findMany({
        where: { schoolId: auth.schoolId, isActive: true },
      });
      const coaMap = new Map(coaList.map((a) => [a.code, a]));

      const acctAR = coaMap.get("1200");
      if (!acctAR) {
        throw new BadRequestException(
          "Accounts Receivable (1200) not found or inactive in Chart of Accounts."
        );
      }

      // Find revenue account from invoice items or fallback to tuition revenue 4010 / REVENUE account
      let revenueAccount = coaMap.get("4010");
      const invoiceItems = await tx.finInvoiceItem.findMany({
        where: { invoiceId: invoice.id },
      });

      if (invoiceItems.length > 0 && invoiceItems[0].revenueAccountId) {
        const itemAcc = coaList.find((a) => a.id === invoiceItems[0].revenueAccountId);
        if (itemAcc) {
          revenueAccount = itemAcc;
        }
      }

      if (!revenueAccount) {
        revenueAccount = coaList.find((a) => a.category === FinAccountCategory.REVENUE);
      }

      if (!revenueAccount) {
        throw new BadRequestException(
          "No active Revenue account found in Chart of Accounts to balance credit note."
        );
      }

      // 4. Resolve Active Accounting Period
      const now = new Date();
      let activePeriod = await tx.finAccountingPeriod.findFirst({
        where: {
          schoolId: auth.schoolId,
          status: "OPEN",
          startDate: { lte: now },
          endDate: { gte: now },
        },
      });

      if (!activePeriod) {
        activePeriod = await tx.finAccountingPeriod.findFirst({
          where: { schoolId: auth.schoolId, status: "OPEN" },
          orderBy: { startDate: "desc" },
        });
      }

      if (!activePeriod) {
        throw new BadRequestException("No OPEN accounting period found for school.");
      }

      // 5. Generate Monotonic Credit Note Number (CRN-YYYY-XXXXXX)
      const currentYear = now.getFullYear();
      const creditNoteNumber = await this.sequenceService.nextSequenceNumber(
        auth.tenantId,
        auth.schoolId,
        "CRN",
        currentYear,
        tx
      );

      // 6. Pre-generate Credit Note UUID so journalEntry can reference it without mutating posted journal
      const creditNoteId = randomUUID();

      // 7. Post Balanced Double-Entry General Ledger Journal Entry
      const journalNumber = await this.sequenceService.nextSequenceNumber(
        auth.tenantId,
        auth.schoolId,
        "JRN",
        currentYear,
        tx
      );

      const journalEntry = await tx.finJournalEntry.create({
        data: {
          tenantId: auth.tenantId,
          schoolId: auth.schoolId,
          campusId: invoice.campusId || null,
          entryNumber: journalNumber,
          sourceType: FinJournalSourceType.CREDIT_NOTE,
          sourceId: creditNoteId,
          periodId: activePeriod.id,
          entryDate: now,
          description: `Credit note ${creditNoteNumber} against invoice ${invoice.invoiceNumber}: ${dto.reason}`,
          postedByUserId: userId,
          isPosted: true,
          lines: {
            create: [
              {
                tenantId: auth.tenantId,
                schoolId: auth.schoolId,
                accountId: revenueAccount.id,
                debit: creditAmount,
                credit: 0.0,
                description: `Debit revenue line - Credit Note ${creditNoteNumber}`,
              },
              {
                tenantId: auth.tenantId,
                schoolId: auth.schoolId,
                accountId: acctAR.id,
                debit: 0.0,
                credit: creditAmount,
                description: `Credit AR line - Credit Note ${creditNoteNumber}`,
              },
            ],
          },
        },
      });

      // 8. Persist Credit Note Record
      const effectiveCampusId = auth.isCampusRestricted
        ? (auth.authorizedCampusId || invoice.campusId)
        : (dto.campusId || invoice.campusId);

      const creditNote = await this.creditNotesRepo.createCreditNote(
        {
          id: creditNoteId,
          tenantId: auth.tenantId,
          schoolId: auth.schoolId,
          campusId: effectiveCampusId || null,
          creditNoteNumber,
          invoiceId: invoice.id,
          studentId: invoice.studentId,
          amount: creditAmount,
          currency: invoice.currency || "NGN",
          reason: dto.reason,
          status: FinCreditNoteStatus.ISSUED,
          journalEntryId: journalEntry.id,
          issuedById: userId,
          issuedAt: now,
          appliedAt: now,
          notes: dto.notes || null,
        },
        tx
      );

      // 9. Update Invoice Total Amount, Remaining Balance and Status
      const newTotalAmount = Number(invoice.totalAmount) - creditAmount;
      const newBalanceRemaining = balanceRemaining - creditAmount;
      const newPaidAmount = Number(invoice.paidAmount);
      let newInvoiceStatus: FinInvoiceStatus;

      if (newBalanceRemaining <= 0) {
        newInvoiceStatus = FinInvoiceStatus.PAID;
      } else if (newPaidAmount > 0) {
        newInvoiceStatus = FinInvoiceStatus.PARTIALLY_PAID;
      } else {
        newInvoiceStatus = FinInvoiceStatus.ISSUED;
      }

      await tx.finInvoice.update({
        where: { id: invoice.id },
        data: {
          totalAmount: newTotalAmount,
          balanceRemaining: newBalanceRemaining,
          status: newInvoiceStatus,
        },
      });

      // Audit Log for Invoice Balance Reduction
      await tx.finInvoiceAuditLog.create({
        data: {
          tenantId: auth.tenantId,
          schoolId: auth.schoolId,
          invoiceId: invoice.id,
          previousStatus: invoice.status,
          newStatus: newInvoiceStatus,
          action: "CREDIT_NOTE_APPLIED",
          reason: `Applied credit note ${creditNoteNumber} for ${creditAmount} NGN: ${dto.reason}`,
          performedById: userId,
          metadata: {
            creditNoteId: creditNote.id,
            creditNoteNumber,
            creditAmount,
            previousBalance: balanceRemaining,
            newBalanceRemaining,
          },
        },
      });

      return creditNote;
    });
  }

  /**
   * Void an issued Credit Note.
   * Restores invoice balance, posts compensating GL reversal entry, and transitions to VOIDED.
   */
  async voidCreditNote(userId: string, creditNoteId: string, dto: VoidCreditNoteDto) {
    const existing = await this.creditNotesRepo.findCreditNoteById(creditNoteId);
    if (!existing) {
      throw new NotFoundException(`Credit note ${creditNoteId} not found.`);
    }

    const auth = await this.glService.authorizeFinanceAccess(userId, existing.schoolId);

    if (auth.isCampusRestricted && existing.campusId && existing.campusId !== auth.authorizedCampusId) {
      throw new ForbiddenException("Access denied: Credit note belongs to another campus.");
    }

    if (existing.status !== FinCreditNoteStatus.ISSUED) {
      throw new BadRequestException(
        `Cannot void credit note in ${existing.status} status. Only ISSUED credit notes can be voided.`
      );
    }

    return db.$transaction(async (tx) => {
      // 1. Lock invoice
      const invoice = await this.creditNotesRepo.lockInvoiceForCreditNote(existing.invoiceId, tx);
      if (!invoice) {
        throw new NotFoundException(`Target invoice ${existing.invoiceId} not found.`);
      }

      const creditAmount = Number(existing.amount);

      // 2. Resolve Accounts for Compensating Reversal Journal
      const coaList = await tx.finAccount.findMany({
        where: { schoolId: auth.schoolId, isActive: true },
      });
      const coaMap = new Map(coaList.map((a) => [a.code, a]));

      const acctAR = coaMap.get("1200");
      if (!acctAR) {
        throw new BadRequestException("Accounts Receivable (1200) not found in Chart of Accounts.");
      }

      let revenueAccount = coaMap.get("4010");
      if (existing.journalEntry && existing.journalEntry.lines) {
        const originalDebitLine = existing.journalEntry.lines.find(
          (l) => Number(l.debit) > 0
        );
        if (originalDebitLine) {
          const matched = coaList.find((a) => a.id === originalDebitLine.accountId);
          if (matched) revenueAccount = matched;
        }
      }

      if (!revenueAccount) {
        revenueAccount = coaList.find((a) => a.category === FinAccountCategory.REVENUE);
      }

      if (!revenueAccount) {
        throw new BadRequestException("Active Revenue account not found for reversal.");
      }

      // 3. Resolve Active Accounting Period
      const now = new Date();
      let activePeriod = await tx.finAccountingPeriod.findFirst({
        where: {
          schoolId: auth.schoolId,
          status: "OPEN",
          startDate: { lte: now },
          endDate: { gte: now },
        },
      });

      if (!activePeriod) {
        activePeriod = await tx.finAccountingPeriod.findFirst({
          where: { schoolId: auth.schoolId, status: "OPEN" },
          orderBy: { startDate: "desc" },
        });
      }

      if (!activePeriod) {
        throw new BadRequestException("No OPEN accounting period found for school.");
      }

      // 4. Post Compensating Reversal Journal Entry
      const reversalJournalNumber = await this.sequenceService.nextSequenceNumber(
        auth.tenantId,
        auth.schoolId,
        "JRN",
        now.getFullYear(),
        tx
      );

      await tx.finJournalEntry.create({
        data: {
          tenantId: auth.tenantId,
          schoolId: auth.schoolId,
          campusId: existing.campusId || null,
          entryNumber: reversalJournalNumber,
          sourceType: FinJournalSourceType.CREDIT_NOTE,
          sourceId: existing.id,
          periodId: activePeriod.id,
          entryDate: now,
          description: `Compensating reversal for voided credit note ${existing.creditNoteNumber}: ${dto.voidReason}`,
          postedByUserId: userId,
          isPosted: true,
          lines: {
            create: [
              {
                tenantId: auth.tenantId,
                schoolId: auth.schoolId,
                accountId: acctAR.id,
                debit: creditAmount,
                credit: 0.0,
                description: `Debit AR line - Reversal of Credit Note ${existing.creditNoteNumber}`,
              },
              {
                tenantId: auth.tenantId,
                schoolId: auth.schoolId,
                accountId: revenueAccount.id,
                debit: 0.0,
                credit: creditAmount,
                description: `Credit revenue line - Reversal of Credit Note ${existing.creditNoteNumber}`,
              },
            ],
          },
        },
      });

      // 5. Restore Invoice Total Amount, Balance and Status
      const restoredTotalAmount = Number(invoice.totalAmount) + creditAmount;
      const restoredBalance = Number(invoice.balanceRemaining) + creditAmount;
      const paidAmount = Number(invoice.paidAmount);
      let newInvoiceStatus: FinInvoiceStatus;

      if (restoredBalance <= 0) {
        newInvoiceStatus = FinInvoiceStatus.PAID;
      } else if (paidAmount > 0) {
        newInvoiceStatus = FinInvoiceStatus.PARTIALLY_PAID;
      } else {
        newInvoiceStatus = FinInvoiceStatus.ISSUED;
      }

      await tx.finInvoice.update({
        where: { id: invoice.id },
        data: {
          totalAmount: restoredTotalAmount,
          balanceRemaining: restoredBalance,
          status: newInvoiceStatus,
        },
      });

      // Audit Log for Invoice Balance Recovery
      await tx.finInvoiceAuditLog.create({
        data: {
          tenantId: auth.tenantId,
          schoolId: auth.schoolId,
          invoiceId: invoice.id,
          previousStatus: invoice.status,
          newStatus: newInvoiceStatus,
          action: "CREDIT_NOTE_VOIDED",
          reason: `Credit note ${existing.creditNoteNumber} voided. Restored ${creditAmount} NGN balance: ${dto.voidReason}`,
          performedById: userId,
          metadata: {
            creditNoteId: existing.id,
            creditNoteNumber: existing.creditNoteNumber,
            voidReason: dto.voidReason,
            restoredBalance,
          },
        },
      });

      // 6. Transition Credit Note to VOIDED
      return tx.finCreditNote.update({
        where: { id: creditNoteId },
        data: {
          status: FinCreditNoteStatus.VOIDED,
          voidedById: userId,
          voidedAt: now,
          voidReason: dto.voidReason,
        },
        include: {
          invoice: true,
          student: true,
          campus: true,
          school: true,
        },
      });
    });
  }

  async getCreditNote(userId: string, creditNoteId: string) {
    const creditNote = await this.creditNotesRepo.findCreditNoteById(creditNoteId);
    if (!creditNote) {
      throw new NotFoundException(`Credit note ${creditNoteId} not found.`);
    }

    const auth = await this.glService.authorizeFinanceAccess(userId, creditNote.schoolId);

    if (auth.isCampusRestricted && creditNote.campusId && creditNote.campusId !== auth.authorizedCampusId) {
      throw new ForbiddenException("Access denied: Credit note belongs to another campus.");
    }

    return creditNote;
  }

  async listCreditNotes(userId: string, queryDto: QueryCreditNotesDto) {
    const auth = await this.glService.authorizeFinanceAccess(userId, queryDto.schoolId);

    const effectiveCampusId = auth.isCampusRestricted
      ? (auth.authorizedCampusId || undefined)
      : queryDto.campusId;

    return this.creditNotesRepo.findCreditNotes({
      tenantId: auth.tenantId,
      schoolId: auth.schoolId,
      campusId: effectiveCampusId,
      invoiceId: queryDto.invoiceId,
      studentId: queryDto.studentId,
      status: queryDto.status,
      search: queryDto.search,
      fromDate: queryDto.fromDate,
      toDate: queryDto.toDate,
      page: queryDto.page,
      limit: queryDto.limit,
    });
  }

  async getCreditNotePdf(userId: string, creditNoteId: string): Promise<Buffer> {
    const creditNote = await this.getCreditNote(userId, creditNoteId);
    const school = await db.school.findUnique({
      where: { id: creditNote.schoolId },
      select: { id: true, name: true, code: true },
    });
    return this.pdfEngine.generateCreditNotePdf({
      ...creditNote,
      school: school || { name: 'Springfield Academy', code: 'SCH-SPF' },
    });
  }
}
