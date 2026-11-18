-- CreateEnum
CREATE TYPE "FinAllocationChannel" AS ENUM ('GATEWAY_SPLIT', 'SAVED_CARD_FALLBACK', 'DIRECT_CHECKOUT_DVA', 'MANUAL_REMITTANCE', 'ADJUSTMENT_CREDIT');

-- CreateEnum
CREATE TYPE "FinAllocationType" AS ENUM ('RECOVERY', 'REVERSAL', 'REFUND', 'CHARGEBACK', 'ADJUSTMENT');

-- CreateEnum
CREATE TYPE "FinAllocationStatus" AS ENUM ('RESERVED_CREATED', 'PROVIDER_DISPATCHED', 'OUTCOME_PENDING', 'OUTCOME_UNKNOWN', 'RECONCILIATION_REQUIRED', 'TRANSACTION_SUCCEEDED', 'TRANSACTION_FAILED', 'SETTLEMENT_PENDING', 'SETTLEMENT_CONFIRMED', 'REVERSED', 'REFUNDED', 'DISPUTED', 'CHARGED_BACK', 'RESERVATION_EXPIRED');

-- CreateEnum
CREATE TYPE "FinRecoveryStrategy" AS ENUM ('PER_ASSESSMENT', 'AGGREGATED_STATEMENT', 'HYBRID_ITEMIZED');

-- CreateEnum
CREATE TYPE "FinRecoveryAttemptStatus" AS ENUM ('DECIDED_ELIGIBLE', 'REJECTED_INELIGIBLE', 'DISPATCH_PREPARED', 'DISPATCHED_SIMULATED', 'UNRESOLVED', 'COMPLETED', 'FAILED');

-- CreateTable
CREATE TABLE "fin_platform_fee_allocations" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "assessmentId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "academicTermId" TEXT NOT NULL,
    "paymentMethodId" TEXT,
    "channel" "FinAllocationChannel" NOT NULL,
    "allocationType" "FinAllocationType" NOT NULL DEFAULT 'RECOVERY',
    "allocationBatchRef" TEXT,
    "clientReference" TEXT NOT NULL,
    "providerReference" TEXT,
    "providerPaymentId" TEXT,
    "allocatedAmount" DECIMAL(12,2) NOT NULL,
    "assessmentAssessedAmount" DECIMAL(12,2) NOT NULL,
    "assessmentBalanceBefore" DECIMAL(12,2) NOT NULL,
    "assessmentBalanceAfter" DECIMAL(12,2) NOT NULL,
    "status" "FinAllocationStatus" NOT NULL DEFAULT 'RESERVED_CREATED',
    "settlementStatus" "FinPaymentSettlementStatus" NOT NULL DEFAULT 'INITIATED',
    "parentAllocationId" TEXT,
    "compensatingAllocationId" TEXT,
    "reversalReason" TEXT,
    "disputeReference" TEXT,
    "sourceEventId" TEXT,
    "correlationId" TEXT,
    "actorId" TEXT,
    "metadata" JSONB,
    "dispatchedAt" TIMESTAMP(3),
    "settledAt" TIMESTAMP(3),
    "reversedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "fin_platform_fee_allocations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fin_platform_fee_recovery_attempts" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "academicTermId" TEXT,
    "paymentMethodId" TEXT,
    "attemptReference" TEXT NOT NULL,
    "strategy" "FinRecoveryStrategy" NOT NULL DEFAULT 'PER_ASSESSMENT',
    "requestedAmount" DECIMAL(12,2) NOT NULL,
    "eligibleAmount" DECIMAL(12,2) NOT NULL,
    "status" "FinRecoveryAttemptStatus" NOT NULL DEFAULT 'DECIDED_ELIGIBLE',
    "rejectionReason" TEXT,
    "missingConditions" JSONB,
    "assessmentIds" JSONB,
    "providerReference" TEXT,
    "providerResponse" JSONB,
    "idempotencyKey" TEXT,
    "actorId" TEXT,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "fin_platform_fee_recovery_attempts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "fin_platform_fee_allocations_clientReference_key" ON "fin_platform_fee_allocations"("clientReference");

-- CreateIndex
CREATE INDEX "fin_platform_fee_allocations_tenantId_schoolId_idx" ON "fin_platform_fee_allocations"("tenantId", "schoolId");

-- CreateIndex
CREATE INDEX "fin_platform_fee_allocations_assessmentId_idx" ON "fin_platform_fee_allocations"("assessmentId");

-- CreateIndex
CREATE INDEX "fin_platform_fee_allocations_studentId_idx" ON "fin_platform_fee_allocations"("studentId");

-- CreateIndex
CREATE INDEX "fin_platform_fee_allocations_academicTermId_idx" ON "fin_platform_fee_allocations"("academicTermId");

-- CreateIndex
CREATE INDEX "fin_platform_fee_allocations_clientReference_idx" ON "fin_platform_fee_allocations"("clientReference");

-- CreateIndex
CREATE INDEX "fin_platform_fee_allocations_providerReference_idx" ON "fin_platform_fee_allocations"("providerReference");

-- CreateIndex
CREATE INDEX "fin_platform_fee_allocations_allocationBatchRef_idx" ON "fin_platform_fee_allocations"("allocationBatchRef");

-- CreateIndex
CREATE INDEX "fin_platform_fee_allocations_status_idx" ON "fin_platform_fee_allocations"("status");

-- CreateIndex
CREATE INDEX "fin_platform_fee_allocations_channel_idx" ON "fin_platform_fee_allocations"("channel");

-- CreateIndex
CREATE INDEX "fin_platform_fee_allocations_createdAt_idx" ON "fin_platform_fee_allocations"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "fin_platform_fee_allocations_tenantId_schoolId_id_key" ON "fin_platform_fee_allocations"("tenantId", "schoolId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "fin_platform_fee_recovery_attempts_attemptReference_key" ON "fin_platform_fee_recovery_attempts"("attemptReference");

-- CreateIndex
CREATE INDEX "fin_platform_fee_recovery_attempts_tenantId_schoolId_idx" ON "fin_platform_fee_recovery_attempts"("tenantId", "schoolId");

-- CreateIndex
CREATE INDEX "fin_platform_fee_recovery_attempts_status_idx" ON "fin_platform_fee_recovery_attempts"("status");

-- CreateIndex
CREATE INDEX "fin_platform_fee_recovery_attempts_attemptReference_idx" ON "fin_platform_fee_recovery_attempts"("attemptReference");

-- CreateIndex
CREATE INDEX "fin_platform_fee_recovery_attempts_paymentMethodId_idx" ON "fin_platform_fee_recovery_attempts"("paymentMethodId");

-- CreateIndex
CREATE INDEX "fin_platform_fee_recovery_attempts_createdAt_idx" ON "fin_platform_fee_recovery_attempts"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "fin_platform_fee_recovery_attempts_tenantId_schoolId_id_key" ON "fin_platform_fee_recovery_attempts"("tenantId", "schoolId", "id");

-- AddForeignKey
ALTER TABLE "fin_platform_fee_allocations" ADD CONSTRAINT "fin_platform_fee_allocations_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fin_platform_fee_allocations" ADD CONSTRAINT "fin_platform_fee_allocations_tenantId_schoolId_fkey" FOREIGN KEY ("tenantId", "schoolId") REFERENCES "schools"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fin_platform_fee_allocations" ADD CONSTRAINT "fin_platform_fee_allocations_assessmentId_fkey" FOREIGN KEY ("assessmentId") REFERENCES "fin_platform_fee_assessments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fin_platform_fee_allocations" ADD CONSTRAINT "fin_platform_fee_allocations_paymentMethodId_fkey" FOREIGN KEY ("paymentMethodId") REFERENCES "fin_school_payment_methods"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fin_platform_fee_allocations" ADD CONSTRAINT "fin_platform_fee_allocations_parentAllocationId_fkey" FOREIGN KEY ("parentAllocationId") REFERENCES "fin_platform_fee_allocations"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fin_platform_fee_recovery_attempts" ADD CONSTRAINT "fin_platform_fee_recovery_attempts_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fin_platform_fee_recovery_attempts" ADD CONSTRAINT "fin_platform_fee_recovery_attempts_tenantId_schoolId_fkey" FOREIGN KEY ("tenantId", "schoolId") REFERENCES "schools"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fin_platform_fee_recovery_attempts" ADD CONSTRAINT "fin_platform_fee_recovery_attempts_paymentMethodId_fkey" FOREIGN KEY ("paymentMethodId") REFERENCES "fin_school_payment_methods"("id") ON DELETE SET NULL ON UPDATE CASCADE;
