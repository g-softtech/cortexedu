-- ==============================================================================
-- SCHOOLOS v2 — FINANCE STAGE 2 PHASE 2D.1
-- Migration: 20261113050000_add_finance_stage2d_payments_and_receipts
-- Scope: Payments, Receipts, Allocations, Refunds, Credit Notes & Safeguards
-- ==============================================================================

-- 1. Create Enums
CREATE TYPE "FinPaymentChannel" AS ENUM ('CASH', 'BANK_TRANSFER', 'POS', 'ONLINE_GATEWAY');
CREATE TYPE "FinPaymentSettlementStatus" AS ENUM ('INITIATED', 'PENDING_CLEARANCE', 'CONFIRMED', 'FAILED', 'CANCELLED');
CREATE TYPE "FinPaymentVerificationMethod" AS ENUM ('CASHIER_VERIFIED', 'BURSAR_CLEARED', 'POS_SETTLED', 'GATEWAY_SETTLED');
CREATE TYPE "FinPaymentReconciliationStatus" AS ENUM ('UNRECONCILED', 'RECONCILED', 'DISCREPANCY_FLAGGED');
CREATE TYPE "FinRefundStatus" AS ENUM ('REQUESTED', 'APPROVED', 'DISBURSED', 'FAILED', 'REJECTED');
CREATE TYPE "FinCreditNoteStatus" AS ENUM ('DRAFT', 'ISSUED', 'APPLIED', 'VOIDED');

-- 2. Create Tables

-- Table: fin_payments
CREATE TABLE "fin_payments" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "campusId" TEXT,
    "studentId" TEXT NOT NULL,
    "paymentNumber" TEXT NOT NULL,
    "channel" "FinPaymentChannel" NOT NULL,
    "settlementStatus" "FinPaymentSettlementStatus" NOT NULL DEFAULT 'INITIATED',
    "verificationMethod" "FinPaymentVerificationMethod",
    "reconciliationStatus" "FinPaymentReconciliationStatus" NOT NULL DEFAULT 'UNRECONCILED',
    "amount" DECIMAL(12,2) NOT NULL,
    "allocatedAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "unallocatedAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "refundedAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "currency" TEXT NOT NULL DEFAULT 'NGN',
    "depositedAccountId" TEXT NOT NULL,
    "journalEntryId" TEXT,
    "transactionReference" TEXT,
    "idempotencyKey" TEXT,
    "payerName" TEXT NOT NULL,
    "payerPhone" TEXT,
    "payerEmail" TEXT,
    "payerRelationship" TEXT,
    "paymentDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "confirmedAt" TIMESTAMP(3),
    "confirmedById" TEXT,
    "reconciledAt" TIMESTAMP(3),
    "reconciledById" TEXT,
    "reconciliationNotes" TEXT,
    "notes" TEXT,
    "receivedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "fin_payments_pkey" PRIMARY KEY ("id")
);

-- Table: fin_payment_allocations
CREATE TABLE "fin_payment_allocations" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "paymentId" TEXT NOT NULL,
    "invoiceId" TEXT NOT NULL,
    "allocatedAmount" DECIMAL(12,2) NOT NULL,
    "allocatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "allocatedById" TEXT NOT NULL,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "fin_payment_allocations_pkey" PRIMARY KEY ("id")
);

-- Table: fin_payment_receipts
CREATE TABLE "fin_payment_receipts" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "campusId" TEXT,
    "paymentId" TEXT NOT NULL,
    "receiptNumber" TEXT NOT NULL,
    "receiptDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "totalAmount" DECIMAL(12,2) NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'NGN',
    "payerName" TEXT NOT NULL,
    "issuedById" TEXT NOT NULL,
    "pdfUrl" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "fin_payment_receipts_pkey" PRIMARY KEY ("id")
);

-- Table: fin_refunds
CREATE TABLE "fin_refunds" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "campusId" TEXT,
    "refundNumber" TEXT NOT NULL,
    "paymentId" TEXT NOT NULL,
    "invoiceId" TEXT,
    "amount" DECIMAL(12,2) NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'NGN',
    "reason" TEXT NOT NULL,
    "status" "FinRefundStatus" NOT NULL DEFAULT 'REQUESTED',
    "requestedById" TEXT NOT NULL,
    "requestedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "approvedById" TEXT,
    "approvedAt" TIMESTAMP(3),
    "disbursedById" TEXT,
    "disbursedAt" TIMESTAMP(3),
    "disbursementReference" TEXT,
    "journalEntryId" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "fin_refunds_pkey" PRIMARY KEY ("id")
);

-- Table: fin_credit_notes
CREATE TABLE "fin_credit_notes" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "campusId" TEXT,
    "creditNoteNumber" TEXT NOT NULL,
    "invoiceId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'NGN',
    "reason" TEXT NOT NULL,
    "status" "FinCreditNoteStatus" NOT NULL DEFAULT 'DRAFT',
    "journalEntryId" TEXT,
    "issuedById" TEXT NOT NULL,
    "issuedAt" TIMESTAMP(3),
    "appliedAt" TIMESTAMP(3),
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "fin_credit_notes_pkey" PRIMARY KEY ("id")
);

-- 3. Indexes & Unique Constraints

-- fin_payments
CREATE UNIQUE INDEX "fin_payments_tenantId_schoolId_id_key" ON "fin_payments"("tenantId", "schoolId", "id");
CREATE UNIQUE INDEX "fin_payments_schoolId_paymentNumber_key" ON "fin_payments"("schoolId", "paymentNumber");
CREATE UNIQUE INDEX "fin_payments_schoolId_idempotencyKey_key" ON "fin_payments"("schoolId", "idempotencyKey");
CREATE INDEX "fin_payments_tenantId_schoolId_idx" ON "fin_payments"("tenantId", "schoolId");
CREATE INDEX "fin_payments_studentId_idx" ON "fin_payments"("studentId");
CREATE INDEX "fin_payments_channel_idx" ON "fin_payments"("channel");
CREATE INDEX "fin_payments_settlementStatus_idx" ON "fin_payments"("settlementStatus");
CREATE INDEX "fin_payments_reconciliationStatus_idx" ON "fin_payments"("reconciliationStatus");
CREATE INDEX "fin_payments_paymentDate_idx" ON "fin_payments"("paymentDate");

-- fin_payment_allocations
CREATE UNIQUE INDEX "fin_payment_allocations_tenantId_schoolId_id_key" ON "fin_payment_allocations"("tenantId", "schoolId", "id");
CREATE INDEX "fin_payment_allocations_tenantId_schoolId_idx" ON "fin_payment_allocations"("tenantId", "schoolId");
CREATE INDEX "fin_payment_allocations_paymentId_idx" ON "fin_payment_allocations"("paymentId");
CREATE INDEX "fin_payment_allocations_invoiceId_idx" ON "fin_payment_allocations"("invoiceId");

-- fin_payment_receipts
CREATE UNIQUE INDEX "fin_payment_receipts_tenantId_schoolId_id_key" ON "fin_payment_receipts"("tenantId", "schoolId", "id");
CREATE UNIQUE INDEX "fin_payment_receipts_schoolId_receiptNumber_key" ON "fin_payment_receipts"("schoolId", "receiptNumber");
CREATE INDEX "fin_payment_receipts_tenantId_schoolId_idx" ON "fin_payment_receipts"("tenantId", "schoolId");
CREATE INDEX "fin_payment_receipts_paymentId_idx" ON "fin_payment_receipts"("paymentId");
CREATE INDEX "fin_payment_receipts_receiptDate_idx" ON "fin_payment_receipts"("receiptDate");

-- fin_refunds
CREATE UNIQUE INDEX "fin_refunds_tenantId_schoolId_id_key" ON "fin_refunds"("tenantId", "schoolId", "id");
CREATE UNIQUE INDEX "fin_refunds_schoolId_refundNumber_key" ON "fin_refunds"("schoolId", "refundNumber");
CREATE INDEX "fin_refunds_tenantId_schoolId_idx" ON "fin_refunds"("tenantId", "schoolId");
CREATE INDEX "fin_refunds_paymentId_idx" ON "fin_refunds"("paymentId");
CREATE INDEX "fin_refunds_invoiceId_idx" ON "fin_refunds"("invoiceId");
CREATE INDEX "fin_refunds_status_idx" ON "fin_refunds"("status");

-- fin_credit_notes
CREATE UNIQUE INDEX "fin_credit_notes_tenantId_schoolId_id_key" ON "fin_credit_notes"("tenantId", "schoolId", "id");
CREATE UNIQUE INDEX "fin_credit_notes_schoolId_creditNoteNumber_key" ON "fin_credit_notes"("schoolId", "creditNoteNumber");
CREATE INDEX "fin_credit_notes_tenantId_schoolId_idx" ON "fin_credit_notes"("tenantId", "schoolId");
CREATE INDEX "fin_credit_notes_invoiceId_idx" ON "fin_credit_notes"("invoiceId");
CREATE INDEX "fin_credit_notes_studentId_idx" ON "fin_credit_notes"("studentId");
CREATE INDEX "fin_credit_notes_status_idx" ON "fin_credit_notes"("status");

-- 4. Foreign Keys

-- fin_payments
ALTER TABLE "fin_payments" ADD CONSTRAINT "fin_payments_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "fin_payments" ADD CONSTRAINT "fin_payments_tenantId_schoolId_fkey" FOREIGN KEY ("tenantId", "schoolId") REFERENCES "schools"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "fin_payments" ADD CONSTRAINT "fin_payments_tenantId_schoolId_campusId_fkey" FOREIGN KEY ("tenantId", "schoolId", "campusId") REFERENCES "campuses"("tenantId", "schoolId", "id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "fin_payments" ADD CONSTRAINT "fin_payments_tenantId_schoolId_studentId_fkey" FOREIGN KEY ("tenantId", "schoolId", "studentId") REFERENCES "students"("tenantId", "schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "fin_payments" ADD CONSTRAINT "fin_payments_tenantId_schoolId_depositedAccountId_fkey" FOREIGN KEY ("tenantId", "schoolId", "depositedAccountId") REFERENCES "fin_accounts"("tenantId", "schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "fin_payments" ADD CONSTRAINT "fin_payments_tenantId_schoolId_journalEntryId_fkey" FOREIGN KEY ("tenantId", "schoolId", "journalEntryId") REFERENCES "fin_journal_entries"("tenantId", "schoolId", "id") ON DELETE SET NULL ON UPDATE CASCADE;

-- fin_payment_allocations
ALTER TABLE "fin_payment_allocations" ADD CONSTRAINT "fin_payment_allocations_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "fin_payment_allocations" ADD CONSTRAINT "fin_payment_allocations_tenantId_schoolId_fkey" FOREIGN KEY ("tenantId", "schoolId") REFERENCES "schools"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "fin_payment_allocations" ADD CONSTRAINT "fin_payment_allocations_tenantId_schoolId_paymentId_fkey" FOREIGN KEY ("tenantId", "schoolId", "paymentId") REFERENCES "fin_payments"("tenantId", "schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "fin_payment_allocations" ADD CONSTRAINT "fin_payment_allocations_tenantId_schoolId_invoiceId_fkey" FOREIGN KEY ("tenantId", "schoolId", "invoiceId") REFERENCES "fin_invoices"("tenantId", "schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- fin_payment_receipts
ALTER TABLE "fin_payment_receipts" ADD CONSTRAINT "fin_payment_receipts_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "fin_payment_receipts" ADD CONSTRAINT "fin_payment_receipts_tenantId_schoolId_fkey" FOREIGN KEY ("tenantId", "schoolId") REFERENCES "schools"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "fin_payment_receipts" ADD CONSTRAINT "fin_payment_receipts_tenantId_schoolId_campusId_fkey" FOREIGN KEY ("tenantId", "schoolId", "campusId") REFERENCES "campuses"("tenantId", "schoolId", "id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "fin_payment_receipts" ADD CONSTRAINT "fin_payment_receipts_tenantId_schoolId_paymentId_fkey" FOREIGN KEY ("tenantId", "schoolId", "paymentId") REFERENCES "fin_payments"("tenantId", "schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- fin_refunds
ALTER TABLE "fin_refunds" ADD CONSTRAINT "fin_refunds_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "fin_refunds" ADD CONSTRAINT "fin_refunds_tenantId_schoolId_fkey" FOREIGN KEY ("tenantId", "schoolId") REFERENCES "schools"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "fin_refunds" ADD CONSTRAINT "fin_refunds_tenantId_schoolId_campusId_fkey" FOREIGN KEY ("tenantId", "schoolId", "campusId") REFERENCES "campuses"("tenantId", "schoolId", "id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "fin_refunds" ADD CONSTRAINT "fin_refunds_tenantId_schoolId_paymentId_fkey" FOREIGN KEY ("tenantId", "schoolId", "paymentId") REFERENCES "fin_payments"("tenantId", "schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "fin_refunds" ADD CONSTRAINT "fin_refunds_tenantId_schoolId_invoiceId_fkey" FOREIGN KEY ("tenantId", "schoolId", "invoiceId") REFERENCES "fin_invoices"("tenantId", "schoolId", "id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "fin_refunds" ADD CONSTRAINT "fin_refunds_tenantId_schoolId_journalEntryId_fkey" FOREIGN KEY ("tenantId", "schoolId", "journalEntryId") REFERENCES "fin_journal_entries"("tenantId", "schoolId", "id") ON DELETE SET NULL ON UPDATE CASCADE;

-- fin_credit_notes
ALTER TABLE "fin_credit_notes" ADD CONSTRAINT "fin_credit_notes_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "fin_credit_notes" ADD CONSTRAINT "fin_credit_notes_tenantId_schoolId_fkey" FOREIGN KEY ("tenantId", "schoolId") REFERENCES "schools"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "fin_credit_notes" ADD CONSTRAINT "fin_credit_notes_tenantId_schoolId_campusId_fkey" FOREIGN KEY ("tenantId", "schoolId", "campusId") REFERENCES "campuses"("tenantId", "schoolId", "id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "fin_credit_notes" ADD CONSTRAINT "fin_credit_notes_tenantId_schoolId_invoiceId_fkey" FOREIGN KEY ("tenantId", "schoolId", "invoiceId") REFERENCES "fin_invoices"("tenantId", "schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "fin_credit_notes" ADD CONSTRAINT "fin_credit_notes_tenantId_schoolId_studentId_fkey" FOREIGN KEY ("tenantId", "schoolId", "studentId") REFERENCES "students"("tenantId", "schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "fin_credit_notes" ADD CONSTRAINT "fin_credit_notes_tenantId_schoolId_journalEntryId_fkey" FOREIGN KEY ("tenantId", "schoolId", "journalEntryId") REFERENCES "fin_journal_entries"("tenantId", "schoolId", "id") ON DELETE SET NULL ON UPDATE CASCADE;

-- 5. Database Kernel Check Constraints

ALTER TABLE "fin_payments"
    ADD CONSTRAINT "chk_fin_payment_amounts"
    CHECK (
        "amount" > 0 AND
        "allocatedAmount" >= 0 AND
        "unallocatedAmount" >= 0 AND
        "refundedAmount" >= 0 AND
        "allocatedAmount" + "unallocatedAmount" = "amount" AND
        "refundedAmount" <= "amount"
    );

ALTER TABLE "fin_payments"
    ADD CONSTRAINT "chk_fin_payment_unconfirmed_zero_allocation"
    CHECK (
        "settlementStatus" = 'CONFIRMED' OR "allocatedAmount" = 0
    );

ALTER TABLE "fin_payment_allocations"
    ADD CONSTRAINT "chk_fin_payment_allocation_amount"
    CHECK ("allocatedAmount" > 0);

ALTER TABLE "fin_payment_receipts"
    ADD CONSTRAINT "chk_fin_payment_receipt_amount"
    CHECK ("totalAmount" > 0);

ALTER TABLE "fin_refunds"
    ADD CONSTRAINT "chk_fin_refund_amount"
    CHECK ("amount" > 0);

ALTER TABLE "fin_credit_notes"
    ADD CONSTRAINT "chk_fin_credit_note_amount"
    CHECK ("amount" > 0);

-- 6. Database Kernel Triggers & Safeguards

-- Trigger Function: fn_fin_payment_immutability
CREATE OR REPLACE FUNCTION fn_fin_payment_immutability()
RETURNS TRIGGER AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        IF OLD."settlementStatus" = 'CONFIRMED' THEN
            RAISE EXCEPTION 'Cannot delete confirmed payment (id: %). Confirmed financial payments are permanently immutable for auditability.', OLD.id;
        END IF;
        RETURN OLD;
    ELSIF TG_OP = 'UPDATE' THEN
        IF OLD."settlementStatus" = 'CONFIRMED' THEN
            IF NEW."tenantId" != OLD."tenantId" OR
               NEW."schoolId" != OLD."schoolId" OR
               NEW."campusId" IS DISTINCT FROM OLD."campusId" OR
               NEW."paymentNumber" != OLD."paymentNumber" OR
               NEW."channel" != OLD."channel" OR
               NEW."amount" != OLD."amount" OR
               NEW."currency" != OLD."currency" OR
               NEW."studentId" != OLD."studentId" OR
               NEW."depositedAccountId" != OLD."depositedAccountId" OR
               NEW."paymentDate" != OLD."paymentDate" OR
               (NEW."settlementStatus" != OLD."settlementStatus" AND NEW."settlementStatus" != 'CONFIRMED') THEN
                RAISE EXCEPTION 'Cannot modify core financial properties of confirmed payment (id: %). Subsequent financial adjustments must be recorded via allocations, refunds, or reconciliation entries.', OLD.id;
            END IF;
        END IF;
        RETURN NEW;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_fin_payment_immutability
BEFORE UPDATE OR DELETE ON "fin_payments"
FOR EACH ROW EXECUTE FUNCTION fn_fin_payment_immutability();

-- Trigger Function: fn_fin_payment_allocation_guard
CREATE OR REPLACE FUNCTION fn_fin_payment_allocation_guard()
RETURNS TRIGGER AS $$
DECLARE
    v_payment RECORD;
    v_invoice RECORD;
    v_total_allocated DECIMAL(12,2);
BEGIN
    -- Fetch payment
    SELECT * INTO v_payment FROM "fin_payments" WHERE id = NEW."paymentId";
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Payment % not found.', NEW."paymentId";
    END IF;

    -- Ensure payment is CONFIRMED
    IF v_payment."settlementStatus" != 'CONFIRMED' THEN
        RAISE EXCEPTION 'Cannot allocate payment (id: %) with settlementStatus %. Only CONFIRMED payments can be allocated to invoices.',
            NEW."paymentId", v_payment."settlementStatus";
    END IF;

    -- Fetch invoice
    SELECT * INTO v_invoice FROM "fin_invoices" WHERE id = NEW."invoiceId";
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Invoice % not found.', NEW."invoiceId";
    END IF;

    -- Tenant & School isolation check
    IF NEW."tenantId" != v_payment."tenantId" OR NEW."schoolId" != v_payment."schoolId" OR
       NEW."tenantId" != v_invoice."tenantId" OR NEW."schoolId" != v_invoice."schoolId" THEN
        RAISE EXCEPTION 'Tenant or School mismatch across payment and invoice allocation.';
    END IF;

    -- Student matching invariant (single-student in Phase 2D)
    IF v_invoice."studentId" != v_payment."studentId" THEN
        RAISE EXCEPTION 'Cross-student payment allocation is prohibited (payment student: %, invoice student: %).',
            v_payment."studentId", v_invoice."studentId";
    END IF;

    -- Check allocation ceiling against payment amount
    SELECT COALESCE(SUM("allocatedAmount"), 0) INTO v_total_allocated
    FROM "fin_payment_allocations"
    WHERE "paymentId" = NEW."paymentId" AND id != NEW.id;

    IF (v_total_allocated + NEW."allocatedAmount") > v_payment."amount" THEN
        RAISE EXCEPTION 'Total allocated amounts (%) would exceed payment total amount (%).',
            (v_total_allocated + NEW."allocatedAmount"), v_payment."amount";
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_fin_payment_allocation_guard
BEFORE INSERT OR UPDATE ON "fin_payment_allocations"
FOR EACH ROW EXECUTE FUNCTION fn_fin_payment_allocation_guard();

-- Trigger Function: fn_fin_refund_guard
CREATE OR REPLACE FUNCTION fn_fin_refund_guard()
RETURNS TRIGGER AS $$
DECLARE
    v_payment RECORD;
    v_invoice RECORD;
    v_total_refunded DECIMAL(12,2);
BEGIN
    -- Fetch payment
    SELECT * INTO v_payment FROM "fin_payments" WHERE id = NEW."paymentId";
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Payment % not found.', NEW."paymentId";
    END IF;

    -- Ensure payment is CONFIRMED
    IF v_payment."settlementStatus" != 'CONFIRMED' THEN
        RAISE EXCEPTION 'Cannot refund unconfirmed payment (id: %).', NEW."paymentId";
    END IF;

    -- Tenant & School isolation check
    IF NEW."tenantId" != v_payment."tenantId" OR NEW."schoolId" != v_payment."schoolId" THEN
        RAISE EXCEPTION 'Tenant or School mismatch on refund record.';
    END IF;

    -- If invoice specified, check tenant/school/student
    IF NEW."invoiceId" IS NOT NULL THEN
        SELECT * INTO v_invoice FROM "fin_invoices" WHERE id = NEW."invoiceId";
        IF NOT FOUND THEN
            RAISE EXCEPTION 'Invoice % not found.', NEW."invoiceId";
        END IF;
        IF v_invoice."tenantId" != NEW."tenantId" OR v_invoice."schoolId" != NEW."schoolId" OR v_invoice."studentId" != v_payment."studentId" THEN
            RAISE EXCEPTION 'Invoice tenant, school, or student does not match payment on refund record.';
        END IF;
    END IF;

    -- Cumulative refund amount check
    IF NEW."status" != 'REJECTED' AND NEW."status" != 'FAILED' THEN
        SELECT COALESCE(SUM("amount"), 0) INTO v_total_refunded
        FROM "fin_refunds"
        WHERE "paymentId" = NEW."paymentId" AND id != NEW.id AND "status" NOT IN ('REJECTED', 'FAILED');

        IF (v_total_refunded + NEW."amount") > v_payment."amount" THEN
            RAISE EXCEPTION 'Total active refund amounts (%) would exceed payment total amount (%).',
                (v_total_refunded + NEW."amount"), v_payment."amount";
        END IF;
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_fin_refund_guard
BEFORE INSERT OR UPDATE ON "fin_refunds"
FOR EACH ROW EXECUTE FUNCTION fn_fin_refund_guard();

-- Trigger Function: fn_fin_credit_note_guard
CREATE OR REPLACE FUNCTION fn_fin_credit_note_guard()
RETURNS TRIGGER AS $$
DECLARE
    v_invoice RECORD;
BEGIN
    -- Fetch invoice
    SELECT * INTO v_invoice FROM "fin_invoices" WHERE id = NEW."invoiceId";
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Invoice % not found.', NEW."invoiceId";
    END IF;

    -- Tenant, School and Student match
    IF NEW."tenantId" != v_invoice."tenantId" OR NEW."schoolId" != v_invoice."schoolId" OR NEW."studentId" != v_invoice."studentId" THEN
        RAISE EXCEPTION 'Credit note tenant, school or student does not match target invoice.';
    END IF;

    -- Check amount does not exceed invoice total
    IF NEW."amount" > v_invoice."totalAmount" THEN
        RAISE EXCEPTION 'Credit note amount (%) cannot exceed invoice total amount (%).',
            NEW."amount", v_invoice."totalAmount";
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_fin_credit_note_guard
BEFORE INSERT OR UPDATE ON "fin_credit_notes"
FOR EACH ROW EXECUTE FUNCTION fn_fin_credit_note_guard();
