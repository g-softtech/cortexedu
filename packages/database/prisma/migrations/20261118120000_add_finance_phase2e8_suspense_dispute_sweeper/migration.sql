-- CreateEnum
CREATE TYPE "FinSuspenseReason" AS ENUM ('OVER_RECOVERY_EXCESS', 'DUPLICATE_PROVIDER_COLLECTION', 'SETTLED_LIABILITY_OVERPAYMENT', 'UNMATCHED_COLLECTION', 'DISCREPANCY_BALANCE');

-- CreateEnum
CREATE TYPE "FinSuspenseStatus" AS ENUM ('OPEN_PENDING_INVESTIGATION', 'RESOLVED_REFUNDED', 'RESOLVED_REALLOCATED', 'RESOLVED_CREDIT_APPLIED', 'REJECTED');

-- CreateEnum
CREATE TYPE "FinSuspenseResolutionType" AS ENUM ('REFUND', 'REALLOCATE_ASSESSMENT', 'CREDIT_BALANCE');

-- CreateEnum
CREATE TYPE "FinDisputeType" AS ENUM ('CHARGEBACK', 'FRAUD_CLAIM', 'BANK_REVERSAL', 'OVERCHARGE_DISPUTE', 'UNRECOGNIZED_TRANSACTION');

-- CreateEnum
CREATE TYPE "FinDisputeStatus" AS ENUM ('OPEN_UNDER_REVIEW', 'EVIDENCE_SUBMITTED', 'ACCEPTED_REVERSED', 'REJECTED_DEFENDED', 'SETTLED');

-- CreateEnum
CREATE TYPE "FinDisputeDecision" AS ENUM ('ACCEPT_LIABILITY_RESTORED', 'REJECT_MAINTAIN_RECOVERY');

-- CreateEnum
CREATE TYPE "FinReconciliationCategory" AS ENUM ('STALE_PENDING_TRANSACTION', 'UNSETTLED_PROVIDER_SUCCESS', 'UNMATCHED_PROVIDER_EVENT', 'DUPLICATE_PROVIDER_REFERENCE', 'UNRESOLVED_RECOVERY_ATTEMPT', 'SUSPENSE_AWAITING_REVIEW', 'UNRECORDED_REVERSAL', 'AMOUNT_MISMATCH');

-- CreateEnum
CREATE TYPE "FinExceptionSeverity" AS ENUM ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL');

-- CreateEnum
CREATE TYPE "FinExceptionStatus" AS ENUM ('OPEN_DETECTED', 'AUTO_RECONCILED', 'ROUTED_TO_INVESTIGATION', 'RESOLVED_MANUAL', 'DISMISSED');

-- CreateEnum
CREATE TYPE "FinManualRemittanceStatus" AS ENUM ('SUBMITTED', 'PENDING_VERIFICATION', 'VERIFIED', 'ALLOCATED', 'REJECTED', 'CANCELLED');

-- CreateTable
CREATE TABLE "fin_platform_fee_suspense_entries" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "academicTermId" TEXT,
    "originatingAllocationId" TEXT,
    "assessmentId" TEXT,
    "suspenseReference" TEXT NOT NULL,
    "providerReference" TEXT,
    "channel" "FinAllocationChannel" NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'NGN',
    "reason" "FinSuspenseReason" NOT NULL DEFAULT 'OVER_RECOVERY_EXCESS',
    "status" "FinSuspenseStatus" NOT NULL DEFAULT 'OPEN_PENDING_INVESTIGATION',
    "resolutionType" "FinSuspenseResolutionType",
    "resolvedAmount" DECIMAL(12,2),
    "resolvedAt" TIMESTAMP(3),
    "resolvedBy" TEXT,
    "resolutionReference" TEXT,
    "resolutionNotes" TEXT,
    "targetAssessmentId" TEXT,
    "targetAllocationId" TEXT,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "fin_platform_fee_suspense_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fin_platform_fee_disputes" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "allocationId" TEXT NOT NULL,
    "assessmentId" TEXT NOT NULL,
    "disputeReference" TEXT NOT NULL,
    "providerDisputeRef" TEXT,
    "provider" "FinGatewayProvider",
    "disputeType" "FinDisputeType" NOT NULL DEFAULT 'CHARGEBACK',
    "disputedAmount" DECIMAL(12,2) NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'NGN',
    "status" "FinDisputeStatus" NOT NULL DEFAULT 'OPEN_UNDER_REVIEW',
    "openedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "evidenceDeadline" TIMESTAMP(3),
    "assignedActorId" TEXT,
    "resolutionNotes" TEXT,
    "compensatingAllocationId" TEXT,
    "decision" "FinDisputeDecision",
    "decisionAt" TIMESTAMP(3),
    "decisionBy" TEXT,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "fin_platform_fee_disputes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fin_reconciliation_exceptions" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT,
    "schoolId" TEXT,
    "exceptionReference" TEXT NOT NULL,
    "category" "FinReconciliationCategory" NOT NULL,
    "severity" "FinExceptionSeverity" NOT NULL DEFAULT 'MEDIUM',
    "entityType" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "providerReference" TEXT,
    "expectedAmount" DECIMAL(12,2),
    "actualAmount" DECIMAL(12,2),
    "discrepancy" DECIMAL(12,2),
    "details" TEXT NOT NULL,
    "detectionEvidence" JSONB,
    "status" "FinExceptionStatus" NOT NULL DEFAULT 'OPEN_DETECTED',
    "actionTaken" TEXT,
    "resolvedAt" TIMESTAMP(3),
    "resolvedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "fin_reconciliation_exceptions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fin_manual_remittance_claims" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "claimReference" TEXT NOT NULL,
    "assessmentId" TEXT,
    "academicTermId" TEXT,
    "claimedAmount" DECIMAL(12,2) NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'NGN',
    "depositorName" TEXT NOT NULL,
    "bankName" TEXT NOT NULL,
    "bankAccountNumber" TEXT,
    "tellerOrTransactionRef" TEXT NOT NULL,
    "paymentDate" TIMESTAMP(3) NOT NULL,
    "status" "FinManualRemittanceStatus" NOT NULL DEFAULT 'SUBMITTED',
    "submittedBy" TEXT NOT NULL,
    "verifiedBy" TEXT,
    "verifiedAt" TIMESTAMP(3),
    "verificationEvidence" TEXT,
    "rejectionReason" TEXT,
    "allocationId" TEXT,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "fin_manual_remittance_claims_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "fin_platform_fee_suspense_entries_suspenseReference_key" ON "fin_platform_fee_suspense_entries"("suspenseReference");

-- CreateIndex
CREATE INDEX "fin_platform_fee_suspense_entries_tenantId_schoolId_idx" ON "fin_platform_fee_suspense_entries"("tenantId", "schoolId");

-- CreateIndex
CREATE INDEX "fin_platform_fee_suspense_entries_suspenseReference_idx" ON "fin_platform_fee_suspense_entries"("suspenseReference");

-- CreateIndex
CREATE INDEX "fin_platform_fee_suspense_entries_providerReference_idx" ON "fin_platform_fee_suspense_entries"("providerReference");

-- CreateIndex
CREATE INDEX "fin_platform_fee_suspense_entries_status_idx" ON "fin_platform_fee_suspense_entries"("status");

-- CreateIndex
CREATE INDEX "fin_platform_fee_suspense_entries_reason_idx" ON "fin_platform_fee_suspense_entries"("reason");

-- CreateIndex
CREATE INDEX "fin_platform_fee_suspense_entries_createdAt_idx" ON "fin_platform_fee_suspense_entries"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "fin_platform_fee_suspense_entries_tenantId_schoolId_id_key" ON "fin_platform_fee_suspense_entries"("tenantId", "schoolId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "fin_platform_fee_disputes_disputeReference_key" ON "fin_platform_fee_disputes"("disputeReference");

-- CreateIndex
CREATE INDEX "fin_platform_fee_disputes_tenantId_schoolId_idx" ON "fin_platform_fee_disputes"("tenantId", "schoolId");

-- CreateIndex
CREATE INDEX "fin_platform_fee_disputes_disputeReference_idx" ON "fin_platform_fee_disputes"("disputeReference");

-- CreateIndex
CREATE INDEX "fin_platform_fee_disputes_providerDisputeRef_idx" ON "fin_platform_fee_disputes"("providerDisputeRef");

-- CreateIndex
CREATE INDEX "fin_platform_fee_disputes_allocationId_idx" ON "fin_platform_fee_disputes"("allocationId");

-- CreateIndex
CREATE INDEX "fin_platform_fee_disputes_assessmentId_idx" ON "fin_platform_fee_disputes"("assessmentId");

-- CreateIndex
CREATE INDEX "fin_platform_fee_disputes_status_idx" ON "fin_platform_fee_disputes"("status");

-- CreateIndex
CREATE INDEX "fin_platform_fee_disputes_createdAt_idx" ON "fin_platform_fee_disputes"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "fin_platform_fee_disputes_tenantId_schoolId_id_key" ON "fin_platform_fee_disputes"("tenantId", "schoolId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "fin_reconciliation_exceptions_exceptionReference_key" ON "fin_reconciliation_exceptions"("exceptionReference");

-- CreateIndex
CREATE INDEX "fin_reconciliation_exceptions_tenantId_schoolId_idx" ON "fin_reconciliation_exceptions"("tenantId", "schoolId");

-- CreateIndex
CREATE INDEX "fin_reconciliation_exceptions_exceptionReference_idx" ON "fin_reconciliation_exceptions"("exceptionReference");

-- CreateIndex
CREATE INDEX "fin_reconciliation_exceptions_category_idx" ON "fin_reconciliation_exceptions"("category");

-- CreateIndex
CREATE INDEX "fin_reconciliation_exceptions_severity_idx" ON "fin_reconciliation_exceptions"("severity");

-- CreateIndex
CREATE INDEX "fin_reconciliation_exceptions_status_idx" ON "fin_reconciliation_exceptions"("status");

-- CreateIndex
CREATE INDEX "fin_reconciliation_exceptions_entityType_entityId_idx" ON "fin_reconciliation_exceptions"("entityType", "entityId");

-- CreateIndex
CREATE INDEX "fin_reconciliation_exceptions_createdAt_idx" ON "fin_reconciliation_exceptions"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "fin_manual_remittance_claims_claimReference_key" ON "fin_manual_remittance_claims"("claimReference");

-- CreateIndex
CREATE UNIQUE INDEX "fin_manual_remittance_claims_tellerOrTransactionRef_key" ON "fin_manual_remittance_claims"("tellerOrTransactionRef");

-- CreateIndex
CREATE INDEX "fin_manual_remittance_claims_tenantId_schoolId_idx" ON "fin_manual_remittance_claims"("tenantId", "schoolId");

-- CreateIndex
CREATE INDEX "fin_manual_remittance_claims_claimReference_idx" ON "fin_manual_remittance_claims"("claimReference");

-- CreateIndex
CREATE INDEX "fin_manual_remittance_claims_tellerOrTransactionRef_idx" ON "fin_manual_remittance_claims"("tellerOrTransactionRef");

-- CreateIndex
CREATE INDEX "fin_manual_remittance_claims_status_idx" ON "fin_manual_remittance_claims"("status");

-- CreateIndex
CREATE INDEX "fin_manual_remittance_claims_assessmentId_idx" ON "fin_manual_remittance_claims"("assessmentId");

-- CreateIndex
CREATE INDEX "fin_manual_remittance_claims_createdAt_idx" ON "fin_manual_remittance_claims"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "fin_manual_remittance_claims_tenantId_schoolId_id_key" ON "fin_manual_remittance_claims"("tenantId", "schoolId", "id");

-- AddForeignKey
ALTER TABLE "fin_platform_fee_suspense_entries" ADD CONSTRAINT "fin_platform_fee_suspense_entries_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fin_platform_fee_suspense_entries" ADD CONSTRAINT "fin_platform_fee_suspense_entries_tenantId_schoolId_fkey" FOREIGN KEY ("tenantId", "schoolId") REFERENCES "schools"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fin_platform_fee_suspense_entries" ADD CONSTRAINT "fin_platform_fee_suspense_entries_originatingAllocationId_fkey" FOREIGN KEY ("originatingAllocationId") REFERENCES "fin_platform_fee_allocations"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fin_platform_fee_suspense_entries" ADD CONSTRAINT "fin_platform_fee_suspense_entries_assessmentId_fkey" FOREIGN KEY ("assessmentId") REFERENCES "fin_platform_fee_assessments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fin_platform_fee_disputes" ADD CONSTRAINT "fin_platform_fee_disputes_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fin_platform_fee_disputes" ADD CONSTRAINT "fin_platform_fee_disputes_tenantId_schoolId_fkey" FOREIGN KEY ("tenantId", "schoolId") REFERENCES "schools"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fin_platform_fee_disputes" ADD CONSTRAINT "fin_platform_fee_disputes_allocationId_fkey" FOREIGN KEY ("allocationId") REFERENCES "fin_platform_fee_allocations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fin_platform_fee_disputes" ADD CONSTRAINT "fin_platform_fee_disputes_assessmentId_fkey" FOREIGN KEY ("assessmentId") REFERENCES "fin_platform_fee_assessments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fin_reconciliation_exceptions" ADD CONSTRAINT "fin_reconciliation_exceptions_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fin_reconciliation_exceptions" ADD CONSTRAINT "fin_reconciliation_exceptions_tenantId_schoolId_fkey" FOREIGN KEY ("tenantId", "schoolId") REFERENCES "schools"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fin_manual_remittance_claims" ADD CONSTRAINT "fin_manual_remittance_claims_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fin_manual_remittance_claims" ADD CONSTRAINT "fin_manual_remittance_claims_tenantId_schoolId_fkey" FOREIGN KEY ("tenantId", "schoolId") REFERENCES "schools"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fin_manual_remittance_claims" ADD CONSTRAINT "fin_manual_remittance_claims_assessmentId_fkey" FOREIGN KEY ("assessmentId") REFERENCES "fin_platform_fee_assessments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fin_manual_remittance_claims" ADD CONSTRAINT "fin_manual_remittance_claims_allocationId_fkey" FOREIGN KEY ("allocationId") REFERENCES "fin_platform_fee_allocations"("id") ON DELETE SET NULL ON UPDATE CASCADE;
