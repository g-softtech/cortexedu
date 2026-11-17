import { Injectable } from "@nestjs/common";
import {
  db,
  Prisma,
  FinAccountCategory,
  FinNormalBalance,
  FinAccountingPeriodStatus,
  FinJournalSourceType,
  FinFeeStructureStatus,
  FinFeeCategory,
} from "@schoolos/database";

export interface StandardAccountDef {
  code: string;
  name: string;
  category: FinAccountCategory;
  normalBalance: FinNormalBalance;
  description: string;
}

export const STANDARD_CHART_OF_ACCOUNTS: StandardAccountDef[] = [
  { code: "1010", name: "School Operating Bank Account", category: FinAccountCategory.ASSET, normalBalance: FinNormalBalance.DEBIT, description: "Liquid funds deposited in verified school bank accounts." },
  { code: "1015", name: "Payment Gateway Clearing / In-Transit", category: FinAccountCategory.ASSET, normalBalance: FinNormalBalance.DEBIT, description: "Liquid funds collected via online gateways awaiting bank payout." },
  { code: "1020", name: "Cash-in-Hand / Cashier Till", category: FinAccountCategory.ASSET, normalBalance: FinNormalBalance.DEBIT, description: "Physical cash collected at the bursary cashier desk." },
  { code: "1200", name: "Accounts Receivable (Student Debtors)", category: FinAccountCategory.ASSET, normalBalance: FinNormalBalance.DEBIT, description: "Outstanding fees legally owed by enrolled students/guardians." },
  { code: "1310", name: "Prepaid Software & Platform Expense", category: FinAccountCategory.ASSET, normalBalance: FinNormalBalance.DEBIT, description: "Prepaid software and platform expenses for multi-term licensing." },
  { code: "2010", name: "Stored-Value Wallet Liability (Legacy)", category: FinAccountCategory.LIABILITY, normalBalance: FinNormalBalance.CREDIT, description: "Customer funds held in trust by the school awaiting allocation or refund (Legacy mapping)." },
  { code: "2020", name: "Unapplied Payments Clearing", category: FinAccountCategory.LIABILITY, normalBalance: FinNormalBalance.CREDIT, description: "Overpayments or unallocated receipts held temporarily before disposition." },
  { code: "2030", name: "Deferred Revenue (Unearned Term Fees)", category: FinAccountCategory.LIABILITY, normalBalance: FinNormalBalance.CREDIT, description: "Fees billed in advance before the educational service period is delivered." },
  { code: "2040", name: "Refund Payable / Pending Disbursal", category: FinAccountCategory.LIABILITY, normalBalance: FinNormalBalance.CREDIT, description: "Approved refunds queued for bank transfer or cash disbursement." },
  { code: "2050", name: "Family Wallet Stored-Value Liability", category: FinAccountCategory.LIABILITY, normalBalance: FinNormalBalance.CREDIT, description: "Customer funds held in trust in family wallets awaiting invoice allocation or withdrawal." },
  { code: "2060", name: "SchoolOS Platform Fee Payable", category: FinAccountCategory.LIABILITY, normalBalance: FinNormalBalance.CREDIT, description: "Accrued software platform fee obligation owed to SchoolOS." },
  { code: "3010", name: "Opening Balance Equity", category: FinAccountCategory.EQUITY, normalBalance: FinNormalBalance.CREDIT, description: "Clearing account for controlled opening balance entry during migration." },
  { code: "4010", name: "Earned Tuition Fee Revenue", category: FinAccountCategory.REVENUE, normalBalance: FinNormalBalance.CREDIT, description: "Recognized educational revenue earned across the academic term." },
  { code: "4020", name: "Earned Levies & Facility Revenue", category: FinAccountCategory.REVENUE, normalBalance: FinNormalBalance.CREDIT, description: "Recognized revenue for development levies, sports, and laboratories." },
  { code: "4090", name: "Earned Point-of-Sale / Direct Revenue", category: FinAccountCategory.REVENUE, normalBalance: FinNormalBalance.CREDIT, description: "Immediate sales revenue (uniforms, textbooks delivered at purchase)." },
  { code: "5010", name: "Approved Scholarships & Concessions", category: FinAccountCategory.EXPENSE, normalBalance: FinNormalBalance.DEBIT, description: "Authorized fee reductions, staff rebates, and merit scholarships." },
  { code: "5020", name: "Bad Debt & Write-Off Expense", category: FinAccountCategory.EXPENSE, normalBalance: FinNormalBalance.DEBIT, description: "Uncollectable student arrears formally written off by administration." },
  { code: "5030", name: "Payment Gateway & Processing Expense", category: FinAccountCategory.EXPENSE, normalBalance: FinNormalBalance.DEBIT, description: "Online gateway transaction fees and merchant processing charges." },
  { code: "5040", name: "Platform & Software License Expense", category: FinAccountCategory.EXPENSE, normalBalance: FinNormalBalance.DEBIT, description: "School operational expense for SchoolOS platform licensing (₦1,000 per student per term)." },
];

@Injectable()
export class FinanceRepository {
  // -----------------------------------------------------------
  // CHART OF ACCOUNTS
  // -----------------------------------------------------------

  async seedStandardAccounts(tenantId: string, schoolId: string): Promise<number> {
    let createdCount = 0;
    for (const acc of STANDARD_CHART_OF_ACCOUNTS) {
      const existing = await db.finAccount.findFirst({
        where: { schoolId, code: acc.code },
      });
      if (!existing) {
        await db.finAccount.create({
          data: {
            tenantId,
            schoolId,
            code: acc.code,
            name: acc.name,
            category: acc.category,
            normalBalance: acc.normalBalance,
            description: acc.description,
            isSystem: true,
          },
        });
        createdCount++;
      } else if (existing.isSystem) {
        // Safe reconciliation: update metadata if canonical name/category changed
        await db.finAccount.update({
          where: { id: existing.id },
          data: {
            name: acc.name,
            category: acc.category,
            normalBalance: acc.normalBalance,
            description: acc.description,
          },
        });
      }
    }
    return createdCount;
  }

  async findAccounts(tenantId: string, schoolId: string, category?: FinAccountCategory) {
    return db.finAccount.findMany({
      where: {
        tenantId,
        schoolId,
        isActive: true,
        ...(category ? { category } : {}),
      },
      orderBy: { code: "asc" },
    });
  }

  async findAccountByCode(tenantId: string, schoolId: string, code: string) {
    return db.finAccount.findFirst({
      where: { tenantId, schoolId, code },
    });
  }

  async findAccountById(tenantId: string, schoolId: string, id: string) {
    return db.finAccount.findFirst({
      where: { tenantId, schoolId, id },
    });
  }

  async createAccount(data: {
    tenantId: string;
    schoolId: string;
    code: string;
    name: string;
    category: FinAccountCategory;
    normalBalance: FinNormalBalance;
    description?: string;
    parentAccountId?: string;
  }) {
    return db.finAccount.create({ data });
  }

  // -----------------------------------------------------------
  // ACCOUNTING PERIODS
  // -----------------------------------------------------------

  async findPeriods(tenantId: string, schoolId: string, academicYearId?: string) {
    return db.finAccountingPeriod.findMany({
      where: {
        tenantId,
        schoolId,
        ...(academicYearId ? { academicYearId } : {}),
      },
      include: {
        academicYear: { select: { id: true, name: true, code: true } },
      },
      orderBy: { startDate: "asc" },
    });
  }

  async findPeriodById(tenantId: string, schoolId: string, periodId: string) {
    return db.finAccountingPeriod.findFirst({
      where: { tenantId, schoolId, id: periodId },
      include: {
        academicYear: { select: { id: true, name: true, code: true } },
      },
    });
  }

  async createPeriod(data: {
    tenantId: string;
    schoolId: string;
    academicYearId: string;
    name: string;
    startDate: Date;
    endDate: Date;
  }) {
    return db.finAccountingPeriod.create({
      data: {
        ...data,
        status: FinAccountingPeriodStatus.OPEN,
      },
    });
  }

  async updatePeriodStatus(
    tenantId: string,
    schoolId: string,
    periodId: string,
    status: FinAccountingPeriodStatus,
    closedByUserId?: string
  ) {
    return db.finAccountingPeriod.update({
      where: { id: periodId },
      data: {
        status,
        ...(status === FinAccountingPeriodStatus.CLOSED
          ? { closedAt: new Date(), closedByUserId }
          : {}),
      },
    });
  }

  // -----------------------------------------------------------
  // JOURNALS & GENERAL LEDGER
  // -----------------------------------------------------------

  async createJournalEntryWithLines(
    entry: Prisma.FinJournalEntryCreateInput,
    lines: Array<Omit<Prisma.FinJournalLineCreateManyInput, "journalEntryId">>,
    tx?: Prisma.TransactionClient
  ) {
    const client = tx || db;
    return client.finJournalEntry.create({
      data: {
        ...entry,
        lines: {
          create: lines.map((l) => ({
            tenant: { connect: { id: l.tenantId } },
            school: { connect: { tenantId_id: { tenantId: l.tenantId, id: l.schoolId } } },
            account: { connect: { id: l.accountId } },
            debit: l.debit,
            credit: l.credit,
            description: l.description,
          })),
        },
      },
      include: {
        lines: {
          include: { account: true },
        },
      },
    });
  }

  async findJournalEntries(
    tenantId: string,
    schoolId: string,
    filters: {
      periodId?: string;
      campusId?: string;
      sourceType?: FinJournalSourceType;
    }
  ) {
    return db.finJournalEntry.findMany({
      where: {
        tenantId,
        schoolId,
        ...(filters.periodId ? { periodId: filters.periodId } : {}),
        ...(filters.campusId ? { campusId: filters.campusId } : {}),
        ...(filters.sourceType ? { sourceType: filters.sourceType } : {}),
      },
      include: {
        period: { select: { id: true, name: true, status: true } },
        campus: { select: { id: true, name: true } },
        lines: {
          include: {
            account: { select: { id: true, code: true, name: true, category: true } },
          },
        },
      },
      orderBy: { entryDate: "desc" },
    });
  }

  async findJournalEntryById(tenantId: string, schoolId: string, id: string) {
    return db.finJournalEntry.findFirst({
      where: { tenantId, schoolId, id },
      include: {
        period: true,
        campus: true,
        lines: {
          include: { account: true },
        },
      },
    });
  }

  async findJournalEntryByIdempotencyKey(tenantId: string, schoolId: string, idempotencyKey: string) {
    return db.finJournalEntry.findFirst({
      where: { tenantId, schoolId, idempotencyKey },
      include: {
        lines: { include: { account: true } },
      },
    });
  }

  async markJournalReversed(id: string, tx?: Prisma.TransactionClient) {
    const client = tx || db;
    return client.finJournalEntry.update({
      where: { id },
      data: { isReversed: true },
    });
  }

  async getTrialBalance(tenantId: string, schoolId: string, periodId?: string) {
    const accounts = await db.finAccount.findMany({
      where: { tenantId, schoolId, isActive: true },
      orderBy: { code: "asc" },
    });

    const lines = await db.finJournalLine.findMany({
      where: {
        tenantId,
        schoolId,
        journalEntry: {
          isPosted: true,
          ...(periodId ? { periodId } : {}),
        },
      },
      select: {
        accountId: true,
        debit: true,
        credit: true,
      },
    });

    const totalsByAccount = new Map<string, { debit: number; credit: number }>();
    for (const l of lines) {
      const current = totalsByAccount.get(l.accountId) || { debit: 0, credit: 0 };
      current.debit += Number(l.debit);
      current.credit += Number(l.credit);
      totalsByAccount.set(l.accountId, current);
    }

    let grandDebit = 0;
    let grandCredit = 0;

    const rows = accounts.map((acc) => {
      const totals = totalsByAccount.get(acc.id) || { debit: 0, credit: 0 };
      grandDebit += totals.debit;
      grandCredit += totals.credit;
      const net = totals.debit - totals.credit;
      return {
        id: acc.id,
        code: acc.code,
        name: acc.name,
        category: acc.category,
        normalBalance: acc.normalBalance,
        totalDebit: totals.debit,
        totalCredit: totals.credit,
        netBalance: acc.normalBalance === FinNormalBalance.DEBIT ? net : -net,
      };
    });

    return {
      periodId: periodId || null,
      rows,
      grandDebit: Math.round(grandDebit * 100) / 100,
      grandCredit: Math.round(grandCredit * 100) / 100,
      isBalanced: Math.abs(grandDebit - grandCredit) < 0.005,
    };
  }

  async getIncomeStatement(
    tenantId: string,
    schoolId: string,
    startDate?: string,
    endDate?: string,
    periodId?: string
  ) {
    const accounts = await db.finAccount.findMany({
      where: {
        tenantId,
        schoolId,
        isActive: true,
        category: {
          in: [
            FinAccountCategory.REVENUE,
            FinAccountCategory.CONTRA_REVENUE,
            FinAccountCategory.EXPENSE,
          ],
        },
      },
      orderBy: { code: "asc" },
    });

    const whereJournal: any = {
      isPosted: true,
    };
    if (periodId) {
      whereJournal.periodId = periodId;
    }
    if (startDate || endDate) {
      whereJournal.entryDate = {};
      if (startDate) whereJournal.entryDate.gte = new Date(startDate);
      if (endDate) whereJournal.entryDate.lte = new Date(endDate);
    }

    const lines = await db.finJournalLine.findMany({
      where: {
        tenantId,
        schoolId,
        journalEntry: whereJournal,
        account: {
          category: {
            in: [
              FinAccountCategory.REVENUE,
              FinAccountCategory.CONTRA_REVENUE,
              FinAccountCategory.EXPENSE,
            ],
          },
        },
      },
      select: {
        accountId: true,
        debit: true,
        credit: true,
      },
    });

    const totalsByAccount = new Map<string, { debit: number; credit: number }>();
    for (const l of lines) {
      const current = totalsByAccount.get(l.accountId) || { debit: 0, credit: 0 };
      current.debit += Number(l.debit);
      current.credit += Number(l.credit);
      totalsByAccount.set(l.accountId, current);
    }

    const revenues: any[] = [];
    const expenses: any[] = [];
    let totalRevenue = 0;
    let totalExpenses = 0;

    for (const acc of accounts) {
      const t = totalsByAccount.get(acc.id) || { debit: 0, credit: 0 };
      if (acc.category === FinAccountCategory.REVENUE) {
        const net = t.credit - t.debit;
        totalRevenue += net;
        revenues.push({ id: acc.id, code: acc.code, name: acc.name, category: acc.category, amount: net });
      } else if (acc.category === FinAccountCategory.CONTRA_REVENUE) {
        const net = t.debit - t.credit;
        totalRevenue -= net;
        revenues.push({ id: acc.id, code: acc.code, name: acc.name, category: acc.category, amount: -net });
      } else if (acc.category === FinAccountCategory.EXPENSE) {
        const net = t.debit - t.credit;
        totalExpenses += net;
        expenses.push({ id: acc.id, code: acc.code, name: acc.name, category: acc.category, amount: net });
      }
    }

    const netOperatingSurplus = Math.round((totalRevenue - totalExpenses) * 100) / 100;

    return {
      startDate: startDate || null,
      endDate: endDate || null,
      periodId: periodId || null,
      revenues,
      expenses,
      totalRevenue: Math.round(totalRevenue * 100) / 100,
      totalExpenses: Math.round(totalExpenses * 100) / 100,
      netOperatingSurplus,
    };
  }

  async getBalanceSheet(
    tenantId: string,
    schoolId: string,
    asOfDate?: string,
    periodId?: string
  ) {
    const accounts = await db.finAccount.findMany({
      where: { tenantId, schoolId, isActive: true },
      orderBy: { code: "asc" },
    });

    const whereJournal: any = { isPosted: true };
    if (periodId) {
      whereJournal.periodId = periodId;
    }
    if (asOfDate) {
      whereJournal.entryDate = { lte: new Date(asOfDate) };
    }

    const lines = await db.finJournalLine.findMany({
      where: {
        tenantId,
        schoolId,
        journalEntry: whereJournal,
      },
      select: {
        accountId: true,
        debit: true,
        credit: true,
      },
    });

    const totalsByAccount = new Map<string, { debit: number; credit: number }>();
    for (const l of lines) {
      const current = totalsByAccount.get(l.accountId) || { debit: 0, credit: 0 };
      current.debit += Number(l.debit);
      current.credit += Number(l.credit);
      totalsByAccount.set(l.accountId, current);
    }

    const assets: any[] = [];
    const liabilities: any[] = [];
    const equity: any[] = [];
    let totalAssets = 0;
    let totalLiabilities = 0;
    let baseEquity = 0;
    let cumulativeSurplus = 0;

    for (const acc of accounts) {
      const t = totalsByAccount.get(acc.id) || { debit: 0, credit: 0 };
      if (acc.category === FinAccountCategory.ASSET) {
        const bal = t.debit - t.credit;
        totalAssets += bal;
        assets.push({ id: acc.id, code: acc.code, name: acc.name, category: acc.category, balance: bal });
      } else if (acc.category === FinAccountCategory.LIABILITY) {
        const bal = t.credit - t.debit;
        totalLiabilities += bal;
        liabilities.push({ id: acc.id, code: acc.code, name: acc.name, category: acc.category, balance: bal });
      } else if (acc.category === FinAccountCategory.EQUITY) {
        const bal = t.credit - t.debit;
        baseEquity += bal;
        equity.push({ id: acc.id, code: acc.code, name: acc.name, category: acc.category, balance: bal });
      } else if (acc.category === FinAccountCategory.REVENUE) {
        cumulativeSurplus += (t.credit - t.debit);
      } else if (acc.category === FinAccountCategory.CONTRA_REVENUE) {
        cumulativeSurplus -= (t.debit - t.credit);
      } else if (acc.category === FinAccountCategory.EXPENSE) {
        cumulativeSurplus -= (t.debit - t.credit);
      }
    }

    // Cumulative surplus flows into Equity
    equity.push({
      id: 'accumulated-operating-surplus',
      code: '3020',
      name: 'Accumulated Operating Surplus / (Deficit)',
      category: FinAccountCategory.EQUITY,
      balance: Math.round(cumulativeSurplus * 100) / 100,
    });

    const totalEquity = Math.round((baseEquity + cumulativeSurplus) * 100) / 100;
    const totalLiabilitiesAndEquity = Math.round((totalLiabilities + totalEquity) * 100) / 100;
    const roundedAssets = Math.round(totalAssets * 100) / 100;
    const isBalanced = Math.abs(roundedAssets - totalLiabilitiesAndEquity) < 0.005;

    return {
      asOfDate: asOfDate || null,
      periodId: periodId || null,
      assets,
      liabilities,
      equity,
      totalAssets: roundedAssets,
      totalLiabilities: Math.round(totalLiabilities * 100) / 100,
      totalEquity,
      totalLiabilitiesAndEquity,
      isBalanced,
    };
  }

  // -----------------------------------------------------------
  // FEE STRUCTURE CATALOG
  // -----------------------------------------------------------

  async findFeeStructures(
    tenantId: string,
    schoolId: string,
    filters: {
      academicYearId?: string;
      termId?: string;
      classId?: string;
      campusId?: string | null;
      allowedCampusIds?: (string | null)[];
      status?: FinFeeStructureStatus;
    }
  ) {
    return db.finFeeStructure.findMany({
      where: {
        tenantId,
        schoolId,
        ...(filters.academicYearId ? { academicYearId: filters.academicYearId } : {}),
        ...(filters.termId ? { termId: filters.termId } : {}),
        ...(filters.classId ? { classId: filters.classId } : {}),
        ...(filters.allowedCampusIds
          ? {
              OR: filters.allowedCampusIds.map((cid) =>
                cid === null ? { campusId: null } : { campusId: cid }
              ),
            }
          : filters.campusId !== undefined
          ? filters.campusId === null
            ? { campusId: null }
            : { campusId: filters.campusId }
          : {}),
        ...(filters.status ? { status: filters.status } : {}),
      },
      include: {
        academicYear: { select: { id: true, name: true, code: true } },
        term: { select: { id: true, name: true, code: true } },
        class: { select: { id: true, name: true, code: true } },
        classArm: { select: { id: true, name: true, code: true } },
        campus: { select: { id: true, name: true, code: true } },
        items: {
          include: { targetAccount: { select: { id: true, code: true, name: true } } },
          orderBy: { orderIndex: "asc" },
        },
      },
      orderBy: [{ class: { name: "asc" } }, { createdAt: "desc" }],
    });
  }

  async findFeeStructureById(tenantId: string, schoolId: string, id: string) {
    return db.finFeeStructure.findFirst({
      where: { tenantId, schoolId, id },
      include: {
        academicYear: true,
        term: true,
        class: true,
        classArm: true,
        campus: true,
        items: {
          include: { targetAccount: true },
          orderBy: { orderIndex: "asc" },
        },
      },
    });
  }

  async findFeeStructureByScope(
    tenantId: string,
    schoolId: string,
    academicYearId: string,
    termId: string,
    classId: string,
    campusId: string | null = null,
    classArmId: string | null = null
  ) {
    return db.finFeeStructure.findFirst({
      where: {
        tenantId,
        schoolId,
        academicYearId,
        termId,
        classId,
        campusId: campusId ?? null,
        classArmId: classArmId ?? null,
      },
    });
  }

  async createFeeStructure(
    data: Prisma.FinFeeStructureCreateInput,
    items: Array<Omit<Prisma.FinFeeStructureItemCreateManyInput, "feeStructureId">>,
    tx?: Prisma.TransactionClient
  ) {
    const client = tx || db;
    return client.finFeeStructure.create({
      data: {
        ...data,
        items: {
          create: items.map((item) => ({
            tenant: { connect: { id: item.tenantId } },
            school: { connect: { tenantId_id: { tenantId: item.tenantId, id: item.schoolId } } },
            name: item.name,
            category: item.category,
            amount: item.amount,
            isMandatory: item.isMandatory,
            orderIndex: item.orderIndex ?? 0,
            ...(item.targetAccountId
              ? { targetAccount: { connect: { id: item.targetAccountId } } }
              : {}),
          })),
        },
      },
      include: {
        items: { include: { targetAccount: true } },
        class: true,
        campus: true,
        term: true,
      },
    });
  }

  async updateFeeStructure(
    id: string,
    data: Prisma.FinFeeStructureUpdateInput,
    items?: Array<Omit<Prisma.FinFeeStructureItemCreateManyInput, "feeStructureId">>,
    tx?: Prisma.TransactionClient
  ) {
    const client = tx || db;
    if (items) {
      await client.finFeeStructureItem.deleteMany({ where: { feeStructureId: id } });
    }

    return client.finFeeStructure.update({
      where: { id },
      data: {
        ...data,
        ...(items
          ? {
              items: {
                create: items.map((item) => ({
                  tenant: { connect: { id: item.tenantId } },
                  school: { connect: { tenantId_id: { tenantId: item.tenantId, id: item.schoolId } } },
                  name: item.name,
                  category: item.category,
                  amount: item.amount,
                  isMandatory: item.isMandatory,
                  orderIndex: item.orderIndex ?? 0,
                  ...(item.targetAccountId
                    ? { targetAccount: { connect: { id: item.targetAccountId } } }
                    : {}),
                })),
              },
            }
          : {}),
      },
      include: {
        items: { include: { targetAccount: true } },
        class: true,
        campus: true,
        term: true,
      },
    });
  }
}

