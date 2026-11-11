# SCHOOL OS V2 — FINANCE VERTICAL STAGE 2 DESIGN CONTRACT
## Billing & Cohort Invoicing Engine Architecture Baseline (Reconciled)

**Document Version:** 2.0.0 (Final Architectural Reconciliation)  
**Status:** DRAFT ARCHITECTURE CONTRACT (AWAITING FORMAL IMPLEMENTATION AUTHORIZATION)  
**Author:** AI Architecture Team & SchoolOS Core Platform  
**Parent Blueprint:** `docs/FINANCE_PARITY_AND_ARCHITECTURE_DESIGN.md` (v2.2.0)  
**Foundation Checkpoint (Stage 1 Closed):** `8ecf5d042186dfbb8585d7fa512c74c0d65d7f0e`  
**Initial Planning Checkpoint:** `9d9454e0696a321d2ae2b710c3bc61a7cc0dc45d`  
**Execution Target:** `C:\Users\gbemi\OneDrive\Desktop\schoolOS-v2`  

---

## 1. Executive Summary & Strict Scope Boundaries

Finance Vertical Stage 1 established the core general ledger, canonical Chart of Accounts v2.2.0, atomic monotonic sequences, and the multi-campus Fee Structure catalog. Stage 2 builds directly upon this foundation to introduce the **Billing & Cohort Invoicing Engine**.

The purpose of Stage 2 is to transform active Fee Structures and authoritative student enrollments into sequentially numbered, immutable, legally binding, itemized **Invoices** (`FinInvoice` and `FinInvoiceItem`), backed by balanced double-entry General Ledger postings and strict idempotency, while governing dynamic student movements (mid-term joins, transfers, withdrawals) without duplicate billing.

### 1.1 Explicit In-Scope vs. Out-of-Scope Matrix

| Domain Dimension | Strictly In Scope for Stage 2 | Strictly Deferred (Stages 3–7 Dependencies) |
| :--- | :--- | :--- |
| **Cohort Billing** | Cohort batch runs (`FinBillingRun`) targeted by School, Campus, Class, or Arm with durable in-process chunking (chunks of 25–50 students). | Distributed worker queues (BullMQ/Redis) — does not exist in v2 infrastructure. |
| **Ad-Hoc Invoicing** | Individual student ad-hoc invoicing for verified single charges with restricted revenue accounts and client idempotency. | Point-of-sale retail cashier terminal (Stage 3). |
| **Fee Application** | Resolving `PUBLISHED` fee structures, snapshotting item rates immutably into `FinInvoiceItem` rows. | Retroactive catalog re-billing or dynamic price mutation. |
| **Revenue Recognition** | Distinguishing Accounts Receivable recognition from Revenue vs. Deferred Revenue (`2030` vs `4010`/`4020`/`4090`) based on term timing. | Automated term-end deferred revenue recognition sweeps (Stage 6 / GL closing). |
| **Invoice States** | Explicit 3-state lifecycle for Stage 2: `DRAFT`, `ISSUED`, `VOIDED`. `CANCELLED` is removed. | Payment-derived states `PARTIALLY_PAID` and `PAID` (Stage 3). |
| **Payments & Receipts** | Minimum data foundation on `FinInvoice`: `totalAmount`, `paidAmount` (initialized to 0), `balanceRemaining` (initialized to `totalAmount`). | Recording payments, receipt numbering, payment allocations, cashier ledger (Stage 3). |
| **Wallets & Refunds** | None. Zero wallet operations. | Double-entry family wallets, overpayment routing, student wallet credit conversions (Stage 4). |
| **Adjustments & Credit Notes** | Authorized voiding of UNPAID invoices ONLY with exact General Ledger reversal. | Credit note generation (`CRN-`), refund settlement, partial invoice credit adjustments (Stage 5). |
| **Fee Proration** | Explicitly deferred. Invoices apply catalog rates in full for eligible students; custom amounts handled via ad-hoc invoicing. | Automated attendance/calendar-based tuition proration rules (Stage 5 policy engine). |
| **Debtor & Access Control** | Debtor is strictly the `Student`. Guardian access is ward-scoped view access via active `StudentGuardian` links. | Guardian self-service payment checkout portal, payment gateway webhooks (Stage 6). |

---

## 2. Legacy vs. v2 Billing Parity & Gap Matrix

| Architectural Dimension | Legacy `schoolOS` Behavior (Defective) | SchoolOS v2 Reconciled Architecture (Authoritative Standard) |
| :--- | :--- | :--- |
| **Invoice Numbering** | Non-sequential `Math.random().toString(36)` (`INV-YYYYMM-XXXXX`). | Monotonic sequence allocation via `SequenceService` utilizing row locks (`SELECT ... FOR UPDATE` via atomic upsert). Format: `INV-YYYY-XXXXXX`. |
| **Cohort Engine** | No cohort engine; manual single-student clicks. | Chunked `FinBillingRun` batch processor executed in-process with durable database leases and progress tracking. |
| **Duplicate Prevention** | Zero constraints; running billing twice billed students multiple times. | Raw SQL partial unique index: `@@unique([schoolId, studentId, termId, feeStructureId]) WHERE status != 'VOIDED' AND feeStructureId IS NOT NULL`. |
| **Controlled Replacement** | Deleting or voiding an invoice allowed silent uncontrolled re-billing. | Re-billing a previously voided catalog invoice is strictly blocked unless an explicit `replacedInvoiceId` is recorded in audit lineage. |
| **Enrollment Validation** | Billed any student record, including withdrawn or suspended students. | Validates `StudentStatus.ACTIVE` AND `StudentEnrollment.status === 'ACTIVE'` as of the billing `effectiveDate`. |
| **Line Item Snapshotting** | Dynamic catalog lookups; price edits mutated historical invoices. | Deep immutable snapshots in `FinInvoiceItem`: snapshots `name`, `category`, `unitAmount`, `quantity`, `subtotal`, and GL `revenueAccountId`. |
| **Multi-Campus Boundary** | Legacy `Invoice` lacked `campusId`; bursars crossed campus lines. | Strict multi-campus compound keys: `[tenantId, schoolId, campusId]`, campus RBAC guards, and foreign campus lockout. |
| **General Ledger Integration** | Invoices had zero GL entries; trial balance was impossible. | Balanced double-entry posting generated at issuance: Debit `1200` (AR), Credit `2030` (Deferred Revenue) or `4010`/`4020` (Earned Revenue). |
| **Invoice Voiding** | Direct row updates with zero accounting reversal. | Exact inverse reversal of original journal lines via `GeneralLedgerService.reverseJournalEntry` with mandatory audit reason. |
| **Audit Logging** | Zero audit trail. | Append-only `FinInvoiceAuditLog` capturing actor, timestamp, previous/new status, IP, and audit justification. |

---

## 3. Revenue Recognition & General Ledger Accounting Architecture

### 3.1 Distinguishing Accounts Receivable from Revenue Recognition
Under International Financial Reporting Standards (IFRS 15) and accrual accounting, invoicing establishes a legal right to consideration, but **does not automatically constitute earned revenue**:
1. **Accounts Receivable Recognition:** An unconditional claim against the student/debtor is established upon invoice issuance $\rightarrow$ **Always Debit `1200` (Accounts Receivable)**.
2. **Revenue vs. Deferred Revenue Classification:**
   - **Future-Term Tuition & Core Instructional Fees:** When an invoice is issued prior to or at the commencement of an academic term, instructional delivery has not yet occurred. Crediting earned tuition immediately violates the matching principle.
     - **Debit:** `1200` Accounts Receivable (Asset)
     - **Credit:** `2030` Deferred Revenue (Liability)
   - **Immediately Earned Fees (Immediate Consumption / Administrative Charges):** Fees where the performance obligation is satisfied immediately upon billing (e.g. non-refundable admission fees, examination fees once administered, direct material/uniform sales):
     - **Debit:** `1200` Accounts Receivable (Asset)
     - **Credit:** `4010` Earned Tuition (only if billed mid-term during active service delivery per school policy) OR `4020` Levies/Facilities Revenue OR `4090` Direct Sales.
3. **Subsequent Deferred Revenue Recognition:** As the term progresses, deferred revenue is recognized into earned revenue (`Debit 2030, Credit 4010`) via periodic General Ledger adjusting entries. In Stage 2, the invoice engine sets up the initial balance (`2030` or `4010`/`4020`); term-end amortization sweeps are governed by General Ledger closing procedures (Stage 6).

### 3.2 Double-Entry Journal Postings at Issuance

$$\begin{array}{|l|l|l|c|c|}
\hline
\textbf{Account Code} & \textbf{Account Name} & \textbf{Category} & \textbf{Debit (₦)} & \textbf{Credit (₦)} \\
\hline
1200 & \text{Accounts Receivable} & \text{Asset} & X & - \\
2030 & \text{Deferred Revenue (Tuition)} & \text{Liability} & - & A \\
4020 & \text{Levies / Facilities (Immediate)} & \text{Revenue} & - & B \\
\hline
\textbf{Total} & & & \mathbf{X} & \mathbf{X} \\
\hline
\end{array}$$
*(where $X = A + B$, maintaining $\sum \text{Debits} \equiv \sum \text{Credits}$)*

### 3.3 Exact Reversal Mechanics for Invoice Voiding
When an unpaid invoice is voided, the engine **does not generate an arbitrary generic reversal**. It executes an **exact inverse reversal** of the specific journal entry created at issuance using `GeneralLedgerService.reverseJournalEntry()`:
- If the original issuance was:
  - Debit: `1200` Accounts Receivable (₦150,000)
  - Credit: `2030` Deferred Revenue (₦120,000)
  - Credit: `4020` Levies / Facilities (₦30,000)
- The voiding reversal journal entry generated is strictly:
  - Debit: `2030` Deferred Revenue (₦120,000)
  - Debit: `4020` Levies / Facilities (₦30,000)
  - Credit: `1200` Accounts Receivable (₦150,000)
- **Period Status Guard:** Voiding is blocked if the accounting period containing the original entry is `CLOSED` or `LOCKED`, unless a current open adjustment period is designated.

---

## 4. Invoice State Machine & Lifecycle Governance

### 4.1 State Machine Specification

```mermaid
stateDiagram-v2
    [*] --> DRAFT : Create Draft Ad-Hoc Invoice
    [*] --> ISSUED : Direct Cohort Run Issuance
    DRAFT --> ISSUED : Formally Issue Invoice
    DRAFT --> DISCARDED : Delete Unposted Draft
    ISSUED --> VOIDED : Authorized Void (paidAmount == 0)
    VOIDED --> [*] : Terminal Audited State
    DISCARDED --> [*] : Physical Row Removed

    note right of DRAFT
        No GL Impact.
        No sequence allocated.
        Can be edited or deleted.
    end note

    note right of ISSUED
        GL Entry Posted (Dr 1200, Cr 2030/4010).
        INV-YYYY-XXXXXX allocated.
        Immutable line items.
        paidAmount initialized to 0.00.
    end note

    note right of VOIDED
        Only permitted if paidAmount == 0.
        Exact GL Reversal Entry Posted.
        Mandatory audit reason.
        Invoice number preserved forever.
    end note
```

### 4.2 State Transition Invariants
1. **`DRAFT`:** Represents an unfinalized invoice. Does NOT allocate an official sequence number (`invoiceNumber` is temporary or null); does NOT post to the General Ledger. Can be edited or physically deleted.
2. **`ISSUED`:** Formally posted invoice. Allocates official `INV-YYYY-XXXXXX` sequence; generates and commits balanced `FinJournalEntry`. Line items become permanently immutable. `paidAmount` is initialized to `0.00`; `balanceRemaining` equals `totalAmount`.
3. **`VOIDED`:** Terminal cancellation of an unpaid issued invoice.
   - **Guard 1:** Only permitted if `paidAmount === 0`. If `paidAmount > 0`, voiding is strictly rejected with HTTP 400 (`CANNOT_VOID_PAID_INVOICE_REQUIRES_CREDIT_NOTE`).
   - **Guard 2:** Requires mandatory `voidReason` string ($\ge 10$ characters).
   - **Guard 3:** Calls `GeneralLedgerService.reverseJournalEntry` to post exact inverse journal lines.
   - **Guard 4:** Hard deletion is strictly prohibited; invoice number is preserved in audit logs forever.
4. **Removal of `CANCELLED`:** To prevent semantic ambiguity, `CANCELLED` is removed from the enum. Drafts are discarded; issued invoices are voided.
5. **Future Payment States:** `PARTIALLY_PAID` and `PAID` are defined in the enum for schema future-proofing, but Stage 2 code **strictly rejects any transition to these states** (enforced by application guards and Stage 2 RBAC).

---

## 5. Student Lifecycle & Enrollment Eligibility Matrix

A current `StudentStatus.ACTIVE` flag alone is insufficient to qualify a student for billing. Invoicing requires authoritative historical enrollment verification as of the billing `effectiveDate`.

### 5.1 Billing Effective Date & Authoritative Eligibility Criteria
A student is eligible for an invoice in an academic session (`academicYearId`), term (`termId`), and cohort scope (`classId`, optional `classArmId`, optional `campusId`) IF AND ONLY IF:
1. `Student.status === StudentStatus.ACTIVE` (or was active on the billing date).
2. A matching `StudentEnrollment` record exists where:
   - `enrollment.academicYearId === targetAcademicYearId`
   - `enrollment.classId === targetClassId` (and `classArmId === targetClassArmId` if arm-scoped)
   - `enrollment.campusId === targetCampusId` (or matches school-wide scope)
   - `enrollment.enrollmentDate <= effectiveDate` (student was admitted/placed on or before the cut-off date)
   - `enrollment.status === EnrollmentStatus.ACTIVE` (or active on `effectiveDate` with `exitDate IS NULL` OR `exitDate > effectiveDate`).

### 5.2 Lifecycle Scenario Governance

| Lifecycle Event | Invoicing Engine Behavior in Stage 2 | Accounting & Audit Impact |
| :--- | :--- | :--- |
| **New Admission Mid-Term** | Eligible for billing once `StudentEnrollment` is created with `enrollmentDate <= effectiveDate`. Subsequent incremental cohort run invoices newly enrolled student; previously billed cohort is skipped. | Standard issuance: Debit `1200` AR, Credit `2030` Deferred Revenue / `4020` Levies. |
| **Student Joining After Billing Date** | Ineligible for past cohort runs where `effectiveDate < enrollmentDate`. Invoiced via subsequent incremental run or ad-hoc invoice using updated `effectiveDate`. | Standard issuance upon billing run execution. |
| **Class / Arm Transfer Mid-Term** | In v2, transferring a student marks Class A enrollment `TRANSFERRED` (`exitDate` set) and creates Class B enrollment `ACTIVE` (`enrollmentDate` set). **In Stage 2, existing invoices for Class A are strictly preserved!** Zero automated invoice recreation or cancellation. Differential tuition billing or credit adjustments are deferred to Stage 5. | Historical Class A invoice remains valid debt until authorized manual Bursar intervention. |
| **Campus Transfer Mid-Term** | Existing invoice on Campus A is preserved. Campus B bursar cannot invoice student for the same term fee structure without explicit authorized replacement. | Multi-campus isolation maintained; zero cross-campus invoice mutation. |
| **Mid-Term Withdrawal** | Student enrollment transitions to `WITHDRAWN` (`exitDate` set). Ineligible for future billing. For existing unpaid invoice, Bursar performs authorized manual voiding. | If unpaid, voiding executes exact GL reversal (Debit `2030`, Credit `1200`). If paid, refund is deferred to Stage 5. |
| **Student Suspension** | Enrollment transitions to `SUSPENDED`. Does not alter existing invoices or debt; student remains liable unless explicit administrative voiding occurs. | Debt remains on ledger. Ineligible for new billing runs while suspended. |
| **Re-Enrollment** | Re-admitted student receives a new `StudentEnrollment` record with new `enrollmentDate`. Eligible for billing runs executed after re-enrollment. | Standard invoice issuance under new enrollment ID. |
| **Enrollment Status Change During In-Flight Run** | Student enrollment row is locked and re-verified inside the transactional unit. If status changed from `ACTIVE`, the student is safely skipped and logged as `SKIPPED (STATUS_CHANGED)`. | Zero orphan invoices created; run progress reflects skip. |

### 5.3 Formal Deferral of Automated Fee Proration
Automated fee proration (e.g., discounting tuition based on weeks attended) requires complex school-level policy engines, attendance thresholds, non-proratable capital levy exclusions, and maker-checker board governance.
- **Decision:** **Automated fee proration is strictly deferred to Stage 5.**
- **Stage 2 Rule:** All catalog-based cohort invoices apply published fee structure items in full. If a school administrator wishes to charge a reduced amount for a late admission, they issue an individual ad-hoc invoice with custom line item amounts.

---

## 6. Concurrency, Idempotency & Batch Processing Architecture

SchoolOS v2 operates on NestJS and PostgreSQL without distributed message queues (BullMQ/Redis). The batch architecture is designed natively for in-process chunked transactional execution with durable database checkpointing.

### 6.1 Uniqueness Models: Catalog vs. Ad-Hoc Invoices

```sql
-- 1. Catalog-based invoice duplicate protection (excluding voided)
CREATE UNIQUE INDEX "fin_invoices_active_catalog_unique" 
ON "fin_invoices" ("schoolId", "studentId", "termId", "feeStructureId") 
WHERE "status" != 'VOIDED' AND "feeStructureId" IS NOT NULL;

-- 2. Client idempotency for ad-hoc invoices
CREATE UNIQUE INDEX "fin_invoices_school_idempotency_unique" 
ON "fin_invoices" ("schoolId", "idempotencyKey") 
WHERE "idempotencyKey" IS NOT NULL;

-- 3. Scope concurrency lock for active billing runs
CREATE UNIQUE INDEX "fin_billing_runs_active_scope_unique" 
ON "fin_billing_runs" ("schoolId", "termId", "feeStructureId", "targetType", "targetScopeId") 
WHERE "status" IN ('PENDING', 'PROCESSING');
```

### 6.2 The "Voided Invoice Replacement" Controlled Invariant
If a catalog invoice is voided, a simple unique index excluding `VOIDED` could allow an uncontrolled duplicate billing run to silently re-bill the student.
- **Authoritative Rule:** The cohort billing engine queries ALL historical invoices for that `(schoolId, studentId, termId, feeStructureId)`, **INCLUDING `VOIDED` invoices**:
  1. If an active invoice exists $\rightarrow$ `SKIPPED (ALREADY_BILLED)`.
  2. If a `VOIDED` invoice exists $\rightarrow$ The cohort generator **WILL NOT AUTOMATICALLY RE-BILL** the student. It safely skips the student with status `SKIPPED (PREVIOUSLY_VOIDED)` to protect the intentional void.
  3. A student with a voided invoice can ONLY be re-billed if:
     - An explicit ad-hoc or single-student replacement invoice is issued, OR
     - The cohort run explicitly supplies `allowReplacementOfVoided: true`, which populates `replacedInvoiceId` on the new `FinInvoice`, maintaining an unbroken audit lineage to the prior voided invoice.

### 6.3 Batch Processing & Transaction Boundaries

```mermaid
flowchart TD
    API["POST /api/v1/finance/billing-runs"] --> INIT["1. Atomic Insert FinBillingRun<br/>(status: PENDING, leaseExpiresAt: NOW() + 10m)"]
    INIT --> TRANS["2. Update status: PROCESSING"]
    TRANS --> CHUNK["3. Partition Eligible Students<br/>(Chunks of 25-50)"]

    subgraph TX ["Per-Student Transaction Unit (db.$transaction)"]
        CHK["Check Eligibility & Lock Existence"] --> SEQ["SequenceService.nextSequenceNumber(INV)"]
        SEQ --> INS["Insert FinInvoice & FinInvoiceItems"]
        INS --> GL["Post Balanced FinJournalEntry<br/>(Dr 1200, Cr 2030/4020)"]
        GL --> AUD["Insert FinInvoiceAuditLog"]
    end

    CHUNK --> TX
    TX --> UPDATE["4. Update FinBillingRun Progress<br/>(totalGenerated, totalSkipped, totalFailed)"]
    UPDATE --> MORE{"More Chunks?"}
    MORE -- "Yes" --> CHUNK
    MORE -- "No" --> FIN["5. Update status: COMPLETED / PARTIAL_SUCCESS"]
```

1. **Atomic Per-Invoice Unit:** Each invoice creation, its line-item snapshots, General Ledger journal posting, and audit log commit inside a single atomic database transaction (`db.$transaction`).
2. **Failure Isolation:** An unhandled error on student #14 in chunk 2 rolls back student #14 only; student #13 and #15 commit independently.
3. **Durable Lease & Recovery:**
   - The billing run stores `leaseOwner` (process ID) and `leaseExpiresAt` (`NOW() + 10 minutes`).
   - If the server process terminates mid-run, a recovery sweep or re-execution detects `status === 'PROCESSING'` with expired lease.
   - Re-running the batch safely resumes from where it stopped because already-created invoices are detected and safely skipped.
4. **Error Classification:**
   - **Permanent Errors:** Logged in `failureLog` with `isRetryable: false` (e.g. `STUDENT_ENROLLMENT_INACTIVE`, `MISMATCHED_CAMPUS`).
   - **Retryable Errors:** Logged with `isRetryable: true` (e.g. `SERIALIZATION_FAILURE` `40001`, `LOCK_NOT_AVAILABLE` `55P03`).
   - Retry endpoint `POST /api/v1/finance/billing-runs/:id/retry` re-executes only retryable failures.

---

## 7. Guardian and Student Authorization Model

In SchoolOS v2, authorization is strictly decoupled between legal debtor identity and portal viewing access.

### 7.1 Authoritative Authorization Invariants
1. **Debtor Identity:** The debtor is strictly the `Student` (`studentId`). The invoice represents the academic and financial liability of the student record.
2. **Staff Access:** Strictly restricted to `BURSAR`, `SCHOOL_ADMIN`, `TENANT_ADMIN`, and `SUPER_ADMIN`.
   - Campus-restricted bursars can only access invoices where `invoice.campusId === auth.authorizedCampusId` or `invoice.campusId IS NULL` (school-wide).
   - Teachers and other academic staff are strictly forbidden (HTTP 403).
3. **Student Access:** A student user can only view invoices where `invoice.studentId === student.id`.
4. **Guardian Ward Access:**
   - The database model `StudentGuardian` links `guardianId` to `studentId` with flags `isPrimary` and `isEmergencyContact`.
   - **Verification Note:** `canViewInvoices` does NOT exist in `StudentGuardian`. Guardian access is authorized server-side IF AND ONLY IF:
     $$\exists \, sg \in \text{StudentGuardian} : sg.\text{studentId} = \text{invoice}.\text{studentId} \land sg.\text{guardian}.\text{userId} = \text{requestUser}.\text{id}$$
   - **Zero Cross-Ward Leakage:** An invoice for Student A is never exposed to a guardian who is only linked to Student B, even if both students attend the same school or share household relationships.

---

## 8. Ad-Hoc Invoice Specification

Ad-hoc invoices provide authorized bursars with a compliant mechanism to bill individual students for custom or non-catalog assessments.

### 8.1 Governance Rules for Ad-Hoc Invoices
1. **Authorized Roles:** Only `BURSAR`, `SCHOOL_ADMIN`, `TENANT_ADMIN`, and `SUPER_ADMIN`.
2. **Selectable Line Items:** Custom items can be entered with arbitrary descriptive titles, quantities, unit rates, and descriptions.
3. **Fee Category Constraint:** Every line item must be assigned to an approved `FinFeeCategory` enum value (`TUITION`, `FACILITY_LEVY`, `DEVELOPMENT_LEVY`, `EXAMINATION`, `ELECTIVE_ACTIVITY`, `MATERIAL`, `BOARDING`, `OTHER`).
4. **Restricted General Ledger Accounts:**
   - The selected `revenueAccountId` MUST map to an active `FinAccount` in the school belonging to:
     * `FinAccountCategory.REVENUE` (e.g. `4010` Tuition, `4020` Levies/Facilities, `4090` Direct Sales), OR
     * `FinAccountCategory.LIABILITY` with code `2030` (Deferred Revenue).
   - Asset accounts (`1010` Bank, `1020` Till, `1200` AR) and Expense accounts (`5010` Concessions, `5020` Bad Debt) are strictly rejected with HTTP 400 (`INVALID_REVENUE_ACCOUNT_CATEGORY`).
5. **Snapshotting:** Item name, category, unit amount, quantity, subtotal amount, revenue account ID, and revenue account code are snapshotted immutably into `FinInvoiceItem`.
6. **Duplicate Prevention:** The client must supply an `idempotencyKey` UUID; repeated submissions return the existing invoice without creating duplicate charges.

---

## 9. Reconciled Database Schema & Data Models Specification

The schema additions for Stage 2 will be placed in `packages/database/prisma/schema.prisma`.

### 9.1 Proposed Prisma Models

```prisma
enum FinBillingRunStatus {
  PENDING
  PROCESSING
  COMPLETED
  FAILED
  PARTIAL_SUCCESS
}

enum FinBillingTargetType {
  SCHOOL_WIDE
  CAMPUS
  CLASS
  CLASS_ARM
  INDIVIDUAL
}

enum FinInvoiceStatus {
  DRAFT
  ISSUED
  PARTIALLY_PAID
  PAID
  VOIDED
}

model FinBillingRun {
  id             String               @id @default(uuid())
  tenantId       String
  schoolId       String
  campusId       String?
  academicYearId String
  termId         String
  feeStructureId String
  targetType     FinBillingTargetType
  targetScopeId  String               // e.g. classId, classArmId, campusId, or "SCHOOL_WIDE"
  runNumber      String               // e.g. "RUN-2026-000001"
  status         FinBillingRunStatus  @default(PENDING)
  effectiveDate  DateTime             @default(now())
  totalEligible  Int                  @default(0)
  totalGenerated Int                  @default(0)
  totalSkipped   Int                  @default(0)
  totalFailed    Int                  @default(0)
  totalAmount    Decimal              @default(0) @db.Decimal(14, 2)
  notes          String?
  failureLog     Json?                // Array of { studentId, studentNumber, errorCode, errorMessage, isRetryable }
  idempotencyKey String?
  leaseOwner     String?              // Worker / Process ID holding execution lease
  leaseExpiresAt DateTime?            // Expiration timestamp for lease recovery
  executedById   String
  startedAt      DateTime?
  completedAt    DateTime?
  createdAt      DateTime             @default(now())
  updatedAt      DateTime             @updatedAt

  tenant         Tenant               @relation(fields: [tenantId], references: [id], onDelete: Cascade)
  school         School               @relation(fields: [tenantId, schoolId], references: [tenantId, id], onDelete: Cascade)
  campus         Campus?              @relation(fields: [tenantId, schoolId, campusId], references: [tenantId, schoolId, id], onDelete: SetNull)
  academicYear   AcademicYear         @relation(fields: [academicYearId], references: [id], onDelete: Restrict)
  term           AcademicTerm         @relation(fields: [termId], references: [id], onDelete: Restrict)
  feeStructure   FinFeeStructure      @relation(fields: [feeStructureId], references: [id], onDelete: Restrict)
  invoices       FinInvoice[]

  @@unique([schoolId, runNumber])
  @@index([tenantId, schoolId])
  @@index([academicYearId, termId])
  @@index([status])
  @@map("fin_billing_runs")
}

model FinInvoice {
  id                String           @id @default(uuid())
  tenantId          String
  schoolId          String
  campusId          String?
  billingRunId      String?
  studentId         String
  academicYearId    String
  termId            String
  feeStructureId    String?
  journalEntryId    String?
  replacedInvoiceId String?          // Audit link if replacing a previously voided invoice
  idempotencyKey    String?
  invoiceNumber     String           // e.g. "INV-2026-000001"
  status            FinInvoiceStatus @default(DRAFT)
  issueDate         DateTime         @default(now())
  dueDate           DateTime
  currency          String           @default("NGN")
  subtotalAmount    Decimal          @db.Decimal(12, 2)
  discountAmount    Decimal          @default(0) @db.Decimal(12, 2)
  totalAmount       Decimal          @db.Decimal(12, 2)
  paidAmount        Decimal          @default(0) @db.Decimal(12, 2)
  balanceRemaining  Decimal          @db.Decimal(12, 2)
  notes             String?
  voidReason        String?
  voidedAt          DateTime?
  voidedById        String?
  createdById       String
  createdAt         DateTime         @default(now())
  updatedAt         DateTime         @updatedAt

  tenant            Tenant           @relation(fields: [tenantId], references: [id], onDelete: Cascade)
  school            School           @relation(fields: [tenantId, schoolId], references: [tenantId, id], onDelete: Cascade)
  campus            Campus?          @relation(fields: [tenantId, schoolId, campusId], references: [tenantId, schoolId, id], onDelete: SetNull)
  billingRun        FinBillingRun?   @relation(fields: [billingRunId], references: [id], onDelete: SetNull)
  student           Student          @relation(fields: [studentId], references: [id], onDelete: Restrict)
  academicYear      AcademicYear     @relation(fields: [academicYearId], references: [id], onDelete: Restrict)
  term              AcademicTerm     @relation(fields: [termId], references: [id], onDelete: Restrict)
  feeStructure      FinFeeStructure? @relation(fields: [feeStructureId], references: [id], onDelete: SetNull)
  journalEntry      FinJournalEntry? @relation(fields: [journalEntryId], references: [id], onDelete: SetNull)
  replacedInvoice   FinInvoice?      @relation("InvoiceReplacements", fields: [replacedInvoiceId], references: [id], onDelete: SetNull)
  replacementOf     FinInvoice[]     @relation("InvoiceReplacements")
  items             FinInvoiceItem[]
  auditLogs         FinInvoiceAuditLog[]

  @@unique([schoolId, invoiceNumber])
  @@index([tenantId, schoolId])
  @@index([studentId, academicYearId, termId])
  @@index([status])
  @@map("fin_invoices")
}

model FinInvoiceItem {
  id                 String              @id @default(uuid())
  tenantId           String
  schoolId           String
  invoiceId          String
  feeStructureItemId String?
  revenueAccountId   String              // Foreign key to FinAccount.id
  revenueAccountCode String              // Snapshot account code, e.g. "2030", "4010", "4020"
  name               String              // Snapshot name (e.g. "Tuition Fee")
  category           FinFeeCategory
  quantity           Int                 @default(1)
  unitAmount         Decimal             @db.Decimal(12, 2)
  subtotalAmount     Decimal             @db.Decimal(12, 2)
  description        String?
  createdAt          DateTime            @default(now())

  tenant             Tenant              @relation(fields: [tenantId], references: [id], onDelete: Cascade)
  school             School              @relation(fields: [tenantId, schoolId], references: [tenantId, id], onDelete: Cascade)
  invoice            FinInvoice          @relation(fields: [invoiceId], references: [id], onDelete: Cascade)
  feeStructureItem   FinFeeStructureItem? @relation(fields: [feeStructureItemId], references: [id], onDelete: SetNull)
  revenueAccount     FinAccount          @relation(fields: [tenantId, schoolId, revenueAccountId], references: [tenantId, schoolId, id], onDelete: Restrict)

  @@index([tenantId, schoolId])
  @@index([invoiceId])
  @@index([revenueAccountId])
  @@map("fin_invoice_items")
}

model FinInvoiceAuditLog {
  id             String           @id @default(uuid())
  tenantId       String
  schoolId       String
  invoiceId      String
  previousStatus FinInvoiceStatus?
  newStatus      FinInvoiceStatus
  action         String           // e.g. "ISSUED", "VOIDED"
  reason         String?
  metadata       Json?
  performedById  String
  createdAt      DateTime         @default(now())

  tenant         Tenant           @relation(fields: [tenantId], references: [id], onDelete: Cascade)
  school         School           @relation(fields: [tenantId, schoolId], references: [tenantId, id], onDelete: Cascade)
  invoice        FinInvoice       @relation(fields: [invoiceId], references: [id], onDelete: Cascade)

  @@index([tenantId, schoolId])
  @@index([invoiceId])
  @@map("fin_invoice_audit_logs")
}
```

### 9.2 Additive Raw SQL Migration Script Specifications
The migration script will be purely additive (preserving all Stage 1 tables) and will execute:
1. **Table Creation:** `fin_billing_runs`, `fin_invoices`, `fin_invoice_items`, `fin_invoice_audit_logs`.
2. **Partial Unique Indexes (PostgreSQL):**
   ```sql
   -- Single active catalog invoice per student, term, and fee structure
   CREATE UNIQUE INDEX "fin_invoices_active_catalog_unique" 
   ON "fin_invoices" ("schoolId", "studentId", "termId", "feeStructureId") 
   WHERE "status" != 'VOIDED' AND "feeStructureId" IS NOT NULL;

   -- Ad-hoc invoice client idempotency
   CREATE UNIQUE INDEX "fin_invoices_school_idempotency_unique" 
   ON "fin_invoices" ("schoolId", "idempotencyKey") 
   WHERE "idempotencyKey" IS NOT NULL;

   -- Scope concurrency lock for active billing runs
   CREATE UNIQUE INDEX "fin_billing_runs_active_scope_unique" 
   ON "fin_billing_runs" ("schoolId", "termId", "feeStructureId", "targetType", "targetScopeId") 
   WHERE "status" IN ('PENDING', 'PROCESSING');
   ```
3. **Check Constraints:**
   ```sql
   -- Balance arithmetic integrity
   ALTER TABLE "fin_invoices" 
   ADD CONSTRAINT "chk_fin_invoice_balance" 
   CHECK ("balanceRemaining" = "totalAmount" - "paidAmount");

   -- Line item subtotal arithmetic integrity
   ALTER TABLE "fin_invoice_items" 
   ADD CONSTRAINT "chk_fin_invoice_item_subtotal" 
   CHECK ("subtotalAmount" = "unitAmount" * "quantity");

   -- Prevent negative quantities or rates
   ALTER TABLE "fin_invoice_items" 
   ADD CONSTRAINT "chk_fin_invoice_item_positive" 
   CHECK ("quantity" > 0 AND "unitAmount" >= 0);
   ```

---

## 10. Reconciled API Specification & Data Transfer Objects (DTOs)

### 10.1 Endpoints (`apps/api/src/modules/finance`)

#### A. Cohort Billing Runs (`FinanceBillingRunController` — `/api/v1/finance/billing-runs`)
- `POST /api/v1/finance/billing-runs` — Initialize and execute cohort billing run.
- `GET /api/v1/finance/billing-runs` — List historical runs with academic/campus filters.
- `GET /api/v1/finance/billing-runs/:id` — Retrieve run details, chunked progress, and failure logs.
- `POST /api/v1/finance/billing-runs/:id/retry` — Retry failed student records marked retryable.

#### B. Invoice Management (`FinanceInvoiceController` — `/api/v1/finance/invoices`)
- `GET /api/v1/finance/invoices` — Query invoices with multi-criteria filters (status, class, student, campus, term).
- `GET /api/v1/finance/invoices/:id` — Full invoice detail, line-item snapshots, GL links, and audit trail.
- `POST /api/v1/finance/invoices/ad-hoc` — Create and issue an individual student ad-hoc invoice.
- `POST /api/v1/finance/invoices/:id/void` — Authorized voiding of an unpaid invoice with mandatory justification.
- `GET /api/v1/finance/invoices/student/:studentId/summary` — Read-only debtor summary (current balance and active term invoice count).

### 10.2 Reconciled DTOs

```typescript
export class CreateCohortBillingRunDto {
  @IsUUID()
  academicYearId: string;

  @IsUUID()
  termId: string;

  @IsUUID()
  feeStructureId: string;

  @IsEnum(FinBillingTargetType)
  targetType: FinBillingTargetType;

  @IsString()
  targetScopeId: string; // classId, classArmId, campusId, or "SCHOOL_WIDE"

  @IsOptional()
  @IsDateString()
  effectiveDate?: string;

  @IsDateString()
  dueDate: string;

  @IsOptional()
  @IsString()
  idempotencyKey?: string;

  @IsOptional()
  @IsBoolean()
  allowReplacementOfVoided?: boolean = false;

  @IsOptional()
  @IsString()
  notes?: string;
}

export class AdHocInvoiceItemDto {
  @IsString()
  name: string;

  @IsEnum(FinFeeCategory)
  category: FinFeeCategory;

  @IsInt()
  @Min(1)
  quantity: number = 1;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  unitAmount: number;

  @IsUUID()
  revenueAccountId: string; // Foreign key to FinAccount.id

  @IsOptional()
  @IsString()
  description?: string;
}

export class CreateAdHocInvoiceDto {
  @IsUUID()
  studentId: string;

  @IsUUID()
  academicYearId: string;

  @IsUUID()
  termId: string;

  @IsOptional()
  @IsUUID()
  campusId?: string;

  @IsDateString()
  dueDate: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => AdHocInvoiceItemDto)
  items: AdHocInvoiceItemDto[];

  @IsString()
  idempotencyKey: string;

  @IsOptional()
  @IsUUID()
  replacedInvoiceId?: string;

  @IsOptional()
  @IsString()
  notes?: string;
}

export class VoidInvoiceDto {
  @IsString()
  @MinLength(10, { message: "Audit void reason must be at least 10 characters long" })
  reason: string;
}
```

---

## 11. Staged Implementation Sequence & Dependencies

- **Phase 2A: Schema & Database Integrity**
  - Add models, relations, and enums to `packages/database/prisma/schema.prisma`.
  - Generate additive migration script (without hardcoding a future timestamp).
  - Apply strictly to `schoolos_v2_test`.
  - Execute raw SQL installation of check constraints and partial unique indexes.
  - Author and pass `packages/database/test/finance-stage2.integrity.test.js`.
- **Phase 2B: Core Invoicing & Cohort Services**
  - Author `BillingRunService` and `InvoiceService` in `apps/api/src/modules/finance/services/`.
  - Integrate with `SequenceService` for `INV-YYYY-XXXXXX` and `RUN-YYYY-XXXXXX`.
  - Integrate with `GeneralLedgerService` for balanced issuance postings and exact voiding reversals.
  - Implement durable in-process chunked processing with lease recovery.
- **Phase 2C: API Endpoints & RBAC Controllers**
  - Author `FinanceBillingRunController` and `FinanceInvoiceController`.
  - Implement DTO validation, revenue account category guards, and multi-campus filters.
  - Author and pass integration test suite `apps/api/test/finance-stage2.e2e.test.js`.
- **Phase 2D: Bursar Frontend Workspace**
  - Build Invoicing Hub (`/dashboard/finance/invoices`) with KPI cards, scope filters, Billing Wizard modal, Ad-Hoc modal, and `@media print` drawer.
  - Author and pass frontend test suite `apps/web/test/finance-invoices.frontend.test.mjs`.
- **Phase 2E: Regression, Production Build & Owner Acceptance Walkthrough**
  - Full automated regression test suites across database, backend API, and web packages.
  - Clean production builds (`@schoolos/web build` and `@schoolos/api build`).
  - Prepare 10-point Owner Manual Browser Acceptance Checklist.

---

## 12. Comprehensive Acceptance Criteria & Verification Matrix

### 12.1 Database Integrity Tests (`packages/database/test/finance-stage2.integrity.test.js`)
1. **Schema Assertions:** Verify creation of `fin_billing_runs`, `fin_invoices`, `fin_invoice_items`, `fin_invoice_audit_logs`.
2. **Balance Constraint:** Direct insert violating `balanceRemaining = totalAmount - paidAmount` is rejected by PostgreSQL.
3. **Subtotal Constraint:** Direct insert violating `subtotalAmount = unitAmount * quantity` is rejected by PostgreSQL.
4. **Catalog Unique Index:** Direct duplicate insert for same `(schoolId, studentId, termId, feeStructureId)` where `status != 'VOIDED'` is rejected by PostgreSQL.
5. **Idempotency Unique Index:** Direct duplicate insert for same `(schoolId, idempotencyKey)` is rejected by PostgreSQL.

### 12.2 Backend API Integration Tests (`apps/api/test/finance-stage2.e2e.test.js`)
1. **Sequential Numbering:** Cohort billing run across active class students produces sequential, gapless `INV-YYYY-XXXXXX` numbers.
2. **Revenue Recognition Policy:** Future-term tuition issuance credits Deferred Revenue `2030`; immediate levy credits `4020`.
3. **Duplicate Run Protection:** Re-running cohort run skips all previously invoiced students (`totalSkipped = N`, `totalGenerated = 0`).
4. **Controlled Void Replacement:** Re-running a cohort run skips previously voided students (`SKIPPED (PREVIOUSLY_VOIDED)`), preventing accidental duplicate billing.
5. **Mid-Term Admission:** Enrolling a new student and re-running invoices only the new student.
6. **Class Transfer Continuity:** Transferring a student preserves historical Class A invoices without automated deletion or recreation.
7. **Ad-Hoc Revenue Account Guard:** Attempting to use an Asset account (`1010` Bank) or Expense account (`5010`) as a line item revenue account is rejected with HTTP 400.
8. **Exact Voiding Reversal:** Voiding an unpaid invoice executes an exact compensating journal reversal mirroring original accounts and amounts line-for-line.
9. **Paid Invoice Void Lock:** Attempting to void an invoice where `paidAmount > 0` is rejected with HTTP 400 (`CANNOT_VOID_PAID_INVOICE_REQUIRES_CREDIT_NOTE`).
10. **Multi-Campus Boundary:** Campus A bursar cannot generate invoices for Campus B students (HTTP 403 Forbidden).
11. **Teacher RBAC Lockout:** Teacher role attempting to access billing runs or invoices is rejected with HTTP 403 Forbidden.

### 12.3 Owner Manual Browser Acceptance Checklist (10 Scenarios)

| # | Acceptance Scenario | Verification Action | Expected Result |
| :-: | :--- | :--- | :--- |
| **1** | **Invoicing Hub Navigation** | Navigate from Dashboard Finance banner to `/dashboard/finance/invoices` | Hub loads with KPI metrics, academic filters, and invoice table |
| **2** | **Cohort Billing Execution** | Launch Wizard, select Class & published Fee Structure, execute | Invoices generated with sequential `INV-` numbers for eligible students |
| **3** | **Duplicate Run Idempotency**| Re-run Wizard with same scope | System safely skips all students; 0 duplicate invoices created |
| **4** | **Mid-Term Student Join** | Admit a new student, run incremental cohort billing | Only the newly admitted student is invoiced; existing cohort skipped |
| **5** | **Ad-Hoc Invoice Creation** | Create individual student invoice with custom line items | Invoice generated with valid line totals, revenue accounts, and sequence |
| **6** | **GL Accrual Integrity** | Inspect issued invoice's linked General Ledger journal entry | Balanced entry: Debit `1200` AR, Credit `2030` Deferred Rev / `4020` Levy |
| **7** | **Invoice Detail & Print** | Open invoice drawer and trigger "Print Official Invoice" | Clean high-fidelity printable invoice renders with school branding |
| **8** | **Audit-Gated Voiding** | Void an unpaid invoice with mandatory justification reason | Status transitions to `VOIDED`, exact GL reversal posted, audit logged |
| **9** | **Campus Station Boundary** | Campus Bursar attempts to invoice foreign campus | Action blocked by UI and rejected with HTTP 403 Forbidden |
| **10**| **Teacher RBAC Lockout** | Log in as Teacher and navigate to `/dashboard/finance/invoices` | Access denied / redirected with HTTP 403 Forbidden |

---

## 13. Deferred Dependencies for Later Finance Stages

1. **Stage 3 (Cashier Terminal, Payments & Official Receipts):**
   - Mutation of `paidAmount` and `balanceRemaining` on invoices.
   - Transition of invoice status to `PARTIALLY_PAID` and `PAID`.
   - Multi-channel cashier payments (Cash, Transfer, POS).
   - Official receipt generation (`REC-YYYY-XXXXXX`).
2. **Stage 4 (Wallets & Family Financial Management):**
   - Stored-value parent/guardian wallets.
   - Routing overpayments to wallet credit balances.
   - Sibling family billing aggregation.
3. **Stage 5 (Governance, Concessions & Refunds):**
   - Credit note issuance (`CRN-YYYY-XXXXXX`) for mid-term class transfer adjustments and course drops.
   - 3-way refund disbursal engine.
   - Automated attendance-based tuition proration policy engine.
4. **Stage 6 (Debtor Aging & Self-Service Portal):**
   - Automated periodic deferred revenue recognition sweeps.
   - Accounts Receivable aging reports (0–30, 31–60, 61–90, 90+ days).
   - Guardian self-service payment portal.
