import { Injectable } from "@nestjs/common";
import { db, Prisma, FinCreditNoteStatus } from "@schoolos/database";

@Injectable()
export class CreditNotesRepository {
  async createCreditNote(
    data: Prisma.FinCreditNoteUncheckedCreateInput,
    tx?: Prisma.TransactionClient
  ) {
    const client = tx || db;
    return client.finCreditNote.create({
      data,
      include: {
        invoice: {
          include: {
            items: true,
            term: true,
          },
        },
        student: true,
        campus: true,
        school: true,
      },
    });
  }

  async findCreditNoteById(id: string, tx?: Prisma.TransactionClient) {
    const client = tx || db;
    return client.finCreditNote.findUnique({
      where: { id },
      include: {
        invoice: {
          include: {
            items: true,
            term: true,
          },
        },
        student: true,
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

  async findCreditNoteByNumber(
    schoolId: string,
    creditNoteNumber: string,
    tx?: Prisma.TransactionClient
  ) {
    const client = tx || db;
    return client.finCreditNote.findUnique({
      where: {
        schoolId_creditNoteNumber: {
          schoolId,
          creditNoteNumber,
        },
      },
      include: {
        invoice: true,
        student: true,
        campus: true,
        school: true,
      },
    });
  }

  async updateCreditNote(
    id: string,
    data: Prisma.FinCreditNoteUncheckedUpdateInput,
    tx?: Prisma.TransactionClient
  ) {
    const client = tx || db;
    return client.finCreditNote.update({
      where: { id },
      data,
      include: {
        invoice: true,
        student: true,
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

  async findCreditNotes(params: {
    tenantId: string;
    schoolId: string;
    campusId?: string;
    invoiceId?: string;
    studentId?: string;
    status?: FinCreditNoteStatus;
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
      invoiceId,
      studentId,
      status,
      search,
      fromDate,
      toDate,
      page = 1,
      limit = 25,
    } = params;

    const where: Prisma.FinCreditNoteWhereInput = {
      tenantId,
      schoolId,
      ...(campusId ? { campusId } : {}),
      ...(invoiceId ? { invoiceId } : {}),
      ...(studentId ? { studentId } : {}),
      ...(status ? { status } : {}),
      ...(search
        ? {
            OR: [
              { creditNoteNumber: { contains: search, mode: "insensitive" } },
              { reason: { contains: search, mode: "insensitive" } },
              { invoice: { invoiceNumber: { contains: search, mode: "insensitive" } } },
              { student: { firstName: { contains: search, mode: "insensitive" } } },
              { student: { lastName: { contains: search, mode: "insensitive" } } },
            ],
          }
        : {}),
      ...(fromDate || toDate
        ? {
            createdAt: {
              ...(fromDate ? { gte: new Date(fromDate) } : {}),
              ...(toDate ? { lte: new Date(toDate) } : {}),
            },
          }
        : {}),
    };

    const skip = (page - 1) * limit;

    const [total, creditNotes] = await Promise.all([
      db.finCreditNote.count({ where }),
      db.finCreditNote.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: "desc" },
        include: {
          invoice: true,
          student: true,
          campus: true,
        },
      }),
    ]);

    return {
      data: creditNotes,
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async lockInvoiceForCreditNote(
    invoiceId: string,
    tx: Prisma.TransactionClient
  ) {
    const rows = await tx.$queryRawUnsafe<any[]>(
      `SELECT * FROM "fin_invoices" WHERE id = $1 FOR UPDATE`,
      invoiceId
    );
    return rows[0] || null;
  }
}

