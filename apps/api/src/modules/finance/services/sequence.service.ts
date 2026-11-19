import { Injectable } from "@nestjs/common";
import { db, Prisma } from "@schoolos/database";

const PREFIX_TABLE_MAP: Record<string, { table: string; column: string; global?: boolean }> = {
  INV: { table: "fin_invoices", column: "invoiceNumber" },
  JRN: { table: "fin_journal_entries", column: "entryNumber" },
  REC: { table: "fin_payment_receipts", column: "receiptNumber" },
  PMT: { table: "fin_payments", column: "paymentNumber" },
  RFD: { table: "fin_refunds", column: "refundNumber" },
  CRN: { table: "fin_credit_notes", column: "creditNoteNumber" },
  RUN: { table: "fin_billing_runs", column: "runNumber" },
  SFT: { table: "fin_cashier_shifts", column: "shiftNumber" },
  WTX: { table: "fin_wallet_transactions", column: "transactionNumber" },
  PST: { table: "fin_gateway_transactions", column: "reference", global: true },
  MNF: { table: "fin_gateway_transactions", column: "reference", global: true },
};

@Injectable()
export class SequenceService {
  /**
   * Allocates the next monotonic sequence number for a school, prefix, and year.
   * Uses an atomic upsert with row locks to guarantee no duplicates or race conditions.
   * Also verifies existence in the destination table to automatically advance past any
   * pre-seeded or manually inserted records.
   *
   * @param tenantId The tenant UUID
   * @param schoolId The school UUID
   * @param prefix e.g. "JRN", "INV", "REC"
   * @param year Academic or calendar year (defaults to current year)
   * @param tx Optional Prisma transaction client
   * @returns Formatted sequence string, e.g. "JRN-2026-000001"
   */
  async nextSequenceNumber(
    tenantId: string,
    schoolId: string,
    prefix: string,
    year: number = new Date().getFullYear(),
    tx?: Prisma.TransactionClient
  ): Promise<string> {
    const client = tx || db;
    const cleanPrefix = prefix.toUpperCase();

    // Use raw SQL with ON CONFLICT DO UPDATE to ensure row-level locking and atomic increment
    const rows = await client.$queryRawUnsafe<Array<{ currentValue: number }>>(
      `
      INSERT INTO "school_sequences" ("id", "tenantId", "schoolId", "prefix", "year", "currentValue", "createdAt", "updatedAt")
      VALUES (gen_random_uuid(), $1, $2, $3, $4, 1, NOW(), NOW())
      ON CONFLICT ("schoolId", "prefix", "year")
      DO UPDATE SET "currentValue" = "school_sequences"."currentValue" + 1, "updatedAt" = NOW()
      RETURNING "currentValue";
      `,
      tenantId,
      schoolId,
      cleanPrefix,
      year
    );

    let currentVal = rows[0]?.currentValue || 1;
    let candidate = `${cleanPrefix}-${year}-${String(currentVal).padStart(6, "0")}`;

    const mapping = PREFIX_TABLE_MAP[cleanPrefix];
    if (mapping) {
      let attempts = 0;
      let exists = true;
      while (exists && attempts < 1000) {
        attempts++;
        const sql = mapping.global
          ? `SELECT 1 as exists FROM "${mapping.table}" WHERE "${mapping.column}" = $1 LIMIT 1`
          : `SELECT 1 as exists FROM "${mapping.table}" WHERE "schoolId" = $1 AND "${mapping.column}" = $2 LIMIT 1`;
        const check = mapping.global
          ? await client.$queryRawUnsafe<Array<{ exists: number }>>(sql, candidate)
          : await client.$queryRawUnsafe<Array<{ exists: number }>>(sql, schoolId, candidate);

        if (check && check.length > 0) {
          // Collision detected with existing record (e.g. pre-seeded or manually imported data).
          // Advance sequence counter atomically in DB and try next number.
          const updated = await client.$queryRawUnsafe<Array<{ currentValue: number }>>(
            `UPDATE "school_sequences"
             SET "currentValue" = "currentValue" + 1, "updatedAt" = NOW()
             WHERE "schoolId" = $1 AND "prefix" = $2 AND "year" = $3
             RETURNING "currentValue"`,
            schoolId,
            cleanPrefix,
            year
          );
          currentVal = updated[0]?.currentValue || (currentVal + 1);
          candidate = `${cleanPrefix}-${year}-${String(currentVal).padStart(6, "0")}`;
        } else {
          exists = false;
        }
      }
    }

    return candidate;
  }
}


