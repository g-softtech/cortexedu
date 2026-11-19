-- AlterEnum
ALTER TYPE "FinPaymentChannel" ADD VALUE 'HISTORICAL_ADJUSTMENT';

-- AlterEnum
ALTER TYPE "FinPaymentVerificationMethod" ADD VALUE 'HISTORICAL_RECONCILIATION';

-- AlterTable
ALTER TABLE "fin_refund_item_allocations" ADD COLUMN "status" TEXT NOT NULL DEFAULT 'COMPLETED';
ALTER TABLE "fin_refund_item_allocations" ADD COLUMN "reversedAt" TIMESTAMP(3);
ALTER TABLE "fin_refund_item_allocations" ADD COLUMN "reversalReason" TEXT;

-- CreateIndex
CREATE INDEX "fin_refund_item_allocations_status_idx" ON "fin_refund_item_allocations"("status");
