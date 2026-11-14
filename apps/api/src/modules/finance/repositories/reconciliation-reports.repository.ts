import { Injectable } from "@nestjs/common";
import {
  db,
  FinPaymentChannel,
  FinPaymentSettlementStatus,
  FinPaymentReconciliationStatus,
  FinInvoiceStatus,
  FinCreditNoteStatus,
  FinRefundStatus,
  Prisma,
} from "@schoolos/database";

@Injectable()
export class ReconciliationReportsRepository {
  /**
   * Find payment by ID with tenant and school scope
   */
  async findPaymentById(tenantId: string, schoolId: string, paymentId: string) {
    return db.finPayment.findFirst({
      where: {
        id: paymentId,
        tenantId,
        schoolId,
      },
      include: {
        student: {
          select: {
            id: true,
            studentNumber: true,
            firstName: true,
            lastName: true,
          },
        },
        campus: {
          select: {
            id: true,
            name: true,
          },
        },
        depositedAccount: true,
        allocations: true,
        refunds: true,
      },
    });
  }

  /**
   * Update single payment reconciliation status and audit details
   */
  async updatePaymentReconciliation(
    tenantId: string,
    schoolId: string,
    paymentId: string,
    data: {
      reconciliationStatus: FinPaymentReconciliationStatus;
      reconciledAt: Date | null;
      reconciledById: string | null;
      reconciliationNotes?: string | null;
    },
    tx?: Prisma.TransactionClient
  ) {
    const client = tx || db;
    return client.finPayment.update({
      where: {
        id: paymentId,
        tenantId,
        schoolId,
      },
      data: {
        reconciliationStatus: data.reconciliationStatus,
        reconciledAt: data.reconciledAt,
        reconciledById: data.reconciledById,
        reconciliationNotes: data.reconciliationNotes,
      },
    });
  }

  /**
   * Find payments for batch reconciliation pre-flight validation
   */
  async findPaymentsForBatchValidation(
    tenantId: string,
    paymentIds: string[]
  ) {
    return db.finPayment.findMany({
      where: {
        id: { in: paymentIds },
        tenantId,
      },
      select: {
        id: true,
        schoolId: true,
        campusId: true,
        settlementStatus: true,
        reconciliationStatus: true,
        paymentNumber: true,
        amount: true,
      },
    });
  }

  /**
   * Batch update payment reconciliation status (transactional)
   */
  async batchUpdatePaymentReconciliation(
    tenantId: string,
    schoolId: string,
    paymentIds: string[],
    data: {
      reconciliationStatus: FinPaymentReconciliationStatus;
      reconciledAt: Date | null;
      reconciledById: string | null;
      reconciliationNotes?: string | null;
    },
    tx?: Prisma.TransactionClient
  ) {
    const client = tx || db;
    return client.finPayment.updateMany({
      where: {
        id: { in: paymentIds },
        tenantId,
        schoolId,
        settlementStatus: FinPaymentSettlementStatus.CONFIRMED,
      },
      data: {
        reconciliationStatus: data.reconciliationStatus,
        reconciledAt: data.reconciledAt,
        reconciledById: data.reconciledById,
        reconciliationNotes: data.reconciliationNotes,
      },
    });
  }

  /**
   * Query payments for daily cashbook and settlement reconciliation
   */
  async findCashbookPayments(
    tenantId: string,
    schoolId: string,
    filters: {
      campusId?: string;
      startDate?: Date;
      endDate?: Date;
      channel?: FinPaymentChannel;
      cashierId?: string;
      reconciliationStatus?: FinPaymentReconciliationStatus;
    }
  ) {
    const where: Prisma.FinPaymentWhereInput = {
      tenantId,
      schoolId,
      ...(filters.campusId ? { campusId: filters.campusId } : {}),
      ...(filters.channel ? { channel: filters.channel } : {}),
      ...(filters.cashierId ? { receivedById: filters.cashierId } : {}),
      ...(filters.reconciliationStatus ? { reconciliationStatus: filters.reconciliationStatus } : {}),
      ...(filters.startDate || filters.endDate
        ? {
            paymentDate: {
              ...(filters.startDate ? { gte: filters.startDate } : {}),
              ...(filters.endDate ? { lte: filters.endDate } : {}),
            },
          }
        : {}),
    };

    return db.finPayment.findMany({
      where,
      orderBy: { paymentDate: "desc" },
      include: {
        student: {
          select: {
            id: true,
            studentNumber: true,
            firstName: true,
            lastName: true,
          },
        },
        campus: {
          select: {
            id: true,
            name: true,
          },
        },
        depositedAccount: {
          select: {
            id: true,
            code: true,
            name: true,
          },
        },
        receipts: {
          select: {
            id: true,
            receiptNumber: true,
            receiptDate: true,
          },
        },
        allocations: {
          select: {
            id: true,
            allocatedAmount: true,
            invoiceId: true,
            invoice: {
              select: {
                id: true,
                invoiceNumber: true,
                totalAmount: true,
                paidAmount: true,
                balanceRemaining: true,
              },
            },
          },
        },
        refunds: {
          select: {
            id: true,
            refundNumber: true,
            amount: true,
            status: true,
            disbursementChannel: true,
            disbursedAt: true,
          },
        },
      },
    });
  }

  /**
   * Query open / outstanding invoices for debtor aging analysis
   */
  async findDebtorInvoices(
    tenantId: string,
    schoolId: string,
    filters: {
      campusId?: string;
      classArmId?: string;
      search?: string;
    }
  ) {
    const where: Prisma.FinInvoiceWhereInput = {
      tenantId,
      schoolId,
      status: {
        in: [FinInvoiceStatus.ISSUED, FinInvoiceStatus.PARTIALLY_PAID],
      },
      balanceRemaining: { gt: 0 },
      ...(filters.campusId ? { campusId: filters.campusId } : {}),
      ...(filters.search
        ? {
            OR: [
              { invoiceNumber: { contains: filters.search, mode: "insensitive" } },
              {
                student: {
                  OR: [
                    { firstName: { contains: filters.search, mode: "insensitive" } },
                    { lastName: { contains: filters.search, mode: "insensitive" } },
                    { studentNumber: { contains: filters.search, mode: "insensitive" } },
                  ],
                },
              },
            ],
          }
        : {}),
    };

    return db.finInvoice.findMany({
      where,
      orderBy: [{ studentId: "asc" }, { dueDate: "asc" }],
      include: {
        student: {
          select: {
            id: true,
            studentNumber: true,
            firstName: true,
            lastName: true,
            enrollments: {
              where: { status: "ACTIVE" },
              select: {
                id: true,
                classArm: {
                  select: {
                    id: true,
                    name: true,
                    class: {
                      select: {
                        id: true,
                        name: true,
                      },
                    },
                  },
                },
              },
              take: 1,
            },
          },
        },
        campus: {
          select: {
            id: true,
            name: true,
          },
        },
        items: true,
        creditNotes: {
          where: {
            status: { not: FinCreditNoteStatus.VOIDED },
          },
          select: {
            id: true,
            creditNoteNumber: true,
            amount: true,
            status: true,
          },
        },
      },
    });
  }

  /**
   * Get all active accounts in school
   */
  async findSchoolAccounts(tenantId: string, schoolId: string) {
    return db.finAccount.findMany({
      where: { tenantId, schoolId, isActive: true },
      orderBy: { code: "asc" },
    });
  }

  /**
   * Get posted journal lines for GL sub-ledger cross reconciliation
   */
  async findPostedJournalLines(
    tenantId: string,
    schoolId: string,
    filters?: {
      periodId?: string;
      campusId?: string;
    }
  ) {
    return db.finJournalLine.findMany({
      where: {
        tenantId,
        schoolId,
        journalEntry: {
          isPosted: true,
          ...(filters?.periodId ? { periodId: filters.periodId } : {}),
          ...(filters?.campusId ? { OR: [{ campusId: filters.campusId }, { campusId: null }] } : {}),
        },
      },
      select: {
        id: true,
        accountId: true,
        debit: true,
        credit: true,
        journalEntryId: true,
        account: {
          select: {
            id: true,
            code: true,
            name: true,
            category: true,
            normalBalance: true,
          },
        },
      },
    });
  }

  /**
   * Scan payments for fund conservation invariant verification
   */
  async findPaymentsForConservationAudit(tenantId: string, schoolId: string, campusId?: string) {
    return db.finPayment.findMany({
      where: {
        tenantId,
        schoolId,
        ...(campusId ? { campusId } : {}),
      },
      select: {
        id: true,
        paymentNumber: true,
        channel: true,
        settlementStatus: true,
        amount: true,
        allocatedAmount: true,
        unallocatedAmount: true,
        refundedAmount: true,
        walletFundedAmount: true,
        allocations: {
          select: {
            id: true,
            allocatedAmount: true,
          },
        },
        refunds: {
          where: { status: FinRefundStatus.DISBURSED },
          select: {
            id: true,
            amount: true,
          },
        },
      },
    });
  }

  /**
   * Get all invoices for subledger AR total
   */
  async findInvoicesForArAudit(tenantId: string, schoolId: string, campusId?: string) {
    return db.finInvoice.findMany({
      where: {
        tenantId,
        schoolId,
        status: { not: FinInvoiceStatus.VOIDED },
        ...(campusId ? { campusId } : {}),
      },
      select: {
        id: true,
        invoiceNumber: true,
        status: true,
        totalAmount: true,
        paidAmount: true,
        balanceRemaining: true,
        items: {
          select: {
            id: true,
            subtotalAmount: true,
          },
        },
      },
    });
  }

  /**
   * Get fee structures and invoice items for collection and realization summary
   */
  async findFeeRealizationData(
    tenantId: string,
    schoolId: string,
    filters: {
      campusId?: string;
      academicYearId?: string;
      termId?: string;
    }
  ) {
    return db.finInvoice.findMany({
      where: {
        tenantId,
        schoolId,
        status: { not: FinInvoiceStatus.VOIDED },
        ...(filters.campusId ? { campusId: filters.campusId } : {}),
        ...(filters.academicYearId ? { academicYearId: filters.academicYearId } : {}),
        ...(filters.termId ? { termId: filters.termId } : {}),
      },
      include: {
        campus: {
          select: {
            id: true,
            name: true,
          },
        },
        items: true,
        creditNotes: {
          where: { status: { not: FinCreditNoteStatus.VOIDED } },
          select: {
            id: true,
            amount: true,
          },
        },
      },
    });
  }
}
