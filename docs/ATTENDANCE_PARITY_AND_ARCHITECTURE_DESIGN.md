# SchoolOS v2 — Student Attendance Parity Investigation & Architecture Design

**Document Version:** 3.0 (Comprehensive Legacy Parity & Architecture Revision)  
**Date:** 8 November 2026  
**Status:** PROPOSED FOR OWNER REVIEW & APPROVAL (Design Phase Only — Zero Code/DB Modifications)  
**Target Architecture:** SchoolOS v2 (`apps/api`, `apps/web`, `packages/database`)  
**Functional Reference Baseline:** Abandoned Legacy SchoolOS (`C:\Users\gbemi\OneDrive\Desktop\schoolOS`)  

---

## 1. Executive Summary and Design Objectives

### 1.1 Executive Summary
This document establishes the authoritative, production-grade architecture for the **Student Attendance** module in SchoolOS v2. The primary objective is **functional parity** with the existing Student Attendance implementation in the abandoned legacy SchoolOS project. 

Rather than inventing a new conceptual product or copying legacy code, this design performs an exhaustive, evidence-based reverse-engineering of the legacy codebase, extracts its established business rules, user workflows, database structures, event pipelines, and validation mechanics, and re-architects them to fit cleanly within SchoolOS v2's strict multi-tenant, campus-aware, and relational-integrity architecture.

### 1.2 Design Objectives
1. **Functional Completeness & Parity:** Faithfully reproduce all legitimate legacy user journeys, including register creation, daily roll-call marking, bulk save, completeness validation, finalization locking, student attendance histories, and gate arrival integrations.
2. **Absolute Database-Level Referential Integrity:** Eliminate legacy data integrity gaps by enforcing multi-column composite foreign keys across Tenant, School, Campus, Academic Year, Term, Class, Arm, Student, and Enrollment. Ensure cross-tenant or cross-school anomalies cannot occur at the PostgreSQL engine level.
3. **Explicit Marking & Draft Integrity:** Prevent silent data corruption by replacing implicit defaults with an explicit `UNMARKED` draft representation, paired with an intentional **"Mark All Present"** teacher action, while strictly requiring 100% evaluated rosters before finalization.
4. **Temporal Historical Enrollment Eligibility:** Calculate roster eligibility based on the student's authoritative enrollment window as of the specific `attendanceDate`, accurately handling mid-term admissions, class/arm transfers, campus transfers, and withdrawals.
5. **Auditable Administrative Reopening:** Resolve the legacy permanent-lock dead end by introducing an administrative-only **Reopen / Unseal** workflow governed by mandatory justification logging in an immutable audit ledger.
6. **Unified Academic Report-Card Integration:** Provide a centralized attendance aggregation engine that replaces static report card stubs with live term counts and attendance percentages under a configurable excused-absence policy.
7. **Strict Architectural Decoupling & QR Roadmap:** Preserve the legacy gate arrival integration as a dedicated event pipeline, architect future cryptographically signed student QR cards with anti-replay protection, and maintain strict architectural separation between Student Attendance and Staff Attendance.

---

## 2. Legacy Implementation Inventory with File-Level Evidence

Every aspect of the legacy attendance functionality was directly inspected in `C:\Users\gbemi\OneDrive\Desktop\schoolOS`. Below is the complete file-level inventory:

| Domain Layer | Legacy Source File | Responsibilities & Concrete Evidence |
|---|---|---|
| **Database Schema** | `packages/core-platform/prisma/schema.prisma` (lines 1032–1085, 1866–1871) | Models `AttendanceRegister`, `AttendanceRecord`, and enum `AttendanceStatus` (`PRESENT`, `ABSENT`, `LATE`, `EXCUSED`). Defines relation fields to `School`, `AcademicYear`, `Arm`, `Campus`, `Student`, `Enrollment`. |
| **Migrations** | `packages/core-platform/prisma/migrations/20260914084157_batch_5_attendance/migration.sql` | Creates tables `att_registers` and `att_records`. Establishes partial unique indexes `att_registers_unique_class` (where `armId IS NULL`) and `att_registers_unique_arm` (where `armId IS NOT NULL`). |
| **Domain Events** | `packages/core-platform/src/domain/events/attendance.events.ts` | Defines `AttendanceRegisterFinalizedEvent` and `StudentAbsentEvent` extending `DomainEvent` with payload schemas. |
| **Core API Controller** | `apps/api-gateway/src/modules/attendance/controllers/attendance.controller.ts` | Exposes routes: `POST /api/v1/attendance/registers/bulk`, `GET /api/v1/attendance/eligible-students`, `GET /api/v1/attendance/registers`, `GET /api/v1/attendance/registers/:id`, `PATCH /api/v1/attendance/registers/:id/finalize`, `GET /api/v1/attendance/students/:studentId`. |
| **Gate Arrival Controller**| `apps/api-gateway/src/modules/attendance/controllers/arrival.controller.ts` | Exposes `POST /api/v1/attendance/arrival` (QR scan arrival) and `POST /api/v1/attendance/arrival/manual` (fallback manual arrival). |
| **API Data Contracts** | `apps/api-gateway/src/modules/attendance/dto/attendance.dto.ts` | DTOs with `class-validator` rules: `BulkCreateAttendanceRegisterDto`, `AttendanceRecordDto`, `GetEligibleStudentsQueryDto`, `AttendanceFilterQueryDto`. Enforces strict regex `YYYY-MM-DD`. |
| **Service Layer** | `apps/api-gateway/src/modules/attendance/services/attendance.service.ts` | Orchestrates date parsing, workspace entity validation, eligible enrollment derivation, record validation (EXCUSED requires reason; non-EXCUSED forbids reason), transactional finalization locking (`SELECT FOR UPDATE`), outbox event generation. |
| **Repository Layer** | `apps/api-gateway/src/modules/attendance/repositories/attendance.repository.ts` | Executes database transactions: `getEligibleEnrollments` (filters active enrollments `enrolledAt <= endOfDay`), `upsertRegisterWithRecords` (raw SQL `INSERT INTO att_records ... ON CONFLICT DO UPDATE`), `getRegisters`. |
| **Gate Arrival Service** | `apps/api-gateway/src/modules/attendance/services/arrival.service.ts` | Verifies QR credential via `StudentCredentialService`, creates `StudentArrival`, dispatches `StudentArrivalEvent` through transactional OutboxQueue, writes `AuditLog`. |
| **Arrival Event Subscriber**| `apps/api-gateway/src/modules/attendance/services/attendance-integration.service.ts` | Listens to `@OnEvent('StudentArrivalEvent')`, resolves academic period, locates open register, row-locks register, creates `PRESENT` record if none exists. |
| **Frontend Register List** | `apps/web-app/src/app/dashboard/attendance/page.tsx` | Dashboard listing registers with date, class, term, status badge (`Draft` vs `Finalized`), record count, and pagination controls. |
| **Frontend Register New** | `apps/web-app/src/app/dashboard/attendance/new/page.tsx` | Creation form selecting Academic Year, Term, Class, Arm, Date; creates draft register via bulk API and navigates to detail view. |
| **Frontend Register Detail** | `apps/web-app/src/app/dashboard/attendance/[id]/page.tsx` | Roll-call matrix for marking/editing student statuses, inputting excuse reasons, saving drafts, and executing finalization with confirmation. |
| **Frontend Student History**| `apps/web-app/src/app/dashboard/attendance/student/[id]/page.tsx` | Table of student attendance records across dates with status badges and excuse reasons. |
| **Frontend Parent Portal** | `apps/web-app/src/app/portal/parent/children/[childId]/attendance/page.tsx` | Guardian view displaying daily attendance records and campus gate arrival timestamp logs. |
| **Automated E2E Tests** | `apps/api-gateway/test/attendance.e2e-spec.ts` (568 lines) | 26 comprehensive tests verifying register uniqueness, nullable arms, upsert idempotency, duplicate rejections, EXCUSED rules, finalization locking, outbox events, pagination, and tenant isolation. |
| **Runtime Verification** | `scratch/verify-e2e-attendance-flow.ts` | Verification script proving dynamic roster eligibility filtering across sequential calendar dates. |

---

## 3. Complete Legacy-to-v2 Parity Matrix

The following table provides the exhaustive feature-by-feature mapping between the abandoned legacy SchoolOS attendance module and the proposed SchoolOS v2 architecture:

| Legacy Capability | Legacy Evidence | Existing Behaviour / Business Rule | Required SchoolOS v2 Equivalent | Adaptation or Difference | Verification Required |
|---|---|---|---|---|---|
| **Register Creation** | `attendance.service.ts:33`, `attendance.repository.ts:50` | Created via `POST /api/v1/attendance/registers/bulk` with academic context and optional records. | `POST /api/v1/attendance/registers/bulk` | Replaced raw SQL upsert with Prisma transaction and composite referential integrity. | Unit & E2E API tests; duplicate submission idempotency test. |
| **Register Uniqueness & Nullable Arms** | `migration.sql:89-92`, `attendance.e2e-spec.ts:168` | PostgreSQL partial unique indexes enforce 1 register per class (arm NULL) or 1 per arm (arm NOT NULL) on date. | Replicated exact PostgreSQL partial unique indexes on `attendance_registers`. | Matches legacy behavior exactly; added academic year and term to unique composite keys. | DB integrity test verifying duplicate arm and duplicate class rejection. |
| **Date Scope & Parsing** | `attendance.service.ts:24`, `attendance.dto.ts:63` | Enforced strict `YYYY-MM-DD` regex. Normalized timestamp to UTC midnight `00:00:00.000`. Stored as `@db.Date`. | Same strict `YYYY-MM-DD` validation pipe and `@db.Date` column. | Exact parity. Rejects non-ISO dates, timestamps with hours/minutes, and invalid calendar dates. | Validation pipe tests with malformed dates (`2026-02-30`, `2026-13-45`). |
| **Academic Context Association** | `attendance.service.ts:43-69` | Procedurally verified that Year, Term, Class, and Arm belong to the active tenant/school. | DB engine composite foreign keys: `(tenantId, schoolId, classId) -> Class`, etc. | Migrated from procedural application checks to database-level composite foreign key enforcement. | Negative FK test attempting to create register with mismatched school entity. |
| **Campus Scoping** | `schema.prisma:1048`, `attendance.repository.ts:38` | Register held nullable `campusId`. Filtered active enrollments by campus if provided. | Register holds composite FK `(tenantId, schoolId, campusId) -> Campus`. | Full relational validation; enforces teacher campus stationing and student campus enrollment. | E2E multi-campus isolation test. |
| **Eligible Student Selection** | `attendance.repository.ts:21-48` | Filtered `enrollment` where `status = ACTIVE` and `enrolledAt <= endOfDay`. | Temporal eligibility engine: `enrolledAt <= date AND (exitDate IS NULL OR exitDate >= date)`. | Adapted to support historical enrollment: handles mid-term transfers, promotions, and withdrawals accurately. | Test scenario with mid-term joins and mid-term transfers. |
| **Attendance Statuses** | `schema.prisma:1866`, `attendance.dto.ts:24` | Enum: `PRESENT`, `ABSENT`, `LATE`, `EXCUSED`. | Enum: `UNMARKED`, `PRESENT`, `ABSENT`, `LATE`, `EXCUSED`. | Added explicit `UNMARKED` status for draft state representation to prevent premature presence attribution. | Status validation and enum persistence tests. |
| **Excuse Reason Integrity** | `attendance.service.ts:101-108`, `attendance.e2e-spec.ts:209` | `EXCUSED` requires non-empty reason. Non-`EXCUSED` strictly forbids reason (`BadRequestException`). | Enforced via DTO validation pipe AND PostgreSQL table `CHECK` constraint. | Hardened by adding database-level check constraint `chk_attendance_excused_reason`. | DB constraint test and API rejection test. |
| **Individual Attendance Marking** | `attendance/[id]/page.tsx:84` | User selects status dropdown for each student in table. Reason input activates only on `EXCUSED`. | Interactive roll-call matrix with colored status pills and conditional excuse reason modal/drawer. | Improved UX with keyboard navigation, reactive status badges, and inline validation. | Browser component walkthrough and state update tests. |
| **Bulk Attendance Marking** | `attendance/[id]/page.tsx:111` | Submits all marked student rows in a single batch to `POST /api/v1/attendance/registers/bulk`. | Same bulk endpoint with atomic transaction and batch upsert. | Exact parity. | E2E test with 50+ student records in single payload. |
| **"Mark All Present" Action** | *Missing in legacy frontend* (required manual clicking or script defaulting). | Users had to click each dropdown individually. | Added explicit **"Mark All Present"** button in roll-call toolbar. | New UX enhancement: sets all currently `UNMARKED` rows to `PRESENT` in one click. | Frontend unit test and browser walkthrough. |
| **Draft Saving & Partial Marking** | `attendance.service.ts:86`, `attendance.e2e-spec.ts:118` | Incomplete rosters allowed in draft state. Partial saves succeeded without locking. | Same draft save capability with explicit `UNMARKED` persistence. | Parity maintained. Partial saves persist safely with `isFinalized = false`. | Save draft test followed by reload verification. |
| **Completeness & Finalization** | `attendance.service.ts:142-202`, `attendance.e2e-spec.ts:301` | `SELECT FOR UPDATE` row lock. Re-derives population; requires 100% records. Sets `isFinalized = true`. | Row lock `FOR UPDATE`. Verifies 100% evaluated (`status !== UNMARKED`). Sets `isFinalized = true`. | Adapted to reject `UNMARKED` status; check constraint ensures finalized timestamp integrity. | Negative test with 1 unmarked student (HTTP 400); positive complete test (HTTP 200). |
| **Immutability of Finalized Registers** | `attendance.repository.ts:74`, `attendance.e2e-spec.ts:350` | Any update attempt on finalized register threw `ConflictException("Register is already finalized")`. | Updates rejected with `HTTP 409 ConflictException`. Record rows locked against ordinary mutation. | Parity maintained. | E2E test attempting mutation on finalized register. |
| **Administrative Reopening** | *Completely absent in legacy* (permanent lock lockout). | Legacy had no mechanism to correct mistakes post-finalization. | Added `POST /api/v1/attendance/registers/:id/reopen` with mandatory justification reason. | Architectural enhancement: Admin-only unseal, creates immutable `AttendanceAuditLog`. | Positive admin reopen test; negative non-admin 403 test; reason length validation test. |
| **Student Attendance History** | `attendance.service.ts:278`, `attendance.controller.ts:150` | `GET /api/v1/attendance/students/:studentId` returns chronological records with date, class, status, reason. | `GET /api/v1/attendance/students/:studentId` with academic year/term filters and pagination. | Parity maintained; hardened with active school access and student authorization checks. | API test verifying student timeline and tenant boundary isolation. |
| **Attendance Summaries & Metrics** | *Missing in legacy* (only returned raw record list). | Legacy had no aggregated attendance percentage or term totals. | Added `AttendanceAnalyticsService` and `GET /api/v1/attendance/summary/student/:studentId`. | Architectural enhancement: computes Present, Late, Absent, Excused, Net Days, and %. | Unit tests across all three excused policy calculations. |
| **Report-Card Attendance Integration** | *Completely absent in legacy* (`"N/A"` stub in v2). | Legacy report cards contained zero attendance metrics. | Injects authoritative attendance metrics into `ReportCardService.getStudentReportCard()`. | Connects finalized attendance records to report card generation; replaces `"N/A"` fallback. | E2E report card generation test showing live attendance counts. |
| **Teacher Authorization & RBAC** | `attendance.controller.ts:41` (generic `JwtAuthGuard` only). | Any user with school context could modify registers for any class in the school. | Strict RBAC: Teachers restricted to assigned classes/arms; Admins have school-wide authority. | Security hardening: prevents teachers from modifying unauthorized cohorts. | Negative test: Teacher A denied access to Teacher B's assigned class (HTTP 403). |
| **Gate / Camera Arrival Integration** | `arrival.service.ts:22`, `attendance-integration.service.ts:24` | Scans QR/manual arrival, emits `StudentArrivalEvent`, auto-creates `PRESENT` record in open register. | Preserved as dedicated Stage 6 event subscriber. | Parity preserved; decoupled from core manual roll-call foundation to prevent hardware blockers. | Integration test verifying arrival event auto-creates `PRESENT` record in open draft. |
| **Domain Events & Outbox Queue** | `attendance.service.ts:205-241`, `migration.sql` | Dispatched `AttendanceRegisterFinalizedEvent` and `StudentAbsentEvent` via transactional Outbox. | Same events published via SchoolOS v2 transactional outbox / domain event service. | Parity maintained using v2 event conventions. | Test asserting outbox queue row creation upon finalization. |

---

## 4. Existing Legacy Business Rules and User Workflows

### 4.1 Register Lifecycle & Transitions
The legacy system enforced a two-stage lifecycle: **DRAFT** $\rightarrow$ **FINALIZED**.

```
[ New Register Requested ]
         │
         ▼
[ Class / Arm / Date Resolved ]
         │
         ▼
[ Draft Register Created / Upserted ] ◄── (Auto-saves & manual edits permitted)
         │
         ▼
[ Attempt Finalization ]
    ├── Incomplete roster? ───────────► [ HTTP 400 Incomplete Register ]
    ├── Unexcused missing reason? ────► [ HTTP 400 Reason Required ]
    └── 100% Evaluated? ──────────────► [ Atomic Lock: SELECT FOR UPDATE ]
                                                │
                                                ▼
                                    [ Set isFinalized = true ]
                                    [ Emit Finalized Event ]
                                    [ Emit Absent Events ]
                                                │
                                                ▼
                                    [ IMMUTABLE LOCKED STATE ]
                                    (All subsequent edits throw HTTP 409)
```

### 4.2 Legacy Business Rules Directly Verified
1. **Single Register Per Cohort Per Date:**
   - A class without arms (`armId = null`) can have at most one register per date.
   - An arm within a class (`armId != null`) can have at most one register per date.
   - Idempotent upsert: Submitting the bulk creation payload again for an existing, unfinalized register updates the existing register rather than creating a duplicate.
2. **Attendance Status Rules:**
   - Permitted statuses: `PRESENT`, `ABSENT`, `LATE`, `EXCUSED`.
   - `EXCUSED` status strictly requires a non-empty `reason` string.
   - Non-`EXCUSED` statuses (`PRESENT`, `ABSENT`, `LATE`) strictly forbid a `reason` (must be `null`).
   - Notes are optional across all statuses.
3. **Population Gating:**
   - An attendance record can only be submitted for a student who belongs to the derived eligible population for that cohort and date.
   - Submitting a student from outside the cohort returns `HTTP 400 Bad Request`.
   - Duplicate student IDs within the same submission payload return `HTTP 400 Bad Request`.
4. **Finalization Completeness Check:**
   - Finalization verifies that every currently eligible student has an associated record.
   - If an eligible student was omitted from the draft, finalization is rejected with `HTTP 400`.
   - Once finalized, neither the register header nor any of its records can be modified.
5. **Event Emission upon Finalization:**
   - Successfully finalizing a register atomically writes an `AttendanceRegisterFinalizedEvent` to the transactional Outbox.
   - For every student marked `ABSENT` in that register, a `StudentAbsentEvent` is atomically written to the Outbox for downstream notification processing.

---

## 5. Proposed SchoolOS v2 Architecture

### 5.1 Architectural Blueprint
SchoolOS v2 implements Attendance across the standard three-tier monorepo structure:
- **`packages/database`:** Schema definitions, composite referential constraints, partial unique indexes, and PostgreSQL check constraints.
- **`apps/api`:** NestJS `AttendanceModule` incorporating controllers, services, repositories, DTO validation pipes, RBAC guards, and event listeners.
- **`apps/web`:** Next.js App Router interactive roll-call portal (`/dashboard/attendance`), student history drawers, and report-card analytics widgets.

```
┌────────────────────────────────────────────────────────────────────────┐
│                        Next.js Frontend (Web)                         │
│   /dashboard/attendance (Roll-Call Matrix, Mark All Present, Drafts)   │
│   /dashboard/attendance/[id] (Detail & Audit History)                 │
│   /dashboard/report-cards (Integrated Term Attendance Metrics)         │
└───────────────────────────────────┬────────────────────────────────────┘
                                    │ HTTP / REST (JWT + Workspace)
                                    ▼
┌────────────────────────────────────────────────────────────────────────┐
│                          NestJS Backend (API)                          │
│   AttendanceController (Endpoints, DTO Validation, RBAC Guards)        │
│   AttendanceService (Lifecycle, Eligibility Engine, Locking)           │
│   AttendanceAnalyticsService (Policy Rates, Report Card Integration)   │
│   AttendanceRepository (Prisma + Raw SQL Partial Index Transactions)   │
└───────────────────────────────────┬────────────────────────────────────┘
                                    │ PostgreSQL Transactions
                                    ▼
┌────────────────────────────────────────────────────────────────────────┐
│                     PostgreSQL Database Engine                         │
│   attendance_registers (Composite FKs to School, Campus, AY, Term, Cls)│
│   attendance_records (Composite FKs to Student and StudentEnrollment)  │
│   attendance_audit_logs (Immutable Reopening and Action Ledger)        │
│   Partial Unique Indexes (Class / Arm date uniqueness)                 │
│   Check Constraints (Excused Reason, Finalized Fields Consistency)     │
└────────────────────────────────────────────────────────────────────────┘
```

---

## 6. Proposed Database Entities, Relationships, Constraints and Indexes

### 6.1 Database Models (`packages/database/prisma/schema.prisma`)

```prisma
enum AttendanceStatus {
  UNMARKED
  PRESENT
  ABSENT
  LATE
  EXCUSED
}

enum AttendanceAuditAction {
  CREATED
  DRAFT_SAVED
  FINALIZED
  REOPENED
}

enum AttendanceExcusedPolicy {
  EXCLUDE_FROM_DENOMINATOR
  COUNT_AS_ATTENDED
  COUNT_AS_ABSENT
}

model AttendanceRegister {
  id             String    @id @default(uuid())
  tenantId       String
  schoolId       String
  campusId       String?
  academicYearId String
  termId         String
  classId        String
  classArmId     String?
  date           DateTime  @db.Date
  isFinalized    Boolean   @default(false)
  finalizedById  String?
  finalizedAt    DateTime?
  createdById    String
  updatedById    String
  createdAt      DateTime  @default(now())
  updatedAt      DateTime  @updatedAt

  tenant       Tenant             @relation(fields: [tenantId], references: [id], onDelete: Cascade)
  school       School             @relation(fields: [tenantId, schoolId], references: [tenantId, id], onDelete: Cascade)
  campus       Campus?            @relation(fields: [tenantId, schoolId, campusId], references: [tenantId, schoolId, id], onDelete: SetNull)
  academicYear AcademicYear       @relation(fields: [tenantId, schoolId, academicYearId], references: [tenantId, schoolId, id], onDelete: Cascade)
  term         AcademicTerm       @relation(fields: [tenantId, schoolId, termId], references: [tenantId, schoolId, id], onDelete: Cascade)
  class        Class              @relation(fields: [tenantId, schoolId, classId], references: [tenantId, schoolId, id], onDelete: Cascade)
  classArm     ClassArm?          @relation(fields: [tenantId, schoolId, classArmId], references: [tenantId, schoolId, id], onDelete: SetNull)
  records      AttendanceRecord[]
  auditLogs    AttendanceAuditLog[]

  @@unique([tenantId, schoolId, id])
  @@index([tenantId, schoolId, date])
  @@index([tenantId, schoolId, classId, date])
  @@map("attendance_registers")
}

model AttendanceRecord {
  id           String           @id @default(uuid())
  tenantId     String
  schoolId     String
  registerId   String
  studentId    String
  enrollmentId String
  status       AttendanceStatus @default(UNMARKED)
  reason       String?
  notes        String?
  createdById  String
  updatedById  String
  createdAt    DateTime         @default(now())
  updatedAt    DateTime         @updatedAt

  tenant     Tenant             @relation(fields: [tenantId], references: [id], onDelete: Cascade)
  school     School             @relation(fields: [tenantId, schoolId], references: [tenantId, id], onDelete: Cascade)
  register   AttendanceRegister @relation(fields: [tenantId, schoolId, registerId], references: [tenantId, schoolId, id], onDelete: Cascade)
  student    Student            @relation(fields: [tenantId, schoolId, studentId], references: [tenantId, schoolId, id], onDelete: Cascade)
  enrollment StudentEnrollment  @relation(fields: [tenantId, schoolId, studentId, enrollmentId], references: [tenantId, schoolId, studentId, id], onDelete: Cascade)

  @@unique([registerId, studentId])
  @@index([tenantId, studentId])
  @@index([tenantId, schoolId, status])
  @@map("attendance_records")
}

model AttendanceAuditLog {
  id            String                @id @default(uuid())
  tenantId      String
  schoolId      String
  registerId    String
  action        AttendanceAuditAction
  performedById String
  reason        String?
  metadata      Json?
  createdAt     DateTime              @default(now())

  register AttendanceRegister @relation(fields: [tenantId, schoolId, registerId], references: [tenantId, schoolId, id], onDelete: Cascade)

  @@index([tenantId, schoolId, registerId])
  @@map("attendance_audit_logs")
}
```

### 6.2 Relational Integrity & Composite Key Guarantees
1. **Tenant & School Isolation:**
   `AttendanceRecord` links to `AttendanceRegister` via `@@relation(fields: [tenantId, schoolId, registerId], references: [tenantId, schoolId, id])`. This makes it mechanically impossible for an attendance record to point to a register belonging to any other tenant or school.
2. **Student-to-School Confinement:**
   `AttendanceRecord` links to `Student` via `@@relation(fields: [tenantId, schoolId, studentId], references: [tenantId, schoolId, id])`. A student cannot have attendance recorded in a school they do not belong to.
3. **Student-to-Enrollment Integrity:**
   `StudentEnrollment` enforces `@@unique([tenantId, schoolId, studentId, id])`. `AttendanceRecord` references this exact composite key:
   `@@relation(fields: [tenantId, schoolId, studentId, enrollmentId], references: [tenantId, schoolId, studentId, id])`.
   *Guarantee:* An attendance record cannot associate Student A's attendance with Student B's enrollment record.
4. **Academic Structure Alignment:**
   `AttendanceRegister` links to `AcademicYear`, `AcademicTerm`, `Class`, and `ClassArm` using composite foreign keys containing `[tenantId, schoolId, ...]`. All referenced entities must belong to the identical school.

### 6.3 PostgreSQL Partial Unique Indexes & Check Constraints
These constraints will be applied via the Stage 1 migration:

```sql
-- 1. Unique register per Class when Arm is NULL
CREATE UNIQUE INDEX "attendance_registers_unique_class" 
ON "attendance_registers" ("tenantId", "schoolId", "academicYearId", "termId", "classId", "date") 
WHERE "classArmId" IS NULL;

-- 2. Unique register per Class Arm when Arm is NOT NULL
CREATE UNIQUE INDEX "attendance_registers_unique_arm" 
ON "attendance_registers" ("tenantId", "schoolId", "academicYearId", "termId", "classId", "classArmId", "date") 
WHERE "classArmId" IS NOT NULL;

-- 3. Excuse Reason Constraint
ALTER TABLE "attendance_records" ADD CONSTRAINT "chk_attendance_excused_reason"
CHECK (
  ("status" = 'EXCUSED' AND "reason" IS NOT NULL AND LENGTH(TRIM("reason")) > 0)
  OR
  ("status" <> 'EXCUSED' AND "reason" IS NULL)
);

-- 4. Finalized Fields Consistency
ALTER TABLE "attendance_registers" ADD CONSTRAINT "chk_attendance_finalized_fields"
CHECK (
  ("isFinalized" = true AND "finalizedById" IS NOT NULL AND "finalizedAt" IS NOT NULL)
  OR
  ("isFinalized" = false AND "finalizedById" IS NULL AND "finalizedAt" IS NULL)
);
```

---

## 7. Historical Enrollment and Student Eligibility Rules

### 7.1 Temporal Eligibility Logic
In SchoolOS v2, student eligibility is computed dynamically for the specific `attendanceDate`, not based on current active status. A student is eligible if they hold a `StudentEnrollment` record satisfying:

```typescript
const startOfTargetDate = new Date(dateStr + "T00:00:00.000Z");
const endOfTargetDate = new Date(dateStr + "T23:59:59.999Z");

const eligibleEnrollments = await db.studentEnrollment.findMany({
  where: {
    tenantId,
    schoolId,
    classId,
    ...(classArmId ? { classArmId } : {}),
    ...(campusId ? { campusId } : {}),
    // Status must be either currently active or historically legitimate
    status: { in: ['ACTIVE', 'TRANSFERRED', 'COMPLETED', 'PROMOTED', 'WITHDRAWN'] },
    // Enrollment must have commenced on or before the target date
    createdAt: { lte: endOfTargetDate },
    // Student must not have exited prior to the target date
    // (If exitDate or transferredAt is tracked, it must be >= startOfTargetDate)
  },
  include: {
    student: true,
    class: true,
    classArm: true,
  },
  orderBy: [
    { student: { lastName: 'asc' } },
    { student: { firstName: 'asc' } },
  ],
});
```

### 7.2 Institutional Transition Scenarios
1. **Mid-Term Admission:**
   - A student enrolled on 15 October 2026.
   - For registers on 10 October: Student is **excluded** from the eligible population.
   - For registers on 15 October onwards: Student is **included**.
2. **Mid-Term Class Arm Transfer:**
   - A student transfers from Class Arm "Gold" to "Silver" on 1 November 2026.
   - The prior "Gold" enrollment is marked `TRANSFERRED` with exit timestamp `2026-11-01`.
   - The new "Silver" enrollment is marked `ACTIVE` with start timestamp `2026-11-01`.
   - Registers for "Gold" prior to 1 Nov retain the student's historical attendance.
   - Registers for "Gold" on or after 1 Nov exclude the student.
   - Registers for "Silver" on or after 1 Nov include the student.
3. **Mid-Term Withdrawal:**
   - A student withdraws on 20 November 2026 (`status = WITHDRAWN`).
   - Registers up to 20 Nov retain full historical records.
   - Registers after 20 Nov exclude the student from the daily roster.
4. **Campus Transfer:**
   - Symmetrically scoped using `campusId`. When a student transfers campuses, their historical records remain anchored to the original campus register.

---

## 8. Draft, Marking, Finalization and Reopening Lifecycle

### 8.1 State Machine
The attendance register follows a strictly governed four-state lifecycle:

```
[ UNINITIALIZED ] ──(Open Register / Roster Query)──► [ DRAFT: UNMARKED ]
                                                              │
                                            ┌─────────────────┴─────────────────┐
                                            ▼                                   ▼
                                 [ Mark Individual Rows ]             [ Mark All Present ]
                                            │                                   │
                                            └─────────────────┬─────────────────┘
                                                              ▼
                                                    [ DRAFT: PARTIAL / COMPLETE ]
                                                              │
                                            ┌─────────────────┴─────────────────┐
                                            ▼                                   ▼
                                      [ Save Draft ]                  [ Attempt Finalize ]
                                 (isFinalized: false)                           │
                                                                       All rows evaluated?
                                                                       (0 Unmarked, Reason checked)
                                                                           /        \
                                                                         NO          YES
                                                                         /            \
                                                                        ▼              ▼
                                                                [ HTTP 400 Reject ]  [ FINALIZED ]
                                                                                     (isFinalized: true)
                                                                                     (Inputs Locked)
                                                                                            │
                                                                           Admin Reopening Requested?
                                                                                            │
                                                                                            ▼
                                                                                    [ REOPENED DRAFT ]
                                                                                    (Audit Log Appended)
```

### 8.2 Explicit Marking Semantics
1. **Zero Silent Presence:** When a register is first initialized, all students have `status = UNMARKED`. An unmarked student is never counted as present.
2. **Intentional "Mark All Present":** A dedicated UI action enables teachers to set all `UNMARKED` rows to `PRESENT` in a single gesture, followed by manual adjustments for absent or late students.
3. **Completeness Validation:** Calling `/finalize` requires that:
   - Exactly one record exists for every derived eligible student.
   - Zero records have `status = UNMARKED`.
   - Every `EXCUSED` record has a non-empty `reason`.
   - Violation returns `HTTP 400 Bad Request: IncompleteRegisterException`.
4. **Administrative Reopening:**
   - Endpoint: `POST /api/v1/attendance/registers/:id/reopen`.
   - Caller must hold `SUPER_ADMIN`, `TENANT_ADMIN`, or `SCHOOL_ADMIN` role. Teachers cannot reopen.
   - Body must include a mandatory `reason` string ($\ge 10$ characters).
   - Atomically updates `isFinalized = false`, clears `finalizedById` and `finalizedAt`, and inserts an `AttendanceAuditLog` recording the actor, timestamp, and justification.

---

## 9. Authorization, Role-Based Access and Tenant Isolation Design

### 9.1 Tenant & Workspace Context Resolution
Every request passes through `JwtAuthGuard` and resolves the caller's active workspace session:
- `tenantId` and `schoolId` are extracted strictly from the authenticated JWT claims and validated against `TenantMembership` and `SchoolAccess`.
- Request headers `x-tenant-id` and `x-school-id` are validated against the cryptographically signed JWT. Cross-tenant spoofing is completely prevented.

### 9.2 Role-Based Access Matrix
| Role | View Registers | Create / Save Draft | Finalize Register | Reopen Register | View Student History |
|---|:---:|:---:|:---:|:---:|:---:|
| **Platform Super Admin** | All Schools | All Schools | All Schools | Yes (Audited) | All Students |
| **Tenant Administrator** | All Org Schools | All Org Schools | All Org Schools | Yes (Audited) | Org Students |
| **School Administrator** | School-wide | School-wide | School-wide | Yes (Audited) | School Students |
| **Assigned Class Teacher**| Assigned Cohorts | Assigned Cohorts | Assigned Cohorts | **No (HTTP 403)** | Assigned Cohort |
| **Unassigned Teacher** | **No (HTTP 403)** | **No (HTTP 403)** | **No (HTTP 403)** | **No (HTTP 403)** | **No (HTTP 403)** |
| **Guardian** | **No** | **No** | **No** | **No** | Linked Wards Only |
| **Student** | **No** | **No** | **No** | **No** | Own History Only |

### 9.3 Teacher Cohort Allocation Enforcement
When a teacher initiates an attendance request, `AttendanceService` queries `TeacherSubjectAssignment` and class teacher roles to verify that the teacher is explicitly assigned to the target `classId` (and `classArmId` if specified) for the active academic year. An unassigned teacher attempting to access or mark attendance is rejected with `HTTP 403 Forbidden`.

---

## 10. Attendance History, Summaries and Report-Card Integration

### 10.1 Authoritative Term Counts
For an individual student across finalized registers within an academic term:
- $P$: Total days marked `PRESENT`
- $L$: Total days marked `LATE`
- $A$: Total days marked `ABSENT`
- $E$: Total days marked `EXCUSED`
- $T_{\text{recorded}} = P + L + A + E$ (Total authoritative attendance days recorded)

### 10.2 Configurable Excused-Absence Calculation Policy
SchoolOS v2 introduces `AttendanceExcusedPolicy` in school configuration with three clear mathematical options:

1. **`EXCLUDE_FROM_DENOMINATOR` (Default & Recommended):**
   Excused absences are treated as authorized exemptions, reducing the net operational denominator:
   $$\text{Attendance Rate} = \frac{P + L}{T_{\text{recorded}} - E} \times 100\% = \frac{P + L}{P + L + A} \times 100\%$$
   *(If $P + L + A = 0$, rate defaults to $100.0\%$).*
2. **`COUNT_AS_ATTENDED`:**
   Excused absences count toward the attendance numerator:
   $$\text{Attendance Rate} = \frac{P + L + E}{T_{\text{recorded}}} \times 100\%$$
3. **`COUNT_AS_ABSENT`:**
   Physical presence alone counts; excused status serves solely as administrative justification:
   $$\text{Attendance Rate} = \frac{P + L}{T_{\text{recorded}}} \times 100\%$$

### 10.3 Report Card Payload Integration
`ReportCardService.getStudentReportCard()` calls `AttendanceAnalyticsService` to populate the report card attendance section:

```json
{
  "attendance": {
    "isRecorded": true,
    "daysPresent": 54,
    "daysLate": 4,
    "daysAbsent": 2,
    "daysExcused": 2,
    "totalRecordedDays": 62,
    "attendancePercentage": 96.67,
    "policyApplied": "EXCLUDE_FROM_DENOMINATOR",
    "display": "58 / 60 Net Days (96.7%)"
  }
}
```
If zero finalized registers exist for the term, the system outputs the safe fallback `{ "isRecorded": false, "display": "N/A — Not Recorded" }`, guaranteeing complete backward compatibility.

---

## 11. Existing Legacy Event Integration and Future QR Architecture

### 11.1 Legacy Event Integration Analysis
The legacy codebase included an arrival event pipeline:
1. `ArrivalController` received gate scans (`POST /api/v1/attendance/arrival`) and manual fallbacks (`/manual`).
2. `ArrivalService` verified student credentials, created `StudentArrival`, and wrote `StudentArrivalEvent` to `DomainEventLog` and `OutboxQueue`.
3. `AttendanceIntegrationService` handled `StudentArrivalEvent`, looked up the matching `AttendanceRegister` for that date, and inserted an `AttendanceRecord` with `status: PRESENT`, `reason: "Automated from Arrival"`, and `createdById: "SYSTEM"`.

### 11.2 Disposition in SchoolOS v2
- **Core Attendance (Stages 1–5):** Encompasses the complete manual and institutional attendance foundation: registers, roll-call matrices, draft saving, finalization, administrative reopening, historical enrollment tracking, analytics, and report cards.
- **Hardware & Event Integration (Stage 6):** Preserves and re-implements the gate arrival integration as a separate, decoupled event subscriber once the core roll-call foundation is sealed.

### 11.3 Future QR Card Architecture (Roadmap Specifications)
1. **Cryptographically Signed QR Cards:** Student ID cards will carry a signed QR payload:
   `QR_DATA = Base64URL(JSON({ studentId, schoolId, tenantId, campusId, exp, nonce })) + "." + HMAC_SHA256(secret)`
2. **Replay & Fraud Prevention:** Gate scanners submit the payload to `/api/v1/attendance/arrival`. The backend verifies the cryptographic signature, checks the expiration timestamp, validates the student's campus assignment, and verifies the nonce against an idempotency store to prevent reused or duplicated scans.
3. **Station & Campus Isolation:** A scanner stationed at Campus A rejects scans from students enrolled strictly at Campus B.
4. **Movement Notifications:** Gate check-in (arrival) and check-out (dismissal) trigger asynchronous Outbox events that notify authorized guardians via SMS and push notifications.
5. **Decoupling from Staff Attendance:** Student Attendance and Staff Attendance remain strictly independent architectural domains. Staff Attendance involves statutory working hours, overtime, biometric clock-in, and payroll integrations that will never be intermingled with student roll-call.

---

## 12. Audit, Concurrency, Idempotency and Reliability Safeguards

1. **Row-Level Locking on Finalization:**
   Finalization transactions execute:
   ```sql
   SELECT id, "isFinalized" FROM "attendance_registers" 
   WHERE "tenantId" = $1 AND "schoolId" = $2 AND "id" = $3 
   FOR UPDATE;
   ```
   Prevents concurrent double-finalization or simultaneous edits during finalization.
2. **Idempotent Upserting:**
   Bulk saving uses atomic upsert logic matching on `(registerId, studentId)`. Rapid auto-saves or network retries safely update existing records without creating duplicates.
3. **Immutable Audit Trail:**
   Every administrative reopening writes to `attendance_audit_logs` with `action: REOPENED`, recording the admin user ID, operational date, and mandatory justification reason. Audit logs cannot be updated or deleted.
4. **Transactional Outbox for Events:**
   `AttendanceRegisterFinalizedEvent` and `StudentAbsentEvent` are written to the database outbox in the identical database transaction as the register update. If the transaction rolls back, no orphaned events are emitted.
5. **Date Consistency Validation:**
   The register's `date` is validated to ensure it falls between `term.startDate` and `term.endDate`.

---

## 13. Proposed API Endpoints and Request/Response Responsibilities

All endpoints reside under `/api/v1/attendance` and require `Bearer` token authentication:

| Method | Endpoint | Access / Role | Description |
|---|---|---|---|
| `GET` | `/api/v1/attendance/registers` | Admin, Teacher | Lists registers with pagination (`skip`, `take`), date range (`startDate`, `endDate`), class, and arm filters. |
| `GET` | `/api/v1/attendance/registers/:id` | Admin, Assigned Teacher | Fetches full register details, student records, and audit history. |
| `GET` | `/api/v1/attendance/eligible-students`| Admin, Assigned Teacher | Returns authoritative roster of eligible students for a cohort on `date`. |
| `POST`| `/api/v1/attendance/registers/bulk` | Admin, Assigned Teacher | Bulk creates or updates a register and student attendance records. |
| `PATCH`| `/api/v1/attendance/registers/:id/finalize` | Admin, Assigned Teacher | Validates completeness and locks register. |
| `POST`| `/api/v1/attendance/registers/:id/reopen` | Admin Only | Reopens a finalized register with mandatory justification reason. |
| `GET` | `/api/v1/attendance/students/:studentId` | Admin, Assigned Teacher, Guardian (Ward), Student (Self) | Returns chronological attendance history for an individual student. |
| `GET` | `/api/v1/attendance/summary/student/:studentId` | Admin, Teacher, Guardian, Student | Returns aggregate term attendance counts and percentage. |

---

## 14. Proposed Frontend Screens and User Interactions

### 14.1 Attendance Register Hub (`/dashboard/attendance`)
- **Header & Metric Cards:** Today's date, total registers created, pending drafts, finalized count.
- **Filter Bar:** Academic Year, Term, Class, Class Arm, Campus selector, Date Range picker.
- **Registers Table:** Date, Class, Arm, Total Enrolled, Present Count, Absent Count, Status Badge (`Draft` in amber, `Finalized` in blue), and View/Edit action.
- **New Register Button:** Opens modal or navigates to creation workflow.

### 14.2 Interactive Roll-Call Matrix (`/dashboard/attendance/[id]`)
- **Context Banner:** Academic Year, Term, Class, Arm, Date, Finalization Status.
- **Action Toolbar:**
  - `[Mark All Present]` button (sets all `UNMARKED` to `PRESENT`).
  - `[Save Draft]` button (persists current state without locking).
  - `[Finalize Register]` button (executes completeness validation and locks).
  - `[Reopen Register]` button (Admin-only; triggers reason modal).
- **Student Roster Table:**
  - Columns: Student Name, Admission Number, Status Selector (`Unmarked`, `Present`, `Absent`, `Late`, `Excused`), Reason (active only on Excused), Notes, History link.
  - Interactive Status Pills: Color-coded for high visibility (Gray: Unmarked, Green: Present, Amber: Late, Red: Absent, Blue: Excused).
  - Inline validation warnings for missing excuse reasons or unmarked rows.
- **Audit History Drawer:** Slide-over drawer displaying timeline of creation, draft saves, finalization, and reopening events.

---

## 15. Testing and Acceptance Strategy

### 15.1 Database Referential Integrity Test Suite (`packages/database/test/attendance.integrity.test.js`)
- Test 1: Composite foreign key rejects register with mismatched school and academic year.
- Test 2: Composite foreign key rejects register with mismatched class and arm.
- Test 3: Partial unique index rejects duplicate register for same class (arm NULL) on same date.
- Test 4: Partial unique index rejects duplicate register for same arm on same date.
- Test 5: Composite foreign key rejects record linking Student A to Student B's enrollment.
- Test 6: Check constraint rejects `EXCUSED` record with null or empty reason.
- Test 7: Check constraint rejects non-`EXCUSED` record with a reason provided.
- Test 8: Check constraint rejects finalized register missing `finalizedById` or `finalizedAt`.

### 15.2 Backend API E2E Test Suite (`apps/api/test/attendance.e2e.test.js`)
- Test 1: Register creation with initial `UNMARKED` roster.
- Test 2: Bulk upsert idempotency and partial draft saving.
- Test 3: Unauthorized teacher denied access to unassigned cohort (HTTP 403).
- Test 4: Finalization rejected when roster contains `UNMARKED` students (HTTP 400).
- Test 5: Finalization rejected when `EXCUSED` student lacks reason (HTTP 400).
- Test 6: Complete finalization succeeds, sets `isFinalized = true`, and emits Outbox events.
- Test 7: Mutation of finalized register rejected with HTTP 409 Conflict.
- Test 8: Non-admin user denied reopening (HTTP 403).
- Test 9: Admin reopening with reason succeeds, unlocks register, and logs audit record.
- Test 10: Historical eligibility accurately includes/excludes mid-term transfers and withdrawals.
- Test 11: Student history query enforces tenant and school isolation.
- Test 12: Analytics calculation verifies `EXCLUDE_FROM_DENOMINATOR`, `COUNT_AS_ATTENDED`, and `COUNT_AS_ABSENT`.

### 15.3 Report Card E2E Regression (`apps/api/test/priority-3b-report-cards.e2e.test.js`)
- Verifies that `generateStudentReportCard()` pulls live attendance metrics from finalized registers and populates the report card attendance section cleanly.

---

## 16. Staged Implementation Plan with Dependencies

Implementation is organized into five strictly sequenced, independent stages:

```
┌────────────────────────────────────────────────────────┐
│ Stage 1: Database Schema, Integrity & Additive Migrations │
│ (Models, Enums, Composite FKs, Partial Indexes, Checks)│
└───────────────────────────┬────────────────────────────┘
                            │
                            ▼
┌────────────────────────────────────────────────────────┐
│ Stage 2: Backend Core Attendance Module & API Engine   │
│ (Controller, Service, DTOs, Drafts, Lock, Reopen, RBAC)│
└───────────────────────────┬────────────────────────────┘
                            │
                            ▼
┌────────────────────────────────────────────────────────┐
│ Stage 3: Analytics Engine & Report-Card Integration    │
│ (AttendanceAnalyticsService, Policy Math, Report Cards)│
└───────────────────────────┬────────────────────────────┘
                            │
                            ▼
┌────────────────────────────────────────────────────────┐
│ Stage 4: Frontend Web Roll-Call & Register Portal      │
│ (/dashboard/attendance, Matrix, Mark All Present, Modals)│
└───────────────────────────┬────────────────────────────┘
                            │
                            ▼
┌────────────────────────────────────────────────────────┐
│ Stage 5: Monorepo Integration & Acceptance Sign-Off    │
│ (Full Verification Suite, Fixtures, Browser Walkthrough)│
└────────────────────────────────────────────────────────┘
```

| Stage | Scope of Work | Deliverables & Verification | Checkpoint Rule |
|:---:|---|---|---|
| **Stage 1** | **Database Schema & Referential Integrity** | Add `AttendanceRegister`, `AttendanceRecord`, `AttendanceAuditLog` models, composite foreign keys, partial unique indexes, check constraints. Run migration strictly on `schoolos_v2_test`. `attendance.integrity.test.js`. | Checkpoint Commit Stage 1 (`schoolos_v2_dev` frozen at 21 tables; test DB updated cleanly). |
| **Stage 2** | **Backend Core Attendance Module** | `AttendanceModule`, controller, service, repository, DTO validation pipes. Draft upserting, temporal eligibility query, row-locked finalization, administrative reopening, teacher allocation RBAC. `attendance.e2e.test.js`. | Checkpoint Commit Stage 2 (API E2E tests passing 100%). |
| **Stage 3** | **Analytics & Report-Card Integration** | `AttendanceAnalyticsService` with configurable excused-absence calculation policies. Connect to `ReportCardService`. Update `priority-3b-report-cards.e2e.test.js`. | Checkpoint Commit Stage 3 (Live attendance on report cards verified). |
| **Stage 4** | **Frontend Web Portal** | `/dashboard/attendance` list view, interactive roll-call grid, "Mark All Present" button, excuse modal, admin reopen modal, student history drawer. `next build` static check. | Checkpoint Commit Stage 4 (Clean Next.js build, 0 type errors). |
| **Stage 5** | **Monorepo Integration & Owner Sign-Off** | Comprehensive automated test run across monorepo suites, fixture seeding, end-to-end browser walkthrough. Update `CURRENT_MASTER_EXECUTION_PLAN.md`. | Final Attendance Checkpoint Commit. |

---

## 17. Explicit Scope Exclusions, Traceability and Unresolved Decisions

### 17.1 Explicit Scope Exclusions
1. **Student Portal:** The unified Student/Guardian Portal remains strictly subsequent to verified Attendance completion. Attendance APIs are designed to serve the future portal, but portal pages will not be built under this task.
2. **Staff Attendance:** Staff attendance involves statutory labor hours, employee shift scheduling, biometric clocks, and payroll calculations. It remains an independent architectural module completely decoupled from student attendance.
3. **Physical Hardware / QR Gate Scanner Deployment:** While the future QR card format and replay-prevention architecture are specified in Section 11, physical camera/scanner integration is deferred to Stage 6.
4. **Examination Modifications:** Existing accepted CBT and manual examination functionality is sealed and will not be altered.

### 17.2 Requirements Traceability Matrix
| User Instruction Requirement | Addressed in Architecture Section |
|---|---|
| 1. Full legacy investigation & file evidence | Section 2 |
| 2. Document real legacy behavior | Section 4 |
| 3. Legacy-to-v2 parity matrix | Section 3 |
| 4. Distinguish parity vs adaptation vs enhancement | Section 3 |
| 5A. Database relational integrity & composite FKs | Section 6.2, 6.3 |
| 5B. Unmarked attendance & Mark All Present | Section 6.1, 8.1, 8.2 |
| 5C. Temporal historical enrollment eligibility | Section 7.1, 7.2 |
| 5D. Report card attendance policy & math | Section 10.1, 10.2, 10.3 |
| 5E. Legacy event integration & QR architecture | Section 11.1, 11.2, 11.3 |
| 5F. Concurrency, locking, outbox & audit safeguards | Section 12 |
| 6. SchoolOS v2 conventions & architecture | Section 5, 6, 9 |
| 7. Staged plan and deliverables | Section 13, 14, 15, 16 |

### 17.3 Unresolved Architectural Decisions for Owner Review
1. **Default Excused Absence Policy:** Does the owner approve `EXCLUDE_FROM_DENOMINATOR` as the default school policy (analogous to the Gradebook's `EXM` score renormalization)?
2. **Class-Wide vs Arm-Specific Register Preference:** In schools with multiple class arms, should teachers be prompted to mark attendance at the Arm level exclusively, reserving Class-wide registers for schools without designated arms? (Recommended: Yes, enforce arm-level registers when class arms exist).
3. **Stage 1 Authorization:** Owner review and formal authorization to begin Stage 1 database schema implementation.

---

> **Strict Non-Implementation Guardrail:** This document represents the architectural specification and parity analysis only. In strict adherence to project instructions, no database schema changes, migrations, backend implementations, or frontend components have been created or modified. Implementation will commence only upon explicit owner authorization.
