# SchoolOS v2 — Finance Architecture Blueprint & Parity Specification

**Document Version:** 2.2.0 (Final Architecture Consistency & Control Refinement)  
**Status:** REFINED ARCHITECTURE APPROVED FOR PLANNING (Implementation Pending Separate Authorization)  
**Date:** 11 November 2026  
**Scope:** Complete Financial Domain, Accrual & Deferred Accounting, Payment Lifecycles, Refund Models, Multi-Guardian Governance & Unified Portals  
**Target Environment:** SchoolOS v2 (Next.js 14 App Router, NestJS API, PostgreSQL with Prisma ORM & Kernel SQL Triggers)

---

## 1. Complete Legacy Finance Evidence Index & Inspection Analysis

To establish an authoritative behavioural reference without copying legacy flaws, a read-only audit of the legacy SchoolOS repository (`..\schoolOS`) was conducted. The table below indexes the inspected files, database models, controller endpoints, and frontend components, distinguishing **fully functional** workflows from **incomplete, placeholder, or orphaned** code.

### 1.1 Inspected Legacy Codebase Index

| Component Type | Legacy File Path | Inspected Symbols / Methods | Verified Operational Status | Evidence & Defect Summary |
| :--- | :--- | :--- | :---: | :--- |
| **Prisma Migration** | `packages/core-platform/prisma/migrations/20260923200000_phase4_finance_core/migration.sql` (185 lines) | `fin_fee_structures`, `fin_fee_items`, `fin_invoices`, `fin_invoice_line_items`, `fin_payments`, `fin_payment_allocations`, `fin_payment_receipts` | **GENUINE (SCHEMA ONLY)** | Core tables defined with tenant and school foreign keys. **Defects:** Lacks `campusId` multi-campus hierarchy; lacks general ledger accounts; lacks journal entry tables; uses raw `DECIMAL(10,2)` without Banker's rounding triggers. |
| **Hardening Migrations** | `20260923210000_phase4_finance_hardening` & `20261006_finance_phase4_1` | N/A (0-byte files) | **EMPTY PLACEHOLDERS** | Empty migration files containing zero SQL statements. |
| **API Controller** | `apps/api-gateway/src/modules/finance/controllers/finance.controller.ts` (98 lines) | `createFeeStructure`, `listFeeStructures`, `generateInvoice`, `listInvoices`, `getInvoice`, `recordPayment`, `listPayments`, `getReceipt` | **PARTIAL** | Exposes 8 basic endpoints. **Gaps:** Does NOT expose adjustments, discounts, wallet allocations, refunds, or reports. |
| **API Service** | `apps/api-gateway/src/modules/finance/services/finance.service.ts` (475 lines) | `createFeeStructure`, `listFeeStructures`, `generateInvoice`, `applyAdjustment`, `allocateWallet`, `recordPayment`, `refundPayment`, `listInvoices`, `getInvoice`, `getReceipt`, `listPayments` | **PARTIALLY ORPHANED** | Core methods implemented. **Defects:** `applyAdjustment`, `allocateWallet`, and `refundPayment` are orphaned (no HTTP route in controller); generates random invoice/receipt strings (`Math.random()`); hardcodes overpayment auto-deposit to wallet without payer consent. |
| **Dashboard Page** | `apps/web-app/src/app/dashboard/finance/page.tsx` (44 lines) | `FinanceDashboard` | **EMPTY PLACEHOLDER** | Contains zero financial metrics, charts, or summaries. Hardcodes: `// In a real app we'd fetch dashboard statistics here`. Renders 3 static navigation links. |
| **Fee Structures UI** | `apps/web-app/src/app/dashboard/finance/fee-structures/page.tsx` & `new/page.tsx` (215 lines) | `FeeStructuresPage`, `NewFeeStructurePage` | **GENUINE** | Functional UI for creating and listing fee templates per Class and Arm. Lacks campus scoping and term cloning. |
| **Invoices UI** | `apps/web-app/src/app/dashboard/finance/invoices/page.tsx` & `new/page.tsx` (320 lines) | `InvoicesPage`, `NewFeeInvoicePage` | **GENUINE (LIMITED)** | Allows generating invoices for single students selected via combobox. **Defects: No batch cohort billing UI exists anywhere in legacy.** |
| **Payment Entry UI** | `apps/web-app/src/app/dashboard/finance/payments/new/page.tsx` (172 lines) | `RecordPaymentPage` | **GENUINE (DEFECTIVE)** | Requires typing raw `studentId` string in a text box. Fetches open invoices and posts payment. No unapplied credit option; no idempotency key. |
| **Receipt Page** | `apps/web-app/src/app/dashboard/finance/receipts/[id]/page.tsx` (112 lines) | `ReceiptPage` | **GENUINE** | Renders HTML receipt and triggers `window.print()`. Shows basic allocation breakdown. Lacks digital verification token or security hash. |
| **Selector Hooks** | `apps/web-app/src/hooks/useFinanceSelectors.ts` (285 lines) | `useAcademicYears`, `useTerms`, `useClasses`, `useArms`, `useFeeStructures`, `useStudentSearch` | **GENUINE** | Utility hooks feeding academic context dropdowns into finance forms. |

### 1.2 Unverified Legacy Areas
- **Payment Gateway Webhooks:** No webhook controller was found in legacy SchoolOS for Paystack, Flutterwave, or Monnify; all legacy payments were recorded manually via the cashier form.
- **Automated Bank Reconciliation:** No bank statement ingestion or automated reconciliation parser exists in legacy.
- **Guardian/Student Financial Portal:** Entirely absent in legacy; parents had no digital billing interface.

---

## 2. Legacy-to-v2 Parity & Capability Matrix

| Capability | Legacy SchoolOS (Baseline) | SchoolOS v2 Target Architecture | Parity Status & v2 Advancement |
| :--- | :--- | :--- | :--- |
| **Accounting Model** | Unbalanced single-entry counter (`cachedBalance` increment/decrement). | **Formal Double-Entry General Ledger:** Balance sheet assets, liabilities, unearned deferred revenue, and earned revenue accounts. | **MAJOR ADVANCEMENT:** Statutory accounting compliance, zero balance drift, full auditability. |
| **Invoicing Scalability** | Single-student creation only (manual form). | **Cohort-Wide Batch Billing Engine** with background queue support, credit note reversals, and ad-hoc billing. | **MAJOR ADVANCEMENT:** High-throughput cohort billing; bills 1,000+ students in seconds with atomic rollback. |
| **Numbering Integrity** | Pseudo-random strings via `Math.random()`. | **Monotonic Transactional Sequences** with permanent auditability of all committed numbers (`INV/YYYY/NNNNN`, `RCT/YYYY/NNNNN`). | **MAJOR ADVANCEMENT:** Zero collisions, monotonic numbering, complete audit trail. |
| **Payment Lifecycle** | Binary unverified insertion (`status = 'SUCCESS'`). | **Gated Multi-State Lifecycle:** Decoupled settlement (`INITIATED -> CONFIRMED`) and reconciliation (`UNRECONCILED -> RECONCILED`). Invoices reduced strictly upon confirmation. | **MAJOR ADVANCEMENT:** Reconciled payments remain refundable; unconfirmed bank transfers or POS slips cannot settle debt. |
| **Overpayment Handling** | Hardcoded forced auto-deposit to student wallet. | **Policy-Controlled Disposition:** Unapplied payment credit (default), verified payer wallet deposit, payer refund, or sibling allocation. | **MAJOR ADVANCEMENT:** Respects parent intent, preserves payer traceability, prevents commingling of funds. |
| **Wallet Ownership** | Rigid student-only counter; no family concept. | **Segregated Individual Wallets:** Distinct guardian-owned wallets and student pocket-money wallets with explicit ward authorization flags. | **MAJOR ADVANCEMENT:** Solves multi-guardian and blended family edge cases; prevents unauthorized cross-student transfers. |
| **Refund Architecture** | Orphaned backend method; no UI. | **Comprehensive 3-Way Refund Engine:** Wallet-balance refund, unapplied payment refund, and paid invoice credit-note refund with maker-checker approval. | **MAJOR ADVANCEMENT:** Complete financial paper trail; preserves historical records permanently. |
| **Debtor & Arrears Mgmt** | None (manual inspection of invoice table). | **Real-Time Aging Analysis** (Current, 1-30, 31-60, 61-90, 90+ days) with automated collection statements. | **MAJOR ADVANCEMENT:** Real-time school debt monitoring and aging analysis. |
| **Guardian Portal Access** | None (internal staff only). | **Unified Responsive Guardian Portal:** Consolidated family statements, online payments, and instant receipt downloads. | **MAJOR ADVANCEMENT:** Full parent self-service and billing transparency. |
| **Student Fee Clearance** | None. | **Configurable Student Clearance Card:** Read-only exam pass verification linked to CBT and report cards (hides raw debt figures). | **MAJOR ADVANCEMENT:** Enforces exam eligibility without exposing sensitive debt to minors. |

---

## 3. Transactional Numbering & Sequence Auditability

### 3.1 PostgreSQL Sequences & Aborted Transactions
PostgreSQL sequences and row-locked sequence tables guarantee **uniqueness and monotonic allocation** under high concurrency. However, when an uncommitted transaction aborts (due to database constraint violations, network dropouts, or application crashes), the allocated sequence number is rolled back.

**Why pre-commit sequence gaps are acceptable in financial law:**  
In statutory accounting and international tax regulations (including GAAP, IFRS, and local tax authorities), pre-commit sequence gaps are legally acceptable because **no commercial document was ever issued to a counterparty**. A document does not exist legally until its transaction commits.

### 3.2 Permanent Auditability of Committed Documents
To provide complete financial transparency and eliminate untracked gaps:
1. **Monotonic Allocation at Commit:** Sequence numbers are generated via row-locked counters (`SchoolSequence` with `SELECT currentValue FROM school_sequences WHERE prefix = 'INV' FOR UPDATE`) within the committing database transaction.
2. **Permanent Preservation of Voided Documents:** Once an invoice or receipt commits to the database, its sequence number is **permanent and immutable**.
   - An issued invoice is **never deleted** (`DELETE FROM fin_invoices` is prohibited by a database trigger).
   - If an invoice is cancelled, it transitions to `status = 'VOID'`.
   - The database records: `voidedAt`, `voidedByUserId`, `voidReason`, and generates an offsetting journal entry (Credit Note).
   - Auditors can inspect the gapless sequence of all committed numbers; every issued number is accounted for as either `ISSUED`, `PARTIALLY_PAID`, `PAID`, or `VOID`.
3. **Format Specifications:**
   - Invoices: `INV/{YEAR}/{CAMPUS_CODE?}/{5_DIGIT_SEQ}` (e.g. `INV/2026/00142`)
   - Receipts: `RCT/{YEAR}/{5_DIGIT_SEQ}` (e.g. `RCT/2026/00098`)
   - Wallets: `WAL/{YEAR}/{5_DIGIT_SEQ}` (e.g. `WAL/2026/00045`)
   - Credit Notes: `CRN/{YEAR}/{5_DIGIT_SEQ}` (e.g. `CRN/2026/00012`)

---

## 4. Accounting Control Framework & General Ledger

### 4.1 General Ledger Chart of Accounts (COA)

| Account Code | Account Name | Category | Normal Balance | Purpose & Accounting Role |
| :--- | :--- | :--- | :---: | :--- |
| **`1010`** | School Operating Bank Account | Asset | Debit | Liquid funds deposited in verified school bank accounts. |
| **`1020`** | Cash-in-Hand / Cashier Till | Asset | Debit | Physical cash collected at the bursary cashier desk. |
| **`1200`** | Accounts Receivable (Student Debtors) | Asset | Debit | Outstanding fees legally owed by enrolled students/guardians. |
| **`2010`** | Stored-Value Wallet Liability | Liability | Credit | Customer funds held in trust by the school awaiting allocation or refund. |
| **`2020`** | Unapplied Payments Clearing | Liability | Credit | Overpayments or unallocated receipts held temporarily before disposition. |
| **`2030`** | Deferred Revenue (Unearned Term Fees) | Liability | Credit | Fees billed in advance before the educational service period is delivered. |
| **`2040`** | Refund Payable / Pending Disbursal | Liability | Credit | Approved refunds queued for bank transfer or cash disbursement. |
| **`3010`** | Opening Balance Equity | Equity | Credit | Clearing account for controlled opening balance entry during migration. |
| **`4010`** | Earned Tuition Fee Revenue | Revenue | Credit | Recognized educational revenue earned across the academic term. |
| **`4020`** | Earned Levies & Facility Revenue | Revenue | Credit | Recognized revenue for development levies, sports, and laboratories. |
| **`4090`** | Earned Point-of-Sale / Direct Revenue| Revenue | Credit | Immediate sales revenue (uniforms, textbooks delivered at purchase). |
| **`5010`** | Approved Scholarships & Concessions | Contra-Revenue| Debit | Authorized fee reductions, staff rebates, and merit scholarships. |
| **`5020`** | Bad Debt & Write-Off Expense | Expense | Debit | Uncollectable student arrears formally written off by administration. |

### 4.2 Accounting Controls, Immutability & Posting Restrictions
1. **Accounting Period Lifecycle:** Managed via `FinAccountingPeriod` (`OPEN`, `CLOSED`, `LOCKED`).
   - New journal entries can be posted only to an `OPEN` period.
   - When a period is `CLOSED`, the database and API strictly reject any new journal entries with a posting date in that period.
   - A `LOCKED` period represents a finalized statutory period (after year-end external audit); no reopening is permitted.
   - Adjustments to historical closed periods must be posted to the current active period with an explicit compensating journal entry referencing the historical transaction.
2. **Opening Balances & Controlled Migration:**
   - Opening accounts receivable (existing student debtors) and opening wallet liabilities are ingested strictly through formal `OPENING_BALANCE` journal entries against `Account 3010 (Opening Balance Equity)`.
   - Synthetic or backdated invoices are prohibited.
3. **Database-Enforced Immutability & Balance Triggers:**
   - **Zero Raw Mutation Trigger:** A PostgreSQL trigger (`trg_fin_journal_entries_immutable`) rejects any `UPDATE` or `DELETE` on posted journal entries and journal lines. Corrections require compensating reversal entries.
   - **Balanced Journal Trigger:** A database constraint/trigger enforces $\sum \text{Debits} \equiv \sum \text{Credits}$ within every journal entry before commit. Unbalanced transactions are rejected atomically.
4. **Source References & Audit Trail:**
   - Every journal entry mandatorily records `sourceType` (`INVOICE`, `PAYMENT`, `REFUND`, `WALLET_TRANSACTION`, `CREDIT_NOTE`, `OPENING_BALANCE`), `sourceId` (UUID foreign reference), `postedByUserId`, and `postedAt`.
5. **Idempotency Strategy:**
   - All financial mutation endpoints and external payment webhook handlers require an `idempotencyKey` (UUID) enforced by a database uniqueness constraint per `[tenantId, schoolId, idempotencyKey]`, preventing duplicate billing or double-charging.
6. **Multi-Tenant & Multi-Campus Isolation:**
   - All financial tables enforce composite foreign keys `[tenantId, schoolId]` and optional `campusId`. Direct cross-tenant or cross-school queries are structurally prohibited at the database schema level.

### 4.3 Billing vs. Service-Period Revenue Recognition
- **Advance Term Billing (Invoicing):** Billed prior to or at the start of a term before educational service delivery. Debits Accounts Receivable (`1200`) and credits **Deferred Revenue (`2030`)**.
- **Service Delivery (Earned Revenue Recognition):** At term opening or ratably across the term, the system debits **Deferred Revenue (`2030`)** and credits **Earned Tuition Revenue (`4010`)**.
- **Direct Point-of-Sale (Uniforms / Textbooks):** Debits `1200` and credits **Earned Direct Revenue (`4090`)** immediately upon physical delivery.

### 4.4 Comprehensive Accounting Events & Balanced Journal Entries

| # | Financial Event | Trigger / Action | Debit Entry (DR) | Credit Entry (CR) |
| :-: | :--- | :--- | :--- | :--- |
| **1** | **Advance Term Billing** | Batch cohort invoice issued for upcoming term | `1200 - Accounts Receivable` | `2030 - Deferred Revenue` |
| **2** | **Point-of-Sale Billing** | Invoice issued for immediate goods (uniforms) | `1200 - Accounts Receivable` | `4090 - Earned Direct Revenue` |
| **3** | **Revenue Recognition** | Term commences / educational service delivered | `2030 - Deferred Revenue` | `4010 - Earned Tuition Revenue` |
| **4** | **Cash Payment Confirmed** | Cashier collects physical cash for open invoice | `1020 - Cash-in-Hand` | `1200 - Accounts Receivable` |
| **5** | **Bank Transfer Confirmed** | Bursar verifies bank credit alert for invoice | `1010 - School Bank Account` | `1200 - Accounts Receivable` |
| **6** | **Payment Overpayment** | Payment exceeds invoice balance (excess ₦30k) | `1010 - School Bank Account` (₦150k) | `1200 - Accounts Receivable` (₦120k)<br/>`2020 - Unapplied Clearing` (₦30k) |
| **7** | **Apply Unapplied Credit** | Excess funds applied to subsequent term invoice | `2020 - Unapplied Clearing` | `1200 - Accounts Receivable` |
| **8** | **Guardian Wallet Funding** | Guardian deposits funds into personal wallet | `1010 - School Bank Account` | `2010 - Wallet Liability (Payer)` |
| **9** | **Wallet Invoice Settlement**| Guardian pays ward invoice using wallet funds | `2010 - Wallet Liability (Payer)` | `1200 - Accounts Receivable` |
| **10**| **Scholarship Concession** | Admin approves 20% merit discount on invoice | `5010 - Concessions / Discounts` | `1200 - Accounts Receivable` |
| **11**| **Invoice Void (Pre-Payment)**| Admin voids unpaid invoice with recorded reason | `2030 - Deferred Revenue` | `1200 - Accounts Receivable` |
| **12**| **Wallet Stored-Value Refund**| Payer requests withdrawal of unspent wallet funds| `2010 - Wallet Liability (Payer)` | `2040 - Refund Payable` |
| **13**| **Direct Overpayment Refund**| Unapplied payment credit refunded to payer | `2020 - Unapplied Clearing` | `2040 - Refund Payable` |
| **14**| **Bank Refund Disbursal** | Bursar executes bank transfer to original payer | `2040 - Refund Payable` | `1010 - School Bank Account` |
| **15**| **Payment Reversal / Chargeback** | Bank/gateway chargeback or bounced cheque post-confirmation | `1200 - Accounts Receivable` (or `2020`) | `1010 - School Bank Account` |
| **16**| **Settled Fee Credit Note** | Student withdraws after invoice is settled | `4010 - Earned Tuition` (or `2030`) | `1200 - Accounts Receivable` |
| **17**| **Credit Balance to Refund** | Convert resulting credit on student debtor account to refund liability | `1200 - Accounts Receivable` | `2040 - Refund Payable` |
| **18**| **Failed Refund Recovery** | Outbound refund transfer bounces / fails | `1010 - School Bank Account`<br/>`2040 - Refund Payable` | `2040 - Refund Payable`<br/>`2010 - Wallet Liability` (or `2020`) |
| **19**| **Debtor Opening Balance** | Migration of existing historical student arrears | `1200 - Accounts Receivable` | `3010 - Opening Balance Equity` |
| **20**| **Wallet Opening Balance** | Migration of existing customer wallet balances | `3010 - Opening Balance Equity` | `2010 - Wallet Liability (Payer)` |

---

## 5. Payment Lifecycle & Confirmation Gates

To ensure that unverified payments never prematurely settle student invoices or issue official receipts, SchoolOS v2 establishes separate settlement, reconciliation, and refund lifecycles:

```mermaid
stateDiagram-v2
    [*] --> INITIATED : Payment Created
    INITIATED --> PENDING_CLEARANCE : Awaiting Verification
    PENDING_CLEARANCE --> CONFIRMED : Verification Successful
    PENDING_CLEARANCE --> FAILED : Payment Bounced / Rejected
    CONFIRMED --> CONFIRMED : Reconciled (Flag: RECONCILED)
    CONFIRMED --> CONFIRMED : Partial Refund (Leaves History Intact)
    CONFIRMED --> REVERSED : Chargeback / Bounced Draft
    FAILED --> [*]
    REVERSED --> [*]
```

### 5.1 Decoupling Settlement, Reconciliation & Refunds
1. **Settlement Status (`FinPayment.settlementStatus`):**
   - `INITIATED -> PENDING_CLEARANCE -> CONFIRMED | FAILED`.
   - **Strict Gating:** Invoices are **NOT reduced**, and receipts are **NOT issued** while a payment is `INITIATED` or `PENDING_CLEARANCE`.
2. **Reconciliation Status (`FinPayment.reconciliationStatus`):**
   - Tracked as an independent attribute: `UNRECONCILED -> RECONCILED -> DISCREPANCY_FLAGGED`.
   - **Crucial Rule:** Bank reconciliation **does not lock out legitimate future refunds**. A reconciled payment can later be refunded (partially or fully).
3. **Refund Lifecycle (`FinRefund`):**
   - Tracked in a distinct, dedicated entity: `REQUESTED -> APPROVED -> DISBURSED | FAILED`.
   - **Partial Refunds Supported:** A confirmed payment of ₦100,000 can support multiple partial refunds (e.g. ₦20,000, then ₦30,000) as long as:
     $$\sum \text{Disbursed Refunds} \le \text{Payment Amount}$$
   - The original payment record remains permanently `CONFIRMED` and immutable; refund entries link back to it.

### 5.2 Channel-Specific Confirmation Rules
- **Cash:** Confirmed immediately upon physical cash handover at cashier desk (`CASHIER_VERIFIED`).
- **Bank Transfer (Manual):** Held in `PENDING_CLEARANCE` until bursar confirms credit on school bank statement (`BURSAR_CLEARED`).
- **POS Terminal:** Held in `POS_PENDING` until cashier reconciles terminal authorization batch slip (`POS_SETTLED`).
- **Online Gateway:** Placed in `GATEWAY_PENDING` until cryptographic webhook verification matches transaction reference (`GATEWAY_SETTLED`). Webhook handlers enforce `idempotencyKey = gateway_reference`.

---

## 6. Comprehensive Refund & Reversal Model

Refunds must be handled with strict categorization and original payer traceability:

```mermaid
flowchart TD
    REQ["Refund Request Initiated"] --> TYPE{"Classify Refund Type:"}
    
    TYPE -->|Type 1: Wallet Balance| W_REF["Debit 2010 (Wallet Liability)<br/>Credit 2040 (Refund Payable)<br/>Traceable to Wallet Owner"]
    TYPE -->|Type 2: Unapplied Overpayment| O_REF["Debit 2020 (Unapplied Clearing)<br/>Credit 2040 (Refund Payable)<br/>Traceable to Original Payment Ref"]
    TYPE -->|Type 3: Settled Invoice Fee| I_REF["Issue Credit Note (CRN)<br/>Debit 2030/4010 & Credit 1200<br/>Transfer Balance: Debit 1200, Credit 2040"]
    
    W_REF --> APPROV["Maker-Checker Approval Desk<br/>(Bursar Review -> Principal Sign-Off)"]
    O_REF --> APPROV
    I_REF --> APPROV
    
    APPROV --> DISBURS["Disburse via Bank Transfer<br/>Debit 2040 & Credit 1010 (Bank)<br/>Payer Receives Official Refund Voucher"]
```

### 6.1 Three Distinct Refund Categories
1. **Wallet Stored-Value Refund:** Unspent customer funds returned to owning guardian. Debits `Account 2010` and credits `Account 2040 (Refund Payable)`. Payer traceability points directly to the wallet owner.
2. **Unapplied Overpayment Refund:** Excess payment held in `Account 2020` refunded before invoice allocation. Payer traceability points directly to the bank transaction reference.
3. **Settled Invoice Fee Refund (Withdrawal / Subject Drop):** Student withdraws after invoice was already settled. Requires an approved **Credit Note (`CRN`)** reversing revenue/deferred revenue to AR, converting the cleared invoice payment into an overpayment credit, and disbursing through `Account 2040`.

### 6.2 Governance & Disbursal Controls
- **Maker-Checker Workflow:** Bursar initiates refund ticket; School Principal or Tenant Administrator reviews and authorizes; Cashier/Finance Officer logs bank transfer proof.
- **Provider Confirmation:** Online gateway refunds are submitted via gateway refund APIs where supported, logging the gateway refund ID.
- **Failure Recovery:** If a bank transfer fails or bounces, the refund record transitions to `FAILED`, and the liability is reversed back to the original wallet or unapplied clearing account.

---

## 7. Multi-Guardian Financial Authority & Custody Safeguards

```mermaid
erDiagram
    Guardian ||--o{ FinWallet : "owns (1 wallet per guardian)"
    FinWallet ||--o{ FinWalletTransaction : "immutable ledger entries"
    Student ||--o{ StudentGuardian : "linked to"
    Guardian ||--o{ StudentGuardian : "parent of"
    Student ||--o| FinWallet : "owns personal student wallet"
    FinWalletTransaction ||--o{ FinWalletAllocation : "allocates to"
    FinInvoice ||--o{ FinWalletAllocation : "settled by"
```

### 7.1 Granular Financial Authority in `student_guardians`
Ordinary guardian/ward linkage does **not** grant blanket financial authority. Access is governed by distinct boolean flags enforced server-side:
- `canViewInvoices` (`FIN_VIEW_INVOICES`): Authorized to view issued fee invoices and itemized breakdowns for this ward.
- `canViewStatements` (`FIN_VIEW_STATEMENTS`): Authorized to inspect billing statements, ledger history, and outstanding balance aging for this ward.
- `canViewReceipts` (`FIN_VIEW_RECEIPTS`): Authorized to view and download official digital receipts for payments credited toward this ward.
- `canMakePayments` (`FIN_MAKE_PAYMENT`): Authorized to initiate direct payments for this ward's open invoices via cashier or online gateway.
- `canAllocateWallet` (`FIN_ALLOCATE_WALLET`): Authorized to allocate personal stored-value wallet funds to settle this ward's invoices.
- `canRequestRefunds` (`FIN_REQUEST_REFUND`): Authorized to request refunds for payments or wallet deposits originally contributed by this guardian.

All financial API endpoints enforce these granular permissions at the service layer by inspecting `student_guardians` for the authenticated `userId` and requested `studentId`.

### 7.2 Strict Segregation & Revocation Safeguards
1. **Zero Commingling:** Guardian A and Guardian B have separate wallets. Guardian B can **never** view, debit, or withdraw funds from Guardian A's wallet.
2. **Revocation Workflow:** When financial authority is revoked (e.g. legal custody or payer re-designation):
   - Portal access to invoices, statements, and receipts is severed immediately.
   - Historical records (past payments, receipts, allocations, journals) remain permanently immutable with original payer attribution.
   - Unspent wallet funds remain in the guardian's personal wallet (personal property held in trust; never transferred to another guardian without legal instrument).

---

## 8. Unified Portal Architecture (Guardian & Student Integration)

In accordance with core SchoolOS v2 architecture, Finance is an **internal, role-protected workspace within the single, unified responsive portal** (`/dashboard/finance`). It is **NOT** an independent portal, detached microfrontend, standalone application, or separate authentication system. All users authenticate through the unified login session (`/login`) and access `/dashboard/finance`, where the workspace dynamically adapts to the user's active role:

```mermaid
flowchart TD
    USER["Unified Authenticated Session (/dashboard/finance)"] --> ROLE{"Evaluate Role via useAuth():"}
    
    ROLE -->|SCHOOL_ADMIN / BURSAR| BURSAR_VIEW["Bursar & Administrator Hub:<br/>- Fee Catalog & Structure Editor<br/>- Cohort Batch Invoicing Engine<br/>- Cashier Payment & Allocation Terminal<br/>- Wallet Admin & Concessions Desk<br/>- Debtor Aging (0-90+ Days) & Cashbook"]
    
    ROLE -->|GUARDIAN| GUARDIAN_VIEW["Guardian Family Financial Workspace:<br/>- Consolidated Multi-Ward Family Statement<br/>- Ward Selector (Tuition, Levies, Electives)<br/>- Personal Family Wallet (Top-Up, One-Click Pay)<br/>- Official PDF Receipt Archive"]
    
    ROLE -->|STUDENT| STUDENT_VIEW["Student Examination Clearance Card:<br/>- Read-Only 'Cleared for Exams' Pass<br/>- Raw Debt Figures & Fee Structures Strictly Concealed<br/>- Controlled by School Clearance Policy"]
```

### 8.1 Student View Safeguards
To protect minors from psychological distress or classroom stigmatization over unpaid tuition, student users (`role: 'STUDENT'`) visiting `/dashboard/finance` are presented **exclusively** with a read-only **Examination Clearance Pass** (e.g. `CLEARED` or `FINANCIAL_HOLD_CONTACT_BURSAR`). Raw invoice amounts, itemized tuition fees, debtor aging tables, and family arrears are strictly hidden from the student interface.

---

## 9. API Contracts & Technical Specifications

```text
FEE STRUCTURES:
  POST   /api/v1/finance/fee-structures            - Create fee structure template
  GET    /api/v1/finance/fee-structures            - List structures (filters: year, term, class, campus)
  GET    /api/v1/finance/fee-structures/:id        - Get structure details with items
  PUT    /api/v1/finance/fee-structures/:id        - Update structure (draft only)
  POST   /api/v1/finance/fee-structures/:id/clone  - Clone structure to another term/session

INVOICING:
  POST   /api/v1/finance/invoices/generate-batch   - Batch generate invoices for cohort
  POST   /api/v1/finance/invoices/ad-hoc           - Create ad-hoc single student invoice
  GET    /api/v1/finance/invoices                  - List invoices (filters: student, class, term, status)
  GET    /api/v1/finance/invoices/:id              - Get invoice details with line items & payment history
  POST   /api/v1/finance/invoices/:id/void         - Void an issued invoice (admin only)

PAYMENTS & RECEIPTS:
  POST   /api/v1/finance/payments/record           - Record payment & allocate to invoices/wallet
  PATCH  /api/v1/finance/payments/:id/confirm      - Confirm pending bank transfer (Bursar only)
  GET    /api/v1/finance/payments                  - List payments with audit filters
  GET    /api/v1/finance/payments/:id              - Get payment record & allocation breakdown
  GET    /api/v1/finance/receipts/:id              - Get authoritative receipt document
  GET    /api/v1/finance/receipts/verify/:token    - Public receipt verification endpoint (QR code target)

WALLETS:
  GET    /api/v1/finance/wallets/:id               - Get wallet balance & status
  GET    /api/v1/finance/wallets/:id/transactions  - Get append-only ledger transaction history
  POST   /api/v1/finance/wallets/:id/top-up        - Top-up wallet (Bursar or Payment Gateway)
  POST   /api/v1/finance/wallets/:id/allocate      - Pay invoice using wallet funds

CONCESSIONS & REFUNDS:
  POST   /api/v1/finance/adjustments/request       - Request fee discount or waiver
  PATCH  /api/v1/finance/adjustments/:id/approve   - Approve adjustment (Admin only)
  PATCH  /api/v1/finance/adjustments/:id/reject    - Reject adjustment
  POST   /api/v1/finance/refunds/request           - Request payment or wallet refund
  PATCH  /api/v1/finance/refunds/:id/approve       - Approve refund (Principal/Admin)
  POST   /api/v1/finance/refunds/:id/disburse      - Confirm bank disbursal (Bursar)

REPORTS & PORTALS:
  GET    /api/v1/finance/reports/daily-cashbook    - Daily cashier collection & reconciliation
  GET    /api/v1/finance/reports/debtor-aging      - Aged accounts receivable analysis (0-90+ days)
  GET    /api/v1/finance/guardian/family-billing   - Consolidated billing for logged-in guardian
  GET    /api/v1/finance/student/clearance-pass    - Read-only clearance slip for logged-in student
```

---

## 10. Tightened Vertical Stage 1 Boundaries & Implementation Roadmap

To maintain verifiable quality, Stage 1 boundaries are strictly defined to avoid premature event generation:

```mermaid
flowchart TD
    V1["Vertical Stage 1:<br/>Accounting Core, Sequences & Fee Catalog<br/>(Prisma Models, Triggers, Fee Structure API & Bursar Fee UI)"]
    V2["Vertical Stage 2:<br/>Billing & Cohort Invoicing Engine<br/>(Batch Generator API, Invoicing Hub UI, Student Fee Status)"]
    V3["Vertical Stage 3:<br/>Cashier Terminal, Payments & Official Receipts<br/>(Multi-Channel Payments API, Allocation Engine, Receipt Viewer)"]
    V4["Vertical Stage 4:<br/>Stored-Value Wallets & Family Financial Management<br/>(Double-Entry Wallets API, Overpayment Routing, Guardian Family UI)"]
    V5["Vertical Stage 5:<br/>Governance, Concessions & Refund Workflows<br/>(Scholarship Approvals API, Maker-Checker UI, Refund Disbursal)"]
    V6["Vertical Stage 6:<br/>Debtor Management, Analytics & Self-Service Portal<br/>(Aged Debt Reports API, Daily Cashbook, Guardian Self-Service Portal)"]
    V7["Vertical Stage 7:<br/>End-to-End System Verification & Owner Acceptance Walkthrough<br/>(100% Pass Regression Suite, Stress Testing, 4-Role Acceptance)"]

    V1 --> V2 --> V3 --> V4 --> V5 --> V6 --> V7
```

### 10.1 Vertical Stage 1: Explicit Boundaries & Deliverables
- **What Stage 1 DELIVERS:**
  1. Foundational Chart of Accounts (`FinAccount`) and double-entry General Ledger models (`FinJournalEntry`, `FinJournalLine`).
  2. Immutability triggers preventing raw UPDATE/DELETE on posted journal entries.
  3. Balanced journal entry validation trigger ($\sum \text{Debits} \equiv \sum \text{Credits}$).
  4. Monotonic sequence allocation engine (`SchoolSequence`).
  5. Fee Structure Catalog schema (`FinFeeStructure`, `FinFeeStructureItem`), CRUD services, controllers, multi-campus scoping, and term cloning wizard.
  6. Bursar Fee Catalog UI (`/dashboard/finance/fee-structures` and `new`).
  7. Automated integration tests verifying fee template creation, campus scoping, item calculations, and journal ledger integrity.
- **What Stage 1 EXCLUDES (Prohibited in Stage 1):**
  1. No fabrication of invoice, payment, wallet, or revenue-recognition events before their respective workflows exist.
  2. Fee structure creation is **never** treated as earned revenue (fee structures are purely price catalogs).
  3. No payment processing, invoice generation, wallet operations, refunds, or guardian financial self-service.

### 10.2 Downstream Vertical Stages Summary
- **Stage 2 (Invoicing):** Cohort batch invoice generator, ad-hoc billing, Bursar Invoicing Hub UI (`/dashboard/finance/invoices`), student clearance pass.
- **Stage 3 (Cashier & Receipts):** Multi-channel payment recording, confirmation lifecycle, allocation engine, Cashier Terminal UI (`/dashboard/finance/payments/new`), printable receipt viewer.
- **Stage 4 (Wallets & Family Billing):** Double-entry wallet ledger, overpayment policy options, Guardian Family Wallet UI, one-click settlement.
- **Stage 5 (Governance & Refunds):** Concession maker-checker approvals, 3-way refund engine, Approvals Desk UI (`/dashboard/finance/approvals`).
- **Stage 6 (Debtor Aging & Analytics):** Accounts receivable aging (0-90+ days), daily cashbook, Financial Analytics Dashboard, Guardian Self-Service Portal.
- **Stage 7 (E2E Hardening & Acceptance):** Full automated regression suite, double-spend concurrency stress tests, 4-role Owner manual walkthrough.

---

## 11. Testing & Acceptance Criteria

1. **Mathematical Precision & Rounding:** Zero floating-point drift across split cents/kobo using Banker's Rounding.
2. **Double-Spend & Concurrency Stress Test:** 10 parallel HTTP requests attempting simultaneous debits against the same wallet; exactly one succeeds, others rejected without negative balance.
3. **Database Immutability Assertion:** Direct raw SQL `UPDATE` or `DELETE` against `fin_receipts` or `fin_journal_entries` throws `FINANCIAL_RECORD_IMMUTABLE`.
4. **Tenant & Campus Isolation Test:** Cross-tenant queries return HTTP 403/404; class-arm campus mismatch raises `ARM_CAMPUS_MISMATCH`.
5. **Guardian Boundary Test:** Guardian cannot view invoices or allocate funds to unlinked students or wards where `isFinancialPayer = false`.

---

## 12. Outstanding Decisions, Risks & Assumptions

### 12.1 Decisions Requiring Owner / Accountant Confirmation Prior to Later Stages
1. **Fiscal Year & Period Boundaries:** Confirmation of whether the school's financial reporting calendar strictly aligns with the academic session (September to August) or the calendar year (January to December).
2. **Tax & Withholding Obligations:** Confirmation of whether tuition or optional school levies are subject to state/federal withholding tax (WHT) or value-added tax (VAT), or if all primary/secondary educational charges are legally exempt.
3. **Bad Debt Write-Off Signing Thresholds:** Specific monetary thresholds determining whether a write-off requires Bursar approval, Principal approval, or Board of Governors authorization.

### 12.2 Architectural Assumptions Preserved
1. **Double-Entry General Ledger:** Implemented via balance-sheet liability accounts for wallets and revenue/receivable accounts for tuition.
2. **Segregated Payer Wallets:** Funds are owned by individual guardians and not pooled across multiple guardians.
3. **Overpayment Default:** Excess payment defaults to `UNAPPLIED_CREDIT` unless explicitly authorized for wallet deposit or refund by the payer.
4. **Monotonic Sequences:** Monotonic numbers generated with row-level locks on committed transactions, with permanent preservation of voided records.

---

## 13. Summary & Stop Condition

This refined blueprint (v2.2.0) provides a complete, double-entry accounting architecture, strict multi-ward wallet governance, policy-controlled overpayments, vertical implementation slices, and complete evidence from legacy SchoolOS.

**Status:** Awaiting Project Owner review and explicit authorization before commencing **Finance Vertical Stage 1 (Accounting Core, Sequences & Fee Catalog)**.
