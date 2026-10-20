# SchoolOS v2 — Step 5D.2: Teacher Subject Assignments and Class-Arm Linkage — Final Design Contract & Implementation Readiness Gate

**Document Version:** 1.0.0  
**Status:** **DESIGN CONTRACT & IMPLEMENTATION READINESS GATE (PENDING OWNER IMPLEMENTATION AUTHORIZATION)**  
**Creation Date:** 20 October 2026  
**Scope Boundary:** Design Only — No Implementation Changes Authorized  
**Authoritative Context:** SchoolOS v2 Monorepo (`apps/api`, `apps/web`, `packages/database`)  
**Preceding Milestone:** [Step 5D.1 Subject Catalog & Department Association (Accepted 20 October 2026)](file:///C:/Users/gbemi/OneDrive/Desktop/schoolOS-v2/CURRENT_MASTER_EXECUTION_PLAN.md#step-5d1-verification-ledger-subject-curriculum--department-grouping)

---

## 1. Executive Summary & Purpose

Following the formal owner acceptance of **Step 5D.1 (Subject Catalog and Department Association)** on 20 October 2026, this document establishes the authoritative, production-grade architectural and domain design contract for **Step 5D.2: Teacher Subject Assignments and Class-Arm Linkage**.

This design contract governs how authorized school administrators map teaching staff (`StaffProfile`) to curriculum subjects (`Subject`) across academic classes (`Class`) and optional or mandatory class arms (`ClassArm`) within an active academic session (`AcademicYear`). It establishes data invariants, tenant isolation rules, RBAC authorization boundaries, API specifications, UX/UI patterns, additive database migration plans, regression test matrices, and an explicit **Implementation Readiness Gate**.

> [!IMPORTANT]
> **Implementation Guardrail:** Step 5D.2 implementation is **NOT** authorized. This document is strictly an architectural blueprint and readiness gate. No application source code, Prisma schema definitions, database records, migrations, or dev processes shall be modified until the owner reviews this document and grants explicit, separate implementation authorization.

---

## 2. Scope & Domain Boundaries

### 2.1 Authorized Core Responsibilities of Step 5D.2

Step 5D.2 is strictly focused on administrative assignment and teacher-level visibility of academic teaching duties:
1. **Teacher-to-Subject-Class Mapping:** Associating an active teaching staff member (`StaffProfile`) with a specific catalog subject (`Subject`), academic class (`Class`), and optional/specific class arm (`ClassArm`) for an academic year (`AcademicYear`).
2. **Multi-Tenant Academic Scoping:** Ensuring every assignment is strictly bounded by `tenantId` and `schoolId`, with fail-closed relational integrity preventing cross-school entity leakage.
3. **Assignment Roles & Workload Tracking:** Distinguishing between primary subject teachers (`PRIMARY`) and supporting/co-teachers (`CO_TEACHER`, `ASSISTANT`), with nominal weekly period allocation tracking (`periodsPerWeek`).
4. **Lifecycle & Non-Destructive Management:** Supporting `ACTIVE` and `INACTIVE` assignment states, historical audit tracking, and absolute prohibition of physical record deletion.
5. **Administrative UI & Self-Service Teacher Visibility:** Delivering a dedicated administrative management view with stationary controls, sticky headers, and responsive mobile layouts, alongside self-view query capabilities for authenticated teachers.

### 2.2 Strict Domain Boundaries & Conceptual Distinctions

To prevent architectural drift and scope creep into subsequent roadmap phases, Step 5D.2 enforces the following hard conceptual boundaries:

| Dimension | In Step 5D.2 (Teacher Subject Assignments) | NOT in Step 5D.2 (Deferred to Later Roadmap Phases) |
| :--- | :--- | :--- |
| **Organizational vs. Academic** | **Teaching Assignment:** Academic duty linking a teacher to a subject and class/arm for instruction. | **HR Department (`Department`):** Organizational reporting and administrative cost center (governed by Step 5C.1). A teacher in the "Science Department" can be assigned to teach "Basic Science" in Junior Secondary and "Biology" in Senior Secondary. Department affiliation does NOT automatically create or restrict teaching assignments. |
| **Catalog vs. Offering** | **Subject Record (`Subject`):** Canonical catalog entry (e.g., "Mathematics", "MAT101") from the accepted Step 5D.1 catalog. | **Class Subject Offerings (`ClassSubjectOffering` / `SubjectGroup`):** Formal curriculum tracks, elective rules, and cohort-specific subject offerings (Deferred to **Step 5D.3**). In Step 5D.2, assignments link directly to active `Subject` catalog items. |
| **Assignment vs. Schedule** | **Teaching Duty Contract:** "Mr. Adebayo teaches Mathematics to Grade 10 Arm A (5 periods/week nominal)." | **Timetable Grid (`TimetableEntry`):** Day-of-week, period slot, bell schedule, room assignment, and conflict-detection engine (Deferred to **Step 5D.4**). |
| **Cohort Scope** | **Class & Optional Class Arm:** A teacher can be assigned to an entire cohort (`classArmId = null`) or to a specific section (`classArmId = "arm-uuid"`). | **Student Group / Individual Tutoring:** Individual student enrollment links (governed by Step 5B) or ad-hoc student sets. |
| **Curriculum Content** | **Subject Metadata:** Name, code, description, and status. | **Lesson Notes & Scheme of Work:** Syllabus tracking, weekly lesson notes, lesson plan approvals, and content delivery (tracked as mandatory future roadmap requirements post-5D.2). |

---

## 3. Authorization & Multi-Tenant Isolation Architecture

### 3.1 Role-Based Access Control (RBAC) Matrix

Authorization follows the established SchoolOS v2 identity model (`apps/api/src/modules/identity/guards/jwt-auth.guard.js`):

```mermaid
flowchart TD
    Req[Incoming API Request] --> Guard[JwtAuthGuard]
    Guard --> Identity[Verify User Session & Tenant Membership]
    Identity --> AuthZ{Check User Role & School Access}
    AuthZ -->|SUPER_ADMIN| Super[Platform-Wide Unrestricted Access]
    AuthZ -->|TENANT_ADMIN| Tenant[Tenant-Wide Access to All Schools]
    AuthZ -->|SCHOOL_ADMIN| School[Full CRUD Access within Authorized School]
    AuthZ -->|TEACHER| TeacherSelf{Caller Staff Profile?}
    TeacherSelf -->|Own Profile| ReadOnly[Read-Only: View Own Assignments]
    TeacherSelf -->|Other Staff / Write| Deny[HTTP 403 Forbidden]
    AuthZ -->|STUDENT / GUARDIAN / GUEST| DenyAll[HTTP 403 Forbidden]
```

#### Detailed Permission Enforcement Table

| Operation | `SUPER_ADMIN` | `TENANT_ADMIN` | `SCHOOL_ADMIN` | `TEACHER` | Non-Staff / Student / Guardian |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **List All School Assignments** | Allowed | Allowed | Allowed | **Denied (403)** | **Denied (403)** |
| **View Own Teaching Assignments** | Allowed | Allowed | Allowed | **Allowed** (`staffProfile.userId == req.user.sub`) | **Denied (403)** |
| **Create Teaching Assignment** | Allowed | Allowed | Allowed | **Denied (403)** | **Denied (403)** |
| **Update Assignment (Role/Periods)**| Allowed | Allowed | Allowed | **Denied (403)** | **Denied (403)** |
| **Deactivate Assignment** | Allowed | Allowed | Allowed | **Denied (403)** | **Denied (403)** |
| **Reactivate Assignment** | Allowed | Allowed | Allowed | **Denied (403)** | **Denied (403)** |
| **Physical Deletion** | **PROHIBITED** | **PROHIBITED** | **PROHIBITED** | **PROHIBITED** | **PROHIBITED** |

### 3.2 Tenant & School Boundary Verification Rules

Every assignment read and write operation must enforce strict multi-tenant boundary checks:
1. **Tenant Consistency:** The authenticated user's active tenant must match the target school's `tenantId`.
2. **School Access Record:** Non-platform admins must possess an active `UserSchoolAccess` record for `schoolId`.
3. **Entity School Belonging Validation (Fail-Closed):**
   When creating or updating an assignment, the service layer MUST verify that all referenced entities belong to the exact same `(tenantId, schoolId)`:
   - `staffProfile`: `WHERE id = dto.staffProfileId AND tenantId = :tenantId AND schoolId = :schoolId`
   - `subject`: `WHERE id = dto.subjectId AND tenantId = :tenantId AND schoolId = :schoolId`
   - `class`: `WHERE id = dto.classId AND tenantId = :tenantId AND schoolId = :schoolId`
   - `classArm` (if provided): `WHERE id = dto.classArmId AND tenantId = :tenantId AND schoolId = :schoolId AND classId = dto.classId`
   - `academicYear`: `WHERE id = dto.academicYearId AND tenantId = :tenantId AND schoolId = :schoolId`
   If ANY entity is missing or belongs to a different school/tenant, the request MUST fail with `HTTP 404 Not Found` (to avoid information leakage across tenants) or `HTTP 400 Bad Request`.
4. **Arm-Class Parentage Verification:** If `classArmId` is specified, it MUST belong to the specified `classId`. Cross-class arm assignment is strictly rejected with `HTTP 400 Bad Request`.

### 3.3 Staff & Subject Lifecycle Interlocking

1. **Staff Employment Status:**
   - New assignments may ONLY be assigned to staff profiles where `status = StaffStatus.ACTIVE` and `staffType = StaffType.TEACHING`.
   - If an active teacher is later marked `SUSPENDED` or `TERMINATED` in Step 5C HR, existing assignment records are NOT physically deleted; they remain historical records and may be automatically flagged or deactivated by administrative action.
2. **Subject Catalog Status:**
   - New assignments may ONLY be created for subjects where `status = SubjectStatus.ACTIVE`.
   - If a subject is archived (`SubjectStatus.ARCHIVED`), existing historical assignments remain intact for audit and transcripts, but creating NEW assignments for the archived subject is blocked with `HTTP 400 Bad Request ("Cannot assign teacher to an archived subject")`.
3. **Academic Year Status:**
   - Assignments require an active or selectable `AcademicYear`. Default queries filter by `academicYear.isCurrent = true` unless an explicit `academicYearId` is supplied.

---

## 4. Assignment Integrity & Domain Invariants

### 4.1 Invariants & Conflict Matrix

To guarantee relational integrity under concurrent requests and administrative operations, the system enforces the following invariants:

```
[Tenant] ── (1:N) ── [School] ── (1:N) ── [AcademicYear]
                                         │
                                         ▼
                     [TeacherSubjectAssignment]
                     ├── staffProfileId   (Must be ACTIVE, TEACHING)
                     ├── subjectId        (Must be ACTIVE Subject)
                     ├── classId          (Must belong to School)
                     ├── classArmId?      (Must belong to Class)
                     ├── role             (PRIMARY | CO_TEACHER | ASSISTANT)
                     ├── periodsPerWeek?  (Positive integer >= 1)
                     └── status           (ACTIVE | INACTIVE)
```

#### Invariant Rules

1. **Exact Duplicate Prevention:**
   A teacher cannot have more than one active assignment for the exact same subject, class, class arm (or class-wide), and academic year.
   - *Database constraint:* Unique composite index on `(tenantId, schoolId, academicYearId, staffProfileId, subjectId, classId, COALESCE(classArmId, 'ALL_ARMS'))` for active assignments.
2. **Primary Teacher Exclusivity:**
   For a given `(academicYearId, subjectId, classId, classArmId)`, there can be at most **ONE** active `PRIMARY` teacher.
   - If another teacher is already designated `PRIMARY`, assigning a second `PRIMARY` teacher must return `HTTP 409 Conflict ("Class/Arm already has a Primary Teacher for this Subject. Assign as Co-Teacher or reassign existing Primary Teacher")`.
3. **Co-Teaching & Assistants:**
   Multiple active `CO_TEACHER` or `ASSISTANT` assignments are permitted for the same subject/class/arm, provided they are assigned to different teachers.
4. **Class-Wide vs. Arm-Specific Coexistence Policy:**
   - *Case A (Class with No Arms):* `classArmId` MUST be `null`.
   - *Case B (Class with Defined Arms):*
     - If a class has arms (e.g., Grade 10 Gold, Grade 10 Silver), administrators can assign a teacher to a specific arm (`classArmId = "arm-uuid"`).
     - **Coexistence Policy:** If a `PRIMARY` teacher is assigned class-wide (`classArmId = null`), does this preclude arm-specific primary teachers?
     - *Design Decision (Settled Default):* A class-wide `PRIMARY` assignment covers all arms of that class. Creating an arm-specific assignment for the same subject when a class-wide assignment exists requires either:
       a) Splitting the class-wide assignment into discrete arm assignments, OR
       b) Rejecting the arm assignment with `HTTP 409 Conflict ("A class-wide assignment exists for this subject. Remove or update class-wide assignment first.")`.
     - *Proposed Default:* **Reject conflicting overlaps (Option B)** to prevent ambiguous timetable scheduling in Step 5D.4.
5. **Physical Deletion Absolute Prohibition:**
   Physical deletion (`DELETE FROM teacher_subject_assignments`) is strictly prohibited. Assignments must be deactivated (`status = INACTIVE`) to preserve historical teaching allocations, audit logs, and academic records.

---

## 5. Proposed Database Model & Migration Strategy

### 5.1 Additive Prisma Schema Extension

The proposed model strictly follows SchoolOS v2 naming conventions (singular PascalCase model, snake_case plural `@@map`, composite tenant/school primary and foreign keys):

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
  periodsPerWeek  Int?             // Optional nominal periods allocated per week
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

### 5.2 Relation Updates to Existing Models

The following reverse relation arrays will be added to existing models in `packages/database/prisma/schema.prisma` without altering existing columns:
- `Tenant`: `teacherSubjectAssignments TeacherSubjectAssignment[]`
- `School`: `teacherSubjectAssignments TeacherSubjectAssignment[]`
- `AcademicYear`: `teacherSubjectAssignments TeacherSubjectAssignment[]`
- `StaffProfile`: `subjectAssignments TeacherSubjectAssignment[]`
- `Subject`: `teacherAssignments TeacherSubjectAssignment[]`
- `Class`: `teacherAssignments TeacherSubjectAssignment[]`
- `ClassArm`: `teacherAssignments TeacherSubjectAssignment[]`

### 5.3 Safe Migration Execution Plan

1. **Strictly Additive Migration:**
   - File: `packages/database/prisma/migrations/20261020XXXXXX_add_teacher_subject_assignments/migration.sql`
   - Contains ONLY `CREATE TYPE "AssignmentRole"`, `CREATE TYPE "AssignmentStatus"`, `CREATE TABLE "teacher_subject_assignments"`, and corresponding `FOREIGN KEY` and `INDEX` statements.
   - Zero `DROP`, `ALTER`, or `TRUNCATE` statements.
2. **Protected Database Guardrail:**
   - `schoolos_v2_dev` remains 100% untouched during development and testing.
   - Automated test execution applies the migration exclusively to `schoolos_v2_test`.
   - Migration applied to `schoolos_v2_dev` only during formal release after owner authorization.

---

## 6. Proposed API Specification

Base Route: `/api/v1/teacher-assignments`  
Guard: `JwtAuthGuard`

### 6.1 Endpoints Summary

| Method | Endpoint | Authorized Roles | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/teacher-assignments` | `SUPER_ADMIN`, `TENANT_ADMIN`, `SCHOOL_ADMIN` | List assignments with search, pagination, and multi-parameter filtering. |
| `GET` | `/api/v1/teacher-assignments/my-assignments` | `TEACHER`, `SCHOOL_ADMIN`, `TENANT_ADMIN`, `SUPER_ADMIN` | Return assignments where `staffProfile.userId === caller.id` for active academic year. |
| `GET` | `/api/v1/teacher-assignments/:id` | `SUPER_ADMIN`, `TENANT_ADMIN`, `SCHOOL_ADMIN`, Assigned `TEACHER` | Get single assignment details with relational metadata. |
| `POST` | `/api/v1/teacher-assignments` | `SUPER_ADMIN`, `TENANT_ADMIN`, `SCHOOL_ADMIN` | Create new teacher subject assignment. |
| `PATCH` | `/api/v1/teacher-assignments/:id` | `SUPER_ADMIN`, `TENANT_ADMIN`, `SCHOOL_ADMIN` | Update assignment metadata (role, periodsPerWeek, notes). |
| `POST` | `/api/v1/teacher-assignments/:id/deactivate` | `SUPER_ADMIN`, `TENANT_ADMIN`, `SCHOOL_ADMIN` | Soft-deactivate an assignment (`status = INACTIVE`). |
| `POST` | `/api/v1/teacher-assignments/:id/reactivate` | `SUPER_ADMIN`, `TENANT_ADMIN`, `SCHOOL_ADMIN` | Reactivate an inactive assignment with conflict re-validation. |
| `DELETE` | `/api/v1/teacher-assignments/:id` | None (All Roles) | **HTTP 405 Method Not Allowed.** Physical deletion strictly prohibited. |

### 6.2 Data Transfer Objects (DTOs)

#### `CreateTeacherAssignmentDto`
```typescript
export class CreateTeacherAssignmentDto {
  @IsUUID()
  @IsNotEmpty()
  academicYearId: string;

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
  classArmId?: string;

  @IsEnum(AssignmentRole)
  @IsOptional()
  role?: AssignmentRole = AssignmentRole.PRIMARY;

  @IsInt()
  @Min(1)
  @Max(50)
  @IsOptional()
  periodsPerWeek?: number;

  @IsString()
  @MaxLength(500)
  @IsOptional()
  notes?: string;
}
```

#### `UpdateTeacherAssignmentDto`
```typescript
export class UpdateTeacherAssignmentDto {
  @IsEnum(AssignmentRole)
  @IsOptional()
  role?: AssignmentRole;

  @IsInt()
  @Min(1)
  @Max(50)
  @IsOptional()
  periodsPerWeek?: number;

  @IsString()
  @MaxLength(500)
  @IsOptional()
  notes?: string;
}
```

#### `TeacherAssignmentQueryDto`
```typescript
export class TeacherAssignmentQueryDto {
  @IsUUID()
  @IsOptional()
  academicYearId?: string;

  @IsUUID()
  @IsOptional()
  staffProfileId?: string;

  @IsUUID()
  @IsOptional()
  subjectId?: string;

  @IsUUID()
  @IsOptional()
  classId?: string;

  @IsUUID()
  @IsOptional()
  classArmId?: string;

  @IsEnum(AssignmentStatus)
  @IsOptional()
  status?: AssignmentStatus = AssignmentStatus.ACTIVE;

  @IsEnum(AssignmentRole)
  @IsOptional()
  role?: AssignmentRole;

  @IsString()
  @IsOptional()
  search?: string; // Matches teacher name, subject name/code, class name

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @IsOptional()
  page?: number = 1;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  @IsOptional()
  limit?: number = 20;
}
```

### 6.3 HTTP Error Semantics

- **`400 Bad Request`:**
  - Missing `schoolId` parameter.
  - Referenced `classArmId` does not belong to `classId`.
  - Subject is archived (`SubjectStatus.ARCHIVED`).
  - Staff member is not `StaffType.TEACHING` or not `StaffStatus.ACTIVE`.
  - Academic year does not exist in the school.
- **`403 Forbidden`:**
  - Caller does not belong to the school's tenant.
  - Caller is a `TEACHER` attempting to create, update, or deactivate assignments, or view another teacher's assignments.
- **`404 Not Found`:**
  - Target school not found.
  - Assignment record not found.
  - Any referenced entity (`staffProfile`, `subject`, `class`) not found within target school.
- **`405 Method Not Allowed`:**
  - Any HTTP `DELETE` request against `/api/v1/teacher-assignments/:id`.
- **`409 Conflict`:**
  - Duplicate active assignment exists for this teacher, subject, class, arm, and academic year.
  - A primary teacher already exists for this subject, class, and arm.
  - Conflicting class-wide assignment already covers this subject and class.

---

## 7. Frontend User Experience & UI Design Specification

### 7.1 Location & Routing Architecture
- **Route:** `/dashboard/teacher-assignments` (with contextual shortcut tabs from `/dashboard/subjects`, `/dashboard/academics`, and `/dashboard/staff`).
- **Teacher View Context:** For users with role `TEACHER`, the page defaults to a simplified, read-only "My Teaching Schedule & Assignments" view showing only their active classes, subjects, and nominal periods.

### 7.2 Stationary Controls & Independent Scrolling Layout
Adhering to the SchoolOS v2 UI standard established in Step 5C.3 and Step 5D.1:

```
┌─────────────────────────────────────────────────────────────────────────────┐
│ Page Header: Teacher Subject Assignments | School Selector | Academic Year  │  <- FIXED
│ Segmented Tabs: [All Assignments] [By Teacher] [By Class] [Archived]        │  <- FIXED
│ Filters: [Search...] [Subject: All ▾] [Class: All ▾] [Role: All ▾] [+ Assign]│  <- FIXED
├─────────────────────────────────────────────────────────────────────────────┤
│ Total Assignments: 42 | Primary: 38 | Co-Teachers: 4 | Total Periods: 198  │  <- TOOLBAR
├─────────────────────────────────────────────────────────────────────────────┤
│ TEACHER       │ SUBJECT        │ CLASS & ARM   │ ROLE    │ PERIODS │ STATUS │  <- STICKY HEADER
├───────────────┼────────────────┼───────────────┼─────────┼─────────┼────────┤
│ Adebayo, K.   │ Mathematics    │ Grade 10 - A  │ PRIMARY │ 5/wk    │ ACTIVE │  <- INDEPENDENT
│ Adebayo, K.   │ Further Maths  │ Grade 11 (All)│ PRIMARY │ 4/wk    │ ACTIVE │  <- SCROLLING
│ Okafor, C.    │ Biology        │ Grade 10 - B  │ PRIMARY │ 4/wk    │ ACTIVE │  <- DATA REGION
│ Ibrahim, M.   │ English Lang   │ Grade 10 - A  │ CO-TEACH│ 2/wk    │ ACTIVE │  <-
└───────────────┴────────────────┴───────────────┴─────────┴─────────┴────────┘
│ Pagination: Showing 1-20 of 42 records              [< Prev] [1] [2] [Next >]│  <- PINNED BOTTOM
└─────────────────────────────────────────────────────────────────────────────┘
```

1. **Fixed Page Controls:** Page header, breadcrumbs, school selector, academic session selector, summary statistics chips, and filter toolbar remain fixed at the top of the viewport.
2. **Sticky Table Header:** `<thead>` column headers remain pinned and 100% opaque at the top of the table scroll container during vertical scrolling.
3. **Lockstep Horizontal Scrolling:** On viewports where table width exceeds screen width, columns and header cells scroll horizontally in exact lockstep without alignment drift.
4. **Interactive View Mode Switcher:**
   - `[Table]`: Dense, tabular overview with sorting.
   - `[Cards]`: Mobile-first card list with prominent teacher avatars, subject badges, and class pills.
   - `[Auto]`: Responsive breakpoint switching (Cards below 768px, Table above 768px).
5. **Mobile Responsiveness (320px–430px):**
   - Compact vertical cards.
   - Zero horizontal body overflow (`scrollWidth <= innerWidth`).
   - Touch targets $\ge 44\text{px}$.
6. **Theme Token Consistency:**
   - Dark mode background: `#0A192F` / table header: `var(--bg-table-header)`.
   - Light mode background: `#FFFFFF` / table header: `var(--bg-table-header)`.
   - High-contrast text, borders, and badge chips.

---

## 8. Test & Acceptance Matrix

### 8.1 Automated Test Suites (Required Before Completion)

| Suite | Category | Scope & Key Test Cases | Target Pass Rate |
| :--- | :--- | :--- | :---: |
| `packages/database` | Database Integrity | 1. Foreign key constraints enforce tenant and school matching.<br>2. Restrict delete on active `StaffProfile`, `Subject`, `Class`, and `AcademicYear`.<br>3. Partial unique index prevents duplicate active teacher assignments.<br>4. Re-assignment after deactivation succeeds. | **100%** |
| `apps/api` | API Integration / E2E | 1. `POST` creates valid assignment with HTTP 201.<br>2. Validation rejects invalid UUIDs, missing fields, or out-of-range periods (400).<br>3. Relational validation rejects cross-tenant/cross-school entities (404/400).<br>4. Cross-class arm assignment rejected (400).<br>5. Archived subject assignment rejected (400).<br>6. Inactive/non-teaching staff assignment rejected (400).<br>7. Duplicate assignment rejected with HTTP 409.<br>8. Multiple primary teachers on same class/arm rejected with HTTP 409.<br>9. Co-teacher assignment on existing class/arm succeeds.<br>10. `TEACHER` role cannot create or modify assignments (403).<br>11. `TEACHER` role can query `/my-assignments` (200).<br>12. Soft-deactivation succeeds (`INACTIVE`).<br>13. `DELETE` returns HTTP 405 Method Not Allowed. | **100%** |
| `apps/web` | Frontend Unit & Component | 1. Assignment modal validation & dropdown population.<br>2. Fixed page controls and sticky table header CSS verification.<br>3. View mode toggle (Table / Cards / Auto).<br>4. Mobile viewport (320px–430px) layout and overflow tests.<br>5. Light and dark theme CSS variable verification. | **100%** |
| Monorepo Build | Production Build | `pnpm --filter @schoolos/web build` compiles with Turbopack and 0 TypeScript errors. | **100%** |

### 8.2 Manual Browser Acceptance Criteria (Owner Review at `http://localhost:3002/dashboard/teacher-assignments`)

1. **Stationary Page Controls:** Page header, school selector, session selector, search bar, and "+ Assign Teacher" button remain pinned while scrolling.
2. **Assignment Creation Flow:** Opening the modal, selecting an active teacher, active subject, class, and optional arm succeeds and immediately renders in the catalog.
3. **Primary vs. Co-Teacher Logic:** Creating a primary teacher succeeds; attempting to create a second primary teacher for the same subject/class displays clear conflict error; selecting co-teacher succeeds.
4. **Duplicate Prevention (409):** Attempting to assign the same teacher twice to the same subject and class/arm displays descriptive conflict feedback.
5. **Class-Arm Integrity:** Selecting a class dynamically filters available arms to only those belonging to the selected class.
6. **Soft Deactivation & Reactivation:** Deactivating an assignment updates its status badge to `Inactive`; reactivating restores it; zero deletion options exist in the UI.
7. **Teacher Self-View:** Logging in as a teacher displays only that teacher's assigned subjects and classes without administrative edit controls.
8. **Independent Scrolling & Sticky Header:** Table data scrolls smoothly beneath an opaque sticky header.
9. **Responsive Mobile Cards (320px–430px):** Card view operates smoothly with zero horizontal document scrollbar.
10. **Theme Compatibility:** Flawless rendering in both dark and light modes.

---

## 9. Downstream Roadmap Dependencies & Parity Alignment

```mermaid
flowchart LR
    Step5D1[Step 5D.1: Subject Catalog\nACCEPTED 2026-10-20] --> Step5D2[Step 5D.2: Teacher Subject Assignments\nDESIGN GATE]
    Step5D2 --> Step5D3[Step 5D.3: Class Curriculum & Offerings\nSubjectGroup / Tracks]
    Step5D3 --> Step5D4[Step 5D.4: Timetable Scheduling\nAllocation Grid & Room Allocation]
    Step5D4 -.-> FutureRoadmap[Future Roadmap Requirements:\nLesson Notes & Scheme of Work]
```

1. **Step 5D.3 (Class Curriculum & Subject Offerings):**
   - Will introduce class-level subject offerings (`ClassSubjectOffering`), elective baskets, and curriculum tracks (e.g., Science, Arts, Commercial).
   - In Step 5D.3, teacher assignments established in 5D.2 will link seamlessly to active class subject offerings.
2. **Step 5D.4 (Timetable Scheduling & Allocation Grid):**
   - Will consume `TeacherSubjectAssignment` records to populate timetable slots, detecting teacher double-booking, class room capacity, and weekly period constraints.
3. **Lesson Notes & Scheme of Work:**
   - Confirmed as mandatory future roadmap items. Kept pending evidence-based legacy-to-v2 workflow analysis and formal phase placement post-5D.2.

---

## 10. Implementation Readiness Gate & Tabulated Decisions

The following readiness matrix evaluates all architectural, domain, and operational decisions required for Step 5D.2:

| # | Item / Decision | Available Evidence | Proposed Default | Classification | User Approval Required? |
| :---: | :--- | :--- | :--- | :--- | :---: |
| **1** | **Physical Deletion Prohibition** | Settled in Step 5D.1; v2 audit integrity policy. | Absolute prohibition; soft-deactivation (`ACTIVE`/`INACTIVE`); HTTP 405 on `DELETE`. | **Confirmed by existing code/documentation** | No (Enforcing established rule) |
| **2** | **Multi-Tenant Entity Validation** | Enforced in `SubjectService` and `StaffService`. | Fail-closed validation; all referenced IDs must match caller's `(tenantId, schoolId)`. | **Confirmed by existing code/documentation** | No (Enforcing established rule) |
| **3** | **Academic Year Scoping** | `AcademicYear` model exists with `isCurrent` boolean. | Teaching assignments must be scoped to an `AcademicYear` (defaults to current year). | **Proposed design** | Recommended default |
| **4** | **Class-Wide vs. Arm Overlap** | `Class` and `ClassArm` schema hierarchy. | Prohibit arm assignment if class-wide primary teacher exists; require explicit arm breakdown. | **Proposed design** | Recommended default |
| **5** | **Primary vs. Co-Teacher Roles** | Educational staffing convention; timetable requirements. | Support `PRIMARY`, `CO_TEACHER`, `ASSISTANT` with single active `PRIMARY` enforcement per class/arm. | **Proposed design** | Recommended default |
| **6** | **Weekly Period Allocation** | Legacy parity & timetable planning. | Store nominal `periodsPerWeek Int?` on assignment; detailed slots deferred to Step 5D.4. | **Proposed design** | Recommended default |
| **7** | **Teacher Self-Service View** | `JwtAuthGuard` extracts `req.user.sub`; `StaffProfile.userId` exists. | Provide `GET /my-assignments` filtered to caller's `staffProfileId`; deny mutation access. | **Proposed design** | Recommended default |
| **8** | **Database Migration Isolation** | Master execution plan safety guardrails. | Additive migration; test against `schoolos_v2_test`; zero dev DB modifications. | **Confirmed by existing code/documentation** | No (Mandatory safety guardrail) |

### Formal Readiness Verdict

> [!CAUTION]
> **READINESS GATE STATUS: READY FOR OWNER REVIEW — AWAITING IMPLEMENTATION AUTHORIZATION**  
> All architectural patterns, data models, authorization boundaries, API contracts, and UI specifications are fully resolved and aligned with SchoolOS v2 conventions.  
> **No implementation code has been written.** Implementation will commence only after the owner formally reviews this contract and issues an explicit implementation directive.
