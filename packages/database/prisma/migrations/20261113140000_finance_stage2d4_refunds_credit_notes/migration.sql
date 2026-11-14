-- Migration: 20261113140000_finance_stage2d4_refunds_credit_notes
-- Additive audit columns and kernel safeguards for Refunds & Credit Notes

-- 1. Additive columns for fin_refunds
ALTER TABLE "fin_refunds" ADD COLUMN IF NOT EXISTS "disbursementChannel" TEXT;
ALTER TABLE "fin_refunds" ADD COLUMN IF NOT EXISTS "rejectionReason" TEXT;

-- 2. Additive columns for fin_credit_notes
ALTER TABLE "fin_credit_notes" ADD COLUMN IF NOT EXISTS "voidedById" TEXT;
ALTER TABLE "fin_credit_notes" ADD COLUMN IF NOT EXISTS "voidedAt" TIMESTAMP(3);
ALTER TABLE "fin_credit_notes" ADD COLUMN IF NOT EXISTS "voidReason" TEXT;

-- 3. Adjust Payment Allocation check constraint and trigger to allow zero and reduction when refunded
ALTER TABLE "fin_payment_allocations" DROP CONSTRAINT IF EXISTS "chk_fin_payment_allocation_amount";
ALTER TABLE "fin_payment_allocations" ADD CONSTRAINT "chk_fin_payment_allocation_amount" CHECK ("allocatedAmount" >= 0);

CREATE OR REPLACE FUNCTION fn_fin_payment_allocation_guard()
RETURNS TRIGGER AS $$
DECLARE
    v_payment RECORD;
    v_invoice RECORD;
    v_total_allocated DECIMAL(12,2);
BEGIN
    -- Amount must be non-negative (can be 0 after full refund)
    IF NEW."allocatedAmount" < 0 THEN
        RAISE EXCEPTION 'Allocation amount cannot be negative (id: %, amount: %).',
            NEW.id, NEW."allocatedAmount";
    END IF;

    -- Concurrency safety: Lock payment row
    SELECT * INTO v_payment FROM "fin_payments" WHERE id = NEW."paymentId" FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Payment % not found.', NEW."paymentId";
    END IF;

    -- Ensure payment is CONFIRMED
    IF v_payment."settlementStatus" != 'CONFIRMED' THEN
        RAISE EXCEPTION 'Cannot allocate payment (id: %) with settlementStatus %. Only CONFIRMED payments can be allocated to invoices.',
            NEW."paymentId", v_payment."settlementStatus";
    END IF;

    -- Concurrency safety: Lock invoice row
    SELECT * INTO v_invoice FROM "fin_invoices" WHERE id = NEW."invoiceId" FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Invoice % not found.', NEW."invoiceId";
    END IF;

    -- Tenant & School isolation check
    IF NEW."tenantId" != v_payment."tenantId" OR NEW."schoolId" != v_payment."schoolId" OR
       NEW."tenantId" != v_invoice."tenantId" OR NEW."schoolId" != v_invoice."schoolId" THEN
        RAISE EXCEPTION 'Tenant or School mismatch across payment and invoice allocation.';
    END IF;

    -- Campus isolation check (if both payment and invoice are campus-scoped)
    IF v_payment."campusId" IS NOT NULL AND v_invoice."campusId" IS NOT NULL AND v_payment."campusId" != v_invoice."campusId" THEN
        RAISE EXCEPTION 'Campus mismatch: Cannot allocate payment from campus % to invoice from campus %.',
            v_payment."campusId", v_invoice."campusId";
    END IF;

    -- Student matching invariant (single-student in Phase 2D)
    IF v_invoice."studentId" != v_payment."studentId" THEN
        RAISE EXCEPTION 'Cross-student payment allocation is prohibited (payment student: %, invoice student: %).',
            v_payment."studentId", v_invoice."studentId";
    END IF;

    -- Allocation cannot exceed invoice remaining balance on INSERT, or increase cannot exceed remaining balance on UPDATE
    IF TG_OP = 'INSERT' AND NEW."allocatedAmount" > v_invoice."balanceRemaining" THEN
        RAISE EXCEPTION 'Allocation amount (%) cannot exceed invoice remaining balance (%).',
            NEW."allocatedAmount", v_invoice."balanceRemaining";
    END IF;
    IF TG_OP = 'UPDATE' AND NEW."allocatedAmount" > OLD."allocatedAmount" AND (NEW."allocatedAmount" - OLD."allocatedAmount") > v_invoice."balanceRemaining" THEN
        RAISE EXCEPTION 'Allocation increase (%) cannot exceed invoice remaining balance (%).',
            (NEW."allocatedAmount" - OLD."allocatedAmount"), v_invoice."balanceRemaining";
    END IF;

    -- Allocation ceiling against payment net available funds (amount - refundedAmount)
    SELECT COALESCE(SUM("allocatedAmount"), 0) INTO v_total_allocated
    FROM "fin_payment_allocations"
    WHERE "paymentId" = NEW."paymentId" AND id != NEW.id;

    IF (v_total_allocated + NEW."allocatedAmount") > (v_payment."amount" - v_payment."refundedAmount") THEN
        RAISE EXCEPTION 'Total allocated amounts (%) would exceed payment unrefunded total amount (%).',
            (v_total_allocated + NEW."allocatedAmount"), (v_payment."amount" - v_payment."refundedAmount");
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_fin_payment_allocation_guard ON "fin_payment_allocations";
CREATE TRIGGER trg_fin_payment_allocation_guard
BEFORE INSERT OR UPDATE ON "fin_payment_allocations"
FOR EACH ROW EXECUTE FUNCTION fn_fin_payment_allocation_guard();

-- 4. Preserve and ensure hardened Refund Guard Trigger Function
CREATE OR REPLACE FUNCTION fn_fin_refund_guard()
RETURNS TRIGGER AS $$
DECLARE
    v_payment RECORD;
    v_invoice RECORD;
    v_total_refunded DECIMAL(12,2);
    v_allocated_to_inv DECIMAL(12,2);
    v_inv_refunded DECIMAL(12,2);
BEGIN
    -- Amount must be strictly positive
    IF NEW."amount" <= 0 THEN
        RAISE EXCEPTION 'REFUND_INVALID_AMOUNT: Refund amount must be greater than zero.';
    END IF;

    -- Concurrency safety: Lock payment row
    SELECT * INTO v_payment FROM "fin_payments" WHERE id = NEW."paymentId" FOR UPDATE;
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

    -- Campus isolation on refund vs payment
    IF NEW."campusId" IS NOT NULL AND v_payment."campusId" IS NOT NULL AND NEW."campusId" != v_payment."campusId" THEN
        RAISE EXCEPTION 'Campus mismatch: Refund campus % does not match payment campus %.',
            NEW."campusId", v_payment."campusId";
    END IF;

    -- If invoice specified, validate relationship, campus, and allocation traceability
    IF NEW."invoiceId" IS NOT NULL THEN
        SELECT * INTO v_invoice FROM "fin_invoices" WHERE id = NEW."invoiceId" FOR UPDATE;
        IF NOT FOUND THEN
            RAISE EXCEPTION 'Invoice % not found.', NEW."invoiceId";
        END IF;

        IF v_invoice."tenantId" != NEW."tenantId" OR v_invoice."schoolId" != NEW."schoolId" OR v_invoice."studentId" != v_payment."studentId" THEN
            RAISE EXCEPTION 'Invoice tenant, school, or student does not match payment on refund record.';
        END IF;

        IF NEW."campusId" IS NOT NULL AND v_invoice."campusId" IS NOT NULL AND NEW."campusId" != v_invoice."campusId" THEN
            RAISE EXCEPTION 'Campus mismatch: Refund campus % does not match invoice campus %.',
                NEW."campusId", v_invoice."campusId";
        END IF;

        IF v_invoice."campusId" IS NOT NULL AND v_payment."campusId" IS NOT NULL AND v_invoice."campusId" != v_payment."campusId" THEN
            RAISE EXCEPTION 'Campus mismatch: Invoice campus % does not match payment campus %.',
                v_invoice."campusId", v_payment."campusId";
        END IF;

        -- Check that payment was actually allocated to this invoice (at insert or request time)
        IF TG_OP = 'INSERT' THEN
            SELECT COALESCE(SUM("allocatedAmount"), 0) INTO v_allocated_to_inv
            FROM "fin_payment_allocations"
            WHERE "paymentId" = NEW."paymentId" AND "invoiceId" = NEW."invoiceId";

            IF v_allocated_to_inv = 0 THEN
                RAISE EXCEPTION 'Cannot refund against invoice %: Payment % has zero allocation to this invoice.',
                    NEW."invoiceId", NEW."paymentId";
            END IF;
        END IF;

        -- Check that active pending/approved refunds on this invoice don't exceed remaining allocation
        IF NEW."status" IN ('REQUESTED', 'APPROVED') THEN
            SELECT COALESCE(SUM("allocatedAmount"), 0) INTO v_allocated_to_inv
            FROM "fin_payment_allocations"
            WHERE "paymentId" = NEW."paymentId" AND "invoiceId" = NEW."invoiceId";

            SELECT COALESCE(SUM("amount"), 0) INTO v_inv_refunded
            FROM "fin_refunds"
            WHERE "paymentId" = NEW."paymentId" AND "invoiceId" = NEW."invoiceId" AND id != NEW.id AND "status" IN ('REQUESTED', 'APPROVED');

            IF (v_inv_refunded + NEW."amount") > v_allocated_to_inv THEN
                RAISE EXCEPTION 'Cumulative active refunds on invoice (%) would exceed remaining allocated amount from this payment (%).',
                    (v_inv_refunded + NEW."amount"), v_allocated_to_inv;
            END IF;
        END IF;
    END IF;

    -- Cumulative active refund amount check against unrefunded payment funds
    IF NEW."status" IN ('REQUESTED', 'APPROVED') THEN
        SELECT COALESCE(SUM("amount"), 0) INTO v_total_refunded
        FROM "fin_refunds"
        WHERE "paymentId" = NEW."paymentId" AND id != NEW.id AND "status" IN ('REQUESTED', 'APPROVED');

        IF (v_total_refunded + NEW."amount") > (v_payment."amount" - v_payment."refundedAmount") THEN
            RAISE EXCEPTION 'Total active refund amounts (%) would exceed payment unrefunded total amount (%).',
                (v_total_refunded + NEW."amount"), (v_payment."amount" - v_payment."refundedAmount");
        END IF;
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_fin_refund_guard ON "fin_refunds";
CREATE TRIGGER trg_fin_refund_guard
BEFORE INSERT OR UPDATE ON "fin_refunds"
FOR EACH ROW EXECUTE FUNCTION fn_fin_refund_guard();

-- 4. Preserve and ensure hardened Credit Note Guard Trigger Function
CREATE OR REPLACE FUNCTION fn_fin_credit_note_guard()
RETURNS TRIGGER AS $$
DECLARE
    v_invoice RECORD;
    v_total_credits DECIMAL(12,2);
BEGIN
    -- Amount must be strictly positive
    IF NEW."amount" <= 0 THEN
        RAISE EXCEPTION 'CREDIT_NOTE_INVALID_AMOUNT: Credit note amount must be greater than zero.';
    END IF;

    -- Concurrency safety: Lock invoice row
    SELECT * INTO v_invoice FROM "fin_invoices" WHERE id = NEW."invoiceId" FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Invoice % not found.', NEW."invoiceId";
    END IF;

    -- Tenant, School and Student match
    IF NEW."tenantId" != v_invoice."tenantId" OR NEW."schoolId" != v_invoice."schoolId" OR NEW."studentId" != v_invoice."studentId" THEN
        RAISE EXCEPTION 'Credit note tenant, school or student does not match target invoice.';
    END IF;

    -- Campus isolation check
    IF NEW."campusId" IS NOT NULL AND v_invoice."campusId" IS NOT NULL AND NEW."campusId" != v_invoice."campusId" THEN
        RAISE EXCEPTION 'Campus mismatch: Credit note campus % does not match invoice campus %.',
            NEW."campusId", v_invoice."campusId";
    END IF;

    -- Check cumulative credit notes do not exceed invoice total
    IF NEW."status" != 'VOIDED' THEN
        SELECT COALESCE(SUM("amount"), 0) INTO v_total_credits
        FROM "fin_credit_notes"
        WHERE "invoiceId" = NEW."invoiceId" AND id != NEW.id AND "status" != 'VOIDED';

        IF (v_total_credits + NEW."amount") > v_invoice."totalAmount" THEN
            RAISE EXCEPTION 'Cumulative credit notes (%) would exceed invoice total amount (%).',
                (v_total_credits + NEW."amount"), v_invoice."totalAmount";
        END IF;
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_fin_credit_note_guard ON "fin_credit_notes";
CREATE TRIGGER trg_fin_credit_note_guard
BEFORE INSERT OR UPDATE ON "fin_credit_notes"
FOR EACH ROW EXECUTE FUNCTION fn_fin_credit_note_guard();
