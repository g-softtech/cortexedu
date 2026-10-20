# SchoolOS v2 — Step 5D.2: Teacher Subject Assignments and Class-Arm Linkage — Final Design Contract & Implementation Readiness Gate

**Document Version:** 3.0.0 (Owner Decisions Reconciled)  
**Status:** **DESIGN CONTRACT & IMPLEMENTATION READINESS GATE (OWNER DECISIONS RECONCILED — IMPLEMENTATION AWAITING SEPARATE EXPLICIT AUTHORIZATION)**  
**Creation Date:** 20 October 2026  
**Last Updated:** 20 October 2026  
**Scope Boundary:** Design & Architecture Only — No Implementation Authorized  
**Authoritative Context:** SchoolOS v2 Monorepo (`apps/api`, `apps/web`, `packages/database`)  
**Preceding Milestone:** [Step 5D.1 Subject Catalog & Department Association (Accepted 20 October 2026)](file:///C:/Users/gbemi/OneDrive/Desktop/schoolOS-v2/CURRENT_MASTER_EXECUTION_PLAN.md#step-5d1-verification-ledger-subject-curriculum--department-grouping)

---

## 1. Owner Decision Record (Settled & Approved)

On 20 October 2026, the product owner reviewed the Step 5D.2 design review report and formally approved the four core architectural decisions and the concurrency-safety requirement. 

> [!IMPORTANT]
> **Owner Status:** **Owner Approved — Design Only; Implementation Not Authorized**.  
> The following decisions are fully settled in the design contract. No application code, database migrations, or schema changes are authorized until the owner issues a separate, explicit implementation directive.

### 1.1 Decision A — Class-Wide vs. Arm-Specific Assignment Overlap
- **Decision:** **APPROVED (Mutual Exclusion Policy).**
- **Contract Rule:** Class-wide and arm-specific assignments are **strictly mutually exclusive** for the same subject, class, academic year, and school.
- **Two-Way Enforcement:**
  1. **Class-Wide Pre-emption:** An attempt to create a class-wide assignment (`classArmId = null`) MUST be rejected (`HTTP 409 Conflict`) if any active arm-specific assignment (`classArmId != null`) already exists for that `(tenantId, schoolId, academicYearId, classId, subjectId)`.
  2. **Arm-Specific Pre-emption:** An attempt to create an arm-specific assignment (`classArmId != null`) MUST be rejected (`HTTP 409 Conflict`) if an active class-wide assignment (`classArmId = null`) already exists for that `(tenantId, schoolId, academicYearId, classId, subjectId)`.
- **Role Scope:** Mutual exclusion applies across **all supported roles** (`PRIMARY`, `CO_TEACHER`, `ASSISTANT`). If a class is managed class-wide for a subject, no teacher may hold an arm-level assignment for that subject. If a class is split into arms for a subject, all teaching assignments for that subject must be assigned at the arm level.

### 1.2 Decision B — Multi-Campus Classes
- **Decision:** **APPROVED (Arm-Specific Mandate for Multi-Campus Classes).**
- **Contract Rule:** Where a class has arms distributed across multiple campuses (e.g., Grade 10 Gold at Main Campus, Grade 10 Silver at North Campus), **class-wide assignments are strictly prohibited**.
- **Enforcement:** The service layer detects whether active arms for the target class are stationed across more than one campus. If so, any request with `classArmId = null` is rejected with `HTTP 400 Bad Request ("Class has arms stationed across multiple campuses. Assignments must be arm-specific rather than class-wide.")`.

### 1.3 Decision C — Teacher Campus Allocation Eligibility
- **Decision:** **APPROVED (Mandatory Campus Allocation Matching).**
- **Contract Rule:** For arm-specific assignments, the assigned teacher MUST possess a matching active campus allocation.
- **Enforcement:** The teacher's `StaffProfile` record must satisfy:
  `staffProfile.primaryCampusId === classArm.campusId || staffProfile.campusAllocations.some(ca => ca.campusId === classArm.campusId)`
  If the teacher is not allocated to the arm's campus, the request is rejected with `HTTP 400 Bad Request ("Assigned teacher is not allocated to the campus where this class arm is located.")`.

### 1.4 Decision D — Workload Field Deferral
- **Decision:** **APPROVED (Defer Workload Tracking to Later Phases).**
- **Contract Rule:** The nominal weekly workload field `periodsPerWeek` is **deferred to Step 5D.3 (Class Curriculum Offerings) and Step 5D.4 (Timetable Scheduling Grid)**.
- **Enforcement:** `periodsPerWeek` is entirely omitted from the `TeacherSubjectAssignment` database model and API DTOs in Step 5D.2, eliminating split data ownership between assignment records and future timetable grids.

### 1.5 Concurrency-Safety Condition
- **Decision:** **REQUIRED.**
- **Contract Rule:** The system must implement a database-enforced concurrency strategy ensuring that two simultaneous, conflicting requests (e.g. concurrent class-wide and arm-specific creation) cannot both commit.
- **Specification:** Fully detailed in Section 4 below, featuring parent-row mutex locking (`SELECT ... FROM "classes" WHERE id = :classId FOR UPDATE`), partial unique indexes, and automated concurrency race condition tests.

---

## 2. Scope & Domain Boundaries

### 2.1 Authorized Core Responsibilities of Step 5D.2

Step 5D.2 is strictly focused on administrative assignment and teacher-level visibility of academic teaching duties:
1. **Teacher-to-Subject-Class Mapping:** Associating an active teaching staff member (`StaffProfile`) with a specific catalog subject (`Subject`), academic class (`Class`), and optional/specific class arm (`ClassArm`) for an academic year (`AcademicYear`).
2. **Multi-Tenant Academic Scoping:** Ensuring every assignment is strictly bounded by `tenantId` and `schoolId`, with fail-closed relational integrity preventing cross-school entity leakage.
3. **Role Categorization:** Assigning pedagogical accountability (`PRIMARY`, `CO_TEACHER`, `ASSISTANT`) per assignment.
4. **Lifecycle & Non-Destructive Management:** Supporting `ACTIVE` and `INACTIVE` assignment states, historical audit tracking, and absolute prohibition of physical record deletion.
5. **Administrative UI & Self-Service Teacher Visibility:** Delivering a dedicated administrative management view with stationary controls, sticky headers, and responsive mobile layouts, alongside self-view query capabilities for authenticated teachers.

### 2.2 Strict Domain Boundaries & Conceptual Distinctions

| Dimension | In Step 5D.2 (Teacher Subject Assignments) | NOT in Step 5D.2 (Deferred to Later Roadmap Phases) |
| :--- | :--- | :--- |
| **Organizational vs. Academic** | **Teaching Assignment:** Academic duty linking a teacher to a subject and class/arm for instruction. | **HR Department (`Department`):** Organizational reporting and administrative cost center (governed by Step 5C.1). Department affiliation does NOT automatically create or restrict teaching assignments. |
| **Catalog vs. Offering** | **Subject Record (`Subject`):** Canonical catalog entry (e.g., "Mathematics", "MAT101") from the accepted Step 5D.1 catalog. | **Class Subject Offerings (`ClassSubjectOffering` / `SubjectGroup`):** Formal curriculum tracks, elective rules, and cohort-specific subject offerings (Deferred to **Step 5D.3**). |
| **Assignment vs. Schedule** | **Teaching Duty Contract:** "Mr. Adebayo is assigned as Primary Teacher for Mathematics in Grade 10 Arm A." | **Timetable Grid (`TimetableEntry`):** Day-of-week, period slot, bell schedule, room assignment, and collision grid (Deferred to **Step 5D.4**). |
| **Cohort Scope** | **Class & Optional Class Arm:** A teacher can be assigned to an entire cohort (`classArmId = null`) or to a specific section (`classArmId = "arm-uuid"`). | **Student Group / Individual Tutoring:** Individual student enrollment links (governed by Step 5B) or ad-hoc student sets. |
| **Curriculum Content** | **Subject Metadata:** Name, code, description, and status. | **Lesson Notes & Scheme of Work:** Syllabus tracking, weekly lesson notes, lesson plan approvals, and content delivery (mandatory future roadmap post-5D.2). |

---

## 3. Verified Authorization & Workspace Context Architecture

### 3.1 Verified v2 Authorization Mechanics

An exhaustive code audit of `apps/api/src/modules` (`identity`, `academics`, `staff`, `departments`, `students`, `subjects`) establishes that SchoolOS v2 enforces authorization via **service-level contextual evaluation**:

1. **Authentication:**
   [`JwtAuthGuard`](file:///C:/Users/gbemi/OneDrive/Desktop/schoolOS-v2/apps/api/src/modules/identity/guards/jwt-auth.guard.ts) validates the Bearer token and injects `req.user = { sub: userId, email: string }`.
2. **Context Resolution:**
   The service queries the database for `User` including `tenantMemberships` (with `roleAssignments.role`) and `schoolAccess` (with `school`, `campus`).
3. **Hierarchical Access Evaluation:**
   - **Platform Super Admin:** If `user.platformRole === PlatformRole.SUPER_ADMIN`, access is granted platform-wide across all tenants and schools.
   - **Tenant Admin:** If the user has an active membership in the school's tenant (`m.tenantId === school.tenantId`) with role code `TENANT_ADMIN`, organization-wide access is granted across all schools in that tenant.
   - **School Admin:** Non-tenant admins must have an active `UserSchoolAccess` record for `(tenantId, schoolId)`. The user must also have the `SCHOOL_ADMIN` role code assigned.
     - **Campus Restriction:** If `access.campusId !== null`, the user is **campus-restricted** (`isCampusRestricted = true`, `authorizedCampusId = access.campusId`). Operations on entities outside this campus are forbidden.
   - **Teacher Role:** Users with role code `TEACHER` who lack `SCHOOL_ADMIN`:
     - Are strictly denied from administrative creation, modification, or deactivation of assignments (`403 Forbidden`).
     - Are permitted to view *only their own* assignments via a dedicated self-service query (`GET /my-assignments`), resolving the caller's linked `StaffProfile` record (`where: { userId: user.id, tenantId, schoolId, status: ACTIVE }`).
   - **Other Roles / Guests / Students:** All other callers lack authority and receive `403 Forbidden`.

### 3.2 Operation-to-Permission Matrix

| Operation | `SUPER_ADMIN` | `TENANT_ADMIN` | `SCHOOL_ADMIN` (School-Wide) | `SCHOOL_ADMIN` (Campus-Restricted) | `TEACHER` | Other / Student / Guest |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **`GET /teacher-assignments`** (List All) | Allowed | Allowed | Allowed | Allowed (Auto-filtered to authorized campus) | **Denied (403)** | **Denied (403)** |
| **`GET /teacher-assignments/my-assignments`** | Allowed | Allowed | Allowed | Allowed | **Allowed** (Self only: `staffProfile.userId == req.user.sub`) | **Denied (403)** |
| **`GET /teacher-assignments/:id`** | Allowed | Allowed | Allowed | Allowed (If assignment matches campus) | **Allowed only if assigned** (`staffProfileId == callerProfile.id`) | **Denied (403)** |
| **`POST /teacher-assignments`** (Create) | Allowed | Allowed | Allowed | Allowed (Only for arms/teachers at authorized campus) | **Denied (403)** | **Denied (403)** |
| **`PATCH /teacher-assignments/:id`** (Update) | Allowed | Allowed | Allowed | Allowed (Only if assignment at authorized campus) | **Denied (403)** | **Denied (403)** |
| **`POST /teacher-assignments/:id/deactivate`** | Allowed | Allowed | Allowed | Allowed (Only if assignment at authorized campus) | **Denied (403)** | **Denied (403)** |
| **`POST /teacher-assignments/:id/reactivate`** | Allowed | Allowed | Allowed | Allowed (Only if assignment at authorized campus) | **Denied (403)** | **Denied (403)** |
| **`DELETE /teacher-assignments/:id`** | **PROHIBITED (405)** | **PROHIBITED (405)** | **PROHIBITED (405)** | **PROHIBITED (405)** | **PROHIBITED (405)** | **PROHIBITED (405)** |

### 3.3 Fail-Closed Multi-Tenant Boundary Checks

To guarantee absolute tenant and school isolation without data leakage:
1. **Target School Resolution:** The service resolves `schoolId` and derives `tenantId = school.tenantId`.
2. **Referenced Entity Verification (Composite Foreign Key Scoping):**
   Prior to mutating or creating an assignment, the service executes a single fail-closed verification checking that every referenced record belongs strictly to `(tenantId, schoolId)`:
   - `staffProfile`: `WHERE id = dto.staffProfileId AND tenantId = :tenantId AND schoolId = :schoolId`
   - `subject`: `WHERE id = dto.subjectId AND tenantId = :tenantId AND schoolId = :schoolId`
   - `class`: `WHERE id = dto.classId AND tenantId = :tenantId AND schoolId = :schoolId`
   - `classArm` (if provided): `WHERE id = dto.classArmId AND tenantId = :tenantId AND schoolId = :schoolId AND classId = dto.classId`
   - `academicYear`: `WHERE id = dto.academicYearId AND tenantId = :tenantId AND schoolId = :schoolId`
3. **Information Leakage Prevention:** If any referenced entity is missing or belongs to another tenant/school, the request terminates immediately with `404 Not Found` (for school/resource mismatch) or `400 Bad Request` (for invalid parentage).

---

## 4. Concurrency-Safe Overlap Strategy & Transactional Architecture

### 4.1 The Concurrency Race Condition Problem

In PostgreSQL standard `READ COMMITTED` isolation, sequential validation queries inside a naive transaction are susceptible to phantom read races:
1. Request 1 attempts to create a class-wide assignment (`classArmId = null`) for Class C, Subject S, Year Y. It queries for existing arm assignments and finds 0 rows.
2. Request 2 simultaneously attempts to create an arm-specific assignment (`classArmId = "arm-A"`) for Class C, Subject S, Year Y. It queries for existing class-wide assignments and finds 0 rows.
3. Both requests proceed to `INSERT` and `COMMIT`.
4. Result: Both incompatible rows commit, violating Decision A.

Because class-wide rows (`classArmId IS NULL`) and arm-specific rows (`classArmId IS NOT NULL`) have different key shapes, PostgreSQL partial unique indexes cannot natively bridge the cross-shape mutual exclusion constraint.

### 4.2 Concrete Mutex Coordination Strategy

To guarantee that two conflicting concurrent requests can never both commit, SchoolOS v2 implements **Parent-Row Mutex Locking** on the common `Class` entity within an interactive transaction (`db.$transaction`):

```mermaid
sequenceDiagram
    autonumber
    actor Admin1 as Request 1 (Class-Wide)
    actor Admin2 as Request 2 (Arm-Specific)
    participant DB as PostgreSQL Transaction
    
    Admin1->>DB: BEGIN TRANSACTION
    Admin2->>DB: BEGIN TRANSACTION
    Admin1->>DB: SELECT id FROM classes WHERE id = :classId FOR UPDATE
    Note over Admin1,DB: Class row exclusive lock ACQUIRED
    Admin2->>DB: SELECT id FROM classes WHERE id = :classId FOR UPDATE
    Note over Admin2,DB: BLOCKED waiting for Class lock
    Admin1->>DB: Check: Any active arm assignments for (classId, subjectId, yearId)?
    DB-->>Admin1: 0 rows found (Valid)
    Admin1->>DB: INSERT INTO teacher_subject_assignments (classArmId = NULL)
    Admin1->>DB: COMMIT TRANSACTION
    Note over Admin1,DB: Class lock RELEASED
    Note over Admin2,DB: Request 2 unblocks and ACQUIRES Class lock
    Admin2->>DB: Check: Any active class-wide assignment for (classId, subjectId, yearId)?
    DB-->>Admin2: 1 row found (Conflicting class-wide assignment exists!)
    Admin2->>DB: ROLLBACK TRANSACTION
    Note over Admin2,DB: Aborts cleanly with HTTP 409 Conflict
```

#### Detailed Transaction Steps:
1. **Transaction Boundary:** All assignment mutations execute inside `db.$transaction(async (tx) => { ... })`.
2. **Lock Acquisition:** The transaction immediately acquires an exclusive row lock on the target class:
   ```sql
   SELECT id FROM "classes" 
   WHERE id = :classId AND "tenantId" = :tenantId AND "schoolId" = :schoolId 
   FOR UPDATE;
   ```
   *Rationale:* Every assignment belongs to exactly one `Class`. The `classes` table row serves as the authoritative serialization anchor.
3. **Conflict Re-check (Inside Locked Critical Section):**
   - **If Creating Class-Wide (`classArmId == null`):**
     ```sql
     SELECT COUNT(*) FROM "teacher_subject_assignments"
     WHERE "tenantId" = :tenantId AND "schoolId" = :schoolId 
       AND "academicYearId" = :academicYearId AND "classId" = :classId 
       AND "subjectId" = :subjectId AND "classArmId" IS NOT NULL 
       AND "status" = 'ACTIVE';
     ```
     If `count > 0`, throw `ConflictException(409)`: `"Cannot create class-wide assignment: active arm-specific assignments already exist for this subject."`
   - **If Creating Arm-Specific (`classArmId != null`):**
     ```sql
     SELECT COUNT(*) FROM "teacher_subject_assignments"
     WHERE "tenantId" = :tenantId AND "schoolId" = :schoolId 
       AND "academicYearId" = :academicYearId AND "classId" = :classId 
       AND "subjectId" = :subjectId AND "classArmId" IS NULL 
       AND "status" = 'ACTIVE';
     ```
     If `count > 0`, throw `ConflictException(409)`: `"Cannot create arm-specific assignment: an active class-wide assignment already covers this subject."`
4. **Primary Teacher Invariant Check:**
   If `role === 'PRIMARY'`:
   Verify that no other active `PRIMARY` teacher exists for the specific target cohort (`classArmId` or class-wide). If count > 0, throw `ConflictException(409)`.
5. **Database Partial Unique Indexes as Secondary Safeguard:**
   If an exact duplicate race condition occurs (e.g., two identical arm requests), the database partial unique indexes reject the second insert with error code `P2002`.
6. **Error Mapping:**
   Prisma `P2002` errors and application validation failures are cleanly caught and translated to `ConflictException` (HTTP 409). Unhandled errors and generic 500s are strictly prevented.

### 4.3 Automated Concurrency Test Plan

To formally prove that two conflicting concurrent requests cannot both commit:
- **Test Case 1 (Simultaneous Class-Wide vs. Arm Race):**
  - Execute `Promise.all([createClassWideAssignment(), createArmAssignment()])` targeting the exact same class, subject, and session.
  - **Invariant Assertions:**
    - Exactly ONE request returns `HTTP 201 Created`.
    - Exactly ONE request returns `HTTP 409 Conflict`.
    - Total active records in database for this subject/class equals 1.
    - Zero `HTTP 500 Internal Server Error` responses.
- **Test Case 2 (Simultaneous Multiple Primary Race):**
  - Execute `Promise.all([createPrimaryTeacherA(), createPrimaryTeacherB()])` targeting the exact same class arm.
  - **Invariant Assertions:** Exactly one returns 201; the second returns 409; exactly one primary teacher exists.
- **Test Case 3 (Parallel Hammer Test):**
  - Fire 10 simultaneous requests (1 class-wide and 9 arm-specific).
  - **Invariant Assertion:** The final state contains *either* the 1 class-wide assignment *or* a subset of arm assignments, but NEVER both.

---

## 5. Detailed Campus Semantics & Lifecycle Determinism

### 5.1 Factual Relational Hierarchy in v2
- **`Class`:** School-scoped (`@@unique([tenantId, schoolId, id])`). **`Class` has no `campusId`.**
- **`ClassArm`:** Class-scoped with an **optional `campusId String?`** referencing `Campus`.
- **`StaffProfile`:** Mandatory `primaryCampusId String`.
- **`StaffCampusAllocation`:** Secondary campus allocations for multi-campus teachers.
- **`UserSchoolAccess`:** Optional `campusId String?` for campus-restricted administrators.

### 5.2 Deterministic Campus Rules

| Scenario | Rule & Verification Logic | Error Outcome |
| :--- | :--- | :--- |
| **Arm with explicit campus (`classArm.campusId != null`)** | Assigned teacher MUST hold active allocation (`primaryCampusId == arm.campusId` OR secondary allocation). | If not allocated: `HTTP 400 Bad Request ("Assigned teacher is not allocated to the campus where this class arm is located.")` |
| **Arm without explicit campus (`classArm.campusId == null`)** | • In single-campus school: Arm implicitly belongs to school's only campus. Teacher primary campus verified.<br>• In multi-campus school: Ambiguous physical location. | In multi-campus school: `HTTP 400 Bad Request ("Class arm lacks campus assignment in a multi-campus school. Configure campus on class arm before assigning teacher.")` |
| **Class with no arms (`class.arms.length == 0`)** | • In single-campus school: Class-wide assignment valid and anchored to single campus.<br>• In multi-campus school: Class cohort spans whole school or is unanchored. | In multi-campus school: `HTTP 400 Bad Request ("Cannot create class-wide assignment for unpartitioned class in multi-campus school. Define arms with campuses first.")` |
| **Class whose arms span multiple campuses** | **Decision B:** Class-wide assignments are strictly prohibited. All assignments must be arm-specific. | If `classArmId == null`: `HTTP 400 Bad Request ("Class has arms stationed across multiple campuses. Assignments must be arm-specific rather than class-wide.")` |
| **Campus-restricted administrator (`access.campusId != null`)** | • Can ONLY create/modify assignments for arms stationed at `access.campusId`.<br>• Strictly prohibited from creating class-wide assignments in multi-campus schools. | • Arm mismatch: `HTTP 403 Forbidden ("Cannot manage teaching assignments outside your authorized campus.")`<br>• Class-wide attempt: `HTTP 403 Forbidden ("Campus-restricted administrators cannot create class-wide assignments.")` |
| **Teacher campus allocation changed in Step 5C HR** | Existing assignments are NOT deleted (non-destructive audit integrity). UI renders an amber warning badge (`Campus Allocation Mismatch`). | New assignments or reactivations re-validate eligibility at execution time. |

---

## 6. Role Semantics, Invariants & Database Schema

### 6.1 Role Definitions
- **`PRIMARY`:** The lead educator with statutory and pedagogical accountability for syllabus delivery and report card grading. Single active primary teacher per cohort.
- **`CO_TEACHER`:** Qualified peer teacher sharing instruction (e.g. lab practicals, split syllabus). Multiple permitted.
- **`ASSISTANT`:** Auxiliary support (e.g. teaching assistant, trainee, lab technician). Multiple permitted.

### 6.2 Relational Invariants
1. **Single Role per Teacher per Cohort:** A teacher cannot hold multiple active assignments for the same arm or class-wide cohort. To change roles, administrators use `PATCH /teacher-assignments/:id`.
2. **Reactivation Collision Protection:** Reactivating an inactive assignment (`POST /:id/reactivate`) re-runs all conflict checks inside the parent `Class` row lock. If another teacher has taken the primary slot or a class-wide assignment has been created, reactivation is rejected with `HTTP 409 Conflict`.
3. **Role Updates (`PATCH`):** Promoting a co-teacher to `PRIMARY` runs inside the parent `Class` row lock and verifies no existing active primary teacher exists.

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
  school          School           @relation(fields: [tenantId, schoolId], references: [tenantId, id], onDelete: Cascade)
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

### 6.4 Four Partial Unique Indexes (Physical SQL)

```sql
-- 1. Active Arm-Specific Teacher Uniqueness
CREATE UNIQUE INDEX "idx_active_teacher_arm_assignment"
ON "teacher_subject_assignments" ("tenantId", "schoolId", "academicYearId", "staffProfileId", "subjectId", "classId", "classArmId")
WHERE "status" = 'ACTIVE' AND "classArmId" IS NOT NULL;

-- 2. Active Class-Wide Teacher Uniqueness
CREATE UNIQUE INDEX "idx_active_teacher_class_wide_assignment"
ON "teacher_subject_assignments" ("tenantId", "schoolId", "academicYearId", "staffProfileId", "subjectId", "classId")
WHERE "status" = 'ACTIVE' AND "classArmId" IS NULL;

-- 3. Single Active Primary Teacher per Arm
CREATE UNIQUE INDEX "idx_active_primary_arm"
ON "teacher_subject_assignments" ("tenantId", "schoolId", "academicYearId", "subjectId", "classId", "classArmId")
WHERE "status" = 'ACTIVE' AND "role" = 'PRIMARY' AND "classArmId" IS NOT NULL;

-- 4. Single Active Primary Teacher Class-Wide
CREATE UNIQUE INDEX "idx_active_primary_class_wide"
ON "teacher_subject_assignments" ("tenantId", "schoolId", "academicYearId", "subjectId", "classId")
WHERE "status" = 'ACTIVE' AND "role" = 'PRIMARY' AND "classArmId" IS NULL;
```

---

## 7. Proposed API & Frontend Specification

### 7.1 REST Endpoints

Base Path: `/api/v1/teacher-assignments`  
Guard: `JwtAuthGuard`

- `GET /api/v1/teacher-assignments` — List assignments (filtered by academicYearId, subjectId, classId, classArmId, staffProfileId, role, status, page, limit).
- `GET /api/v1/teacher-assignments/my-assignments` — Self-service query for teachers returning assignments where `staffProfile.userId === caller.id`.
- `GET /api/v1/teacher-assignments/:id` — Fetch assignment details with full relation metadata.
- `POST /api/v1/teacher-assignments` — Create new assignment (enforcing mutex lock, campus eligibility, and mutual exclusion).
- `PATCH /api/v1/teacher-assignments/:id` — Update role or notes (mutex locked).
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
| `apps/api` | API Integration & Concurrency | 1. `POST` creates valid assignment with HTTP 201.<br>2. Missing required fields (`academicYearId`) or invalid UUIDs return HTTP 400.<br>3. Referenced entity belonging to another school returns HTTP 404/400.<br>4. Arm not belonging to specified class returns HTTP 400.<br>5. Teacher not allocated to arm's campus returns HTTP 400.<br>6. Class-wide assignment on class with multi-campus arms returns HTTP 400.<br>7. Class-wide creation when active arm assignments exist returns HTTP 409.<br>8. Arm creation when active class-wide assignment exists returns HTTP 409.<br>9. Parallel race condition (simultaneous class-wide and arm creation) allows exactly one to succeed and returns 409 for the other.<br>10. Assigning archived subject returns HTTP 400.<br>11. Assigning inactive/non-teaching staff returns HTTP 400.<br>12. `TEACHER` role calling administrative endpoints returns HTTP 403.<br>13. `TEACHER` role calling `/my-assignments` returns only their records (HTTP 200).<br>14. `DELETE` returns HTTP 405 Method Not Allowed. |
| `apps/web` | Frontend Unit & Component | 1. Fixed page controls and sticky table header CSS token verification.<br>2. Modal dynamic dropdown population (selecting class filters arm options).<br>3. Conflict error message rendering on HTTP 409.<br>4. View mode toggle (Table / Cards / Auto).<br>5. Mobile viewport (320px–430px) overflow and touch target tests.<br>6. Dark and light theme CSS variable verification. |
| Monorepo Build | Production Build | Turbopack compilation succeeds with 0 TypeScript errors. |

### 8.2 Manual Browser Acceptance Checklist (Owner Review at `http://localhost:3002/dashboard/teacher-assignments`)

- [ ] 1. **Page Controls Stationary:** Controls remain fixed at top while scrolling assignment records.
- [ ] 2. **Assignment Creation Flow:** Modal opens, populates active teachers, subjects, classes, and arms; submits cleanly.
- [ ] 3. **Primary Teacher Exclusivity:** Creating second primary teacher for same cohort triggers clear conflict feedback.
- [ ] 4. **Mutual Exclusion Feedback:** Attempting to assign arm teacher when class-wide exists displays descriptive HTTP 409 message.
- [ ] 5. **Class-Arm Hierarchy:** Selecting class dynamically filters available arms to that class.
- [ ] 6. **Campus Boundary Feedback:** Attempting to assign a teacher to an arm at a campus they do not belong to shows clear error.
- [ ] 7. **Soft Deactivation & Reactivation:** Deactivating assignment marks it inactive; reactivating restores it; zero delete options exist.
- [ ] 8. **Teacher Self-Service View:** Logged-in teacher sees only their assigned subjects/classes without administrative edit buttons.
- [ ] 9. **Mobile Viewport (320px–430px):** Responsive cards display cleanly with zero page-level horizontal overflow.
- [ ] 10. **Theme Switching:** Dark and light modes render cleanly with opaque sticky headers.

---

## 9. Tabulated Decision Matrix & Implementation Readiness Gate

The following table summarizes all design items, confirming their authoritative resolution:

| # | Item / Decision | Available Evidence | Final Settled Policy | Classification | Owner Status |
| :---: | :--- | :--- | :--- | :--- | :---: |
| **1** | **Decision A: Assignment Overlap** | Educational cohort structure. | Class-wide and arm assignments mutually exclusive in both directions for same subject/session across all roles. | **Owner Approved — Settled** | **APPROVED (2026-10-20)** |
| **2** | **Decision B: Multi-Campus Classes** | Multi-campus physical facilities. | Prohibit class-wide assignments if class arms span multiple campuses; mandate arm assignments. | **Owner Approved — Settled** | **APPROVED (2026-10-20)** |
| **3** | **Decision C: Teacher Campus Eligibility** | `StaffProfile.primaryCampusId` & `StaffCampusAllocation`. | Teacher MUST be allocated to the target arm's campus to be eligible for assignment. | **Owner Approved — Settled** | **APPROVED (2026-10-20)** |
| **4** | **Decision D: Workload Field Deferral** | Roadmap separation (5D.3 & 5D.4). | Defer `periodsPerWeek` to Step 5D.3/5D.4; omit from 5D.2 assignment model. | **Owner Approved — Settled** | **APPROVED (2026-10-20)** |
| **5** | **Concurrency Strategy** | PostgreSQL Read Committed isolation analysis. | Parent-row mutex lock (`SELECT ... FROM classes FOR UPDATE`) + 4 partial unique indexes + P2002 mapping. | **Technical Strategy — Settled** | **REQUIRED & SETTLED** |
| **6** | **Physical Deletion Prohibition** | Enforced across Subjects, Staff, Students; audit requirement. | Strictly prohibit physical deletion; soft-deactivation (`ACTIVE`/`INACTIVE`); HTTP 405 on `DELETE`. | **Verified v2 Behavior** | **SETTLED** |
| **7** | **Effective Authorization Structure** | Verified in `StaffService` and `SubjectService`. | Role-code checks (`SUPER_ADMIN`, `TENANT_ADMIN`, `SCHOOL_ADMIN`), `UserSchoolAccess`, campus restriction. | **Verified v2 Behavior** | **SETTLED** |
| **8** | **Academic Year Scoping** | `AcademicYear` model exists with `isCurrent`. | Explicit mandatory `academicYearId` on creation; list queries default to current year with validation. | **Verified v2 Behavior** | **SETTLED** |

---

## 10. Formal Readiness Verdict

> [!TIP]
> **READINESS GATE RESULT: DESIGN COMPLETE & INTERNALLY CONSISTENT — READY FOR IMPLEMENTATION AUTHORIZATION**  
> All four core architectural decisions (Decisions A, B, C, D) have been formally approved by the owner and reconciled into the design contract. The concurrency-safety strategy (parent `Class` row mutex locking + partial unique indexes) is formally documented and verifiable.
>
> **Implementation Guardrail:** Step 5D.2 implementation is **NOT** authorized by this document. Implementation remains strictly unstarted and blocked until the owner issues a separate, explicit implementation authorization directive.
