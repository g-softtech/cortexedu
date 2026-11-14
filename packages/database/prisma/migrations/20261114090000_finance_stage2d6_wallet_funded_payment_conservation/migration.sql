-- ==============================================================================
-- SCHOOLOS v2 — FINANCE STAGE 2 PHASE 2D.6
-- Migration: 20261114090000_finance_stage2d6_wallet_funded_payment_conservation
-- Scope: Dedicated walletFundedAmount Column & Hardened Payment Conservation Invariant
-- ==============================================================================

-- 1. Drop old constraint first so backfill update does not violate it
ALTER TABLE "fin_payments" DROP CONSTRAINT IF EXISTS "chk_fin_payment_amounts";
ALTER TABLE "fin_payments" DROP CONSTRAINT IF EXISTS "chk_fin_payment_unconfirmed_zero_allocation";

-- 2. Add walletFundedAmount column to fin_payments
ALTER TABLE "fin_payments"
    ADD COLUMN IF NOT EXISTS "walletFundedAmount" DECIMAL(12, 2) NOT NULL DEFAULT 0.00;

-- 3. Backfill existing wallet top-up fundings into fin_payments.walletFundedAmount
UPDATE "fin_payments" p
SET
    "walletFundedAmount" = sub.total_funded,
    "unallocatedAmount" = GREATEST(0, p."unallocatedAmount" - sub.total_funded)
FROM (
    SELECT "paymentId", SUM("amount") as total_funded
    FROM "fin_wallet_transactions"
    WHERE "paymentId" IS NOT NULL AND "type" = 'CREDIT_TOPUP'
    GROUP BY "paymentId"
) sub
WHERE p.id = sub."paymentId";

-- 4. Replace payment amounts check constraint with complete five-term conservation
ALTER TABLE "fin_payments"
    ADD CONSTRAINT "chk_fin_payment_amounts"
    CHECK (
        "amount" > 0 AND
        "allocatedAmount" >= 0 AND
        "unallocatedAmount" >= 0 AND
        "refundedAmount" >= 0 AND
        "walletFundedAmount" >= 0 AND
        "allocatedAmount" + "unallocatedAmount" + "refundedAmount" + "walletFundedAmount" = "amount" AND
        "refundedAmount" <= "amount" AND
        "walletFundedAmount" <= "amount"
    );

-- 5. Harden unconfirmed payment check constraint: unconfirmed payments cannot fund allocations OR wallets
ALTER TABLE "fin_payments"
    ADD CONSTRAINT "chk_fin_payment_unconfirmed_zero_allocation"
    CHECK (
        ("settlementStatus" = 'CONFIRMED'::"FinPaymentSettlementStatus") OR
        ("allocatedAmount" = 0 AND "walletFundedAmount" = 0)
    );
