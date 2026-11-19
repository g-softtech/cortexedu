-- AlterTable
ALTER TABLE "fin_invoices" ADD COLUMN "historicalAllocationStatus" TEXT NOT NULL DEFAULT 'NOT_APPLICABLE';

-- CreateTable
CREATE TABLE "fin_refund_item_allocations" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "refundId" TEXT NOT NULL,
    "paymentId" TEXT NOT NULL,
    "invoiceId" TEXT NOT NULL,
    "invoiceItemId" TEXT NOT NULL,
    "itemAllocationId" TEXT,
    "category" "FinFeeCategory" NOT NULL,
    "refundedAmount" DECIMAL(12,2) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "fin_refund_item_allocations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fin_platform_fee_reservations" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "academicTermId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "assessmentId" TEXT NOT NULL,
    "gatewayRef" TEXT NOT NULL,
    "provider" "FinGatewayProvider" NOT NULL,
    "reservedAmount" DECIMAL(12,2) NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "fin_platform_fee_reservations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fin_historical_invoice_reconciliations" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "invoiceId" TEXT NOT NULL,
    "reconciledById" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "evidenceReference" TEXT,
    "allocationsApplied" JSONB NOT NULL,
    "reconciledAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "fin_historical_invoice_reconciliations_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "fin_refund_item_allocations_tenantId_schoolId_id_key" ON "fin_refund_item_allocations"("tenantId", "schoolId", "id");

-- CreateIndex
CREATE INDEX "fin_refund_item_allocations_tenantId_schoolId_idx" ON "fin_refund_item_allocations"("tenantId", "schoolId");

-- CreateIndex
CREATE INDEX "fin_refund_item_allocations_refundId_idx" ON "fin_refund_item_allocations"("refundId");

-- CreateIndex
CREATE INDEX "fin_refund_item_allocations_paymentId_idx" ON "fin_refund_item_allocations"("paymentId");

-- CreateIndex
CREATE INDEX "fin_refund_item_allocations_invoiceId_idx" ON "fin_refund_item_allocations"("invoiceId");

-- CreateIndex
CREATE INDEX "fin_refund_item_allocations_invoiceItemId_idx" ON "fin_refund_item_allocations"("invoiceItemId");

-- CreateIndex
CREATE UNIQUE INDEX "fin_platform_fee_reservations_gatewayRef_key" ON "fin_platform_fee_reservations"("gatewayRef");

-- CreateIndex
CREATE UNIQUE INDEX "fin_platform_fee_reservations_tenantId_schoolId_id_key" ON "fin_platform_fee_reservations"("tenantId", "schoolId", "id");

-- CreateIndex
CREATE INDEX "fin_platform_fee_reservations_tenantId_schoolId_idx" ON "fin_platform_fee_reservations"("tenantId", "schoolId");

-- CreateIndex
CREATE INDEX "fin_platform_fee_reservations_assessmentId_status_idx" ON "fin_platform_fee_reservations"("assessmentId", "status");

-- CreateIndex
CREATE INDEX "fin_platform_fee_reservations_expiresAt_idx" ON "fin_platform_fee_reservations"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "fin_historical_invoice_reconciliations_tenantId_schoolId_id_key" ON "fin_historical_invoice_reconciliations"("tenantId", "schoolId", "id");

-- CreateIndex
CREATE INDEX "fin_historical_invoice_reconciliations_tenantId_schoolId_idx" ON "fin_historical_invoice_reconciliations"("tenantId", "schoolId");

-- CreateIndex
CREATE INDEX "fin_historical_invoice_reconciliations_invoiceId_idx" ON "fin_historical_invoice_reconciliations"("invoiceId");

-- AddForeignKey
ALTER TABLE "fin_refund_item_allocations" ADD CONSTRAINT "fin_refund_item_allocations_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fin_refund_item_allocations" ADD CONSTRAINT "fin_refund_item_allocations_tenantId_schoolId_fkey" FOREIGN KEY ("tenantId", "schoolId") REFERENCES "schools"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fin_refund_item_allocations" ADD CONSTRAINT "fin_refund_item_allocations_tenantId_schoolId_refundId_fkey" FOREIGN KEY ("tenantId", "schoolId", "refundId") REFERENCES "fin_refunds"("tenantId", "schoolId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fin_refund_item_allocations" ADD CONSTRAINT "fin_refund_item_allocations_tenantId_schoolId_paymentId_fkey" FOREIGN KEY ("tenantId", "schoolId", "paymentId") REFERENCES "fin_payments"("tenantId", "schoolId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fin_refund_item_allocations" ADD CONSTRAINT "fin_refund_item_allocations_tenantId_schoolId_invoiceId_fkey" FOREIGN KEY ("tenantId", "schoolId", "invoiceId") REFERENCES "fin_invoices"("tenantId", "schoolId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fin_refund_item_allocations" ADD CONSTRAINT "fin_refund_item_allocations_tenantId_schoolId_invoiceItemId_fkey" FOREIGN KEY ("tenantId", "schoolId", "invoiceItemId") REFERENCES "fin_invoice_items"("tenantId", "schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fin_refund_item_allocations" ADD CONSTRAINT "fin_refund_item_allocations_tenantId_schoolId_itemAllocation_fkey" FOREIGN KEY ("tenantId", "schoolId", "itemAllocationId") REFERENCES "fin_payment_item_allocations"("tenantId", "schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fin_platform_fee_reservations" ADD CONSTRAINT "fin_platform_fee_reservations_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fin_platform_fee_reservations" ADD CONSTRAINT "fin_platform_fee_reservations_tenantId_schoolId_fkey" FOREIGN KEY ("tenantId", "schoolId") REFERENCES "schools"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fin_platform_fee_reservations" ADD CONSTRAINT "fin_platform_fee_reservations_tenantId_schoolId_assessment_fkey" FOREIGN KEY ("tenantId", "schoolId", "assessmentId") REFERENCES "fin_platform_fee_assessments"("tenantId", "schoolId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fin_historical_invoice_reconciliations" ADD CONSTRAINT "fin_historical_invoice_reconciliations_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fin_historical_invoice_reconciliations" ADD CONSTRAINT "fin_historical_invoice_reconciliations_tenantId_schoolId_fkey" FOREIGN KEY ("tenantId", "schoolId") REFERENCES "schools"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fin_historical_invoice_reconciliations" ADD CONSTRAINT "fin_historical_invoice_reconciliations_tenantId_schoolId_invoice_fkey" FOREIGN KEY ("tenantId", "schoolId", "invoiceId") REFERENCES "fin_invoices"("tenantId", "schoolId", "id") ON DELETE CASCADE ON UPDATE CASCADE;
