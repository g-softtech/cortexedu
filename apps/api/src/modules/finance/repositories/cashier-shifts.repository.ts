import { Injectable } from "@nestjs/common";
import { db, Prisma, FinCashierShiftStatus, FinPaymentChannel, FinPaymentSettlementStatus } from "@schoolos/database";

@Injectable()
export class CashierShiftsRepository {
  async findShiftById(schoolId: string, id: string, tx?: Prisma.TransactionClient) {
    const client = tx || db;
    return client.finCashierShift.findFirst({
      where: { schoolId, id },
      include: {
        campus: true,
        payments: {
          include: {
            allocations: {
              include: {
                invoice: true,
              },
            },
            receipts: true,
          },
        },
      },
    });
  }

  async findOpenShiftForCashier(
    schoolId: string,
    cashierId: string,
    tx?: Prisma.TransactionClient
  ) {
    const client = tx || db;
    return client.finCashierShift.findFirst({
      where: {
        schoolId,
        cashierId,
        status: FinCashierShiftStatus.OPEN,
      },
      include: {
        campus: true,
        payments: true,
      },
      orderBy: { openedAt: "desc" },
    });
  }

  async createShift(
    data: Prisma.FinCashierShiftUncheckedCreateInput,
    tx?: Prisma.TransactionClient
  ) {
    const client = tx || db;
    return client.finCashierShift.create({
      data,
      include: {
        campus: true,
      },
    });
  }

  async updateShift(
    id: string,
    data: Prisma.FinCashierShiftUncheckedUpdateInput,
    tx?: Prisma.TransactionClient
  ) {
    const client = tx || db;
    return client.finCashierShift.update({
      where: { id },
      data,
      include: {
        campus: true,
      },
    });
  }

  async calculateShiftRunningTotals(
    schoolId: string,
    shiftId: string,
    tx?: Prisma.TransactionClient
  ) {
    const client = tx || db;
    const payments = await client.finPayment.findMany({
      where: {
        schoolId,
        cashierShiftId: shiftId,
        settlementStatus: FinPaymentSettlementStatus.CONFIRMED,
      },
      select: {
        id: true,
        channel: true,
        amount: true,
        allocatedAmount: true,
        unallocatedAmount: true,
      },
    });

    let totalCollected = 0;
    let cashTotal = 0;
    let bankTransferTotal = 0;
    let posTotal = 0;
    let walletTotal = 0;
    let otherTotal = 0;

    for (const p of payments) {
      if (p.channel === FinPaymentChannel.HISTORICAL_ADJUSTMENT) {
        // SEC4611-MED-01: Historical adjustments are accounting subledger anchors, not cashier till collections
        continue;
      }
      const amt = Number(p.amount);
      totalCollected += amt;
      switch (p.channel) {
        case FinPaymentChannel.CASH:
          cashTotal += amt;
          break;
        case FinPaymentChannel.BANK_TRANSFER:
          bankTransferTotal += amt;
          break;
        case FinPaymentChannel.POS:
          posTotal += amt;
          break;
        case FinPaymentChannel.WALLET:
          walletTotal += amt;
          break;
        default:
          otherTotal += amt;
          break;
      }
    }

    return {
      paymentCount: payments.length,
      totalCollected,
      cashTotal,
      bankTransferTotal,
      posTotal,
      walletTotal,
      otherTotal,
    };
  }

  async findShifts(filter: {
    tenantId: string;
    schoolId: string;
    campusId?: string | null;
    cashierId?: string;
    status?: FinCashierShiftStatus;
    fromDate?: string;
    toDate?: string;
    page?: number;
    limit?: number;
  }) {
    const page = filter.page || 1;
    const limit = filter.limit || 20;
    const skip = (page - 1) * limit;

    const where: Prisma.FinCashierShiftWhereInput = {
      tenantId: filter.tenantId,
      schoolId: filter.schoolId,
      ...(filter.campusId ? { campusId: filter.campusId } : {}),
      ...(filter.cashierId ? { cashierId: filter.cashierId } : {}),
      ...(filter.status ? { status: filter.status } : {}),
      ...(filter.fromDate || filter.toDate
        ? {
            openedAt: {
              ...(filter.fromDate ? { gte: new Date(filter.fromDate) } : {}),
              ...(filter.toDate ? { lte: new Date(filter.toDate) } : {}),
            },
          }
        : {}),
    };

    const [total, items] = await Promise.all([
      db.finCashierShift.count({ where }),
      db.finCashierShift.findMany({
        where,
        include: {
          campus: true,
          payments: {
            select: {
              id: true,
              paymentNumber: true,
              channel: true,
              amount: true,
              settlementStatus: true,
            },
          },
        },
        orderBy: { openedAt: "desc" },
        skip,
        take: limit,
      }),
    ]);

    return {
      items,
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }
}

