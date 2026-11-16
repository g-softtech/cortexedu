-- CreateEnum
CREATE TYPE "FinCashierShiftStatus" AS ENUM ('OPEN', 'CLOSED', 'RECONCILED');

-- DropForeignKey
ALTER TABLE "att_report_card_snapshots" DROP CONSTRAINT IF EXISTS "att_report_card_snapshots_tenantId_schoolId_studentId_enrollmen";

-- AlterTable
ALTER TABLE "fin_payments" ADD COLUMN IF NOT EXISTS "cashierShiftId" TEXT;

-- CreateTable
CREATE TABLE IF NOT EXISTS "fin_cashier_shifts" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "campusId" TEXT,
    "shiftNumber" TEXT NOT NULL,
    "cashierId" TEXT NOT NULL,
    "status" "FinCashierShiftStatus" NOT NULL DEFAULT 'OPEN',
    "openedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "closedAt" TIMESTAMP(3),
    "openingFloat" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "closingCashActual" DECIMAL(12,2),
    "expectedCash" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "cashDifference" DECIMAL(12,2),
    "notes" TEXT,
    "handoverToUserId" TEXT,
    "handoverNotes" TEXT,
    "reconciledById" TEXT,
    "reconciledAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "fin_cashier_shifts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "fin_cashier_shifts_tenantId_schoolId_idx" ON "fin_cashier_shifts"("tenantId", "schoolId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "fin_cashier_shifts_cashierId_status_idx" ON "fin_cashier_shifts"("cashierId", "status");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "fin_cashier_shifts_openedAt_idx" ON "fin_cashier_shifts"("openedAt");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "fin_cashier_shifts_tenantId_schoolId_id_key" ON "fin_cashier_shifts"("tenantId", "schoolId", "id");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "fin_cashier_shifts_schoolId_shiftNumber_key" ON "fin_cashier_shifts"("schoolId", "shiftNumber");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "fin_journal_entries_schoolId_idempotencyKey_key" ON "fin_journal_entries"("schoolId", "idempotencyKey");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "fin_payments_cashierShiftId_idx" ON "fin_payments"("cashierShiftId");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "fin_wallet_transactions_schoolId_idempotencyKey_key" ON "fin_wallet_transactions"("schoolId", "idempotencyKey");

-- AddForeignKey
ALTER TABLE "att_report_card_snapshots" DROP CONSTRAINT IF EXISTS "att_report_card_snapshots_tenantId_schoolId_enrollmentId_fkey";
ALTER TABLE "att_report_card_snapshots" ADD CONSTRAINT "att_report_card_snapshots_tenantId_schoolId_enrollmentId_fkey" FOREIGN KEY ("tenantId", "schoolId", "enrollmentId") REFERENCES "student_enrollments"("tenantId", "schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fin_payments" DROP CONSTRAINT IF EXISTS "fin_payments_tenantId_schoolId_cashierShiftId_fkey";
ALTER TABLE "fin_payments" ADD CONSTRAINT "fin_payments_tenantId_schoolId_cashierShiftId_fkey" FOREIGN KEY ("tenantId", "schoolId", "cashierShiftId") REFERENCES "fin_cashier_shifts"("tenantId", "schoolId", "id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fin_cashier_shifts" DROP CONSTRAINT IF EXISTS "fin_cashier_shifts_tenantId_fkey";
ALTER TABLE "fin_cashier_shifts" ADD CONSTRAINT "fin_cashier_shifts_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fin_cashier_shifts" DROP CONSTRAINT IF EXISTS "fin_cashier_shifts_tenantId_schoolId_fkey";
ALTER TABLE "fin_cashier_shifts" ADD CONSTRAINT "fin_cashier_shifts_tenantId_schoolId_fkey" FOREIGN KEY ("tenantId", "schoolId") REFERENCES "schools"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fin_cashier_shifts" DROP CONSTRAINT IF EXISTS "fin_cashier_shifts_tenantId_schoolId_campusId_fkey";
ALTER TABLE "fin_cashier_shifts" ADD CONSTRAINT "fin_cashier_shifts_tenantId_schoolId_campusId_fkey" FOREIGN KEY ("tenantId", "schoolId", "campusId") REFERENCES "campuses"("tenantId", "schoolId", "id") ON DELETE SET NULL ON UPDATE CASCADE;

