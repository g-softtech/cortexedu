# SchoolOS v2 — Step 5D.2: Teacher Subject Assignments and Class-Arm Linkage — Final Design Contract & Implementation Readiness Gate

**Document Version:** 2.0.0 (Remediated Design Review)  
**Status:** **DESIGN CONTRACT & IMPLEMENTATION READINESS GATE (REVISED — IMPLEMENTATION BLOCKED AWAITING OWNER DECISIONS)**  
**Creation Date:** 20 October 2026  
**Last Updated:** 20 October 2026  
**Scope Boundary:** Design & Architecture Only — No Implementation Authorized  
**Authoritative Context:** SchoolOS v2 Monorepo (`apps/api`, `apps/web`, `packages/database`)  
**Preceding Milestone:** [Step 5D.1 Subject Catalog & Department Association (Accepted 20 October 2026)](file:///C:/Users/gbemi/OneDrive/Desktop/schoolOS-v2/CURRENT_MASTER_EXECUTION_PLAN.md#step-5d1-verification-ledger-subject-curriculum--department-grouping)

---

## 1. Executive Summary & Purpose

Following the formal owner acceptance of **Step 5D.1 (Subject Catalog and Department Association)** on 20 October 2026, and subsequent architectural review of the preliminary Step 5D.2 proposal, this document establishes the remediated, production-grade architectural and domain design contract for **Step 5D.2: Teacher Subject Assignments and Class-Arm Linkage**.

This contract resolves critical gaps identified during review:
1. **Verified Authorization Matrix:** Replaces assumed blanket permissions with the exact, verified v2 identity checks (`User`, `TenantMembership`, `MemberRoleAssignment.role.code`, `UserSchoolAccess`, and campus restrictions).
2. **PostgreSQL NULL Uniqueness Semantics:** Corrects the database uniqueness model to safely handle nullable `classArmId` and active vs. inactive assignment records using distinct partial unique indexes.
3. **Campus Scope & Teacher Allocation Invariants:** Factually defines relationships among `Class`, `ClassArm`, `Campus`, `StaffProfile`, and `StaffCampusAllocation`, highlighting multi-campus policy choices.
4. **Assignment Roles & Overlap Rules:** Formalizes the semantic boundaries of `PRIMARY`, `CO_TEACHER`, and `ASSISTANT`, defining class-wide versus arm-specific mutual exclusion.
5. **Academic Year & Workload Ownership:** Establishes unambiguous academic year validation and recommends deferring nominal weekly period tracking (`periodsPerWeek`) to avoid split data ownership with future timetable modules.
6. **Explicit Implementation Readiness Gate:** Formally classifies design items and identifies blocking policy decisions that require explicit owner sign-off before implementation can be authorized.

> [!IMPORTANT]
> **Implementation Guardrail:** Step 5D.2 implementation is **NOT** authorized. This document is strictly an architectural blueprint and readiness gate. No application source code, Prisma schema definitions, database records, migrations, or dev processes shall be modified until the owner reviews this document and grants explicit, separate implementation authorization.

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

To prevent architectural drift and scope creep into subsequent roadmap phases, Step 5D.2 enforces the following hard conceptual boundaries:

| Dimension | In Step 5D.2 (Teacher Subject Assignments) | NOT in Step 5D.2 (Deferred to Later Roadmap Phases) |
| :--- | :--- | :--- |
| **Organizational vs. Academic** | **Teaching Assignment:** Academic duty linking a teacher to a subject and class/arm for instruction. | **HR Department (`Department`):** Organizational reporting and administrative cost center (governed by Step 5C.1). A teacher in the "Science Department" can be assigned to teach "Basic Science" in Junior Secondary and "Biology" in Senior Secondary. Department affiliation does NOT automatically create or restrict teaching assignments. |
| **Catalog vs. Offering** | **Subject Record (`Subject`):** Canonical catalog entry (e.g., "Mathematics", "MAT101") from the accepted Step 5D.1 catalog. | **Class Subject Offerings (`ClassSubjectOffering` / `SubjectGroup`):** Formal curriculum tracks, elective rules, and cohort-specific subject offerings (Deferred to **Step 5D.3**). In Step 5D.2, assignments link directly to active `Subject` catalog items. |
| **Assignment vs. Schedule** | **Teaching Duty Contract:** "Mr. Adebayo is assigned as Primary Teacher for Mathematics in Grade 10 Arm A." | **Timetable Grid (`TimetableEntry`):** Day-of-week, period slot, bell schedule, room assignment, and collision grid (Deferred to **Step 5D.4**). Nominal weekly periods (`periodsPerWeek`) are recommended for deferral to Step 5D.3/5D.4. |
| **Cohort Scope** | **Class & Optional Class Arm:** A teacher can be assigned to an entire cohort (`classArmId = null`) or to a specific section (`classArmId = "arm-uuid"`). | **Student Group / Individual Tutoring:** Individual student enrollment links (governed by Step 5B) or ad-hoc student sets. |
| **Curriculum Content** | **Subject Metadata:** Name, code, description, and status. | **Lesson Notes & Scheme of Work:** Syllabus tracking, weekly lesson notes, lesson plan approvals, and content delivery (tracked as mandatory future roadmap requirements post-5D.2). |

---

## 3. Verified Authorization & Workspace Context Architecture

### 3.1 Verified v2 Authorization Mechanics

An exhaustive code audit of `apps/api/src/modules` (`identity`, `academics`, `staff`, `departments`, `students`, `subjects`) reveals that SchoolOS v2 enforces authorization through **service-level contextual evaluation** rather than route-level dynamic RBAC permission tables:

1. **Authentication:**
   `JwtAuthGuard` validates the Bearer token and injects `req.user = { sub: userId, email: string }`.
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

The table below outlines the verified effective authorization rules for all Step 5D.2 operations:

| Operation | `SUPER_ADMIN` | `TENANT_ADMIN` | `SCHOOL_ADMIN` (School-Wide) | `SCHOOL_ADMIN` (Campus-Restricted) | `TEACHER` | Other / Student / Guardian |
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

## 4. Database-Enforced Uniqueness & Concurrency Strategy

### 4.1 PostgreSQL NULL Semantics & Partial Unique Indexes

In SQL and PostgreSQL standard semantics, `NULL != NULL`. A standard composite unique constraint:
`UNIQUE (tenantId, schoolId, academicYearId, staffProfileId, subjectId, classId, classArmId)`
**fails silently** for class-wide assignments (`classArmId IS NULL`) because PostgreSQL treats each `NULL` as a distinct value. This would permit an infinite number of duplicate class-wide assignments for the same teacher and subject.

Furthermore, because SchoolOS v2 mandates non-destructive lifecycles (`status = ACTIVE | INACTIVE`), historical deactivations must not permanently block re-assignment in future sessions or upon reactivation.

To solve both requirements safely without complex triggers, the database schema implements **two distinct partial unique indexes**:

#### Index 1: Arm-Specific Active Assignment Uniqueness
Prevents assigning the same teacher to the same arm, subject, and session more than once while active:
```sql
CREATE UNIQUE INDEX "idx_active_teacher_arm_assignment"
ON "teacher_subject_assignments" (
  "tenantId", 
  "schoolId", 
  "academicYearId", 
  "staffProfileId", 
  "subjectId", 
  "classId", 
  "classArmId"
)
WHERE "status" = 'ACTIVE' AND "classArmId" IS NOT NULL;
```

#### Index 2: Class-Wide Active Assignment Uniqueness
Prevents assigning the same teacher to the same class cohort and subject more than once while active:
```sql
CREATE UNIQUE INDEX "idx_active_teacher_class_wide_assignment"
ON "teacher_subject_assignments" (
  "tenantId", 
  "schoolId", 
  "academicYearId", 
  "staffProfileId", 
  "subjectId", 
  "classId"
)
WHERE "status" = 'ACTIVE' AND "classArmId" IS NULL;
```

### 4.2 Enforcing the Single Primary Teacher Invariant

If the business policy dictates that a cohort can have at most **ONE** active `PRIMARY` teacher for a given subject (while allowing multiple `CO_TEACHER` or `ASSISTANT` roles), the database enforces this via partial indexes on `role = 'PRIMARY'`:

#### Index 3: Single Primary Teacher per Arm
```sql
CREATE UNIQUE INDEX "idx_active_primary_arm"
ON "teacher_subject_assignments" (
  "tenantId", 
  "schoolId", 
  "academicYearId", 
  "subjectId", 
  "classId", 
  "classArmId"
)
WHERE "status" = 'ACTIVE' AND "role" = 'PRIMARY' AND "classArmId" IS NOT NULL;
```

#### Index 4: Single Primary Teacher Class-Wide
```sql
CREATE UNIQUE INDEX "idx_active_primary_class_wide"
ON "teacher_subject_assignments" (
  "tenantId", 
  "schoolId", 
  "academicYearId", 
  "subjectId", 
  "classId"
)
WHERE "status" = 'ACTIVE' AND "role" = 'PRIMARY' AND "classArmId" IS NULL;
```

### 4.3 Division of Labor: Database Constraints vs. Service Validation

| Invariant | Database-Enforced | Service-Level Enforced | Implementation Technique |
| :--- | :---: | :---: | :--- |
| **Exact Duplicate Active Arm Assignment** | **YES** | YES | Partial unique index `idx_active_teacher_arm_assignment` |
| **Exact Duplicate Active Class-Wide Assignment** | **YES** | YES | Partial unique index `idx_active_teacher_class_wide_assignment` |
| **Single Primary Teacher per Arm** | **YES** | YES | Partial unique index `idx_active_primary_arm` |
| **Single Primary Teacher Class-Wide** | **YES** | YES | Partial unique index `idx_active_primary_class_wide` |
| **Class-Wide vs. Arm Cross-Overlap** | NO | **YES** | Transactional check (`db.$transaction`): If class-wide primary exists, block arm assignment; if arm assignments exist, block class-wide assignment. |
| **Teacher Campus Allocation Eligibility** | NO | **YES** | Validating teacher's `primaryCampusId` or `StaffCampusAllocation` matches target arm's `campusId`. |
| **Subject Active Lifecycle Guard** | NO | **YES** | Checking `subject.status === SubjectStatus.ACTIVE` before creation. |
| **Staff Active & Teaching Guard** | NO | **YES** | Checking `staff.status === StaffStatus.ACTIVE && staff.staffType === StaffType.TEACHING`. |

### 4.4 Concurrency Races & Error Translation

Under high-concurrency scenarios (e.g., two administrators simultaneously assigning primary teachers to the same class arm), the second request will violate one of the partial unique indexes.
Prisma intercepts the PostgreSQL constraint failure and throws a `PrismaClientKnownRequestError` with error code `P2002`.

The service layer must catch `P2002` and translate it into a structured `ConflictException` (HTTP 409):

```typescript
try {
  return await this.assignmentRepo.createAssignment(...);
} catch (err: any) {
  if (err.code === "P2002") {
    const target = (err.meta?.target || []) as string[];
    if (target.includes("idx_active_primary_arm") || target.includes("idx_active_primary_class_wide")) {
      throw new ConflictException("A Primary Teacher is already assigned to this subject and class/arm for this academic session.");
    }
    if (target.includes("idx_active_teacher_arm_assignment") || target.includes("idx_active_teacher_class_wide_assignment")) {
      throw new ConflictException("This teacher already has an active assignment for this subject and class/arm.");
    }
    throw new ConflictException("An active assignment conflict was detected. Please refresh and review existing assignments.");
  }
  throw err;
}
```

---

## 5. Campus Scope & Teacher Allocation Rules

### 5.1 Factual Model Analysis

Inspection of `packages/database/prisma/schema.prisma` reveals the exact relational hierarchy:
1. **`Class`:** Bounded strictly to `(tenantId, schoolId)`. It represents an academic grade (e.g., "Grade 10"). **`Class` does NOT have a `campusId`.**
2. **`ClassArm`:** Bounded to `(tenantId, schoolId, classId)`. It has an **optional `campusId String?`** referencing `Campus`. In multi-campus schools, arms can be distributed across different campuses (e.g., Grade 10 Gold at Main Campus, Grade 10 Silver at Annex Campus).
3. **`StaffProfile`:** Has a **mandatory `primaryCampusId String`**.
4. **`StaffCampusAllocation`:** Allows a staff member to be formally allocated to multiple campuses with secondary allocation records.
5. **`UserSchoolAccess`:** Contains an **optional `campusId String?`**, enabling campus-restricted administrators.

### 5.2 Multi-Campus Assignment Semantics

Because `Class` is school-scoped and `ClassArm` is campus-scoped, class-wide assignments require explicit operational definitions in multi-campus schools:

```
                  ┌──────────────────────┐
                  │    School Context    │
                  └──────────┬───────────┘
                             │
            ┌────────────────┴────────────────┐
            ▼                                 ▼
   ┌─────────────────┐               ┌─────────────────┐
   │ Campus 1 (Main) │               │ Campus 2 (North)│
   └────────┬────────┘               └────────┬────────┘
            │                                 │
     ┌──────┴──────┐                   ┌──────┴──────┐
     │ ClassArm A  │                   │ ClassArm B  │
     └─────────────┘                   └─────────────┘
            ▲                                 ▲
            │                                 │
   Teacher X (Allocated)             Teacher Y (Allocated)
```

#### Rule 1: Arm-Specific Assignments
When assigning a teacher to a specific arm (`classArmId != null`), the arm's campus is authoritative (`classArm.campusId`).
- **Eligibility Check:** The assigned teacher MUST be allocated to `classArm.campusId`. Specifically:
  `staffProfile.primaryCampusId === classArm.campusId || staffProfile.campusAllocations.some(ca => ca.campusId === classArm.campusId)`
- If the teacher is not allocated to that campus, the assignment is rejected with `HTTP 400 Bad Request ("Teacher is not allocated to the campus where this class arm is stationed.")`.

#### Rule 2: Class-Wide Assignments (`classArmId == null`)
Because `Class` has no `campusId`, a class-wide assignment inherently represents teaching the entire cohort across the school.
- **Scenario A (Single-Campus School):** All arms belong to the same single campus. A class-wide assignment is unambiguous and covers all students in the grade.
- **Scenario B (Multi-Campus School):**
  If a school has multiple active campuses, and a class has arms stationed at different campuses:
  - *Option 1 (Prohibit Class-Wide in Multi-Campus):* If a class has arms stationed across multiple campuses, class-wide assignments are prohibited. Administrators must assign teachers per arm.
  - *Option 2 (Multi-Campus Allocation Required):* A teacher can only be assigned class-wide if they hold valid allocations to *all* campuses hosting arms for that class.
  - *Proposed Default:* **Option 1 (Prohibit Class-Wide when arms span multiple campuses)** to eliminate scheduling anomalies and cross-campus travel conflicts in Step 5D.4.

#### Rule 3: Campus-Restricted Administrators
If an administrator has a campus-restricted login (`access.campusId !== null`):
- They CANNOT create or modify class-wide assignments that cross campus boundaries.
- They CAN ONLY create or modify assignments for `ClassArm` records stationed at their authorized `campusId`.

---

## 6. Assignment Roles, Overlap Policies & Lifecycle

### 6.1 Role Definitions & Pedagogical Accountability

The proposed `AssignmentRole` enum defines clear operational responsibilities:

1. **`PRIMARY` (Primary Subject Teacher):**
   - The lead educator responsible for syllabus delivery, student assessment entry, continuous assessment (CA) grading, and statutory term report compilation.
   - **Exclusivity:** Exactly **ONE** active `PRIMARY` teacher is permitted per cohort (class-wide or arm-specific).
2. **`CO_TEACHER` (Co-Teacher / Joint Instructor):**
   - A qualified peer teacher sharing classroom instruction (e.g., splitting physics lectures and laboratory practicals, or team-teaching large combined sections).
   - Has gradebook editing access but does not hold primary reporting ownership.
   - Multiple active co-teachers are permitted.
3. **`ASSISTANT` (Teaching Assistant / Lab Assistant):**
   - Supporting staff member (trainee teacher, national youth service corps, laboratory technician) providing auxiliary assistance.
   - Has read-only or draft-only gradebook access.
   - Multiple active assistants are permitted.

### 6.2 Overlap & Coexistence Policy Matrix

| Existing Assignment State | Incoming Assignment Request | Action / Result | Technical Reason |
| :--- | :--- | :--- | :--- |
| **No active assignments** | New `PRIMARY` (Arm or Class-wide) | **Allowed (201 Created)** | Clean initial assignment. |
| **Teacher X is PRIMARY for Arm A** | Teacher X assigned PRIMARY for Arm A | **Rejected (409 Conflict)** | Exact duplicate teacher assignment (`idx_active_teacher_arm_assignment`). |
| **Teacher X is PRIMARY for Arm A** | Teacher Y assigned PRIMARY for Arm A | **Rejected (409 Conflict)** | Violates single primary teacher invariant (`idx_active_primary_arm`). |
| **Teacher X is PRIMARY for Arm A** | Teacher Y assigned CO_TEACHER for Arm A | **Allowed (201 Created)** | Co-teaching permitted alongside Primary teacher. |
| **Teacher X is PRIMARY (Class-wide)** | Teacher Y assigned PRIMARY for Arm A | **Rejected (409 Conflict)** | Overlap conflict: A class-wide primary teacher covers all arms. |
| **Teacher X is PRIMARY for Arm A** | Teacher Y assigned PRIMARY (Class-wide) | **Rejected (409 Conflict)** | Overlap conflict: Cannot establish class-wide primary when arm-specific primary exists. |
| **Teacher X is INACTIVE for Arm A** | Teacher Y assigned PRIMARY for Arm A | **Allowed (201 Created)** | Historical records do not block new active assignments. |

### 6.3 Lifecycle & Status Interlocking

1. **Staff Lifecycle Changes (Step 5C HR Integration):**
   - If an assigned teacher is marked `SUSPENDED` or `TERMINATED` in Step 5C:
     - Existing assignment records are NOT physically deleted (audit integrity).
     - Assignments remain in `ACTIVE` state with an alert badge, or administrators can execute a soft-deactivation.
     - New assignments cannot be created for suspended or inactive teachers (`400 Bad Request`).
2. **Subject Lifecycle Changes (Step 5D.1 Catalog Integration):**
   - If a subject is archived (`SubjectStatus.ARCHIVED`):
     - Existing historical assignments remain intact for audit logs and student academic history.
     - Creating new assignments for an archived subject is strictly blocked with `HTTP 400 Bad Request ("Cannot assign teacher to an archived subject")`.
3. **Assignment Deactivation & Reactivation:**
   - Deactivating an assignment sets `status = INACTIVE`.
   - Reactivating an inactive assignment re-runs all conflict validations (ensuring no other primary teacher has taken the slot while it was inactive).

---

## 7. Academic-Year Scope & Workload Deferral

### 7.1 Unambiguous Academic Year Selection

`AcademicYear` represents an entire school session (e.g., "2026/2027 Academic Session"). In `schema.prisma`:
- `AcademicYear` has `isCurrent: Boolean @default(false)`.
- Multiple academic years may exist (past, current, future planning).

#### Resolution Rules
1. **Mandatory Explicit Parameter:** In `CreateTeacherAssignmentDto`, `academicYearId` is **required**.
2. **Safe Fallback for Queries:** For list endpoints (`GET /teacher-assignments`), if `academicYearId` is omitted, the API defaults to the active year where `isCurrent = true`. If no year has `isCurrent = true`, the query returns `400 Bad Request ("academicYearId is required because no active session is configured")`.
3. **Frontend UI Standard:** The administrative UI at `/dashboard/teacher-assignments` renders an explicit, prominent Academic Session Selector dropdown at the top of the stationary control bar, ensuring administrators never perform assignments against an ambiguous session.

### 7.2 Review and Recommendation on `periodsPerWeek` (Workload Tracking)

In the initial design draft, an optional field `periodsPerWeek Int?` was proposed on `TeacherSubjectAssignment`.

#### Architectural Risk Analysis
- **Split Data Ownership:** In the SchoolOS roadmap:
  - **Step 5D.3 (Class Curriculum Offerings):** Establishes the authoritative curriculum requirement (e.g., "Grade 10 Mathematics requires 5 periods per week").
  - **Step 5D.4 (Timetable Scheduling):** Allocates actual timetable grid slots, computing teacher weekly workload from concrete scheduled periods.
- If `TeacherSubjectAssignment` also stores a static `periodsPerWeek` integer, it introduces a redundant third source of truth that will quickly drift out of synchronization with the curriculum requirements and actual timetable slots.

#### Architecture Recommendation
> [!TIP]
> **Recommended Decision:** **DEFER `periodsPerWeek` to Step 5D.3 and Step 5D.4.**  
> Keep `TeacherSubjectAssignment` focused purely on the *pedagogical duty relationship* (Who teaches what to whom). Let Step 5D.3 govern curriculum period requirements, and Step 5D.4 compute live teacher workload from the timetable allocation grid.  
> *(If the owner desires nominal planning numbers before timetable scheduling is built, this field can be retained as strictly informational metadata, classified as a non-authoritative estimate).*

---

## 8. Database Model & Migration Strategy (Design Only)

### 8.1 Proposed Additive Prisma Schema Extension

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

### 8.2 Migration SQL Plan (Pending Implementation Authorization)

The planned additive migration `20261020XXXXXX_add_teacher_subject_assignments` will execute:
1. `CREATE TYPE "AssignmentRole" AS ENUM ('PRIMARY', 'CO_TEACHER', 'ASSISTANT');`
2. `CREATE TYPE "AssignmentStatus" AS ENUM ('ACTIVE', 'INACTIVE');`
3. `CREATE TABLE "teacher_subject_assignments" (...);`
4. The four PostgreSQL partial unique indexes defined in Section 4.
5. Foreign key constraints with `ON DELETE RESTRICT` on core educational entities.

---

## 9. Proposed API & Frontend Specification

### 9.1 REST Endpoints

Base Path: `/api/v1/teacher-assignments`  
Guard: `JwtAuthGuard`

- `GET /api/v1/teacher-assignments` — List assignments (filtered by academicYearId, subjectId, classId, classArmId, staffProfileId, role, status, page, limit).
- `GET /api/v1/teacher-assignments/my-assignments` — Self-service query for teachers returning assignments where `staffProfile.userId === caller.id`.
- `GET /api/v1/teacher-assignments/:id` — Fetch assignment details with full relation metadata.
- `POST /api/v1/teacher-assignments` — Create new assignment (enforcing campus, duplicate, and role invariants).
- `PATCH /api/v1/teacher-assignments/:id` — Update role or notes.
- `POST /api/v1/teacher-assignments/:id/deactivate` — Soft deactivation (`status = INACTIVE`).
- `POST /api/v1/teacher-assignments/:id/reactivate` — Reactivate assignment with collision re-check.
- `DELETE /api/v1/teacher-assignments/:id` — **HTTP 405 Method Not Allowed.**

### 9.2 Frontend UI Specification (`/dashboard/teacher-assignments`)

Adheres strictly to the SchoolOS v2 UI standard established in Step 5C.3 and Step 5D.1:
1. **Stationary Controls:** Pinned header, school selector, session selector, status tabs (`All`, `Active`, `Inactive`), search input, and filter dropdowns.
2. **Sticky Table Header:** Table header remains 100% opaque and pinned during vertical data scrolling.
3. **Lockstep Horizontal Scrolling:** Column headers and table cells scroll horizontally in synchronized lockstep without misalignment.
4. **View Mode Switching:** Toggle between `[Table]` (dense desktop view), `[Cards]` (visual cards with teacher avatars and class badges), and `[Auto]` (responsive).
5. **Mobile Responsiveness (320px–430px):** Single-column stacked cards with zero horizontal document overflow.
6. **Theme Token Compatibility:** High contrast and complete opacity matching active theme tokens (`#0A192F` dark, `#FFFFFF` light).

---

## 10. Concrete Acceptance Criteria & Test Matrix

### 10.1 Automated Test Matrix

| Suite | Category | Scope & Key Test Assertions |
| :--- | :--- | :--- |
| `packages/database` | Database Integrity | 1. Foreign keys reject cross-tenant/cross-school entity bindings.<br>2. Partial unique index rejects duplicate active arm assignments.<br>3. Partial unique index rejects duplicate active class-wide assignments.<br>4. Partial unique index rejects multiple primary teachers for same arm or class-wide.<br>5. Inactive records do not block subsequent re-assignment.<br>6. Deleting active `Subject`, `Class`, or `StaffProfile` is blocked by `ON DELETE RESTRICT`. |
| `apps/api` | API Integration / E2E | 1. `POST` creates valid assignment with HTTP 201.<br>2. Missing required fields or invalid UUIDs return HTTP 400.<br>3. Referenced entity belonging to another school returns HTTP 404/400.<br>4. Arm not belonging to specified class returns HTTP 400.<br>5. Teacher not allocated to arm's campus returns HTTP 400.<br>6. Assigning archived subject returns HTTP 400.<br>7. Assigning inactive/non-teaching staff returns HTTP 400.<br>8. Duplicate active assignment returns HTTP 409.<br>9. Multiple primary teachers on same cohort returns HTTP 409.<br>10. Co-teacher creation on cohort with existing primary teacher returns HTTP 201.<br>11. `TEACHER` role calling administrative endpoints returns HTTP 403.<br>12. `TEACHER` role calling `/my-assignments` returns only their records (HTTP 200).<br>13. `DELETE` returns HTTP 405 Method Not Allowed. |
| `apps/web` | Frontend Unit & Component | 1. Fixed page controls and sticky table header CSS token verification.<br>2. Modal dynamic dropdown population (selecting class filters arm options).<br>3. Conflict error message rendering on HTTP 409.<br>4. View mode toggle (Table / Cards / Auto).<br>5. Mobile viewport (320px–430px) overflow and touch target tests.<br>6. Dark and light theme CSS variable verification. |
| Monorepo Build | Production Build | Turbopack compilation succeeds with 0 TypeScript errors. |

### 10.2 Manual Browser Acceptance Checklist (Owner Review at `http://localhost:3002/dashboard/teacher-assignments`)

- [ ] 1. **Page Controls Stationary:** Controls remain fixed at top while scrolling assignment records.
- [ ] 2. **Assignment Creation Flow:** Modal opens, populates active teachers, subjects, classes, and arms; submits cleanly.
- [ ] 3. **Primary Teacher Exclusivity:** Creating second primary teacher for same cohort triggers clear conflict feedback.
- [ ] 4. **Duplicate Prevention:** Attempting to assign same teacher twice displays clear HTTP 409 conflict message.
- [ ] 5. **Class-Arm Hierarchy:** Selecting class dynamically filters available arms to that class.
- [ ] 6. **Campus Boundary Feedback:** Attempting to assign a teacher to an arm at a campus they do not belong to shows clear error.
- [ ] 7. **Soft Deactivation & Reactivation:** Deactivating assignment marks it inactive; reactivating restores it; zero delete options exist.
- [ ] 8. **Teacher Self-Service View:** Logged-in teacher sees only their assigned subjects/classes without administrative edit buttons.
- [ ] 9. **Mobile Viewport (320px–430px):** Responsive cards display cleanly with zero page-level horizontal overflow.
- [ ] 10. **Theme Switching:** Dark and light modes render cleanly with opaque sticky headers.

---

## 11. Tabulated Decision Matrix & Implementation Readiness Gate

The following table summarizes all design items, categorizing them by repository verification and explicit user decision requirements:

| # | Item / Decision | Available Evidence | Proposed Default | Classification | Owner Decision Required? |
| :---: | :--- | :--- | :--- | :--- | :---: |
| **1** | **Physical Deletion Absolute Prohibition** | Enforced across Subjects, Staff, Students; audit requirement. | Strictly prohibit physical deletion; soft-deactivation (`ACTIVE`/`INACTIVE`); HTTP 405 on `DELETE`. | **Verified v2 Behavior** | No (Standard enforced) |
| **2** | **Effective Authorization Structure** | Verified in `StaffService` and `SubjectService`. | Role-code checks (`SUPER_ADMIN`, `TENANT_ADMIN`, `SCHOOL_ADMIN`), `UserSchoolAccess`, campus restriction. | **Verified v2 Behavior** | No (Standard enforced) |
| **3** | **Database Uniqueness via Partial Indexes** | PostgreSQL NULL semantics (`NULL != NULL`). | Implement 4 partial unique indexes handling active status and nullable `classArmId`. | **Proposed Design** | Recommended technical choice |
| **4** | **Class-Wide vs. Arm Cross-Overlap Policy** | `Class` has 1:N relationship with `ClassArm`. | Class-wide assignment mutually exclusive with arm assignments. Prohibit arm assignment if class-wide primary exists. | **Requires Explicit User Decision** | **YES (Decision A)** |
| **5** | **Multi-Campus Class-Wide Policy** | `Class` has no `campusId`; arms have optional `campusId`. | Prohibit class-wide assignments if a class has arms distributed across multiple campuses; require arm assignments. | **Requires Explicit User Decision** | **YES (Decision B)** |
| **6** | **Teacher Campus Eligibility** | `StaffProfile.primaryCampusId` and `StaffCampusAllocation`. | Teacher MUST be allocated to the target arm's campus to be eligible for assignment. | **Requires Explicit User Decision** | **YES (Decision C)** |
| **7** | **Workload Tracking (`periodsPerWeek`)** | Future Step 5D.3/5D.4 will establish authoritative timetables. | Defer `periodsPerWeek` to Step 5D.3/5D.4 to avoid split ownership and stale workload numbers. | **Requires Explicit User Decision** | **YES (Decision D)** |
| **8** | **Teacher Self-Service View Scope** | `req.user.sub` maps to `StaffProfile.userId`. | Provide read-only `GET /my-assignments` for teachers, denying all write/mutate endpoints. | **Proposed Design** | Recommended default |

---

## 12. Formal Readiness Verdict & Required Owner Decisions

> [!CAUTION]
> **READINESS GATE RESULT: IMPLEMENTATION BLOCKED — PENDING OWNER DECISIONS**  
> While the technical architecture, database constraints, authorization model, and UI patterns are fully detailed, **implementation cannot proceed safely without guessing on four business policy decisions**:
>
> 1. **Decision A (Class-Wide vs. Arm Overlap):** Do you approve the mutual exclusion policy (a class-wide assignment covers all arms and blocks arm-specific assignments for that subject, requiring explicit arm assignments if split among teachers)?
> 2. **Decision B (Multi-Campus Classes):** In schools with multiple campuses, do you agree that classes with arms across different campuses must be assigned per-arm rather than class-wide?
> 3. **Decision C (Teacher Campus Allocation):** Do you confirm that a teacher must hold a formal campus allocation (`primaryCampusId` or `StaffCampusAllocation`) to the target arm's campus to be eligible for assignment?
> 4. **Decision D (Workload Deferral):** Do you approve deferring `periodsPerWeek` to Step 5D.3 (Curriculum Offerings) and Step 5D.4 (Timetable Grid) to eliminate duplicate ownership of workload data?
>
> **Implementation remains 100% unauthorized and unstarted.** Work will commence only after these four decisions are confirmed by the owner.
