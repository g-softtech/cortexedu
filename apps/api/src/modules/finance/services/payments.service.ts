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
  FinPaymentChannel,
  FinPaymentSettlementStatus,
  FinPaymentVerificationMethod,
  FinPaymentReconciliationStatus,
  FinInvoiceStatus,
  FinJournalSourceType,
  FinAccountingPeriodStatus,
  FinAccountCategory,
} from "@schoolos/database";
import { PaymentsRepository } from "../repositories/payments.repository.js";
import { FinanceRepository } from "../repositories/finance.repository.js";
import { InvoicesRepository } from "../repositories/invoices.repository.js";
import { GeneralLedgerService } from "./general-ledger.service.js";
import { SequenceService } from "./sequence.service.js";
import {
  RecordPaymentDto,
  ConfirmPaymentDto,
  AllocatePaymentDto,
  QueryPaymentsDto,
  IssueReceiptDto,
  QueryReceiptsDto,
} from "../dto/payment.dto.js";

@Injectable()
export class PaymentsService {
  constructor(
    private readonly paymentsRepo: PaymentsRepository,
    private readonly financeRepo: FinanceRepository,
    private readonly invoicesRepo: InvoicesRepository,
    private readonly glService: GeneralLedgerService,
    private readonly sequenceService: SequenceService
  ) {}

  /**
   * Record a payment across any authorized payment channel.
   * Handles idempotency, reference validation, immediate or pending confirmation,
   * atomic invoice allocations, and double-entry GL journal posting.
   */
  async recordPayment(userId: string, dto: RecordPaymentDto) {
    const auth = await this.glService.authorizeFinanceAccess(userId, dto.schoolId);

    // 1. Idempotency Check
    if (dto.idempotencyKey) {
      const existing = await this.paymentsRepo.findPaymentByIdempotencyKey(
        auth.schoolId,
        dto.idempotencyKey
      );
      if (existing) {
        return {
          ...existing,
          isIdempotentReplay: true,
        };
      }
    }

    // 2. Validate Student & Campus Scoping
    const student = await db.student.findFirst({
      where: { tenantId: auth.tenantId, schoolId: auth.schoolId, id: dto.studentId },
    });
    if (!student) {
      throw new NotFoundException("Student not found in this school.");
    }

    const paymentCampusId = dto.campusId || student.currentCampusId || null;
    if (auth.isCampusRestricted && paymentCampusId && paymentCampusId !== auth.authorizedCampusId) {
      throw new ForbiddenException(
        "Access denied: You are not authorized to record payments for another campus."
      );
    }

    // 3. Channel & Reference Validation
    if (dto.channel !== FinPaymentChannel.CASH) {
      if (!dto.transactionReference || dto.transactionReference.trim().length === 0) {
        throw new BadRequestException(
          `Transaction reference is mandatory for payment channel ${dto.channel}.`
        );
      }
      const existingRef = await this.paymentsRepo.findPaymentByTransactionReference(
        auth.schoolId,
        dto.transactionReference.trim()
      );
      if (existingRef) {
        throw new ConflictException(
          `A payment with transaction reference ${dto.transactionReference} has already been recorded in this school.`
        );
      }
    }

    // 4. Deposited Account Resolution
    let depositedAccount;
    if (dto.depositedAccountId) {
      depositedAccount = await this.financeRepo.findAccountById(
        auth.tenantId,
        auth.schoolId,
        dto.depositedAccountId
      );
      if (!depositedAccount) {
        throw new NotFoundException("Deposited account not found in this school.");
      }
      if (depositedAccount.category !== FinAccountCategory.ASSET) {
        throw new BadRequestException(
          "Deposited account must be an Asset account (e.g. 1010 Bank or 1020 Cashier Till)."
        );
      }
    } else {
      const defaultCode = dto.channel === FinPaymentChannel.CASH ? "1020" : "1010";
      depositedAccount = await this.financeRepo.findAccountByCode(
        auth.tenantId,
        auth.schoolId,
        defaultCode
      );
      if (!depositedAccount) {
        throw new BadRequestException(
          `Default liquid asset account (${defaultCode}) not found in chart of accounts.`
        );
      }
    }

    // 5. Core Accounts & Open Accounting Period
    const arAccount = await this.financeRepo.findAccountByCode(auth.tenantId, auth.schoolId, "1200");
    if (!arAccount) {
      throw new BadRequestException("Accounts Receivable account (1200) not found in school chart of accounts.");
    }

    const unappliedAccount = await this.financeRepo.findAccountByCode(auth.tenantId, auth.schoolId, "2020");
    if (!unappliedAccount) {
      throw new BadRequestException("Unapplied Payments Clearing account (2020) not found in school chart of accounts.");
    }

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
        "No active OPEN accounting period found. Confirmed payments cannot be posted without an open accounting period."
      );
    }

    // 6. Settlement Status Determination
    const isCash = dto.channel === FinPaymentChannel.CASH;
    const initialStatus = isCash
      ? FinPaymentSettlementStatus.CONFIRMED
      : FinPaymentSettlementStatus.PENDING_CLEARANCE;
    const verificationMethod = isCash
      ? FinPaymentVerificationMethod.CASHIER_VERIFIED
      : null;

    const currentYear = new Date().getFullYear();
    const paymentAmount = Number(dto.amount);
    const paymentDate = dto.paymentDate ? new Date(dto.paymentDate) : new Date();

    // 7. Atomic Payment Execution inside Transaction
    return db.$transaction(async (tx) => {
      // Allocate Monotonic Payment Number
      const paymentNumber = await this.sequenceService.nextSequenceNumber(
        auth.tenantId,
        auth.schoolId,
        "PMT",
        currentYear,
        tx
      );

      // Create Payment Header
      const payment = await this.paymentsRepo.createPayment(
        {
          tenantId: auth.tenantId,
          schoolId: auth.schoolId,
          campusId: paymentCampusId,
          studentId: dto.studentId,
          paymentNumber,
          channel: dto.channel,
          settlementStatus: initialStatus,
          verificationMethod,
          reconciliationStatus: FinPaymentReconciliationStatus.UNRECONCILED,
          amount: paymentAmount,
          allocatedAmount: 0,
          unallocatedAmount: paymentAmount,
          refundedAmount: 0,
          currency: dto.currency || "NGN",
          depositedAccountId: depositedAccount.id,
          transactionReference: dto.transactionReference?.trim() || null,
          idempotencyKey: dto.idempotencyKey || null,
          payerName: dto.payerName.trim(),
          payerPhone: dto.payerPhone?.trim() || null,
          payerEmail: dto.payerEmail?.trim() || null,
          payerRelationship: dto.payerRelationship?.trim() || null,
          paymentDate,
          confirmedAt: isCash ? new Date() : null,
          confirmedById: isCash ? auth.userId : null,
          notes: dto.notes || null,
          receivedById: auth.userId,
        },
        tx
      );

      // If Payment is CONFIRMED (e.g. CASH), perform allocations and post GL journal
      let totalAllocated = 0;
      const createdAllocations = [];

      if (payment.settlementStatus === FinPaymentSettlementStatus.CONFIRMED) {
        // A. Explicit Allocations
        if (dto.allocations && dto.allocations.length > 0) {
          let sumRequested = 0;
          for (const item of dto.allocations) {
            sumRequested += Number(item.amount);
          }
          if (sumRequested > paymentAmount) {
            throw new BadRequestException(
              `Total requested allocations (${sumRequested.toFixed(2)}) exceed payment amount (${paymentAmount.toFixed(2)}).`
            );
          }

          for (const item of dto.allocations) {
            const allocAmount = Number(item.amount);
            const invoice = await tx.finInvoice.findFirst({
              where: { schoolId: auth.schoolId, id: item.invoiceId },
            });
            if (!invoice) {
              throw new NotFoundException(`Invoice ${item.invoiceId} not found in this school.`);
            }
            if (invoice.status === FinInvoiceStatus.VOIDED) {
              throw new BadRequestException(`Cannot allocate payment to voided invoice ${invoice.invoiceNumber}.`);
            }
            if (invoice.studentId !== dto.studentId) {
              throw new BadRequestException(
                `Invoice ${invoice.invoiceNumber} debtor does not match payment student.`
              );
            }
            if (invoice.campusId && paymentCampusId && invoice.campusId !== paymentCampusId) {
              throw new BadRequestException(
                `Invoice ${invoice.invoiceNumber} campus does not match payment campus.`
              );
            }
            if (allocAmount > Number(invoice.balanceRemaining)) {
              throw new BadRequestException(
                `Allocation amount (${allocAmount}) exceeds invoice ${invoice.invoiceNumber} remaining balance (${Number(invoice.balanceRemaining)}).`
              );
            }

            // Create Allocation
            const allocation = await this.paymentsRepo.createAllocation(
              {
                tenantId: auth.tenantId,
                schoolId: auth.schoolId,
                paymentId: payment.id,
                invoiceId: invoice.id,
                allocatedAmount: allocAmount,
                allocatedById: auth.userId,
                notes: `Cashier payment allocation from ${paymentNumber}`,
              },
              tx
            );
            createdAllocations.push(allocation);

            // Update Invoice balance and status
            const newPaid = Number(invoice.paidAmount) + allocAmount;
            const newBalance = Number(invoice.totalAmount) - newPaid;
            const newStatus =
              newBalance <= 0
                ? FinInvoiceStatus.PAID
                : FinInvoiceStatus.PARTIALLY_PAID;

            await tx.finInvoice.update({
              where: { id: invoice.id },
              data: {
                paidAmount: newPaid,
                balanceRemaining: newBalance,
                status: newStatus,
              },
            });

            totalAllocated += allocAmount;
          }
        }
        // B. Auto-Allocation (FIFO)
        else if (dto.autoAllocate) {
          const openInvoices = await tx.finInvoice.findMany({
            where: {
              schoolId: auth.schoolId,
              studentId: dto.studentId,
              status: { in: [FinInvoiceStatus.ISSUED, FinInvoiceStatus.PARTIALLY_PAID] },
              ...(paymentCampusId ? { OR: [{ campusId: paymentCampusId }, { campusId: null }] } : {}),
            },
            orderBy: [{ dueDate: "asc" }, { issueDate: "asc" }],
          });

          let remainingToAllocate = paymentAmount;
          for (const invoice of openInvoices) {
            if (remainingToAllocate <= 0) break;
            const invBalance = Number(invoice.balanceRemaining);
            if (invBalance <= 0) continue;

            const allocAmount = Math.min(remainingToAllocate, invBalance);
            const allocation = await this.paymentsRepo.createAllocation(
              {
                tenantId: auth.tenantId,
                schoolId: auth.schoolId,
                paymentId: payment.id,
                invoiceId: invoice.id,
                allocatedAmount: allocAmount,
                allocatedById: auth.userId,
                notes: `Auto FIFO allocation from ${paymentNumber}`,
              },
              tx
            );
            createdAllocations.push(allocation);

            const newPaid = Number(invoice.paidAmount) + allocAmount;
            const newBalance = Number(invoice.totalAmount) - newPaid;
            const newStatus =
              newBalance <= 0
                ? FinInvoiceStatus.PAID
                : FinInvoiceStatus.PARTIALLY_PAID;

            await tx.finInvoice.update({
              where: { id: invoice.id },
              data: {
                paidAmount: newPaid,
                balanceRemaining: newBalance,
                status: newStatus,
              },
            });

            totalAllocated += allocAmount;
            remainingToAllocate -= allocAmount;
          }
        }

        // Update Payment Balances
        const unallocatedAmount = paymentAmount - totalAllocated;
        if (totalAllocated > 0) {
          await this.paymentsRepo.updatePayment(
            payment.id,
            {
              allocatedAmount: totalAllocated,
              unallocatedAmount,
            },
            tx
          );
        }

        // Post Balanced Journal Entry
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
          // Debit: Deposited Liquid Account (1010 or 1020) for full payment amount
          {
            tenantId: auth.tenantId,
            schoolId: auth.schoolId,
            accountId: depositedAccount.id,
            debit: paymentAmount,
            credit: 0,
            description: `Payment ${paymentNumber} deposit (${depositedAccount.name})`,
          },
        ];

        // Credit: Accounts Receivable (1200) for allocated amount
        if (totalAllocated > 0) {
          journalLines.push({
            tenantId: auth.tenantId,
            schoolId: auth.schoolId,
            accountId: arAccount.id,
            debit: 0,
            credit: totalAllocated,
            description: `AR settlement - Payment ${paymentNumber}`,
          });
        }

        // Credit: Unapplied Payments Clearing (2020) for excess unallocated amount
        if (unallocatedAmount > 0) {
          journalLines.push({
            tenantId: auth.tenantId,
            schoolId: auth.schoolId,
            accountId: unappliedAccount.id,
            debit: 0,
            credit: unallocatedAmount,
            description: `Unapplied credit held - Payment ${paymentNumber}`,
          });
        }

        const journalEntry = await this.financeRepo.createJournalEntryWithLines(
          {
            tenant: { connect: { id: auth.tenantId } },
            school: { connect: { tenantId_id: { tenantId: auth.tenantId, id: auth.schoolId } } },
            period: { connect: { id: openPeriod.id } },
            ...(paymentCampusId ? { campus: { connect: { id: paymentCampusId } } } : {}),
            entryNumber: journalNumber,
            description: `Cashier payment received from ${dto.payerName} (${paymentNumber})`,
            postedByUserId: auth.userId,
            sourceType: FinJournalSourceType.PAYMENT,
            sourceId: payment.id,
            isPosted: true,
          },
          journalLines,
          tx
        );

        // Link journal entry to payment
        await this.paymentsRepo.updatePayment(
          payment.id,
          { journalEntryId: journalEntry.id },
          tx
        );

        return {
          ...payment,
          allocatedAmount: totalAllocated,
          unallocatedAmount,
          journalEntryId: journalEntry.id,
          allocations: createdAllocations,
        };
      }

      return {
        ...payment,
        allocations: [],
      };
    });
  }

  /**
   * Confirm an unconfirmed payment (e.g. Bank Transfer or POS clearance).
   * Transitions settlementStatus to CONFIRMED and posts balanced GL entries.
   */
  async confirmPayment(userId: string, paymentId: string, dto: ConfirmPaymentDto) {
    const payment = await db.finPayment.findUnique({
      where: { id: paymentId },
      include: { depositedAccount: true },
    });
    if (!payment) {
      throw new NotFoundException("Payment record not found.");
    }

    const auth = await this.glService.authorizeFinanceAccess(userId, payment.schoolId);

    if (auth.isCampusRestricted && payment.campusId && payment.campusId !== auth.authorizedCampusId) {
      throw new ForbiddenException("Access denied: You are not authorized to confirm payments for another campus.");
    }

    if (payment.settlementStatus === FinPaymentSettlementStatus.CONFIRMED) {
      return {
        ...payment,
        isAlreadyConfirmed: true,
      };
    }

    if (
      payment.settlementStatus === FinPaymentSettlementStatus.FAILED ||
      payment.settlementStatus === FinPaymentSettlementStatus.CANCELLED
    ) {
      throw new BadRequestException(
        `Cannot confirm a payment with status ${payment.settlementStatus}.`
      );
    }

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
        "No active OPEN accounting period found. Cannot confirm payment without an open period."
      );
    }

    const unappliedAccount = await this.financeRepo.findAccountByCode(auth.tenantId, auth.schoolId, "2020");
    if (!unappliedAccount) {
      throw new BadRequestException("Unapplied Payments Clearing account (2020) not found in chart of accounts.");
    }

    const currentYear = new Date().getFullYear();
    const paymentAmount = Number(payment.amount);

    return db.$transaction(async (tx) => {
      // Lock payment row
      await tx.$queryRawUnsafe(
        `SELECT "id" FROM "fin_payments" WHERE "id" = $1 FOR UPDATE`,
        paymentId
      );

      // Allocate Journal Number
      const journalNumber = await this.sequenceService.nextSequenceNumber(
        auth.tenantId,
        auth.schoolId,
        "JRN",
        currentYear,
        tx
      );

      // Balanced Journal Entry: Debit 1010/1020, Credit 2020
      const confirmJournalLines = [
        {
          tenantId: auth.tenantId,
          schoolId: auth.schoolId,
          accountId: payment.depositedAccountId,
          debit: paymentAmount,
          credit: 0,
          description: `Confirmed funds deposited (${payment.depositedAccount.name})`,
        },
        {
          tenantId: auth.tenantId,
          schoolId: auth.schoolId,
          accountId: unappliedAccount.id,
          debit: 0,
          credit: paymentAmount,
          description: `Unapplied credit held awaiting allocation (${payment.paymentNumber})`,
        },
      ];

      const journalEntry = await this.financeRepo.createJournalEntryWithLines(
        {
          tenant: { connect: { id: auth.tenantId } },
          school: { connect: { tenantId_id: { tenantId: auth.tenantId, id: auth.schoolId } } },
          period: { connect: { id: openPeriod.id } },
          ...(payment.campusId ? { campus: { connect: { id: payment.campusId } } } : {}),
          entryNumber: journalNumber,
          description: `Settlement confirmed for payment ${payment.paymentNumber} (${dto.verificationMethod})`,
          postedByUserId: auth.userId,
          sourceType: FinJournalSourceType.PAYMENT,
          sourceId: payment.id,
          isPosted: true,
        },
        confirmJournalLines,
        tx
      );

      // Update payment
      return this.paymentsRepo.updatePayment(
        payment.id,
        {
          settlementStatus: FinPaymentSettlementStatus.CONFIRMED,
          verificationMethod: dto.verificationMethod,
          confirmedAt: new Date(),
          confirmedById: auth.userId,
          journalEntryId: journalEntry.id,
          ...(dto.notes ? { notes: payment.notes ? `${payment.notes}\n${dto.notes}` : dto.notes } : {}),
        },
        tx
      );
    });
  }

  /**
   * Allocate unapplied funds from a confirmed payment to target invoices.
   * Decrements unappliedAmount, increments allocatedAmount, reduces invoice balances,
   * transitions invoice status, and posts balanced re-allocation GL entry (Debit 2020, Credit 1200).
   */
  async allocatePayment(userId: string, paymentId: string, dto: AllocatePaymentDto) {
    const payment = await db.finPayment.findUnique({
      where: { id: paymentId },
    });
    if (!payment) {
      throw new NotFoundException("Payment record not found.");
    }

    const auth = await this.glService.authorizeFinanceAccess(userId, payment.schoolId);

    if (auth.isCampusRestricted && payment.campusId && payment.campusId !== auth.authorizedCampusId) {
      throw new ForbiddenException("Access denied: You are not authorized to allocate payments for another campus.");
    }

    if (payment.settlementStatus !== FinPaymentSettlementStatus.CONFIRMED) {
      throw new BadRequestException(
        `Cannot allocate payment with status ${payment.settlementStatus}. Only CONFIRMED payments can be allocated.`
      );
    }

    let totalRequested = 0;
    for (const item of dto.allocations) {
      totalRequested += Number(item.amount);
    }

    if (totalRequested > Number(payment.unallocatedAmount)) {
      throw new BadRequestException(
        `Total requested allocations (${totalRequested.toFixed(2)}) exceed available unallocated payment balance (${Number(payment.unallocatedAmount).toFixed(2)}).`
      );
    }

    const arAccount = await this.financeRepo.findAccountByCode(auth.tenantId, auth.schoolId, "1200");
    if (!arAccount) {
      throw new BadRequestException("Accounts Receivable account (1200) not found in chart of accounts.");
    }

    const unappliedAccount = await this.financeRepo.findAccountByCode(auth.tenantId, auth.schoolId, "2020");
    if (!unappliedAccount) {
      throw new BadRequestException("Unapplied Payments Clearing account (2020) not found in chart of accounts.");
    }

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
        "No active OPEN accounting period found. Allocation cannot be journalized without an open period."
      );
    }

    const currentYear = new Date().getFullYear();

    return db.$transaction(async (tx) => {
      // Lock payment row
      await tx.$queryRawUnsafe(
        `SELECT "id" FROM "fin_payments" WHERE "id" = $1 FOR UPDATE`,
        paymentId
      );

      const createdAllocations = [];

      for (const item of dto.allocations) {
        const allocAmount = Number(item.amount);
        const invoice = await tx.finInvoice.findFirst({
          where: { schoolId: auth.schoolId, id: item.invoiceId },
        });
        if (!invoice) {
          throw new NotFoundException(`Invoice ${item.invoiceId} not found in this school.`);
        }
        if (invoice.status === FinInvoiceStatus.VOIDED) {
          throw new BadRequestException(`Cannot allocate to voided invoice ${invoice.invoiceNumber}.`);
        }
        if (invoice.studentId !== payment.studentId) {
          throw new BadRequestException(`Invoice ${invoice.invoiceNumber} student does not match payment student.`);
        }
        if (invoice.campusId && payment.campusId && invoice.campusId !== payment.campusId) {
          throw new BadRequestException(`Invoice ${invoice.invoiceNumber} campus does not match payment campus.`);
        }
        if (allocAmount > Number(invoice.balanceRemaining)) {
          throw new BadRequestException(
            `Allocation amount (${allocAmount}) exceeds invoice ${invoice.invoiceNumber} remaining balance (${Number(invoice.balanceRemaining)}).`
          );
        }

        const allocation = await this.paymentsRepo.createAllocation(
          {
            tenantId: auth.tenantId,
            schoolId: auth.schoolId,
            paymentId: payment.id,
            invoiceId: invoice.id,
            allocatedAmount: allocAmount,
            allocatedById: auth.userId,
            notes: dto.notes || `Post-settlement allocation from ${payment.paymentNumber}`,
          },
          tx
        );
        createdAllocations.push(allocation);

        // Update Invoice
        const newPaid = Number(invoice.paidAmount) + allocAmount;
        const newBalance = Number(invoice.totalAmount) - newPaid;
        const newStatus =
          newBalance <= 0
            ? FinInvoiceStatus.PAID
            : FinInvoiceStatus.PARTIALLY_PAID;

        await tx.finInvoice.update({
          where: { id: invoice.id },
          data: {
            paidAmount: newPaid,
            balanceRemaining: newBalance,
            status: newStatus,
          },
        });
      }

      // Update Payment balances
      const newAllocated = Number(payment.allocatedAmount) + totalRequested;
      const newUnallocated = Number(payment.unallocatedAmount) - totalRequested;

      await this.paymentsRepo.updatePayment(
        payment.id,
        {
          allocatedAmount: newAllocated,
          unallocatedAmount: newUnallocated,
        },
        tx
      );

      // Post Re-allocation Journal Entry: Debit 2020 (Clearing), Credit 1200 (AR)
      const journalNumber = await this.sequenceService.nextSequenceNumber(
        auth.tenantId,
        auth.schoolId,
        "JRN",
        currentYear,
        tx
      );

      const reallocJournalLines = [
        {
          tenantId: auth.tenantId,
          schoolId: auth.schoolId,
          accountId: unappliedAccount.id,
          debit: totalRequested,
          credit: 0,
          description: `Discharge unapplied credit (${payment.paymentNumber})`,
        },
        {
          tenantId: auth.tenantId,
          schoolId: auth.schoolId,
          accountId: arAccount.id,
          debit: 0,
          credit: totalRequested,
          description: `AR settlement via unapplied credit (${payment.paymentNumber})`,
        },
      ];

      await this.financeRepo.createJournalEntryWithLines(
        {
          tenant: { connect: { id: auth.tenantId } },
          school: { connect: { tenantId_id: { tenantId: auth.tenantId, id: auth.schoolId } } },
          period: { connect: { id: openPeriod.id } },
          ...(payment.campusId ? { campus: { connect: { id: payment.campusId } } } : {}),
          entryNumber: journalNumber,
          description: `Allocation of unapplied credit from ${payment.paymentNumber} to invoices`,
          postedByUserId: auth.userId,
          sourceType: FinJournalSourceType.PAYMENT,
          sourceId: payment.id,
          isPosted: true,
        },
        reallocJournalLines,
        tx
      );

      return {
        paymentId: payment.id,
        allocatedAmount: newAllocated,
        unallocatedAmount: newUnallocated,
        allocations: createdAllocations,
      };
    });
  }

  /**
   * Get a single payment record by ID with allocations, deposited account, and journal entry.
   */
  async getPayment(userId: string, schoolId: string, paymentId: string) {
    const auth = await this.glService.authorizeFinanceAccess(userId, schoolId);

    const payment = await this.paymentsRepo.findPaymentById(auth.schoolId, paymentId);
    if (!payment) {
      throw new NotFoundException("Payment record not found.");
    }

    if (auth.isCampusRestricted && payment.campusId && payment.campusId !== auth.authorizedCampusId) {
      throw new ForbiddenException("Access denied: You are not authorized to view payments for another campus.");
    }

    return payment;
  }

  /**
   * Query and list payments with filters and pagination.
   */
  async listPayments(userId: string, dto: QueryPaymentsDto) {
    const auth = await this.glService.authorizeFinanceAccess(userId, dto.schoolId);

    const effectiveCampusId = auth.isCampusRestricted
      ? auth.authorizedCampusId
      : dto.campusId || null;

    return this.paymentsRepo.findPayments({
      tenantId: auth.tenantId,
      schoolId: auth.schoolId,
      campusId: effectiveCampusId,
      studentId: dto.studentId,
      channel: dto.channel,
      settlementStatus: dto.settlementStatus,
      reconciliationStatus: dto.reconciliationStatus,
      fromDate: dto.fromDate,
      toDate: dto.toDate,
      page: dto.page,
      limit: dto.limit,
    });
  }

  // =========================================================================
  // RECEIPTS & BRANDED PRINT SERVICE (PHASE 2D.3)
  // =========================================================================

  /**
   * Issue official receipt for a CONFIRMED payment.
   * If receipt already exists, idempotently returns the existing official receipt.
   * Enforces that payment must be CONFIRMED, campus isolation, and sequential numbering REC-YYYY-XXXXXX.
   */
  async issueReceipt(userId: string, paymentId: string, dto?: IssueReceiptDto) {
    const payment = await db.finPayment.findUnique({
      where: { id: paymentId },
      include: {
        student: true,
        receipts: true,
      },
    });
    if (!payment) {
      throw new NotFoundException("Payment record not found.");
    }

    const auth = await this.glService.authorizeFinanceAccess(userId, payment.schoolId);

    if (auth.isCampusRestricted && payment.campusId && payment.campusId !== auth.authorizedCampusId) {
      throw new ForbiddenException("Access denied: You are not authorized to issue receipts for another campus.");
    }

    if (payment.settlementStatus !== FinPaymentSettlementStatus.CONFIRMED) {
      throw new BadRequestException(
        `Cannot issue receipt for payment with status ${payment.settlementStatus}. Only CONFIRMED payments can have receipts issued.`
      );
    }

    // Idempotent duplicate protection: Check if receipt already exists for this payment
    const existingReceipt = await this.paymentsRepo.findReceiptByPaymentId(payment.schoolId, payment.id);
    if (existingReceipt) {
      return {
        ...this.formatReceiptResponse(existingReceipt),
        isAlreadyIssued: true,
      };
    }

    const currentYear = new Date().getFullYear();

    return db.$transaction(async (tx) => {
      // Row lock payment to prevent concurrent receipt issuance races
      await tx.$queryRawUnsafe(
        `SELECT "id" FROM "fin_payments" WHERE "id" = $1 FOR UPDATE`,
        paymentId
      );

      // Re-check after lock
      const lockedExisting = await tx.finPaymentReceipt.findFirst({
        where: { schoolId: auth.schoolId, paymentId },
      });
      if (lockedExisting) {
        const fullLocked = await this.paymentsRepo.findReceiptById(auth.schoolId, lockedExisting.id, tx);
        return {
          ...this.formatReceiptResponse(fullLocked!),
          isAlreadyIssued: true,
        };
      }

      // Generate sequential receipt number: REC-YYYY-XXXXXX
      const receiptNumber = await this.sequenceService.nextSequenceNumber(
        auth.tenantId,
        auth.schoolId,
        "REC",
        currentYear,
        tx
      );

      const receipt = await this.paymentsRepo.createReceipt(
        {
          tenantId: auth.tenantId,
          schoolId: auth.schoolId,
          campusId: payment.campusId,
          paymentId: payment.id,
          receiptNumber,
          receiptDate: new Date(),
          totalAmount: payment.amount,
          currency: payment.currency || "NGN",
          payerName: payment.payerName,
          issuedById: auth.userId,
          notes: dto?.notes || `Official payment receipt for ${payment.paymentNumber}`,
        },
        tx
      );

      const fullReceipt = await this.paymentsRepo.findReceiptById(auth.schoolId, receipt.id, tx);
      return this.formatReceiptResponse(fullReceipt!);
    });
  }

  /**
   * Get receipt by receipt ID.
   */
  async getReceipt(userId: string, receiptId: string) {
    const receipt = await db.finPaymentReceipt.findUnique({
      where: { id: receiptId },
      select: { schoolId: true, campusId: true },
    });
    if (!receipt) {
      throw new NotFoundException("Receipt not found.");
    }

    const auth = await this.glService.authorizeFinanceAccess(userId, receipt.schoolId);
    if (auth.isCampusRestricted && receipt.campusId && receipt.campusId !== auth.authorizedCampusId) {
      throw new ForbiddenException("Access denied: You are not authorized to view receipts for another campus.");
    }

    const fullReceipt = await this.paymentsRepo.findReceiptById(receipt.schoolId, receiptId);
    if (!fullReceipt) {
      throw new NotFoundException("Receipt details not found.");
    }
    return this.formatReceiptResponse(fullReceipt);
  }

  /**
   * Get official receipt by payment ID.
   */
  async getPaymentReceipt(userId: string, paymentId: string) {
    const payment = await db.finPayment.findUnique({
      where: { id: paymentId },
      select: { schoolId: true, campusId: true },
    });
    if (!payment) {
      throw new NotFoundException("Payment record not found.");
    }

    const auth = await this.glService.authorizeFinanceAccess(userId, payment.schoolId);
    if (auth.isCampusRestricted && payment.campusId && payment.campusId !== auth.authorizedCampusId) {
      throw new ForbiddenException("Access denied: You are not authorized to view receipts for another campus.");
    }

    const receipt = await this.paymentsRepo.findReceiptByPaymentId(payment.schoolId, paymentId);
    if (!receipt) {
      throw new NotFoundException(`No official receipt has been issued for payment ${paymentId}.`);
    }
    return this.formatReceiptResponse(receipt);
  }

  /**
   * Query and list receipts with filters and pagination.
   */
  async listReceipts(userId: string, dto: QueryReceiptsDto) {
    const auth = await this.glService.authorizeFinanceAccess(userId, dto.schoolId);

    const effectiveCampusId = auth.isCampusRestricted
      ? (auth.authorizedCampusId || undefined)
      : dto.campusId;

    return this.paymentsRepo.findReceipts({
      tenantId: auth.tenantId,
      schoolId: auth.schoolId,
      campusId: effectiveCampusId,
      studentId: dto.studentId,
      search: dto.search,
      fromDate: dto.fromDate,
      toDate: dto.toDate,
      page: dto.page,
      limit: dto.limit,
    });
  }

  /**
   * Format comprehensive branded receipt response with breakdown.
   */
  private formatReceiptResponse(receipt: any) {
    const payment = receipt.payment;
    const allocations = (payment?.allocations || []).map((alloc: any) => ({
      allocationId: alloc.id,
      invoiceId: alloc.invoiceId,
      invoiceNumber: alloc.invoice?.invoiceNumber,
      amountApplied: Number(alloc.allocatedAmount),
      invoiceTotal: Number(alloc.invoice?.totalAmount || 0),
      invoicePaidAmount: Number(alloc.invoice?.paidAmount || 0),
      invoiceBalanceRemaining: Number(alloc.invoice?.balanceRemaining || 0),
      invoiceStatus: alloc.invoice?.status,
      termName: alloc.invoice?.term?.name,
      items: (alloc.invoice?.items || []).map((item: any) => ({
        description: item.description || item.name,
        feeType: item.category || item.feeType,
        amount: Number(item.subtotalAmount || item.unitAmount || item.amount || 0),
      })),
    }));

    return {
      id: receipt.id,
      receiptNumber: receipt.receiptNumber,
      receiptDate: receipt.receiptDate,
      totalAmount: Number(receipt.totalAmount),
      currency: receipt.currency,
      payerName: receipt.payerName,
      payerRelationship: payment?.payerRelationship,
      payerPhone: payment?.payerPhone,
      payerEmail: payment?.payerEmail,
      channel: payment?.channel,
      transactionReference: payment?.transactionReference,
      notes: receipt.notes,
      issuedById: receipt.issuedById,
      createdAt: receipt.createdAt,
      payment: {
        id: payment?.id,
        paymentNumber: payment?.paymentNumber,
        paymentDate: payment?.paymentDate,
        amount: Number(payment?.amount || 0),
        allocatedAmount: Number(payment?.allocatedAmount || 0),
        unallocatedAmount: Number(payment?.unallocatedAmount || 0),
        settlementStatus: payment?.settlementStatus,
      },
      student: payment?.student
        ? {
            id: payment.student.id,
            admissionNumber: payment.student.studentNumber,
            studentNumber: payment.student.studentNumber,
            firstName: payment.student.firstName,
            lastName: payment.student.lastName,
          }
        : null,
      allocations,
      unappliedAmount: Number(payment?.unallocatedAmount || 0),
      school: receipt.school
        ? {
            id: receipt.school.id,
            name: receipt.school.name,
            code: receipt.school.code,
          }
        : null,
      campus: receipt.campus
        ? {
            id: receipt.campus.id,
            name: receipt.campus.name,
            code: receipt.campus.code,
          }
        : null,
    };
  }
}
