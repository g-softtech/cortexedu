# SchoolOS v2 — Finance Module: Parity Review, Domain Architecture & Implementation Blueprint

**Document Version:** 1.0.0  
**Status:** ARCHITECTURE APPROVED FOR PLANNING (Implementation Pending Separate Authorization)  
**Date:** 10 November 2026  
**Module:** Financial Operations, Invoicing, Payments, Stored-Value Wallets & Guardian Financial Portal  
**Target Environment:** SchoolOS v2 (Next.js 14 App Router, NestJS API, PostgreSQL with Prisma & Raw SQL Triggers)

---

## 1. Executive Overview & Authorization Context

Following the formal closure of **Student Attendance Stage 5** (43/43 PASS Owner Acceptance), the SchoolOS v2 product roadmap advances to its next foundational pillar: **Finance**.

This document defines the comprehensive legacy-to-v2 parity assessment, independent domain architecture, double-entry financial ledger model, role boundaries, API contracts, and implementation roadmap for SchoolOS v2 Finance.

### Strict Scope Boundary
This document is an **architectural specification, parity assessment, and planning document only**.  
In accordance with owner authorization:
- No database migrations, schemas, Prisma models, NestJS services, or frontend components are created or modified during this planning turn.
- The development database (`schoolos_v2_dev`), test database (`schoolos_v2_test`), and legacy SchoolOS instance (port 3000) remain strictly untouched.
- Implementation shall commence only upon formal owner approval of this plan.

---

## 2. Technical Debt & Hardening Items Recorded from Attendance Audit

The following technical debt items identified during the Attendance closure audit are recorded here for tracking. They are deferred to future authorized maintenance tasks and do not affect the closed Attendance baseline:

1. **`AttendanceRepository.findRegisterById()` Tenant Predicate Refactoring:**
   - *Description:* Refactor `getRegisterById()` in `attendance.service.ts` to resolve `school.tenantId` prior to querying `findRegisterById()`, allowing `findRegisterById()` to enforce an unconditional `where: { id, tenantId, schoolId }` SQL filter.
   - *Status:* Recorded as technical debt; deferred to future maintenance.
2. **Explicit Foreign `schoolId` Test on `GET /registers/:id`:**
   - *Description:* Add an automated security regression assertion proving HTTP 403/404 when querying a register ID with an unassociated tenant's `schoolId`.
3. **Guardian Unauthorized Roll-Call Access Assertion:**
   - *Description:* Add explicit test verifying that `POST /api/v1/attendance/registers/bulk` with a Guardian token returns HTTP 403 `Insufficient permissions to access attendance module`.
4. **Student Cross-Student Summary Isolation Assertion:**
   - *Description:* Add explicit test verifying that `GET /api/v1/attendance/summary/student/:otherStudentId` with a Student token returns HTTP 403 `Students may only access their own attendance history`.
5. **Database Trigger Rejection on Conflicting Client Campus:**
   - *Description:* Add test proving that submitting `classArmId` from Campus A alongside `campusId` from Campus B raises `ARM_CAMPUS_MISMATCH`.

---

## 3. Legacy SchoolOS vs. SchoolOS v2 Parity Review

### 3.1 Behavioural Baseline: Legacy SchoolOS Finance
An inspection of legacy SchoolOS (`..\schoolOS\apps\api-gateway\src\modules\finance` and `..\schoolOS\packages\core-platform\prisma\migrations\20260923200000_phase4_finance_core`) reveals the following baseline behaviours:
1. **Fee Structures:** Configured per class and optional arm, with line items (`name`, `amount`, `isMandatory`).
2. **Invoices:** Generated per student for an academic year/term, containing line items and gross total amount.
3. **Payments:** Recorded against students with payment methods (`CASH`, `TRANSFER`, `POS`, `ONLINE`).
4. **Allocations:** Payments allocated across one or more student invoices.
5. **Receipts:** Issued per payment with a generated receipt string.
6. **Adjustments:** Simple discounts/waivers applied directly to invoice totals.
7. **Wallet:** Stored balance on a financial account, credited during payment overpayment and debited via wallet allocations.

### 3.2 Legacy Architecture Anti-Patterns (Strictly Prohibited in v2)
Legacy SchoolOS Finance suffered from critical design flaws that will not be copied into v2:
- **Pseudo-Random Identifiers:** Invoices and receipts used random strings (`INV-YYYYMM-XXXXX` via `Math.random().toString(36)`), causing potential collisions, audit gaps, and unformatted sequence numbers.
- **Unprotected Balance Counters:** Wallets used `{ increment: amount }` and `{ decrement: amount }` on a `cachedBalance` field without an append-only double-entry ledger guarantee or transactional checksums.
- **Missing Campus Hierarchy:** Fee structures, invoices, and payments lacked multi-campus isolation, preventing campus-specific fee schedules or campus-level financial reporting.
- **Single-Student Silos:** Payments and wallets were bound strictly to individual students. Parents with multiple children could not view consolidated statements, make family payments, or allocate family wallet funds across wards.
- **Zero Guardian Portal Integration:** Guardians had zero visibility into finances; only internal staff could view invoices, payments, or receipts.
- **Lack of Governance & Maker-Checker:** Fee waivers, adjustments, and refunds lacked multi-step approval workflows or financial signing authority limits.
- **Floating-Point Arithmetic:** Certain legacy calculations used JavaScript IEEE 754 floats, risking sub-cent / kobo rounding drift.

---

### 3.3 Comprehensive Parity & Capability Matrix

| Functional Domain | Legacy SchoolOS (Baseline Reference) | SchoolOS v2 (Target Architecture) | Parity Status & v2 Advancement |
| :--- | :--- | :--- | :--- |
| **Fee Structure Catalog** | Flat structure per Class/Arm; items mandatory or optional. | Hierarchical structure: School-wide, Campus-specific, and Arm-specific. Supports mandatory, optional, and student-assigned fees. | **MAJOR ADVANCEMENT:** Multi-campus scoping, fee categories, and clone-across-terms wizard. |
| **Monotonic Numbering** | `Math.random()` pseudo-random strings. | Authoritative PostgreSQL monotonic sequences (`SchoolSequence`) for Invoices (`INV/YYYY/NNNNN`), Receipts (`RCT/YYYY/NNNNN`), and Wallets (`WAL/YYYY/NNNNN`). | **MAJOR ADVANCEMENT:** Zero collisions, gapless numbering, strict audit compliance. |
| **Batch Invoicing** | Manual single-student or raw looped script. | Atomic cohort-wide batch generation with transaction batching, credit note handling, and duplicate invoice guards. | **MAJOR ADVANCEMENT:** High-throughput cohort billing with background job support. |
| **Payment Channels** | Basic enum (`CASH`, `TRANSFER`, `POS`, `ONLINE`). | Multi-channel payments with idempotency keys, bank reference tracking, POS terminal IDs, and payment gateway webhook support. | **MAJOR ADVANCEMENT:** Idempotent transaction processing and automated reconciliation. |
| **Payment Allocation** | Simple greedy waterfall to invoices. | Flexible allocation: Automated FIFO (oldest debt first), proportional allocation, or bursar manual assignment across multiple invoices. | **MAJOR ADVANCEMENT:** Granular line-item payment allocation and ledger tracking. |
| **Official Receipts** | Flat text receipt with random string. | Authoritative, tamper-evident receipts with cryptographic verification hash, printable PDF layout, and school branding. | **MAJOR ADVANCEMENT:** Official verification portal and immutable audit trail. |
| **Stored-Value Wallet** | Unprotected counter with basic debits. | **Double-Entry Append-Only Ledger:** Concurrency-locked (`SELECT ... FOR UPDATE`), cryptographic running balance, strict ledger entries. | **MAJOR ADVANCEMENT:** Complete financial auditability, zero balance drift, anti-fraud guarantees. |
| **Family & Multi-Ward Wallets** | Not supported (student-only). | **Consolidated Family Wallet:** Guardian can manage a single stored-value wallet and allocate funds across multiple enrolled wards. | **MAJOR ADVANCEMENT:** Streamlined parent financial experience. |
| **Concessions & Waivers** | Unapproved immediate discounts. | **Governance Workflow:** Application -> Document Attachment -> Bursar Review -> Principal/Admin Approval -> Invoice Adjustment. | **MAJOR ADVANCEMENT:** Maker-checker governance, strict signing limits. |
| **Debtor Tracking & Arrears** | Rudimentary query on unpaid invoices. | Dynamic Aging Buckets (Current, 1-30, 31-60, 61-90, 90+ days), automated debtor tracking, and term clearance tracking. | **MAJOR ADVANCEMENT:** Real-time school debt monitoring and aging analysis. |
| **Guardian Portal Access** | None (internal staff only). | **Unified Responsive Guardian Portal:** View linked wards' fee breakdown, outstanding balances, online payment, and receipt downloads. | **MAJOR ADVANCEMENT:** Full parent self-service and billing transparency. |
| **Student Fee Clearance** | None. | Configurable student clearance view ("Exam Clearance Slip" / "Fee Cleared Status") without raw billing modification. | **MAJOR ADVANCEMENT:** Exam admission clearance integration with CBT and Gradebook. |
| **Financial Reporting** | Basic invoice listing. | Comprehensive Financial Analytics: Daily Cashbook, Term Revenue Performance, Fee Collection by Category, and Payment Reconciliation. | **MAJOR ADVANCEMENT:** Executive and bursary-level financial dashboards. |

---

## 4. SchoolOS v2 Independent Architecture & Domain Model

### 4.1 Architectural Principles
1. **Multi-Tenant & Multi-Campus Isolation:** Every financial table incorporates composite tenant/school constraints (`@@unique([tenantId, schoolId, id])`) and composite foreign keys to ensure cross-tenant or cross-campus data leakage is physically impossible.
2. **Fixed-Point Financial Mathematics:** All financial amounts are stored as `DECIMAL(14, 2)` (or integer minor units) with explicit rounding rules (Banker's rounding / Round-Half-Even). Floating-point arithmetic is prohibited.
3. **Database-Level Immutability:** Finalized invoices, payments, payment receipts, and wallet ledger entries are protected by PostgreSQL triggers that reject raw `UPDATE` or `DELETE` operations. Corrections must occur via offsetting credit notes, adjustments, or refund transactions.
4. **Strict Concurrency Protection:** High-contention operations (wallet debits, payment allocations, receipt generation) acquire row-level locks (`FOR UPDATE`) within PostgreSQL transactions.
5. **Idempotency by Design:** All external payment ingestions and wallet operations accept an `idempotencyKey` to guarantee that network retries cannot cause duplicate charges or ledger corruption.

---

### 4.2 Proposed Entity-Relationship Diagram (ERD)

```mermaid
erDiagram
    Tenant ||--o{ FinFeeStructure : "owns"
    School ||--o{ FinFeeStructure : "operates"
    FinFeeStructure ||--|{ FinFeeStructureItem : "contains"
    
    School ||--o{ FinInvoice : "issues"
    Student ||--o{ FinInvoice : "billed to"
    FinInvoice ||--|{ FinInvoiceLineItem : "contains"
    FinInvoice ||--o{ FinAdjustment : "adjusted by"
    
    School ||--o{ FinPayment : "records"
    Student ||--o{ FinPayment : "paid for"
    FinPayment ||--o{ FinPaymentAllocation : "allocates"
    FinInvoice ||--o{ FinPaymentAllocation : "settled by"
    FinPayment ||--|| FinReceipt : "generates"
    
    School ||--o{ FinWallet : "maintains"
    Student ||--o| FinWallet : "owns student wallet"
    Guardian ||--o| FinWallet : "owns family wallet"
    FinWallet ||--|{ FinWalletTransaction : "ledger entries"
    FinWalletTransaction ||--o{ FinWalletAllocation : "allocates"
    FinInvoice ||--o{ FinWalletAllocation : "settled by wallet"
```

---

### 4.3 Proposed Data Model Specifications

#### 1. `FinFeeStructure` & `FinFeeStructureItem`
- Defines the fee template for an academic session, term, and cohort.
- Supports campus-specific fee schedules (e.g. Day vs. Boarding campus).
- Items have categories (`TUITION`, `DEVELOPMENT_LEVY`, `LABORATORY`, `BOOKS`, `TRANSPORT`, `BOARDING`, `EXTRACURRICULAR`).
- Supports optional vs. mandatory items and student-level fee overrides.

#### 2. `FinInvoice` & `FinInvoiceLineItem`
- Represents an authoritative billing document.
- Fields: `invoiceNumber` (e.g. `INV/2026/00142`), `tenantId`, `schoolId`, `campusId`, `academicYearId`, `termId`, `studentId`, `dueDate`, `subtotalAmount`, `discountAmount`, `netAmount`, `paidAmount`, `balanceAmount`, `status` (`DRAFT`, `ISSUED`, `PARTIALLY_PAID`, `PAID`, `OVERDUE`, `VOID`).
- Status transitions are strictly forward-only: `DRAFT -> ISSUED -> PARTIALLY_PAID -> PAID`. Voiding an issued invoice requires a recorded reason and administrator authorization.

#### 3. `FinPayment`, `FinPaymentAllocation` & `FinReceipt`
- `FinPayment`: Records monetary inflow. Fields: `paymentNumber`, `amount`, `paymentDate`, `method` (`CASH`, `BANK_TRANSFER`, `POS`, `ONLINE_CARD`, `WALLET`), `channelReference`, `status` (`SUCCESS`, `PENDING`, `FAILED`, `REVERSED`).
- `FinPaymentAllocation`: Maps payment funds to specific invoices. Sum of allocations + wallet overpayment credit must strictly equal total payment amount.
- `FinReceipt`: Issued upon successful payment. Immutable document with `receiptNumber` (e.g. `RCT/2026/00098`), verification code, and print snapshot.

#### 4. `FinAdjustment` (Concessions, Scholarships & Waivers)
- Manages tuition discounts, staff children rebates, and scholarships.
- Fields: `invoiceId`, `type` (`MERIT_SCHOLARSHIP`, `NEED_BASED_AID`, `STAFF_REBATE`, `SIBLING_DISCOUNT`, `ADMINISTRATIVE_WAIVER`), `amount`, `status` (`PENDING_APPROVAL`, `APPROVED`, `REJECTED`), `appliedByUserId`, `approvedByUserId`, `approvalNotes`.
- Approved adjustments automatically reduce the invoice's `netAmount` and recalculate `balanceAmount`.

#### 5. `FinWallet` & `FinWalletTransaction` (Double-Entry Stored-Value System)
- `FinWallet`: Belongs to a Student OR a Guardian (Family Wallet). Tracks `cachedBalance`, `status` (`ACTIVE`, `FROZEN`, `CLOSED`), and `currency` (defaults to `NGN`).
- `FinWalletTransaction`: Append-only immutable ledger.
  - Types:
    - `TOPUP_CREDIT`: Cash/Transfer deposited to wallet.
    - `OVERPAYMENT_CREDIT`: Excess payment automatically routed to wallet.
    - `INVOICE_DEBIT`: Wallet funds used to pay an invoice.
    - `REFUND_DEBIT`: Stored value paid back to guardian.
    - `CORRECTION_CREDIT` / `CORRECTION_DEBIT`: Administrative adjustment with mandatory audit explanation.
  - Fields: `id`, `walletId`, `type`, `amount`, `balanceBefore`, `balanceAfter`, `reference`, `idempotencyKey`, `notes`, `createdAt`.
  - Invariant: `balanceAfter = balanceBefore + (amount * (type.endsWith('CREDIT') ? 1 : -1))`.

---

## 5. Security, Tenant Isolation & Financial Integrity Controls

### 5.1 Defense-in-Depth Multi-Tenant Isolation
1. **Unconditional Predicates:** All repository queries, services, and transactions must explicitly filter by `tenantId` and `schoolId` at the SQL level.
2. **Composite Foreign Keys:**
   ```prisma
   school School @relation(fields: [tenantId, schoolId], references: [tenantId, id], onDelete: Restrict)
   student Student @relation(fields: [tenantId, schoolId, studentId], references: [tenantId, schoolId, id], onDelete: Restrict)
   ```
3. **Campus-Arm Consistency:** Class-arm and campus cross-referencing must be verified via PostgreSQL triggers to prevent cross-campus fee misassignment.

### 5.2 Concurrency & Financial Locks
1. **Wallet Mutations:** Every wallet debit or credit must acquire an exclusive lock:
   ```sql
   SELECT id, "cachedBalance" FROM "fin_wallets" WHERE id = $1 FOR UPDATE;
   ```
2. **Invoice Allocation Locks:** Invoices being paid must be locked `FOR UPDATE` to prevent concurrent race conditions where two payments simultaneously pay off the same invoice, resulting in negative balances.
3. **Deadlock Elimination Strategy:** When locking multiple entities in a transaction, the system enforces a strict canonical locking order:
   `Wallet -> Invoice(s) ordered by ID -> Payment -> Allocations -> Receipt`.

### 5.3 Auditability & Immutability Triggers
- Direct SQL `UPDATE` or `DELETE` on `fin_payment_receipts`, `fin_wallet_transactions`, and `fin_audit_logs` will be rejected by PostgreSQL triggers (`RAISE EXCEPTION 'RECORD_IMMUTABLE'`).
- Changes to fee items or invoice adjustments require an associated entry in `fin_audit_logs`.

---

## 6. Stored-Value Wallet System Design

### 6.1 Wallet Lifecycle & Multi-Ward Support
SchoolOS v2 introduces **Unified Family Wallets**:
- A Guardian can hold a single wallet for all their wards in a school.
- When an invoice is issued for Ward A or Ward B, the guardian can authorize an `INVOICE_DEBIT` from the family wallet to settle the balance.
- Student-specific wallets are also supported for student pocket-money / cafeteria use cases, preserving flexibility.

### 6.2 Overpayment Routing
When a payment of ₦150,000 is recorded against an outstanding invoice of ₦120,000:
1. ₦120,000 is allocated to the invoice (marking it `PAID` with balance ₦0.00).
2. The remaining ₦30,000 is automatically credited to the student's/family's wallet as an `OVERPAYMENT_CREDIT`.
3. The official receipt reflects both: ₦120,000 applied to Invoice, and ₦30,000 deposited to Wallet.
4. Zero unallocated floating funds are lost.

---

## 7. API Contracts & Frontend Workflow Plan

### 7.1 Backend API Surface (`/api/v1/finance/...`)

```text
FEE STRUCTURES:
  POST   /api/v1/finance/fee-structures            - Create fee structure template
  GET    /api/v1/finance/fee-structures            - List fee structures (filters: year, term, class, campus)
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
  GET    /api/v1/finance/payments                  - List payments with audit filters
  GET    /api/v1/finance/payments/:id              - Get payment record & allocation breakdown
  GET    /api/v1/finance/receipts/:id              - Get authoritative receipt document
  GET    /api/v1/finance/receipts/verify/:token    - Public receipt verification endpoint (QR code target)

WALLETS:
  GET    /api/v1/finance/wallets/:id               - Get wallet balance & status
  GET    /api/v1/finance/wallets/:id/transactions  - Get append-only ledger transaction history
  POST   /api/v1/finance/wallets/:id/top-up        - Top-up wallet (Bursar or Payment Gateway)
  POST   /api/v1/finance/wallets/:id/allocate      - Pay invoice using wallet funds

ADJUSTMENTS & CONCESSIONS:
  POST   /api/v1/finance/adjustments/request       - Request fee discount or waiver
  PATCH  /api/v1/finance/adjustments/:id/approve   - Approve adjustment (Admin only)
  PATCH  /api/v1/finance/adjustments/:id/reject    - Reject adjustment

REPORTS & GUARDIAN PORTAL:
  GET    /api/v1/finance/reports/daily-collection  - Daily cashier collection report
  GET    /api/v1/finance/reports/debtor-aging      - Aged accounts receivable analysis
  GET    /api/v1/finance/guardian/my-family-billing- Consolidated billing view for logged-in guardian
  GET    /api/v1/finance/student/my-clearance      - Read-only clearance slip for logged-in student
```

---

### 7.2 Frontend Workspace Structure (`/dashboard/finance`)

The frontend will reside under a single responsive dashboard with adaptive views based on the user's active role:

#### 1. Bursar / Administrator Experience
- **Overview Dashboard:** High-level KPI cards (Total Invoiced, Total Collected, Total Outstanding, Stored Value in Wallets, Collection Rate).
- **Invoicing Hub:** Batch invoice generator with preview modal; invoice detail drawer with live status badges.
- **Cashier & Payment Terminal:** Fast payment recording form with auto-suggested invoice allocation, split payment calculations, and instantaneous receipt generation.
- **Fee Catalog:** Visual management of fee templates, breakdown of tuition vs. optional levies, and term cloning tool.
- **Wallet Central:** Searchable list of family and student wallets, balance adjustments, top-up actions, and detailed ledger viewer.
- **Approvals Desk:** Pending discount, scholarship, and waiver requests awaiting administrative signature.
- **Financial Reports:** Interactive aged debtors table, daily cash summary, and exportable collection reports.

#### 2. Guardian Portal Experience
- **Consolidated Family Overview:** Unified statement showing net balance across all linked wards.
- **Ward-by-Ward Breakdown:** Toggle between children to inspect itemized fees, due dates, and paid amounts.
- **One-Click Settlement:** Ability to pay individual or multiple invoices directly from the family wallet.
- **Receipt Archive:** Self-service download of official school receipts.

#### 3. Student Experience
- **Fee Clearance Status:** Clean, dignified card showing financial status ("Eligible for Exam Sitting" / "Clearance Pending").
- **Exclusion of Financial Admin Controls:** Billing configuration, payments, and adjustments are strictly concealed.

---

## 8. Proposed Staged Implementation Sequence

To maintain verifiable quality, atomic Git checkpoints, and comprehensive test coverage, Finance implementation is partitioned into seven distinct, sequential stages:

```mermaid
flowchart TD
    S1["Stage 1: DB Schema, Sequences, Ledger Triggers & Multi-Tenant Core"]
    S2["Stage 2: Fee Structure Catalog & Invoicing Engine (Batch & Ad-hoc)"]
    S3["Stage 3: Payment Processing, Multi-Invoice Allocation & Official Receipts"]
    S4["Stage 4: Stored-Value Wallet System & Adjustment/Concession Governance"]
    S5["Stage 5: Financial Analytics, Debtor Aging & Comprehensive Reports Engine"]
    S6["Stage 6: Responsive Frontend Workspaces (Bursar, Guardian, Student)"]
    S7["Stage 7: End-to-End Automated Testing, Security Audits & Owner Acceptance"]

    S1 --> S2 --> S3 --> S4 --> S5 --> S6 --> S7
```

### Stage 1: Database Schema, Sequences, Ledger Triggers & Multi-Tenant Core
- Author Prisma models: `FinFeeStructure`, `FinFeeStructureItem`, `FinInvoice`, `FinInvoiceLineItem`, `FinPayment`, `FinPaymentAllocation`, `FinReceipt`, `FinAdjustment`, `FinWallet`, `FinWalletTransaction`, `FinWalletAllocation`, `FinAuditLog`.
- Implement PostgreSQL migration with immutability triggers for receipts, wallet ledgers, and payments.
- Configure `SchoolSequence` prefixes for `INV`, `RCT`, `WAL`.
- Verify database safety baseline (`schoolos_v2_dev` frozen at 21 tables; migrations tested only on `schoolos_v2_test`).

### Stage 2: Fee Structure Catalog & Invoicing Engine
- Implement `FinanceFeeStructureService` and `FinanceInvoiceService`.
- Build batch cohort invoice generation with idempotency keys and duplicate prevention.
- Create REST endpoints for fee structures and invoices.
- Write full API integration tests for fee creation, line-item calculations, and invoice lifecycle.

### Stage 3: Payment Processing, Allocation & Authoritative Receipts
- Implement `FinancePaymentService` and `FinanceReceiptService`.
- Build multi-invoice allocation engine (FIFO and custom allocation).
- Implement monotonic receipt generation with cryptographic verification codes.
- Write full API integration tests for split allocations, partial payments, and receipt generation.

### Stage 4: Stored-Value Wallet System & Concession Governance
- Implement `FinanceWalletService` (double-entry ledger, row locks, concurrency safety).
- Build automated overpayment routing to wallet.
- Implement `FinanceAdjustmentService` with maker-checker approval workflow.
- Write concurrency race tests (simultaneous wallet debits, double-spend prevention).

### Stage 5: Financial Analytics, Debtor Aging & Reports Engine
- Implement `FinanceAnalyticsService`.
- Build real-time debtor tracking and aged accounts receivable calculations (0-30, 31-60, 61-90, 90+ days).
- Implement daily cashbook summary and fee collection performance metrics.
- Write test suite verifying aggregation accuracy against multi-term data.

### Stage 6: Responsive Frontend Workspaces (Bursar, Guardian, Student)
- Build `/dashboard/finance` workspace with role-based routing.
- Implement Bursar Hub (Invoicing wizard, cashier payment modal, fee structure manager, wallet ledger viewer).
- Implement Guardian Portal (Consolidated family statement, ward invoice review, pay with wallet, receipt downloads).
- Implement Student Portal (Clearance pass and fee status).
- Complete responsive design for desktop, tablet, and mobile.

### Stage 7: End-to-End Automated Testing, Security Audits & Owner Acceptance
- Execute complete E2E test suite across all 7 stages.
- Execute security audit: tenant isolation, teacher assignment exclusion, student self-access, guardian ward boundaries.
- Conduct live manual Owner acceptance walkthrough across Administrator, Bursar, Guardian, and Student roles.
- Seal Stage 7 and record formal Owner acceptance in master execution plan.

---

## 9. Testing & Acceptance Strategy

1. **Unit & Mathematical Precision Tests:**
   - Verify zero rounding drift across line items, tax, discounts, and payments using decimal arithmetic.
2. **Concurrency & Double-Spend Tests:**
   - Simulate concurrent HTTP requests attempting to debit the same wallet simultaneously; assert that exactly one succeeds or transactions serialize cleanly without negative balances.
3. **Multi-Tenant Isolation Tests:**
   - Assert that Tenant B users cannot view or allocate funds to Tenant A invoices or wallets (HTTP 403/404).
4. **Immutability & Integrity Tests:**
   - Attempt direct SQL `UPDATE` and `DELETE` on finalized receipts and wallet transactions; assert that PostgreSQL triggers abort the transaction.
5. **Guardian & Student Boundary Tests:**
   - Verify that guardians can only see invoices for wards linked via `StudentGuardian`.
   - Verify that students cannot access payment creation, fee structure management, or discount approval endpoints.

---

## 10. Summary & Recommended Next Step

This architecture blueprint establishes a robust, auditable, and production-ready foundation for the SchoolOS v2 Finance module. It solves all shortcomings of legacy SchoolOS, guarantees strict multi-tenant isolation, introduces a double-entry stored-value wallet, and provides a unified portal for administrators, bursars, guardians, and students.

**Status:** Awaiting Project Owner review and explicit authorization before commencing **Finance Stage 1 (Database Schema, Sequences, Ledger Triggers & Multi-Tenant Core)**.
