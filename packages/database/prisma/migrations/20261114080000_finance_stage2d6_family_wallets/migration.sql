-- =====================================================================
-- SchoolOS v2 — Finance Stage 2 Phase 2D.6 Migration
-- Family Wallets & Pre-Paid Stored-Value Accounts Subsystem
-- =====================================================================

-- 1. Enum Extensions and Creations
DO $$ BEGIN
    CREATE TYPE "FinWalletStatus" AS ENUM ('ACTIVE', 'SUSPENDED', 'CLOSED');
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
    CREATE TYPE "FinWalletTransactionType" AS ENUM (
        'CREDIT_TOPUP',
        'DEBIT_INVOICE_PAYMENT',
        'DEBIT_WITHDRAWAL',
        'CREDIT_INVOICE_REFUND',
        'REVERSAL',
        'ADMIN_ADJUSTMENT'
    );
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
    CREATE TYPE "FinWalletTransactionDirection" AS ENUM ('CREDIT', 'DEBIT');
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
    CREATE TYPE "FinWalletTransactionStatus" AS ENUM (
        'COMPLETED',
        'PENDING_CONFIRMATION',
        'FAILED',
        'CANCELLED'
    );
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

-- 2. Tables Creation

CREATE TABLE IF NOT EXISTS "fin_family_wallets" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "guardianId" TEXT NOT NULL,
    "walletNumber" TEXT NOT NULL,
    "status" "FinWalletStatus" NOT NULL DEFAULT 'ACTIVE',
    "currency" TEXT NOT NULL DEFAULT 'NGN',
    "balance" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "fin_family_wallets_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "fin_wallet_transactions" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "walletId" TEXT NOT NULL,
    "transactionNumber" TEXT NOT NULL,
    "type" "FinWalletTransactionType" NOT NULL,
    "direction" "FinWalletTransactionDirection" NOT NULL,
    "status" "FinWalletTransactionStatus" NOT NULL DEFAULT 'COMPLETED',
    "amount" DECIMAL(12,2) NOT NULL,
    "balanceBefore" DECIMAL(12,2) NOT NULL,
    "balanceAfter" DECIMAL(12,2) NOT NULL,
    "channel" "FinPaymentChannel" NOT NULL DEFAULT 'WALLET',
    "reference" TEXT,
    "idempotencyKey" TEXT,
    "paymentId" TEXT,
    "invoiceId" TEXT,
    "studentId" TEXT,
    "refundId" TEXT,
    "journalEntryId" TEXT,
    "reversalOfTransactionId" TEXT,
    "notes" TEXT,
    "initiatedById" TEXT NOT NULL,
    "verifiedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "fin_wallet_transactions_pkey" PRIMARY KEY ("id")
);

-- 3. Unique Indexes and Lookup Indexes

-- fin_family_wallets
CREATE UNIQUE INDEX IF NOT EXISTS "fin_family_wallets_tenantId_schoolId_id_key" ON "fin_family_wallets"("tenantId", "schoolId", "id");
CREATE UNIQUE INDEX IF NOT EXISTS "fin_family_wallets_schoolId_guardianId_key" ON "fin_family_wallets"("schoolId", "guardianId");
CREATE UNIQUE INDEX IF NOT EXISTS "fin_family_wallets_schoolId_walletNumber_key" ON "fin_family_wallets"("schoolId", "walletNumber");
CREATE INDEX IF NOT EXISTS "fin_family_wallets_tenantId_schoolId_idx" ON "fin_family_wallets"("tenantId", "schoolId");
CREATE INDEX IF NOT EXISTS "fin_family_wallets_guardianId_idx" ON "fin_family_wallets"("guardianId");
CREATE INDEX IF NOT EXISTS "fin_family_wallets_status_idx" ON "fin_family_wallets"("status");

-- fin_wallet_transactions
CREATE UNIQUE INDEX IF NOT EXISTS "fin_wallet_transactions_tenantId_schoolId_id_key" ON "fin_wallet_transactions"("tenantId", "schoolId", "id");
CREATE UNIQUE INDEX IF NOT EXISTS "fin_wallet_transactions_schoolId_transactionNumber_key" ON "fin_wallet_transactions"("schoolId", "transactionNumber");
CREATE UNIQUE INDEX IF NOT EXISTS "fin_wallet_transactions_schoolId_idempotencyKey_key" ON "fin_wallet_transactions"("schoolId", "idempotencyKey") WHERE "idempotencyKey" IS NOT NULL;
CREATE INDEX IF NOT EXISTS "fin_wallet_transactions_tenantId_schoolId_idx" ON "fin_wallet_transactions"("tenantId", "schoolId");
CREATE INDEX IF NOT EXISTS "fin_wallet_transactions_walletId_idx" ON "fin_wallet_transactions"("walletId");
CREATE INDEX IF NOT EXISTS "fin_wallet_transactions_type_idx" ON "fin_wallet_transactions"("type");
CREATE INDEX IF NOT EXISTS "fin_wallet_transactions_status_idx" ON "fin_wallet_transactions"("status");
CREATE INDEX IF NOT EXISTS "fin_wallet_transactions_paymentId_idx" ON "fin_wallet_transactions"("paymentId");
CREATE INDEX IF NOT EXISTS "fin_wallet_transactions_invoiceId_idx" ON "fin_wallet_transactions"("invoiceId");
CREATE INDEX IF NOT EXISTS "fin_wallet_transactions_studentId_idx" ON "fin_wallet_transactions"("studentId");
CREATE INDEX IF NOT EXISTS "fin_wallet_transactions_createdAt_idx" ON "fin_wallet_transactions"("createdAt");

-- 4. Foreign Key Constraints

-- fin_family_wallets FKs
ALTER TABLE "fin_family_wallets"
    DROP CONSTRAINT IF EXISTS "fin_family_wallets_tenantId_fkey",
    ADD CONSTRAINT "fin_family_wallets_tenantId_fkey"
    FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "fin_family_wallets"
    DROP CONSTRAINT IF EXISTS "fin_family_wallets_tenantId_schoolId_fkey",
    ADD CONSTRAINT "fin_family_wallets_tenantId_schoolId_fkey"
    FOREIGN KEY ("tenantId", "schoolId") REFERENCES "schools"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "fin_family_wallets"
    DROP CONSTRAINT IF EXISTS "fin_family_wallets_guardianId_fkey",
    ADD CONSTRAINT "fin_family_wallets_guardianId_fkey"
    FOREIGN KEY ("guardianId") REFERENCES "guardians"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "fin_family_wallets"
    DROP CONSTRAINT IF EXISTS "fin_family_wallets_createdById_fkey",
    ADD CONSTRAINT "fin_family_wallets_createdById_fkey"
    FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- fin_wallet_transactions FKs
ALTER TABLE "fin_wallet_transactions"
    DROP CONSTRAINT IF EXISTS "fin_wallet_transactions_tenantId_fkey",
    ADD CONSTRAINT "fin_wallet_transactions_tenantId_fkey"
    FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "fin_wallet_transactions"
    DROP CONSTRAINT IF EXISTS "fin_wallet_transactions_tenantId_schoolId_fkey",
    ADD CONSTRAINT "fin_wallet_transactions_tenantId_schoolId_fkey"
    FOREIGN KEY ("tenantId", "schoolId") REFERENCES "schools"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "fin_wallet_transactions"
    DROP CONSTRAINT IF EXISTS "fin_wallet_transactions_tenantId_schoolId_walletId_fkey",
    ADD CONSTRAINT "fin_wallet_transactions_tenantId_schoolId_walletId_fkey"
    FOREIGN KEY ("tenantId", "schoolId", "walletId") REFERENCES "fin_family_wallets"("tenantId", "schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "fin_wallet_transactions"
    DROP CONSTRAINT IF EXISTS "fin_wallet_transactions_tenantId_schoolId_paymentId_fkey",
    ADD CONSTRAINT "fin_wallet_transactions_tenantId_schoolId_paymentId_fkey"
    FOREIGN KEY ("tenantId", "schoolId", "paymentId") REFERENCES "fin_payments"("tenantId", "schoolId", "id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "fin_wallet_transactions"
    DROP CONSTRAINT IF EXISTS "fin_wallet_transactions_tenantId_schoolId_invoiceId_fkey",
    ADD CONSTRAINT "fin_wallet_transactions_tenantId_schoolId_invoiceId_fkey"
    FOREIGN KEY ("tenantId", "schoolId", "invoiceId") REFERENCES "fin_invoices"("tenantId", "schoolId", "id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "fin_wallet_transactions"
    DROP CONSTRAINT IF EXISTS "fin_wallet_transactions_tenantId_schoolId_studentId_fkey",
    ADD CONSTRAINT "fin_wallet_transactions_tenantId_schoolId_studentId_fkey"
    FOREIGN KEY ("tenantId", "schoolId", "studentId") REFERENCES "students"("tenantId", "schoolId", "id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "fin_wallet_transactions"
    DROP CONSTRAINT IF EXISTS "fin_wallet_transactions_tenantId_schoolId_refundId_fkey",
    ADD CONSTRAINT "fin_wallet_transactions_tenantId_schoolId_refundId_fkey"
    FOREIGN KEY ("tenantId", "schoolId", "refundId") REFERENCES "fin_refunds"("tenantId", "schoolId", "id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "fin_wallet_transactions"
    DROP CONSTRAINT IF EXISTS "fin_wallet_transactions_tenantId_schoolId_journalEntryId_fkey",
    ADD CONSTRAINT "fin_wallet_transactions_tenantId_schoolId_journalEntryId_fkey"
    FOREIGN KEY ("tenantId", "schoolId", "journalEntryId") REFERENCES "fin_journal_entries"("tenantId", "schoolId", "id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "fin_wallet_transactions"
    DROP CONSTRAINT IF EXISTS "fin_wallet_transactions_initiatedById_fkey",
    ADD CONSTRAINT "fin_wallet_transactions_initiatedById_fkey"
    FOREIGN KEY ("initiatedById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "fin_wallet_transactions"
    DROP CONSTRAINT IF EXISTS "fin_wallet_transactions_verifiedById_fkey",
    ADD CONSTRAINT "fin_wallet_transactions_verifiedById_fkey"
    FOREIGN KEY ("verifiedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "fin_wallet_transactions"
    DROP CONSTRAINT IF EXISTS "fin_wallet_transactions_reversalOfTransactionId_fkey",
    ADD CONSTRAINT "fin_wallet_transactions_reversalOfTransactionId_fkey"
    FOREIGN KEY ("reversalOfTransactionId") REFERENCES "fin_wallet_transactions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- 5. Database Check Constraints

ALTER TABLE "fin_family_wallets"
    DROP CONSTRAINT IF EXISTS "chk_fin_family_wallet_balance",
    ADD CONSTRAINT "chk_fin_family_wallet_balance"
    CHECK ("balance" >= 0);

ALTER TABLE "fin_wallet_transactions"
    DROP CONSTRAINT IF EXISTS "chk_fin_wallet_tx_amount",
    ADD CONSTRAINT "chk_fin_wallet_tx_amount"
    CHECK ("amount" > 0);

ALTER TABLE "fin_wallet_transactions"
    DROP CONSTRAINT IF EXISTS "chk_fin_wallet_tx_balance",
    ADD CONSTRAINT "chk_fin_wallet_tx_balance"
    CHECK (
        ("direction" = 'CREDIT' AND "balanceAfter" = "balanceBefore" + "amount") OR
        ("direction" = 'DEBIT' AND "balanceAfter" = "balanceBefore" - "amount")
    );

-- 6. PostgreSQL Financial Safeguard Triggers

-- A. Immutable Completed Transactions Guard
CREATE OR REPLACE FUNCTION fn_fin_wallet_transaction_guard()
RETURNS TRIGGER AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        RAISE EXCEPTION 'CRITICAL INTEGRITY VIOLATION: Wallet transactions are immutable financial records and cannot be deleted.';
    END IF;

    IF TG_OP = 'UPDATE' THEN
        IF OLD."status" = 'COMPLETED' AND (
            OLD."amount" <> NEW."amount" OR
            OLD."direction" <> NEW."direction" OR
            OLD."walletId" <> NEW."walletId" OR
            OLD."balanceBefore" <> NEW."balanceBefore" OR
            OLD."balanceAfter" <> NEW."balanceAfter" OR
            OLD."tenantId" <> NEW."tenantId" OR
            OLD."schoolId" <> NEW."schoolId"
        ) THEN
            RAISE EXCEPTION 'CRITICAL INTEGRITY VIOLATION: Core financial facts of completed wallet transactions are immutable.';
        END IF;
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_fin_wallet_transaction_guard ON "fin_wallet_transactions";
CREATE TRIGGER trg_fin_wallet_transaction_guard
BEFORE UPDATE OR DELETE ON "fin_wallet_transactions"
FOR EACH ROW EXECUTE FUNCTION fn_fin_wallet_transaction_guard();

-- B. Wallet Deletion and Closure Safeguard
CREATE OR REPLACE FUNCTION fn_fin_wallet_lifecycle_guard()
RETURNS TRIGGER AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        RAISE EXCEPTION 'CRITICAL INTEGRITY VIOLATION: Family wallets cannot be deleted to preserve audit trails.';
    END IF;

    IF TG_OP = 'UPDATE' THEN
        IF NEW."status" = 'CLOSED' AND NEW."balance" > 0 THEN
            RAISE EXCEPTION 'CRITICAL INTEGRITY VIOLATION: Wallet cannot be closed while retaining an active stored-value balance (balance: %).', NEW."balance";
        END IF;
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_fin_wallet_lifecycle_guard ON "fin_family_wallets";
CREATE TRIGGER trg_fin_wallet_lifecycle_guard
BEFORE UPDATE OR DELETE ON "fin_family_wallets"
FOR EACH ROW EXECUTE FUNCTION fn_fin_wallet_lifecycle_guard();
