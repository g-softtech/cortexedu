# SCHOOL OS V2 — FINANCE VERTICAL STAGE 2 DESIGN CONTRACT
## Billing & Cohort Invoicing Engine Architecture Baseline (Final Sign-off)

**Document Version:** 2.3.0 (Final Architecture Sign-Off Baseline)  
**Status:** APPROVED ARCHITECTURE BASELINE (AWAITING FORMAL IMPLEMENTATION AUTHORIZATION)  
**Author:** AI Architecture Team & SchoolOS Core Platform  
**Parent Blueprint:** `docs/FINANCE_PARITY_AND_ARCHITECTURE_DESIGN.md` (v2.2.0)  
**Foundation Checkpoint (Stage 1 Closed):** `8ecf5d042186dfbb8585d7fa512c74c0d65d7f0e`  
**Initial Planning Checkpoint:** `9d9454e0696a321d2ae2b710c3bc61a7cc0dc45d`  
**Reconciliation Checkpoint:** `b7162d94a87f353010cb8d584a35e66ac10c069a`  
**Design Sign-Off Checkpoint:** `6e4a7c6845868bdcf03beb30b67b3b571cd934cf`  
**Final Amendment Checkpoint:** `fcd221311f18b089dcf52eefd42010ebebbac129`  
**Execution Target:** `C:\Users\gbemi\OneDrive\Desktop\schoolOS-v2`  

---

## 1. Executive Summary & Strict Scope Boundaries

Finance Vertical Stage 1 established the core general ledger, canonical Chart of Accounts v2.2.0, atomic monotonic sequences, and the multi-campus Fee Structure catalog. Stage 2 builds directly upon this foundation to introduce the **Billing & Cohort Invoicing Engine**.

The purpose of Stage 2 is to transform active Fee Structures and authoritative historical student enrollments into sequentially numbered, immutable, legally binding, itemized **Invoices** (`FinInvoice` and `FinInvoiceItem`), backed by balanced double-entry General Ledger postings and transaction-safe worker fencing, while governing dynamic student movements (mid-term joins, transfers, withdrawals) without duplicate billing.

### 1.1 Explicit In-Scope vs. Out-of-Scope Matrix

| Domain Dimension | Strictly In Scope for Stage 2 | Strictly Deferred (Stages 3–7 Dependencies) |
| :--- | :--- | :--- |
| **Cohort Billing** | Cohort batch runs (`FinBillingRun`) targeted by School, Campus, Class, or Arm with durable in-process chunking and in-transaction worker fencing assertions. | Distributed external worker queues (BullMQ/Redis) — does not exist in v2 infrastructure. |
| **Ad-Hoc Invoicing** | Supplementary / non-catalog charges only. Catalog tuition replacement permitted ONLY against a previously voided invoice with row-locked serialization and audit evidence. | Point-of-sale retail cashier terminal (Stage 3). |
| **Fee Application** | Resolving `PUBLISHED` fee structures, snapshotting item rates immutably into `FinInvoiceItem` rows. | Retroactive catalog re-billing or dynamic price mutation. |
| **Revenue Recognition** | Distinguishing Accounts Receivable recognition from Revenue vs. Deferred Revenue (`2030` vs `4010`/`4020`/`4090`) based on term timing. | Automated term-end deferred revenue recognition sweeps (Stage 6 / GL closing). |
| **Invoice States** | Explicit 3-state lifecycle for Stage 2: `DRAFT`, `ISSUED`, `VOIDED`. `CANCELLED` is removed. | Payment-derived states `PARTIALLY_PAID` and `PAID` (Stage 3). |
| **Payments & Receipts** | Minimum data foundation on `FinInvoice`: `totalAmount`, `paidAmount` (initialized to 0), `balanceRemaining` (initialized to `totalAmount`). | Recording payments, receipt numbering, payment allocations, cashier ledger (Stage 3). |
| **Wallets & Refunds** | None. Zero wallet operations. | Double-entry family wallets, overpayment routing, student wallet credit conversions (Stage 4). |
| **Adjustments & Credit Notes** | Authorized voiding of UNPAID invoices ONLY with exact General Ledger reversal. | Credit note generation (`CRN-`), refund settlement, partial invoice credit adjustments (Stage 5). |
| **Fee Proration** | Explicitly deferred. Invoices apply catalog rates in full for eligible students. Ad-hoc invoicing must not be an undocumented proration backdoor. | Automated attendance/calendar-based tuition proration policy engine (Stage 5). |
| **Debtor & Access Control** | Debtor is strictly the `Student`. Administrative endpoints only (`/api/v1/finance/billing-runs` and `/api/v1/finance/invoices`). | Guardian financial self-service portal, guardian-facing invoice endpoints, payment gateways (Stage 6). |

---

## 2. Legacy vs. v2 Billing Parity & Gap Matrix

| Architectural Dimension | Legacy `schoolOS` Behavior (Defective) | SchoolOS v2 Reconciled Architecture (Authoritative Standard) |
| :--- | :--- | :--- |
| **Invoice Numbering** | Non-sequential `Math.random().toString(36)` (`INV-YYYYMM-XXXXX`). | Monotonic sequence allocation via `SequenceService` utilizing row locks (`SELECT ... FOR UPDATE` via atomic upsert). Format: `INV-YYYY-XXXXXX`. |
| **Cohort Engine** | No cohort engine; manual single-student clicks. | Chunked `FinBillingRun` batch processor executed in-process with durable database leases, worker fencing tokens, and in-transaction fence validation. |
| **Duplicate Prevention** | Zero constraints; running billing twice billed students multiple times. | Raw SQL partial unique index: `@@unique([schoolId, studentId, termId, feeStructureId]) WHERE status != 'VOIDED' AND feeStructureId IS NOT NULL`. |
| **Controlled Replacement** | Deleting or voiding an invoice allowed silent uncontrolled re-billing. | Re-billing a previously voided catalog invoice requires row-locked serialization and database-enforced partial unique index on `replacedInvoiceId`. |
| **Enrollment Validation** | Billed any student record based on current status alone, including withdrawn or suspended students. | Evaluates authoritative historical enrollment date intervals: `enrollmentDate <= effectiveDate AND (exitDate IS NULL OR exitDate > effectiveDate)`. |
| **Line Item Snapshotting** | Dynamic catalog lookups; price edits mutated historical invoices. | Deep immutable snapshots in `FinInvoiceItem`: captures `name`, `category`, `unitAmount`, `quantity`, `subtotal`, and GL `revenueAccountId` & `revenueAccountCode`. |
| **Multi-Campus Boundary** | Legacy `Invoice` lacked `campusId`; bursars crossed campus lines. | Strict multi-campus compound keys: `[tenantId, schoolId, campusId]`, campus RBAC guards, and foreign campus lockout. |
| **General Ledger Integration** | Invoices had zero GL entries; trial balance was impossible. | Balanced double-entry posting generated at issuance: Debit `1200` (AR), Credit `2030` (Deferred Revenue) or `4010`/`4020`/`4090` (Earned Revenue). |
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

## 5. Historically Correct Student Enrollment Eligibility

A student's current status at the moment of billing is insufficient to determine billing eligibility. Eligibility must be evaluated against **authoritative historical enrollment date intervals** recorded on `StudentEnrollment`.

### 5.1 Authoritative Source & Date-Interval Eligibility Model
In SchoolOS v2, `StudentEnrollment` (`acd_student_enrollments`) provides the definitive, effective-dated record of student academic placement:
- `enrollmentDate DateTime`: The exact effective start timestamp of the placement.
- `exitDate DateTime?`: The effective termination timestamp (populated when transitioning to `TRANSFERRED`, `WITHDRAWN`, `COMPLETED`, or `PROMOTED`).
- `status EnrollmentStatus`: Current lifecycle placement flag.
- `academicYearId String`, `classId String`, `classArmId String?`, `campusId String`.

Inspection of the actual schema confirms that `StudentEnrollment` retains exact effective date boundaries (`enrollmentDate` and `exitDate`).

To establish whether a student was actively placed in a target cohort (`academicYearId`, `classId`, optional `classArmId`, `campusId`) as of the billing cut-off date (`effectiveDate`):
$$\text{enrollment}.\text{academicYearId} = \text{targetAcademicYearId} \land \text{enrollment}.\text{classId} = \text{targetClassId}$$
$$\land \; \text{enrollment}.\text{enrollmentDate} \le \text{effectiveDate}$$
$$\land \; (\text{enrollment}.\text{exitDate} \text{ IS NULL} \lor \text{enrollment}.\text{exitDate} > \text{effectiveDate})$$

### 5.2 Decoupling Current Status from Historical Eligibility

A change to a student's current enrollment status (such as a subsequent transfer or withdrawal) **must not automatically disqualify the student from a billing run whose effective date precedes the transfer or withdrawal date**:
- **Scenario:** A billing run is initiated for First Term with `effectiveDate = 2026-10-01`. Student S was enrolled on `2026-09-01`. Student S subsequently withdraws or transfers on `2026-10-15` (`exitDate = 2026-10-15`, `status = WITHDRAWN`).
- **Rule:** When the billing worker evaluates Student S, it queries the enrollment row under a row lock (`FOR SHARE`). It evaluates:
  `enrollmentDate (2026-09-01) <= effectiveDate (2026-10-01)` AND `exitDate (2026-10-15) > effectiveDate (2026-10-01)`.
  **Condition is SATISFIED.** Student S was actively enrolled and receiving instructional services on `effectiveDate`. Student S is issued the invoice. The fact that their *current* status at processing time is `WITHDRAWN` does not override their valid historical eligibility on the billing effective date.

### 5.3 Explicit Boundary Behaviors

| Lifecycle Event | Authoritative Interval Evaluation | Invoicing Engine Action in Stage 2 | Accounting & Audit Invariant |
| :--- | :--- | :--- | :--- |
| **Late Admissions Mid-Term** | Enrolled at Week 4: `enrollmentDate = W4`. Evaluated with `effectiveDate >= W4`. Condition satisfied. | Included in incremental cohort run. Billed for full catalog fee structure. | Standard issuance: Debit `1200` AR, Credit `2030` Deferred Revenue / `4020` Levies. |
| **Join After Billing Cut-Off** | Evaluated with `effectiveDate < enrollmentDate`. Condition fails. | Safely skipped during current run. Invoiced in subsequent incremental run when `effectiveDate` advances. | No invoice generated; zero ledger impact. |
| **Class / Arm Transfer Mid-Term** | Transferred from Class A to Class B on Week 6: Class A has `exitDate = W6, status = TRANSFERRED`. Class B has `enrollmentDate = W6, status = ACTIVE`. | **Historical Class A invoice is strictly preserved.** Class B is not automatically invoiced. Zero automated deletion or invoice recreation. Differential billing is deferred to Stage 5. | Historical Class A debt remains valid on ledger. Student is not double-billed for Class B. |
| **Campus Transfer Mid-Term** | Campus A has `exitDate`. Campus B has `enrollmentDate`. | Existing invoice on Campus A is preserved. Campus B bursar cannot generate a duplicate catalog invoice for the same term. | Cross-campus isolation strictly maintained. |
| **Mid-Term Withdrawal** | Student withdrew on Week 5: `exitDate = W5, status = WITHDRAWN`. | If student attended on or before `effectiveDate` (i.e. `effectiveDate < W5`), they remain eligible and are billed. If invoice remains unpaid, Bursar performs authorized manual voiding. | If unpaid, voiding executes exact GL reversal (Debit `2030`, Credit `1200`). If paid, refund is deferred to Stage 5. |
| **Student Suspension** | Recorded on `Student.status === 'SUSPENDED'`. `StudentEnrollment.exitDate` is NULL. | Suspension does not extinguish term fee liability. Student remains eligible and billed unless formal withdrawal occurred before the term. | Contractual tuition debt remains intact on ledger. |
| **Re-Enrollment** | Re-admitted student receives a distinct `StudentEnrollment` row with new `enrollmentDate`. | Evaluated strictly against the active enrollment row corresponding to the target session and class. | Standard invoice issuance under new enrollment ID. |
| **In-Flight Concurrent Mutation** | Enrollment row is queried with `FOR SHARE`. | Serializes after any concurrent admin update. Evaluates effective dates. If `exitDate <= effectiveDate` (exited on/before cut-off) or `enrollmentDate > effectiveDate` (joined after cut-off), student is skipped (`SKIPPED (NOT_ELIGIBLE_ON_EFFECTIVE_DATE)`). | Current status does not override valid historical eligibility; serialization guarantees consistent evaluation. |

### 5.4 Formal Deferral of Automated Fee Proration
Automated fee proration (e.g. discounting tuition based on weeks attended) requires complex school-level policy engines, attendance thresholds, non-proratable capital levy exclusions, and maker-checker board governance.
- **Decision:** **Automated fee proration is strictly deferred to Stage 5.**
- **Stage 2 Rule:** All catalog-based cohort invoices apply published fee structure items in full. Ad-hoc invoicing must **never** be used as an undocumented substitute for automated proration.

---

## 6. Ad-Hoc vs. Catalog Billing Governance & Referential Integrity

### 6.1 Ad-Hoc Invoicing Rules & Tuition Anti-Duplication
1. **Primary Purpose:** Ad-hoc invoices represent **strictly supplementary / non-catalog charges** (e.g. property damage repairs, excursions, remedial program enrollment, lost library books, uniforms, materials).
2. **Strict Prohibition on Unvetted Custom Tuition:**
   - An ad-hoc invoice is **STRICTLY FORBIDDEN from including any line item with `category === 'TUITION'`** on a clean slate. Supplying an arbitrary reason code does **not** bypass this restriction.
   - An ad-hoc invoice cannot be used to bill custom or discounted tuition for newly admitted or transferring students.
3. **The Sole Exception: Formal Replacement of a Voided Catalog Tuition Invoice:**
   An ad-hoc invoice may include a `TUITION` line item IF AND ONLY IF it represents a concurrency-safe replacement of a previously voided catalog invoice.

### 6.2 Concurrency-Safe Tuition Replacement Architecture
To prevent two simultaneous requests from replacing the same voided catalog tuition invoice:

```mermaid
sequenceDiagram
    autonumber
    participant Client1 as Request 1
    participant Client2 as Request 2
    participant DB as PostgreSQL (db.$transaction)
    participant Orig as Original Voided Invoice Row

    Note over Client1,Client2: Simultaneous Requests to Replace Voided Invoice V1
    Client1->>DB: BEGIN TRANSACTION
    Client1->>Orig: 1. SELECT ... FOR UPDATE (Lock V1)
    Note over Orig: Row Lock Acquired by Request 1
    Client2->>DB: BEGIN TRANSACTION
    Client2->>Orig: 2. SELECT ... FOR UPDATE (Lock V1)
    Note over Client2,Orig: Request 2 BLOCKS waiting for Row Lock

    Client1->>DB: 3. Verify V1 is VOIDED & same student/term
    Client1->>DB: 4. INSERT FinInvoice (replacedInvoiceId = V1.id)
    Note over DB: Index fin_invoices_active_replacement_unique verified
    Client1->>DB: COMMIT TRANSACTION
    Note over Orig: Lock Released

    Note over Client2,Orig: Request 2 Unblocks & Reads V1
    Client2->>DB: 5. INSERT FinInvoice (replacedInvoiceId = V1.id)
    DB-->>Client2: 6. ERROR: unique_violation (23505)<br/>Active replacement already exists!
    Client2->>DB: ROLLBACK TRANSACTION
```

1. **Layer 1: Database-Enforced Partial Unique Index (Hard PostgreSQL Invariant):**
   ```sql
   CREATE UNIQUE INDEX "fin_invoices_active_replacement_unique" 
   ON "fin_invoices" ("schoolId", "replacedInvoiceId") 
   WHERE "status" != 'VOIDED' AND "replacedInvoiceId" IS NOT NULL;
   ```
   This database constraint physically guarantees that at most ONE active invoice can ever reference a given `replacedInvoiceId` within a school. Simultaneous attempts to insert active replacements fail with `23505 unique_violation`.
2. **Layer 2: Row-Level Locking (`FOR UPDATE`) on Original Voided Invoice:**
   Inside `db.$transaction`:
   ```sql
   SELECT id, schoolId, studentId, academicYearId, termId, status, invoiceNumber 
   FROM "fin_invoices" 
   WHERE id = $replacedInvoiceId AND schoolId = $schoolId 
   FOR UPDATE;
   ```
   Serializes concurrent operations. The second transaction blocks until the first completes.
3. **Layer 3: Four-Point Contextual Validation:**
   While holding the `FOR UPDATE` lock, the transaction verifies:
   - `original.status === 'VOIDED'`: Must be a formally voided invoice.
   - `original.schoolId === auth.schoolId`: Cross-school replacement blocked.
   - `original.studentId === payload.studentId`: Must replace the same student debtor's invoice.
   - `original.academicYearId === payload.academicYearId` AND `original.termId === payload.termId`: Must replace within the exact same academic session and term.
4. **Layer 4: Audit Lineage & History Preservation:**
   - The original voided invoice is NEVER mutated, updated, or deleted; historical sequence numbers and reversing journal entries remain intact.
   - The new replacement invoice sets `replacedInvoiceId = original.id`.
   - Mandatory administrative justification ($\ge 15$ characters) is recorded in `FinInvoiceAuditLog` for both invoices.

### 6.3 School-Scoped Account Referential Integrity
In SchoolOS v2, master accounts are strictly scoped to the school via `FinAccount` (`fin_accounts`).
Inspection of `packages/database/prisma/schema.prisma` confirms:
```prisma
model FinAccount {
  id            String             @id @default(uuid())
  tenantId      String
  schoolId      String
  code          String
  name          String
  category      FinAccountCategory
  normalBalance FinNormalBalance
  isActive      Boolean            @default(true)
  ...
  @@unique([tenantId, schoolId, id])
  @@unique([schoolId, code])
  @@map("fin_accounts")
}
```
1. **Database-Enforced Compound Integrity:**
   Because `FinAccount` enforces `@@unique([tenantId, schoolId, id])`, `FinInvoiceItem` will establish an authoritative compound foreign key identical to `FinJournalLine`:
   ```prisma
   revenueAccount FinAccount @relation(fields: [tenantId, schoolId, revenueAccountId], references: [tenantId, schoolId, id], onDelete: Restrict)
   ```
   PostgreSQL enforces at the foreign-key level that an invoice line item can NEVER reference an account belonging to a different school or tenant.
2. **Immutable Snapshot:**
   In addition to the foreign key, `FinInvoiceItem` stores `revenueAccountCode String` as an immutable snapshot (e.g. `"2030"`, `"4010"`, `"4020"`, `"4090"`).
3. **Three-Point Service-Level Validation at Creation:**
   - **School Ownership:** Verified by the database compound foreign key and query context.
   - **Active Status:** `account.isActive === true`.
   - **Permitted Classification:** Category MUST be `FinAccountCategory.REVENUE` (e.g. `4010` Tuition, `4020` Levies, `4090` Direct Sales) OR `FinAccountCategory.LIABILITY` with code `'2030'` (Deferred Revenue). Asset (`1010`, `1020`, `1200`), Expense (`5010`, `5020`), and Equity (`3010`) accounts are strictly rejected with HTTP 400 (`DISALLOWED_INVOICE_ACCOUNT_CATEGORY`).

---

## 7. Concurrency, Worker Fencing & Batch Transaction Boundaries

### 7.1 Billing-Run Concurrency & PostgreSQL NULL Resolution
In PostgreSQL, standard `UNIQUE` constraints treat NULLs as distinct. If `targetScopeId` or optional scope fields were NULL, concurrent school-wide billing runs could bypass the uniqueness constraint.
- **Sentinel Scope Architecture:** The model defines `targetScopeId String` as **guaranteed non-nullable**:
  - For `SCHOOL_WIDE` $\rightarrow$ `targetScopeId = 'SCHOOL_WIDE'`
  - For `CAMPUS` $\rightarrow$ `targetScopeId = campusId`
  - For `CLASS` $\rightarrow$ `targetScopeId = classId`
  - For `CLASS_ARM` $\rightarrow$ `targetScopeId = classArmId`
- **Partial Unique Index:**
  ```sql
  CREATE UNIQUE INDEX "fin_billing_runs_active_scope_unique" 
  ON "fin_billing_runs" ("schoolId", "termId", "feeStructureId", "targetType", "targetScopeId") 
  WHERE "status" IN ('PENDING', 'PROCESSING');
  ```
  Because `targetScopeId` is never NULL, PostgreSQL guarantees 100% collision prevention for active runs across all scope variants.

### 7.2 Transaction-Safe Worker Fencing Architecture

```mermaid
sequenceDiagram
    autonumber
    participant Worker as Worker Process (token: T1)
    participant DB as PostgreSQL (db.$transaction)
    participant Run as fin_billing_runs Row

    Note over Worker,Run: Executing Atomic Unit for Student X
    Worker->>DB: BEGIN TRANSACTION
    Worker->>Run: 1. In-Transaction Fencing Query:<br/>UPDATE fin_billing_runs SET heartbeatAt = NOW(),<br/>leaseExpiresAt = NOW() + 2m, totalGenerated = totalGenerated + 1<br/>WHERE id = :runId AND workerToken = 'T1'<br/>AND status = 'PROCESSING' AND leaseExpiresAt > NOW()
    alt Worker is Valid (rowCount == 1)
        Run-->>DB: Success (Lease renewed, lock verified)
        Worker->>DB: 2. Insert FinInvoice & FinInvoiceItems
        Worker->>DB: 3. Post Balanced FinJournalEntry (Dr 1200, Cr 2030/4020)
        Worker->>DB: 4. Insert FinInvoiceAuditLog
        Worker->>DB: COMMIT TRANSACTION
        Note over Worker,DB: Invoice safely committed
    else Worker Fenced Out / Stale (rowCount == 0)
        Run-->>DB: rowCount == 0 (Token replaced or lease expired!)
        Worker->>DB: 5. Throw WORKER_FENCED_OUT -> ROLLBACK
        Note over Worker,DB: Entire unit rolled back! Zero orphan records!
    end
```

1. **In-Transaction Fencing Assertion:**
   A separate heartbeat outside the transaction is **insufficient** because another worker could acquire the run between the heartbeat and the invoice commit.
   Therefore, **within the exact same database transaction (`tx.$transaction`) responsible for inserting the invoice, line items, journal entry, and audit log**, the worker executes the fencing query:
   ```sql
   UPDATE "fin_billing_runs" 
   SET "heartbeatAt" = NOW(), 
       "leaseExpiresAt" = NOW() + INTERVAL '2 minutes', 
       "totalGenerated" = "totalGenerated" + 1,
       "updatedAt" = NOW()
   WHERE "id" = $runId 
     AND "workerToken" = $myWorkerToken 
     AND "status" = 'PROCESSING' 
     AND "leaseExpiresAt" > NOW();
   ```
2. **Transaction Rollback on Lease Loss:**
   If the update returns `rowCount === 0`:
   - The worker **MUST immediately throw `WORKER_FENCED_OUT`**.
   - PostgreSQL transaction isolation rolls back the entire transaction.
   - **Zero invoices, line items, journal entries, or audit records can ever be committed by a stale worker whose lease expired or was transferred to another worker.**
3. **Safe Worker Recovery:**
   If a worker crashes or stalls beyond 2 minutes, another worker or retry request acquires the run atomically:
   ```sql
   UPDATE "fin_billing_runs" 
   SET "workerToken" = $newWorkerToken, 
       "leaseExpiresAt" = NOW() + INTERVAL '2 minutes', 
       "heartbeatAt" = NOW(),
       "updatedAt" = NOW()
   WHERE "id" = $runId 
     AND "status" = 'PROCESSING' 
     AND "leaseExpiresAt" < NOW();
   ```
4. **Lock Scope & Batch Granularity:**
   To avoid holding database locks across large cohorts, student invoices are processed in small chunks of 25–50 students. The fencing update on `fin_billing_runs` executes per student (or per small atomic sub-chunk), holding row locks for mere milliseconds.

### 7.3 Uniqueness Models for Invoices

```sql
-- 1. Catalog-based invoice duplicate protection (excluding voided)
CREATE UNIQUE INDEX "fin_invoices_active_catalog_unique" 
ON "fin_invoices" ("schoolId", "studentId", "termId", "feeStructureId") 
WHERE "status" != 'VOIDED' AND "feeStructureId" IS NOT NULL;

-- 2. Client idempotency for ad-hoc invoices
CREATE UNIQUE INDEX "fin_invoices_school_idempotency_unique" 
ON "fin_invoices" ("schoolId", "idempotencyKey") 
WHERE "idempotencyKey" IS NOT NULL;

-- 3. Concurrency-safe replacement uniqueness
CREATE UNIQUE INDEX "fin_invoices_active_replacement_unique" 
ON "fin_invoices" ("schoolId", "replacedInvoiceId") 
WHERE "status" != 'VOIDED' AND "replacedInvoiceId" IS NOT NULL;
```

### 7.4 Controlled Void Replacement Invariant
To prevent an automated batch run from silently re-billing a student whose invoice was intentionally voided:
- The cohort engine queries all historical invoices for `(schoolId, studentId, termId, feeStructureId)`, **including `VOIDED` invoices**:
  1. Active invoice exists $\rightarrow$ `SKIPPED (ALREADY_BILLED)`.
  2. `VOIDED` invoice exists $\rightarrow$ `SKIPPED (PREVIOUSLY_VOIDED)`. The student is NOT re-billed automatically.
  3. Re-billing an intentionally voided student requires an explicit replacement request linking `replacedInvoiceId`.

---

## 8. Guardian Boundary & Access Control

### 8.1 Stage 2 Boundary Containment
1. **Debtor Identity:** The debtor is strictly the `Student` (`studentId`). The invoice represents the academic and financial liability of the student record.
2. **Administrative Scope Only in Stage 2:**
   - In Stage 2, **NO Guardian-facing invoice routes, controllers, or self-service features are implemented**.
   - All Stage 2 endpoints are strictly administrative (`/api/v1/finance/billing-runs` and `/api/v1/finance/invoices`), guarded by Bursar / School Admin RBAC.
   - Teachers and other academic staff are strictly forbidden (HTTP 403).
3. **Future Ward Authorization Requirement (Stage 6 Dependency):**
   - In Stage 6 (Debtor Aging & Self-Service Portal), Guardian access will be authorized server-side based on active `StudentGuardian` links:
     $$\exists \, sg \in \text{StudentGuardian} : sg.\text{studentId} = \text{invoice}.\text{studentId} \land sg.\text{guardian}.\text{userId} = \text{requestUser}.\text{id}$$
   - **Zero Cross-Ward Leakage:** Guardians will never have access to invoices of unlinked students, even within the same school or household.

---

## 9. Reconciled Database Schema Models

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
  targetScopeId  String               // Guaranteed non-null: "SCHOOL_WIDE", campusId, classId, or classArmId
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
  workerToken    String?              // Cryptographic UUID worker lease token
  leaseExpiresAt DateTime?            // Timestamp for lease expiration / recovery
  heartbeatAt    DateTime?            // Timestamp of latest worker heartbeat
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

   -- Concurrency-safe replacement uniqueness: at most one active replacement per voided invoice
   CREATE UNIQUE INDEX "fin_invoices_active_replacement_unique" 
   ON "fin_invoices" ("schoolId", "replacedInvoiceId") 
   WHERE "status" != 'VOIDED' AND "replacedInvoiceId" IS NOT NULL;

   -- Scope concurrency lock for active billing runs (non-null targetScopeId)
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
  @MinLength(15, { message: "Administrative justification must be at least 15 characters long if replacing a voided invoice" })
  justification?: string;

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
  - Implement durable in-process chunked processing with worker tokens and in-transaction fencing assertions.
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
6. **Active Replacement Unique Index:** Direct duplicate insert of two active invoices referencing the same `replacedInvoiceId` is rejected by PostgreSQL.
7. **Billing Run Concurrency Lock:** Direct concurrent insert for same `(schoolId, termId, feeStructureId, targetType, targetScopeId)` with `status = 'PROCESSING'` is rejected by PostgreSQL.
8. **School-Account Foreign Key Integrity:** Direct insert into `fin_invoice_items` referencing a `revenueAccountId` belonging to a different school is rejected by PostgreSQL composite foreign key.

### 12.2 Backend API Integration Tests (`apps/api/test/finance-stage2.e2e.test.js`)
1. **Sequential Numbering:** Cohort billing run across active class students produces sequential, gapless `INV-YYYY-XXXXXX` numbers.
2. **Revenue Recognition Policy:** Future-term tuition issuance credits Deferred Revenue `2030`; immediate levy credits `4020`.
3. **Duplicate Run Protection:** Re-running cohort run skips all previously invoiced students (`totalSkipped = N`, `totalGenerated = 0`).
4. **Controlled Void Replacement:** Re-running a cohort run skips previously voided students (`SKIPPED (PREVIOUSLY_VOIDED)`), preventing accidental duplicate billing.
5. **Mid-Term Admission:** Enrolling a new student and re-running invoices only the new student.
6. **Class Transfer Continuity:** Transferring a student preserves historical Class A invoices without automated deletion or recreation.
7. **Historical Eligibility Decoupled from Current Status:** A student who withdrew after the billing cut-off date (`exitDate > effectiveDate`) is successfully billed by a run targeting `effectiveDate`.
8. **In-Transaction Worker Fencing:** Stale worker with mismatched or expired `workerToken` is fenced out during in-transaction fencing update; entire student invoice and journal entry roll back cleanly with zero committed rows.
9. **Concurrency-Safe Tuition Replacement:** Two simultaneous requests attempting to replace the same voided invoice are serialized via `FOR UPDATE`; exactly one succeeds, the second is rejected with HTTP 409 Conflict.
10. **Ad-Hoc Unvetted Tuition Rejection:** Creating an ad-hoc invoice containing `category === 'TUITION'` without a valid `replacedInvoiceId` is rejected with HTTP 400 (`TUITION_REQUIRES_VOIDED_REPLACEMENT`).
11. **Ad-Hoc Revenue Account Guard:** Attempting to use an Asset account (`1010` Bank) or Expense account (`5010`) as a line item revenue account is rejected with HTTP 400.
12. **Exact Voiding Reversal:** Voiding an unpaid invoice executes an exact compensating journal reversal mirroring original accounts and amounts line-for-line.
13. **Paid Invoice Void Lock:** Attempting to void an invoice where `paidAmount > 0` is rejected with HTTP 400 (`CANNOT_VOID_PAID_INVOICE_REQUIRES_CREDIT_NOTE`).
14. **Multi-Campus Boundary:** Campus A bursar cannot generate invoices for Campus B students (HTTP 403 Forbidden).
15. **Teacher RBAC Lockout:** Teacher role attempting to access billing runs or invoices is rejected with HTTP 403 Forbidden.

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
   - Guardian-facing invoice view endpoints and self-service payment checkout portal.
