import { Injectable } from "@nestjs/common";
import { db, Prisma, FinRefundStatus } from "@schoolos/database";

@Injectable()
export class RefundsRepository {
  async createRefund(
    data: Prisma.FinRefundUncheckedCreateInput,
    tx?: Prisma.TransactionClient
  ) {
    const client = tx || db;
    return client.finRefund.create({
      data,
      include: {
        payment: {
          include: {
            student: true,
            allocations: {
              include: { invoice: true },
            },
          },
        },
        invoice: true,
        campus: true,
        school: true,
      },
    });
  }

  async findRefundById(id: string, tx?: Prisma.TransactionClient) {
    const client = tx || db;
    return client.finRefund.findUnique({
      where: { id },
      include: {
        payment: {
          include: {
            student: true,
            allocations: {
              include: { invoice: true },
            },
          },
        },
        invoice: {
          include: { items: true },
        },
        journalEntry: {
          include: {
            lines: {
              include: { account: true },
            },
          },
        },
        campus: true,
        school: true,
      },
    });
  }

  async findRefundByRefundNumber(
    schoolId: string,
    refundNumber: string,
    tx?: Prisma.TransactionClient
  ) {
    const client = tx || db;
    return client.finRefund.findUnique({
      where: {
        schoolId_refundNumber: {
          schoolId,
          refundNumber,
        },
      },
      include: {
        payment: {
          include: { student: true },
        },
        invoice: true,
        campus: true,
        school: true,
      },
    });
  }

  async updateRefund(
    id: string,
    data: Prisma.FinRefundUncheckedUpdateInput,
    tx?: Prisma.TransactionClient
  ) {
    const client = tx || db;
    return client.finRefund.update({
      where: { id },
      data,
      include: {
        payment: {
          include: { student: true },
        },
        invoice: true,
        journalEntry: {
          include: {
            lines: {
              include: { account: true },
            },
          },
        },
        campus: true,
        school: true,
      },
    });
  }

  async findRefunds(params: {
    tenantId: string;
    schoolId: string;
    campusId?: string;
    paymentId?: string;
    studentId?: string;
    status?: FinRefundStatus;
    search?: string;
    fromDate?: string;
    toDate?: string;
    page?: number;
    limit?: number;
  }) {
    const {
      tenantId,
      schoolId,
      campusId,
      paymentId,
      studentId,
      status,
      search,
      fromDate,
      toDate,
      page = 1,
      limit = 25,
    } = params;

    const where: Prisma.FinRefundWhereInput = {
      tenantId,
      schoolId,
      ...(campusId ? { campusId } : {}),
      ...(paymentId ? { paymentId } : {}),
      ...(studentId ? { payment: { studentId } } : {}),
      ...(status ? { status } : {}),
      ...(search
        ? {
            OR: [
              { refundNumber: { contains: search, mode: "insensitive" } },
              { reason: { contains: search, mode: "insensitive" } },
              { payment: { paymentNumber: { contains: search, mode: "insensitive" } } },
              { payment: { payerName: { contains: search, mode: "insensitive" } } },
              { payment: { student: { firstName: { contains: search, mode: "insensitive" } } } },
              { payment: { student: { lastName: { contains: search, mode: "insensitive" } } } },
            ],
          }
        : {}),
      ...(fromDate || toDate
        ? {
            requestedAt: {
              ...(fromDate ? { gte: new Date(fromDate) } : {}),
              ...(toDate ? { lte: new Date(toDate) } : {}),
            },
          }
        : {}),
    };

    const skip = (page - 1) * limit;

    const [total, refunds] = await Promise.all([
      db.finRefund.count({ where }),
      db.finRefund.findMany({
        where,
        skip,
        take: limit,
        orderBy: { requestedAt: "desc" },
        include: {
          payment: {
            include: { student: true },
          },
          invoice: true,
          campus: true,
        },
      }),
    ]);

    return {
      data: refunds,
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async lockPaymentForRefund(
    paymentId: string,
    tx: Prisma.TransactionClient
  ) {
    const rows = await tx.$queryRawUnsafe<any[]>(
      `SELECT * FROM "fin_payments" WHERE id = $1 FOR UPDATE`,
      paymentId
    );
    return rows[0] || null;
  }

  async lockInvoiceForRefund(
    invoiceId: string,
    tx: Prisma.TransactionClient
  ) {
    const rows = await tx.$queryRawUnsafe<any[]>(
      `SELECT * FROM "fin_invoices" WHERE id = $1 FOR UPDATE`,
      invoiceId
    );
    return rows[0] || null;
  }

  async lockRefund(
    refundId: string,
    tx: Prisma.TransactionClient
  ) {
    const rows = await tx.$queryRawUnsafe<any[]>(
      `SELECT * FROM "fin_refunds" WHERE id = $1 FOR UPDATE`,
      refundId
    );
    return rows[0] || null;
  }
}

