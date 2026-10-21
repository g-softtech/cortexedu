# SchoolOS v2 — Step 5D.2: Teacher Subject Assignments and Class-Arm Linkage — Final Design Contract & Implementation Readiness Gate

**Document Version:** 4.1.0 (Final Hardened Concurrency Proof & Reusable Phase Protocol)  
**Status:** **READY FOR SEPARATE IMPLEMENTATION AUTHORIZATION (DESIGN HARDENED — IMPLEMENTATION STRICTLY NOT AUTHORIZED)**  
**Creation Date:** 20 October 2026  
**Last Updated:** 20 October 2026  
**Scope Boundary:** Design & Architecture Only — No Implementation Authorized  
**Authoritative Context:** SchoolOS v2 Monorepo (`apps/api`, `apps/web`, `packages/database`)  
**Preceding Milestone:** [Step 5D.1 Subject Catalog & Department Association (Accepted 20 October 2026)](file:///C:/Users/gbemi/OneDrive/Desktop/schoolOS-v2/CURRENT_MASTER_EXECUTION_PLAN.md#step-5d1-verification-ledger-subject-curriculum--department-grouping)

---

## 1. Owner Decision Record (Final & Settled)

On 20 October 2026, the product owner formally reviewed and approved the four core architectural decisions and the concurrency-safety requirement for Step 5D.2.

> [!IMPORTANT]
> **Owner Status:** **Owner Approved — Design Only; Implementation Not Authorized**.  
> The following decisions are fully settled. No application code, database migrations, or schema changes are authorized until the owner issues a separate, explicit implementation directive.

### 1.1 Decision A — Class-Wide vs. Arm-Specific Mutual Exclusion
- **Decision:** **APPROVED (Mutual Exclusion Across All Roles).**
- **Contract Rule:** For the same tenant, school, academic year, class, and subject, active class-wide and arm-specific assignments are **strictly mutually exclusive** across all assignment roles (`PRIMARY`, `CO_TEACHER`, `ASSISTANT`).
- **Two-Way Mutual Exclusion Invariant:**
  1. **Class-Wide Pre-emption:** Creating a class-wide assignment (`classArmId = null`) MUST be rejected (`HTTP 409 Conflict`) if any active arm-specific assignment (`classArmId != null`) already exists for that `(tenantId, schoolId, academicYearId, classId, subjectId)`.
  2. **Arm-Specific Pre-emption:** Creating an arm-specific assignment (`classArmId != null`) MUST be rejected (`HTTP 409 Conflict`) if an active class-wide assignment (`classArmId = null`) already exists for that `(tenantId, schoolId, academicYearId, classId, subjectId)`.
- **Role Scope:** Applies universally to `PRIMARY`, `CO_TEACHER`, and `ASSISTANT`. If a cohort is taught class-wide, no teacher may hold an arm-level assignment for that subject. If a cohort is divided into arms, all assignments for that subject must be arm-specific.

### 1.2 Decision B — Multi-Campus Classes
- **Decision:** **APPROVED (Arm-Specific Mandate for Multi-Campus Classes).**
- **Contract Rule:** Where a class has arms distributed across multiple campuses (e.g., Grade 10 Gold at Main Campus, Grade 10 Silver at North Campus), **class-wide assignments are strictly prohibited**.
- **Enforcement:** The service layer verifies whether the active arms of the target class belong to more than one campus. If so, any request with `classArmId = null` is rejected with `HTTP 400 Bad Request ("Class has arms stationed across multiple campuses. Assignments must be arm-specific rather than class-wide.")`.

### 1.3 Decision C — Teacher Campus Allocation Eligibility
- **Decision:** **APPROVED (Server-Validated Campus Allocation Matching).**
- **Contract Rule:** For arm-specific assignments, the assigned teacher MUST have an active campus allocation to the target arm's campus. Client-supplied campus IDs are never trusted.
- **Enforcement:** The teacher's `StaffProfile` record must satisfy:
  `staffProfile.primaryCampusId === classArm.campusId || staffProfile.campusAllocations.some(ca => ca.campusId === classArm.campusId)`
  If the teacher is not allocated to the arm's campus, the request is rejected with `HTTP 400 Bad Request ("Assigned teacher is not allocated to the campus where this class arm is located.")`.

### 1.4 Decision D — Workload Field Deferral
- **Decision:** **APPROVED (Defer Workload Tracking to Later Phases).**
- **Contract Rule:** The nominal workload field `periodsPerWeek` is **deferred to Step 5D.3 (Class Curriculum Offerings) and Step 5D.4 (Timetable Scheduling Grid)**.
- **Enforcement:** `periodsPerWeek` is entirely omitted from the `TeacherSubjectAssignment` database model and API DTOs in Step 5D.2, eliminating split data ownership between assignment records and future timetable grids.

### 1.5 Mandatory Concurrency Condition
- **Decision:** **REQUIRED & HARDENED.**
- **Contract Rule:** The system must implement a database-enforced concurrency strategy ensuring that conflicting class-wide and arm-specific assignments cannot both commit under simultaneous execution. Fully specified in Section 4.

---

## 2. Verified Data Model & Repository Evidence (Task 1)

Every relational anchor, field, and lifecycle behavior in this contract has been verified against the active codebase as read-only text:

| Entity / Concept | Source File & Location | Verified Behavior & Constraints |
| :--- | :--- | :--- |
| **`Tenant`** | [`schema.prisma:L171-L204`](file:///C:/Users/gbemi/OneDrive/Desktop/schoolOS-v2/packages/database/prisma/schema.prisma#L171-L204) | Physical table: `@@map("tenants")`. Root organizational isolation boundary. |
| **`School`** | [`schema.prisma:L206-L235`](file:///C:/Users/gbemi/OneDrive/Desktop/schoolOS-v2/packages/database/prisma/schema.prisma#L206-L235) | Physical table: `@@map("schools")`. Scoped by `@@unique([tenantId, id])` and `@@unique([tenantId, code])`. |
| **`Campus`** | [`schema.prisma:L237-L261`](file:///C:/Users/gbemi/OneDrive/Desktop/schoolOS-v2/packages/database/prisma/schema.prisma#L237-L261) | Physical table: `@@map("campuses")`. Scoped by `@@unique([tenantId, schoolId, id])`. |
| **`Class`** | [`schema.prisma:L481-L502`](file:///C:/Users/gbemi/OneDrive/Desktop/schoolOS-v2/packages/database/prisma/schema.prisma#L481-L502) | Physical table: `@@map("classes")`. Scoped by `@@unique([tenantId, schoolId, id])`. **Has NO `campusId`.** |
| **`ClassArm`** | [`schema.prisma:L504-L530`](file:///C:/Users/gbemi/OneDrive/Desktop/schoolOS-v2/packages/database/prisma/schema.prisma#L504-L530) | Physical table: `@@map("class_arms")`. Scoped by `@@unique([tenantId, schoolId, id])`. **Contains `campusId String?`** referencing `Campus`. |
| **`StaffProfile`** | [`schema.prisma:L678-L722`](file:///C:/Users/gbemi/OneDrive/Desktop/schoolOS-v2/packages/database/prisma/schema.prisma#L678-L722) | Physical table: `@@map("staff_profiles")`. Mandatory `primaryCampusId String`. Status: `StaffStatus.ACTIVE`. Type: `StaffType.TEACHING`. |
| **`StaffCampusAllocation`**| [`schema.prisma:L724-L747`](file:///C:/Users/gbemi/OneDrive/Desktop/schoolOS-v2/packages/database/prisma/schema.prisma#L724-L747) | Physical table: `@@map("staff_campus_allocations")`. Scoped by `@@unique([staffProfileId, campusId])`. |
| **`Subject`** | [`schema.prisma:L781-L808`](file:///C:/Users/gbemi/OneDrive/Desktop/schoolOS-v2/packages/database/prisma/schema.prisma#L781-L808) | Physical table: `@@map("subjects")`. Normalized unique name/code. Status: `SubjectStatus.ACTIVE`. Physical deletion prohibited. |
| **`AcademicYear`** | [`schema.prisma:L429-L453`](file:///C:/Users/gbemi/OneDrive/Desktop/schoolOS-v2/packages/database/prisma/schema.prisma#L429-L453) | Physical table: `@@map("academic_years")`. Scoped by `@@unique([tenantId, schoolId, id])`. Contains `isCurrent Boolean @default(false)`. |
| **`UserSchoolAccess`** | [`schema.prisma:L377-L397`](file:///C:/Users/gbemi/OneDrive/Desktop/schoolOS-v2/packages/database/prisma/schema.prisma#L377-L397) | Physical table: `@@map("user_school_access")`. Optional `campusId String?` used for campus-restricted administrative access. |
| **Transaction Pattern** | [`students.repository.ts:L230`](file:///C:/Users/gbemi/OneDrive/Desktop/schoolOS-v2/apps/api/src/modules/students/repositories/students.repository.ts#L230) | Verified interactive transaction: `db.$transaction(async (tx) => { ... })`. |
| **Raw SQL Execution** | [`students.repository.ts:L16`](file:///C:/Users/gbemi/OneDrive/Desktop/schoolOS-v2/apps/api/src/modules/students/repositories/students.repository.ts#L16) | Verified parameter-safe raw SQL: `tx.$queryRaw\`...\`` and `db.$queryRaw\`...\``. |
| **Error Mapping** | [`academics.service.ts:L92`](file:///C:/Users/gbemi/OneDrive/Desktop/schoolOS-v2/apps/api/src/modules/academics/services/academics.service.ts#L92) | Prisma `P2002` conflict caught and mapped to `BadRequestException` or `ConflictException`. |

---

## 3. Verified Authorization & Workspace Context Architecture

### 3.1 Verified v2 Authorization Mechanics
Authorization in SchoolOS v2 is evaluated **contextually inside the service layer**:
1. **Authentication:** [`JwtAuthGuard`](file:///C:/Users/gbemi/OneDrive/Desktop/schoolOS-v2/apps/api/src/modules/identity/guards/jwt-auth.guard.ts) verifies the Bearer token and injects `req.user.sub` (`userId`).
2. **Context Resolution:** The service queries `User` including `tenantMemberships` (with `roleAssignments.role`) and `schoolAccess` (with `school`, `campus`).
3. **Role Evaluation:**
   - **`SUPER_ADMIN`:** Full platform-wide administrative authority.
   - **`TENANT_ADMIN`:** Full organization-wide authority across all schools within the tenant.
   - **`SCHOOL_ADMIN`:** Administrative authority within target school. If `access.campusId !== null`, the administrator is **campus-restricted** (`isCampusRestricted = true`, `authorizedCampusId = access.campusId`).
   - **`TEACHER`:** Strictly denied from administrative CRUD (`403 Forbidden`). Permitted ONLY to call `GET /my-assignments` to view assignments where `staffProfile.userId === req.user.sub`.

### 3.2 Effective Operation-to-Permission Matrix

| Operation | `SUPER_ADMIN` | `TENANT_ADMIN` | `SCHOOL_ADMIN` (School-Wide) | `SCHOOL_ADMIN` (Campus-Restricted) | `TEACHER` | Other / Student / Guest |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **`GET /teacher-assignments`** (List All) | Allowed | Allowed | Allowed | Allowed (Auto-filtered to authorized campus) | **Denied (403)** | **Denied (403)** |
| **`GET /teacher-assignments/my-assignments`** | Allowed | Allowed | Allowed | Allowed | **Allowed** (Self only) | **Denied (403)** |
| **`GET /teacher-assignments/:id`** | Allowed | Allowed | Allowed | Allowed (If matching campus) | **Allowed only if assigned** | **Denied (403)** |
| **`POST /teacher-assignments`** (Create) | Allowed | Allowed | Allowed | Allowed (Only for authorized campus arm) | **Denied (403)** | **Denied (403)** |
| **`PATCH /teacher-assignments/:id`** (Update) | Allowed | Allowed | Allowed | Allowed (Only for authorized campus arm) | **Denied (403)** | **Denied (403)** |
| **`POST /teacher-assignments/:id/deactivate`** | Allowed | Allowed | Allowed | Allowed (Only for authorized campus arm) | **Denied (403)** | **Denied (403)** |
| **`POST /teacher-assignments/:id/reactivate`** | Allowed | Allowed | Allowed | Allowed (Only for authorized campus arm) | **Denied (403)** | **Denied (403)** |
| **`DELETE /teacher-assignments/:id`** | **PROHIBITED (405)** | **PROHIBITED (405)** | **PROHIBITED (405)** | **PROHIBITED (405)** | **PROHIBITED (405)** | **PROHIBITED (405)** |

---

## 4. Concurrency-Safe Overlap Strategy & Proof (Task 2)

### 4.1 The Concurrency Race Condition Challenge
Under PostgreSQL standard `READ COMMITTED` isolation, concurrent transactions executing sequential `SELECT` checks before `INSERT` are vulnerable to phantom read race conditions. Because class-wide assignments (`classArmId IS NULL`) and arm-specific assignments (`classArmId IS NOT NULL`) possess different composite key shapes, single composite unique indexes cannot natively enforce cross-shape mutual exclusion.

### 4.2 Concrete Mutex Coordination Strategy

```mermaid
sequenceDiagram
    autonumber
    actor Request 1 (Class-Wide)
    actor Request 2 (Arm-Specific)
    participant PG as PostgreSQL Database (Interactive Transaction)

    Request 1->>PG: BEGIN TRANSACTION
    Request 2->>PG: BEGIN TRANSACTION
    Request 1->>PG: SELECT id FROM classes WHERE id = :classId FOR UPDATE
    Note over Request 1,PG: Class row exclusive lock ACQUIRED
    Request 2->>PG: SELECT id FROM classes WHERE id = :classId FOR UPDATE
    Note over Request 2,PG: BLOCKED waiting for Class lock
    Request 1->>PG: Post-Lock Conflict Check: Any active arm assignments for (class, subject, year)?
    PG-->>Request 1: 0 rows found
    Request 1->>PG: INSERT INTO teacher_subject_assignments (classArmId = NULL, status = ACTIVE)
    Request 1->>PG: COMMIT TRANSACTION
    Note over Request 1,PG: Class lock RELEASED
    Note over Request 2,PG: Request 2 unblocks & ACQUIRES Class lock
    Request 2->>PG: Post-Lock Conflict Check: Any active class-wide assignment for (class, subject, year)?
    PG-->>Request 2: 1 row found (Conflicting class-wide assignment committed!)
    Request 2->>PG: ROLLBACK TRANSACTION
    Note over Request 2,PG: Request 2 cleanly aborts with HTTP 409 Conflict
```

#### Protocol Specifications:
1. **Stable Serialization Point:**
   Every assignment mutation targeting a class acquires an exclusive row lock on the parent `Class` row:
   ```sql
   SELECT "id" FROM "classes" 
   WHERE "id" = :classId AND "tenantId" = :tenantId AND "schoolId" = :schoolId 
   FOR UPDATE;
   ```
   *Proof of existence:* Every supported assignment references a mandatory `classId`. The parent `Class` row is verified to exist prior to locking. All conflicting operations (class-wide and arm-specific) serialize on this identical row.
2. **Strict Transaction Boundary:**
   Lock acquisition, bidirectional conflict recheck, primary-teacher verification, and the subsequent write/update occur inside a single `db.$transaction(async (tx) => { ... })`. No conflict reads are performed outside the transaction boundary.
3. **Complete Mutation Coverage:**
   The protocol governs:
   - Creation (`POST /teacher-assignments`)
   - Reactivation (`POST /teacher-assignments/:id/reactivate`)
   - Role updates (`PATCH /teacher-assignments/:id` where role changes to `PRIMARY`)
   - Arm reassignment (`PATCH /teacher-assignments/:id` where arm changes)
   - Status changes (`POST /teacher-assignments/:id/deactivate`)
   *Relational Immutability:* To eliminate cross-class multi-lock acquisition, `classId`, `subjectId`, and `academicYearId` are **immutable** on existing assignments. To change a class, subject, or academic session, the existing record must be deactivated and a new assignment created.
4. **Deadlock Analysis & Boundary Scope:**
   - *Application-Level Locks:* Because `classId` is immutable, each teacher assignment mutation acquires at most **ONE** application-level row lock (`Class FOR UPDATE`). When every transaction acquires $\le 1$ application lock, application-level deadlocks are mathematically impossible.
   - *PostgreSQL Foreign Key Locks (`FOR KEY SHARE`):* In PostgreSQL, inserting into `teacher_subject_assignments` internally places `FOR KEY SHARE` locks on referenced rows (`staff_profiles`, `subjects`, `academic_years`, `class_arms`). To prevent theoretical lock-inversion deadlocks between teaching assignment mutations and concurrent HR staff updates or academic term changes, the service must execute assignment mutations promptly without interleaving external service calls.
5. **Post-Lock Bidirectional Conflict Re-check:**
   - *If creating class-wide (`classArmId == null`):*
     ```sql
     SELECT COUNT(*) FROM "teacher_subject_assignments"
     WHERE "tenantId" = :tenantId AND "schoolId" = :schoolId 
       AND "academicYearId" = :academicYearId AND "classId" = :classId 
       AND "subjectId" = :subjectId AND "classArmId" IS NOT NULL 
       AND "status" = 'ACTIVE';
     ```
     If `count > 0`, throw `ConflictException(409)`: `"Cannot create class-wide assignment: active arm-specific assignments already exist for this subject."`
   - *If creating arm-specific (`classArmId != null`):*
     ```sql
     SELECT COUNT(*) FROM "teacher_subject_assignments"
     WHERE "tenantId" = :tenantId AND "schoolId" = :schoolId 
       AND "academicYearId" = :academicYearId AND "classId" = :classId 
       AND "subjectId" = :subjectId AND "classArmId" IS NULL 
       AND "status" = 'ACTIVE';
     ```
     If `count > 0`, throw `ConflictException(409)`: `"Cannot create arm-specific assignment: an active class-wide assignment already covers this subject."`
6. **Database Backstop (Four Partial Unique Indexes):**
   Physical indexes enforce exact duplicate and primary teacher rules at the storage engine level:
   - `idx_active_teacher_arm_assignment`: unique `("tenantId", "schoolId", "academicYearId", "staffProfileId", "subjectId", "classId", "classArmId")` WHERE `"status" = 'ACTIVE' AND "classArmId" IS NOT NULL`.
   - `idx_active_teacher_class_wide_assignment`: unique `("tenantId", "schoolId", "academicYearId", "staffProfileId", "subjectId", "classId")` WHERE `"status" = 'ACTIVE' AND "classArmId" IS NULL`.
   - `idx_active_primary_arm`: unique `("tenantId", "schoolId", "academicYearId", "subjectId", "classId", "classArmId")` WHERE `"status" = 'ACTIVE' AND "role" = 'PRIMARY' AND "classArmId" IS NOT NULL`.
   - `idx_active_primary_class_wide`: unique `("tenantId", "schoolId", "academicYearId", "subjectId", "classId")` WHERE `"status" = 'ACTIVE' AND "role" = 'PRIMARY' AND "classArmId" IS NULL`.
7. **Consistent Error Translation:**
   Prisma `P2002` violations and application conflict conditions map cleanly to `ConflictException` (HTTP 409). Invalid parent foreign keys return HTTP 400 or 404. Generic HTTP 500 errors are eliminated.

### 4.3 Deterministic Concurrency Test Plan with Test Barrier
To verify concurrency deterministically without relying on event-loop timing:
1. **Barrier Synchronization Mechanics:** In automated integration tests, two concurrent client routines are synchronized via a deterministic latch:
   - Client 1 begins transaction, acquires `Class` lock, and pauses at a test barrier (e.g. an asynchronous latch promise or controlled test delay).
   - Client 2 begins transaction and issues `SELECT ... FOR UPDATE` on the same `Class`. Client 2 is verified to enter PostgreSQL lock wait state (`pg_stat_activity` wait_event_type = 'Lock').
   - The barrier releases Client 1 to insert and commit.
   - Client 2 unblocks, re-queries inside its post-lock check, detects the committed conflict, and aborts with `HTTP 409 Conflict`.
2. **Mandatory Race Test Cases:**
   - **Race 1 (Class-Wide vs. Arm-Specific):** Client 1 class-wide vs. Client 2 arm $\rightarrow$ exactly one `201`, exactly one `409`.
   - **Race 2 (Arm-Specific vs. Class-Wide):** Client 1 arm vs. Client 2 class-wide $\rightarrow$ exactly one `201`, exactly one `409`.
   - **Race 3 (Simultaneous Reactivations):** Client 1 reactivates arm vs. Client 2 creates class-wide $\rightarrow$ exactly one `200/201`, exactly one `409`.
   - **Race 4 (Simultaneous Primary Promotion):** Two co-teachers promoted to `PRIMARY` simultaneously $\rightarrow$ exactly one `200`, exactly one `409`.

---

## 5. Campus Semantics & Lifecycle Determinism (Task 3)

The following table details the deterministic treatment for all campus scenarios:

| Scenario | Authoritative Contract Behavior | Error / Lifecycle Outcome | Classification |
| :--- | :--- | :--- | :--- |
| **Arm has an explicit campus (`classArm.campusId != null`)** | Server verifies teacher allocation against `classArm.campusId` (`staffProfile.primaryCampusId === arm.campusId || staffProfile.campusAllocations.some(ca => ca.campusId === arm.campusId)`). | If mismatch: `HTTP 400 Bad Request ("Assigned teacher is not allocated to the campus where this class arm is located.")` | **Owner Approved (Decision C)** |
| **Arm has no explicit campus (`classArm.campusId == null`)** | • In single-campus school (verified via `count(active campuses) === 1`): Arm implicitly belongs to school's only campus. Validate teacher primary campus.<br>• In multi-campus school (`count(active campuses) > 1`): Fail closed; physical location is indeterminate. Never infer from user or teacher. | In multi-campus school: `HTTP 400 Bad Request ("Class arm lacks campus assignment in a multi-campus school. Configure campus on class arm before assigning teacher.")` | **Technical Rule (Fail-Closed)** |
| **Class has arms across multiple campuses** | **Decision B:** Class-wide assignments are strictly prohibited. All assignments must be arm-specific. | If `classArmId == null`: `HTTP 400 Bad Request ("Class has arms stationed across multiple campuses. Assignments must be arm-specific rather than class-wide.")` | **Owner Approved (Decision B)** |
| **Class has arms but campus coverage is incomplete** | Fail closed: If any arm lacks a campus in a multi-campus school, class-wide assignment is rejected and unassigned arms cannot receive teachers. | `HTTP 400 Bad Request ("Class arm campus coverage is incomplete.")` | **Technical Rule (Fail-Closed)** |
| **Class has no arms (`class.arms.length == 0`)** | • In single-campus school: Class-wide assignment allowed and anchored to single campus.<br>• In multi-campus school: Unpartitioned class has no physical campus anchor; class-wide assignment is blocked until an arm with campus is defined. | In multi-campus school: `HTTP 400 Bad Request ("Cannot assign teacher to unpartitioned class in multi-campus school. Define class arms with campuses first.")` | **Technical Rule (Fail-Closed)** |
| **Campus-restricted administrator (`access.campusId != null`)** | • Can ONLY manage assignments for arms stationed at `access.campusId`.<br>• Strictly prohibited from creating class-wide assignments in multi-campus schools. | • Arm mismatch: `HTTP 403 Forbidden ("Cannot manage teaching assignments outside your authorized campus.")`<br>• Class-wide attempt: `HTTP 403 Forbidden ("Campus-restricted administrators cannot create class-wide assignments.")` | **Verified v2 Behavior** |
| **Teacher allocation changes in Step 5C HR** | Existing assignments are NOT deleted (audit integrity). UI renders an amber warning badge (`Campus Allocation Mismatch`). In Step 5D.4, the assignment becomes **ineligible for new timetable slot allocation** until resolved. | **Resolution Workflow:** Administrator must either (a) deactivate assignment in 5D.2 and reassign to an allocated teacher, or (b) allocate teacher to the campus in Step 5C HR. | **Technical Rule (Non-Destructive & Blocked Scheduling)** |
| **Arm is reassigned to another campus in Step 4** | Existing assignments remain intact in database. UI flags assignment with `Campus Mismatch`. Downstream timetable scheduling is blocked for that assignment. | **Resolution Workflow:** Administrator must reassign eligible staff or adjust arm allocation before timetable scheduling can proceed. | **Technical Rule (Non-Destructive & Blocked Scheduling)** |

---

## 6. Role Semantics & Lifecycle Reconciliation (Task 4)

### 6.1 Role Definitions
- **`PRIMARY`:** The lead educator with statutory and pedagogical accountability for syllabus delivery and report card grading. Single active primary teacher per cohort.
- **`CO_TEACHER`:** Qualified peer teacher sharing instruction (e.g. lab practicals, split syllabus). Multiple permitted.
- **`ASSISTANT`:** Auxiliary support (e.g. teaching assistant, trainee, lab technician). Multiple permitted.

### 6.2 Relational Invariants
1. **Single Role per Teacher per Cohort:** A teacher cannot hold multiple active assignments for the same arm or class-wide cohort. The partial unique index `idx_active_teacher_arm_assignment` enforces unique active `(tenantId, schoolId, academicYearId, staffProfileId, subjectId, classId, classArmId)` across all roles.
2. **Reactivation Collision Protection:** Reactivating an inactive assignment (`POST /:id/reactivate`) re-runs all conflict checks inside the parent `Class` row lock. If another teacher has taken the primary slot or a class-wide assignment has been created, reactivation is rejected with `HTTP 409 Conflict`.
3. **Role Updates (`PATCH`):** Promoting a co-teacher to `PRIMARY` runs inside the parent `Class` row lock and verifies no existing active primary teacher exists.
4. **Physical Deletion Absolute Prohibition:** Physical deletion (`DELETE FROM teacher_subject_assignments`) is strictly prohibited. `DELETE /api/v1/teacher-assignments/:id` returns `HTTP 405 Method Not Allowed`.
5. **Academic Year Selection:** `academicYearId` is a **mandatory, explicit parameter** on assignment creation. Queries default to `isCurrent = true` and return `HTTP 400 Bad Request` if no current year exists.

### 6.3 Proposed Additive Prisma Schema Extension

```prisma
// -------------------------------------------------------------
// TEACHER SUBJECT ASSIGNMENTS (Step 5D.2)
// -------------------------------------------------------------

enum AssignmentRole {
  PRIMARY
  CO_TEACHER
  ASSISTANT
}

enum AssignmentStatus {
  ACTIVE
  INACTIVE
}

model TeacherSubjectAssignment {
  id              String           @id @default(uuid())
  tenantId        String
  schoolId        String
  academicYearId  String
  staffProfileId  String
  subjectId       String
  classId         String
  classArmId      String?
  role            AssignmentRole   @default(PRIMARY)
  status          AssignmentStatus @default(ACTIVE)
  notes           String?
  createdAt       DateTime         @default(now())
  updatedAt       DateTime         @updatedAt

  tenant          Tenant           @relation(fields: [tenantId], references: [id], onDelete: Cascade)
  school          School           @relation(fields: [tenantId, schoolId], references: [tenantId], id], onDelete: Cascade)
  academicYear    AcademicYear     @relation(fields: [tenantId, schoolId, academicYearId], references: [tenantId, schoolId, id], onDelete: Restrict)
  staffProfile    StaffProfile     @relation(fields: [tenantId, schoolId, staffProfileId], references: [tenantId, schoolId, id], onDelete: Restrict)
  subject         Subject          @relation(fields: [tenantId, schoolId, subjectId], references: [tenantId, schoolId, id], onDelete: Restrict)
  class           Class            @relation(fields: [tenantId, schoolId, classId], references: [tenantId, schoolId, id], onDelete: Restrict)
  classArm        ClassArm?        @relation(fields: [tenantId, schoolId, classArmId], references: [tenantId, schoolId, id], onDelete: Restrict)

  @@unique([tenantId, schoolId, id])
  @@index([tenantId])
  @@index([schoolId])
  @@index([academicYearId])
  @@index([staffProfileId])
  @@index([subjectId])
  @@index([classId])
  @@index([classArmId])
  @@index([status])
  @@index([tenantId, schoolId, academicYearId, staffProfileId])
  @@index([tenantId, schoolId, academicYearId, subjectId, classId])
  @@map("teacher_subject_assignments")
}
```

---

## 7. Proposed API & Frontend Specification

### 7.1 REST Endpoints
Base Path: `/api/v1/teacher-assignments` | Guard: `JwtAuthGuard`

- `GET /api/v1/teacher-assignments` — List assignments with filtering (session, subject, class, arm, teacher, role, status, page, limit).
- `GET /api/v1/teacher-assignments/my-assignments` — Read-only teacher self-service view returning records where `staffProfile.userId === caller.id`.
- `GET /api/v1/teacher-assignments/:id` — Fetch single assignment details with relational metadata.
- `POST /api/v1/teacher-assignments` — Create new assignment (enforcing parent `Class` row lock, campus allocation matching, and mutual exclusion).
- `PATCH /api/v1/teacher-assignments/:id` — Update role or notes (under parent `Class` row lock).
- `POST /api/v1/teacher-assignments/:id/deactivate` — Soft deactivation (`status = INACTIVE`).
- `POST /api/v1/teacher-assignments/:id/reactivate` — Reactivate assignment with collision re-check.
- `DELETE /api/v1/teacher-assignments/:id` — **HTTP 405 Method Not Allowed.**

### 7.2 Data Transfer Objects (DTOs)

```typescript
export class CreateTeacherAssignmentDto {
  @IsUUID()
  @IsNotEmpty()
  academicYearId: string; // Mandatory explicit parameter

  @IsUUID()
  @IsNotEmpty()
  staffProfileId: string;

  @IsUUID()
  @IsNotEmpty()
  subjectId: string;

  @IsUUID()
  @IsNotEmpty()
  classId: string;

  @IsUUID()
  @IsOptional()
  classArmId?: string; // Null indicates class-wide

  @IsEnum(AssignmentRole)
  @IsOptional()
  role?: AssignmentRole = AssignmentRole.PRIMARY;

  @IsString()
  @MaxLength(500)
  @IsOptional()
  notes?: string;
}

export class UpdateTeacherAssignmentDto {
  @IsEnum(AssignmentRole)
  @IsOptional()
  role?: AssignmentRole;

  @IsString()
  @MaxLength(500)
  @IsOptional()
  notes?: string;
}
```

### 7.3 Frontend UI Specification (`/dashboard/teacher-assignments`)
Adheres strictly to the SchoolOS v2 UI standard established in Step 5C.3 and Step 5D.1:
1. **Stationary Controls:** Pinned header, school selector, session selector, status tabs (`All`, `Active`, `Inactive`), search input, and filter dropdowns.
2. **Sticky Table Header:** Table header remains 100% opaque and pinned during vertical data scrolling.
3. **Lockstep Horizontal Scrolling:** Column headers and table cells scroll horizontally in synchronized lockstep without misalignment.
4. **View Mode Switching:** Toggle between `[Table]` (dense desktop view), `[Cards]` (visual cards with teacher avatars and class badges), and `[Auto]` (responsive).
5. **Mobile Responsiveness (320px–430px):** Single-column stacked cards with zero horizontal document overflow.
6. **Theme Token Compatibility:** High contrast and complete opacity matching active theme tokens (`#0A192F` dark, `#FFFFFF` light).

---

## 8. Concrete Acceptance Criteria & Test Matrix

### 8.1 Automated Test Matrix

| Suite | Category | Scope & Key Test Assertions |
| :--- | :--- | :--- |
| `packages/database` | Database Integrity | 1. Foreign keys reject cross-tenant/cross-school entity bindings.<br>2. Partial unique index rejects duplicate active arm assignments.<br>3. Partial unique index rejects duplicate active class-wide assignments.<br>4. Partial unique index rejects multiple primary teachers for same arm or class-wide.<br>5. Inactive records do not block subsequent re-assignment.<br>6. Deleting active `Subject`, `Class`, or `StaffProfile` is blocked by `ON DELETE RESTRICT`. |
| `apps/api` | API Integration & Concurrency | 1. `POST` creates valid assignment with HTTP 201.<br>2. Missing required fields (`academicYearId`) or invalid UUIDs return HTTP 400.<br>3. Referenced entity belonging to another school returns HTTP 404/400.<br>4. Arm not belonging to specified class returns HTTP 400.<br>5. Teacher not allocated to arm's campus returns HTTP 400.<br>6. Class-wide assignment on class with multi-campus arms returns HTTP 400.<br>7. Class-wide creation when active arm assignments exist returns HTTP 409.<br>8. Arm creation when active class-wide assignment exists returns HTTP 409.<br>9. Parallel race condition test with coordination barrier proves exactly one succeeds (201) and the other fails with 409.<br>10. Assigning archived subject returns HTTP 400.<br>11. Assigning inactive/non-teaching staff returns HTTP 400.<br>12. `TEACHER` role calling administrative endpoints returns HTTP 403.<br>13. `TEACHER` role calling `/my-assignments` returns only their records (HTTP 200).<br>14. `DELETE` returns HTTP 405 Method Not Allowed. |
| Monorepo Build | Production Build | Turbopack compilation succeeds with 0 TypeScript errors. |

### 8.2 Manual Browser Acceptance Checklist (Owner Review at `http://localhost:3002/dashboard/teacher-assignments`)
- [x] 1. **Page Controls Stationary:** PASS — Controls remain fixed at top while scrolling assignment records.
- [x] 2. **Assignment Creation Flow:** PASS — Modal opens, populates active teachers, subjects, classes, and arms; submits cleanly.
- [x] 3. **Primary Teacher Exclusivity:** PASS — Creating second primary teacher for same cohort triggers clear conflict feedback.
- [x] 4. **Mutual Exclusion Feedback:** PASS — Attempting to assign arm teacher when class-wide exists displays descriptive HTTP 409 message.
- [x] 5. **Class-Arm Hierarchy:** PASS — Selecting class dynamically filters available arms to that class.
- [x] 6. **Campus Boundary Feedback:** PASS — Attempting to assign a teacher to an arm at a campus they do not belong to shows clear error.
- [x] 7. **Soft Deactivation & Reactivation:** PASS — Deactivating assignment marks it inactive; reactivating restores it; zero delete options exist.
- [ ] 8. **Teacher Self-Service View:** NOT TESTED — Blocked by absence of Teacher Portal and teacher login provisioning workflow. Explicitly deferred to future Teacher Portal phase; does not constitute a defect in Step 5D.2 assignment management.
- [x] 9. **Mobile Viewport (320px–430px):** PASS — Responsive cards display cleanly with zero page-level horizontal overflow.
- [x] 10. **Theme Switching:** PASS — Dark and light modes render cleanly with opaque sticky headers.

---

## 9. Tabulated Decision Matrix & Implementation Readiness Gate

The following table summarizes all design items, confirming their authoritative resolution:

| # | Item / Decision | Available Evidence | Final Settled Policy | Classification | Owner Status |
| :---: | :--- | :--- | :--- | :--- | :--- | :---: |
| **1** | **Decision A: Assignment Overlap** | Educational cohort structure. | Class-wide and arm assignments mutually exclusive in both directions for same subject/session across all roles. | **Owner Approved — Settled** | **APPROVED (2026-10-20)** |
| **2** | **Decision B: Multi-Campus Classes** | Multi-campus physical facilities. | Prohibit class-wide assignments if class arms span multiple campuses; mandate arm assignments. | **Owner Approved — Settled** | **APPROVED (2026-10-20)** |
| **3** | **Decision C: Teacher Campus Eligibility** | `StaffProfile.primaryCampusId` & `StaffCampusAllocation`. | Teacher MUST be allocated to the target arm's campus to be eligible for assignment. | **Owner Approved — Settled** | **APPROVED (2026-10-20)** |
| **4** | **Decision D: Workload Field Deferral** | Roadmap separation (5D.3 & 5D.4). | Defer `periodsPerWeek` to Step 5D.3/5D.4; omit from 5D.2 assignment model. | **Owner Approved — Settled** | **APPROVED (2026-10-20)** |
| **5** | **Concurrency Strategy** | PostgreSQL Read Committed isolation analysis. | Parent-row mutex lock (`SELECT ... FROM classes FOR UPDATE`) + 4 partial unique indexes + P2002 mapping. | **Technical Strategy — Settled** | **REQUIRED & SETTLED** |
| **6** | **Physical Deletion Prohibition** | Enforced across Subjects, Staff, Students; audit requirement. | Strictly prohibit physical deletion; soft-deactivation (`ACTIVE`/`INACTIVE`); HTTP 405 on `DELETE`. | **Verified v2 Behavior** | **SETTLED** |
| **7** | **Effective Authorization Structure** | Verified in `StaffService` and `SubjectService`. | Role-code checks (`SUPER_ADMIN`, `TENANT_ADMIN`, `SCHOOL_ADMIN`), `UserSchoolAccess`, campus restriction. | **Verified v2 Behavior** | **SETTLED** |
| **8** | **Academic Year Scoping** | `AcademicYear` model exists with `isCurrent`. | Explicit mandatory `academicYearId` on creation; list queries default to current year with validation. | **Verified v2 Behavior** | **SETTLED** |

---

## 10. Implementation Status & Automated Verification Evidence

> [!TIP]
> **PHASE STATUS:** **IMPLEMENTED, CONCURRENCY-HARDENED & ACCEPTANCE-RECONCILED (FORMAL ACCEPTANCE CHECKPOINT — 21 OCTOBER 2026)**  
> Step 5D.2 implementation is complete and verified across all technical tiers. Concurrency-safe parent `Class` row mutex locking has been hardened with a deterministic asynchronous barrier verifying real PostgreSQL lock contention in `pg_locks` and `pg_stat_activity`. Owner manual browser acceptance has been reconciled: 9 of 10 checks passed, with teacher self-service view recorded as NOT TESTED and deferred to the future Teacher Portal phase (not a defect in Step 5D.2).
>
> **Acceptance Gate:** Step 5D.2 is formally complete and locked. Step 5D.3 (Class Curriculum and Subject Offerings) remains strictly blocked until separate owner authorization.

### 10.1 Automated Verification Results Ledger

| Test Suite / Tier | Scope | Total Tests | Pass Count | Failure Count | Verified Database / Target |
| :--- | :--- | :---: | :---: | :---: | :--- |
| **Database Storage Constraints** | `packages/database/test` (all 7 suites) | **69** | **69** | **0** | `schoolos_v2_test` |
| **API E2E & Deterministic Concurrency Races** | `apps/api/test/teacher-assignments.e2e.test.js` | **32** | **32** | **0** | `schoolos_v2_test` (Port 3005) |
| **Web Frontend Unit Tests** | `apps/web/test` (all 4 suites) | **40** | **40** | **0** | Node.js Test Runner |
| **Monorepo Web Production Build** | Next.js Turbopack Bundle (`npm run build`) | **11 routes** | **11** | **0** | `/dashboard/teacher-assignments` compiled cleanly |

### 10.2 Deterministic Concurrency Race-Condition Verification Evidence
The 4 deterministic concurrency race tests in `apps/api/test/teacher-assignments.e2e.test.js` use an asynchronous barrier with an independent holder connection (`prismaHolder`) and the active HTTP API server. The test monitor queries PostgreSQL system catalogs to prove lock serialization before releasing the holder transaction:
- **Lock Contention Verification:** Queries `pg_locks` (`granted = false`) joined with `pg_stat_activity` (`wait_event_type = 'Lock'`, `query LIKE '%classes%FOR UPDATE%'`).
- **Barrier Protocol:**
  1. Connection 1 acquires the parent `Class` row lock via `FOR UPDATE` and holds it at the barrier.
  2. Connection 2 (competing HTTP API request) calls the mutation endpoint and blocks in PostgreSQL's lock queue.
  3. The test monitor polls `pg_locks` and `pg_stat_activity` to verify actual PostgreSQL lock contention (`granted: false`, `wait_event: 'transactionid'`) before releasing Connection 1.
  4. Connection 1 commits the conflicting assignment and releases the lock.
  5. Connection 2 unblocks, re-evaluates post-lock invariants within its interactive transaction, detects the conflict, and returns `HTTP 409 Conflict`.
  6. Zero deadlocks, zero synthetic sleeps, 5000ms safety timeout.
- **Race Verification Ledger:**
  1. **Race 1 (Deterministic Barrier: Class-Wide vs. Arm-Specific):** Lock contention verified (`granted: false`) $\rightarrow$ arm-specific request unblocks and fails with `409 Conflict`. Exactly one persisted record.
  2. **Race 2 (Deterministic Barrier: Arm-Specific vs. Class-Wide):** Lock contention verified (`granted: false`) $\rightarrow$ class-wide request unblocks and fails with `409 Conflict`. Exactly one persisted record.
  3. **Race 3 (Deterministic Barrier: Reactivation vs. Conflicting Creation):** Lock contention verified (`granted: false`) $\rightarrow$ reactivation request unblocks and fails with `409 Conflict`. Exactly one active record.
  4. **Race 4 (Deterministic Barrier: Concurrent PRIMARY Role Promotion):** Lock contention verified (`granted: false`) $\rightarrow$ second promotion unblocks and fails with `409 Conflict`. Exactly one active primary teacher in database.
  5. **No HTTP 500 errors:** All conflict scenarios yielded clean `HTTP 409 Conflict` exceptions.

### 10.3 Owner Manual Browser Acceptance Ledger (Reconciled 21 October 2026)
The owner completed manual browser verification at `http://localhost:3002/dashboard/teacher-assignments`:
- [x] 1. **Page Load & Stationary Controls:** PASS — Navigated to `/dashboard/teacher-assignments`. Header, school selector, session selector, search input, status tabs, and "+ Assign Teacher" button render cleanly.
- [x] 2. **Assignment Creation (Arm-Specific):** PASS — Opened "+ Assign Teacher" modal. Selected active session, subject, class, arm, and eligible teacher. Assignment submitted successfully and appeared in table.
- [x] 3. **Assignment Creation (Class-Wide):** PASS — Created class-wide assignment on class whose arms share a single campus. Assignment submitted successfully and appeared in table.
- [x] 4. **Mutual Exclusion Conflict:** PASS — Attempted to create arm-specific assignment on class with active class-wide assignment (and vice versa). Clean `HTTP 409 Conflict` feedback displayed.
- [x] 5. **Single Primary Teacher Invariant:** PASS — Attempted to assign second `PRIMARY` teacher to same cohort. Clean `HTTP 409 Conflict` error dialog displayed.
- [x] 6. **Multiple Co-Teachers / Assistants:** PASS — Assigned `CO_TEACHER` and `ASSISTANT` to same cohort. Both succeeded with appropriate badges (Teal for Co-Teacher, Indigo for Assistant, Gold for Primary).
- [x] 7. **Role Update & Promotion:** PASS — Edited assignment and promoted to `PRIMARY`. Update succeeded when no primary existed; was rejected when primary already existed.
- [x] 8. **Soft Deactivation & Reactivation:** PASS — Deactivated assignment (status changed to Inactive). Reactivated it and confirmed status returned to Active.
- [x] 9. **Campus Mismatch Warning Badge:** PASS — Amber `Campus Mismatch` badge appeared with explanatory tooltip on assignments with modified teacher campus allocations.
- [x] 10. **Sticky Header & Responsive Layout:** PASS — Table column headers remain pinned and 100% opaque when scrolling vertically. Verified clean layout and zero horizontal overflow on mobile viewports.
- [ ] **Teacher Self-Service View:** NOT TESTED — Blocked by absence of Teacher Portal and teacher login provisioning workflow. Explicitly deferred to future Teacher Portal phase; does not constitute a defect in Step 5D.2 assignment management.

### 10.4 Canonical Roadmap Reconciliation & Next Position
- **Step 5D.1:** Subject Catalog and Department Association — complete.
- **Step 5D.2:** Teacher Subject Assignments and Class-Arm Linkage — complete and acceptance-reconciled, with Teacher self-service explicitly not tested.
- **Step 5D.3:** Class Curriculum and Subject Offerings — next phase, awaiting separate explicit authorization.
- **Step 5D.4:** Timetable Scheduling and Allocation Grid — later phase, not authorized.
- **Next Authorized Roadmap Position:** **Step 5D.3 — Class Curriculum and Subject Offerings**.
- **Hard Authorization Gate:** Step 5D.3 remains strictly blocked pending separate explicit owner authorization.

---

## 11. Reusable Execution Protocol for Every Future SchoolOS Phase (Part V)

This protocol governs how future phase instructions must be handled across SchoolOS v2. It is permanently recorded here and summarized in [`CURRENT_MASTER_EXECUTION_PLAN.md:Section 3`](file:///C:/Users/gbemi/OneDrive/Desktop/schoolOS-v2/CURRENT_MASTER_EXECUTION_PLAN.md#3-sub-phase-gating--completion-protocol).

### Stage 1 — Consolidated Phase-Readiness Review
Before any implementation begins, the agent must:
1. Verify workspace, branch, HEAD, worktree status, recent commits, and remote configuration.
2. Read the canonical execution plan and current phase contract.
3. Inspect relevant existing source, schema, migrations, authorization, tests, UI, and documentation as read-only evidence.
4. Identify intended behavior and boundaries of the phase.
5. Reconcile legacy parity requirements where explicitly in scope (behavioral reference only; do not copy/repair legacy code).
6. Identify dependencies, prior accepted phases, known gaps, and future-phase concerns.
7. Check tenant/school/campus isolation, role authorization, data integrity, concurrency, lifecycle, and audit implications.
8. Check API contracts, frontend flows, accessibility, responsive behavior, and theme tokens.
9. Identify required tests and the correct isolated test strategy without touching protected databases.
10. Check deployment, migration, rollback, and Git checkpoint requirements.
11. Resolve uncertainties through repository evidence whenever possible.
12. Group unresolved matters into one consolidated owner-decision list, rather than asking fragmented questions.

### Stage 2 — Decision Classification
Every material issue must be classified into one of:
- **Verified existing behavior:** Grounded in current code/schema.
- **Already approved owner decision:** Settled by explicit owner approval.
- **Technical implementation choice:** Safely determined by following established v2 conventions.
- **Proposed recommendation:** Architectural option requiring owner approval.
- **Genuine blocker:** Critical domain policy requiring a specific owner decision.
- **Out of scope:** Deferred to later roadmap phases.

### Stage 3 — Phase Contract and Authorization Gate
Produce one consolidated phase contract containing: objectives and boundaries, acceptance criteria, architecture and security constraints, schema/migration requirements, API/UI requirements, test matrices, manual acceptance checklists, and exact authorization status.
*Hard Gate:* Do not start implementation if the owner requested design-only work, if a required decision remains unresolved, or if safety boundaries are unclear.

### Stage 4 — Implementation Only After Explicit Authorization
When implementation is separately authorized:
- Execute approved scope without expanding it.
- Follow existing architecture and coding conventions.
- Add tests for positive, negative, authorization, isolation, lifecycle, concurrency, and regression cases.
- Use only the authorized test environment (`schoolos_v2_test`) and verify database identity before any writes.
- Never reset or wipe a database merely to make migrations or tests pass.
- Preserve unrelated work and legacy workspaces/processes.
- Verify migration safety, production build compatibility, and deployment stability.

### Stage 5 — Verification and Acceptance
- Report automated test results separately from manual owner acceptance.
- Provide the owner with one consolidated manual acceptance checklist with explicit steps, expected results, and failure reporting instructions.
- Do not move to a dependent phase until required acceptance and documentation gates are complete.

### Stage 6 — Documentation and Git Checkpoint
At each substantial phase checkpoint, record:
- Phase name and status.
- Scope completed.
- Tests and evidence, including limitations.
- Manual acceptance status.
- Exact commit hash and message.
- Branch and worktree status.
- Push status and remote availability.
- Known limitations and outstanding work.
- Next roadmap position.
*Hard Gate:* Commit after each major implementation phase. Do not claim a push without a configured remote and successful push evidence.

### Stage 7 — Final Report and Next Step
Provide one complete report that answers:
1. What was changed?
2. What was deliberately not changed?
3. What evidence supports the result?
4. Which tests ran and which did not?
5. What risks or blockers remain?
6. What exact commit/checkpoint exists?
7. What does the owner need to do next?
8. What is the next roadmap position?
*Hard Gate:* Do not end with a vague request for more direction when the next action can be determined from the canonical execution plan and phase gates.
