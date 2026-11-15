import { Injectable } from "@nestjs/common";
import {
  db,
  Prisma,
  FinInvoiceStatus,
} from "@schoolos/database";
import { QueryInvoicesDto } from "../dto/invoice.dto.js";

@Injectable()
export class InvoicesRepository {
  async findInvoiceById(
    tenantId: string,
    schoolId: string,
    id: string,
    tx?: Prisma.TransactionClient
  ) {
    const client = tx || db;
    const invoice = await client.finInvoice.findFirst({
      where: { tenantId, schoolId, id },
      include: {
        student: {
          select: {
            id: true,
            studentNumber: true,
            firstName: true,
            lastName: true,
            middleName: true,
            status: true,
          },
        },
        academicYear: { select: { id: true, name: true } },
        term: { select: { id: true, name: true } },
        campus: { select: { id: true, name: true } },
        feeStructure: { select: { id: true, name: true } },
        journalEntry: {
          include: {
            lines: {
              include: {
                account: { select: { id: true, code: true, name: true, category: true } },
              },
            },
          },
        },
        items: {
          include: {
            revenueAccount: { select: { id: true, code: true, name: true, category: true } },
          },
          orderBy: { createdAt: "asc" },
        },
        auditLogs: {
          orderBy: { createdAt: "asc" },
        },
        replacedInvoice: {
          select: {
            id: true,
            invoiceNumber: true,
            totalAmount: true,
            voidReason: true,
            voidedAt: true,
          },
        },
      },
    });

    if (!invoice) return null;

    if (invoice.auditLogs && invoice.auditLogs.length > 0) {
      const userIds: string[] = Array.from(
        new Set(invoice.auditLogs.map((l: any) => l.performedById).filter(Boolean) as string[])
      );
      if (invoice.createdById) userIds.push(invoice.createdById);
      if (invoice.voidedById) userIds.push(invoice.voidedById);

      const users = await client.user.findMany({
        where: { id: { in: userIds } },
        select: { id: true, firstName: true, lastName: true, email: true },
      });
      const userMap = new Map(
        users.map((u) => [u.id, `${u.firstName} ${u.lastName}`.trim() || u.email])
      );

      const enrichedLogs = invoice.auditLogs.map((log: any) => ({
        ...log,
        performedBy: userMap.get(log.performedById) || "Bursar",
      }));

      const createdByName = invoice.createdById ? userMap.get(invoice.createdById) || "Bursar" : null;
      const voidedByName = invoice.voidedById ? userMap.get(invoice.voidedById) || "Bursar" : null;

      return {
        ...invoice,
        auditLogs: enrichedLogs,
        createdByName,
        voidedByName,
      };
    }

    return invoice;
  }

  async findInvoiceByIdForUpdate(
    schoolId: string,
    id: string,
    tx: Prisma.TransactionClient
  ) {
    const rows = await tx.$queryRawUnsafe<
      Array<{
        id: string;
        tenantId: string;
        schoolId: string;
        studentId: string;
        academicYearId: string;
        termId: string;
        feeStructureId: string | null;
        journalEntryId: string | null;
        replacedInvoiceId: string | null;
        invoiceNumber: string;
        status: FinInvoiceStatus;
        totalAmount: string;
        paidAmount: string;
        balanceRemaining: string;
        voidReason: string | null;
      }>
    >(
      `SELECT * FROM "fin_invoices" WHERE "id" = $1 AND "schoolId" = $2 FOR UPDATE;`,
      id,
      schoolId
    );

    return rows[0] || null;
  }

  async findHistoricalCatalogInvoices(
    schoolId: string,
    studentId: string,
    termId: string,
    feeStructureId: string
  ) {
    return db.finInvoice.findMany({
      where: {
        schoolId,
        studentId,
        termId,
        feeStructureId,
      },
      select: {
        id: true,
        invoiceNumber: true,
        status: true,
        totalAmount: true,
      },
    });
  }

  async findActiveCatalogInvoice(
    schoolId: string,
    studentId: string,
    termId: string,
    feeStructureId: string
  ) {
    return db.finInvoice.findFirst({
      where: {
        schoolId,
        studentId,
        termId,
        feeStructureId,
        status: { not: FinInvoiceStatus.VOIDED },
      },
    });
  }

  async findInvoices(tenantId: string, schoolId: string, filters: QueryInvoicesDto) {
    const limit = filters.limit || 50;
    const offset = filters.offset || 0;

    const where: Prisma.FinInvoiceWhereInput = {
      tenantId,
      schoolId,
      ...(filters.studentId ? { studentId: filters.studentId } : {}),
      ...(filters.academicYearId ? { academicYearId: filters.academicYearId } : {}),
      ...(filters.termId ? { termId: filters.termId } : {}),
      ...(filters.campusId ? { campusId: filters.campusId } : {}),
      ...(filters.classId
        ? {
            student: {
              enrollments: {
                some: {
                  classId: filters.classId,
                  ...(filters.academicYearId ? { academicYearId: filters.academicYearId } : {}),
                },
              },
            },
          }
        : {}),
      ...(filters.status ? { status: filters.status } : {}),
      ...(filters.billingRunId ? { billingRunId: filters.billingRunId } : {}),
      ...(filters.search
        ? {
            OR: [
              { invoiceNumber: { contains: filters.search, mode: "insensitive" } },
              { student: { studentNumber: { contains: filters.search, mode: "insensitive" } } },
              { student: { firstName: { contains: filters.search, mode: "insensitive" } } },
              { student: { lastName: { contains: filters.search, mode: "insensitive" } } },
            ],
          }
        : {}),
    };

    const [total, invoices] = await Promise.all([
      db.finInvoice.count({ where }),
      db.finInvoice.findMany({
        where,
        include: {
          student: {
            select: {
              id: true,
              studentNumber: true,
              firstName: true,
              lastName: true,
            },
          },
          academicYear: { select: { id: true, name: true } },
          term: { select: { id: true, name: true } },
          campus: { select: { id: true, name: true } },
        },
        orderBy: { createdAt: "desc" },
        take: limit,
        skip: offset,
      }),
    ]);

    return { total, invoices, limit, offset };
  }

  async createInvoice(
    data: Prisma.FinInvoiceUncheckedCreateInput,
    tx?: Prisma.TransactionClient
  ) {
    const client = tx || db;
    return client.finInvoice.create({ data });
  }

  async createInvoiceItem(
    data: Prisma.FinInvoiceItemUncheckedCreateInput,
    tx?: Prisma.TransactionClient
  ) {
    const client = tx || db;
    return client.finInvoiceItem.create({ data });
  }

  async createInvoiceAuditLog(
    data: Prisma.FinInvoiceAuditLogUncheckedCreateInput,
    tx?: Prisma.TransactionClient
  ) {
    const client = tx || db;
    return client.finInvoiceAuditLog.create({ data });
  }

  async updateInvoice(
    id: string,
    data: Prisma.FinInvoiceUncheckedUpdateInput,
    tx?: Prisma.TransactionClient
  ) {
    const client = tx || db;
    return client.finInvoice.update({
      where: { id },
      data,
    });
  }

  async getStudentDebtorSummary(
    tenantId: string,
    schoolId: string,
    studentId: string,
    termId?: string
  ) {
    const invoices = await db.finInvoice.findMany({
      where: {
        tenantId,
        schoolId,
        studentId,
        status: { in: [FinInvoiceStatus.DRAFT, FinInvoiceStatus.ISSUED, FinInvoiceStatus.PARTIALLY_PAID] },
        ...(termId ? { termId } : {}),
      },
      select: {
        id: true,
        invoiceNumber: true,
        status: true,
        totalAmount: true,
        paidAmount: true,
        balanceRemaining: true,
        dueDate: true,
        termId: true,
      },
    });

    let totalBalance = new Prisma.Decimal(0);
    let totalInvoiced = new Prisma.Decimal(0);
    let totalPaid = new Prisma.Decimal(0);

    for (const inv of invoices) {
      totalBalance = totalBalance.add(inv.balanceRemaining);
      totalInvoiced = totalInvoiced.add(inv.totalAmount);
      totalPaid = totalPaid.add(inv.paidAmount);
    }

    return {
      studentId,
      activeInvoiceCount: invoices.length,
      totalInvoiced: totalInvoiced.toFixed(2),
      totalPaid: totalPaid.toFixed(2),
      totalBalanceRemaining: totalBalance.toFixed(2),
      invoices,
    };
  }
}
