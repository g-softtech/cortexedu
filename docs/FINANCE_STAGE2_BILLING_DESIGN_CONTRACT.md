# SCHOOL OS V2 — FINANCE VERTICAL STAGE 2 DESIGN CONTRACT
## Billing & Cohort Invoicing Engine Architecture Baseline

**Document Version:** 1.0.0  
**Status:** DRAFT ARCHITECTURE CONTRACT (AWAITING FORMAL IMPLEMENTATION AUTHORIZATION)  
**Author:** AI Architecture Team & SchoolOS Core Platform  
**Parent Blueprint:** `docs/FINANCE_PARITY_AND_ARCHITECTURE_DESIGN.md` (v2.2.0)  
**Foundation Checkpoint (Stage 1 Closed):** `8ecf5d042186dfbb8585d7fa512c74c0d65d7f0e`  
**Execution Target:** `C:\Users\gbemi\OneDrive\Desktop\schoolOS-v2`  

---

## 1. Executive Summary & Scope Boundaries

Finance Vertical Stage 1 established the core general ledger, Chart of Accounts, atomic monotonic sequences, and the multi-campus Fee Structure catalog. Stage 2 builds directly upon this foundation to introduce the **Billing & Cohort Invoicing Engine**.

The primary purpose of Stage 2 is to transform active Fee Structures and student enrollments into immutable, legally binding, itemized, and sequentially numbered **Invoices** (`FinInvoice` and `FinInvoiceItem`), backed by balanced double-entry General Ledger postings, while preventing duplicate billing under all student lifecycle scenarios (such as mid-term admissions, transfers, or withdrawals).

### Explicit Scope Boundaries

| Dimension | In Scope for Stage 2 | Strictly Out of Scope (Deferred to Stages 3–7) |
| :--- | :--- | :--- |
| **Cohort Billing** | Batch billing runs (`FinBillingRun`) targeted by School, Campus, Class, or Class Arm with background or synchronous chunked processing. | Automatic recurring debit runs; external merchant batch processing. |
| **Ad-Hoc Invoicing** | Individual student ad-hoc invoicing for special circumstances, tuition differentials, or late fees. | Open-ended uncataloged point-of-sale invoicing for retail items (Stage 3). |
| **Fee Application** | Resolving published `FinFeeStructure` items, computing mandatory vs optional fee items, and snapshotting immutable rates at issuance. | Dynamic real-time recalculation of past historical invoices when a catalog rate changes. |
| **Lifecycle Governance** | Comprehensive handling of mid-term admissions, class/arm transfers, and student withdrawals with differential invoices and credit notes. | Cash or bank refunds for withdrawn students (Stage 5). |
| **Numbering** | Gapless, monotonic numbering using `SequenceService.nextSequenceNumber(tenantId, schoolId, 'INV', year)` producing format `INV-YYYY-XXXXXX`. | Custom manual invoice numbering overrides. |
| **General Ledger** | Automatic balanced double-entry journal postings upon invoice issuance (Debit: Accounts Receivable `1200`, Credit: Revenue `4010`/`4020` or Deferred Revenue `2030`) and voiding. | Cashbook entries, till accounts, bank reconciliation, payment journal lines (Stage 3). |
| **Payments & Wallets** | Tracking invoice balance remaining via `totalAmount`, `paidAmount`, and `status`. | Recording payments, receipt issuance, allocation algorithms, wallet deposits/deductions (Stages 3 & 4). |
| **Concessions & Scholarships** | Invoicing net amounts when pre-authorized scholarship records exist. | Concession creation, multi-level maker-checker approval desks, refund workflows (Stage 5). |
| **Stakeholder Access** | Bursar and School Administrator Invoicing Hub (`/dashboard/finance/invoices`), invoice viewer drawer, and print stylesheet. | Guardian self-service payment gateway, student portal payment submission (Stage 6). |

---

## 2. Legacy vs. v2 Billing Parity & Gap Matrix

The legacy `schoolOS` implementation contained severe financial vulnerabilities, data fragmentation, and concurrency flaws. The table below details these defects and specifies the authoritative v2 architectural remedies:

| Architectural Dimension | Legacy `schoolOS` Behavior (Defective) | SchoolOS v2 Architecture (Authoritative Standard) |
| :--- | :--- | :--- |
| **Invoice Numbering** | Generated via `Math.random().toString(36)` (e.g., `INV-202409-k8f9a`). Highly prone to collisions, non-sequential, and legally unacceptable. | Monotonic sequence allocation via `SequenceService` utilizing row-level database locks (`SELECT ... FOR UPDATE` via atomic upsert). Format: `INV-YYYY-XXXXXX`. |
| **Cohort Generation** | No cohort engine existed. Bursars were forced to click and bill students one by one, leading to extreme manual burden and omissions. | Chunked `FinBillingRun` batch engine. Processes entire classes or campuses in transactional batches with progress tracking and failure isolation. |
| **Duplicate Prevention** | Zero unique constraints on student + term + fee structure. Running generation twice resulted in students receiving double or triple invoices. | PostgreSQL compound partial unique index: `@@unique([schoolId, studentId, termId, feeStructureId]) WHERE status != 'VOIDED'`. |
| **Enrollment Validation** | Billed any student record, including inactive, suspended, or withdrawn students. Did not verify active enrollment in the target academic session. | Validates `StudentStatus.ACTIVE` AND `StudentEnrollment.status === 'ACTIVE'` for the target `academicYearId`, `classId`, and `campusId`. |
| **Line Item Snapshotting** | Weak foreign key references to fee tables. If fee catalog prices were updated mid-term, historical invoices altered retrospectively. | Deep immutable snapshots in `FinInvoiceItem`: snapshots `name`, `category`, `unitAmount`, `quantity`, `subtotal`, and GL account code at time of creation. |
| **Multi-Campus Isolation** | Legacy `Invoice` lacked a `campusId` column. Campus bursars could view and invoice students across all school campuses. | Full multi-campus containment: `FinInvoice.campusId` enforced by database foreign keys, partial indexes, and campus-scoped RBAC guards. |
| **General Ledger Integration** | Non-existent. Invoices were detached records with zero journal entries, rendering trial balance and accounts receivable tracking impossible. | Balanced double-entry posting generated at invoice finalization: Debit `1200` (AR), Credit `4010`/`4020` (Revenue) / `2030` (Deferred Revenue). |
| **Mid-Term Student Changes** | Transfers or late admissions caused orphan invoices or forced bursars to manually edit database rows, corrupting financial history. | Formally governed lifecycle: Incremental batch runs bill only unbilled students; transfers generate differential invoices and credit notes. |
| **Audit Logging** | Zero audit trail. No record of who generated, modified, or voided an invoice, or the business rationale for cancellations. | Immutable `FinInvoiceAuditLog` capturing actor ID, timestamp, transition state, IP address, and mandatory audit justification reasons. |

---

## 3. Domain Architecture & Core Invoicing Concepts

```mermaid
flowchart TD
    subgraph Catalog ["Catalog & Scope"]
        FS["Published FinFeeStructure<br/>(Year, Term, Class, Campus)"]
        SE["Active StudentEnrollments<br/>(Status = ACTIVE)"]
    end

    subgraph Batch ["Cohort Engine"]
        BR["FinBillingRun<br/>(Target: Class / Campus / School)"]
        CHK["Chunk Processor<br/>(Chunks of 50 Students)"]
    end

    subgraph Invoicing ["Invoice Generation & Storage"]
        DUP{"Already Billed?<br/>(Partial Unique Index)"}
        GEN["Generate FinInvoice<br/>(INV-YYYY-XXXXXX)"]
        SKIP["Skip Student<br/>(Record in Run Summary)"]
        FII["Snapshot FinInvoiceItems<br/>(Tuition, Levies, Facilities)"]
    end

    subgraph Ledger ["Accounting Integration"]
        GL["Balanced FinJournalEntry<br/>(Debit 1200 AR, Credit 4010/4020)"]
    end

    FS --> BR
    SE --> BR
    BR --> CHK
    CHK --> DUP
    DUP -- "Yes" --> SKIP
    DUP -- "No" --> GEN
    GEN --> FII
    GEN --> GL
```

### 3.1 Cohort Invoicing Model & Batch Lifecycles

A **Cohort Billing Run** (`FinBillingRun`) represents a coordinated operation to issue invoices to an entire student demographic (e.g., all JSS 1 students, or all students in Campus A).

#### State Machine for `FinBillingRunStatus`:
- `PENDING`: The run specification is created and validated against fee catalogs and active sessions.
- `PROCESSING`: Workers are iterating through enrolled student cohorts in transactional chunks (default: 50 students per chunk).
- `COMPLETED`: All eligible students have been evaluated, invoices generated or safely skipped, and totals recorded.
- `FAILED`: An unrecoverable system exception occurred before the run could proceed. Completed chunks remain committed.
- `PARTIAL_SUCCESS`: The run completed, but specific student evaluations encountered validation errors (logged in `FinBillingRun.failureLog`).

### 3.2 Individual Ad-Hoc Invoicing
In addition to bulk cohort runs, the Bursar can issue an individual ad-hoc invoice directly to a specific student. This path is used for:
1. Special one-off assessments (e.g., damage repairs, excursion charges, remedial program enrollment).
2. Late mid-term admissions where a bulk run is inappropriate.
3. Custom fee packages negotiated for foreign exchange or subsidized students.

The ad-hoc engine utilizes the exact same validation, line-item snapshotting, numbering, and general ledger posting pipeline as the cohort engine.

### 3.3 Eligibility & Active Enrollment Filtering
Before generating an invoice for any student, the engine performs a strict 4-point eligibility check:
1. **Tenant & School Verification:** Student must belong to the active tenant and school.
2. **Student Global Status:** `Student.status` must be `ACTIVE` (students marked `SUSPENDED`, `WITHDRAWN`, or `GRADUATED` are rejected).
3. **Active Academic Enrollment:** A `StudentEnrollment` record must exist where:
   - `academicYearId === targetAcademicYearId`
   - `classId === targetClassId` (or matches target arm if arm-scoped)
   - `campusId === targetCampusId` (or matches school-wide scope)
   - `status === EnrollmentStatus.ACTIVE`
4. **Duplicate Backstop:** Verification that no active (`status != 'VOIDED'`) invoice exists for this `studentId`, `termId`, and `feeStructureId`.

### 3.4 Fee Structure Application & Item Snapshot Immutability
When an invoice is synthesized from a `FinFeeStructure`:
- Only `PUBLISHED` fee structures may be applied. `DRAFT` or `ARCHIVED` structures are strictly rejected.
- All `isMandatory === true` items from the fee structure are automatically included.
- Optional items (`isMandatory === false`) are evaluated based on the billing run policy (default: excluded unless explicit student selection flags exist).
- Each line item copies the current values into `FinInvoiceItem`:
  - `name`: Fee item title (e.g., "Term 1 Tuition").
  - `category`: Fee category (`TUITION`, `DEVELOPMENT_LEVY`, `FACILITY`, etc.).
  - `unitAmount`: Unit rate.
  - `quantity`: Numerical multiplier (default: 1).
  - `totalAmount`: `unitAmount * quantity`.
  - `revenueAccountId`: The general ledger revenue account code (e.g., `4010` for tuition, `4020` for levies).
- **Snapshot Guarantee:** Subsequent edits or recalculations of `FinFeeStructure` never mutate existing `FinInvoiceItem` rows.

### 3.5 Student / Guardian Billing Relationship & Attribution
In SchoolOS v2, financial liability is structured cleanly between debtor identity and billing recipient:
- **Debtor Entity:** The `Student` is the primary debtor identity. The invoice is legally scoped to the student's academic profile and ledger.
- **Billing Recipient (Payer):** The invoice links to the student's authorized guardians via the `StudentGuardian` relation.
- **Payer Notification Scoping:** Invoices are delivered to guardians who hold active legal relationships (`isPrimary === true` or authorized financial access).
- **Separation of Siblings:** Invoices are never pooled across siblings at the invoice level; each student maintains their own isolated invoice ledger. Cross-student family wallet aggregation occurs exclusively in Stage 4.

---

## 4. Mid-Term Student Lifecycle Management (Zero-Double-Charge Invariant)

A critical requirement of SchoolOS v2 is handling dynamic student movements mid-term without duplicate billing, billing gaps, or accounting imbalances.

### 4.1 Late Admissions & Mid-Term Joins

```mermaid
sequenceDiagram
    autonumber
    actor Bursar
    participant BillingWizard as Invoicing Wizard
    participant Engine as Cohort Engine
    participant DB as PostgreSQL
    participant GL as General Ledger

    Note over Bursar,GL: Scenario 1: Student Enrolls Mid-Term (Week 5 of 12)
    Bursar->>BillingWizard: Run Incremental Cohort Run for Class (e.g., JSS 1)
    BillingWizard->>Engine: executeBillingRun(classId, termId, policy: PRORATED_MONTHLY)
    Engine->>DB: Find Active Enrollments for JSS 1
    DB-->>Engine: 41 Students (40 previously billed, 1 new enrollee)
    loop For Each Student
        Engine->>DB: Check Unique Constraint (schoolId, studentId, termId, feeStructureId)
        alt Already Billed (40 Students)
            DB-->>Engine: Active Invoice Exists
            Engine->>Engine: Record Status: SKIPPED (Duplicate Protection)
        else New Student (1 Student)
            DB-->>Engine: No Invoice Exists
            Engine->>Engine: Calculate Proration (e.g., 60% of term remaining)
            Engine->>DB: INSERT FinInvoice & FinInvoiceItems
            Engine->>GL: Post Balanced Journal Entry (Debit 1200, Credit 4010)
        end
    end
    Engine-->>BillingWizard: Run Summary: 1 Generated, 40 Skipped, 0 Failed
```

- **Incremental Cohort Runs:** When new students are admitted mid-term, the Bursar can safely trigger the standard Cohort Invoicing Run for that class. The unique database constraint guarantees that all previously billed students are safely skipped, while only the newly enrolled students are invoiced.
- **Proration Policy:** Schools can configure their proration behavior:
  - `FULL_TERM`: Student is billed the entire published term fee regardless of join date.
  - `PRORATED_BY_WEEKS`: Mandatory tuition is prorated by $\frac{\text{Remaining Weeks}}{\text{Total Term Weeks}}$. One-time levies (e.g., registration fee) remain 100%.
  - `PRORATED_BY_MONTHS`: Mandatory tuition is prorated by remaining full/partial months.

### 4.2 Class / Arm Transfers Mid-Term

When a student transfers from Class A to Class B (e.g., from JSS 3 to SSS 1, or between campuses with different fee schedules) during an active term:
1. **Existing Invoice Evaluation:** The engine queries active invoices for the student in the current term.
2. **Same Fee Structure Transfer:** If the student merely transfers between arms of the same class sharing the same fee structure, no new invoice is created. The invoice's `classArmId` is updated in audit logs, but financial liability remains identical.
3. **Different Fee Structure Transfer (Differential Invoicing):**
   - If Class B has a different fee structure, the system generates a **Credit Note** (`CRN-YYYY-XXXXXX`) against the unearned balance of Class A's invoice, voiding or discounting the unearned portion.
   - A compensating journal entry is posted to the General Ledger:
     - Debit: Earned Revenue `4010` / Deferred Revenue `2030`
     - Credit: Accounts Receivable `1200`
   - A new invoice is generated for Class B under Class B's fee structure for the remaining pro-rata term balance.
   - **Audit Record:** A `FinInvoiceAuditLog` is written linking the credit note and new invoice to the transfer event (`STUDENT_TRANSFER`).

### 4.3 Mid-Term Withdrawals & Suspensions

When a student formally withdraws (`EnrollmentStatus.WITHDRAWN`) or is suspended mid-term:
1. **Unpaid Invoices (`status === 'ISSUED'` and `paidAmount === 0`):**
   - The invoice transitions to `VOIDED`.
   - The General Ledger automatically reverses the original Accounts Receivable entry:
     - Debit: Deferred Revenue `2030` (or Revenue `4010`)
     - Credit: Accounts Receivable `1200`
   - The student's accounts receivable balance returns to zero.
2. **Partially or Fully Paid Invoices (`paidAmount > 0`):**
   - The issued invoice cannot be deleted or raw-updated.
   - An authorized **Credit Note** is generated for the refundable/unearned balance.
   - The resulting credit balance sits on the student's ledger as an unapplied credit (ready for refund disbursement or wallet conversion in Stages 4 & 5).

---

## 5. Concurrency, Numbering & Database Integrity

### 5.1 Monotonic Sequence Generation via `SequenceService`

All invoices issued in SchoolOS v2 must follow a strict, monotonic, gapless, audit-compliant sequence:
$$\text{INV}-\text{YYYY}-\text{XXXXXX}$$
*(e.g., `INV-2026-000001`, `INV-2026-000002`)*

- Generated by invoking `SequenceService.nextSequenceNumber(tenantId, schoolId, 'INV', year, tx)`.
- Enforces atomic upsert with row locks (`ON CONFLICT ("schoolId", "prefix", "year") DO UPDATE ... RETURNING "currentValue"`).
- Guarantees zero sequence gaps, zero duplicates, and complete tenant/school isolation under high concurrent load.

### 5.2 PostgreSQL Partial Unique Indexes & Lock Boundaries

To enforce duplicate protection at the engine and database levels simultaneously:

```sql
-- Enforce single active invoice per student, academic term, and fee structure
CREATE UNIQUE INDEX "fin_invoices_active_student_fee_structure_unique" 
ON "fin_invoices" ("schoolId", "studentId", "termId", "feeStructureId") 
WHERE "status" != 'VOIDED';

-- Enforce strict uniqueness for invoice numbers within a school and year
CREATE UNIQUE INDEX "fin_invoices_school_number_unique"
ON "fin_invoices" ("schoolId", "invoiceNumber");
```

### 5.3 Batch Chunking, Worker Boundaries & Idempotency

Bulk billing runs can involve hundreds or thousands of students. To prevent HTTP connection timeouts and PostgreSQL memory lock exhaustion:
1. **Batch Chunking:** Enrolled students are partitioned into chunks of 50 students.
2. **Transactional Unit:** Each chunk of 50 students executes in its own isolated database transaction (`db.$transaction`).
3. **Failure Isolation:** If student #23 in chunk 2 fails validation, chunk 2 rolls back cleanly, records the error in `failureLog`, and chunk 3 proceeds without disruption.
4. **Resumable Runs:** If a billing run is interrupted, re-running the same run ID or a new run with the same parameters resumes safely; previously billed students are recognized by the partial unique index and skipped.

---

## 6. Double-Entry General Ledger Integration

SchoolOS v2 maintains continuous double-entry equilibrium. An invoice is not merely an administrative record; it represents a legally binding claim on future economic benefit (Accounts Receivable).

### 6.1 Accounting Impact of Invoice Issuance

When an invoice is transitioned to `ISSUED`:
- **Transaction Type:** Accrual Billing Entry
- **Source Module:** `INVOICE`
- **Reference:** `INV-YYYY-XXXXXX`

$$\begin{array}{|l|l|l|c|c|}
\hline
\textbf{Account Code} & \textbf{Account Name} & \textbf{Category} & \textbf{Debit (₦)} & \textbf{Credit (₦)} \\
\hline
1200 & \text{Accounts Receivable} & \text{Asset} & X & - \\
4010 & \text{Earned Tuition} & \text{Revenue} & - & A \\
4020 & \text{Levies / Facilities} & \text{Revenue} & - & B \\
\hline
\textbf{Total} & & & \mathbf{X} & \mathbf{X} \\
\hline
\end{array}$$
*(where $X = A + B$, maintaining $\sum \text{Debits} \equiv \sum \text{Credits}$)*

### 6.2 Accounting Impact of Invoice Voiding & Credit Notes

If an invoice is voided prior to payment (e.g., student registered by mistake or withdrawn):
- **Transaction Type:** Reversal Entry
- **Source Module:** `INVOICE_VOID`
- **Reference:** `REV-INV-YYYY-XXXXXX`

$$\begin{array}{|l|l|l|c|c|}
\hline
\textbf{Account Code} & \textbf{Account Name} & \textbf{Category} & \textbf{Debit (₦)} & \textbf{Credit (₦)} \\
\hline
4010 & \text{Earned Tuition} & \text{Revenue} & A & - \\
4020 & \text{Levies / Facilities} & \text{Revenue} & B & - \\
1200 & \text{Accounts Receivable} & \text{Asset} & - & X \\
\hline
\textbf{Total} & & & \mathbf{X} & \mathbf{X} \\
\hline
\end{array}$$

### 6.3 Accounting Period Enforcement

All invoice journal postings must be linked to an active `FinAccountingPeriod`.
- If the target accounting period is `CLOSED` or `LOCKED`, invoice generation is blocked with HTTP 400 (`ACCOUNTING_PERIOD_CLOSED`).
- PostgreSQL safeguard trigger `trg_fin_journal_period_status` acts as the final database backstop.

---

## 7. Database Schema & Data Models Specification

The following models and enums will be added to `packages/database/prisma/schema.prisma` in Stage 2:

### 7.1 Proposed Models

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
  CANCELLED
}

enum FinProrationRule {
  FULL_TERM
  PRORATED_BY_WEEKS
  PRORATED_BY_MONTHS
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
  classId        String?
  classArmId     String?
  runNumber      String               // e.g. "RUN-2026-000001"
  status         FinBillingRunStatus  @default(PENDING)
  totalEligible  Int                  @default(0)
  totalGenerated Int                  @default(0)
  totalSkipped   Int                  @default(0)
  totalFailed    Int                  @default(0)
  totalAmount    Decimal              @default(0) @db.Decimal(14, 2)
  prorationRule  FinProrationRule     @default(FULL_TERM)
  notes          String?
  failureLog     Json?                // Array of { studentId, reason, error }
  executedById   String
  startedAt      DateTime?
  completedAt    DateTime?
  createdAt      DateTime             @default(now())
  updatedAt      DateTime             @updatedAt

  tenant         Tenant               @relation(fields: [tenantId], references: [id], onDelete: Cascade)
  school         School               @relation(fields: [tenantId, schoolId], references: [tenantId, id], onDelete: Cascade)
  campus         Campus?              @relation(fields: [campusId], references: [id], onDelete: SetNull)
  academicYear   AcademicYear         @relation(fields: [academicYearId], references: [id], onDelete: Restrict)
  term           AcademicTerm         @relation(fields: [termId], references: [id], onDelete: Restrict)
  feeStructure   FinFeeStructure      @relation(fields: [feeStructureId], references: [id], onDelete: Restrict)
  invoices       FinInvoice[]

  @@unique([schoolId, runNumber])
  @@index([tenantId, schoolId])
  @@index([academicYearId, termId])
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
  campus            Campus?          @relation(fields: [campusId], references: [id], onDelete: SetNull)
  billingRun        FinBillingRun?   @relation(fields: [billingRunId], references: [id], onDelete: SetNull)
  student           Student          @relation(fields: [studentId], references: [id], onDelete: Restrict)
  academicYear      AcademicYear     @relation(fields: [academicYearId], references: [id], onDelete: Restrict)
  term              AcademicTerm     @relation(fields: [termId], references: [id], onDelete: Restrict)
  feeStructure      FinFeeStructure? @relation(fields: [feeStructureId], references: [id], onDelete: SetNull)
  journalEntry      FinJournalEntry? @relation(fields: [journalEntryId], references: [id], onDelete: SetNull)
  items             FinInvoiceItem[]
  auditLogs         FinInvoiceAuditLog[]

  @@unique([schoolId, invoiceNumber])
  @@index([tenantId, schoolId])
  @@index([studentId, academicYearId, termId])
  @@index([status])
  @@map("fin_invoices")
}

model FinInvoiceItem {
  id                String          @id @default(uuid())
  tenantId          String
  schoolId          String
  invoiceId         String
  feeStructureItemId String?
  name              String          // Snapshot name (e.g., "Tuition Fee")
  category          FinFeeCategory
  quantity          Int             @default(1)
  unitAmount        Decimal         @db.Decimal(12, 2)
  subtotalAmount    Decimal         @db.Decimal(12, 2)
  revenueAccountId  String          // Snapshot GL account code, e.g. "4010"
  description       String?
  createdAt         DateTime        @default(now())

  tenant            Tenant          @relation(fields: [tenantId], references: [id], onDelete: Cascade)
  school            School          @relation(fields: [tenantId, schoolId], references: [tenantId, id], onDelete: Cascade)
  invoice           FinInvoice      @relation(fields: [invoiceId], references: [id], onDelete: Cascade)
  feeStructureItem  FinFeeStructureItem? @relation(fields: [feeStructureItemId], references: [id], onDelete: SetNull)

  @@index([tenantId, schoolId])
  @@index([invoiceId])
  @@map("fin_invoice_items")
}

model FinInvoiceAuditLog {
  id             String           @id @default(uuid())
  tenantId       String
  schoolId       String
  invoiceId      String
  previousStatus FinInvoiceStatus?
  newStatus      FinInvoiceStatus
  action         String           // e.g. "ISSUED", "VOIDED", "ADJUSTED"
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

### 7.2 Custom PostgreSQL Constraints & Safeguards
In addition to Prisma relation indexes, the migration script will install:
1. **Compound Partial Unique Index on Invoices:**
   ```sql
   CREATE UNIQUE INDEX "fin_invoices_active_student_fee_structure_unique" 
   ON "fin_invoices" ("schoolId", "studentId", "termId", "feeStructureId") 
   WHERE "status" != 'VOIDED';
   ```
2. **Mathematical Balance Check Constraint:**
   ```sql
   ALTER TABLE "fin_invoices" 
   ADD CONSTRAINT "chk_fin_invoice_balance" 
   CHECK ("balanceRemaining" = "totalAmount" - "paidAmount");
   ```
3. **Item Subtotal Consistency Check:**
   ```sql
   ALTER TABLE "fin_invoice_items" 
   ADD CONSTRAINT "chk_fin_invoice_item_subtotal" 
   CHECK ("subtotalAmount" = "unitAmount" * "quantity");
   ```

---

## 8. API Specification & Data Transfer Objects (DTOs)

The billing and invoicing module exposes endpoints under `/api/v1/finance/billing-runs` and `/api/v1/finance/invoices`.

### 8.1 Endpoint Signatures

#### Cohort Billing Runs (`/api/v1/finance/billing-runs`)
- `POST /api/v1/finance/billing-runs` — Initialize and execute a cohort billing run.
- `GET /api/v1/finance/billing-runs` — List historical billing runs with academic filters.
- `GET /api/v1/finance/billing-runs/:id` — Retrieve detailed execution statistics and failure logs.
- `POST /api/v1/finance/billing-runs/:id/retry` — Retry failed student items from a partial run.

#### Invoices Management (`/api/v1/finance/invoices`)
- `GET /api/v1/finance/invoices` — List invoices with multi-criteria filtering (status, class, student, campus, term).
- `GET /api/v1/finance/invoices/:id` — Retrieve full invoice details, item snapshots, audit trail, and GL posting links.
- `POST /api/v1/finance/invoices/ad-hoc` — Issue an individual student ad-hoc invoice.
- `POST /api/v1/finance/invoices/:id/issue` — Formally issue a draft invoice (transitions to `ISSUED` and generates GL entries).
- `POST /api/v1/finance/invoices/:id/void` — Void an issued unpaid invoice with mandatory justification reason.
- `GET /api/v1/finance/invoices/student/:studentId/summary` — Retrieve current outstanding balance and active term billing status for a student.

### 8.2 Data Transfer Objects (DTOs)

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

  @IsOptional()
  @IsUUID()
  campusId?: string;

  @IsOptional()
  @IsUUID()
  classId?: string;

  @IsOptional()
  @IsUUID()
  classArmId?: string;

  @IsDateString()
  dueDate: string;

  @IsOptional()
  @IsEnum(FinProrationRule)
  prorationRule?: FinProrationRule = FinProrationRule.FULL_TERM;

  @IsOptional()
  @IsString()
  notes?: string;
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

  @IsOptional()
  @IsUUID()
  feeStructureId?: string;

  @IsDateString()
  dueDate: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => InvoiceItemInputDto)
  items: InvoiceItemInputDto[];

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

## 9. Bursar Frontend Workspace Specification

The Invoicing Hub is integrated into the Bursar/Admin dashboard at `/dashboard/finance/invoices`.

### 9.1 Invoicing Hub Layout (`/dashboard/finance/invoices`)
- **Metric Cards (KPI Bar):**
  - Total Outstanding Debt (₦)
  - Total Invoiced This Term (₦)
  - Active Invoices Count
  - Unpaid / Overdue Count
- **Scope & Search Filters:**
  - Academic Session & Term selector dropdowns.
  - Campus Scope selector (School-wide vs. Campus station).
  - Class Level & Arm selectors.
  - Payment Status filter pills (`ALL`, `ISSUED`, `PARTIALLY_PAID`, `PAID`, `VOIDED`).
  - Student Name / Admission Number search input.
- **Action Toolbar:**
  - "+ Generate Cohort Invoices" (Triggers Billing Wizard Modal).
  - "+ Create Ad-Hoc Invoice" (Triggers Ad-Hoc Modal).
  - "Billing Run History" (Navigates to historical runs tab).

### 9.2 Cohort Billing Run Wizard Modal
A 3-step modal guiding the Bursar:
1. **Step 1: Scope & Target:** Select Session, Term, Campus, and Target Demographic (All School, Specific Class, or Arm).
2. **Step 2: Fee Structure Selection:** Display published fee structures matching the selected scope; displays mandatory tuition load and optional levies pool.
3. **Step 3: Due Date & Proration:** Set invoice due date and choose proration policy (Full Term vs Prorated for Mid-Term Admissions).
- **Review & Generate:** Live preview of eligible student count. Clicking "Execute Billing Run" presents a real-time progress bar.

### 9.3 Invoice Detail Drawer & Print View
- Clicking any invoice opens a side drawer displaying:
  - Official invoice header, school crest, and status pill.
  - Student identification, admission number, class, arm, campus, and primary guardian details.
  - Itemized table with fee item name, category, quantity, rate, and subtotal.
  - Mathematical summary: Subtotal, Discount, Total Due, Paid Amount, Balance Remaining.
  - Action buttons: "Print Official Invoice" (launches clean `@media print` formatted invoice), "Void Invoice" (with mandatory reason prompt).

---

## 10. Multi-Tenant, School & Multi-Campus Access Control Matrix

| Role | School-Wide Fee / Invoicing | Assigned Campus Invoicing | Foreign Campus Invoicing | Void Invoices |
| :--- | :---: | :---: | :---: | :---: |
| **Platform Super Admin** | Full Access | Full Access | Full Access | Full Access |
| **School Administrator** | Full Access | Full Access | Full Access | Full Access |
| **Bursar (School-Wide)** | Full Access | Full Access | Full Access | Full Access |
| **Bursar (Campus-Stationed)** | Read-Only | Full Access | **FORBIDDEN (403)** | Campus Only |
| **Teacher / Form Teacher** | **FORBIDDEN (403)** | **FORBIDDEN (403)** | **FORBIDDEN (403)** | **FORBIDDEN (403)** |
| **Student / Guardian** | View Own (Stage 6) | View Own (Stage 6) | **FORBIDDEN (403)** | **FORBIDDEN (403)** |

---

## 11. Security & Financial Threat Analysis

| Threat ID | Threat Category | Risk Description | Architectural Mitigation |
| :--- | :--- | :--- | :--- |
| **SEC-FIN-01** | **Duplicate Billing** | Accidental double-click or multiple runs billing students twice for the same term. | Database partial unique index `fin_invoices_active_student_fee_structure_unique` rejects duplicates at the engine and SQL layer. |
| **SEC-FIN-02** | **Floating Point Drift** | Fractional kobo / cent rounding errors accumulating in batch runs. | Strict use of PostgreSQL `DECIMAL(12, 2)` and Prisma `Decimal` with Banker's Rounding across all subtotals and line sums. |
| **SEC-FIN-03** | **Unbalanced General Ledger** | Invoices created without balancing double-entry journal entries. | Transactional enclosure; invoice creation and GL journal entry commit inside the same atomic database transaction. |
| **SEC-FIN-04** | **Cross-Campus Contamination** | Campus Bursar issuing invoices to students enrolled at another campus. | Strict campus validation matching student's active campus station against Bursar's session claims. |
| **SEC-FIN-05** | **Post-Issuance Price Alteration** | Updating a Fee Structure retroactively changes issued invoices. | Deep item snapshotting in `FinInvoiceItem`; invoice rows retain values fixed at issuance time. |
| **SEC-FIN-06** | **Unvetted Invalidation** | Malicious or unauthorized deletion of active invoices to mask theft or arrears. | Hard database delete is strictly disabled; voiding requires status transition to `VOIDED`, generates GL reversal entries, and records mandatory audit reasons. |

---

## 12. Staged Implementation Plan (Phases 2A through 2E)

- **Phase 2A: Schema & Database Integrity**
  - Add `FinBillingRun`, `FinInvoice`, `FinInvoiceItem`, `FinInvoiceAuditLog` and enums to `packages/database/prisma/schema.prisma`.
  - Generate additive migration `20261112080000_add_finance_stage2_billing_invoicing`.
  - Apply strictly to `schoolos_v2_test`. Add check constraints and partial unique indexes.
  - Author `packages/database/test/finance-stage2.integrity.test.js`.
- **Phase 2B: Core Billing & Cohort Services**
  - Implement `BillingRunService` and `InvoiceService` in `apps/api/src/modules/finance/services/`.
  - Integrate with `SequenceService` for `INV-YYYY-XXXXXX` and `RUN-YYYY-XXXXXX`.
  - Integrate with `GeneralLedgerService` for automatic balanced journal entry postings.
  - Implement chunked batch generation algorithm and eligibility filters.
- **Phase 2C: API Endpoints & RBAC Controllers**
  - Author `FinanceBillingRunController` and `FinanceInvoiceController`.
  - Implement DTO validation, campus-isolation guards, and error filters.
  - Author automated E2E test suite `apps/api/test/finance-stage2.e2e.test.js`.
- **Phase 2D: Bursar Frontend Workspace**
  - Build Invoicing Hub `/dashboard/finance/invoices` with KPI cards and scope filters.
  - Build Cohort Billing Run Wizard modal and Ad-Hoc invoice modal.
  - Build Invoice Detail Drawer with print stylesheet (`@media print`).
  - Author frontend logic test suite `apps/web/test/finance-invoices.frontend.test.mjs`.
- **Phase 2E: Regression, Build & Owner Acceptance Preparation**
  - Execute full database, backend API, and web test suites.
  - Run production builds (`@schoolos/web build` and `@schoolos/api build`).
  - Prepare 10-point Owner Manual Browser Acceptance Walkthrough.

---

## 13. Comprehensive Verification Matrix & Acceptance Criteria

### 13.1 Database Integrity Tests (`packages/database/test/finance-stage2.integrity.test.js`)
1. Assert creation of `FinBillingRun`, `FinInvoice`, and `FinInvoiceItem` models.
2. Assert mathematical balance check constraint (`balanceRemaining = totalAmount - paidAmount`).
3. Assert subtotal calculation constraint (`subtotalAmount = unitAmount * quantity`).
4. Assert compound partial unique index prevents duplicate active invoices for same student, term, and fee structure.
5. Assert deletion cascade: Deleting a draft invoice cascades to items; deleting school cascades safely.

### 13.2 Backend API Integration Tests (`apps/api/test/finance-stage2.e2e.test.js`)
1. Cohort billing run across active students in a class produces sequential `INV-YYYY-XXXXXX` numbers.
2. Duplicate cohort run skips previously invoiced students and reports accurate skip count.
3. Mid-term admission test: Adding a new student to a previously billed class and re-running invoices only the new student.
4. Ad-hoc invoice creation snapshots custom line items with correct GL accounts.
5. Invoicing issuance automatically posts balanced GL journal entry (Debit `1200`, Credit `4010`/`4020`).
6. Voiding an invoice posts balancing reversal GL journal entry and records audit log.
7. Attempting to bill inactive or withdrawn students is rejected with HTTP 400.
8. Attempting to post invoice in a closed accounting period is rejected with HTTP 400.
9. Campus isolation: Campus A bursar cannot generate invoices for Campus B students.
10. Role isolation: Teachers attempting to trigger billing runs or query invoices are rejected with HTTP 403.

### 13.3 Frontend Unit & Logic Tests (`apps/web/test/finance-invoices.frontend.test.mjs`)
1. Invoicing Hub loads and filters invoices reactively by academic term and status.
2. Cohort Billing Run Wizard modal calculates eligible student count and displays accurate totals.
3. Ad-Hoc invoice item builder calculates subtotal and balance remaining reactively.
4. Print layout renders clean printable view with zero dashboard navigation clutter.

### 13.4 Owner Manual Browser Acceptance Checklist (10 Criteria)

| # | Acceptance Criterion | Verification Focus | Expected Result |
| :-: | :--- | :--- | :--- |
| **1** | **Invoicing Hub Navigation** | Bursar navigates from Dashboard banner to `/dashboard/finance/invoices` | Hub loads cleanly with KPI metric cards and invoice table |
| **2** | **Cohort Billing Execution** | Launch Wizard, select Class & published Fee Structure, and execute | All active students in class receive sequential `INV-` invoices |
| **3** | **Duplicate Run Protection** | Re-run Wizard for the exact same Class and Fee Structure | System safely skips all students; 0 duplicate invoices created |
| **4** | **Mid-Term Student Join** | Enroll a new student into class, re-run cohort generator | Only the newly enrolled student is invoiced; others skipped |
| **5** | **Ad-Hoc Invoice Creation** | Create individual student invoice with custom line items | Invoice generated with accurate line totals and sequence number |
| **6** | **GL Accrual Integrity** | Inspect issued invoice's linked General Ledger journal entry | Balanced entry: Debit `1200` AR, Credit `4010`/`4020` Revenue |
| **7** | **Invoice Detail & Print View**| Open Invoice Drawer and click "Print Official Invoice" | Clean high-fidelity printable invoice appears with school header |
| **8** | **Audit-Gated Voiding** | Void an unpaid invoice with mandatory justification text | Status changes to `VOIDED`, GL reversal posted, audit log written |
| **9** | **Campus Boundary Protection**| Campus-restricted Bursar attempts to invoice foreign campus | Form blocks action and API rejects with HTTP 403 Forbidden |
| **10**| **Teacher RBAC Lockout** | Log in as Teacher and attempt to navigate to Invoicing Hub | Access denied / redirected with HTTP 403 Forbidden |

---

## 14. Architecture Document Approval & Sign-Off

This document constitutes the complete and authoritative technical design contract for Finance Vertical Stage 2. Implementation will begin only upon formal authorization by the Project Owner.
