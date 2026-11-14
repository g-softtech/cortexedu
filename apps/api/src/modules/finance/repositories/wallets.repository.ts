import { Injectable } from "@nestjs/common";
import {
  db,
  Prisma,
  FinWalletStatus,
  FinWalletTransactionType,
  FinWalletTransactionStatus,
} from "@schoolos/database";

@Injectable()
export class WalletsRepository {
  async findWalletById(tenantId: string, schoolId: string, id: string) {
    return db.finFamilyWallet.findFirst({
      where: { id, tenantId, schoolId },
      include: {
        guardian: {
          include: {
            students: {
              where: {
                student: { schoolId, tenantId },
              },
              include: {
                student: {
                  include: {
                    currentCampus: true,
                  },
                },
              },
            },
          },
        },
      },
    });
  }

  async findWalletByGuardianId(tenantId: string, schoolId: string, guardianId: string) {
    return db.finFamilyWallet.findFirst({
      where: { guardianId, tenantId, schoolId },
      include: {
        guardian: {
          include: {
            students: {
              where: {
                student: { schoolId, tenantId },
              },
              include: {
                student: true,
              },
            },
          },
        },
      },
    });
  }

  async findWalletByNumber(schoolId: string, walletNumber: string) {
    return db.finFamilyWallet.findFirst({
      where: { schoolId, walletNumber },
    });
  }

  async createWallet(data: Prisma.FinFamilyWalletUncheckedCreateInput, tx?: Prisma.TransactionClient) {
    const client = tx || db;
    return client.finFamilyWallet.create({ data });
  }

  async updateWalletBalance(walletId: string, newBalance: number, tx?: Prisma.TransactionClient) {
    const client = tx || db;
    return client.finFamilyWallet.update({
      where: { id: walletId },
      data: { balance: newBalance },
    });
  }

  async updateWalletStatus(walletId: string, status: FinWalletStatus, tx?: Prisma.TransactionClient) {
    const client = tx || db;
    return client.finFamilyWallet.update({
      where: { id: walletId },
      data: { status },
    });
  }

  async findTransactionByIdempotencyKey(schoolId: string, idempotencyKey: string) {
    return db.finWalletTransaction.findFirst({
      where: { schoolId, idempotencyKey },
    });
  }

  async createTransaction(data: Prisma.FinWalletTransactionUncheckedCreateInput, tx?: Prisma.TransactionClient) {
    const client = tx || db;
    return client.finWalletTransaction.create({ data });
  }

  async findWallets(
    tenantId: string,
    schoolId: string,
    params: {
      guardianId?: string;
      status?: FinWalletStatus;
      search?: string;
      page?: number;
      limit?: number;
    }
  ) {
    const page = params.page || 1;
    const limit = params.limit || 20;
    const skip = (page - 1) * limit;

    const where: Prisma.FinFamilyWalletWhereInput = {
      tenantId,
      schoolId,
    };

    if (params.guardianId) where.guardianId = params.guardianId;
    if (params.status) where.status = params.status;
    if (params.search) {
      where.OR = [
        { walletNumber: { contains: params.search, mode: "insensitive" } },
        { guardian: { firstName: { contains: params.search, mode: "insensitive" } } },
        { guardian: { lastName: { contains: params.search, mode: "insensitive" } } },
        { guardian: { email: { contains: params.search, mode: "insensitive" } } },
      ];
    }

    const [wallets, total] = await Promise.all([
      db.finFamilyWallet.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: "desc" },
        include: {
          guardian: {
            include: {
              students: {
                where: {
                  student: { schoolId, tenantId },
                },
                include: {
                  student: true,
                },
              },
            },
          },
        },
      }),
      db.finFamilyWallet.count({ where }),
    ]);

    return {
      data: wallets,
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async findWalletTransactions(
    tenantId: string,
    schoolId: string,
    params: {
      walletId?: string;
      type?: FinWalletTransactionType;
      status?: FinWalletTransactionStatus;
      page?: number;
      limit?: number;
    }
  ) {
    const page = params.page || 1;
    const limit = params.limit || 20;
    const skip = (page - 1) * limit;

    const where: Prisma.FinWalletTransactionWhereInput = {
      tenantId,
      schoolId,
    };

    if (params.walletId) where.walletId = params.walletId;
    if (params.type) where.type = params.type;
    if (params.status) where.status = params.status;

    const [transactions, total] = await Promise.all([
      db.finWalletTransaction.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: "desc" },
        include: {
          wallet: {
            include: {
              guardian: true,
            },
          },
          payment: true,
          invoice: true,
          student: true,
        },
      }),
      db.finWalletTransaction.count({ where }),
    ]);

    return {
      data: transactions,
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async findEligibleWards(tenantId: string, schoolId: string, guardianId: string) {
    const studentGuardians = await db.studentGuardian.findMany({
      where: {
        guardianId,
        tenantId,
        student: { schoolId, tenantId },
      },
      include: {
        student: {
          include: {
            currentCampus: true,
            invoices: {
              where: {
                status: { in: ["ISSUED", "PARTIALLY_PAID"] },
              },
              orderBy: { dueDate: "asc" },
            },
          },
        },
      },
    });

    return studentGuardians.map((sg) => sg.student);
  }

  async findActiveWalletBalancesSum(tenantId: string, schoolId: string) {
    const result = await db.finFamilyWallet.aggregate({
      where: {
        tenantId,
        schoolId,
        status: { not: FinWalletStatus.CLOSED },
      },
      _sum: {
        balance: true,
      },
    });

    return Number(result._sum.balance || 0);
  }

  async findEligibleGuardians(
    tenantId: string,
    schoolId: string,
    search?: string
  ) {
    const where: Prisma.GuardianWhereInput = {
      tenantId,
      students: {
        some: {
          student: {
            schoolId,
            tenantId,
          },
        },
      },
    };

    if (search && search.trim()) {
      const term = search.trim();
      where.OR = [
        { firstName: { contains: term, mode: "insensitive" } },
        { lastName: { contains: term, mode: "insensitive" } },
        { email: { contains: term, mode: "insensitive" } },
        { phone: { contains: term, mode: "insensitive" } },
        {
          students: {
            some: {
              student: {
                OR: [
                  { firstName: { contains: term, mode: "insensitive" } },
                  { lastName: { contains: term, mode: "insensitive" } },
                  { studentNumber: { contains: term, mode: "insensitive" } },
                ],
              },
            },
          },
        },
      ];
    }

    const guardians = await (db.guardian as any).findMany({
      where,
      take: 20,
      orderBy: { lastName: "asc" },
      include: {
        students: {
          where: {
            student: { schoolId, tenantId },
          },
          include: {
            student: {
              include: {
                currentCampus: true,
              },
            },
          },
        },
        wallets: {
          where: { schoolId, tenantId },
        },
      },
    });

    return guardians.map((g: any) => ({
      id: g.id,
      firstName: g.firstName,
      lastName: g.lastName,
      fullName: `${g.firstName} ${g.lastName}`.trim(),
      email: g.email,
      phone: g.phone,
      hasWallet: g.wallets.length > 0,
      walletNumber: g.wallets[0]?.walletNumber || null,
      walletId: g.wallets[0]?.id || null,
      wards: g.students.map((sg: any) => ({
        id: sg.student.id,
        studentNumber: sg.student.studentNumber,
        firstName: sg.student.firstName,
        lastName: sg.student.lastName,
        fullName: `${sg.student.firstName} ${sg.student.lastName}`.trim(),
        campusName: sg.student.currentCampus?.name || null,
        relationship: sg.relationship,
        isPrimary: sg.isPrimary,
      })),
    }));
  }
}

