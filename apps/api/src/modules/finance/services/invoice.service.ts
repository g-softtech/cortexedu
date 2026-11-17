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
  FinInvoiceStatus,
  FinFeeCategory,
  FinAccountCategory,
  FinJournalSourceType,
  FinAccountingPeriodStatus,
} from "@schoolos/database";
import { InvoicesRepository } from "../repositories/invoices.repository.js";
import { FinanceRepository } from "../repositories/finance.repository.js";
import { GeneralLedgerService } from "./general-ledger.service.js";
import { SequenceService } from "./sequence.service.js";
import { FinancePdfEngineService } from "./finance-pdf-engine.service.js";
import {
  CreateAdHocInvoiceDto,
  VoidInvoiceDto,
  QueryInvoicesDto,
} from "../dto/invoice.dto.js";

@Injectable()
export class InvoiceService {
  constructor(
    private readonly invoicesRepo: InvoicesRepository,
    private readonly financeRepo: FinanceRepository,
    private readonly glService: GeneralLedgerService,
    private readonly sequenceService: SequenceService,
    private readonly pdfEngine: FinancePdfEngineService
  ) {}

  /**
   * Create and issue an individual student ad-hoc invoice.
   */
  async createAdHocInvoice(userId: string, dto: CreateAdHocInvoiceDto) {
    const auth = await this.glService.authorizeFinanceAccess(userId, dto.schoolId);

    // 1. Idempotency Check
    if (dto.idempotencyKey) {
      const existing = await db.finInvoice.findFirst({
        where: { schoolId: auth.schoolId, idempotencyKey: dto.idempotencyKey },
        include: {
          student: true,
          items: { include: { revenueAccount: true } },
          journalEntry: true,
        },
      });
      if (existing) {
        return {
          ...existing,
          isIdempotentReplay: true,
        };
      }
    }

    // 2. Validate Student & Academic Context
    const student = await db.student.findFirst({
      where: { tenantId: auth.tenantId, schoolId: auth.schoolId, id: dto.studentId },
    });
    if (!student) {
      throw new NotFoundException("Student not found in this school.");
    }

    if (auth.isCampusRestricted) {
      const studentCampusId = dto.campusId || student.currentCampusId;
      if (studentCampusId && studentCampusId !== auth.authorizedCampusId) {
        throw new ForbiddenException(
          "Access denied: You are not authorized to bill students of another campus."
        );
      }
    }

    const [academicYear, term] = await Promise.all([
      db.academicYear.findFirst({ where: { tenantId: auth.tenantId, schoolId: auth.schoolId, id: dto.academicYearId } }),
      db.academicTerm.findFirst({ where: { tenantId: auth.tenantId, schoolId: auth.schoolId, id: dto.termId } }),
    ]);

    if (!academicYear) throw new NotFoundException("Academic year not found in this school.");
    if (!term) throw new NotFoundException("Academic term not found in this school.");

    // 3. Validate Line Items
    if (!dto.items || dto.items.length === 0) {
      throw new BadRequestException("An invoice must contain at least one line item.");
    }

    // 4. Check Tuition Restriction (Section 6.1 & 6.2)
    const hasTuition = dto.items.some((it) => it.category === FinFeeCategory.TUITION);
    if (hasTuition && !dto.replacedInvoiceId) {
      throw new BadRequestException(
        "Ad-hoc invoice is strictly forbidden from billing custom TUITION without a valid voided replacement invoice reference (TUITION_REQUIRES_VOIDED_REPLACEMENT)."
      );
    }

    // 5. Validate Revenue Accounts (Section 6.3)
    const verifiedItems: Array<{
      dtoItem: typeof dto.items[0];
      account: { id: string; code: string; name: string };
      subtotal: Prisma.Decimal;
    }> = [];

    let totalInvoiceAmount = new Prisma.Decimal(0);

    for (const it of dto.items) {
      const acc = await this.financeRepo.findAccountById(auth.tenantId, auth.schoolId, it.revenueAccountId);
      if (!acc || !acc.isActive) {
        throw new BadRequestException(`Revenue account ${it.revenueAccountId} is invalid or inactive.`);
      }

      // Permitted categories: REVENUE or LIABILITY with code '2030'
      const isAllowedCategory =
        acc.category === FinAccountCategory.REVENUE ||
        (acc.category === FinAccountCategory.LIABILITY && acc.code === "2030");

      if (!isAllowedCategory) {
        throw new BadRequestException(
          `Disallowed invoice account category (${acc.category}): only Revenue accounts or Deferred Revenue (2030) permitted.`
        );
      }

      const qty = it.quantity || 1;
      const subtotal = new Prisma.Decimal(it.unitAmount).mul(qty);
      totalInvoiceAmount = totalInvoiceAmount.add(subtotal);

      verifiedItems.push({
        dtoItem: it,
        account: { id: acc.id, code: acc.code, name: acc.name },
        subtotal,
      });
    }

    // 6. Verify Accounts Receivable Account
    const arAccount = await this.financeRepo.findAccountByCode(auth.tenantId, auth.schoolId, "1200");
    if (!arAccount) {
      throw new BadRequestException("Accounts Receivable account (1200) not found in school chart of accounts.");
    }

    // 7. Verify Open Accounting Period
    const openPeriod = await db.finAccountingPeriod.findFirst({
      where: {
        tenantId: auth.tenantId,
        schoolId: auth.schoolId,
        status: FinAccountingPeriodStatus.OPEN,
      },
      orderBy: { startDate: "desc" },
    });

    if (!openPeriod) {
      throw new BadRequestException(
        "No active OPEN accounting period found for this school. Invoices cannot be posted to closed periods."
      );
    }

    const currentYear = new Date().getFullYear();
    const dueDate = new Date(dto.dueDate);
    const invoiceCampusId = dto.campusId || student.currentCampusId || null;

    // 8. Atomic Invoice Creation & Journal Posting inside Transaction
    return db.$transaction(async (tx) => {
      let replacedOriginalNumber = "";

      // Concurrency-Safe Replacement Validation (Section 6.2)
      if (dto.replacedInvoiceId) {
        const lockedOriginal = await this.invoicesRepo.findInvoiceByIdForUpdate(
          auth.schoolId,
          dto.replacedInvoiceId,
          tx
        );

        if (!lockedOriginal) {
          throw new NotFoundException("Original invoice for replacement not found.");
        }

        if (lockedOriginal.status !== FinInvoiceStatus.VOIDED) {
          throw new BadRequestException("Cannot replace an invoice that is not formally voided.");
        }

        if (lockedOriginal.studentId !== dto.studentId) {
          throw new BadRequestException("Replacement invoice student does not match original voided invoice debtor.");
        }

        if (lockedOriginal.academicYearId !== dto.academicYearId || lockedOriginal.termId !== dto.termId) {
          throw new BadRequestException(
            "Replacement invoice academic session and term must match the original voided invoice."
          );
        }

        // Layer 1 & 2: Check active replacement uniqueness
        const existingReplacement = await tx.finInvoice.findFirst({
          where: {
            schoolId: auth.schoolId,
            replacedInvoiceId: dto.replacedInvoiceId,
            status: { not: FinInvoiceStatus.VOIDED },
          },
        });

        if (existingReplacement) {
          throw new ConflictException(
            `An active replacement invoice (${existingReplacement.invoiceNumber}) already exists for voided invoice ${lockedOriginal.invoiceNumber}.`
          );
        }

        if (!dto.justification || dto.justification.trim().length < 15) {
          throw new BadRequestException(
            "Administrative justification must be at least 15 characters long if replacing a voided invoice."
          );
        }

        replacedOriginalNumber = lockedOriginal.invoiceNumber;
      }

      // Allocate Monotonic Invoice Number
      const invoiceNumber = await this.sequenceService.nextSequenceNumber(
        auth.tenantId,
        auth.schoolId,
        "INV",
        currentYear,
        tx
      );

      // Create FinInvoice
      const invoice = await this.invoicesRepo.createInvoice(
        {
          tenantId: auth.tenantId,
          schoolId: auth.schoolId,
          campusId: invoiceCampusId,
          studentId: dto.studentId,
          academicYearId: dto.academicYearId,
          termId: dto.termId,
          replacedInvoiceId: dto.replacedInvoiceId || null,
          idempotencyKey: dto.idempotencyKey || null,
          invoiceNumber,
          status: FinInvoiceStatus.DRAFT,
          issueDate: new Date(),
          dueDate,
          currency: "NGN",
          subtotalAmount: totalInvoiceAmount,
          discountAmount: 0,
          totalAmount: totalInvoiceAmount,
          paidAmount: 0,
          balanceRemaining: totalInvoiceAmount,
          notes: dto.notes || null,
          createdById: auth.userId,
        },
        tx
      );

      // Create Line Items
      for (const vi of verifiedItems) {
        await this.invoicesRepo.createInvoiceItem(
          {
            tenantId: auth.tenantId,
            schoolId: auth.schoolId,
            invoiceId: invoice.id,
            revenueAccountId: vi.account.id,
            revenueAccountCode: vi.account.code,
            name: vi.dtoItem.name,
            category: vi.dtoItem.category,
            quantity: vi.dtoItem.quantity || 1,
            unitAmount: vi.dtoItem.unitAmount,
            subtotalAmount: vi.subtotal,
            description: vi.dtoItem.description || null,
          },
          tx
        );
      }

      // Allocate Journal Number & Post Balanced Entry
      const journalNumber = await this.sequenceService.nextSequenceNumber(
        auth.tenantId,
        auth.schoolId,
        "JRN",
        currentYear,
        tx
      );

      const journalLines: Array<{
        tenantId: string;
        schoolId: string;
        accountId: string;
        debit: number;
        credit: number;
        description: string;
      }> = [
        // Debit: Accounts Receivable (1200)
        {
          tenantId: auth.tenantId,
          schoolId: auth.schoolId,
          accountId: arAccount.id,
          debit: Number(totalInvoiceAmount),
          credit: 0,
          description: `Accounts Receivable - Invoice ${invoiceNumber}`,
        },
      ];

      // Credit: Each line item revenue account
      for (const vi of verifiedItems) {
        journalLines.push({
          tenantId: auth.tenantId,
          schoolId: auth.schoolId,
          accountId: vi.account.id,
          debit: 0,
          credit: Number(vi.subtotal),
          description: `${vi.dtoItem.name} (${vi.account.code})`,
        });
      }

      const journalEntry = await this.financeRepo.createJournalEntryWithLines(
        {
          tenant: { connect: { id: auth.tenantId } },
          school: { connect: { tenantId_id: { tenantId: auth.tenantId, id: auth.schoolId } } },
          period: { connect: { id: openPeriod.id } },
          ...(invoiceCampusId ? { campus: { connect: { id: invoiceCampusId } } } : {}),
          entryNumber: journalNumber,
          description: dto.replacedInvoiceId
            ? `Replacement invoice for voided ${replacedOriginalNumber} (${invoiceNumber})`
            : `Ad-hoc invoice for student ${student.studentNumber} (${invoiceNumber})`,
          entryDate: new Date(),
          postedAt: new Date(),
          postedByUserId: auth.userId,
          sourceType: FinJournalSourceType.INVOICE,
          sourceId: invoice.id,
          isPosted: true,
        },
        journalLines,
        tx
      );

      // Link journalEntryId to invoice and transition to ISSUED
      await this.invoicesRepo.updateInvoice(
        invoice.id,
        { journalEntryId: journalEntry.id, status: FinInvoiceStatus.ISSUED },
        tx
      );

      // Audit Log for new invoice
      const auditReason = dto.replacedInvoiceId
        ? `Replacement of voided invoice ${replacedOriginalNumber}: ${dto.justification}`
        : "Ad-hoc student invoice issued";

      await this.invoicesRepo.createInvoiceAuditLog(
        {
          tenantId: auth.tenantId,
          schoolId: auth.schoolId,
          invoiceId: invoice.id,
          previousStatus: null,
          newStatus: FinInvoiceStatus.ISSUED,
          action: "ISSUED",
          reason: auditReason,
          performedById: auth.userId,
          metadata: {
            replacedInvoiceId: dto.replacedInvoiceId || null,
            journalEntryNumber: journalNumber,
          },
        },
        tx
      );

      // If replacing, record audit log on original voided invoice as well
      if (dto.replacedInvoiceId) {
        await this.invoicesRepo.createInvoiceAuditLog(
          {
            tenantId: auth.tenantId,
            schoolId: auth.schoolId,
            invoiceId: dto.replacedInvoiceId,
            previousStatus: FinInvoiceStatus.VOIDED,
            newStatus: FinInvoiceStatus.VOIDED,
            action: "REPLACED",
            reason: `Active replacement issued as ${invoiceNumber}: ${dto.justification}`,
            performedById: auth.userId,
            metadata: {
              replacementInvoiceId: invoice.id,
              replacementInvoiceNumber: invoiceNumber,
            },
          },
          tx
        );
      }

      return this.invoicesRepo.findInvoiceById(auth.tenantId, auth.schoolId, invoice.id, tx);
    });
  }

  /**
   * Authorized voiding of an unpaid invoice with mandatory justification & exact GL reversal.
   */
  async voidInvoice(userId: string, invoiceId: string, dto: VoidInvoiceDto) {
    const auth = await this.glService.authorizeFinanceAccess(userId, dto.schoolId);

    if (!dto.reason || dto.reason.trim().length < 10) {
      throw new BadRequestException("Audit void reason must be at least 10 characters long.");
    }

    return db.$transaction(async (tx) => {
      // 1. Lock invoice row FOR UPDATE
      const invoice = await this.invoicesRepo.findInvoiceByIdForUpdate(
        auth.schoolId,
        invoiceId,
        tx
      );

      if (!invoice) {
        throw new NotFoundException("Invoice not found.");
      }

      if (auth.isCampusRestricted) {
        const fullInvoice = await tx.finInvoice.findUnique({ where: { id: invoiceId } });
        if (fullInvoice?.campusId && fullInvoice.campusId !== auth.authorizedCampusId) {
          throw new ForbiddenException("Access denied: You cannot void an invoice for another campus.");
        }
      }

      if (invoice.status === FinInvoiceStatus.VOIDED) {
        throw new BadRequestException("Invoice is already voided.");
      }

      // 2. Lockout on paid invoices (Section 12.2 Scenario 13)
      if (Number(invoice.paidAmount) > 0) {
        throw new BadRequestException(
          "Cannot void an invoice with payments. A credit note or refund must be used (CANNOT_VOID_PAID_INVOICE_REQUIRES_CREDIT_NOTE)."
        );
      }

      // 3. Exact Compensating GL Reversal
      if (invoice.journalEntryId) {
        const originalEntry = await tx.finJournalEntry.findFirst({
          where: { id: invoice.journalEntryId, schoolId: auth.schoolId },
          include: { lines: true },
        });

        if (originalEntry && originalEntry.isPosted && !originalEntry.isReversed) {
          const openPeriod = await tx.finAccountingPeriod.findFirst({
            where: {
              tenantId: auth.tenantId,
              schoolId: auth.schoolId,
              status: FinAccountingPeriodStatus.OPEN,
            },
            orderBy: { startDate: "desc" },
          });

          if (!openPeriod) {
            throw new BadRequestException(
              "Cannot post compensating GL reversal: No active OPEN accounting period found."
            );
          }

          const currentYear = new Date().getFullYear();
          const reversalNumber = await this.sequenceService.nextSequenceNumber(
            auth.tenantId,
            auth.schoolId,
            "JRN",
            currentYear,
            tx
          );

          // Invert debits and credits
          const reversedLines = originalEntry.lines.map((l) => ({
            tenantId: auth.tenantId,
            schoolId: auth.schoolId,
            accountId: l.accountId,
            debit: Number(l.credit),
            credit: Number(l.debit),
            description: `Reversal of ${originalEntry.entryNumber}: ${dto.reason}`,
          }));

          await this.financeRepo.createJournalEntryWithLines(
            {
              tenant: { connect: { id: auth.tenantId } },
              school: { connect: { tenantId_id: { tenantId: auth.tenantId, id: auth.schoolId } } },
              period: { connect: { id: openPeriod.id } },
              ...(originalEntry.campusId ? { campus: { connect: { id: originalEntry.campusId } } } : {}),
              entryNumber: reversalNumber,
              description: `Compensating reversal for invoice ${invoice.invoiceNumber}: ${dto.reason}`,
              entryDate: new Date(),
              postedAt: new Date(),
              postedByUserId: auth.userId,
              sourceType: FinJournalSourceType.INVOICE,
              sourceId: invoice.id,
              isPosted: true,
            },
            reversedLines,
            tx
          );

          await this.financeRepo.markJournalReversed(originalEntry.id, tx);
        }
      }

      // 4. Update Invoice Status to VOIDED
      const voidedAt = new Date();
      await this.invoicesRepo.updateInvoice(
        invoice.id,
        {
          status: FinInvoiceStatus.VOIDED,
          voidReason: dto.reason,
          voidedAt,
          voidedById: auth.userId,
        },
        tx
      );

      // 5. Append Audit Log
      await this.invoicesRepo.createInvoiceAuditLog(
        {
          tenantId: auth.tenantId,
          schoolId: auth.schoolId,
          invoiceId: invoice.id,
          previousStatus: invoice.status,
          newStatus: FinInvoiceStatus.VOIDED,
          action: "VOIDED",
          reason: dto.reason,
          performedById: auth.userId,
        },
        tx
      );

      return this.invoicesRepo.findInvoiceById(auth.tenantId, auth.schoolId, invoice.id, tx);
    });
  }

  /**
   * Query invoices with multi-criteria filters.
   */
  async getInvoices(userId: string, query: QueryInvoicesDto) {
    const auth = await this.glService.authorizeFinanceAccess(userId, query.schoolId);

    const campusFilter = auth.isCampusRestricted
      ? auth.authorizedCampusId || undefined
      : query.campusId;

    return this.invoicesRepo.findInvoices(auth.tenantId, auth.schoolId, {
      ...query,
      campusId: campusFilter,
    });
  }

  /**
   * Retrieve invoice detail by ID.
   */
  async getInvoiceById(userId: string, schoolId: string, invoiceId: string) {
    const auth = await this.glService.authorizeFinanceAccess(userId, schoolId);

    const invoice = await this.invoicesRepo.findInvoiceById(auth.tenantId, auth.schoolId, invoiceId);
    if (!invoice) {
      throw new NotFoundException("Invoice not found.");
    }

    if (auth.isCampusRestricted && invoice.campusId && invoice.campusId !== auth.authorizedCampusId) {
      throw new ForbiddenException("Access denied: You are not authorized to view invoices for another campus.");
    }

    return invoice;
  }

  /**
   * Debtor summary for a student.
   */
  async getStudentDebtorSummary(userId: string, schoolId: string, studentId: string, termId?: string) {
    const auth = await this.glService.authorizeFinanceAccess(userId, schoolId);
    return this.invoicesRepo.getStudentDebtorSummary(auth.tenantId, auth.schoolId, studentId, termId);
  }

  /**
   * Generate official PDF document for invoice.
   */
  async getInvoicePdf(userId: string, schoolId: string | undefined, invoiceId: string): Promise<Buffer> {
    let targetSchoolId = schoolId;
    if (!targetSchoolId) {
      const inv = await db.finInvoice.findUnique({
        where: { id: invoiceId },
        select: { schoolId: true },
      });
      targetSchoolId = inv?.schoolId || "";
    }
    const invoice = await this.getInvoiceById(userId, targetSchoolId, invoiceId);
    const school = await db.school.findUnique({
      where: { id: invoice.schoolId },
      select: { id: true, name: true, code: true },
    });
    return this.pdfEngine.generateInvoicePdf({
      ...invoice,
      school: school || { name: 'Springfield Academy', code: 'SCH-SPF' },
    });
  }
}
