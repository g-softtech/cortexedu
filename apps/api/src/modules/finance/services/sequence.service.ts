import { Injectable } from "@nestjs/common";
import { db, Prisma } from "@schoolos/database";

@Injectable()
export class SequenceService {
  /**
   * Allocates the next monotonic sequence number for a school, prefix, and year.
   * Uses an atomic upsert with row locks to guarantee no duplicates or race conditions.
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
      prefix.toUpperCase(),
      year
    );

    const nextVal = rows[0]?.currentValue || 1;
    const padded = String(nextVal).padStart(6, "0");
    return `${prefix.toUpperCase()}-${year}-${padded}`;
  }
}

