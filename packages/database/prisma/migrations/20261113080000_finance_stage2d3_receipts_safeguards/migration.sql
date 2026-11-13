-- Migration: 20261113080000_finance_stage2d3_receipts_safeguards
-- Purpose: Add unique index on (schoolId, paymentId) and harden receipt trigger with confirmed status and amount ceiling checks.

-- 1. Unique index on (schoolId, paymentId) to prevent duplicate receipts per payment
CREATE UNIQUE INDEX IF NOT EXISTS "fin_payment_receipts_schoolId_paymentId_key" ON "fin_payment_receipts"("schoolId", "paymentId");

-- 2. Enhanced Receipt Safeguard Function
CREATE OR REPLACE FUNCTION fn_fin_payment_receipt_guard()
RETURNS TRIGGER AS $$
DECLARE
    v_payment RECORD;
BEGIN
    SELECT * INTO v_payment FROM "fin_payments" WHERE id = NEW."paymentId";
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Payment % not found.', NEW."paymentId";
    END IF;

    -- Safeguard 1: Payment must be CONFIRMED
    IF v_payment."settlementStatus" != 'CONFIRMED' THEN
        RAISE EXCEPTION 'RECEIPT_UNCONFIRMED_PAYMENT: Cannot issue receipt for payment % with settlement status %. Payment must be CONFIRMED.',
            NEW."paymentId", v_payment."settlementStatus";
    END IF;

    -- Safeguard 2: Multi-tenant & School isolation
    IF NEW."tenantId" != v_payment."tenantId" OR NEW."schoolId" != v_payment."schoolId" THEN
        RAISE EXCEPTION 'Tenant or School mismatch on payment receipt.';
    END IF;

    -- Safeguard 3: Campus isolation
    IF NEW."campusId" IS NOT NULL AND v_payment."campusId" IS NOT NULL AND NEW."campusId" != v_payment."campusId" THEN
        RAISE EXCEPTION 'Campus mismatch: Receipt campus % does not match payment campus %.',
            NEW."campusId", v_payment."campusId";
    END IF;

    -- Safeguard 4: Receipt totalAmount cannot exceed payment amount
    IF NEW."totalAmount" > v_payment."amount" THEN
        RAISE EXCEPTION 'RECEIPT_AMOUNT_EXCEEDS_PAYMENT: Receipt amount % cannot exceed payment amount %.',
            NEW."totalAmount", v_payment."amount";
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_fin_payment_receipt_guard ON "fin_payment_receipts";
CREATE TRIGGER trg_fin_payment_receipt_guard
BEFORE INSERT OR UPDATE ON "fin_payment_receipts"
FOR EACH ROW EXECUTE FUNCTION fn_fin_payment_receipt_guard();
