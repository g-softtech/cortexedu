# SCHOOLOS V2 — FINANCE STAGE 2, PHASE 2D.6
## PRODUCTION PROMOTION & DEPLOYMENT GUIDE: FAMILY WALLETS & PRE-PAID STORED-VALUE ACCOUNTS

**Document Version:** 1.0.0  
**Phase:** Finance Stage 2, Phase 2D.6  
**Status:** COMPLETED & VERIFIED IN STAGING (`schoolos_v2_test`)  
**Target Architecture:** Multi-Tenant PostgreSQL + NestJS Core API + Next.js Web  
**Chart of Accounts Entity:** Account `2050` — Family Wallet Stored-Value Liability  

---

## 1. EXECUTIVE SUMMARY & ARCHITECTURAL SCOPE

Phase 2D.6 implements a true stored-value financial subsystem for family/guardian accounts within SchoolOS v2. It replaces informal parent credits with an audited, double-entry, multi-ward wallet architecture.

### Key Financial & Engineering Invariants
1. **Explicit Account 2050 Liability:** Customer deposits are recognized strictly under General Ledger Account `2050` (`Family Wallet Stored-Value Liability`, Category: `LIABILITY`, Normal Balance: `CREDIT`). Account `2020` (`Unapplied Payments Clearing`) remains strictly isolated for unapplied overpayments.
2. **Multi-Ward Relational Resolution:** A single family wallet owned by a verified `Guardian` can settle fee obligations across multiple wards linked via `StudentGuardian` relational records within the same school. Cross-school or unrelated student fee payments are rejected with `403 Forbidden`.
3. **Database-Level Conservation & Integrity:**
   - Check constraint `chk_fin_family_wallet_balance`: `balance >= 0` (negative balances strictly blocked).
   - Check constraint `chk_fin_wallet_tx_amount`: `amount > 0` (zero/negative transactions blocked).
   - Check constraint `chk_fin_wallet_tx_balance`: `balanceAfter = balanceBefore +/- amount`.
   - Immutability trigger `trg_fin_wallet_transaction_guard`: completed wallet transactions can never be modified or deleted.
   - Lifecycle trigger `trg_fin_wallet_lifecycle_guard`: wallets with non-zero positive balances cannot be closed; wallets cannot be deleted.
4. **Automated Double-Entry GL Integration:**
   - **Standalone Cash Top-up:** Debit 1020 (Cash-in-Hand / Till), Credit 2050 (Family Wallet Stored-Value Liability).
   - **Standalone Bank Top-up:** Debit 1010 (School Operating Bank), Credit 2050 (Family Wallet Stored-Value Liability).
   - **Confirmed-Payment Reclassification (`paymentId` provided):** Debit 2020 (Unapplied Payments Clearing), Credit 2050 (Family Wallet Stored-Value Liability). Original receipt is already in 1010/1020; no second liquid asset debit is posted, avoiding double recognition.
   - **Invoice Settlement:** Debit 2050 (Family Wallet Stored-Value Liability), Credit 1200 (Accounts Receivable). Creates `FinPayment` with channel `WALLET`, updates invoice balance/status, issues `FinPaymentReceipt`.
   - **Cashout Withdrawal:** Debit 2050 (Family Wallet Stored-Value Liability), Credit 1020 (Cash) or 1010 (Bank).
   - **Wallet-Funded Invoice Refund:** Debit 1200 (Accounts Receivable), Credit 2050 (Family Wallet Stored-Value Liability), restoring wallet balance and invoice remaining balance.
5. **Subledger GL Control 7:** Automated audit ensures `SUM(active wallet balances) == Net Credit(GL Account 2050)` with $0.00 variance.

---

## 2. DATABASE MIGRATIONS (ORDERED & PREREQUISITE-CHECKED)

Three sequential PostgreSQL migrations must be applied to the target database in order:

### Migration 1: `20261114075000_add_wallet_payment_channel`
- **Purpose:** Adds `'WALLET'` to PostgreSQL enum `FinPaymentChannel`.
- **SQL File:** `packages/database/prisma/migrations/20261114075000_add_wallet_payment_channel/migration.sql`
- **Content:**
  ```sql
  ALTER TYPE "FinPaymentChannel" ADD VALUE 'WALLET';
  ```
- **Operational Requirement:** Must be applied and committed in its own standalone transaction before tables using the new value are created.

### Migration 2: `20261114080000_finance_stage2d6_family_wallets`
- **Purpose:** Creates `fin_family_wallets`, `fin_wallet_transactions`, enums, check constraints, indexes, foreign keys, and PostgreSQL triggers.
- **SQL File:** `packages/database/prisma/migrations/20261114080000_finance_stage2d6_family_wallets/migration.sql`
- **Key Tables:**
  - `fin_family_wallets` (`id`, `tenantId`, `schoolId`, `guardianId`, `walletNumber`, `status`, `balance`, `currency`, ...)
  - `fin_wallet_transactions` (`id`, `tenantId`, `schoolId`, `walletId`, `transactionNumber`, `type`, `direction`, `amount`, `balanceBefore`, `balanceAfter`, `channel`, `status`, `reference`, `idempotencyKey`, ...)
- **Triggers:**
  - `trg_fin_wallet_transaction_guard` on `fin_wallet_transactions` (BEFORE UPDATE OR DELETE)
  - `trg_fin_wallet_lifecycle_guard` on `fin_family_wallets` (BEFORE UPDATE OR DELETE)

### Migration 3: `20261114090000_finance_stage2d6_wallet_funded_payment_conservation`
- **Purpose:** Adds `walletFundedAmount` to `fin_payments`, backfills existing wallet-funded payment allocations, and establishes database-enforced 5-term payment conservation.
- **SQL File:** `packages/database/prisma/migrations/20261114090000_finance_stage2d6_wallet_funded_payment_conservation/migration.sql`
- **Key Schema & Integrity Changes:**
  - Adds column: `fin_payments.walletFundedAmount DECIMAL(12,2) DEFAULT 0 NOT NULL`
  - Re-establishes check constraint `chk_fin_payment_amounts`:
    $$\text{amount} > 0 \land \text{allocatedAmount} \ge 0 \land \text{unallocatedAmount} \ge 0 \land \text{refundedAmount} \ge 0 \land \text{walletFundedAmount} \ge 0 \land \text{allocatedAmount} + \text{unallocatedAmount} + \text{refundedAmount} + \text{walletFundedAmount} = \text{amount}$$
  - Re-establishes check constraint `chk_fin_payment_unconfirmed_zero_allocation`:
    Non-CONFIRMED payments must have `allocatedAmount = 0` and `walletFundedAmount = 0`.

---

## 3. PRE-PROMOTION ENVIRONMENT VERIFICATION

Run the following checks against the target production database prior to applying migrations:

```bash
# 1. Verify live target database identity
psql "$PROD_DATABASE_URL" -c "SELECT current_database(), current_user, version();"

# 2. Verify account 2050 does not collide with existing user-defined accounts
psql "$PROD_DATABASE_URL" -c "SELECT id, \"schoolId\", code, name FROM fin_accounts WHERE code = '2050';"

# 3. Check for any pending or broken migrations
pnpm --filter @schoolos/database prisma migrate status
```

---

## 4. PRODUCTION STEP-BY-STEP PROMOTION RUNBOOK

### Step 1: Database Migration Deployment
```bash
# Apply pending migrations
pnpm --filter @schoolos/database prisma migrate deploy

# Verify applied migrations
psql "$PROD_DATABASE_URL" -c "SELECT migration_name, finished_at FROM _prisma_migrations ORDER BY finished_at DESC LIMIT 5;"
```

### Step 2: System Chart of Accounts Seeding (Account 2050)
For each school in each tenant, ensure Account `2050` is provisioned:
- Code: `2050`
- Name: `Family Wallet Stored-Value Liability`
- Category: `LIABILITY`
- Normal Balance: `CREDIT`
- `isSystem`: `true`
- `isActive`: `true`

*(Note: The NestJS `WalletsService.ensureWalletLiabilityAccount()` automatically creates Account 2050 on demand if not present during the first wallet operation).*

### Step 3: Backend API Service Deployment
```bash
# 1. Install & build packages
pnpm --filter @schoolos/database build
pnpm --filter @schoolos/api build

# 2. Restart API server
pm2 reload schoolos-api --update-env
# or systemctl restart schoolos-api
```

Verify API health:
```bash
curl -f http://localhost:3005/api/v1/health
```

### Step 4: Web Application Frontend Deployment
```bash
# 1. Clean previous build artifacts
pnpm --filter @schoolos/web build

# 2. Reload Web production server
pm2 reload schoolos-web --update-env
# or systemctl restart schoolos-web
```

Verify Web status:
```bash
curl -I http://localhost:3002/dashboard/finance/wallets
```

---

## 5. POST-PROMOTION SMOKE & SANITY VERIFICATION

1. **RBAC Lockout Check:** Authenticate as a user with `TEACHER` role and verify `/dashboard/finance/wallets` renders `403 Forbidden` / `Access Restricted`.
2. **Wallet Creation:** Create a test family wallet for an eligible guardian via `POST /api/v1/finance/wallets`.
3. **Cash/Bank Top-Up:** Deposit ₦10,000 via `POST /api/v1/finance/wallets/:id/top-up`. Verify:
   - Wallet balance reflects ₦10,000.00.
   - Transaction `WTX-...` created with direction `CREDIT`.
   - GL Journal posted with Debit 1020 (Cash) or Debit 1010 (Bank) / Credit 2050.
4. **Subledger Audit Check:** Query `GET /api/v1/finance/reports/subledger-audit?schoolId=...` and verify `CTRL_07_FAMILY_WALLET_LIABILITY` reports status `MATCHED` with `$0.00` variance.

---

## 6. ROLLBACK CONTINGENCY PLAN

If promotion must be rolled back:
1. **Application Rollback:** Revert API and Web application builds to Phase 2D.5 checkpoints (`b003bd3085234ad7a93f9056eb15054976e4542e`).
2. **Database Rollback:** If no wallet transactions have been processed:
   ```sql
   DROP TABLE IF EXISTS "fin_wallet_transactions" CASCADE;
   DROP TABLE IF EXISTS "fin_family_wallets" CASCADE;
   DROP TYPE IF EXISTS "FinWalletStatus";
   DROP TYPE IF EXISTS "FinWalletTransactionType";
   DROP TYPE IF EXISTS "FinWalletTransactionDirection";
   DROP TYPE IF EXISTS "FinWalletTransactionStatus";
   ```
   Mark migrations as rolled back in `_prisma_migrations`.

