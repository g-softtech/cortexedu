-- CreateTable
CREATE TABLE "fin_payment_item_allocations" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "allocationId" TEXT NOT NULL,
    "paymentId" TEXT NOT NULL,
    "invoiceId" TEXT NOT NULL,
    "invoiceItemId" TEXT NOT NULL,
    "category" "FinFeeCategory" NOT NULL,
    "allocatedAmount" DECIMAL(12,2) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "fin_payment_item_allocations_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "fin_payment_item_allocations_tenantId_schoolId_id_key" ON "fin_payment_item_allocations"("tenantId", "schoolId", "id");

-- CreateIndex
CREATE INDEX "fin_payment_item_allocations_tenantId_schoolId_idx" ON "fin_payment_item_allocations"("tenantId", "schoolId");

-- CreateIndex
CREATE INDEX "fin_payment_item_allocations_allocationId_idx" ON "fin_payment_item_allocations"("allocationId");

-- CreateIndex
CREATE INDEX "fin_payment_item_allocations_paymentId_idx" ON "fin_payment_item_allocations"("paymentId");

-- CreateIndex
CREATE INDEX "fin_payment_item_allocations_invoiceId_idx" ON "fin_payment_item_allocations"("invoiceId");

-- CreateIndex
CREATE INDEX "fin_payment_item_allocations_invoiceItemId_idx" ON "fin_payment_item_allocations"("invoiceItemId");

-- CreateIndex
CREATE INDEX "fin_payment_item_allocations_category_idx" ON "fin_payment_item_allocations"("category");

-- AddForeignKey
ALTER TABLE "fin_payment_item_allocations" ADD CONSTRAINT "fin_payment_item_allocations_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fin_payment_item_allocations" ADD CONSTRAINT "fin_payment_item_allocations_tenantId_schoolId_fkey" FOREIGN KEY ("tenantId", "schoolId") REFERENCES "schools"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fin_payment_item_allocations" ADD CONSTRAINT "fin_payment_item_allocations_tenantId_schoolId_allocationId_fkey" FOREIGN KEY ("tenantId", "schoolId", "allocationId") REFERENCES "fin_payment_allocations"("tenantId", "schoolId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fin_payment_item_allocations" ADD CONSTRAINT "fin_payment_item_allocations_tenantId_schoolId_paymentId_fkey" FOREIGN KEY ("tenantId", "schoolId", "paymentId") REFERENCES "fin_payments"("tenantId", "schoolId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fin_payment_item_allocations" ADD CONSTRAINT "fin_payment_item_allocations_tenantId_schoolId_invoiceId_fkey" FOREIGN KEY ("tenantId", "schoolId", "invoiceId") REFERENCES "fin_invoices"("tenantId", "schoolId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fin_payment_item_allocations" ADD CONSTRAINT "fin_payment_item_allocations_tenantId_schoolId_invoiceItemId_fkey" FOREIGN KEY ("tenantId", "schoolId", "invoiceItemId") REFERENCES "fin_invoice_items"("tenantId", "schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
