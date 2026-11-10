# SchoolOS v2 — Finance Architecture Blueprint & Parity Specification

**Document Version:** 2.0.0 (Refined Architecture & Evidence Review)  
**Status:** ARCHITECTURE APPROVED FOR PLANNING (Implementation Pending Separate Authorization)  
**Date:** 11 November 2026  
**Scope:** Complete Financial Domain, Double-Entry Accounting, Stored-Value Wallets, Governance & Unified Portals  
**Target Architecture:** Next.js 14 App Router, NestJS API, PostgreSQL (Prisma ORM & Kernel SQL Triggers)

---

## 1. Evidence-Backed Complete Legacy Finance Inventory

A comprehensive, read-only inspection of legacy SchoolOS was conducted across its backend module (`..\schoolOS\apps\api-gateway\src\modules\finance`), frontend pages (`..\schoolOS\apps\web-app\src\app\dashboard\finance`), selector hooks (`..\schoolOS\apps\web-app\src\hooks\useFinanceSelectors.ts`), and database migrations (`..\schoolOS\packages\core-platform\prisma\migrations\20260923200000_phase4_finance_core`).

The inventory below distinguishes **genuinely implemented and functional** capabilities from **incomplete, placeholder, or orphaned** components.

```mermaid
graph TD
    subgraph "Legacy Functional Surface"
        FS["Fee Structures<br/>(Create, List)"]
        INV["Single Invoices<br/>(Generate, List, View)"]
        PAY["Payment Recording<br/>(Allocate to Invoices)"]
        RCT["Receipt Viewing<br/>(Print Layout)"]
    end

    subgraph "Orphaned in Service (No HTTP Route / No UI)"
        ADJ["applyAdjustment()<br/>(No controller route, no UI)"]
        WAL["allocateWallet()<br/>(No controller route, no UI)"]
        REF["refundPayment()<br/>(No controller route, no UI)"]
    end

    subgraph "Completely Absent from Legacy"
        BATCH["Cohort Batch Invoicing"]
        LEDGER["Double-Entry Accounting"]
        FAMWAL["Family / Multi-Ward Wallet"]
        GUARDIAN["Guardian Portal / Self-Service"]
        DEBT["Debtor Aging (0-30, 31-60, 61-90, 90+)"]
        REPORTS["Financial Analytics / Cashbook"]
        CAMPUS["Multi-Campus Hierarchy"]
        SEQ["Gap-Tracked Monotonic Numbering"]
    end

    FS --> INV --> PAY --> RCT
    style FS fill:#10B981,stroke:#059669,color:#fff
    style INV fill:#10B981,stroke:#059669,color:#fff
    style PAY fill:#10B981,stroke:#059669,color:#fff
    style RCT fill:#10B981,stroke:#059669,color:#fff
    style ADJ fill:#F59E0B,stroke:#D97706,color:#fff
    style WAL fill:#F59E0B,stroke:#D97706,color:#fff
    style REF fill:#F59E0B,stroke:#D97706,color:#fff
    style BATCH fill:#EF4444,stroke:#DC2626,color:#fff
    style LEDGER fill:#EF4444,stroke:#DC2626,color:#fff
    style FAMWAL fill:#EF4444,stroke:#DC2626,color:#fff
    style GUARDIAN fill:#EF4444,stroke:#DC2626,color:#fff
    style DEBT fill:#EF4444,stroke:#DC2626,color:#fff
    style REPORTS fill:#EF4444,stroke:#DC2626,color:#fff
    style CAMPUS fill:#EF4444,stroke:#DC2626,color:#fff
    style SEQ fill:#EF4444,stroke:#DC2626,color:#fff
```

### Detailed Functional Evidence Breakdown

| Feature / Subsystem | Location in Legacy Codebase | Operational Status | Evidence & Defect Analysis |
| :--- | :--- | :---: | :--- |
| **Finance Landing Dashboard** | `apps/web-app/src/app/dashboard/finance/page.tsx` | **PLACEHOLDER STUB** | Contains zero financial metrics, charts, or summaries. Hardcodes: `// In a real app we'd fetch dashboard statistics here`. Renders only 3 static links to subpages. |
| **Fee Structure Catalog** | `finance.controller.ts:16-32`, `finance.service.ts:19-54`, `fee-structures/page.tsx`, `fee-structures/new/page.tsx` | **GENUINE** | Creates templates (`name`, `academicYearId`, `termId`, `classId`) with itemized amounts and mandatory flags. **Limitations:** Lacks campus scoping; no clone-across-terms wizard; amounts stored without decimal precision guards. |
| **Invoice Generation (Single)** | `finance.controller.ts:34-42`, `finance.service.ts:56-112`, `invoices/new/page.tsx` | **GENUINE (LIMITED)** | Allows selecting a student via combobox, picking academic year/term, and creating an invoice. **Defects:** Generates pseudo-random strings (`Math.random().toString(36)`) for `invoiceNumber`. **No batch cohort generation UI exists.** |
| **Invoice Listing & Details** | `finance.controller.ts:44-63`, `finance.service.ts:413-452`, `invoices/page.tsx` | **GENUINE** | Renders table with status badges (`DRAFT`, `ISSUED`, `PARTIAL`, `PAID`). Basic client filtering. |
| **Payment Recording** | `finance.controller.ts:65-73`, `finance.service.ts:218-353`, `payments/new/page.tsx` | **GENUINE (DEFECTIVE)** | Requires manual input of raw `studentId` string in a text input. Selects checkboxes of issued invoices and allocates payment. **Defects:** Hardcoded auto-routing of overpayment to student wallet; no unapplied payment option; no idempotency keys. |
| **Official Receipts** | `finance.controller.ts:85-93`, `finance.service.ts:454-464`, `receipts/[id]/page.tsx` | **GENUINE** | Renders HTML receipt and calls `window.print()`. Shows billed student and allocation breakdown. **Defects:** Unformatted random receipt number; no digital signature or tamper-evident verification token. |
| **Fee Adjustments / Discounts** | `finance.service.ts:114-161` | **ORPHANED IN SERVICE** | `applyAdjustment()` exists in `FinanceService` but is **not exposed** in `FinanceController` and has zero UI representation in `web-app`. Completely inaccessible to users. |
| **Wallet Allocation to Invoice** | `finance.service.ts:163-216` | **ORPHANED IN SERVICE** | `allocateWallet()` exists in `FinanceService` but is **not exposed** in `FinanceController` and has zero UI representation. Users cannot spend wallet funds. |
| **Payment Refunds** | `finance.service.ts:355-411` | **ORPHANED IN SERVICE** | `refundPayment()` exists in `FinanceService` but is **not exposed** in `FinanceController` and has zero UI representation. |
| **Debtor Aging & Arrears** | N/A | **ABSENT** | Zero code, database tables, or views exist for aged accounts receivable (0-30, 31-60, 61-90, 90+ days). |
| **Financial Reporting / Cashbook**| N/A | **ABSENT** | Zero reporting endpoints exist. No daily collection summary, revenue recognition, or reconciliation statements. |
| **Guardian Portal Integration** | N/A | **ABSENT** | All controllers require internal workspace context. Zero endpoints or views exist for guardians to inspect fees, make payments, or download receipts. |
| **Student Fee Clearance** | N/A | **ABSENT** | Zero integration with student identity or CBT/report card examination clearance. |
| **Multi-Campus Hierarchy** | N/A | **ABSENT** | All legacy tables link to `tenantId` and `schoolId` only. No `campusId` exists in fee structures, invoices, or payments. |

---

## 2. Legacy-to-v2 Parity & Improvement Matrix

SchoolOS v2 will not replicate legacy shortcomings. The table below outlines how v2 elevates legacy behaviour into production-grade, auditable software:

| Dimension | Legacy SchoolOS (Reference) | SchoolOS v2 Architecture | Business & Operational Impact |
| :--- | :--- | :--- | :--- |
| **Invoicing Scalability** | Single student generation only (manual form). | **Cohort-Wide Batch Billing Engine** with background queue support, credit note reversals, and ad-hoc billing. | Bursar can bill an entire school (1,000+ students) in seconds with atomic rollback on failure. |
| **Accounting Model** | Unbalanced single-entry counter (`cachedBalance` increment/decrement). | **Formal Double-Entry General Ledger:** Immutable journal entries, balanced debits/credits, and verified liability accounts. | Eliminates untracked funds, satisfies statutory audit standards, guarantees zero balance drift. |
| **Numbering Integrity** | `Math.random().toString(36)` collision risk. | **Monotonic Transactional Sequences** with gap-tracking audits (`INV/2026/00001`, `RCT/2026/00001`, `WAL/2026/00001`). | Audit-compliant, professional, predictable numbering with zero collisions. |
| **Overpayment Handling** | Forced auto-deposit to student wallet. | **Policy-Controlled Disposition:** Unapplied payment credit, verified payer wallet deposit, direct refund, or approved sibling allocation. | Preserves payer traceability, respects parent intent, prevents commingling of funds. |
| **Wallet Ownership** | Rigid student-only account; no family concept. | **Segregated Payer Wallets:** Guardian-owned family wallets (allocatable across authorized wards) and Student pocket-money wallets. | Solves multi-guardian and blended family edge cases; prevents unauthorized cross-student transfers. |
| **Concessions & Waivers** | Direct unchecked balance reduction. | **Maker-Checker Governance:** Formal concession application, document verification, bursar review, and administrator approval. | Prevents bursary fraud, tracks scholarship quotas, enforces financial delegation limits. |
| **Debtor & Arrears Mgmt** | None (manual inspection of invoice table). | **Real-Time Aging Analysis** (Current, 1-30, 31-60, 61-90, 90+ days) with automated collection statements. | Reduces bad debts, provides immediate visibility into school cash flow and outstanding fees. |
| **Guardian Self-Service** | None (parent must visit bursary physically). | **Unified Responsive Guardian Portal:** Consolidated family statements, online card/transfer payments, and instant receipt downloads. | Drastically improves fee collection speed and eliminates administrative counter bottlenecks. |
| **Student Fee Clearance** | None. | **Configurable Student Clearance Card:** Read-only exam pass verification linked to CBT and report card release rules. | Enforces exam fee eligibility without exposing sensitive family debt figures to minors. |
| **Multi-Campus Isolation** | None (school-wide flat fees only). | **Strict Multi-Campus Hierarchy:** Campus-scoped fee schedules (e.g. Day vs. Boarding campus), campus collection reports. | Accommodates multi-campus institutions with differentiated facility fees. |

---

## 3. Existing v2 Foundation & Confirmed Gaps

### 3.1 Reusable v2 Core Services
SchoolOS v2 already possesses hardened enterprise foundations that the Finance module will leverage directly:
1. **Multi-Tenant Session & RBAC:** NestJS `AuthGuard`, `TenantMembership`, `PlatformRole` (`SUPER_ADMIN`, `TENANT_ADMIN`, `SCHOOL_ADMIN`, `TEACHER`, `GUARDIAN`, `STUDENT`), and `UserSchoolAccess`.
2. **Hierarchy & Entity Core:** `tenants`, `schools`, `campuses`, `academic_years`, `academic_terms`, `classes`, and `class_arms`.
3. **Student & Guardian Identity:** `students`, `guardians`, and `student_guardians` junction table (storing explicit relationships and permissions).
4. **Sequence Engine:** `SchoolSequence` model with atomic row locking (`prefix`, `year`, `currentValue`) in `packages/database`.
5. **School Branding Infrastructure:** `school_brandings` table (official school logo, motto, hex colors, and formal address for receipts).

### 3.2 Confirmed Implementation Gaps (To be built)
- **Database:** Zero Finance tables exist in `packages/database/prisma/schema.prisma`.
- **Backend API:** Zero Finance modules, controllers, or services exist in `apps/api/src/modules`.
- **Frontend UI:** Zero Finance pages or navigation items exist in `apps/web/src/app/dashboard`.

---

## 4. Refined Finance Domain & Database Architecture

### 4.1 Fixed-Point Arithmetic & Currency Standard
- **Data Type:** All monetary amounts are stored as `DECIMAL(14, 2)` in PostgreSQL.
- **Rounding Standard:** Banker's Rounding (`ROUND_HALF_EVEN`) applied strictly at transaction settlement.
- **Currency Scope:** Defaults to `NGN` (Nigerian Naira) with multi-currency isolation fields per tenant.

### 4.2 Entity Lifecycles & State Transitions

```mermaid
stateDiagram-v2
    [*] --> DRAFT : Create Invoice
    DRAFT --> ISSUED : Finalize / Issue
    DRAFT --> VOID : Cancel Draft
    ISSUED --> PARTIALLY_PAID : Allocation < Total
    PARTIALLY_PAID --> PAID : Allocation >= Total
    ISSUED --> PAID : Full Payment
    ISSUED --> VOID : Administrative Void (Requires Reason)
    PARTIALLY_PAID --> VOID : Super Admin Void (Reverses Allocations)
    PAID --> [*]
    VOID --> [*]
```

- **Invoices:** Forward-only progression (`DRAFT -> ISSUED -> PARTIALLY_PAID -> PAID`). Voiding an invoice with existing payments triggers automatic reversal of associated payment allocations back to unapplied credits.
- **Payments:** `PENDING -> SUCCESS -> RECONCILED | REVERSED | REFUNDED`. A `SUCCESS` payment is immutable; corrections occur via explicit reversal entries.
- **Receipts:** Generated strictly upon `FinPayment` reaching `SUCCESS`. Contains a SHA-256 verification token and is protected against database modification by a PostgreSQL trigger.

---

## 5. Complete Accounting & Stored-Value Wallet Architecture

### 5.1 General Ledger & Chart of Accounts (COA)
SchoolOS v2 implements a formal double-entry general ledger. Every financial transaction generates a balanced `FinJournalEntry` with equal debits and credits across established balance-sheet accounts:

```mermaid
classDiagram
    class FinJournalEntry {
        +UUID id
        +String entryNumber
        +DateTime postingDate
        +String description
        +JournalSource source
        +Boolean isBalanced
    }
    class FinJournalLine {
        +UUID id
        +UUID accountId
        +Decimal debitAmount
        +Decimal creditAmount
        +String memo
    }
    class FinAccount {
        +UUID id
        +String accountCode
        +String name
        +AccountType type
    }
    FinJournalEntry "1" *-- "2..*" FinJournalLine : contains
    FinAccount "1" <-- "many" FinJournalLine : references
```

#### Standard Chart of Accounts Mapping

| Account Code | Account Name | Account Category | Debit Operation | Credit Operation |
| :--- | :--- | :--- | :--- | :--- |
| **`1010`** | School Operating Bank Account | Asset | Money deposited into school bank | Money disbursed / refunded |
| **`1020`** | Cash-in-Hand / Cashier Till | Asset | Cash received at bursary | Cash banked or disbursed |
| **`1200`** | Accounts Receivable (Tuition Debtors) | Asset | Invoices issued to students | Payments / adjustments applied |
| **`2010`** | Stored-Value Wallet Liability | Liability | Wallet funds debited for invoice or refund | Top-up received from payer |
| **`2020`** | Unapplied Payments Clearing Account | Liability | Overpayment allocated to invoice | Overpayment received without wallet direction |
| **`4010`** | Tuition Fee Revenue | Revenue | Billing reversal / credit note | Invoices issued for tuition |
| **`4020`** | Development & Facility Levies | Revenue | Billing reversal / credit note | Invoices issued for levies |
| **`5010`** | Approved Scholarships & Concessions | Contra-Revenue | Concession approved on invoice | Concession cancelled / revoked |

---

### 5.2 Wallet Ownership, Multi-Guardian & Multi-Ward Cardinality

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

1. **Strict Ownership Boundary:**
   - A `FinWallet` is owned by exactly **one authenticated identity**: either a specific `Guardian` (`guardianId`) or an individual `Student` (`studentId`).
   - Multiple guardians (e.g. Mother and Father) have **separate, independent wallets**. Funds are never pooled into an untraceable shared pool.
2. **Multi-Ward Allocation Governance:**
   - A Guardian who owns `Wallet_A` may allocate stored funds to **any active student** linked to them via the `student_guardians` table where `isFinancialPayer: true`.
   - The system checks at the database transaction level:
     ```sql
     EXISTS (SELECT 1 FROM student_guardians WHERE guardianId = wallet.guardianId AND studentId = invoice.studentId)
     ```
   - Money is never automatically transferred between siblings without explicit, authenticated guardian authorization.
3. **Refunds & Traceability:**
   - Any withdrawal or refund from `Wallet_A` must be disbursed strictly to Guardian A's verified account. Guardian B cannot request or receive refunds from Guardian A's wallet.

---

### 5.3 Policy-Controlled Overpayment Handling

When a recorded payment of ₦150,000 exceeds the selected invoices' outstanding total of ₦120,000, the remaining ₦30,000 excess is resolved according to the school's configured `OverpaymentPolicy`:

```mermaid
flowchart TD
    PAY["Payment Ingested: ₦150,000<br/>Target Invoices: ₦120,000"] --> ALLOC["Allocate ₦120,000 to Invoices<br/>(Invoices Marked PAID)"]
    ALLOC --> EXCESS{"Excess ₦30,000 Detected<br/>Evaluate Policy:"}
    
    EXCESS -->|Policy A: Unapplied Credit| UNAPP["Credit FinPaymentAllocation<br/>as UNAPPLIED_CREDIT (Account 2020)<br/>Payer Retains Float"]
    EXCESS -->|Policy B: Wallet Deposit| WAL["Credit FinWalletTransaction<br/>(TOPUP_CREDIT on Payer Wallet)<br/>Account 2010"]
    EXCESS -->|Policy C: Payer Refund| REF["Queue FinRefund<br/>(Requires Bursar Disbursal)<br/>Account 1010"]
    EXCESS -->|Policy D: Cascade to Sibling| SIB["Prompt / Allocate to Verified<br/>Sibling Invoices (Account 1200)"]
```

1. **Option A: `UNAPPLIED_CREDIT` (Default):**
   - The excess is recorded as an unapplied balance on the payment record itself, credited to `Account 2020 (Unapplied Payments Clearing)`.
   - It appears prominently on the student's billing statement as an unallocated credit and can be applied to subsequent term invoices by the bursar.
2. **Option B: `CREDIT_OWNER_WALLET`:**
   - Permitted only when the payer is an authenticated user with an active wallet, or when the payment was submitted via the Guardian Portal with the explicit checkbox: *"Credit any overpayment to my family wallet"*.
   - Generates a balanced `TOPUP_CREDIT` ledger entry in `fin_wallet_transactions`.
3. **Option C: `FLAG_FOR_REFUND`:**
   - Automatically opens a pending refund record in `fin_refunds` attributed to the original payer, awaiting administrative review and bank transfer disbursement.
4. **Option D: `CASCADE_TO_SIBLINGS`:**
   - Available only during multi-student bursary cashier workflows when the bursar confirms the guardian's explicit instruction to apply the remainder to a sibling's open invoice.

---

## 6. Guardian and Student Financial Workflows

### 6.1 Guardian Portal Experience (Self-Service)
Guardians navigate to `/dashboard/finance` and experience a specialized, family-centric workspace:
1. **Consolidated Statement:** View the total outstanding balance across all wards enrolled in the school.
2. **Ward Billing Selector:** Switch between linked wards to view itemized breakdown of tuition, levies, and optional fees.
3. **Wallet Management:**
   - Inspect family wallet balance and ledger history.
   - Top-up wallet via online card, direct bank transfer, or virtual account.
4. **Invoice Settlement:**
   - Select one or more outstanding invoices across any linked wards.
   - Click *"Pay from Wallet"* (instant settlement) or *"Pay with Card"*.
5. **Receipt Archive:** Instant access to tamper-evident official PDF receipts for every completed payment.

### 6.2 Student Clearance Experience (Configurable & Read-Only)
School administrators can configure whether students have visibility into their financial status:
- **When Enabled:** Students see a dignified **Financial Clearance Card** under their academic dashboard:
  - *"Status: Cleared for Second Term Examinations"* (Green badge with downloadable Clearance Slip).
  - *"Status: Pending Clearance — Contact Bursary"* (Neutral warning; does NOT display raw debt amounts to protect students from embarrassment).
- **Security Constraint:** Students have **zero access** to payment records, fee structure definitions, or adjustment applications. All mutating finance APIs return HTTP 403 Forbidden for Student roles.

---

## 7. Authorization, Tenant & Campus Security Architecture

### 7.1 Role-Based Permissions Matrix

| API Operation / Resource | Super Admin | School Admin | Bursar / Finance | Teacher | Guardian | Student |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **Manage Fee Structures** | Full | Full | Read/Write | None | None | None |
| **Generate Batch Invoices** | Full | Full | Execute | None | None | None |
| **Void Issued Invoices** | Full | Full (w/ Reason)| None | None | None | None |
| **Record Cashier Payments** | Full | Full | Full | None | None | None |
| **Apply / Approve Concessions**| Approve | Approve | Submit Only | None | None | None |
| **View Financial Reports & Aging**| Full | Full | Full | None | None | None |
| **View Linked Ward Invoices** | Full | Full | Full | None | Linked Only | Own Only (Read) |
| **Pay Wards via Wallet/Card** | None | None | None | None | Linked Only | None |
| **Disburse Financial Refunds** | Approve | Approve | Submit Only | None | None | None |

### 7.2 Database-Level Multi-Tenant Security Rules
1. **Composite Tenant Constraints:** Every finance table incorporates `@@unique([tenantId, schoolId, id])` and `@@index([tenantId, schoolId])`.
2. **PostgreSQL Immutability Triggers:** Direct SQL `UPDATE` and `DELETE` on finalized tables (`fin_receipts`, `fin_wallet_transactions`, `fin_journal_entries`, `fin_audit_logs`) will be aborted by PostgreSQL triggers:
   ```sql
   CREATE OR REPLACE FUNCTION trg_enforce_finance_immutability()
   RETURNS TRIGGER AS $$
   BEGIN
     RAISE EXCEPTION 'FINANCIAL_RECORD_IMMUTABLE: Audited financial records cannot be updated or deleted.';
   END;
   $$ LANGUAGE plpgsql;
   ```
3. **Concurrency Locking Order:** To eliminate deadlocks during concurrent payment and wallet operations, transactions lock records in fixed alphabetical hierarchy:
   $$\text{Wallet} \longrightarrow \text{Invoices (ordered by ID ASC)} \longrightarrow \text{Payment} \longrightarrow \text{Allocations} \longrightarrow \text{Receipt}$$

---

## 8. API Contracts & Technical Specifications

### Core Financial Operations Specification

#### 1. Batch Cohort Invoice Generation (`POST /api/v1/finance/invoices/generate-batch`)
- **Authorized Roles:** `SUPER_ADMIN`, `SCHOOL_ADMIN`, `BURSAR`.
- **Request Body:**
  ```json
  {
    "schoolId": "UUID",
    "academicYearId": "UUID",
    "termId": "UUID",
    "classId": "UUID",
    "classArmId": "UUID | null",
    "campusId": "UUID | null",
    "feeStructureId": "UUID",
    "dueDate": "2026-12-15",
    "idempotencyKey": "BATCH-INV-SS1-T2-2026"
  }
  ```
- **Validation Rules:**
  - `dueDate` must be a valid future calendar date.
  - Target cohort must have active enrollments (`EnrollmentStatus.ACTIVE`).
  - Idempotency key prevents duplicate batch billing for the same class and term.
- **Transaction Boundary:** PostgreSQL transaction wrapping invoice generation, line-item insertion, and journal entry posting (`Debit 1200 / Credit 4010`).
- **Failure Conditions:** `400 Bad Request` (Empty cohort), `409 Conflict` (Batch already run for this idempotency key), `404 Not Found` (Fee structure missing).

#### 2. Record Payment & Allocate (`POST /api/v1/finance/payments/record`)
- **Authorized Roles:** `SUPER_ADMIN`, `SCHOOL_ADMIN`, `BURSAR`.
- **Request Body:**
  ```json
  {
    "schoolId": "UUID",
    "studentId": "UUID",
    "payerGuardianId": "UUID | null",
    "amount": 150000.00,
    "paymentMethod": "BANK_TRANSFER",
    "channelReference": "ZENITH-NIP-99881122",
    "allocations": [
      { "invoiceId": "INV-UUID-1", "amount": 120000.00 }
    ],
    "overpaymentDisposition": "UNAPPLIED_CREDIT",
    "idempotencyKey": "PAY-2026-99881122"
  }
  ```
- **Validation Rules:**
  - `amount > 0` and matches sum of allocations + excess.
  - Invoices must belong to the specified student, school, and tenant.
  - Acquires row-level locks on target invoices (`SELECT ... FOR UPDATE`).
- **Audit & Side Effects:**
  - Creates `FinPayment` and `FinPaymentAllocation` records.
  - Updates invoice `paidAmount` and status (`PAID` or `PARTIALLY_PAID`).
  - Posts journal entries (`Debit 1010 / Credit 1200 & Credit 2020`).
  - Generates authoritative `FinReceipt` with monotonic sequence.

#### 3. Wallet Settlement of Invoice (`POST /api/v1/finance/wallets/:id/allocate`)
- **Authorized Roles:** `GUARDIAN` (owner only), `BURSAR`, `SCHOOL_ADMIN`.
- **Request Body:**
  ```json
  {
    "invoiceId": "UUID",
    "amount": 50000.00,
    "idempotencyKey": "WAL-ALLOC-INV-8899"
  }
  ```
- **Validation Rules:**
  - Locks wallet row `FOR UPDATE`.
  - Asserts `wallet.cachedBalance >= amount`.
  - Asserts caller is the wallet owner or authorized school bursar.
  - Asserts wallet owner is linked to the invoice's student.
- **Audit & Ledger Entries:**
  - Posts `FinWalletTransaction` (`INVOICE_DEBIT`).
  - Creates `FinWalletAllocation`.
  - Posts journal entry (`Debit 2010 / Credit 1200`).
  - Generates receipt.

---

## 9. Financial Integrity, Sequences & Reconciliation

### 9.1 Sequence Numbering & Gap-Tracking Reality
PostgreSQL sequences guarantee uniqueness and monotonic allocation, but rollback of cancelled transactions can introduce numerical gaps. In financial software, auditors require either gapless numbering or an **audited sequence journal**.

**SchoolOS v2 Monotonic Numbering Architecture:**
1. Sequence values are generated inside the database transaction using `SchoolSequence` with row-level locks (`SELECT currentValue FROM school_sequences WHERE prefix = 'INV' FOR UPDATE`).
2. If an invoice generation transaction commits, the sequence number is sealed.
3. If a transaction aborts, a background sequence audit trigger logs the cancelled attempt in `fin_sequence_gaps` with the failure reason and timestamp.
4. Format specifications:
   - Invoices: `INV/{YEAR}/{CAMPUS_CODE?}/{5_DIGIT_SEQ}` (e.g. `INV/2026/00142`)
   - Receipts: `RCT/{YEAR}/{5_DIGIT_SEQ}` (e.g. `RCT/2026/00098`)
   - Wallets: `WAL/{YEAR}/{5_DIGIT_SEQ}` (e.g. `WAL/2026/00045`)

### 9.2 Daily Cashbook & Reconciliation
The system provides a daily automated reconciliation service:
- Sum of all `FinPayment` records for day $T$ grouped by payment method strictly equals the debits to `1010 (Bank)` and `1020 (Cash)`.
- Sum of wallet debits equals credits to `1200 (Accounts Receivable)`.
- Discrepancies are flagged in the **Bursar Daily Reconciliation Report** without altering historical records.

---

## 10. Testing, Concurrency & Acceptance Criteria

### 10.1 Required Verification Test Suites
1. **Mathematical Precision & Rounding:**
   - 100 test iterations with split cents/kobo confirming zero floating-point accumulation errors.
2. **Double-Spend & Concurrency Stress Test:**
   - 10 concurrent requests attempting to debit the same ₦50,000 wallet balance for ₦40,000 invoices. Assert that exactly one succeeds and the second receives `400 Insufficient Funds` without causing a negative balance.
3. **Database Immutability Assertion:**
   - Direct raw SQL update/delete against `fin_receipts` and `fin_wallet_transactions` must throw `FINANCIAL_RECORD_IMMUTABLE`.
4. **Tenant Isolation Security Test:**
   - Attempting to query or allocate payments across different tenants or schools returns HTTP 403/404.
5. **Guardian Boundary Test:**
   - Guardian attempting to pay or view an unlinked student's invoice returns HTTP 403 Forbidden.

---

## 11. Revised Vertical Implementation Sequence & Dependency Map

To avoid postponing all UI integration until the end, Finance implementation is restructured into **vertical functional slices**. Each stage delivers a complete, integrated capability (Database + API + UI + Automated Tests) before the next dependent stage proceeds.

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

### Vertical Stage Breakdown

1. **Stage 1: Accounting Core, Sequences & Fee Catalog:**
   - *Database:* General ledger accounts, journal entries, fee structure schema, `SchoolSequence` configuration, and migration on `schoolos_v2_test`.
   - *Backend:* Fee structure CRUD, campus scoping, item configuration services and controllers.
   - *Frontend:* Bursar Fee Structure Catalog (`/dashboard/finance/fee-structures`), line-item editor, and term clone wizard.
   - *Tests:* Fee structure API integration tests and frontend component tests.
2. **Stage 2: Billing & Cohort Invoicing Engine:**
   - *Database:* Invoice and invoice line-item schema, status lifecycle triggers.
   - *Backend:* Batch cohort invoice generator with idempotency keys, single ad-hoc invoice generator, voiding service.
   - *Frontend:* Bursar Invoicing Hub (`/dashboard/finance/invoices`), batch creation modal, and Student Fee Clearance card.
   - *Tests:* Batch generation concurrency tests, duplicate invoice prevention tests.
3. **Stage 3: Cashier Terminal, Payments & Official Receipts:**
   - *Database:* Payments, payment allocations, receipts schema, receipt immutability trigger.
   - *Backend:* Multi-channel payment recording, multi-invoice allocation engine, receipt verification token generator.
   - *Frontend:* Bursar Cashier Terminal (`/dashboard/finance/payments/new`), fast payment allocation form, printable official receipt page (`/receipts/[id]`).
   - *Tests:* Multi-invoice split allocation tests, receipt verification tests.
4. **Stage 4: Stored-Value Wallets & Family Financial Management:**
   - *Database:* Wallets, double-entry wallet transactions, wallet allocations schema, overpayment policy triggers.
   - *Backend:* Wallet top-up service, wallet invoice debit service, policy-controlled overpayment handler.
   - *Frontend:* Wallet Administration desk, Guardian Family Wallet view, *"Pay from Wallet"* one-click checkout.
   - *Tests:* Parallel wallet debit concurrency tests (race-condition prevention).
5. **Stage 5: Governance, Concessions & Refund Workflows:**
   - *Database:* Concession adjustments schema, refund records schema.
   - *Backend:* Concession request and approval workflows (maker-checker), payment refund calculation and ledger reversal service.
   - *Frontend:* Bursar/Administrator Approvals Desk (`/dashboard/finance/approvals`), discount request forms, refund status tracker.
   - *Tests:* Role signing limit authorization tests, refund reversal ledger balance tests.
6. **Stage 6: Debtor Management, Analytics & Guardian Self-Service Portal:**
   - *Database:* Reporting aggregation views, aged debt calculation indexes.
   - *Backend:* Debtor aging service (0-30, 31-60, 61-90, 90+ days), daily collection cashbook service, guardian family billing endpoint.
   - *Frontend:* Financial Analytics Dashboard (`/dashboard/finance`), Aged Debtors table with collection export, Guardian Portal (`/dashboard/finance/guardian`).
   - *Tests:* Aging bucket calculation tests, guardian multi-ward isolation tests.
7. **Stage 7: End-to-End System Verification & Owner Acceptance Walkthrough:**
   - *Verification:* Complete automated test suite covering all 6 vertical stages.
   - *Security Audit:* Multi-tenant boundary audit, student self-access limits, guardian ward verification.
   - *Manual Walkthrough:* Interactive Owner acceptance test across Administrator, Bursar, Guardian, and Student roles.

---

## 12. Outstanding Decisions, Risks & Assumptions

### 12.1 Key Design Decisions & Assumptions
1. **Decision — Double-Entry General Ledger:** Implemented via balance-sheet liability accounts for wallets and revenue/receivable accounts for tuition. Guarantees mathematical equality between bank deposits and student debt reductions.
2. **Decision — Segregated Payer Wallets:** Funds are owned by individual guardians and not pooled across multiple guardians. A guardian may allocate funds to any of their verified active wards.
3. **Decision — Overpayment Default:** Excess payment defaults to `UNAPPLIED_CREDIT` unless explicitly authorized for wallet deposit or refund by the payer.
4. **Decision — Monotonic Sequence Numbering:** Monotonic numbers generated with row-level locks and gap audit tracking, providing verifiable numbering without risking blocked database threads.

### 12.2 Identified Risks & Mitigations
- **Risk 1: High-Volume Batch Billing Contention.**
  - *Mitigation:* Cohort batch invoicing executes in paginated transactions of 50 students per chunk with row-level locking.
- **Risk 2: Online Payment Gateway Webhook Latency / Retries.**
  - *Mitigation:* Webhook endpoints enforce `idempotencyKey` based on gateway transaction reference, rejecting duplicate event payloads.
- **Risk 3: Accidental Disclosure of Family Debt to Students.**
  - *Mitigation:* The student interface only exposes a boolean clearance indicator (`CLEARED` / `PENDING`), strictly concealing raw billing, debt, and balance figures.

---

## 13. Summary & Stop Condition

This refined blueprint provides a complete, double-entry accounting architecture, strict multi-ward wallet governance, policy-controlled overpayments, vertical implementation slices, and complete evidence from legacy SchoolOS.

**Status:** Awaiting Project Owner review and explicit authorization before commencing **Finance Vertical Stage 1 (Accounting Core, Sequences & Fee Catalog)**.
