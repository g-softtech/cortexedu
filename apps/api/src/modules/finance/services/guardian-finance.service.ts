import {
  Injectable,
  Optional,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
} from "@nestjs/common";
import {
  db,
  FinInvoiceStatus,
  FinWalletStatus,
  FinWalletTransactionType,
  FinWalletTransactionDirection,
  FinWalletTransactionStatus,
  FinPaymentChannel,
  FinPaymentSettlementStatus,
  FinPaymentVerificationMethod,
  FinPaymentReconciliationStatus,
  FinJournalSourceType,
  FinNotificationEventType,
} from "@schoolos/database";
import { SequenceService } from "./sequence.service.js";
import { PaymentGatewayService } from "./payment-gateway.service.js";
import { FinanceNotificationsService } from "./finance-notifications.service.js";
import { FinancePdfEngineService } from "./finance-pdf-engine.service.js";
import { extractWalletTopupInfo, classifyReceipt } from "./payments.service.js";
import {
  QueryGuardianInvoicesDto,
  GuardianSpendWalletDto,
  GuardianWalletTopUpDto,
  GuardianInvoicePaymentDto,
  QueryGuardianTransactionsDto,
  QueryGuardianReceiptsDto,
} from "../dto/guardian-finance.dto.js";

@Injectable()
export class GuardianFinanceService {
  constructor(
    private readonly sequenceService: SequenceService,
    private readonly paymentGatewayService: PaymentGatewayService,
    private readonly pdfEngine: FinancePdfEngineService,
    @Optional() private readonly notificationsService?: FinanceNotificationsService
  ) {}

  /**
   * Authorize Guardian Identity and Resolve Linked Wards
   * Prevents IDOR: only wards legitimately linked to the guardian in the given school are returned.
   */
  async authorizeGuardian(userId: string, schoolId: string) {
    const school = await db.school.findUnique({
      where: { id: schoolId },
    });
    if (!school) {
      throw new NotFoundException("School not found.");
    }

    const user = await db.user.findUnique({
      where: { id: userId },
    });
    if (!user) {
      throw new NotFoundException("User not found.");
    }

    // Resolve Guardian record in tenant by user email or phone
    const guardian = await db.guardian.findFirst({
      where: {
        tenantId: school.tenantId,
        OR: [
          { email: user.email },
          ...(user.phone ? [{ phone: user.phone }] : []),
        ],
      },
    });

    if (!guardian) {
      throw new ForbiddenException(
        "Guardian profile not found for this user in this institution."
      );
    }

    // Resolve linked students in this school
    const studentLinks = await db.studentGuardian.findMany({
      where: {
        guardianId: guardian.id,
        tenantId: school.tenantId,
        student: {
          schoolId,
        },
      },
      include: {
        student: {
          include: {
            enrollments: {
              where: { status: "ACTIVE" },
              include: {
                classArm: true,
                academicYear: true,
              },
              take: 1,
            },
          },
        },
      },
    });

    if (studentLinks.length === 0) {
      throw new ForbiddenException(
        "No active student wards linked to this guardian profile in this school."
      );
    }

    const linkedStudentIds = studentLinks.map((sl) => sl.studentId);

    return {
      tenantId: school.tenantId,
      schoolId,
      userId,
      guardianId: guardian.id,
      guardian,
      linkedStudentIds,
      studentLinks,
    };
  }

  /**
   * Consolidated Guardian Financial Overview + Per-Ward Breakdown + Wallet Summary
   */
  async getOverview(userId: string, schoolId: string) {
    const auth = await this.authorizeGuardian(userId, schoolId);

    // 1. Resolve or Auto-Provision Family Wallet
    let wallet = await db.finFamilyWallet.findUnique({
      where: {
        schoolId_guardianId: {
          schoolId,
          guardianId: auth.guardian.id,
        },
      },
    });

    if (!wallet) {
      const currentYear = new Date().getFullYear();
      const walletNumber = await this.sequenceService.nextSequenceNumber(
        auth.tenantId,
        schoolId,
        "WAL",
        currentYear
      );

      wallet = await db.finFamilyWallet.create({
        data: {
          tenantId: auth.tenantId,
          schoolId,
          guardianId: auth.guardian.id,
          walletNumber,
          status: FinWalletStatus.ACTIVE,
          currency: "NGN",
          balance: 0.0,
          createdById: userId,
        },
      });
    }

    // 2. Fetch All Invoices Across Linked Wards
    const invoices = await db.finInvoice.findMany({
      where: {
        schoolId,
        studentId: { in: auth.linkedStudentIds },
        status: { not: FinInvoiceStatus.VOIDED },
      },
      include: {
        student: true,
        items: true,
      },
      orderBy: { createdAt: "desc" },
    });

    // 3. Compute Consolidated Obligation Metrics
    let totalInvoiced = 0;
    let totalPaid = 0;
    let totalOutstanding = 0;
    let unpaidInvoicesCount = 0;

    for (const inv of invoices) {
      const invTotal = Number(inv.totalAmount);
      const invPaid = Number(inv.paidAmount);
      const invBalance = Number(inv.balanceRemaining);

      totalInvoiced += invTotal;
      totalPaid += invPaid;
      totalOutstanding += invBalance;

      if (
        inv.status === FinInvoiceStatus.ISSUED ||
        inv.status === FinInvoiceStatus.PARTIALLY_PAID
      ) {
        unpaidInvoicesCount++;
      }
    }

    // 4. Per-Ward Financial Breakdown
    const wardsSummary = auth.studentLinks.map((link) => {
      const student = link.student;
      const wardInvoices = invoices.filter((i) => i.studentId === student.id);

      const wardTotalInvoiced = wardInvoices.reduce(
        (sum, i) => sum + Number(i.totalAmount),
        0
      );
      const wardTotalPaid = wardInvoices.reduce(
        (sum, i) => sum + Number(i.paidAmount),
        0
      );
      const wardTotalOutstanding = wardInvoices.reduce(
        (sum, i) => sum + Number(i.balanceRemaining),
        0
      );
      const wardUnpaidCount = wardInvoices.filter(
        (i) =>
          i.status === FinInvoiceStatus.ISSUED ||
          i.status === FinInvoiceStatus.PARTIALLY_PAID
      ).length;

      const activeEnrollment = student.enrollments[0];
      const currentClassName = activeEnrollment?.classArm
        ? `${activeEnrollment.classArm.name}`
        : "Unassigned";

      return {
        studentId: student.id,
        studentNumber: student.studentNumber,
        firstName: student.firstName,
        lastName: student.lastName,
        photoUrl: student.photoUrl,
        relationship: link.relationship,
        isPrimary: link.isPrimary,
        currentClass: currentClassName,
        totalInvoiced: wardTotalInvoiced,
        totalPaid: wardTotalPaid,
        outstandingBalance: wardTotalOutstanding,
        unpaidInvoicesCount: wardUnpaidCount,
      };
    });

    // 5. Recent Wallet Activity (last 5)
    const recentWalletTransactions = await db.finWalletTransaction.findMany({
      where: { walletId: wallet.id },
      orderBy: { createdAt: "desc" },
      take: 5,
    });

    // 6. Recent Invoices (last 5)
    const recentInvoices = invoices.slice(0, 5).map((inv) => ({
      id: inv.id,
      invoiceNumber: inv.invoiceNumber,
      studentId: inv.studentId,
      studentName: `${inv.student.firstName} ${inv.student.lastName}`,
      totalAmount: Number(inv.totalAmount),
      paidAmount: Number(inv.paidAmount),
      balanceRemaining: Number(inv.balanceRemaining),
      status: inv.status,
      dueDate: inv.dueDate,
      createdAt: inv.createdAt,
    }));

    return {
      guardian: {
        id: auth.guardian.id,
        firstName: auth.guardian.firstName,
        lastName: auth.guardian.lastName,
        email: auth.guardian.email,
        phone: auth.guardian.phone,
      },
      consolidatedMetrics: {
        totalInvoiced,
        totalPaid,
        totalOutstanding,
        unpaidInvoicesCount,
        currency: "NGN",
      },
      familyWallet: {
        id: wallet.id,
        walletNumber: wallet.walletNumber,
        balance: Number(wallet.balance),
        currency: wallet.currency,
        status: wallet.status,
      },
      wards: wardsSummary,
      recentInvoices,
      recentWalletTransactions: recentWalletTransactions.map((tx) => ({
        id: tx.id,
        transactionNumber: tx.transactionNumber,
        type: tx.type,
        direction: tx.direction,
        amount: Number(tx.amount),
        balanceBefore: Number(tx.balanceBefore),
        balanceAfter: Number(tx.balanceAfter),
        channel: tx.channel,
        reference: tx.reference,
        notes: tx.notes,
        createdAt: tx.createdAt,
      })),
      refunds: await this.fetchScopedDisbursedRefunds(
        auth.tenantId,
        schoolId,
        auth.linkedStudentIds
      ),
    };
  }

  private async fetchScopedDisbursedRefunds(
    tenantId: string,
    schoolId: string,
    studentIds: string[]
  ) {
    if (!studentIds.length) return [];
    const rows = await db.finRefund.findMany({
      where: {
        tenantId,
        schoolId,
        status: "DISBURSED",
        payment: {
          studentId: { in: studentIds },
        },
      },
      include: {
        payment: {
          select: {
            paymentNumber: true,
            student: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                studentNumber: true,
              },
            },
          },
        },
        invoice: {
          select: {
            id: true,
            invoiceNumber: true,
          },
        },
      },
      orderBy: [{ disbursedAt: "desc" }, { createdAt: "desc" }],
      take: 50,
    });

    return rows.map((r: any) => ({
      id: r.id,
      refundNumber: r.refundNumber,
      refundDate: r.disbursedAt || r.createdAt,
      amount: Number(r.amount),
      currency: r.currency || "NGN",
      channel: r.disbursementChannel || "Bank Transfer",
      payoutReference: r.disbursementReference || "—",
      reason: r.reason || "Refund",
      paymentNumber: r.payment?.paymentNumber || null,
      invoiceNumber: r.invoice?.invoiceNumber || null,
      student: r.payment?.student || null,
    }));
  }

  /**
   * Disbursed Refunds Filtered Strictly to Guardian's Linked Wards
   */
  async getRefunds(userId: string, schoolId: string) {
    const auth = await this.authorizeGuardian(userId, schoolId);
    return this.fetchScopedDisbursedRefunds(
      auth.tenantId,
      schoolId,
      auth.linkedStudentIds
    );
  }

  /**
   * Paginated Invoices Filtered Strictly to Guardian's Linked Wards
   */
  async getInvoices(userId: string, query: QueryGuardianInvoicesDto) {
    const auth = await this.authorizeGuardian(userId, query.schoolId);

    // IDOR verification if filtering by specific ward
    let targetStudentIds = auth.linkedStudentIds;
    if (query.studentId) {
      if (!auth.linkedStudentIds.includes(query.studentId)) {
        throw new ForbiddenException(
          "Unauthorized: Requested student is not linked to your guardian account."
        );
      }
      targetStudentIds = [query.studentId];
    }

    const page = Number(query.page) || 1;
    const limit = Number(query.limit) || 20;
    const skip = (page - 1) * limit;

    const whereClause: any = {
      schoolId: query.schoolId,
      studentId: { in: targetStudentIds },
    };

    if (query.status) {
      whereClause.status = query.status;
    } else {
      whereClause.status = { not: FinInvoiceStatus.VOIDED };
    }

    const [total, invoices] = await Promise.all([
      db.finInvoice.count({ where: whereClause }),
      db.finInvoice.findMany({
        where: whereClause,
        include: {
          student: true,
          items: true,
          allocations: {
            include: {
              payment: {
                include: {
                  receipts: {
                    select: { id: true, receiptNumber: true },
                    take: 1,
                  },
                },
              },
            },
          },
        },
        orderBy: { createdAt: "desc" },
        skip,
        take: limit,
      }),
    ]);

    return {
      data: invoices.map((inv) => ({
        id: inv.id,
        invoiceNumber: inv.invoiceNumber,
        studentId: inv.studentId,
        studentName: `${inv.student.firstName} ${inv.student.lastName}`,
        studentNumber: inv.student.studentNumber,
        totalAmount: Number(inv.totalAmount),
        paidAmount: Number(inv.paidAmount),
        balanceRemaining: Number(inv.balanceRemaining),
        status: inv.status,
        dueDate: inv.dueDate,
        createdAt: inv.createdAt,
        itemsCount: inv.items.length,
        items: inv.items.map((it) => ({
          id: it.id,
          name: it.name,
          category: it.category,
          quantity: it.quantity,
          unitAmount: Number(it.unitAmount),
          totalAmount: Number(it.subtotalAmount),
        })),
        payments: inv.allocations.map((a) => {
          const isConfirmed = a.payment.settlementStatus === FinPaymentSettlementStatus.CONFIRMED;
          const linkedReceipt = isConfirmed ? a.payment.receipts?.[0] || null : null;
          return {
            paymentId: a.payment.id,
            paymentNumber: a.payment.paymentNumber,
            allocatedAmount: Number(a.allocatedAmount),
            channel: a.payment.channel,
            paymentDate: a.payment.paymentDate,
            settlementStatus: a.payment.settlementStatus,
            receiptId: linkedReceipt?.id || null,
            receiptNumber: linkedReceipt?.receiptNumber || null,
          };
        }),
      })),
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  /**
   * Single Invoice Detail with Line Items & Payment History (IDOR Protected)
   */
  async getInvoiceDetails(userId: string, schoolId: string, invoiceId: string) {
    const auth = await this.authorizeGuardian(userId, schoolId);

    const invoice = await db.finInvoice.findFirst({
      where: { id: invoiceId, schoolId },
      include: {
        student: true,
        items: true,
        allocations: {
          include: {
            payment: {
              include: {
                receipts: true,
              },
            },
          },
        },
      },
    });

    if (!invoice) {
      throw new NotFoundException("Invoice not found.");
    }

    // IDOR Protection: verify invoice student is linked to this guardian
    if (!auth.linkedStudentIds.includes(invoice.studentId)) {
      throw new ForbiddenException(
        "Unauthorized: This invoice does not belong to any of your linked wards."
      );
    }

    return {
      id: invoice.id,
      invoiceNumber: invoice.invoiceNumber,
      schoolId: invoice.schoolId,
      studentId: invoice.studentId,
      studentName: `${invoice.student.firstName} ${invoice.student.lastName}`,
      studentNumber: invoice.student.studentNumber,
      totalAmount: Number(invoice.totalAmount),
      paidAmount: Number(invoice.paidAmount),
      balanceRemaining: Number(invoice.balanceRemaining),
      status: invoice.status,
      dueDate: invoice.dueDate,
      createdAt: invoice.createdAt,
      items: invoice.items.map((it) => ({
        id: it.id,
        name: it.name,
        category: it.category,
        quantity: it.quantity,
        unitAmount: Number(it.unitAmount),
        totalAmount: Number(it.subtotalAmount),
      })),
      payments: invoice.allocations.map((a) => ({
        paymentId: a.payment.id,
        paymentNumber: a.payment.paymentNumber,
        allocatedAmount: Number(a.allocatedAmount),
        channel: a.payment.channel,
        paymentDate: a.payment.paymentDate,
        receiptNumber: a.payment.receipts[0]?.receiptNumber || null,
        receiptId: a.payment.receipts[0]?.id || null,
      })),
    };
  }

  /**
   * Family Wallet Balance & Details for Guardian
   */
  async getWallet(userId: string, schoolId: string) {
    const auth = await this.authorizeGuardian(userId, schoolId);

    let wallet = await db.finFamilyWallet.findUnique({
      where: {
        schoolId_guardianId: {
          schoolId,
          guardianId: auth.guardian.id,
        },
      },
    });

    if (!wallet) {
      const currentYear = new Date().getFullYear();
      const walletNumber = await this.sequenceService.nextSequenceNumber(
        auth.tenantId,
        schoolId,
        "WAL",
        currentYear
      );

      wallet = await db.finFamilyWallet.create({
        data: {
          tenantId: auth.tenantId,
          schoolId,
          guardianId: auth.guardian.id,
          walletNumber,
          status: FinWalletStatus.ACTIVE,
          currency: "NGN",
          balance: 0.0,
          createdById: userId,
        },
      });
    }

    return {
      id: wallet.id,
      walletNumber: wallet.walletNumber,
      balance: Number(wallet.balance),
      currency: wallet.currency,
      status: wallet.status,
      eligibleWards: auth.studentLinks.map((l) => ({
        studentId: l.student.id,
        studentName: `${l.student.firstName} ${l.student.lastName}`,
        studentNumber: l.student.studentNumber,
      })),
    };
  }

  /**
   * Paginated Wallet Transactions for Guardian
   */
  async getWalletTransactions(userId: string, query: QueryGuardianTransactionsDto) {
    const auth = await this.authorizeGuardian(userId, query.schoolId);

    const wallet = await db.finFamilyWallet.findUnique({
      where: {
        schoolId_guardianId: {
          schoolId: query.schoolId,
          guardianId: auth.guardian.id,
        },
      },
    });

    if (!wallet) {
      return {
        data: [],
        meta: { total: 0, page: 1, limit: query.limit || 20, totalPages: 0 },
      };
    }

    const page = Number(query.page) || 1;
    const limit = Number(query.limit) || 20;
    const skip = (page - 1) * limit;

    const whereClause: any = { walletId: wallet.id };
    if (query.type) {
      whereClause.type = query.type;
    }

    const [total, txs] = await Promise.all([
      db.finWalletTransaction.count({ where: whereClause }),
      db.finWalletTransaction.findMany({
        where: whereClause,
        include: {
          payment: {
            select: {
              id: true,
              settlementStatus: true,
              receipts: {
                select: { id: true, receiptNumber: true },
                take: 1,
              },
            },
          },
        },
        orderBy: { createdAt: "desc" },
        skip,
        take: limit,
      }),
    ]);

    return {
      data: txs.map((tx) => {
        const linkedReceipt =
          tx.status === FinWalletTransactionStatus.COMPLETED &&
          tx.payment?.settlementStatus === FinPaymentSettlementStatus.CONFIRMED
            ? tx.payment.receipts?.[0] || null
            : null;
        return {
          id: tx.id,
          transactionNumber: tx.transactionNumber,
          type: tx.type,
          direction: tx.direction,
          status: tx.status,
          amount: Number(tx.amount),
          balanceBefore: Number(tx.balanceBefore),
          balanceAfter: Number(tx.balanceAfter),
          channel: tx.channel,
          reference: tx.reference,
          notes: tx.notes,
          receiptId: linkedReceipt?.id || null,
          receiptNumber: linkedReceipt?.receiptNumber || null,
          createdAt: tx.createdAt,
        };
      }),
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  /**
   * Initialize Online Family Wallet Top-Up via Paystack or Monnify
   */
  async initializeWalletTopUp(userId: string, dto: GuardianWalletTopUpDto) {
    const auth = await this.authorizeGuardian(userId, dto.schoolId);

    if (dto.amount <= 0) {
      throw new BadRequestException("Top-up amount must be strictly greater than zero.");
    }

    // Auto-provision wallet if none exists
    let wallet = await db.finFamilyWallet.findUnique({
      where: {
        schoolId_guardianId: {
          schoolId: dto.schoolId,
          guardianId: auth.guardian.id,
        },
      },
    });

    if (!wallet) {
      const currentYear = new Date().getFullYear();
      const walletNumber = await this.sequenceService.nextSequenceNumber(
        auth.tenantId,
        dto.schoolId,
        "WAL",
        currentYear
      );

      wallet = await db.finFamilyWallet.create({
        data: {
          tenantId: auth.tenantId,
          schoolId: dto.schoolId,
          guardianId: auth.guardian.id,
          walletNumber,
          status: FinWalletStatus.ACTIVE,
          currency: "NGN",
          balance: 0.0,
          createdById: userId,
        },
      });
    }

    return this.paymentGatewayService.initializeTopUpTransaction({
      tenantId: auth.tenantId,
      schoolId: dto.schoolId,
      campusId: null,
      walletId: wallet.id,
      guardianId: auth.guardian.id,
      studentId: auth.linkedStudentIds[0] || null,
      userId,
      amount: dto.amount,
      provider: dto.provider,
      channel: dto.channel,
      payerName: `${auth.guardian.firstName} ${auth.guardian.lastName}`,
      payerEmail: auth.guardian.email || undefined,
      payerPhone: auth.guardian.phone || undefined,
      callbackUrl: dto.callbackUrl,
    });
  }

  /**
   * Settle Ward Invoice using Family Wallet Funds (Atomic & Subledger Reconciled)
   */
  async spendWalletOnInvoice(userId: string, dto: GuardianSpendWalletDto) {
    const auth = await this.authorizeGuardian(userId, dto.schoolId);

    const spendAmount = Number(dto.amount);
    if (spendAmount <= 0) {
      throw new BadRequestException("Payment amount must be strictly greater than zero.");
    }

    // 1. Idempotency Check (Duplicate request protection)
    if (dto.idempotencyKey) {
      const existingTx = await db.finWalletTransaction.findFirst({
        where: {
          schoolId: auth.schoolId,
          idempotencyKey: dto.idempotencyKey,
        },
      });
      if (existingTx) {
        const wallet = await db.finFamilyWallet.findUnique({
          where: {
            schoolId_guardianId: {
              schoolId: dto.schoolId,
              guardianId: auth.guardian.id,
            },
          },
        });
        return {
          success: true,
          isIdempotentReplay: true,
          transaction: existingTx,
          walletBalance: Number(wallet?.balance || 0),
        };
      }
    }

    // 2. Inspect Target Invoice & Verify Ward Legitimacy (IDOR Protection)
    const invoice = await db.finInvoice.findFirst({
      where: { id: dto.invoiceId, schoolId: dto.schoolId },
      include: { student: true },
    });

    if (!invoice) {
      throw new NotFoundException("Invoice not found.");
    }

    if (!auth.linkedStudentIds.includes(invoice.studentId)) {
      throw new ForbiddenException(
        "Unauthorized: Target invoice does not belong to any of your linked wards."
      );
    }

    if (
      invoice.status !== FinInvoiceStatus.ISSUED &&
      invoice.status !== FinInvoiceStatus.PARTIALLY_PAID
    ) {
      throw new BadRequestException(
        `Cannot apply payment to an invoice in ${invoice.status} status.`
      );
    }

    const remainingBalance = Number(invoice.balanceRemaining);
    if (spendAmount > remainingBalance) {
      throw new BadRequestException(
        `Payment amount (₦${spendAmount.toLocaleString()}) exceeds invoice remaining balance (₦${remainingBalance.toLocaleString()}).`
      );
    }

    // 2. Resolve Guardian Wallet
    const wallet = await db.finFamilyWallet.findUnique({
      where: {
        schoolId_guardianId: {
          schoolId: dto.schoolId,
          guardianId: auth.guardian.id,
        },
      },
    });

    if (!wallet || wallet.status !== FinWalletStatus.ACTIVE) {
      throw new BadRequestException("Active family wallet not found for this guardian.");
    }

    const currentBalance = Number(wallet.balance);
    if (currentBalance < spendAmount) {
      throw new BadRequestException(
        `Insufficient family wallet balance. Available: ₦${currentBalance.toLocaleString()}, requested: ₦${spendAmount.toLocaleString()}.`
      );
    }

    const currentYear = new Date().getFullYear();

    // 3. Atomic Multi-Record Settlement Transaction
    const result = await db.$transaction(async (tx) => {
      // Row Lock Wallet
      const [walletRow] = await tx.$queryRaw<Array<{ id: string; status: FinWalletStatus; balance: string; guardianId: string }>>`
        SELECT id, status, balance, "guardianId" FROM "fin_family_wallets"
        WHERE id = ${wallet.id} AND "tenantId" = ${auth.tenantId} AND "schoolId" = ${auth.schoolId}
        FOR UPDATE;
      `;
      if (!walletRow) {
        throw new NotFoundException("Family wallet not found during lock acquisition.");
      }

      const lockedBalance = Number(walletRow.balance);
      if (lockedBalance < spendAmount) {
        throw new BadRequestException(
          `Insufficient family wallet balance upon lock. Available: ₦${lockedBalance.toLocaleString()}, requested: ₦${spendAmount.toLocaleString()}.`
        );
      }

      // Idempotency check if key provided
      if (dto.idempotencyKey) {
        const existingTx = await tx.finWalletTransaction.findFirst({
          where: {
            schoolId: auth.schoolId,
            idempotencyKey: dto.idempotencyKey,
          },
        });
        if (existingTx) {
          return {
            success: true,
            isIdempotentReplay: true,
            transaction: existingTx,
            walletBalance: lockedBalance,
          };
        }
      }

      // Ensure GL Accounts Exist:
      // 2050 - Family Wallet Stored-Value Liability
      // 1200 - Accounts Receivable
      let acct2050 = await tx.finAccount.findFirst({
        where: { tenantId: auth.tenantId, schoolId: auth.schoolId, code: "2050" },
      });
      if (!acct2050) {
        acct2050 = await tx.finAccount.create({
          data: {
            tenantId: auth.tenantId,
            schoolId: auth.schoolId,
            code: "2050",
            name: "Family Wallet Stored-Value Liability",
            category: "LIABILITY",
            normalBalance: "CREDIT",
            description: "Advance customer deposits held in trust for family fee settlement.",
            isSystem: true,
          },
        });
      }

      const acct1200 = await tx.finAccount.findFirst({
        where: { tenantId: auth.tenantId, schoolId: auth.schoolId, code: "1200" },
      });
      if (!acct1200) {
        throw new BadRequestException("Standard account 1200 (Accounts Receivable) not configured.");
      }

      const openPeriod = await tx.finAccountingPeriod.findFirst({
        where: { schoolId: auth.schoolId, status: "OPEN" },
      });
      if (!openPeriod) {
        throw new BadRequestException("No active OPEN accounting period found for GL posting.");
      }

      // 1. Deduct from Wallet
      const balanceBefore = lockedBalance;
      const balanceAfter = Number((balanceBefore - spendAmount).toFixed(2));

      await tx.finFamilyWallet.update({
        where: { id: wallet.id },
        data: { balance: balanceAfter },
      });

      // 2. Create Confirmed FinPayment Record
      const paymentNumber = await this.sequenceService.nextSequenceNumber(
        auth.tenantId,
        auth.schoolId,
        "PMT",
        currentYear,
        tx
      );

      const payment = await tx.finPayment.create({
        data: {
          tenantId: auth.tenantId,
          schoolId: auth.schoolId,
          campusId: invoice.campusId,
          studentId: invoice.studentId,
          paymentNumber,
          channel: FinPaymentChannel.WALLET,
          settlementStatus: FinPaymentSettlementStatus.CONFIRMED,
          verificationMethod: FinPaymentVerificationMethod.CASHIER_VERIFIED,
          reconciliationStatus: FinPaymentReconciliationStatus.UNRECONCILED,
          amount: spendAmount,
          allocatedAmount: spendAmount,
          unallocatedAmount: 0,
          walletFundedAmount: 0,
          currency: "NGN",
          depositedAccountId: acct2050.id,
          idempotencyKey: dto.idempotencyKey || null,
          payerName: `${auth.guardian.firstName} ${auth.guardian.lastName}`,
          payerEmail: auth.guardian.email || undefined,
          payerPhone: auth.guardian.phone || undefined,
          payerRelationship: "GUARDIAN",
          paymentDate: new Date(),
          confirmedAt: new Date(),
          receivedById: userId,
        },
      });

      // 3. Create Payment Allocation to Invoice
      await tx.finPaymentAllocation.create({
        data: {
          tenantId: auth.tenantId,
          schoolId: auth.schoolId,
          paymentId: payment.id,
          invoiceId: invoice.id,
          allocatedAmount: spendAmount,
          allocatedById: userId,
        },
      });

      // 4. Update Invoice Balances
      const newPaid = Number((Number(invoice.paidAmount) + spendAmount).toFixed(2));
      const newRemaining = Number(Math.max(0, Number(invoice.totalAmount) - newPaid).toFixed(2));
      const newStatus =
        newRemaining === 0 ? FinInvoiceStatus.PAID : FinInvoiceStatus.PARTIALLY_PAID;

      await tx.finInvoice.update({
        where: { id: invoice.id },
        data: {
          paidAmount: newPaid,
          balanceRemaining: newRemaining,
          status: newStatus,
        },
      });

      // Create Immutable Wallet Transaction
      const wtxNumber = await this.sequenceService.nextSequenceNumber(
        auth.tenantId,
        auth.schoolId,
        "WTX",
        currentYear,
        tx
      );

      const walletTx = await tx.finWalletTransaction.create({
        data: {
          tenantId: auth.tenantId,
          schoolId: auth.schoolId,
          walletId: wallet.id,
          transactionNumber: wtxNumber,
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
          idempotencyKey: dto.idempotencyKey || null,
          notes: `Invoice settlement for ${invoice.invoiceNumber} (${invoice.student.firstName} ${invoice.student.lastName})`,
          initiatedById: userId,
          verifiedById: userId,
        },
      });

      // Generate Official Receipt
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
          paymentId: payment.id,
          receiptNumber,
          receiptDate: new Date(),
          totalAmount: spendAmount,
          currency: "NGN",
          issuedById: userId,
          payerName: `${auth.guardian.firstName} ${auth.guardian.lastName}`,
          notes: `Invoice settlement using Family Wallet funds [Invoice: ${invoice.invoiceNumber}]`,
        },
      });

      // Post Balanced Double-Entry Journal Entry (Dr 2050 / Cr 1200)
      const jrnNumber = await this.sequenceService.nextSequenceNumber(
        auth.tenantId,
        auth.schoolId,
        "JRN",
        currentYear,
        tx
      );

      const journal = await tx.finJournalEntry.create({
        data: {
          tenantId: auth.tenantId,
          schoolId: auth.schoolId,
          campusId: invoice.campusId || null,
          periodId: openPeriod.id,
          entryNumber: jrnNumber,
          sourceType: FinJournalSourceType.WALLET_TRANSACTION,
          sourceId: payment.id,
          description: `Family Wallet Invoice Settlement [Invoice: ${invoice.invoiceNumber}]`,
          postedByUserId: userId,
          isPosted: true,
          postedAt: new Date(),
          lines: {
            create: [
              {
                tenantId: auth.tenantId,
                schoolId: auth.schoolId,
                accountId: acct2050.id,
                debit: spendAmount,
                credit: 0,
                description: `Debit Wallet Liability to settle invoice ${invoice.invoiceNumber}`,
              },
              {
                tenantId: auth.tenantId,
                schoolId: auth.schoolId,
                accountId: acct1200.id,
                debit: 0,
                credit: spendAmount,
                description: `Credit AR for invoice ${invoice.invoiceNumber}`,
              },
            ],
          },
        },
      });

      await tx.finPayment.update({
        where: { id: payment.id },
        data: { journalEntryId: journal.id },
      });

      return {
        success: true,
        walletBalance: balanceAfter,
        amountPaid: spendAmount,
        invoice: {
          id: invoice.id,
          invoiceNumber: invoice.invoiceNumber,
          paidAmount: newPaid,
          balanceRemaining: newRemaining,
          status: newStatus,
        },
        payment: {
          id: payment.id,
          paymentNumber: payment.paymentNumber,
          amount: spendAmount,
        },
        receipt: {
          id: receipt.id,
          receiptNumber: receipt.receiptNumber,
          totalAmount: spendAmount,
        },
      };
    });

    if (this.notificationsService) {
      try {
        await this.notificationsService.dispatchNotification({
          tenantId: auth.tenantId,
          schoolId: auth.schoolId,
          guardianId: auth.guardian.id,
          studentId: invoice.studentId,
          invoiceId: invoice.id,
          paymentId: (result as any).payment?.id,
          walletId: wallet.id,
          eventType: FinNotificationEventType.WALLET_SPEND_SUCCESS,
          reference: (result as any).payment?.paymentNumber,
          amount: spendAmount,
          walletBalance: (result as any).walletBalance,
          invoiceNumber: invoice.invoiceNumber,
          receiptNumber: (result as any).receipt?.receiptNumber,
        });
      } catch {
        // Notification dispatch failure must never disrupt wallet transactions
      }
    }

    return result;
  }

  /**
   * Initialize Direct Online Invoice Payment via Gateway for Guardian Self-Service
   */
  async initializeInvoicePayment(userId: string, dto: GuardianInvoicePaymentDto) {
    const auth = await this.authorizeGuardian(userId, dto.schoolId);

    const invoice = await db.finInvoice.findFirst({
      where: { id: dto.invoiceId, schoolId: dto.schoolId },
      include: { student: true },
    });

    if (!invoice) {
      throw new NotFoundException("Invoice not found.");
    }

    if (!auth.linkedStudentIds.includes(invoice.studentId)) {
      throw new ForbiddenException(
        "Unauthorized: Target invoice does not belong to any of your linked wards."
      );
    }

    const payAmount = dto.amount || Number(invoice.balanceRemaining);
    if (payAmount <= 0) {
      throw new BadRequestException("Payment amount must be greater than zero.");
    }

    return this.paymentGatewayService.initializeGuardianPaymentTransaction({
      tenantId: auth.tenantId,
      schoolId: dto.schoolId,
      campusId: invoice.campusId,
      invoiceId: invoice.id,
      studentId: invoice.studentId,
      amount: payAmount,
      provider: dto.provider,
      channel: dto.channel,
      payerName: `${auth.guardian.firstName} ${auth.guardian.lastName}`,
      payerEmail: auth.guardian.email || undefined,
      payerPhone: auth.guardian.phone || undefined,
      callbackUrl: dto.callbackUrl,
      eligibleTuitionAmount: dto.eligibleTuitionAmount,
      itemAllocations: dto.itemAllocations,
    });
  }

  /**
   * Verify Online Payment Transaction Status for Guardian (Top-Up or Invoice Settlement)
   */
  async verifyPayment(userId: string, schoolId: string, reference: string) {
    const auth = await this.authorizeGuardian(userId, schoolId);

    const txRecord = await db.finGatewayTransaction.findUnique({
      where: { reference },
    });

    if (!txRecord) {
      throw new NotFoundException("Transaction reference not found.");
    }

    // IDOR Protection: verify transaction belongs to guardian or one of their linked wards
    const meta = (txRecord.metadata as any) || {};
    const isGuardianWallet = meta.guardianId === auth.guardian.id;
    const isLinkedWard = txRecord.studentId && auth.linkedStudentIds.includes(txRecord.studentId);
    const isPayerEmailMatch = txRecord.payerEmail === auth.guardian.email;

    if (!isGuardianWallet && !isLinkedWard && !isPayerEmailMatch) {
      throw new ForbiddenException(
        "Unauthorized: Transaction does not belong to your guardian account or linked wards."
      );
    }

    return this.paymentGatewayService.verifyPaymentInternal(schoolId, reference);
  }

  /**
   * Paginated Official Payment Receipts for Guardian's Linked Wards
   */
  async getReceipts(userId: string, query: QueryGuardianReceiptsDto) {
    const auth = await this.authorizeGuardian(userId, query.schoolId);

    let targetStudentIds = auth.linkedStudentIds;
    if (query.studentId) {
      if (!auth.linkedStudentIds.includes(query.studentId)) {
        throw new ForbiddenException(
          "Unauthorized: Requested student is not linked to your guardian account."
        );
      }
      targetStudentIds = [query.studentId];
    }

    const page = Number(query.page) || 1;
    const limit = Number(query.limit) || 20;
    const skip = (page - 1) * limit;

    const whereClause: any = {
      schoolId: query.schoolId,
      payment: {
        studentId: { in: targetStudentIds },
        settlementStatus: FinPaymentSettlementStatus.CONFIRMED,
      },
    };

    const [total, receipts] = await Promise.all([
      db.finPaymentReceipt.count({ where: whereClause }),
      db.finPaymentReceipt.findMany({
        where: whereClause,
        include: {
          payment: {
            include: {
              student: true,
              allocations: {
                include: {
                  invoice: true,
                },
              },
            },
          },
        },
        orderBy: { receiptDate: "desc" },
        skip,
        take: limit,
      }),
    ]);

    return {
      data: receipts.map((r) => ({
        id: r.id,
        receiptNumber: r.receiptNumber,
        receiptDate: r.receiptDate,
        totalAmount: Number(r.totalAmount),
        currency: r.currency,
        payerName: r.payerName,
        notes: r.notes,
        paymentChannel: r.payment.channel,
        paymentNumber: r.payment.paymentNumber,
        studentName: `${r.payment.student.firstName} ${r.payment.student.lastName}`,
        studentNumber: r.payment.student.studentNumber,
        invoiceNumber: r.payment.allocations[0]?.invoice?.invoiceNumber || null,
      })),
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  /**
   * Single Receipt Details (IDOR Protected)
   */
  async getReceiptDetails(userId: string, schoolId: string, receiptId: string) {
    const auth = await this.authorizeGuardian(userId, schoolId);

    const receipt = await db.finPaymentReceipt.findFirst({
      where: { id: receiptId, schoolId },
      include: {
        payment: {
          include: {
            student: true,
            walletTransactions: {
              where: {
                type: FinWalletTransactionType.CREDIT_TOPUP,
                status: FinWalletTransactionStatus.COMPLETED,
              },
              include: {
                wallet: {
                  select: { id: true, walletNumber: true },
                },
              },
            },
            allocations: {
              include: {
                invoice: {
                  include: {
                    term: true,
                    items: true,
                  },
                },
              },
            },
          },
        },
      },
    });

    if (!receipt) {
      throw new NotFoundException("Receipt not found.");
    }

    if (!auth.linkedStudentIds.includes(receipt.payment.studentId)) {
      throw new ForbiddenException(
        "Unauthorized: Receipt does not belong to any of your linked wards."
      );
    }

    return this.formatGuardianReceiptDetails(receipt);
  }

  public formatGuardianReceiptDetails(receipt: any) {
    if (receipt.payment?.settlementStatus !== FinPaymentSettlementStatus.CONFIRMED) {
      throw new BadRequestException(
        "Official receipt is only available for confirmed, settled payments."
      );
    }

    const allocations = (receipt.payment.allocations || []).map((a: any) => ({
      allocationId: a.id,
      invoiceId: a.invoice.id,
      invoiceNumber: a.invoice.invoiceNumber,
      amountApplied: Number(a.allocatedAmount),
      invoiceTotal: Number(a.invoice.totalAmount || 0),
      invoicePaidAmount: Number(a.invoice.paidAmount || 0),
      invoiceBalanceRemaining: Number(a.invoice.balanceRemaining || 0),
      invoiceStatus: a.invoice.status,
      termName: a.invoice.term?.name,
      items: (a.invoice.items || []).map((item: any) => ({
        description: item.description || item.name,
        feeType: item.category || item.feeType,
        amount: Number(item.subtotalAmount || item.unitAmount || item.amount || 0),
      })),
    }));

    const walletTopup = extractWalletTopupInfo(receipt.payment);
    const receiptCategory = classifyReceipt(allocations, walletTopup);

    return {
      id: receipt.id,
      receiptNumber: receipt.receiptNumber,
      receiptDate: receipt.receiptDate,
      totalAmount: Number(receipt.totalAmount),
      currency: receipt.currency,
      payerName: receipt.payerName,
      payerRelationship: receipt.payment.payerRelationship,
      payerPhone: receipt.payment.payerPhone,
      payerEmail: receipt.payment.payerEmail,
      channel: receipt.payment.channel,
      transactionReference: receipt.payment.transactionReference,
      notes: receipt.notes,
      receiptCategory,
      walletTopup,
      unappliedAmount: Number(receipt.payment.unallocatedAmount || 0),
      allocations,
      student: receipt.payment.student
        ? {
            id: receipt.payment.student.id,
            admissionNumber: receipt.payment.student.studentNumber,
            firstName: receipt.payment.student.firstName,
            lastName: receipt.payment.student.lastName,
          }
        : null,
      payment: {
        id: receipt.payment.id,
        paymentNumber: receipt.payment.paymentNumber,
        channel: receipt.payment.channel,
        amount: Number(receipt.payment.amount),
        allocatedAmount: Number(receipt.payment.allocatedAmount || 0),
        unallocatedAmount: Number(receipt.payment.unallocatedAmount || 0),
        paymentDate: receipt.payment.paymentDate,
        settlementStatus: receipt.payment.settlementStatus,
        studentName: `${receipt.payment.student.firstName} ${receipt.payment.student.lastName}`,
        studentNumber: receipt.payment.student.studentNumber,
        invoices: allocations.map((a: any) => ({
          invoiceId: a.invoiceId,
          invoiceNumber: a.invoiceNumber,
          allocatedAmount: a.amountApplied,
          invoiceBalanceRemaining: a.invoiceBalanceRemaining,
        })),
      },
    };
  }

  async getGuardianInvoicePdf(userId: string, schoolId: string, invoiceId: string): Promise<Buffer> {
    const details = await this.getInvoiceDetails(userId, schoolId, invoiceId);
    const auth = await this.authorizeGuardian(userId, schoolId);
    const school = await db.school.findUnique({
      where: { id: auth.schoolId },
      select: { id: true, name: true, code: true },
    });
    return this.pdfEngine.generateInvoicePdf({
      ...details,
      school: school || { name: 'Springfield Academy', code: 'SCH-SPF' },
      student: {
        firstName: details.studentName ? details.studentName.split(' ')[0] : 'Student',
        lastName: details.studentName ? details.studentName.split(' ').slice(1).join(' ') : '',
        studentNumber: details.studentNumber,
      },
      guardianName: `${auth.guardian.firstName} ${auth.guardian.lastName}`,
    });
  }

  async getGuardianReceiptPdf(userId: string, schoolId: string, receiptId: string): Promise<Buffer> {
    const details = await this.getReceiptDetails(userId, schoolId, receiptId);
    const auth = await this.authorizeGuardian(userId, schoolId);
    const school = await db.school.findUnique({
      where: { id: auth.schoolId },
      select: { id: true, name: true, code: true },
    });
    return this.pdfEngine.generateReceiptPdf({
      ...details,
      school: school || { name: 'Springfield Academy', code: 'SCH-SPF' },
    });
  }

  async getGuardianStatement(userId: string, schoolId: string, startDate?: string, endDate?: string) {
    const auth = await this.authorizeGuardian(userId, schoolId);
    const school = await db.school.findUnique({
      where: { id: auth.schoolId },
      select: { id: true, name: true, code: true },
    });

    const whereInvoice: any = {
      schoolId: auth.schoolId,
      studentId: { in: auth.linkedStudentIds },
    };
    if (startDate || endDate) {
      whereInvoice.createdAt = {};
      if (startDate) whereInvoice.createdAt.gte = new Date(startDate);
      if (endDate) whereInvoice.createdAt.lte = new Date(endDate);
    }

    const invoices = await db.finInvoice.findMany({
      where: whereInvoice,
      include: {
        student: { select: { id: true, firstName: true, lastName: true, studentNumber: true } },
      },
      orderBy: { createdAt: 'asc' },
    });

    const whereReceipt: any = {
      schoolId: auth.schoolId,
      payment: {
        studentId: { in: auth.linkedStudentIds },
      },
    };
    if (startDate || endDate) {
      whereReceipt.createdAt = {};
      if (startDate) whereReceipt.createdAt.gte = new Date(startDate);
      if (endDate) whereReceipt.createdAt.lte = new Date(endDate);
    }

    const receipts = await db.finPaymentReceipt.findMany({
      where: whereReceipt,
      include: {
        payment: {
          include: {
            student: { select: { id: true, firstName: true, lastName: true, studentNumber: true } },
          },
        },
      },
      orderBy: { createdAt: 'asc' },
    });

    // Wallet balance
    const wallet = await db.finFamilyWallet.findFirst({
      where: { schoolId: auth.schoolId, guardianId: auth.guardian.id },
      include: {
        transactions: {
          orderBy: { createdAt: 'asc' },
        },
      },
    });

    let totalInvoiced = 0;
    let totalPaid = 0;
    let netOutstanding = 0;

    const transactions: any[] = [];

    for (const inv of invoices) {
      const invTotal = Number(inv.totalAmount);
      const invBal = Number(inv.balanceRemaining);
      totalInvoiced += invTotal;
      netOutstanding += invBal;
      transactions.push({
        date: inv.createdAt,
        reference: inv.invoiceNumber,
        studentName: `${inv.student.firstName} ${inv.student.lastName}`,
        type: 'INVOICE',
        description: `Tuition Invoice (${inv.status})`,
        debit: invTotal,
        credit: null,
      });
    }

    for (const rct of receipts) {
      const rctAmt = Number(rct.totalAmount);
      totalPaid += rctAmt;
      transactions.push({
        date: rct.receiptDate || rct.createdAt,
        reference: rct.receiptNumber,
        studentName: `${rct.payment.student.firstName} ${rct.payment.student.lastName}`,
        type: 'PAYMENT',
        description: `Payment Receipt (${rct.payment.channel})`,
        debit: null,
        credit: rctAmt,
      });
    }

    // Add wallet transactions
    if (wallet && wallet.transactions) {
      for (const wtx of wallet.transactions) {
        const amt = Number(wtx.amount);
        if (wtx.type === FinWalletTransactionType.CREDIT_TOPUP) {
          transactions.push({
            date: wtx.createdAt,
            reference: `WLT-TOPUP-${wtx.id.slice(0, 8)}`,
            studentName: 'Family Wallet',
            type: 'WALLET_TOPUP',
            description: 'Family Stored-Value Top-Up',
            debit: null,
            credit: amt,
          });
        } else if (wtx.type === FinWalletTransactionType.DEBIT_INVOICE_PAYMENT) {
          transactions.push({
            date: wtx.createdAt,
            reference: `WLT-SPEND-${wtx.id.slice(0, 8)}`,
            studentName: 'Family Wallet',
            type: 'WALLET_SPEND',
            description: 'Wallet Fee Settlement',
            debit: amt,
            credit: null,
          });
        }
      }
    }

    // Sort chronologically
    transactions.sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());

    return {
      guardianId: auth.guardian.id,
      guardianName: `${auth.guardian.firstName} ${auth.guardian.lastName}`,
      guardianPhone: auth.guardian.phone,
      guardianEmail: auth.guardian.email,
      schoolName: school?.name || 'Springfield Academy',
      wards: auth.studentLinks.map((sl: any) => sl.student),
      startDate: startDate || new Date(Date.now() - 90 * 24 * 3600 * 1000).toISOString(),
      endDate: endDate || new Date().toISOString(),
      totalInvoiced: Math.round(totalInvoiced * 100) / 100,
      totalPaid: Math.round(totalPaid * 100) / 100,
      walletBalance: wallet ? Number(wallet.balance) : 0,
      netOutstanding: Math.round(netOutstanding * 100) / 100,
      transactions,
    };
  }

  async getGuardianStatementPdf(userId: string, schoolId: string, startDate?: string, endDate?: string): Promise<Buffer> {
    const statement = await this.getGuardianStatement(userId, schoolId, startDate, endDate);
    return this.pdfEngine.generateGuardianStatementPdf(statement);
  }
}
