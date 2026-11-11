# SchoolOS v2 — Finance Architecture Blueprint & Parity Specification

**Document Version:** 2.1.0 (Targeted Architecture Refinement & Audit Reconciliation)  
**Status:** REFINED ARCHITECTURE APPROVED FOR PLANNING (Implementation Pending Separate Authorization)  
**Date:** 11 November 2026  
**Scope:** Complete Financial Domain, Accrual & Deferred Accounting, Payment Lifecycles, Refund Models, Multi-Guardian Governance & Unified Portals  
**Target Environment:** SchoolOS v2 (Next.js 14 App Router, NestJS API, PostgreSQL with Prisma ORM & Kernel SQL Triggers)

---

## 1. Complete Legacy Finance Evidence Index & Inspection Analysis

To establish a definitive behavioural baseline, a systematic, read-only audit of the legacy SchoolOS repository (`..\schoolOS`) was conducted. The table below indexes the inspected files, database models, controller endpoints, and frontend components, distinguishing **fully functional** workflows from **incomplete, placeholder, or orphaned** code.

### 1.1 Inspected Legacy Codebase Index

| Component Type | Legacy File Path | Inspected Symbols / Methods | Verified Operational Status | Evidence & Defect Summary |
| :--- | :--- | :--- | :---: | :--- |
| **Prisma Migration** | `packages/core-platform/prisma/migrations/20260923200000_phase4_finance_core/migration.sql` | `fin_fee_structures`, `fin_fee_items`, `fin_invoices`, `fin_invoice_line_items`, `fin_payments`, `fin_payment_allocations`, `fin_payment_receipts` | **GENUINE (SCHEMA ONLY)** | Core tables defined with tenant and school foreign keys. **Defects:** Lacks `campusId` multi-campus hierarchy; lacks general ledger accounts; lacks journal entry tables; uses raw `DECIMAL(10,2)` without Banker's rounding triggers. |
| **Hardening Migrations** | `20260923210000_phase4_finance_hardening` & `20261006_finance_phase4_1` | N/A (0-byte files) | **EMPTY PLACEHOLDERS** | Empty migration files containing zero SQL statements. |
| **API Controller** | `apps/api-gateway/src/modules/finance/controllers/finance.controller.ts` (98 lines) | `createFeeStructure`, `listFeeStructures`, `generateInvoice`, `listInvoices`, `getInvoice`, `recordPayment`, `listPayments`, `getReceipt` | **PARTIAL** | Exposes 8 basic endpoints. **Gaps:** Does NOT expose adjustments, discounts, wallet allocations, refunds, or reports. |
| **API Service** | `apps/api-gateway/src/modules/finance/services/finance.service.ts` (475 lines) | `createFeeStructure`, `listFeeStructures`, `generateInvoice`, `applyAdjustment`, `allocateWallet`, `recordPayment`, `refundPayment`, `listInvoices`, `getInvoice`, `getReceipt`, `listPayments` | **PARTIALLY ORPHANED** | Core methods implemented. **Defects:** `applyAdjustment`, `allocateWallet`, and `refundPayment` are orphaned (no HTTP route in controller); generates random invoice/receipt strings (`Math.random()`); hardcodes overpayment auto-deposit to wallet without payer consent. |
| **Dashboard Page** | `apps/web-app/src/app/dashboard/finance/page.tsx` (44 lines) | `FinanceDashboard` | **EMPTY PLACEHOLDER** | Contains zero financial metrics, charts, or summaries. Hardcodes: `// In a real app we'd fetch dashboard statistics here`. Renders 3 static navigation links. |
| **Fee Structures UI** | `apps/web-app/src/app/dashboard/finance/fee-structures/page.tsx` & `new/page.tsx` | `FeeStructuresPage`, `NewFeeStructurePage` | **GENUINE** | Functional UI for creating and listing fee templates per Class and Arm. Lacks campus scoping and term cloning. |
| **Invoices UI** | `apps/web-app/src/app/dashboard/finance/invoices/page.tsx` & `new/page.tsx` | `InvoicesPage`, `NewFeeInvoicePage` | **GENUINE (LIMITED)** | Allows generating invoices for single students selected via combobox. **Defects: No batch cohort billing UI exists anywhere in legacy.** |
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
| **Accounting Model** | Unbalanced single-entry counter (`cachedBalance` increment/decrement). | **Formal Double-Entry General Ledger:** Balance sheet assets, liabilities, unearned deferred revenue, and earned revenue accounts. | **MAJOR ADVANCEMENT:** Compliance with statutory accounting standards, zero balance drift, full auditability. |
| **Invoicing Scalability** | Single-student creation only (manual form). | **Cohort-Wide Batch Billing Engine** with background queue support, credit note reversals, and ad-hoc billing. | **MAJOR ADVANCEMENT:** High-throughput cohort billing; bills 1,000+ students in seconds with atomic rollback. |
| **Numbering Integrity** | Pseudo-random strings via `Math.random()`. | **Monotonic Transactional Sequences** with permanent auditability of all committed numbers (`INV/YYYY/NNNNN`, `RCT/YYYY/NNNNN`). | **MAJOR ADVANCEMENT:** Zero collisions, monotonic numbering, complete traceability. |
| **Payment Lifecycle** | Binary unverified insertion (`status = 'SUCCESS'`). | **Gated Multi-State Lifecycle:** `INITIATED -> PENDING_CLEARANCE -> CONFIRMED -> RECONCILED`. Invoice balances reduced strictly upon confirmation. | **MAJOR ADVANCEMENT:** Protects against unverified bank transfer alerts or unconfirmed POS slips settling debt. |
| **Overpayment Handling** | Hardcoded forced auto-deposit to student wallet. | **Policy-Controlled Disposition:** Unapplied payment credit (default), verified payer wallet deposit, payer refund, or sibling allocation. | **MAJOR ADVANCEMENT:** Respects parent intent, preserves payer traceability, prevents commingling of funds. |
| **Wallet Ownership** | Rigid student-only counter; no family concept. | **Segregated Individual Wallets:** Distinct guardian-owned wallets and student pocket-money wallets with explicit ward authorization flags. | **MAJOR ADVANCEMENT:** Solves multi-guardian and blended family edge cases; prevents unauthorized cross-student transfers. |
| **Refund Architecture** | Orphaned backend method; no UI. | **Comprehensive 3-Way Refund Engine:** Wallet-balance refund, unapplied payment refund, and paid invoice credit-note refund with maker-checker approval. | **MAJOR ADVANCEMENT:** Complete financial paper trail; preserves historical records permanently. |
| **Debtor & Arrears Mgmt** | None (manual inspection of invoice table). | **Real-Time Aging Analysis** (Current, 1-30, 31-60, 61-90, 90+ days) with automated collection statements. | **MAJOR ADVANCEMENT:** Real-time school debt monitoring and aging analysis. |
| **Guardian Portal Access** | None (internal staff only). | **Unified Responsive Guardian Portal:** Consolidated family statements, online payments, and instant receipt downloads. | **MAJOR ADVANCEMENT:** Full parent self-service and billing transparency. |
| **Student Fee Clearance** | None. | **Configurable Student Clearance Card:** Read-only exam pass verification linked to CBT and report cards (hides raw debt figures). | **MAJOR ADVANCEMENT:** Enforces exam eligibility without exposing sensitive debt to minors. |

---

## 3. Transactional Numbering & Sequence Auditability

### 3.1 Clarification on PostgreSQL Sequences & Aborted Transactions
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

## 4. Complete Accounting Treatment & Double-Entry General Ledger

### 4.1 General Ledger Chart of Accounts (COA)
SchoolOS v2 models every financial balance as an account in the school's general ledger:

| Account Code | Account Name | Category | Normal Balance | Purpose & Accounting Role |
| :--- | :--- | :--- | :---: | :--- |
| **`1010`** | School Operating Bank Account | Asset | Debit | Liquid funds deposited in verified school bank accounts. |
| **`1020`** | Cash-in-Hand / Cashier Till | Asset | Debit | Physical cash collected at the bursary cashier desk. |
| **`1200`** | Accounts Receivable (Student Debtors) | Asset | Debit | Outstanding fees legally owed by enrolled students/guardians. |
| **`2010`** | Stored-Value Wallet Liability | Liability | Credit | Customer funds held in trust by the school awaiting allocation or refund. |
| **`2020`** | Unapplied Payments Clearing | Liability | Credit | Overpayments or unallocated receipts held temporarily before disposition. |
| **`2030`** | Deferred Revenue (Unearned Term Fees) | Liability | Credit | Fees billed in advance before the educational service period is delivered. |
| **`2040`** | Refund Payable / Pending Disbursal | Liability | Credit | Approved refunds queued for bank transfer or cash disbursement. |
| **`4010`** | Earned Tuition Fee Revenue | Revenue | Credit | Recognized educational revenue earned across the academic term. |
| **`4020`** | Earned Levies & Facility Revenue | Revenue | Credit | Recognized revenue for development levies, sports, and laboratories. |
| **`4090`** | Earned Point-of-Sale / Direct Revenue| Revenue | Credit | Immediate sales revenue (uniforms, textbooks delivered at purchase). |
| **`5010`** | Approved Scholarships & Concessions | Contra-Revenue| Debit | Authorized fee reductions, staff rebates, and merit scholarships. |
| **`5020`** | Bad Debt & Write-Off Expense | Expense | Debit | Uncollectable student arrears formally written off by administration. |

---

### 4.2 Distinguishing Billing from Revenue Recognition
A fundamental requirement of school accounting is distinguishing **billing (invoicing)** from **revenue recognition**:
- When a termly invoice is issued prior to or at the start of an academic term, the educational service has not yet been delivered. Recognizing 100% of tuition as earned revenue immediately on billing distorts financial statements.
- **Accrual / Deferred Accounting Standard:**
  1. **Upon Advance Invoice Issuance:** The system debits Accounts Receivable and credits **Deferred Revenue (`Account 2030`)**.
  2. **Upon Service Delivery (Revenue Recognition Event):** At term opening or ratably across the term according to school accounting policy, the system posts a recognition entry debiting **Deferred Revenue (`Account 2030`)** and crediting **Earned Tuition Revenue (`Account 4010`)**.
  3. **Immediate Direct Charges:** Invoices for physical goods delivered immediately (e.g. uniform kits, stationery) credit **Earned Sales Revenue (`Account 4090`)** directly.

---

### 4.3 Comprehensive Accounting Events & Balanced Journal Entries

```mermaid
classDiagram
    class FinJournalEntry {
        +UUID id
        +String entryNumber
        +DateTime postingDate
        +String eventType
        +Boolean isBalanced
    }
    class FinJournalLine {
        +UUID id
        +UUID accountId
        +Decimal debitAmount
        +Decimal creditAmount
        +String memo
    }
    FinJournalEntry "1" *-- "2..*" FinJournalLine : contains
```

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

---

## 5. Payment Lifecycle & Channel Confirmation Characteristics

To ensure that unverified payments never prematurely settle student invoices or issue official receipts, SchoolOS v2 establishes a gated payment lifecycle:

```mermaid
stateDiagram-v2
    [*] --> INITIATED : Payment Ingested / Created
    INITIATED --> PENDING_CLEARANCE : Awaiting Verification
    PENDING_CLEARANCE --> CONFIRMED : Channel Verification Successful
    PENDING_CLEARANCE --> FAILED : Payment Rejected / Bounced
    CONFIRMED --> RECONCILED : Matched in Bank Reconciliation
    CONFIRMED --> REVERSED : Chargeback / Dishonoured Draft
    CONFIRMED --> REFUNDED : Approved Refund Executed
    FAILED --> [*]
    REVERSED --> [*]
    REFUNDED --> [*]
```

### 5.1 Channel-Specific Confirmation Rules

1. **Cash Payments (`CASH`):**
   - *Confirmation:* Confirmed immediately upon physical cash handover and cashier electronic submission (`CASHIER_VERIFIED`).
   - *Invoice Settlement:* Invoice balance reduced immediately; official receipt generated immediately.
2. **Manual Bank Transfers (`BANK_TRANSFER`):**
   - *Initial State:* Placed in `PENDING_CLEARANCE`.
   - *Confirmation Gate:* Requires bursar verification against the school's bank statement or live banking portal (`BURSAR_CLEARED`).
   - *Strict Rule:* **Invoices remain unpaid and receipts are NOT generated while in `PENDING_CLEARANCE`.**
3. **Point of Sale (`POS`):**
   - *Initial State:* `POS_PENDING` with terminal reference and merchant ID.
   - *Confirmation:* Confirmed upon cashier matching the terminal authorization code against the transaction record (`POS_SETTLED`).
4. **Online Payment Gateway (`ONLINE_GATEWAY` - Paystack / Flutterwave / Monnify):**
   - *Initial State:* `GATEWAY_PENDING` upon checkout initiation.
   - *Confirmation:* Confirmed strictly upon receipt of a cryptographically verified webhook containing `status: 'success'` and matching transaction reference (`GATEWAY_SETTLED`).
   - *Idempotency:* Webhooks enforce `idempotencyKey = gateway_reference` to prevent double-crediting on gateway retries.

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
1. **Wallet Stored-Value Refund:** Unspent funds returned to the owning guardian. Debits `Account 2010` and credits `Account 2040 (Refund Payable)`. Payer traceability points directly to the wallet owner.
2. **Unapplied Overpayment Refund:** Excess payment held in `Account 2020` refunded before invoice allocation. Payer traceability points directly to the bank transaction reference.
3. **Settled Invoice Fee Refund (Withdrawal / Subject Drop):** Student withdraws after invoice was already settled. Requires an approved **Credit Note (`CRN`)** reversing revenue/deferred revenue to AR, converting the cleared invoice payment into an overpayment credit, and disbursing the refund from `Account 2040`.

### 6.2 Governance & Disbursal Controls
- **Maker-Checker Workflow:** Bursar initiates refund ticket; School Principal or Tenant Administrator reviews and authorizes; Cashier/Finance Officer logs bank transfer proof.
- **Provider Confirmation:** Online gateway refunds are submitted via gateway refund APIs where supported, logging the gateway refund ID.
- **Failure Recovery:** If a bank transfer fails or bounces, the refund record transitions to `FAILED`, and the liability is reversed back to the original wallet or unapplied clearing account.

---

## 7. Multi-Guardian Authorization & Family Custody Governance

To prevent unauthorized financial operations or fund commingling in blended families:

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

### 7.1 Granular Authority Flags in `student_guardians`
Ordinary ward linkage does **not** automatically grant complete financial authority. The `student_guardians` junction table contains explicit financial permission flags:
- `isFinancialPayer` (Boolean): Authorized to view invoices and make direct payments for this ward.
- `canViewFinancialStatement` (Boolean): Authorized to inspect billing history and download receipts.
- `canAllocateWallet` (Boolean): Authorized to use their own personal wallet funds to settle this ward's debt.

### 7.2 Strict Segregation & Revocation Safeguards
1. **Zero Commingling:** Guardian A and Guardian B have separate wallets. Guardian B can **never** view, debit, or withdraw funds from Guardian A's wallet.
2. **Revocation Workflow:** If a school administrator or court order revokes a guardian's financial authority or ward linkage:
   - System immediately sets `isFinancialPayer = false` and `canAllocateWallet = false`.
   - The revoked guardian is immediately blocked from viewing that ward's invoices, balances, or statements.
   - **Historical Invariance:** Past payments, receipts, and allocations made by the guardian remain permanently intact with original attribution for legal records.
   - **Wallet Retention:** Any unspent balance in the guardian's wallet remains strictly in their wallet (it is their personal property and is not transferred to the student or other parent).

---

## 8. Unified Portal Architecture (Guardian & Student Integration)

In accordance with core SchoolOS v2 architecture, Finance integrates directly into the **single, unified responsive portal** (`/dashboard/finance`):

```mermaid
flowchart TD
    USER["Authenticated Session (/dashboard/finance)"] --> ROLE{"Evaluate Role:"}
    
    ROLE -->|SCHOOL_ADMIN / BURSAR| BURSAR_VIEW["Bursar & Administrator Hub:<br/>- Fee Catalog & Structure Editor<br/>- Cohort Batch Invoicing Engine<br/>- Cashier Payment & Allocation Terminal<br/>- Wallet Admin & Concessions Desk<br/>- Debtor Aging (0-90+ Days) & Cashbook"]
    
    ROLE -->|GUARDIAN| GUARDIAN_VIEW["Guardian Self-Service Portal:<br/>- Consolidated Multi-Ward Family Statement<br/>- Ward Selector (Tuition, Levies, Electives)<br/>- Personal Family Wallet (Top-Up, One-Click Pay)<br/>- Official PDF Receipt Archive"]
    
    ROLE -->|STUDENT| STUDENT_VIEW["Student Examination Clearance Card:<br/>- Read-Only 'Cleared for Exams' Pass<br/>- Raw Debt & Invoices Strictly Concealed<br/>- Configurable by School Administration"]
```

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

## 10. Revised 7-Stage Vertical Implementation Roadmap

To avoid postponing all UI integration until the end, Finance implementation is partitioned into **seven vertical functional slices**. Each stage delivers a complete capability (**Database Schema + API Services + UI Workspace + Automated Tests**) before dependent stages proceed:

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

### Stage Summary
- **Stage 1 (Core & Catalog):** Chart of accounts, general ledger, fee structure catalog API and UI (`/dashboard/finance/fee-structures`).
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

1. **Decision — Double-Entry General Ledger:** Implemented via balance-sheet liability accounts for wallets and revenue/receivable accounts for tuition. Guarantees mathematical equality between bank deposits and student debt reductions.
2. **Decision — Segregated Payer Wallets:** Funds are owned by individual guardians and not pooled across multiple guardians. A guardian may allocate funds to any of their verified active wards.
3. **Decision — Overpayment Default:** Excess payment defaults to `UNAPPLIED_CREDIT` unless explicitly authorized for wallet deposit or refund by the payer.
4. **Decision — Monotonic Sequence Numbering:** Monotonic numbers generated with row-level locks and gap audit tracking, providing verifiable numbering without risking blocked database threads.

---

## 13. Summary & Stop Condition

This refined blueprint provides a complete, double-entry accounting architecture, strict multi-ward wallet governance, policy-controlled overpayments, vertical implementation slices, and complete evidence from legacy SchoolOS.

**Status:** Awaiting Project Owner review and explicit authorization before commencing **Finance Vertical Stage 1 (Accounting Core, Sequences & Fee Catalog)**.
