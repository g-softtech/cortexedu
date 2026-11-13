import { Injectable } from "@nestjs/common";
import { db, Prisma, FinPaymentSettlementStatus, FinPaymentReconciliationStatus, FinPaymentChannel } from "@schoolos/database";

@Injectable()
export class PaymentsRepository {
  async findPaymentById(schoolId: string, id: string, tx?: Prisma.TransactionClient) {
    const client = tx || db;
    return client.finPayment.findFirst({
      where: { schoolId, id },
      include: {
        student: true,
        depositedAccount: true,
        journalEntry: {
          include: { lines: { include: { account: true } } },
        },
        allocations: {
          include: { invoice: true },
        },
        receipts: true,
        refunds: true,
      },
    });
  }

  async findPaymentByIdForUpdate(schoolId: string, id: string, tx: Prisma.TransactionClient) {
    const rows = await tx.$queryRawUnsafe<Array<{ id: string }>>(
      `SELECT "id" FROM "fin_payments" WHERE "schoolId" = $1 AND "id" = $2 FOR UPDATE`,
      schoolId,
      id
    );
    if (!rows || rows.length === 0) return null;
    return tx.finPayment.findFirst({
      where: { schoolId, id },
      include: {
        allocations: { include: { invoice: true } },
      },
    });
  }

  async findPaymentByIdempotencyKey(schoolId: string, idempotencyKey: string) {
    return db.finPayment.findFirst({
      where: { schoolId, idempotencyKey },
      include: {
        student: true,
        allocations: { include: { invoice: true } },
        depositedAccount: true,
        journalEntry: true,
      },
    });
  }

  async findPaymentByTransactionReference(schoolId: string, transactionReference: string) {
    return db.finPayment.findFirst({
      where: { schoolId, transactionReference },
    });
  }

  async createPayment(
    data: Prisma.FinPaymentUncheckedCreateInput,
    tx?: Prisma.TransactionClient
  ) {
    const client = tx || db;
    return client.finPayment.create({
      data,
      include: {
        student: true,
        depositedAccount: true,
      },
    });
  }

  async updatePayment(
    id: string,
    data: Prisma.FinPaymentUncheckedUpdateInput,
    tx?: Prisma.TransactionClient
  ) {
    const client = tx || db;
    return client.finPayment.update({
      where: { id },
      data,
    });
  }

  async createAllocation(
    data: Prisma.FinPaymentAllocationUncheckedCreateInput,
    tx?: Prisma.TransactionClient
  ) {
    const client = tx || db;
    return client.finPaymentAllocation.create({
      data,
      include: { invoice: true },
    });
  }

  async findAllocationsByPaymentId(paymentId: string, tx?: Prisma.TransactionClient) {
    const client = tx || db;
    return client.finPaymentAllocation.findMany({
      where: { paymentId },
      include: { invoice: true },
      orderBy: { createdAt: "asc" },
    });
  }

  async findPayments(params: {
    tenantId: string;
    schoolId: string;
    campusId?: string | null;
    studentId?: string;
    channel?: FinPaymentChannel;
    settlementStatus?: FinPaymentSettlementStatus;
    reconciliationStatus?: FinPaymentReconciliationStatus;
    fromDate?: string;
    toDate?: string;
    page?: number;
    limit?: number;
  }) {
    const {
      tenantId,
      schoolId,
      campusId,
      studentId,
      channel,
      settlementStatus,
      reconciliationStatus,
      fromDate,
      toDate,
      page = 1,
      limit = 25,
    } = params;

    const where: Prisma.FinPaymentWhereInput = {
      tenantId,
      schoolId,
      ...(campusId ? { campusId } : {}),
      ...(studentId ? { studentId } : {}),
      ...(channel ? { channel } : {}),
      ...(settlementStatus ? { settlementStatus } : {}),
      ...(reconciliationStatus ? { reconciliationStatus } : {}),
      ...(fromDate || toDate
        ? {
            paymentDate: {
              ...(fromDate ? { gte: new Date(fromDate) } : {}),
              ...(toDate ? { lte: new Date(toDate) } : {}),
            },
          }
        : {}),
    };

    const skip = (page - 1) * limit;

    const [total, payments] = await Promise.all([
      db.finPayment.count({ where }),
      db.finPayment.findMany({
        where,
        skip,
        take: limit,
        orderBy: { paymentDate: "desc" },
        include: {
          student: true,
          campus: true,
          depositedAccount: true,
          allocations: {
            include: { invoice: true },
          },
        },
      }),
    ]);

    return {
      data: payments,
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }
}

