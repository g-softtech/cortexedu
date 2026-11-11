-- =====================================================================
-- SchoolOS v2 — Finance Vertical Stage 2
-- Phase 2A: Billing & Cohort Invoicing Engine Data Foundation
-- Migration: 20261111180000_add_finance_stage2_billing_invoicing_engine
-- =====================================================================

-- -------------------------------------------------------------
-- 1. Create Enums
-- -------------------------------------------------------------
CREATE TYPE "FinBillingRunStatus" AS ENUM ('PENDING', 'PROCESSING', 'COMPLETED', 'FAILED', 'PARTIALLY_FAILED');
CREATE TYPE "FinBillingTargetType" AS ENUM ('SCHOOL_WIDE', 'CAMPUS', 'CLASS', 'CLASS_ARM', 'INDIVIDUAL');
CREATE TYPE "FinInvoiceStatus" AS ENUM ('DRAFT', 'ISSUED', 'PARTIALLY_PAID', 'PAID', 'VOIDED');

-- -------------------------------------------------------------
-- 2. Create Tables
-- -------------------------------------------------------------

-- fin_billing_runs
CREATE TABLE "fin_billing_runs" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "campusId" TEXT,
    "academicYearId" TEXT NOT NULL,
    "termId" TEXT NOT NULL,
    "feeStructureId" TEXT NOT NULL,
    "targetType" "FinBillingTargetType" NOT NULL,
    "targetScopeId" TEXT NOT NULL,
    "runNumber" TEXT NOT NULL,
    "status" "FinBillingRunStatus" NOT NULL DEFAULT 'PENDING',
    "effectiveDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "totalEligible" INTEGER NOT NULL DEFAULT 0,
    "totalGenerated" INTEGER NOT NULL DEFAULT 0,
    "totalSkipped" INTEGER NOT NULL DEFAULT 0,
    "totalFailed" INTEGER NOT NULL DEFAULT 0,
    "totalAmount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "notes" TEXT,
    "failureLog" JSONB,
    "idempotencyKey" TEXT,
    "workerToken" TEXT,
    "leaseExpiresAt" TIMESTAMP(3),
    "heartbeatAt" TIMESTAMP(3),
    "executedById" TEXT NOT NULL,
    "startedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "fin_billing_runs_pkey" PRIMARY KEY ("id")
);

-- fin_invoices
CREATE TABLE "fin_invoices" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "campusId" TEXT,
    "billingRunId" TEXT,
    "studentId" TEXT NOT NULL,
    "academicYearId" TEXT NOT NULL,
    "termId" TEXT NOT NULL,
    "feeStructureId" TEXT,
    "journalEntryId" TEXT,
    "replacedInvoiceId" TEXT,
    "idempotencyKey" TEXT,
    "invoiceNumber" TEXT NOT NULL,
    "status" "FinInvoiceStatus" NOT NULL DEFAULT 'DRAFT',
    "issueDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "dueDate" TIMESTAMP(3) NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'NGN',
    "subtotalAmount" DECIMAL(12,2) NOT NULL,
    "discountAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "totalAmount" DECIMAL(12,2) NOT NULL,
    "paidAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "balanceRemaining" DECIMAL(12,2) NOT NULL,
    "notes" TEXT,
    "voidReason" TEXT,
    "voidedAt" TIMESTAMP(3),
    "voidedById" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "fin_invoices_pkey" PRIMARY KEY ("id")
);

-- fin_invoice_items
CREATE TABLE "fin_invoice_items" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "invoiceId" TEXT NOT NULL,
    "feeStructureItemId" TEXT,
    "revenueAccountId" TEXT NOT NULL,
    "revenueAccountCode" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "category" "FinFeeCategory" NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "unitAmount" DECIMAL(12,2) NOT NULL,
    "subtotalAmount" DECIMAL(12,2) NOT NULL,
    "description" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "fin_invoice_items_pkey" PRIMARY KEY ("id")
);

-- fin_invoice_audit_logs
CREATE TABLE "fin_invoice_audit_logs" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "invoiceId" TEXT NOT NULL,
    "previousStatus" "FinInvoiceStatus",
    "newStatus" "FinInvoiceStatus" NOT NULL,
    "action" TEXT NOT NULL,
    "reason" TEXT,
    "metadata" JSONB,
    "performedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "fin_invoice_audit_logs_pkey" PRIMARY KEY ("id")
);

-- -------------------------------------------------------------
-- 3. Standard Indexes & Unique Keys
-- -------------------------------------------------------------

-- fin_billing_runs
CREATE UNIQUE INDEX "fin_billing_runs_tenantId_schoolId_id_key" ON "fin_billing_runs"("tenantId", "schoolId", "id");
CREATE UNIQUE INDEX "fin_billing_runs_schoolId_runNumber_key" ON "fin_billing_runs"("schoolId", "runNumber");
CREATE INDEX "fin_billing_runs_tenantId_schoolId_idx" ON "fin_billing_runs"("tenantId", "schoolId");
CREATE INDEX "fin_billing_runs_academicYearId_termId_idx" ON "fin_billing_runs"("academicYearId", "termId");
CREATE INDEX "fin_billing_runs_status_idx" ON "fin_billing_runs"("status");

-- fin_invoices
CREATE UNIQUE INDEX "fin_invoices_tenantId_schoolId_id_key" ON "fin_invoices"("tenantId", "schoolId", "id");
CREATE UNIQUE INDEX "fin_invoices_schoolId_invoiceNumber_key" ON "fin_invoices"("schoolId", "invoiceNumber");
CREATE INDEX "fin_invoices_tenantId_schoolId_idx" ON "fin_invoices"("tenantId", "schoolId");
CREATE INDEX "fin_invoices_studentId_academicYearId_termId_idx" ON "fin_invoices"("studentId", "academicYearId", "termId");
CREATE INDEX "fin_invoices_status_idx" ON "fin_invoices"("status");

-- fin_invoice_items
CREATE UNIQUE INDEX "fin_invoice_items_tenantId_schoolId_id_key" ON "fin_invoice_items"("tenantId", "schoolId", "id");
CREATE INDEX "fin_invoice_items_tenantId_schoolId_idx" ON "fin_invoice_items"("tenantId", "schoolId");
CREATE INDEX "fin_invoice_items_invoiceId_idx" ON "fin_invoice_items"("invoiceId");
CREATE INDEX "fin_invoice_items_revenueAccountId_idx" ON "fin_invoice_items"("revenueAccountId");

-- fin_invoice_audit_logs
CREATE UNIQUE INDEX "fin_invoice_audit_logs_tenantId_schoolId_id_key" ON "fin_invoice_audit_logs"("tenantId", "schoolId", "id");
CREATE INDEX "fin_invoice_audit_logs_tenantId_schoolId_idx" ON "fin_invoice_audit_logs"("tenantId", "schoolId");
CREATE INDEX "fin_invoice_audit_logs_invoiceId_idx" ON "fin_invoice_audit_logs"("invoiceId");

-- -------------------------------------------------------------
-- 4. Multi-Tenant Foreign Key Constraints
-- -------------------------------------------------------------

-- fin_billing_runs
ALTER TABLE "fin_billing_runs" ADD CONSTRAINT "fin_billing_runs_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "fin_billing_runs" ADD CONSTRAINT "fin_billing_runs_tenantId_schoolId_fkey" FOREIGN KEY ("tenantId", "schoolId") REFERENCES "schools"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "fin_billing_runs" ADD CONSTRAINT "fin_billing_runs_tenantId_schoolId_campusId_fkey" FOREIGN KEY ("tenantId", "schoolId", "campusId") REFERENCES "campuses"("tenantId", "schoolId", "id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "fin_billing_runs" ADD CONSTRAINT "fin_billing_runs_tenantId_schoolId_academicYearId_fkey" FOREIGN KEY ("tenantId", "schoolId", "academicYearId") REFERENCES "academic_years"("tenantId", "schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "fin_billing_runs" ADD CONSTRAINT "fin_billing_runs_tenantId_schoolId_termId_fkey" FOREIGN KEY ("tenantId", "schoolId", "termId") REFERENCES "academic_terms"("tenantId", "schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "fin_billing_runs" ADD CONSTRAINT "fin_billing_runs_tenantId_schoolId_feeStructureId_fkey" FOREIGN KEY ("tenantId", "schoolId", "feeStructureId") REFERENCES "fin_fee_structures"("tenantId", "schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- fin_invoices
ALTER TABLE "fin_invoices" ADD CONSTRAINT "fin_invoices_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "fin_invoices" ADD CONSTRAINT "fin_invoices_tenantId_schoolId_fkey" FOREIGN KEY ("tenantId", "schoolId") REFERENCES "schools"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "fin_invoices" ADD CONSTRAINT "fin_invoices_tenantId_schoolId_campusId_fkey" FOREIGN KEY ("tenantId", "schoolId", "campusId") REFERENCES "campuses"("tenantId", "schoolId", "id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "fin_invoices" ADD CONSTRAINT "fin_invoices_tenantId_schoolId_billingRunId_fkey" FOREIGN KEY ("tenantId", "schoolId", "billingRunId") REFERENCES "fin_billing_runs"("tenantId", "schoolId", "id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "fin_invoices" ADD CONSTRAINT "fin_invoices_tenantId_schoolId_studentId_fkey" FOREIGN KEY ("tenantId", "schoolId", "studentId") REFERENCES "students"("tenantId", "schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "fin_invoices" ADD CONSTRAINT "fin_invoices_tenantId_schoolId_academicYearId_fkey" FOREIGN KEY ("tenantId", "schoolId", "academicYearId") REFERENCES "academic_years"("tenantId", "schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "fin_invoices" ADD CONSTRAINT "fin_invoices_tenantId_schoolId_termId_fkey" FOREIGN KEY ("tenantId", "schoolId", "termId") REFERENCES "academic_terms"("tenantId", "schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "fin_invoices" ADD CONSTRAINT "fin_invoices_tenantId_schoolId_feeStructureId_fkey" FOREIGN KEY ("tenantId", "schoolId", "feeStructureId") REFERENCES "fin_fee_structures"("tenantId", "schoolId", "id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "fin_invoices" ADD CONSTRAINT "fin_invoices_tenantId_schoolId_journalEntryId_fkey" FOREIGN KEY ("tenantId", "schoolId", "journalEntryId") REFERENCES "fin_journal_entries"("tenantId", "schoolId", "id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "fin_invoices" ADD CONSTRAINT "fin_invoices_tenantId_schoolId_replacedInvoiceId_fkey" FOREIGN KEY ("tenantId", "schoolId", "replacedInvoiceId") REFERENCES "fin_invoices"("tenantId", "schoolId", "id") ON DELETE SET NULL ON UPDATE CASCADE;

-- fin_invoice_items
ALTER TABLE "fin_invoice_items" ADD CONSTRAINT "fin_invoice_items_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "fin_invoice_items" ADD CONSTRAINT "fin_invoice_items_tenantId_schoolId_fkey" FOREIGN KEY ("tenantId", "schoolId") REFERENCES "schools"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "fin_invoice_items" ADD CONSTRAINT "fin_invoice_items_tenantId_schoolId_invoiceId_fkey" FOREIGN KEY ("tenantId", "schoolId", "invoiceId") REFERENCES "fin_invoices"("tenantId", "schoolId", "id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "fin_invoice_items" ADD CONSTRAINT "fin_invoice_items_tenantId_schoolId_feeStructureItemId_fkey" FOREIGN KEY ("tenantId", "schoolId", "feeStructureItemId") REFERENCES "fin_fee_structure_items"("tenantId", "schoolId", "id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "fin_invoice_items" ADD CONSTRAINT "fin_invoice_items_tenantId_schoolId_revenueAccountId_fkey" FOREIGN KEY ("tenantId", "schoolId", "revenueAccountId") REFERENCES "fin_accounts"("tenantId", "schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- fin_invoice_audit_logs
ALTER TABLE "fin_invoice_audit_logs" ADD CONSTRAINT "fin_invoice_audit_logs_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "fin_invoice_audit_logs" ADD CONSTRAINT "fin_invoice_audit_logs_tenantId_schoolId_fkey" FOREIGN KEY ("tenantId", "schoolId") REFERENCES "schools"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "fin_invoice_audit_logs" ADD CONSTRAINT "fin_invoice_audit_logs_tenantId_schoolId_invoiceId_fkey" FOREIGN KEY ("tenantId", "schoolId", "invoiceId") REFERENCES "fin_invoices"("tenantId", "schoolId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- -------------------------------------------------------------
-- 5. Partial Unique Indexes
-- -------------------------------------------------------------

-- Single active catalog invoice per student, term, and fee structure
CREATE UNIQUE INDEX "fin_invoices_active_catalog_unique" 
ON "fin_invoices" ("schoolId", "studentId", "termId", "feeStructureId") 
WHERE "status" != 'VOIDED' AND "feeStructureId" IS NOT NULL;

-- Ad-hoc invoice client idempotency
CREATE UNIQUE INDEX "fin_invoices_school_idempotency_unique" 
ON "fin_invoices" ("schoolId", "idempotencyKey") 
WHERE "idempotencyKey" IS NOT NULL;

-- Concurrency-safe replacement uniqueness: at most one active replacement per voided invoice
CREATE UNIQUE INDEX "fin_invoices_active_replacement_unique" 
ON "fin_invoices" ("schoolId", "replacedInvoiceId") 
WHERE "status" != 'VOIDED' AND "replacedInvoiceId" IS NOT NULL;

-- Scope concurrency lock for active billing runs (non-null targetScopeId)
CREATE UNIQUE INDEX "fin_billing_runs_active_scope_unique" 
ON "fin_billing_runs" ("schoolId", "termId", "feeStructureId", "targetType", "targetScopeId") 
WHERE "status" IN ('PENDING', 'PROCESSING');

-- -------------------------------------------------------------
-- 6. Check Constraints
-- -------------------------------------------------------------

-- Balance arithmetic integrity
ALTER TABLE "fin_invoices" 
ADD CONSTRAINT "chk_fin_invoice_balance" 
CHECK ("balanceRemaining" = "totalAmount" - "paidAmount");

-- Non-negative monetary amounts and paid bound
ALTER TABLE "fin_invoices"
ADD CONSTRAINT "chk_fin_invoice_amounts_non_negative"
CHECK ("totalAmount" >= 0 AND "paidAmount" >= 0 AND "balanceRemaining" >= 0 AND "paidAmount" <= "totalAmount");

-- Line item subtotal arithmetic integrity
ALTER TABLE "fin_invoice_items" 
ADD CONSTRAINT "chk_fin_invoice_item_subtotal" 
CHECK ("subtotalAmount" = "unitAmount" * "quantity");

-- Prevent negative or zero quantities and negative rates
ALTER TABLE "fin_invoice_items" 
ADD CONSTRAINT "chk_fin_invoice_item_positive" 
CHECK ("quantity" > 0 AND "unitAmount" >= 0);

-- -------------------------------------------------------------
-- 7. Database Triggers & Safeguards
-- -------------------------------------------------------------

-- Trigger 1: Invoice Item Immutability once Issued or Voided
CREATE OR REPLACE FUNCTION enforce_invoice_item_immutability()
RETURNS TRIGGER AS $$
DECLARE
    inv_status "FinInvoiceStatus";
    target_invoice_id TEXT;
BEGIN
    IF (TG_OP = 'DELETE') THEN
        target_invoice_id := OLD."invoiceId";
    ELSE
        target_invoice_id := NEW."invoiceId";
    END IF;

    SELECT "status" INTO inv_status FROM "fin_invoices" WHERE "id" = target_invoice_id;
    IF inv_status IS NOT NULL AND inv_status != 'DRAFT' THEN
        RAISE EXCEPTION 'INVOICE_ITEM_IMMUTABLE: Cannot modify or delete items of an invoice in % status.', inv_status;
    END IF;

    IF (TG_OP = 'DELETE') THEN
        RETURN OLD;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_fin_invoice_item_immutability
BEFORE INSERT OR UPDATE OR DELETE ON "fin_invoice_items"
FOR EACH ROW
EXECUTE FUNCTION enforce_invoice_item_immutability();

-- Trigger 2: Authorized Voiding Rules & Reason Validation
CREATE OR REPLACE FUNCTION enforce_invoice_void_rules()
RETURNS TRIGGER AS $$
BEGIN
    IF (NEW."status" = 'VOIDED' AND OLD."status" != 'VOIDED') THEN
        IF (OLD."paidAmount" > 0) THEN
            RAISE EXCEPTION 'CANNOT_VOID_PAID_INVOICE_REQUIRES_CREDIT_NOTE: Invoice has recorded payments and cannot be voided.';
        END IF;
        IF (NEW."voidReason" IS NULL OR length(trim(NEW."voidReason")) < 10) THEN
            RAISE EXCEPTION 'VOID_REASON_REQUIRED: Voiding an invoice requires an authoritative reason of at least 10 characters.';
        END IF;
        IF (NEW."voidedAt" IS NULL) THEN
            NEW."voidedAt" := CURRENT_TIMESTAMP;
        END IF;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_fin_invoice_void_guard
BEFORE UPDATE ON "fin_invoices"
FOR EACH ROW
EXECUTE FUNCTION enforce_invoice_void_rules();
