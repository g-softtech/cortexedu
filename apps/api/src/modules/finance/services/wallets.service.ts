import {
  Injectable,
  Optional,
  BadRequestException,
  NotFoundException,
  ForbiddenException,
  ConflictException,
} from "@nestjs/common";
import {
  db,
  Prisma,
  FinWalletStatus,
  FinWalletTransactionType,
  FinWalletTransactionDirection,
  FinWalletTransactionStatus,
  FinPaymentChannel,
  FinPaymentSettlementStatus,
  FinPaymentVerificationMethod,
  FinPaymentReconciliationStatus,
  FinInvoiceStatus,
  FinJournalSourceType,
  FinAccountingPeriodStatus,
  FinAccountCategory,
  FinNormalBalance,
} from "@schoolos/database";
import { WalletsRepository } from "../repositories/wallets.repository.js";
import { FinanceRepository } from "../repositories/finance.repository.js";
import { InvoicesRepository } from "../repositories/invoices.repository.js";
import { GeneralLedgerService } from "./general-ledger.service.js";
import { SequenceService } from "./sequence.service.js";
import {
  CreateWalletDto,
  TopUpWalletDto,
  SpendWalletDto,
  WithdrawWalletDto,
  UpdateWalletStatusDto,
  QueryWalletsDto,
  QueryWalletTransactionsDto,
} from "../dto/wallet.dto.js";

import { PaymentAllocationHelperService } from "./payment-allocation-helper.service.js";

@Injectable()
export class WalletsService {
  private readonly allocationHelper: PaymentAllocationHelperService;

  constructor(
    private readonly walletsRepo: WalletsRepository,
    private readonly financeRepo: FinanceRepository,
    private readonly invoicesRepo: InvoicesRepository,
    private readonly glService: GeneralLedgerService,
    private readonly sequenceService: SequenceService,
    @Optional() allocationHelper?: PaymentAllocationHelperService
  ) {
    this.allocationHelper = allocationHelper || new PaymentAllocationHelperService();
  }

  /**
   * Helper to ensure Canonical Account 2050 (Family Wallet Stored-Value Liability) exists
   */
  private async ensureWalletLiabilityAccount(tenantId: string, schoolId: string, tx?: Prisma.TransactionClient) {
    const client = tx || db;
    let account = await client.finAccount.findFirst({
      where: { tenantId, schoolId, code: "2050" },
    });

    if (!account) {
      account = await client.finAccount.create({
        data: {
          tenantId,
          schoolId,
          code: "2050",
          name: "Family Wallet Stored-Value Liability",
          category: FinAccountCategory.LIABILITY,
          normalBalance: FinNormalBalance.CREDIT,
          description: "Advance customer deposits held in trust for family fee settlement.",
          isActive: true,
        },
      });
    }

    return account;
  }

  /**
   * Create or activate a Family Wallet for a guardian
   */
  async createWallet(userId: string, dto: CreateWalletDto) {
    const auth = await this.glService.authorizeFinanceAccess(userId, dto.schoolId);

    const guardian = await db.guardian.findFirst({
      where: { id: dto.guardianId, tenantId: auth.tenantId },
    });
    if (!guardian) {
      throw new NotFoundException("Guardian not found in this organization.");
    }

    const existing = await this.walletsRepo.findWalletByGuardianId(
      auth.tenantId,
      auth.schoolId,
      dto.guardianId
    );
    if (existing) {
      throw new ConflictException("A family wallet already exists for this guardian in this school.");
    }

    const currentYear = new Date().getFullYear();
    const walletNumber = await this.sequenceService.nextSequenceNumber(
      auth.tenantId,
      auth.schoolId,
      "WAL",
      currentYear
    );

    return this.walletsRepo.createWallet({
      tenantId: auth.tenantId,
      schoolId: auth.schoolId,
      guardianId: dto.guardianId,
      walletNumber,
      status: FinWalletStatus.ACTIVE,
      currency: "NGN",
      balance: 0.0,
      createdById: userId,
    });
  }

  /**
   * List wallets with filters and pagination
   */
  async getWallets(userId: string, dto: QueryWalletsDto) {
    const auth = await this.glService.authorizeFinanceAccess(userId, dto.schoolId);
    return this.walletsRepo.findWallets(auth.tenantId, auth.schoolId, {
      guardianId: dto.guardianId,
      status: dto.status,
      search: dto.search,
      page: dto.page,
      limit: dto.limit,
    });
  }

  /**
   * Get wallet details with eligible wards and recent transactions
   */
  async getWalletById(userId: string, schoolId: string, walletId: string) {
    const auth = await this.glService.authorizeFinanceAccess(userId, schoolId);

    const wallet = await this.walletsRepo.findWalletById(auth.tenantId, auth.schoolId, walletId);
    if (!wallet) {
      throw new NotFoundException("Family wallet not found.");
    }

    const wards = await this.walletsRepo.findEligibleWards(auth.tenantId, auth.schoolId, wallet.guardianId);

    return {
      ...wallet,
      eligibleWards: wards,
    };
  }

  /**
   * Get wallet transactions
   */
  async getWalletTransactions(userId: string, dto: QueryWalletTransactionsDto) {
    const auth = await this.glService.authorizeFinanceAccess(userId, dto.schoolId);
    return this.walletsRepo.findWalletTransactions(auth.tenantId, auth.schoolId, {
      walletId: dto.walletId,
      type: dto.type,
      status: dto.status,
      page: dto.page,
      limit: dto.limit,
    });
  }

  /**
   * Top-Up / Fund Family Wallet
   */
  async topUpWallet(userId: string, walletId: string, dto: TopUpWalletDto) {
    const auth = await this.glService.authorizeFinanceAccess(userId, dto.schoolId);

    // 1. Idempotency Check
    if (dto.idempotencyKey) {
      const existing = await this.walletsRepo.findTransactionByIdempotencyKey(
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

    // 2. Reference validation for non-cash channels
    if (dto.channel !== FinPaymentChannel.CASH) {
      if (!dto.reference || dto.reference.trim().length === 0) {
        throw new BadRequestException(`External transaction reference is mandatory for payment channel ${dto.channel}.`);
      }
    }

    const amount = Number(dto.amount);
    if (amount <= 0) {
      throw new BadRequestException("Top-up amount must be strictly greater than zero.");
    }

    const currentYear = new Date().getFullYear();

    return db.$transaction(async (tx) => {
      // 3. Acquire Wallet Row Lock
      const [wallet] = await tx.$queryRaw<Array<{ id: string; status: FinWalletStatus; balance: string }>>`
        SELECT id, status, balance FROM "fin_family_wallets"
        WHERE id = ${walletId} AND "tenantId" = ${auth.tenantId} AND "schoolId" = ${auth.schoolId}
        FOR UPDATE;
      `;
      if (!wallet) {
        throw new NotFoundException("Family wallet not found.");
      }

      if (wallet.status !== FinWalletStatus.ACTIVE) {
        throw new BadRequestException(`Cannot top up wallet in ${wallet.status} status.`);
      }

      // 4. Validate Linked Payment & Duplicate Callback Protection
      let debitAccountId: string;
      let debitDescription: string;
      let linkedPayment: any = null;

      if (dto.paymentId) {
        // Acquire Row Lock on Linked Payment
        const [paymentRow] = await tx.$queryRaw<Array<{
          id: string;
          tenantId: string;
          schoolId: string;
          paymentNumber: string;
          settlementStatus: FinPaymentSettlementStatus;
          unallocatedAmount: string;
          walletFundedAmount: string;
        }>>`
          SELECT id, "tenantId", "schoolId", "paymentNumber", "settlementStatus", "unallocatedAmount", "walletFundedAmount"
          FROM "fin_payments"
          WHERE id = ${dto.paymentId}
          FOR UPDATE;
        `;
        if (!paymentRow || paymentRow.tenantId !== auth.tenantId || paymentRow.schoolId !== auth.schoolId) {
          throw new NotFoundException("Linked funding payment not found.");
        }
        if (paymentRow.settlementStatus !== FinPaymentSettlementStatus.CONFIRMED) {
          throw new BadRequestException(
            `Cannot fund wallet from payment with settlement status ${paymentRow.settlementStatus}. Only CONFIRMED payments can fund a wallet.`
          );
        }

        const availableUnapplied = Number(paymentRow.unallocatedAmount);
        if (availableUnapplied <= 0) {
          throw new BadRequestException(
            `Payment ${paymentRow.paymentNumber} has already been fully used to fund a wallet or has no remaining unapplied balance. Duplicate funding is rejected.`
          );
        }

        if (amount > availableUnapplied) {
          throw new BadRequestException(
            `Top-up amount (₦${amount.toLocaleString()}) exceeds payment available unapplied balance (₦${availableUnapplied.toLocaleString()}).`
          );
        }

        // Direct Subledger Update: transfer from unallocatedAmount into walletFundedAmount
        const newUnallocated = Number((availableUnapplied - amount).toFixed(2));
        const newWalletFunded = Number((Number(paymentRow.walletFundedAmount || 0) + amount).toFixed(2));

        await tx.finPayment.update({
          where: { id: paymentRow.id },
          data: {
            unallocatedAmount: newUnallocated,
            walletFundedAmount: newWalletFunded,
          },
        });

        linkedPayment = paymentRow;

        // Account 2020: Unapplied Payments Clearing
        // The original receipt was already recognized when payment was confirmed (Dr 1010/1020, Cr 2020).
        // Wallet funding reclassifies the clearing credit to wallet stored-value liability without a second Dr to 1010/1020.
        const acct2020 = await tx.finAccount.findFirst({
          where: { tenantId: auth.tenantId, schoolId: auth.schoolId, code: "2020" },
        });
        if (!acct2020) {
          throw new BadRequestException("Unapplied Payments Clearing account 2020 not found in chart of accounts.");
        }
        debitAccountId = acct2020.id;
        debitDescription = `Reclassify unapplied payment ${linkedPayment.paymentNumber} to wallet`;
      } else {
        // Standalone Top-Up (Genuinely new deposit at cash desk or bank)
        if (dto.channel !== FinPaymentChannel.CASH && dto.reference) {
          const existingRefTx = await tx.finWalletTransaction.findFirst({
            where: {
              schoolId: auth.schoolId,
              reference: dto.reference.trim(),
              type: FinWalletTransactionType.CREDIT_TOPUP,
            },
          });
          if (existingRefTx) {
            throw new BadRequestException(
              `Duplicate funding callback rejected. A top-up with reference "${dto.reference.trim()}" already exists (${existingRefTx.transactionNumber}).`
            );
          }
        }

        // Authoritative COA for direct liquid deposit:
        // 1010 — School Operating Bank Account
        // 1020 — Cash-in-Hand / Cashier Till
        const liquidCode = dto.channel === FinPaymentChannel.CASH ? "1020" : "1010";
        const liquidAcct = await tx.finAccount.findFirst({
          where: { tenantId: auth.tenantId, schoolId: auth.schoolId, code: liquidCode },
        });
        if (!liquidAcct) {
          throw new BadRequestException(`Asset account ${liquidCode} not found in chart of accounts.`);
        }
        debitAccountId = liquidAcct.id;
        debitDescription = `Deposit via ${dto.channel}`;
      }

      // 5. Ensure Chart of Accounts & Open Period
      const walletLiabilityAcct = await this.ensureWalletLiabilityAccount(auth.tenantId, auth.schoolId, tx);

      const openPeriod = await tx.finAccountingPeriod.findFirst({
        where: { tenantId: auth.tenantId, schoolId: auth.schoolId, status: FinAccountingPeriodStatus.OPEN },
        orderBy: { startDate: "desc" },
      });
      if (!openPeriod) {
        throw new BadRequestException("No active OPEN accounting period found for GL posting.");
      }

      // 6. Post Balanced GL Journal Entry
      // Standalone Cash top-up: Debit 1020 (Cash on Hand) / Credit 2050 (Wallet Liability)
      // Standalone Bank top-up: Debit 1010 (School Operating Bank) / Credit 2050 (Wallet Liability)
      // Confirmed-Payment Reclassification: Debit 2020 (Unapplied Payments Clearing) / Credit 2050 (Wallet Liability)
      const entryNumber = await this.sequenceService.nextSequenceNumber(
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
          campusId: auth.authorizedCampusId || null,
          periodId: openPeriod.id,
          entryNumber,
          entryDate: new Date(),
          sourceType: FinJournalSourceType.WALLET_TRANSACTION,
          description: dto.paymentId
            ? `Family Wallet Top-up from Payment [${linkedPayment.paymentNumber}]`
            : `Family Wallet Top-up [Channel: ${dto.channel}]`,
          postedByUserId: userId,
          isPosted: true,
          postedAt: new Date(),
          lines: {
            create: [
              {
                tenantId: auth.tenantId,
                schoolId: auth.schoolId,
                accountId: debitAccountId,
                debit: amount,
                credit: 0,
                description: debitDescription,
              },
              {
                tenantId: auth.tenantId,
                schoolId: auth.schoolId,
                accountId: walletLiabilityAcct.id,
                debit: 0,
                credit: amount,
                description: `Credit to Family Wallet liability`,
              },
            ],
          },
        },
      });

      // 6. Update Wallet Balance
      const balanceBefore = Number(wallet.balance);
      const balanceAfter = Number((balanceBefore + amount).toFixed(2));

      await this.walletsRepo.updateWalletBalance(walletId, balanceAfter, tx);

      // 7. Record Immutable Wallet Transaction
      const transactionNumber = await this.sequenceService.nextSequenceNumber(
        auth.tenantId,
        auth.schoolId,
        "WTX",
        currentYear,
        tx
      );

      const walletTx = await this.walletsRepo.createTransaction(
        {
          tenantId: auth.tenantId,
          schoolId: auth.schoolId,
          walletId,
          transactionNumber,
          type: FinWalletTransactionType.CREDIT_TOPUP,
          direction: FinWalletTransactionDirection.CREDIT,
          status: FinWalletTransactionStatus.COMPLETED,
          amount,
          balanceBefore,
          balanceAfter,
          channel: dto.channel,
          reference: dto.reference || null,
          paymentId: dto.paymentId || null,
          idempotencyKey: dto.idempotencyKey || null,
          journalEntryId: journalEntry.id,
          notes: dto.notes || null,
          initiatedById: userId,
          verifiedById: userId,
        },
        tx
      );

      return {
        success: true,
        transaction: walletTx,
        newBalance: balanceAfter,
      };
    });
  }

  /**
   * Settle an invoice using Family Wallet pre-funded balance
   */
  async spendWallet(userId: string, walletId: string, dto: SpendWalletDto) {
    const auth = await this.glService.authorizeFinanceAccess(userId, dto.schoolId);

    // 1. Idempotency Check
    if (dto.idempotencyKey) {
      const existing = await this.walletsRepo.findTransactionByIdempotencyKey(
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

    const spendAmount = Number(dto.amount);
    if (spendAmount <= 0) {
      throw new BadRequestException("Spending amount must be strictly greater than zero.");
    }

    const currentYear = new Date().getFullYear();

    return db.$transaction(async (tx) => {
      // 2. Acquire Wallet Row Lock
      const [walletRow] = await tx.$queryRaw<Array<{ id: string; status: FinWalletStatus; balance: string; guardianId: string }>>`
        SELECT id, status, balance, "guardianId" FROM "fin_family_wallets"
        WHERE id = ${walletId} AND "tenantId" = ${auth.tenantId} AND "schoolId" = ${auth.schoolId}
        FOR UPDATE;
      `;
      if (!walletRow) {
        throw new NotFoundException("Family wallet not found.");
      }

      if (walletRow.status !== FinWalletStatus.ACTIVE) {
        throw new BadRequestException(`Cannot spend from wallet in ${walletRow.status} status.`);
      }

      const currentBalance = Number(walletRow.balance);
      if (currentBalance < spendAmount) {
        throw new BadRequestException(
          `Insufficient wallet balance. Available: ₦${currentBalance.toLocaleString()}, requested: ₦${spendAmount.toLocaleString()}.`
        );
      }

      // 3. Inspect Target Invoice
      const invoice = await tx.finInvoice.findFirst({
        where: { id: dto.invoiceId, tenantId: auth.tenantId, schoolId: auth.schoolId },
        include: { student: true },
      });
      if (!invoice) {
        throw new NotFoundException("Invoice not found in this school.");
      }

      if (invoice.status !== FinInvoiceStatus.ISSUED && invoice.status !== FinInvoiceStatus.PARTIALLY_PAID) {
        throw new BadRequestException(`Cannot apply payment to an invoice in ${invoice.status} status.`);
      }

      const balanceRemaining = Number(invoice.balanceRemaining);
      if (spendAmount > balanceRemaining) {
        throw new BadRequestException(
          `Spending amount (₦${spendAmount.toLocaleString()}) exceeds invoice remaining balance (₦${balanceRemaining.toLocaleString()}).`
        );
      }

      // 4. Verify Ward Eligibility (Invoice student MUST be linked to wallet's guardian)
      const isEligibleWard = await tx.studentGuardian.findFirst({
        where: {
          guardianId: walletRow.guardianId,
          studentId: invoice.studentId,
          tenantId: auth.tenantId,
        },
      });
      if (!isEligibleWard) {
        throw new ForbiddenException("Target invoice student is not an eligible ward of this family wallet.");
      }

      // 5. Ensure Core Accounts & Open Period
      const walletLiabilityAcct = await this.ensureWalletLiabilityAccount(auth.tenantId, auth.schoolId, tx);
      const arAcct = await tx.finAccount.findFirst({
        where: { tenantId: auth.tenantId, schoolId: auth.schoolId, code: "1200" },
      });
      if (!arAcct) {
        throw new BadRequestException("Accounts Receivable account (1200) not found in chart of accounts.");
      }

      const openPeriod = await tx.finAccountingPeriod.findFirst({
        where: { tenantId: auth.tenantId, schoolId: auth.schoolId, status: FinAccountingPeriodStatus.OPEN },
        orderBy: { startDate: "desc" },
      });
      if (!openPeriod) {
        throw new BadRequestException("No active OPEN accounting period found for GL posting.");
      }

      // 6. Post Balanced GL Journal Entry:
      // Debit: 2050 (Family Wallet Stored-Value Liability)
      // Credit: 1200 (Accounts Receivable)
      const entryNumber = await this.sequenceService.nextSequenceNumber(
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
          periodId: openPeriod.id,
          entryNumber,
          entryDate: new Date(),
          sourceType: FinJournalSourceType.WALLET_TRANSACTION,
          description: `Family Wallet Invoice Settlement [Invoice: ${invoice.invoiceNumber}]`,
          postedByUserId: userId,
          isPosted: true,
          postedAt: new Date(),
          lines: {
            create: [
              {
                tenantId: auth.tenantId,
                schoolId: auth.schoolId,
                accountId: walletLiabilityAcct.id,
                debit: spendAmount,
                credit: 0,
                description: `Debit Wallet Liability to settle ${invoice.invoiceNumber}`,
              },
              {
                tenantId: auth.tenantId,
                schoolId: auth.schoolId,
                accountId: arAcct.id,
                debit: 0,
                credit: spendAmount,
                description: `Credit AR for ${invoice.invoiceNumber}`,
              },
            ],
          },
        },
      });

      // 7. Record Payment Sub-ledger Row (Channel: WALLET, Confirmed, 100% Allocated)
      const paymentNumber = await this.sequenceService.nextSequenceNumber(
        auth.tenantId,
        auth.schoolId,
        "PMT",
        currentYear,
        tx
      );

      const guardian = await tx.guardian.findUnique({ where: { id: walletRow.guardianId } });
      const payerName = guardian ? `${guardian.firstName} ${guardian.lastName}` : "Family Wallet";

      const payment = await tx.finPayment.create({
        data: {
          tenantId: auth.tenantId,
          schoolId: auth.schoolId,
          campusId: invoice.campusId || null,
          studentId: invoice.studentId,
          paymentNumber,
          channel: FinPaymentChannel.WALLET,
          settlementStatus: FinPaymentSettlementStatus.CONFIRMED,
          verificationMethod: FinPaymentVerificationMethod.CASHIER_VERIFIED,
          reconciliationStatus: FinPaymentReconciliationStatus.RECONCILED,
          reconciledAt: new Date(),
          reconciledById: userId,
          reconciliationNotes: `Settled automatically via Family Wallet [Ref: ${walletId}]`,
          amount: spendAmount,
          allocatedAmount: spendAmount,
          unallocatedAmount: 0.0,
          refundedAmount: 0.0,
          currency: "NGN",
          depositedAccountId: walletLiabilityAcct.id,
          journalEntryId: journalEntry.id,
          payerName,
          payerPhone: guardian?.phone || null,
          payerEmail: guardian?.email || null,
          payerRelationship: isEligibleWard.relationship || "GUARDIAN",
          paymentDate: new Date(),
          confirmedAt: new Date(),
          confirmedById: userId,
          receivedById: userId,
          notes: dto.notes || `Applied from Family Wallet`,
        },
      });

      // 8. Calculate item-level allocations and record Allocation Sub-record
      const itemCalc = await this.allocationHelper.calculateItemAllocationsAndEligibleTuition(
        invoice.id,
        spendAmount,
        {
          schoolId: auth.schoolId,
          requestedItemAllocations: dto.itemAllocations,
          tx,
        }
      );

      const allocation = await tx.finPaymentAllocation.create({
        data: {
          tenantId: auth.tenantId,
          schoolId: auth.schoolId,
          paymentId: payment.id,
          invoiceId: invoice.id,
          allocatedAmount: spendAmount,
          allocatedById: userId,
        },
      });

      if (itemCalc.allocations.length > 0) {
        await this.allocationHelper.persistItemAllocations(tx, {
          tenantId: auth.tenantId,
          schoolId: auth.schoolId,
          allocationId: allocation.id,
          paymentId: payment.id,
          invoiceId: invoice.id,
          allocations: itemCalc.allocations,
        });
      }

      // 9. Update Invoice Balances
      const newPaidAmount = Number((Number(invoice.paidAmount) + spendAmount).toFixed(2));
      const newBalanceRemaining = Number((balanceRemaining - spendAmount).toFixed(2));
      const newStatus = newBalanceRemaining === 0 ? FinInvoiceStatus.PAID : FinInvoiceStatus.PARTIALLY_PAID;

      await tx.finInvoice.update({
        where: { id: invoice.id },
        data: {
          paidAmount: newPaidAmount,
          balanceRemaining: newBalanceRemaining,
          status: newStatus,
        },
      });

      // 10. Issue Official Payment Receipt
      const receiptNumber = await this.sequenceService.nextSequenceNumber(
        auth.tenantId,
        auth.schoolId,
        "REC",
        currentYear,
        tx
      );

      const receipt = await tx.finPaymentReceipt.create({
        data: {
          tenantId: auth.tenantId,
          schoolId: auth.schoolId,
          campusId: invoice.campusId || null,
          paymentId: payment.id,
          receiptNumber,
          receiptDate: new Date(),
          totalAmount: spendAmount,
          currency: "NGN",
          payerName,
          issuedById: userId,
          notes: `Paid via Family Wallet`,
        },
      });

      // 11. Deduct Wallet Balance & Record Immutable Transaction
      const balanceBefore = currentBalance;
      const balanceAfter = Number((balanceBefore - spendAmount).toFixed(2));

      await this.walletsRepo.updateWalletBalance(walletId, balanceAfter, tx);

      const transactionNumber = await this.sequenceService.nextSequenceNumber(
        auth.tenantId,
        auth.schoolId,
        "WTX",
        currentYear,
        tx
      );

      const walletTx = await this.walletsRepo.createTransaction(
        {
          tenantId: auth.tenantId,
          schoolId: auth.schoolId,
          walletId,
          transactionNumber,
          type: FinWalletTransactionType.DEBIT_INVOICE_PAYMENT,
          direction: FinWalletTransactionDirection.DEBIT,
          status: FinWalletTransactionStatus.COMPLETED,
          amount: spendAmount,
          balanceBefore,
          balanceAfter,
          channel: FinPaymentChannel.WALLET,
          paymentId: payment.id,
          invoiceId: invoice.id,
          studentId: invoice.studentId,
          journalEntryId: journalEntry.id,
          idempotencyKey: dto.idempotencyKey || null,
          notes: dto.notes || `Settled ${invoice.invoiceNumber}`,
          initiatedById: userId,
          verifiedById: userId,
        },
        tx
      );

      return {
        success: true,
        transaction: walletTx,
        newBalance: balanceAfter,
        payment,
        receipt,
        invoice: {
          id: invoice.id,
          invoiceNumber: invoice.invoiceNumber,
          paidAmount: newPaidAmount,
          balanceRemaining: newBalanceRemaining,
          status: newStatus,
        },
      };
    });
  }

  /**
   * Withdraw funds from Family Wallet (Return to parent bank or cash)
   */
  async withdrawWallet(userId: string, walletId: string, dto: WithdrawWalletDto) {
    const auth = await this.glService.authorizeFinanceAccess(userId, dto.schoolId);

    if (dto.idempotencyKey) {
      const existing = await this.walletsRepo.findTransactionByIdempotencyKey(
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

    const amount = Number(dto.amount);
    if (amount <= 0) {
      throw new BadRequestException("Withdrawal amount must be strictly greater than zero.");
    }

    const currentYear = new Date().getFullYear();

    return db.$transaction(async (tx) => {
      const [wallet] = await tx.$queryRaw<Array<{ id: string; status: FinWalletStatus; balance: string }>>`
        SELECT id, status, balance FROM "fin_family_wallets"
        WHERE id = ${walletId} AND "tenantId" = ${auth.tenantId} AND "schoolId" = ${auth.schoolId}
        FOR UPDATE;
      `;
      if (!wallet) {
        throw new NotFoundException("Family wallet not found.");
      }

      if (wallet.status !== FinWalletStatus.ACTIVE) {
        throw new BadRequestException(`Cannot withdraw from wallet in ${wallet.status} status.`);
      }

      const currentBalance = Number(wallet.balance);
      if (currentBalance < amount) {
        throw new BadRequestException(
          `Insufficient balance for withdrawal. Available: ₦${currentBalance.toLocaleString()}, requested: ₦${amount.toLocaleString()}.`
        );
      }

      const walletLiabilityAcct = await this.ensureWalletLiabilityAccount(auth.tenantId, auth.schoolId, tx);
      // Authoritative COA:
      // 1010 — School Operating Bank Account
      // 1020 — Cash-in-Hand / Cashier Till
      const liquidCode = dto.channel === FinPaymentChannel.CASH ? "1020" : "1010";
      const liquidAcct = await tx.finAccount.findFirst({
        where: { tenantId: auth.tenantId, schoolId: auth.schoolId, code: liquidCode },
      });
      if (!liquidAcct) {
        throw new BadRequestException(`Asset account ${liquidCode} not found in chart of accounts.`);
      }

      const openPeriod = await tx.finAccountingPeriod.findFirst({
        where: { tenantId: auth.tenantId, schoolId: auth.schoolId, status: FinAccountingPeriodStatus.OPEN },
        orderBy: { startDate: "desc" },
      });
      if (!openPeriod) {
        throw new BadRequestException("No active OPEN accounting period found for GL posting.");
      }

      // Post Balanced GL:
      // Cash withdrawal: Debit 2050 (Wallet Liability) / Credit 1020 (Cash-in-Hand / Till)
      // Bank withdrawal: Debit 2050 (Wallet Liability) / Credit 1010 (School Operating Bank)
      const entryNumber = await this.sequenceService.nextSequenceNumber(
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
          campusId: auth.authorizedCampusId || null,
          periodId: openPeriod.id,
          entryNumber,
          entryDate: new Date(),
          sourceType: FinJournalSourceType.WALLET_TRANSACTION,
          description: `Family Wallet Withdrawal to Parent [Channel: ${dto.channel}]`,
          postedByUserId: userId,
          isPosted: true,
          postedAt: new Date(),
          lines: {
            create: [
              {
                tenantId: auth.tenantId,
                schoolId: auth.schoolId,
                accountId: walletLiabilityAcct.id,
                debit: amount,
                credit: 0,
                description: `Debit Wallet Liability on withdrawal`,
              },
              {
                tenantId: auth.tenantId,
                schoolId: auth.schoolId,
                accountId: liquidAcct.id,
                debit: 0,
                credit: amount,
                description: `Disbursement via ${dto.channel}`,
              },
            ],
          },
        },
      });

      const balanceBefore = currentBalance;
      const balanceAfter = Number((balanceBefore - amount).toFixed(2));

      await this.walletsRepo.updateWalletBalance(walletId, balanceAfter, tx);

      const transactionNumber = await this.sequenceService.nextSequenceNumber(
        auth.tenantId,
        auth.schoolId,
        "WTX",
        currentYear,
        tx
      );

      const walletTx = await this.walletsRepo.createTransaction(
        {
          tenantId: auth.tenantId,
          schoolId: auth.schoolId,
          walletId,
          transactionNumber,
          type: FinWalletTransactionType.DEBIT_WITHDRAWAL,
          direction: FinWalletTransactionDirection.DEBIT,
          status: FinWalletTransactionStatus.COMPLETED,
          amount,
          balanceBefore,
          balanceAfter,
          channel: dto.channel,
          reference: dto.reference || null,
          paymentId: dto.paymentId || null,
          idempotencyKey: dto.idempotencyKey || null,
          journalEntryId: journalEntry.id,
          notes: dto.notes || `Withdrawn by parent`,
          initiatedById: userId,
          verifiedById: userId,
        },
        tx
      );

      return {
        success: true,
        transaction: walletTx,
        newBalance: balanceAfter,
      };
    });
  }

  /**
   * Update Wallet Lifecycle Status (ACTIVE, SUSPENDED, CLOSED)
   */
  async updateWalletStatus(userId: string, walletId: string, dto: UpdateWalletStatusDto) {
    const auth = await this.glService.authorizeFinanceAccess(userId, dto.schoolId);

    const wallet = await this.walletsRepo.findWalletById(auth.tenantId, auth.schoolId, walletId);
    if (!wallet) {
      throw new NotFoundException("Family wallet not found.");
    }

    if (dto.status === FinWalletStatus.CLOSED && Number(wallet.balance) > 0) {
      throw new BadRequestException(
        `Cannot close wallet while it holds an active balance of ₦${Number(wallet.balance).toLocaleString()}. Withdraw or spend funds first.`
      );
    }

    const updated = await this.walletsRepo.updateWalletStatus(walletId, dto.status);

    return {
      success: true,
      wallet: updated,
    };
  }

  /**
   * Get eligible unpaid invoices for all wards linked to this wallet's guardian
   */
  async getEligibleInvoices(userId: string, schoolId: string, walletId: string) {
    const auth = await this.glService.authorizeFinanceAccess(userId, schoolId);

    const wallet = await this.walletsRepo.findWalletById(auth.tenantId, auth.schoolId, walletId);
    if (!wallet) {
      throw new NotFoundException("Family wallet not found.");
    }

    const wards = await this.walletsRepo.findEligibleWards(auth.tenantId, auth.schoolId, wallet.guardianId);
    const wardIds = wards.map((w) => w.id);

    const invoices = await db.finInvoice.findMany({
      where: {
        tenantId: auth.tenantId,
        schoolId: auth.schoolId,
        studentId: { in: wardIds },
        status: { in: [FinInvoiceStatus.ISSUED, FinInvoiceStatus.PARTIALLY_PAID] },
      },
      include: {
        student: true,
        items: true,
      },
      orderBy: { dueDate: "asc" },
    });

    return {
      walletBalance: Number(wallet.balance),
      eligibleWards: wards,
      invoices,
    };
  }

  /**
   * Search eligible guardians for creating family wallets
   */
  async getEligibleGuardians(userId: string, schoolId: string, search?: string) {
    const auth = await this.glService.authorizeFinanceAccess(userId, schoolId);
    return this.walletsRepo.findEligibleGuardians(auth.tenantId, auth.schoolId, search);
  }

  /**
   * Narrow additive extension: Settle a Point-of-Sale / Direct Marketplace purchase from Family Wallet
   * Accepts caller's Prisma transaction client for atomic multi-entity orchestration.
   * Debits GL 2050 (Family Wallet Stored-Value Liability) and Credits GL 4090 (Earned Point-of-Sale / Direct Revenue).
   */
  async spendWalletForPosSale(
    userId: string,
    walletId: string,
    params: {
      tenantId: string;
      schoolId: string;
      amount: number;
      orderNumber: string;
      studentId?: string | null;
      notes?: string | null;
      idempotencyKey?: string | null;
    },
    tx: Prisma.TransactionClient
  ): Promise<{ transaction: any; balanceAfter: number }> {
    const { tenantId, schoolId, amount, orderNumber, studentId, notes, idempotencyKey } = params;

    if (amount <= 0) {
      throw new BadRequestException("POS spend amount must be strictly greater than zero.");
    }

    // 1. Idempotency Check
    if (idempotencyKey) {
      const existing = await tx.finWalletTransaction.findFirst({
        where: { schoolId, idempotencyKey },
      });
      if (existing) {
        return {
          transaction: existing,
          balanceAfter: Number(existing.balanceAfter),
        };
      }
    }

    // 2. Acquire Wallet Row Lock
    const [walletRow] = await tx.$queryRaw<Array<{ id: string; status: FinWalletStatus; balance: string; guardianId: string }>>`
      SELECT id, status, balance, "guardianId" FROM "fin_family_wallets"
      WHERE id = ${walletId} AND "tenantId" = ${tenantId} AND "schoolId" = ${schoolId}
      FOR UPDATE;
    `;
    if (!walletRow) {
      throw new NotFoundException("Family wallet not found.");
    }

    if (walletRow.status !== FinWalletStatus.ACTIVE) {
      throw new BadRequestException(`Cannot spend from wallet in ${walletRow.status} status.`);
    }

    const currentBalance = Number(walletRow.balance);
    if (currentBalance < amount) {
      throw new BadRequestException(
        `Insufficient wallet balance. Available: ₦${currentBalance.toLocaleString()}, requested: ₦${amount.toLocaleString()}.`
      );
    }

    // 3. Ensure Accounts & Open Period
    const walletLiabilityAcct = await this.ensureWalletLiabilityAccount(tenantId, schoolId, tx);

    let posRevenueAcct = await tx.finAccount.findFirst({
      where: { tenantId, schoolId, code: "4090" },
    });
    if (!posRevenueAcct) {
      posRevenueAcct = await tx.finAccount.create({
        data: {
          tenantId,
          schoolId,
          code: "4090",
          name: "Earned Point-of-Sale / Direct Revenue",
          category: FinAccountCategory.REVENUE,
          normalBalance: FinNormalBalance.CREDIT,
          description: "Immediate sales revenue (uniforms, textbooks delivered at purchase).",
          isSystem: true,
        },
      });
    }

    const openPeriod = await tx.finAccountingPeriod.findFirst({
      where: { tenantId, schoolId, status: FinAccountingPeriodStatus.OPEN },
      orderBy: { startDate: "desc" },
    });
    if (!openPeriod) {
      throw new BadRequestException("No active OPEN accounting period found for GL posting.");
    }

    const currentYear = new Date().getFullYear();

    // 4. Post Balanced GL Journal Entry
    // Debit: 2050 (Family Wallet Stored-Value Liability)
    // Credit: 4090 (Earned Point-of-Sale / Direct Revenue)
    const entryNumber = await this.sequenceService.nextSequenceNumber(
      tenantId,
      schoolId,
      "JRN",
      currentYear,
      tx
    );

    const journalEntry = await tx.finJournalEntry.create({
      data: {
        tenantId,
        schoolId,
        periodId: openPeriod.id,
        entryNumber,
        entryDate: new Date(),
        sourceType: FinJournalSourceType.WALLET_TRANSACTION,
        description: `Marketplace Purchase POS Settlement [Order: ${orderNumber}]`,
        postedByUserId: userId,
        isPosted: true,
        postedAt: new Date(),
        lines: {
          create: [
            {
              tenantId,
              schoolId,
              accountId: walletLiabilityAcct.id,
              debit: amount,
              credit: 0,
              description: `Debit Wallet Liability for Marketplace Order ${orderNumber}`,
            },
            {
              tenantId,
              schoolId,
              accountId: posRevenueAcct.id,
              debit: 0,
              credit: amount,
              description: `Credit POS Revenue for Marketplace Order ${orderNumber}`,
            },
          ],
        },
      },
    });

    // 5. Deduct Wallet Balance
    const balanceBefore = currentBalance;
    const balanceAfter = Number((balanceBefore - amount).toFixed(2));

    await tx.finFamilyWallet.update({
      where: { id: walletId },
      data: { balance: balanceAfter },
    });

    // 6. Record Immutable Wallet Transaction
    const transactionNumber = await this.sequenceService.nextSequenceNumber(
      tenantId,
      schoolId,
      "WTX",
      currentYear,
      tx
    );

    const walletTx = await tx.finWalletTransaction.create({
      data: {
        tenantId,
        schoolId,
        walletId,
        transactionNumber,
        type: FinWalletTransactionType.DEBIT_INVOICE_PAYMENT,
        direction: FinWalletTransactionDirection.DEBIT,
        status: FinWalletTransactionStatus.COMPLETED,
        amount,
        balanceBefore,
        balanceAfter,
        channel: FinPaymentChannel.WALLET,
        studentId: studentId || null,
        journalEntryId: journalEntry.id,
        idempotencyKey: idempotencyKey || null,
        notes: notes || `Marketplace Purchase: Order #${orderNumber}`,
        initiatedById: userId,
        verifiedById: userId,
      },
    });

    return {
      transaction: walletTx,
      balanceAfter,
    };
  }

  /**
   * Additive method for Marketplace Stage 3 Compliance Remediation (Remediation A).
   * Credits a guardian's existing Family Wallet upon Marketplace order cancellation/refund.
   * Debits GL 4090 (Earned Point-of-Sale / Direct Revenue) and Credits GL 2050 (Family Wallet Stored-Value Liability).
   */
  async refundPosSaleToWallet(
    userId: string,
    walletId: string,
    params: {
      tenantId: string;
      schoolId: string;
      guardianId: string;
      amount: number;
      orderNumber: string;
      reason?: string | null;
      idempotencyKey?: string | null;
    },
    tx: Prisma.TransactionClient
  ): Promise<{ transaction: any; balanceAfter: number }> {
    const { tenantId, schoolId, guardianId, amount, orderNumber, reason, idempotencyKey } = params;

    if (amount <= 0) {
      throw new BadRequestException("POS refund amount must be strictly greater than zero.");
    }

    // 1. Idempotency Check
    if (idempotencyKey) {
      const existing = await tx.finWalletTransaction.findFirst({
        where: { schoolId, idempotencyKey },
      });
      if (existing) {
        return {
          transaction: existing,
          balanceAfter: Number(existing.balanceAfter),
        };
      }
    }

    // 2. Acquire Wallet Row Lock & Validate Custody
    const [walletRow] = await tx.$queryRaw<Array<{ id: string; status: FinWalletStatus; balance: string; guardianId: string }>>`
      SELECT id, status, balance, "guardianId" FROM "fin_family_wallets"
      WHERE id = ${walletId} AND "tenantId" = ${tenantId} AND "schoolId" = ${schoolId}
      FOR UPDATE;
    `;
    if (!walletRow) {
      throw new NotFoundException("Family wallet not found for refund.");
    }

    if (walletRow.guardianId !== guardianId) {
      throw new BadRequestException("Wallet does not belong to the order guardian.");
    }

    if (walletRow.status === FinWalletStatus.CLOSED) {
      throw new BadRequestException("Cannot refund to a CLOSED family wallet.");
    }

    // 3. Ensure Accounts & Open Period
    const walletLiabilityAcct = await this.ensureWalletLiabilityAccount(tenantId, schoolId, tx);

    let posRevenueAcct = await tx.finAccount.findFirst({
      where: { tenantId, schoolId, code: "4090" },
    });
    if (!posRevenueAcct) {
      posRevenueAcct = await tx.finAccount.create({
        data: {
          tenantId,
          schoolId,
          code: "4090",
          name: "Earned Point-of-Sale / Direct Revenue",
          category: FinAccountCategory.REVENUE,
          normalBalance: FinNormalBalance.CREDIT,
          description: "Immediate sales revenue (uniforms, textbooks delivered at purchase).",
          isSystem: true,
        },
      });
    }

    const openPeriod = await tx.finAccountingPeriod.findFirst({
      where: { tenantId, schoolId, status: FinAccountingPeriodStatus.OPEN },
      orderBy: { startDate: "desc" },
    });
    if (!openPeriod) {
      throw new BadRequestException("No active OPEN accounting period found for GL posting.");
    }

    const currentYear = new Date().getFullYear();

    // 4. Post Balanced GL Journal Entry
    // Reversal of POS revenue:
    // Debit: 4090 (Earned Point-of-Sale / Direct Revenue)
    // Credit: 2050 (Family Wallet Stored-Value Liability)
    const entryNumber = await this.sequenceService.nextSequenceNumber(
      tenantId,
      schoolId,
      "JRN",
      currentYear,
      tx
    );

    const journalEntry = await tx.finJournalEntry.create({
      data: {
        tenantId,
        schoolId,
        periodId: openPeriod.id,
        entryNumber,
        entryDate: new Date(),
        sourceType: FinJournalSourceType.WALLET_TRANSACTION,
        description: `Marketplace Purchase POS Cancellation Refund [Order: ${orderNumber}]`,
        postedByUserId: userId,
        isPosted: true,
        postedAt: new Date(),
        lines: {
          create: [
            {
              tenantId,
              schoolId,
              accountId: posRevenueAcct.id,
              debit: amount,
              credit: 0,
              description: `Debit POS Revenue for Marketplace Order ${orderNumber} cancellation refund`,
            },
            {
              tenantId,
              schoolId,
              accountId: walletLiabilityAcct.id,
              debit: 0,
              credit: amount,
              description: `Credit Wallet Liability for Marketplace Order ${orderNumber} cancellation refund`,
            },
          ],
        },
      },
    });

    // 5. Increment Wallet Balance
    const balanceBefore = Number(walletRow.balance);
    const balanceAfter = Number((balanceBefore + amount).toFixed(2));

    await tx.finFamilyWallet.update({
      where: { id: walletId },
      data: { balance: balanceAfter },
    });

    // 6. Record Immutable Wallet Transaction
    const transactionNumber = await this.sequenceService.nextSequenceNumber(
      tenantId,
      schoolId,
      "WTX",
      currentYear,
      tx
    );

    const walletTx = await tx.finWalletTransaction.create({
      data: {
        tenantId,
        schoolId,
        walletId,
        transactionNumber,
        type: FinWalletTransactionType.REVERSAL,
        direction: FinWalletTransactionDirection.CREDIT,
        status: FinWalletTransactionStatus.COMPLETED,
        amount,
        balanceBefore,
        balanceAfter,
        channel: FinPaymentChannel.WALLET,
        journalEntryId: journalEntry.id,
        idempotencyKey: idempotencyKey || null,
        notes: reason ? `${reason} [Order: ${orderNumber}]` : `Marketplace Refund: Order #${orderNumber}`,
        initiatedById: userId,
        verifiedById: userId,
      },
    });

    return {
      transaction: walletTx,
      balanceAfter,
    };
  }

  /**
   * Record POS Refund Payable (Additive Finance Service Method for Marketplace Stage 3).
   * Used when a paid Marketplace order is cancelled but the guardian has no Family Wallet (or wallet is CLOSED).
   * Debits GL 4090 (Earned Point-of-Sale / Direct Revenue) and Credits GL 2040 (Refund Payable / Pending Disbursal).
   * Does NOT mutate any family wallet balance.
   */
  async recordPosRefundPayable(
    userId: string,
    params: {
      tenantId: string;
      schoolId: string;
      guardianId: string;
      amount: number;
      orderNumber: string;
      reason?: string | null;
      idempotencyKey?: string | null;
    },
    tx: Prisma.TransactionClient
  ): Promise<{ journalEntry: any; entryNumber: string }> {
    const { tenantId, schoolId, guardianId, amount, orderNumber, reason, idempotencyKey } = params;

    if (amount <= 0) {
      throw new BadRequestException("POS refund payable amount must be strictly greater than zero.");
    }

    // 1. Idempotency Check on Journal Entry
    if (idempotencyKey) {
      const existing = await tx.finJournalEntry.findFirst({
        where: { schoolId, idempotencyKey },
        include: { lines: true },
      });
      if (existing) {
        return {
          journalEntry: existing,
          entryNumber: existing.entryNumber,
        };
      }
    }

    // 2. Ensure Chart of Accounts & Open Accounting Period
    let posRevenueAcct = await tx.finAccount.findFirst({
      where: { tenantId, schoolId, code: "4090" },
    });
    if (!posRevenueAcct) {
      posRevenueAcct = await tx.finAccount.create({
        data: {
          tenantId,
          schoolId,
          code: "4090",
          name: "Earned Point-of-Sale / Direct Revenue",
          category: FinAccountCategory.REVENUE,
          normalBalance: FinNormalBalance.CREDIT,
          description: "Immediate sales revenue (uniforms, textbooks delivered at purchase).",
          isSystem: true,
        },
      });
    }

    let refundPayableAcct = await tx.finAccount.findFirst({
      where: { tenantId, schoolId, code: "2040" },
    });
    if (!refundPayableAcct) {
      refundPayableAcct = await tx.finAccount.create({
        data: {
          tenantId,
          schoolId,
          code: "2040",
          name: "Refund Payable / Pending Disbursal",
          category: FinAccountCategory.LIABILITY,
          normalBalance: FinNormalBalance.CREDIT,
          description: "Approved refunds queued for bank transfer or cash disbursement.",
          isSystem: true,
        },
      });
    }

    const openPeriod = await tx.finAccountingPeriod.findFirst({
      where: { tenantId, schoolId, status: FinAccountingPeriodStatus.OPEN },
      orderBy: { startDate: "desc" },
    });
    if (!openPeriod) {
      throw new BadRequestException("No active OPEN accounting period found for GL posting.");
    }

    const currentYear = new Date().getFullYear();

    // 3. Next Monotonic JRN Sequence
    const entryNumber = await this.sequenceService.nextSequenceNumber(
      tenantId,
      schoolId,
      "JRN",
      currentYear,
      tx
    );

    // 4. Post Balanced Double-Entry Journal:
    // Debit: 4090 (Earned Point-of-Sale / Direct Revenue) - reverses recognized revenue
    // Credit: 2040 (Refund Payable / Pending Disbursal) - establishes payable liability
    const journalEntry = await tx.finJournalEntry.create({
      data: {
        tenantId,
        schoolId,
        periodId: openPeriod.id,
        entryNumber,
        sourceType: FinJournalSourceType.PAYMENT,
        description: `Marketplace Order #${orderNumber} Cancellation Refund Payable (Guardian: ${guardianId})`,
        postedByUserId: userId,
        idempotencyKey: idempotencyKey || null,
        isPosted: true,
        lines: {
          create: [
            {
              tenantId,
              schoolId,
              accountId: posRevenueAcct.id,
              debit: amount,
              credit: 0,
              description: `Debit POS Revenue for cancelled order ${orderNumber} (Pending Disbursal)`,
            },
            {
              tenantId,
              schoolId,
              accountId: refundPayableAcct.id,
              debit: 0,
              credit: amount,
              description: `Credit Refund Payable for cancelled order ${orderNumber} (Guardian: ${guardianId})`,
            },
          ],
        },
      },
    });

    return {
      journalEntry,
      entryNumber: journalEntry.entryNumber,
    };
  }
}
