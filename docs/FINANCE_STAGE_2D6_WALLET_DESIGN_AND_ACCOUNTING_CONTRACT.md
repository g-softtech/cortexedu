# SchoolOS v2 — Finance Vertical Stage 2 Phase 2D.6
## Family Wallets & Pre-Paid Stored-Value Accounts: Authoritative Design & Accounting Contract

**Status:** APPROVED ARCHITECTURAL DESIGN (Stage A)  
**Target Monorepo:** `apps/api`, `apps/web`, `packages/database`  
**Target Database:** `schoolos_v2_test` (local PostgreSQL 16.15)  
**Frozen Database:** `schoolos_v2_dev` (strictly preserved at 21 tables)  
**Date:** 14 November 2026

---

### 1. Architectural Foundations & Non-Negotiable Boundaries

1. **Stored-Value Liability Distinction:**
   - Wallet balances represent customer advance deposits held in trust by the institution.
   - Wallet balances are **Stored-Value Liabilities**, NOT unapplied invoice overpayments.
   - **Account 2020 (`Unapplied Payments Clearing`) MUST NOT be repurposed as a wallet account.**
   - A new canonical Chart of Accounts entity is established: **Account `2050` — Family Wallet Stored-Value Liability** (Category: `LIABILITY`, Normal Balance: `CREDIT`).
   - An invoice overpayment does not automatically become a wallet balance. A refund does not silently become a wallet credit. Every balance movement requires an explicit, authorized financial transaction.

2. **Multi-Tenant & School Isolation:**
   - Every wallet and wallet transaction is strictly scoped by `tenantId` and `schoolId`.
   - Cross-tenant and cross-school wallet operations are prohibited at both database engine and API service layers.

3. **Concurrency & Financial Invariants:**
   - All balance mutations must execute inside a database transaction (`db.$transaction`).
   - Every mutation acquires an exclusive row lock (`FOR UPDATE`) on the target wallet row.
   - Negative balances are strictly prohibited at the database engine level via PostgreSQL `CHECK ("balance" >= 0)`.
   - Every transaction records immutable `balanceBefore` and `balanceAfter` figures satisfying:
     $$\text{balanceAfter} = \text{balanceBefore} + (\text{direction} == \text{'CREDIT'} \ ? \ \text{amount} : -\text{amount})$$

4. **Idempotency Protection:**
   - Every top-up and debit operation accepts an optional `idempotencyKey`, uniquely indexed per school.
   - Replaying a request returns the original record without duplicate debits or double top-ups.

---

### 2. Wallet Ownership & Wards Relational Model

```mermaid
erDiagram
    TENANT ||--o{ GUARDIAN : "has"
    GUARDIAN ||--o{ STUDENT_GUARDIAN : "links to"
    STUDENT ||--o{ STUDENT_GUARDIAN : "has"
    GUARDIAN ||--o{ FIN_FAMILY_WALLET : "owns"
    SCHOOL ||--o{ FIN_FAMILY_WALLET : "manages"
    FIN_FAMILY_WALLET ||--o{ FIN_WALLET_TRANSACTION : "contains"
    FIN_WALLET_TRANSACTION }o--|| FIN_PAYMENT : "generates"
    FIN_WALLET_TRANSACTION }o--|| FIN_INVOICE : "settles"
    FIN_WALLET_TRANSACTION }o--|| FIN_JOURNAL_ENTRY : "posts"
```

1. **Wallet Ownership (`FinFamilyWallet`):**
   - The primary account holder of a family wallet is a `Guardian` (`guardianId`).
   - Compound uniqueness: Exactly one active family wallet per guardian per school (`@@unique([schoolId, guardianId])`).
   - Monotonic identifier: `walletNumber` formatted as `WAL-YYYY-NNNNNN` via `SequenceService`.

2. **Eligible Wards Resolution:**
   - Eligible wards are determined relationally through verified `StudentGuardian` links:
     $$\text{Eligible Wards} = \{ s \in \text{Students} \mid \exists sg \in \text{StudentGuardian} : sg.\text{guardianId} = w.\text{guardianId} \land s.\text{schoolId} = w.\text{schoolId} \land s.\text{tenantId} = w.\text{tenantId} \}$$
   - This ensures full consistency with the admissions and core student records without creating duplicate ward tables.
   - When paying an invoice from the wallet, the target invoice's `studentId` MUST belong to the wallet's set of eligible wards. Cross-student payments for unrelated students are strictly blocked with HTTP `403 Forbidden`.

3. **Lifecycle States (`FinWalletStatus`):**
   - `ACTIVE`: Normal operations (funding, top-up, invoice settlement, withdrawal).
   - `SUSPENDED`: Temporarily locked by school administration. Spending and top-ups are blocked. Balances remain intact and auditable.
   - `CLOSED`: Deactivated. Permitted **ONLY** when wallet balance is exactly `0.00`. Physical deletion is strictly prohibited to preserve historical audit trails.

---

### 3. Wallet Transactions & Directionality

Every balance mutation generates an immutable `FinWalletTransaction` record:

| Transaction Type (`type`) | Direction | Trigger / Description | Counterpart Entity |
| :--- | :---: | :--- | :--- |
| `CREDIT_TOPUP` | `CREDIT` | Advance funding via cash, bank transfer, or online gateway | Liquid Asset (1010 Cash / 1020 Bank) |
| `DEBIT_INVOICE_PAYMENT` | `DEBIT` | Applying wallet funds to settle an eligible ward's school invoice | FinPayment (channel: WALLET) & FinInvoice |
| `DEBIT_WITHDRAWAL` | `DEBIT` | Returning unused customer funds back to the guardian's bank/cash | Liquid Asset (1010 Cash / 1020 Bank) |
| `CREDIT_INVOICE_REFUND` | `CREDIT` | Refund of an invoice previously settled via wallet funds | Restores invoice balance (1200 AR) |
| `REVERSAL` | Dynamic | Compensating transaction for a failed or voided operation | Linked to original `FinWalletTransaction` |
| `ADMIN_ADJUSTMENT` | Dynamic | Authorized administrative correction under maker-checker audit | General Ledger Journal Entry |

---

### 4. General Ledger Double-Entry Accounting Treatment

All wallet operations post balanced double-entry journal entries to the SchoolOS General Ledger via `GeneralLedgerService`.

#### Canonical Chart of Accounts Mapping:
- **`1010`**: **School Operating Bank Account** (Asset, Debit Normal)
- **`1020`**: **Cash-in-Hand / Cashier Till** (Asset, Debit Normal)
- **`1200`**: Accounts Receivable (Asset, Debit Normal)
- **`2020`**: Unapplied Payments Clearing (Liability, Credit Normal — Overpayments only, NOT wallets)
- **`2040`**: Refund Payable/Clearing (Liability, Credit Normal)
- **`2050`**: **Family Wallet Stored-Value Liability** (Liability, Credit Normal — Customer Pre-paid Funds)

```mermaid
sequenceDiagram
    autonumber
    actor Guardian as Guardian / Bursar
    participant Wallet as Family Wallet (2050)
    participant Bank as School Bank / Cashier Till (1010/1020)
    participant AR as Accounts Receivable (1200)

    Note over Guardian, Bank: Workflow 1: Wallet Top-Up (₦100,000 via Bank)
    Guardian->>Bank: Funds deposited to School Operating Bank
    Bank->>Wallet: Debit 1010 ₦100,000 | Credit 2050 ₦100,000
    Note right of Wallet: Wallet balance = +₦100,000

    Note over Guardian, AR: Workflow 2: Settle Student Invoice (₦60,000)
    Guardian->>AR: Apply wallet funds to Invoice #INV-001
    Wallet->>AR: Debit 2050 ₦60,000 | Credit 1200 ₦60,000
    Note right of Wallet: Wallet balance = ₦40,000; Invoice settled; Receipt issued
```

#### Journal Entries by Operation:

1. **Standalone Top-Up Confirmed (Genuinely New Cash Deposit):**
   - **Debit:** `1020` Cash-in-Hand / Cashier Till — ₦80,000.00
   - **Credit:** `2050` Family Wallet Stored-Value Liability — ₦80,000.00
   - *Source Type:* `WALLET_TRANSACTION`
   - *Audit Trail:* Genuinely new cash accepted at till desk by authorized bursar/cashier.

2. **Standalone Top-Up Confirmed (Genuinely New Bank Transfer):**
   - **Debit:** `1010` School Operating Bank Account — ₦100,000.00
   - **Credit:** `2050` Family Wallet Stored-Value Liability — ₦100,000.00
   - *Source Type:* `WALLET_TRANSACTION`
   - *Audit Trail:* Mandatory unique external bank reference validated; duplicate references strictly blocked (HTTP 400).

3. **Confirmed Payment Reclassification to Wallet (`paymentId` provided):**
   - When an unapplied payment has already been confirmed via the payment engine, its original receipt was recognized (Debit 1010/1020, Credit 2020).
   - Reclassifying this unapplied customer credit to stored-value liability MUST NOT debit 1010 or 1020 again (preventing double recognition of liquid assets).
   - **Debit:** `2020` Unapplied Payments Clearing — ₦25,000.00
   - **Credit:** `2050` Family Wallet Stored-Value Liability — ₦25,000.00
   - *Source Type:* `WALLET_TRANSACTION`
   - *Subledger Conservation at Source of Truth:*
     - Funds transferred from unapplied payments directly mutate `fin_payments`: `unallocatedAmount` is decremented and `walletFundedAmount` is incremented.
     - Protected by exclusive row locks (`SELECT ... FOR UPDATE`) on `fin_payments` within the database transaction, preventing concurrent double-funding race conditions.
     - Strictly enforced by PostgreSQL database check constraint `chk_fin_payment_amounts`:
       $$\text{amount} = \text{allocatedAmount} + \text{unallocatedAmount} + \text{refundedAmount} + \text{walletFundedAmount}$$
     - Guarded by check constraint `chk_fin_payment_unconfirmed_zero_allocation` enforcing `walletFundedAmount = 0` whenever payment is not `CONFIRMED`.
     - Subledger audit Control 2 (`CTRL_02_UNAPPLIED_CLEARING`) directly sums `p.unallocatedAmount` across confirmed payments and reconciles with GL Account 2020 with $0.00 variance without post-hoc report adjustments.
     - Subledger audit Control 3 (`CTRL_03_FUND_CONSERVATION`) validates 100% mathematical conservation across all 5 terms for every payment record.

4. **Invoice Settlement via Wallet:**
   - **Debit:** `2050` Family Wallet Stored-Value Liability — ₦60,000.00
   - **Credit:** `1200` Accounts Receivable — ₦60,000.00
   - *Sub-ledger:*
     - A confirmed `FinPayment` is recorded (`channel: WALLET`, `depositedAccountId: <Account 2050 Id>`).
     - A `FinPaymentAllocation` links payment to the invoice.
     - Invoice `paidAmount` increases by ₦60,000.00, `balanceRemaining` decreases by ₦60,000.00.
     - An official `FinPaymentReceipt` is issued.

5. **Cash Withdrawal (Cash Payout at Till):**
   - **Debit:** `2050` Family Wallet Stored-Value Liability — ₦10,000.00
   - **Credit:** `1020` Cash-in-Hand / Cashier Till — ₦10,000.00
   - *Source Type:* `WALLET_TRANSACTION`

6. **Bank Withdrawal (Electronic Payout to Guardian Bank):**
   - **Debit:** `2050` Family Wallet Stored-Value Liability — ₦30,000.00
   - **Credit:** `1010` School Operating Bank Account — ₦30,000.00
   - *Source Type:* `WALLET_TRANSACTION`

7. **Invoice Refund Credited to Wallet:**
   - **Debit:** `1200` Accounts Receivable (reopens invoice receivable balance) — ₦15,000.00
   - **Credit:** `2050` Family Wallet Stored-Value Liability (restores wallet balance) — ₦15,000.00
   - *Source Type:* `REFUND`
   - *Wallet Mutation:* Creates `CREDIT_INVOICE_REFUND` wallet transaction and increments wallet balance.

8. **External Refund of Wallet-Funded Invoice Payment (Disbursed via Bank/Cash):**
   - **Debit:** `1200` Accounts Receivable (reopens invoice receivable balance) — ₦20,000.00
   - **Credit:** `1010` School Operating Bank Account (or `1020` Cash-in-Hand) — ₦20,000.00
   - *Source Type:* `REFUND`
   - *Scenario A — External Refund Accompanied by Approved Credit Note:*
     - Original invoice recognition: Debit 1200 AR / Credit 4010 Revenue (₦20,000.00).
     - Wallet settlement: Debit 2050 Wallet Liability / Credit 1200 AR (₦20,000.00). Invoice is fully PAID (`balanceRemaining = 0`).
     - Credit note guard: Attempting to create a credit note while `balanceRemaining === 0` is strictly rejected (HTTP 400).
     - External refund disbursement: Debit 1200 AR / Credit 1010 Bank (₦20,000.00). Liquid cash leaves the school. Invoice receivable re-opens (`balanceRemaining = ₦20,000.00`, `status = ISSUED`).
     - Approved credit note issuance: With `balanceRemaining` re-opened, an authorized Credit Note is issued: Debit 4010 Revenue / Credit 1200 AR (₦20,000.00).
     - Final Balances: Net AR = ₦0.00, Net Revenue = ₦0.00. Invoice `balanceRemaining = ₦0.00`, `paidAmount = ₦0.00`, `totalAmount = ₦0.00`. The customer receives cash and owes ₦0.00.
   - *Scenario B — External Refund Without a Credit Note:*
     - Permitted by Phase 2D.4 policy when an erroneous payment is refunded to the parent, but the underlying tuition/fee obligation is NOT cancelled.
     - External refund disbursement: Debit 1200 AR / Credit 1010 Bank (₦12,000.00).
     - Invoice receivable re-opens: `balanceRemaining = ₦12,000.00` (`status = ISSUED`).
     - Final Balances: Liquid cash is returned to the parent, but the customer still legitimately owes ₦12,000.00 to the school. The re-opened invoice appears in aged debtors and student billing statements, strictly preventing unintended customer refunds while leaving the school's fee unbilled.

9. **External Refund of Unapplied Wallet-Channel Payment (Disbursed via Bank/Cash):**
   - **Debit:** `2050` Family Wallet Stored-Value Liability — ₦8,000.00
   - **Credit:** `1010` School Operating Bank Account (or `1020` Cash-in-Hand) — ₦8,000.00
   - *Source Type:* `REFUND`
   - *Economic Reality:* When unallocated funds originating from a wallet are refunded to an external bank account, Account 2050 (Family Wallet Stored-Value Liability) is debited directly—NOT Account 2020 (Unapplied Payments Clearing)—ensuring stored-value liability is cleanly retired alongside the outflow of liquid assets.

---

### 5. Subledger GL Audit Integration (Control 7)

A new automated control is integrated into the Sub-ledger Integrity Audit Scorecard:
- **Control ID:** `CTRL_07_FAMILY_WALLET_LIABILITY`
- **Title:** Family Wallet Stored-Value Liability Reconciliation
- **Formula:**
  $$\text{Variance} = \sum_{w \in \text{Wallets}} w.\text{balance} - \left( \sum \text{Credits}_{\text{Acct 2050}} - \sum \text{Debits}_{\text{Acct 2050}} \right)$$
- **Expected Variance:** Exactly `0.00` across all active academic periods.

---

### 6. Security & Role-Based Access Control Matrix

| Role | View Wallets | Create / Activate | Top-Up / Fund | Settle Invoice | Withdraw | Suspend / Close | Audit Reconciliation |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `SUPER_ADMIN` | Full | Full | Full | Full | Full | Full | Full |
| `TENANT_ADMIN` | Tenant | Tenant | Tenant | Tenant | Tenant | Tenant | Tenant |
| `SCHOOL_ADMIN` | School | School | School | School | School | School | School |
| `BURSAR` / `ACCOUNTANT` | School | School | School | School | School | School | School |
| `GUARDIAN` | Own Family | None (Auto) | Initiate | Own Wards Only | Request Only | None | Own History |
| `TEACHER` / `STUDENT` | ❌ Locked | ❌ Locked | ❌ Locked | ❌ Locked | ❌ Locked | ❌ Locked | ❌ Locked |

Non-finance roles attempting administrative or cross-family wallet operations receive immediate HTTP `403 Forbidden`.

