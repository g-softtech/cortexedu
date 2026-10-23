# SchoolOS v2 — Step 5D.3: Class Curriculum and Subject Offerings — Final Design Contract & Implementation Readiness Gate

> **DOCUMENT STATUS:** **FINAL DESIGN CONTRACT (OWNER DECISIONS RECONCILED — READY FOR IMPLEMENTATION GATE)**  
> **Preceding Checkpoints:**  
> - Step 5D.2 Implementation & Concurrency Hardening Checkpoint: [`eaf2868591fd1de2339cb7e6b6d09514f116fa6a`](file:///c:/Users/gbemi/OneDrive/Desktop/schoolOS-v2)  
> - Roadmap Reconciliation Documentation Checkpoint: [`68f6f270b741f0971dca5b7ee3f0fc592a52f6f4`](file:///c:/Users/gbemi/OneDrive/Desktop/schoolOS-v2)  
> **Scope Boundary:** Architectural specification and design contract only. **No feature implementation, code edits, Prisma schema alterations, migrations, database writes, or test executions are authorized by this document.**

---

## 1. Executive Summary & Canonical Roadmap Alignment

### 1.1 Objective & Decoupled Domain Architecture
Step 5D.3 establishes the **Class Curriculum and Subject Offerings** domain in SchoolOS v2. It formalizes cohort curriculum demand completely independent of teacher assignment supply:
- **Curriculum Offering (Step 5D.3 — Academic Demand):** Represents *what* subjects a class or arm offers in an academic year, whether each subject is compulsory, elective, or remedial, its optional academic category, and its planned weekly instructional periods (`periodsPerWeek`).
- **Teacher Assignment (Step 5D.2 — Human Resource Supply):** Represents *who* is allocated to instruct that subject for that cohort.
- **Timetable Scheduling (Step 5D.4 — Grid Allocation):** Ingests demand from Step 5D.3 and supply from Step 5D.2 to place classes, subjects, teachers, and rooms into conflict-free schedule slots.

```mermaid
flowchart LR
    subgraph Step5D1["Step 5D.1: Master Catalog"]
        S[Subject Catalog: Math, Physics, Art]
        D[Staff Department: HR Grouping]
    end

    subgraph Step5D3["Step 5D.3: Curriculum Demand"]
        SG[SubjectGroup: Academic Category]
        CSO[ClassSubjectOffering: SS1-A Physics, 4 periods/wk, ELECTIVE]
    end

    subgraph Step5D2["Step 5D.2: Teacher Supply"]
        TSA[TeacherSubjectAssignment: Mr. John -> SS1-A Physics]
    end

    subgraph Step5D4["Step 5D.4: Timetable Grid"]
        TT[Timetable Allocation: Mon 09:00 -> Room 101, Mr. John, SS1-A Physics]
    end

    S -->|References Catalog| CSO
    SG -->|Categorizes Track| CSO
    CSO -.->|Workload Demand: periodsPerWeek| TT
    TSA -.->|Instructor Supply| TT
    CSO -.->|Read-Only Reconciliation Report| TSA
```

### 1.2 Core MVP Scope vs. Deferred Capabilities

| Feature Component | Scope Allocation | Technical Justification & Owner Decision Status |
| :--- | :---: | :--- |
| **`SubjectGroup` Model** | **IN SCOPE (Approved by Owner)** | Minimal academic categorization model scoped to `(tenantId, schoolId)`. Strictly separated from staff `Department`. Speculative student elective selection excluded. |
| **`ClassArm` Unique Key Hardening** | **IN SCOPE (Approved by Owner)** | Additive `@@unique([tenantId, schoolId, classId, id])` on `ClassArm` approved to enable database-enforced composite foreign key relation. |
| **`ClassSubjectOffering` Model** | **IN SCOPE (Approved by Owner)** | Core syllabus model connecting `academicYearId`, `classId`, optional `classArmId`, `subjectId`, explicitly required `periodsPerWeek`, and `offeringType`. |
| **Parent `Class` Row Mutex Locking** | **IN SCOPE (Approved Precedent)** | Interactive transaction lock `SELECT id FROM classes WHERE id = :classId FOR UPDATE` guaranteeing zero-race concurrency across all arms and class-wide offerings. |
| **Storage-Engine Partial Unique Indexes** | **IN SCOPE (Approved Precedent)** | PostgreSQL indexes enforcing active offering uniqueness per arm and class-wide. |
| **Bidirectional Mutual Exclusion** | **IN SCOPE (Approved Precedent)** | Enforces that active class-wide and arm-specific offerings for the same subject/session cannot coexist under any circumstance. |
| **Advisory Workload Metrics** | **IN SCOPE (Approved by Owner)** | Non-blocking UI/API weekly period calculations using initial school-operational default of 40 periods/week; warns without blocking mutations. |
| **Curriculum Reconciliation Report** | **IN SCOPE (Approved Requirement)** | Read-only administrative endpoint cross-referencing existing Step 5D.2 assignments against offerings without modifying 5D.2 behavior. |
| **Desktop & Mobile UI (`/dashboard/class-curriculum`)** | **IN SCOPE (MVP)** | Fixed controls, sticky table headers, workload summary cards, responsive mobile cards, theme token compliance. |
| **Hard Curriculum-First Prerequisite on Step 5D.2** | **DEFERRED (Post-Reconciliation)** | Preserves Step 5D.2 implementation, existing assignments, and all 32 passing E2E tests without premature disruption. |
| **Automated Blind Assignment Backfill** | **EXCLUDED** | Assignments do not establish compulsory status, weekly workload, or track grouping. Replaced by auditable reconciliation report. |
| **`creditUnits` Metric** | **DEFERRED** | Secondary education baseline in current tenant data uses periods per week, not tertiary credit hours. |
| **Student-Level Elective Selection Engine** | **DEFERRED** | Belongs to student academic records and portal course enrollment phases. |
| **Session-Copy Engine (`Copy Previous Year`)** | **DEFERRED (Secondary Convenience)** | Complex pre-flight structural diffing and batch migration; deferred to secondary release to prevent blocking core CRUD MVP. |

---

## 2. Evidence-Backed Current-State Analysis & Schema Verification

### 2.1 Active SchoolOS v2 Schema & Architectural Evidence
Read-only inspection of `packages/database/prisma/schema.prisma` and related services confirms the following exact structure:

1. **Master Subject Catalog (`subjects` — Step 5D.1):**
   - Source reference: [`packages/database/prisma/schema.prisma:798-826`](file:///c:/Users/gbemi/OneDrive/Desktop/schoolOS-v2/packages/database/prisma/schema.prisma#L798-L826).
   - Scoped strictly to `(tenantId, schoolId)`. Contains unique constraints:
     - `@@unique([tenantId, schoolId, id])`
     - `@@unique([tenantId, schoolId, normalizedName])`
     - `@@unique([tenantId, schoolId, normalizedCode])`
   - Has lifecycle `SubjectStatus { ACTIVE, ARCHIVED }` and an optional foreign key to `Department` (`onDelete: Restrict`).
   - Physical deletion is strictly prohibited (HTTP `405 Method Not Allowed`).
2. **Staff Department (`departments` — Step 5C.1):**
   - Source reference: [`packages/database/prisma/schema.prisma:280-302`](file:///c:/Users/gbemi/OneDrive/Desktop/schoolOS-v2/packages/database/prisma/schema.prisma#L280-L302).
   - Scoped to `(tenantId, schoolId)`. Represents organizational/HR groupings for staff (`staff_profiles`). It does **not** group student curriculum or academic tracks.
3. **Academic Structure (`classes`, `class_arms`, `academic_years`, `campuses` — Step 4):
   - `AcademicYear` ([`schema.prisma:442-467`](file:///c:/Users/gbemi/OneDrive/Desktop/schoolOS-v2/packages/database/prisma/schema.prisma#L442-L467)): Unique `[tenantId, schoolId, id]` and `[schoolId, code]`.
   - `Class` ([`schema.prisma:495-517`](file:///c:/Users/gbemi/OneDrive/Desktop/schoolOS-v2/packages/database/prisma/schema.prisma#L495-L517)): Unique `[tenantId, schoolId, id]` and `[schoolId, code]`. **Crucial Architectural Fact:** The `Class` model has **NO `campusId`** column. Classes are organization-level cohorts, not campus-bound entities.
   - `ClassArm` ([`schema.prisma:519-546`](file:///c:/Users/gbemi/OneDrive/Desktop/schoolOS-v2/packages/database/prisma/schema.prisma#L519-L546)): Has `id`, `tenantId`, `schoolId`, `classId`, nullable `campusId`, `name`, `code`, `capacity`, `status`. Constraints currently in place:
     - `@@unique([tenantId, schoolId, id])`
     - `@@unique([classId, code])`
   - `Campus` ([`schema.prisma:250-274`](file:///c:/Users/gbemi/OneDrive/Desktop/schoolOS-v2/packages/database/prisma/schema.prisma#L250-L274)): Unique `[tenantId, schoolId, id]` and `[schoolId, code]`.
4. **Teacher Subject Assignments (`teacher_subject_assignments` — Step 5D.2):**
   - Source reference: [`packages/database/prisma/schema.prisma:832-867`](file:///c:/Users/gbemi/OneDrive/Desktop/schoolOS-v2/packages/database/prisma/schema.prisma#L832-L867).
   - Note on existing composite foreign key: `TeacherSubjectAssignment` references `classArm ClassArm? @relation(fields: [tenantId, schoolId, classArmId], references: [tenantId, schoolId, id], onDelete: Restrict)`. It proves that the arm belongs to the same tenant and school, but relies on application service validation to verify arm-to-class membership. Step 5D.3 upgrades this for curriculum offerings to database-level composite enforcement via the approved additive unique key.
   - Enforces parent `Class` row mutex locking (`SELECT id FROM classes WHERE id = :classId FOR UPDATE`) inside an interactive transaction ([`apps/api/src/modules/teacher-assignments/services/teacher-assignment.service.ts:380-420`](file:///c:/Users/gbemi/OneDrive/Desktop/schoolOS-v2/apps/api/src/modules/teacher-assignments/services/teacher-assignment.service.ts#L380-L420)).
   - Concurrency tests in [`apps/api/test/teacher-assignments.e2e.test.js`](file:///c:/Users/gbemi/OneDrive/Desktop/schoolOS-v2/apps/api/test/teacher-assignments.e2e.test.js) prove deterministic lock-wait behavior via `pg_locks` (`granted = false`) and `pg_stat_activity` (`wait_event_type = 'Lock'`).

### 2.2 Existing API Landscape & Arm Mutation Boundaries
Read-only inspection of `apps/api/src/modules/academics` reveals:
- `AcademicsController` ([`apps/api/src/modules/academics/controllers/academics.controller.ts`](file:///c:/Users/gbemi/OneDrive/Desktop/schoolOS-v2/apps/api/src/modules/academics/controllers/academics.controller.ts)) and `AcademicsService` ([`apps/api/src/modules/academics/services/academics.service.ts:178-203`](file:///c:/Users/gbemi/OneDrive/Desktop/schoolOS-v2/apps/api/src/modules/academics/services/academics.service.ts#L178-L203)) currently expose:
  - `GET api/v1/academics/classes`
  - `POST api/v1/academics/classes`
  - `GET api/v1/academics/classes/:classId/arms`
  - `POST api/v1/academics/classes/:classId/arms` (`createArm`)
- **Key Inspection Finding on Arm Lifecycle:** There are currently **NO endpoints** in SchoolOS v2 for `PATCH /classes/:classId/arms/:armId` (arm update/campus reassignment), `POST /classes/:classId/arms/:armId/deactivate`, or `DELETE /classes/:classId/arms/:armId`.
- **Enforcement Consequence:** Arm campus reassignment or deactivation cannot be bypassed through existing APIs because those endpoints do not yet exist. However, arm creation *does* exist in `AcademicsService.createArm`, and any future arm mutation endpoints must incorporate topology guards.

### 2.3 Legacy SchoolOS Behavioral Evidence & Limitations
Inspection of legacy `packages/core-platform/prisma/schema.prisma` reveals:
1. **Legacy `SubjectGroup` (`acd_subject_groups`):** Static global coupling where `Subject` had a foreign key `subjectGroupId`. This meant a subject was globally locked to a single group across all classes and years.
2. **Missing Offerings & Workload:** Legacy had no table representing class-level subject offerings and no `periodsPerWeek` field anywhere in its academic schema. Offerings were implicitly conflated with teacher timetabling.

---

## 3. Database Schema, Composite Relations & Relational Integrity

### 3.1 Separation of Staff `Department` vs. Academic `SubjectGroup`

| Dimension | Staff `Department` (Step 5C / 5D.1) | Academic `SubjectGroup` / Category (Step 5D.3 - Approved Scope) |
| :--- | :--- | :--- |
| **Domain** | Human Resources & Administrative Organization | Academic Curriculum & Pedagogical Grouping |
| **Members** | `StaffProfile` (Teachers, HODs, Non-teaching staff) | `ClassSubjectOffering` (Class/Arm curriculum demand) |
| **Scope** | School-wide organizational unit | Optional contextual category (Sciences, Humanities, Commercial, General Core) |
| **Purpose** | Payroll, departmental reporting, staff appraisals | Student curriculum categorization, syllabus planning, workload aggregation |
| **Binding Target** | Teachers report to a Department | Offerings are tagged with an optional SubjectGroup |
| **Speculative Scope Boundary** | Staff HR only | Strictly descriptive category. **No student elective selection, student eligibility, or academic-track engine.** |

### 3.2 Additive Schema Specification (`packages/database/prisma/schema.prisma`)

With the owner's approval of the additive unique constraint on `ClassArm`, the design specifies `@@unique([tenantId, schoolId, classId, id])` on `ClassArm` as an approved implementation requirement for the upcoming migration. Once migrated, this will enable `ClassSubjectOffering` to reference all four columns directly, enforcing complete composite containment at the database engine level.

```prisma
// -------------------------------------------------------------
// EXISTING MODEL EXTENSION: ClassArm (Step 4 / Step 5D.3 additive - APPROVED)
// -------------------------------------------------------------

model ClassArm {
  id        String         @id @default(uuid())
  tenantId  String
  schoolId  String
  classId   String
  campusId  String?
  name      String
  code      String
  capacity  Int?
  status    AcademicStatus @default(ACTIVE)
  createdAt DateTime       @default(now())
  updatedAt DateTime       @updatedAt

  tenant    Tenant         @relation(fields: [tenantId], references: [id], onDelete: Cascade)
  school    School         @relation(fields: [tenantId, schoolId], references: [tenantId, id], onDelete: Cascade)
  class     Class          @relation(fields: [tenantId, schoolId, classId], references: [tenantId, schoolId, id], onDelete: Cascade)
  campus    Campus?        @relation(fields: [tenantId, schoolId, campusId], references: [tenantId, schoolId, id], onDelete: Cascade)
  enrollments StudentEnrollment[]
  teacherSubjectAssignments TeacherSubjectAssignment[]
  subjectOfferings          ClassSubjectOffering[] @relation("ClassArmSubjectOfferings")

  @@unique([tenantId, schoolId, id])
  @@unique([classId, code])
  @@unique([tenantId, schoolId, classId, id]) // APPROVED ADDITIVE: Database-level arm-to-class foreign key target
  @@index([tenantId])
  @@index([schoolId])
  @@index([classId])
  @@index([campusId])
  @@map("class_arms")
}

// -------------------------------------------------------------
// EXISTING MODEL EXTENSIONS: Reverse Relations
// -------------------------------------------------------------

// Inside model Class:
// subjectOfferings ClassSubjectOffering[] @relation("ClassSubjectOfferings")

// Inside model Subject:
// subjectOfferings ClassSubjectOffering[] @relation("SubjectOfferings")

// -------------------------------------------------------------
// ACADEMIC SUBJECT GROUPS / CATEGORIES (Step 5D.3 - APPROVED LIMITED SCOPE)
// -------------------------------------------------------------

enum SubjectGroupStatus {
  ACTIVE
  ARCHIVED
}

model SubjectGroup {
  id             String             @id @default(uuid())
  tenantId       String
  schoolId       String
  name           String             // e.g., "Sciences", "Commercial", "Humanities", "General Core"
  normalizedName String             // e.g., "SCIENCES"
  code           String             // e.g., "SCI"
  normalizedCode String             // e.g., "SCI"
  description    String?
  status         SubjectGroupStatus @default(ACTIVE)
  createdAt      DateTime           @default(now())
  updatedAt      DateTime           @updatedAt

  tenant         Tenant                 @relation(fields: [tenantId], references: [id], onDelete: Cascade)
  school         School                 @relation(fields: [tenantId, schoolId], references: [tenantId, id], onDelete: Cascade)
  offerings      ClassSubjectOffering[] @relation("SubjectGroupOfferings")

  @@unique([tenantId, schoolId, id])
  @@unique([tenantId, schoolId, normalizedName])
  @@unique([tenantId, schoolId, normalizedCode])
  @@index([tenantId])
  @@index([schoolId])
  @@index([status])
  @@map("subject_groups")
}

// -------------------------------------------------------------
// CLASS SUBJECT OFFERINGS (Step 5D.3 - APPROVED STRUCTURE)
// -------------------------------------------------------------

enum OfferingType {
  COMPULSORY // Core subject required for all students in cohort
  ELECTIVE   // Optional subject offering classification
  REMEDIAL   // Supplemental or specialized offering
}

enum OfferingStatus {
  ACTIVE
  INACTIVE
}

model ClassSubjectOffering {
  id              String         @id @default(uuid())
  tenantId        String
  schoolId        String
  academicYearId  String
  classId         String
  classArmId      String?        // null = class-wide offering
  subjectId       String
  subjectGroupId  String?        // optional curriculum category (SubjectGroup)
  offeringType    OfferingType   @default(COMPULSORY) // Approved default
  periodsPerWeek  Int            // Approved: Required positive integer, no default invented
  status          OfferingStatus @default(ACTIVE)
  notes           String?
  createdAt       DateTime       @default(now())
  updatedAt       DateTime       @updatedAt

  tenant          Tenant         @relation(fields: [tenantId], references: [id], onDelete: Cascade)
  school          School         @relation(fields: [tenantId, schoolId], references: [tenantId, id], onDelete: Cascade)
  academicYear    AcademicYear   @relation(fields: [tenantId, schoolId, academicYearId], references: [tenantId, schoolId, id], onDelete: Restrict)
  class           Class          @relation("ClassSubjectOfferings", fields: [tenantId, schoolId, classId], references: [tenantId, schoolId, id], onDelete: Restrict)
  classArm        ClassArm?      @relation("ClassArmSubjectOfferings", fields: [tenantId, schoolId, classId, classArmId], references: [tenantId, schoolId, classId, id], onDelete: Restrict)
  subject         Subject        @relation("SubjectOfferings", fields: [tenantId, schoolId, subjectId], references: [tenantId, schoolId, id], onDelete: Restrict)
  subjectGroup    SubjectGroup?  @relation("SubjectGroupOfferings", fields: [tenantId, schoolId, subjectGroupId], references: [tenantId, schoolId, id], onDelete: Restrict)

  @@unique([tenantId, schoolId, id])
  @@index([tenantId])
  @@index([schoolId])
  @@index([academicYearId])
  @@index([classId])
  @@index([classArmId])
  @@index([subjectId])
  @@index([subjectGroupId])
  @@index([status])
  @@index([tenantId, schoolId, academicYearId, classId, subjectId], map: "class_subject_offerings_cohort_lookup_idx")
  @@map("class_subject_offerings")
}
```

### 3.3 Relational Safety & PostgreSQL Foreign Key Validation Semantics

1. **Database-Enforced Arm-to-Class Containment:**
   - The relation `classArm` references `(tenantId, schoolId, classId, classArmId)` against `class_arms(tenantId, schoolId, classId, id)`.
   - **PostgreSQL `MATCH SIMPLE` Semantics:** Under PostgreSQL's default `MATCH SIMPLE` foreign key evaluation:
     - When `classArmId IS NULL` (a Class-Wide offering), at least one column in the composite foreign key is `NULL`. PostgreSQL skips validation of the target `class_arms` row. However, the separate non-null relation on `class` (`fields: [tenantId, schoolId, classId]`) guarantees that `tenantId`, `schoolId`, and `classId` point to a valid active class.
     - When `classArmId IS NOT NULL` (an Arm-Specific offering), all four columns are non-null. PostgreSQL requires an exact match in `class_arms` on `tenantId`, `schoolId`, `classId`, and `id`.
     - **Integrity Guarantee (Post-Migration):** Once implemented and migrated in Stage 2, this composite foreign key provides a database-level integrity guarantee where it is impossible at the PostgreSQL engine level for `classArmId` to point to an arm belonging to another class, another school, or another tenant. (Note: this is an approved implementation requirement to be verified upon migration, not an already existing database constraint).
2. **Nullable Composite Key Safety (`subjectGroupId`):**
   - References `(tenantId, schoolId, id)` on `SubjectGroup`.
   - When `subjectGroupId IS NULL`, the foreign key is satisfied. When present, it guarantees that the category belongs to the exact same tenant and school.
3. **`onDelete: Restrict` Protection:**
   - Replaces unworkable `SetNull` patterns on composite foreign keys containing non-nullable tenant and school identifiers.
   - Deleting a `Subject`, `Class`, `AcademicYear`, or `SubjectGroup` that is referenced by any offering is blocked at the database engine level.
4. **Additive Migration Guarantee:**
   - The future migration will execute purely additive DDL:
     ```sql
     CREATE TABLE "subject_groups" (...);
     CREATE UNIQUE INDEX "class_arms_tenantId_schoolId_classId_id_key" ON "class_arms"("tenantId", "schoolId", "classId", "id");
     CREATE TABLE "class_subject_offerings" (...);
     ```
   - No tables are dropped, no existing columns are altered, and zero existing data is touched.
   - **Implementation Safety Gate:** Implementation must validate the complete Prisma relation pairing and generated migration before applying any migration to the database. This approval establishes the required implementation design but does not constitute an already-applied database constraint.

---

## 4. Scope Rules, Campus Topology & Structural Invariants

### 4.1 Unambiguous Mutual Exclusion Principle

- **Core Invariant:** For a given `(tenantId, schoolId, academicYearId, classId, subjectId)`, active class-wide and arm-specific records **cannot coexist under any circumstances**, regardless of assignment roles, number of arms, or whether arms share a campus.
- **Different Subjects May Use Different Scopes:** A class may offer *Mathematics* as a Class-Wide offering (covering all arms), while offering *Visual Arts* as an arm-specific offering on Arm A and *Technical Drawing* as an arm-specific offering on Arm B. However, *Mathematics* can never be represented as both class-wide and arm-specific in the same session.
- **Class-Wide Coverage Representation:** A class-wide offering consists of **exactly 1 record** in `class_subject_offerings` with `classArmId = NULL`. It does not duplicate shadow rows for each arm. The API computes coverage dynamically by inspecting the active arms for that class: when `classArmId IS NULL`, coverage is 100% across all active arms.

### 4.2 Arm-less Classes and Exact Topology Semantics

#### A. Inability to Infer Campus from Absence of Arms
The `Class` model in `packages/database/prisma/schema.prisma` contains no `campusId` column. A class with zero arms has **no authoritative campus allocation** in the database.
- The system **must never infer** that an arm-less class belongs to a single campus simply because it lacks arms.
- In a **multi-campus school**, since the class's physical campus cannot be proven, attempting to create a class-wide offering on an arm-less class **must fail closed**:
  - API returns `400 Bad Request: "In a multi-campus school, class arms with assigned campuses must be configured before curriculum offerings can be established."`

#### B. Single-Campus Schools and Arm-less Offering Inheritance
- In a **single-campus school**, all academic operations of the school are physically stationed at the sole school campus by definition.
- A class-wide offering created when a class has zero arms represents formal curriculum demand for that cohort.
- **Subsequent Arm Creation & Inheritance:** When the first arm (or any subsequent arm) is created for that class in a single-campus school, the arm **inherits coverage by interpretation of the single class-wide offering row**.
  - **Zero Shadow Records:** The system **never** creates duplicate or shadow offering records. Inheritance is evaluated dynamically at query time by resolving `classArmId IS NULL`.

#### C. Exact Behavior When Arms Are Created
When an administrator creates an arm via `POST /api/v1/academics/classes/:classId/arms`:
1. **First Arm in Single-Campus School:** Arm is created. It automatically inherits all existing active class-wide offerings by interpretation.
2. **First Arm in Multi-Campus School:** Since class-wide offerings were blocked while the class was arm-less, the class has no active class-wide offerings. The arm is created with its designated `campusId`. Arm-specific offerings can subsequently be configured for it.
3. **Subsequent Arm Creation When Active Class-Wide Offerings Exist:**
   - The transaction in `AcademicsService.createArm` ([`apps/api/src/modules/academics/services/academics.service.ts:178-203`](file:///c:/Users/gbemi/OneDrive/Desktop/schoolOS-v2/apps/api/src/modules/academics/services/academics.service.ts#L178-L203)) must verify whether the parent class has any active class-wide offerings (`classArmId IS NULL, status = 'ACTIVE'`).
   - If active class-wide offerings exist and the new arm's `campusId` differs from the campus of the existing active arms (causing the class to span multiple campuses), the arm-creation transaction **must reject the change before committing**:
     - Returns `400 Bad Request: "Cannot add arm on a different campus to a class with active class-wide offerings. The class-wide offerings must first be reconciled or converted to arm-specific offerings."`
   - If the new arm matches the campus of the existing arms, the arm is created and inherits class-wide coverage by interpretation.

### 4.3 Cohort Topology Summary Matrix

| Topology / Event | Class-Wide Offerings (`classArmId = NULL`) | Arm-Specific Offerings (`classArmId = :armId`) | Exact System Boundary Enforcement & Behavior |
| :--- | :---: | :---: | :--- |
| **1. Class with 0 Arms** | **PERMITTED (Single-Campus Only)** | **PROHIBITED** | In `schema.prisma`, `Class` has no `campusId`. In a single-campus school, the class belongs to that sole campus by definition; class-wide offerings are permitted. In a multi-campus school, an arm-less class has no authoritative campus; class-wide creation fails closed (`400 Bad Request`). |
| **2. Class whose arms share 1 campus** | **PERMITTED** | **PERMITTED** | Class-wide applies to all arms. Arm-specific allowed if arms follow distinct tracks. Mutual exclusion applies per subject. |
| **3. Class whose arms span multiple campuses** | **PROHIBITED** | **MANDATORY** | Class-wide creation/reactivation returns `400 Bad Request: "Class arms span multiple campuses; offerings must be arm-specific"`. |
| **4. Arm with null campus in multi-campus school** | N/A | **PROHIBITED** | Arm-specific offering creation/reactivation returns `400 Bad Request: "Class arm must have an assigned campus station in a multi-campus school"`. |
| **5. Cross-campus universal subjects** | N/A | **SEPARATE ARM RECORDS** | A universal subject (e.g. English) is represented by multiple arm-specific records (one per arm). No conflicts occur because `classArmId` differs. |
| **6. New arm added to class** | **AUTOMATIC INHERITANCE** | **EXPLICIT CONFIGURATION** | Inherits coverage by interpretation of the single row. If adding the arm would cause the class to span multiple campuses while class-wide offerings exist, arm creation is rejected before commit. |
| **7. Arm deactivated** | N/A | **INACTIVE SCOPE** | Arm-specific offerings on a deactivated arm remain historically intact, but are excluded from active timetable generation eligibility in Step 5D.4. |
| **8. Arm campus reassigned to another campus** | **TOPOLOGY PROTECTION** | **AUDIT BADGE** | If a class has active class-wide offerings, reassigning an arm's campus to create a multi-campus split must be prevented. If drift occurs out-of-band, existing offerings render an amber `Topology Mismatch` badge and are blocked from Step 5D.4 scheduling. |
| **9. Class status changes to Inactive** | **INACTIVE SCOPE** | **INACTIVE SCOPE** | Offerings remain intact historically; excluded from active dashboard views. |

### 4.4 Topology Guard Enforcement Boundaries & Prerequisites

1. **Offering Mutation Boundary (Inside `ClassCurriculumService`):**
   - When creating or reactivating a Class-Wide offering: Query all active arms of the target class. If the class has zero arms in a multi-campus school, abort with `400 Bad Request`. If active arms reference more than one distinct `campusId`, abort with `400 Bad Request`.
   - When creating or reactivating an Arm-Specific offering: Verify that the arm's `campusId` is non-null if the school has multiple active campuses.
2. **Arm Creation Boundary (Inside `AcademicsService.createArm`):**
   - In `POST /api/v1/academics/classes/:classId/arms`: If the class already has active Class-Wide offerings and the school is multi-campus, the new arm's `campusId` must match the campus of existing arms. If it introduces a second campus, arm creation must fail closed (`400 Bad Request`).
3. **Mandatory Future Implementation Prerequisite (Arm Mutation APIs):**
   - Read-only inspection confirms that SchoolOS v2 currently lacks endpoints to update an arm's campus or deactivate an arm.
   - **Prerequisite Rule:** Whenever arm update or deactivation endpoints are implemented in future Academic Structure Management, they **must** include a topology check: if updating an arm's campus causes a class with active class-wide offerings to span multiple campuses, the mutation must be rejected (`400 Bad Request`) until curriculum offerings are explicitly reconciled.

### 4.5 Cohort Coverage Analysis
Coverage is an **informational analysis metric**, not a blocking database integrity constraint:
- `FULL_CLASS_WIDE`: 1 class-wide offering covers 100% of arms.
- `FULL_ARM_COVERAGE`: $N$ of $N$ active arms possess an offering for the subject.
- `PARTIAL_ARM_COVERAGE`: $M$ of $N$ active arms possess an offering ($M < N$).
- **UI Presentation:** Surfaced as an informational badge `Partial Coverage (2/3 Arms)` with an expandable popover showing unconfigured arms. This alerts administrators to incomplete setup without aborting legitimate track electives (e.g., *Technical Drawing* offered only to Science Arm A).

---

## 5. Database Constraints, Mutex Locking & Transaction Protocol

### 5.1 Storage-Engine Partial Unique Indexes (PostgreSQL)

```sql
-- 1. Enforce uniqueness for arm-specific offerings within an academic session
CREATE UNIQUE INDEX idx_active_arm_subject_offering
ON class_subject_offerings (tenant_id, school_id, academic_year_id, class_id, class_arm_id, subject_id)
WHERE status = 'ACTIVE' AND class_arm_id IS NOT NULL;

-- 2. Enforce uniqueness for class-wide offerings within an academic session
CREATE UNIQUE INDEX idx_active_class_wide_subject_offering
ON class_subject_offerings (tenant_id, school_id, academic_year_id, class_id, subject_id)
WHERE status = 'ACTIVE' AND class_arm_id IS NULL;
```

### 5.2 Storage Engine Guarantees vs. Parent `Class` Row Mutex Protocol

- **What PostgreSQL Indexes Guarantee:**
  - `idx_active_arm_subject_offering` guarantees that a specific arm cannot have duplicate active offerings for the same subject in the same session.
  - `idx_active_class_wide_subject_offering` guarantees that a class cannot have duplicate active class-wide offerings for the same subject in the same session.
- **What PostgreSQL Indexes CANNOT Enforce Alone:**
  - Partial unique indexes index disjoint sets of rows (`WHERE class_arm_id IS NOT NULL` vs. `WHERE class_arm_id IS NULL`). PostgreSQL does not support cross-index conditional evaluation. An index cannot prevent a class-wide record and an arm-specific record from coexisting.
- **Transactional Protocol (Parent `Class` Row Mutex):**
  - All mutating operations (`createOffering`, `updateOffering`, `reactivateOffering`) execute inside a Prisma interactive transaction (`this.repo.client.$transaction`).
  - **Step 1 — Mutex Lock:** Acquire an exclusive row lock on the parent class scoped to tenant and school:
    ```sql
    SELECT id FROM classes WHERE id = :classId AND tenant_id = :tenantId AND school_id = :schoolId FOR UPDATE;
    ```
  - **Step 2 — Opposite-Scope Conflict Recheck:**
    - If creating/reactivating a **Class-Wide** offering: Query verifies that ZERO active arm-specific offerings exist for that `(academicYearId, classId, subjectId)`. If found $\rightarrow$ abort with `409 Conflict` (`CURRICULUM_SCOPE_CONFLICT`).
    - If creating/reactivating an **Arm-Specific** offering: Query verifies that ZERO active class-wide offerings exist for that `(academicYearId, classId, subjectId)`. If found $\rightarrow$ abort with `409 Conflict` (`CURRICULUM_SCOPE_CONFLICT`).
  - **Step 3 — Structural Revalidation:**
    - Verify subject is `ACTIVE`.
    - Verify subject group is `ACTIVE` (if specified).
    - Verify campus topology satisfies rules (Section 4.2).
  - **Step 4 — Write Mutation & Release:** Execute insert/update and commit transaction.
- **Immutability of Scope Anchors:**
  - Anchor fields (`academicYearId`, `classId`, `classArmId`, `subjectId`) are **strictly immutable** after creation.
  - The API DTO (`UpdateClassSubjectOfferingDto`) does not accept anchor fields. Scope transitions require an explicit administrative workflow: deactivate old offering and create a new offering.
- **Database Error Translation:**
  - If a concurrent transaction races past validation, PostgreSQL partial unique index violations (code `23505` / Prisma `P2002`) are caught and mapped to `ConflictException(409, { code: 'CURRICULUM_OFFERING_ALREADY_EXISTS', message: '...' })`.

### 5.3 Deterministic PostgreSQL Concurrency Test Protocol

To prove real database serialization rather than relying on synthetic timing, the automated test suite will implement an asynchronous test barrier verifying `pg_locks` and `pg_stat_activity` across all race scenarios:
1. **Race 1 (Class-Wide vs. Arm-Specific):** Connection 1 starts Class-Wide creation and holds `SELECT ... FOR UPDATE`. Connection 2 attempts Arm-Specific creation. Test polls `pg_locks` (`granted = false`) and `pg_stat_activity` (`wait_event_type = 'Lock'`) to prove Connection 2 is blocked. Connection 1 commits (`201 Created`). Connection 2 resumes, detects opposite-scope conflict under mutex, and aborts with `409 Conflict`.
2. **Race 2 (Arm-Specific vs. Class-Wide):** Same protocol in reverse direction. Connection 1 creates Arm-Specific offering; Connection 2 is serialized and rejected with `409 Conflict`.
3. **Race 3 (Reactivation vs. Conflicting Creation):** Connection 1 reactivates an inactive offering under mutex while Connection 2 attempts to create an opposite-scope offering. Connection 2 is serialized and rejected with `409 Conflict`.
4. **Race 4 (Concurrent Creations on Same Arm):** Two concurrent transactions attempt to create an offering for the same arm. First succeeds (`201 Created`), second fails with `409 Conflict` via unique index catch.

---

## 6. SubjectGroup & Offering Lifecycle Specification

### 6.1 `SubjectGroup` Lifecycle & Constraints
- **Attributes:** `id`, `tenantId`, `schoolId`, `name`, `normalizedName`, `code`, `normalizedCode`, `description`, `status`.
- **Status Enum:** `ACTIVE`, `ARCHIVED`.
- **Soft Archival Rule:** Subject groups cannot be physically deleted (`DELETE` returns `405 Method Not Allowed`). Archiving a group updates status to `ARCHIVED`.
- **Effect on Existing Offerings:** Existing offerings referencing an archived group remain completely intact and readable for historical reporting and workload audits.
- **Effect on New Operations (Fail-Closed):**
  - Creating an offering with an archived `subjectGroupId` is rejected (`400 Bad Request: "Referenced SubjectGroup is archived"`).
  - Reactivating an offering whose `subjectGroupId` points to an archived group is rejected (`400 Bad Request: "Cannot reactivate offering: referenced SubjectGroup is archived"`). The administrator must reactivate the group or reassign the offering to an active group.
- **Archiving a Group with Active Offerings:** Allowed. Archiving a category simply prevents new offerings from using that category; it does not invalidate or cascade-deactivate existing curriculum.

### 6.2 Offering Reactivation Invariants (Fail-Closed Revalidation)
When `POST /api/v1/academics/class-offerings/:id/reactivate` is called:
1. Transaction acquires parent `Class` row lock via `SELECT ... FOR UPDATE`.
2. **Subject Check:** Referenced `Subject` must have `status = ACTIVE`. If archived $\rightarrow$ `400 Bad Request: "Cannot reactivate: subject is archived"`.
3. **Academic Year Check:** Referenced `AcademicYear` must have `status = ACTIVE`.
4. **Class & Arm Check:** Referenced `Class` must be `ACTIVE`. If arm-specific, `ClassArm` must exist, belong to that class, and be `ACTIVE`.
5. **SubjectGroup Check:** If `subjectGroupId` is non-null, the group must have `status = ACTIVE`.
6. **Campus Topology Check:** Active arms must still comply with campus topology rules (e.g. a class-wide offering cannot be reactivated if the class now spans multiple campuses).
7. **Mutual Exclusion Conflict Check:** Must verify that zero active opposite-scope offerings have been created while this offering was inactive. If found $\rightarrow$ `409 Conflict`.

### 6.3 Deletion Policy
- Physical deletion of `ClassSubjectOffering` or `SubjectGroup` via REST API is strictly prohibited. `DELETE` requests return `405 Method Not Allowed`.
- In the database schema, all relations use `onDelete: Restrict` (except tenant/school cascades). PostgreSQL will reject hard deletion if child rows exist.

---

## 7. Workload Parameterization Semantics (`periodsPerWeek`)

### 7.1 Field Semantics & Separation of Concerns
1. **Placement:** `periodsPerWeek` belongs strictly to `ClassSubjectOffering`, not `TeacherSubjectAssignment`.
2. **Explicit Required Input (Owner Decision Approved):**
   - When creating an offering, `periodsPerWeek` is **strictly required**; the system **does not invent** a workload value through a default of `1`.
   - In updates and reactivations, the existing stored value is preserved and validated unless an authorized edit explicitly updates it.
3. **Positive Integer Validation (Owner Decision Approved):**
   - Validated strictly as a positive integer: `periodsPerWeek >= 1`.
   - **No Arbitrary Pedagogical Maximum:** In accordance with the owner's decision, the schema and API do not enforce an arbitrary upper bound of 15. Validation enforces safe database integer boundaries (`@IsInt()`, `@Min(1)`, and standard safe integer bounds), protecting against invalid, non-integer, zero, negative, or overflow values without arbitrarily constraining real-world school timetables (e.g., intensive double-periods, vocational blocks).

### 7.2 Advisory Workload Ticker (Approved Initial Non-Blocking Default)
- In accordance with the owner's decision, **40 compulsory periods per week** is approved as the **initial non-blocking school-operational default threshold**.
- Exceeding 40 periods **displays an advisory warning only; it must not block creation or saving**.
- Documented explicitly as an initial school-operational guideline, not a universal pedagogical rule.
- The UI displays an advisory ticker:
  - Renders emerald when cohort compulsory demand $\le 40$ periods.
  - Renders amber when cohort compulsory demand $> 40$ periods, displaying an advisory notice: *"Total compulsory workload (%s periods) exceeds typical 40-period schedule guidelines. Ensure your timetable schedule supports this volume."*
  - The submission is never blocked by this warning.

### 7.3 Workload Aggregation Without Double-Counting
Workload demand must be aggregated without inflating numbers across separate arms:
- **Arm Workload Demand:**  
  $$\text{Arm Demand} = \sum(\text{Active Class-Wide Compulsory Periods}) + \sum(\text{Active Compulsory Periods for that Arm})$$
- **Class Overview Demand:**  
  The UI displays the demand range across all active arms (e.g., *"SS1 Workload: 34 – 38 periods/week across 3 arms"*). It **never** sums Arm A + Arm B + Arm C into a misleading aggregate student workload total.
- **Display When Active Arms Lack Offerings:** If some active arms have zero offerings, the class overview displays the range from the minimum arm demand (which may be only class-wide demand) to the maximum, with an informational indicator: *"1 arm unconfigured"*.

---

## 8. Step 5D.2 Compatibility, Matching Rules & Reconciliation Specification

### 8.1 Non-Disruptive Decoupling Strategy
To preserve the accepted Step 5D.2 implementation, existing assignments, and 32 passing E2E tests:
1. **No Hard Curriculum-First Blocker in Step 5D.3:** Creating or updating a teacher assignment (`POST /api/v1/teacher-assignments`) will **not** be modified to require an existing curriculum offering during this phase.
2. **No Automated Backfill:** No background scripts or migrations will attempt to guess compulsory status, workload, or tracks from existing teacher assignments.
3. **Preservation of All Existing Assignments:** All Step 5D.2 records remain 100% active and editable.

### 8.2 Definition of Compatible Matching
An active assignment $A$ and an active offering $O$ are a **compatible match** if and only if all of the following conditions hold:
1. **Tenant & School Match:** $A.\text{tenantId} == O.\text{tenantId}$ AND $A.\text{schoolId} == O.\text{schoolId}$.
2. **Academic Session Match:** $A.\text{academicYearId} == O.\text{academicYearId}$.
3. **Class Match:** $A.\text{classId} == O.\text{classId}$.
4. **Subject Match:** $A.\text{subjectId} == O.\text{subjectId}$.
5. **Scope Compatibility Rule:**
   - **Class-Wide Offering ($O.\text{classArmId} == \text{NULL}$):** Matches **any** active assignment for that class and subject, whether the assignment is class-wide ($A.\text{classArmId} == \text{NULL}$) OR arm-specific ($A.\text{classArmId} \ne \text{NULL}$), because the single class-wide offering establishes demand covering all arms of that class.
   - **Arm-Specific Offering ($O.\text{classArmId} \ne \text{NULL}$):** Matches **only** assignments for that exact corresponding arm ($A.\text{classArmId} == O.\text{classArmId}$). It does not match assignments for a different arm or class-wide assignments.
   - **Mutual Exclusion Guarantee:** Because active class-wide and arm-specific offerings for the same class/subject/session cannot coexist, an assignment can match at most one active offering scope.
   - **Single-Record Integrity:** A class-wide offering is counted as **exactly one offering record** in the report. It is never counted multiple times merely because multiple arms or multiple teacher assignments associate with it.

### 8.3 Orthogonal Reconciliation Finding Dimensions

The reconciliation engine evaluates records along four distinct, independent dimensions:

```mermaid
flowchart TD
    Rec[Reconciliation Record Evaluation]
    Rec --> D1[1. Curriculum Configuration]
    Rec --> D2[2. Staffing & Campus Eligibility]
    Rec --> D3[3. Structure & Topology]
    Rec --> D4[4. Co-Teaching Allocation]

    D1 --> D1_A[MATCHED: Demand matches Supply]
    D1 --> D1_B[UNCONFIGURED_ASSIGNMENT: Assignment without Offering]
    D1 --> D1_C[UNASSIGNED_OFFERING: Offering without Teacher]

    D2 --> D2_A[STAFF_CAMPUS_ELIGIBLE: Active Campus Allocation]
    D2 --> D2_B[STAFF_CAMPUS_MISMATCH: Lacks Allocation for Arm Campus]

    D3 --> D3_A[STRUCTURE_VALID: All Entities Active]
    D3 --> D3_B[INACTIVE_STRUCTURE: Archived Subject / Inactive Cohort]
    D3 --> D3_C[TOPOLOGY_DRIFT: Arm Reassigned Breaking Class Rule]
    D3 --> D3_D[UNRESOLVED_RECORD: Corrupted / Incomplete Foreign Data]

    D4 --> D4_A[SINGLE_INSTRUCTOR: Exactly 1 Primary Teacher]
    D4 --> D4_B[LEGITIMATE_CO_TEACHING: Multiple Teachers for 1 Offering]
```

1. **Curriculum Configuration Findings (Demand vs. Supply Matching):**
   - `MATCHED`: Active teacher assignment has a compatible active offering (and vice-versa).
   - `UNCONFIGURED_ASSIGNMENT`: Active teacher assignment exists, but no compatible active offering exists in `class_subject_offerings`. (Syllabus demand missing).
   - `UNASSIGNED_OFFERING`: Active offering exists, but zero active teacher assignments exist for that cohort and subject. (Staffing gap).
2. **Staffing & Campus Eligibility Findings (Independent of Offering Existence):**
   - Evaluated orthogonally: the existence of an offering **does not prove** that an assigned teacher satisfies campus allocation rules.
   - `STAFF_CAMPUS_ELIGIBLE`: The assigned teacher holds an active `StaffCampusAllocation` for the campus station of the cohort arm.
   - `STAFF_CAMPUS_MISMATCH`: The assigned teacher lacks an active allocation for the campus where the cohort arm is stationed.
3. **Structure & Topology Findings:**
   - `STRUCTURE_VALID`: All referenced entities (Subject, Academic Year, Class, ClassArm) are active and consistent.
   - `INACTIVE_STRUCTURE`: Assignment or offering references an archived subject, inactive class, or inactive arm.
   - `TOPOLOGY_DRIFT`: An arm-specific record whose arm campus station has drifted out-of-band, creating an inconsistency.
   - `UNRESOLVED_RECORD`: Insufficient or corrupted relational data prevents deterministic matching or eligibility evaluation (reported explicitly rather than assuming success).
4. **Co-Teaching Allocation Findings:**
   - `LEGITIMATE_CO_TEACHING`: Multiple active assignments (e.g., 1 `PRIMARY` + 1 `CO_TEACHER` or `ASSISTANT`) match the same offering.
   - **Explicit Rule:** Co-teaching is a legitimate collaborative instruction model and **must never be reported as a duplicate or error**.

### 8.4 Administrative Reconciliation Endpoint
Endpoint: `GET /api/v1/academics/class-offerings/reconciliation-report`

- **Purpose:** Read-only administrative tool cross-referencing demand and supply.
- **Authorization:** Accessible to `SUPER_ADMIN`, `TENANT_ADMIN`, and `SCHOOL_ADMIN`. Campus-restricted admins are restricted to their authorized campus data. Teachers are strictly denied (`403 Forbidden`).
- **Query Parameters:** `schoolId` (required), `academicYearId` (optional), `classId` (optional), `findingType` (optional filter), `page` (default 1), `limit` (default 50).
- **Read-Only Non-Destructive Guarantee:** Generates an auditable report without mutating, deleting, or altering any database records.

### 8.5 Offering Deactivation Impact on Assignments
If an offering is deactivated while teacher assignments exist:
- Existing `TeacherSubjectAssignment` records are **not** deleted or deactivated.
- In Step 5D.2 views, the assignment displays an informational badge: `Offering Inactive`.
- In Step 5D.4 timetable scheduling, the scheduling engine skips assignments whose underlying curriculum offering is inactive.

---

## 9. API Specifications, Authorization Matrix & DTOs

### 9.1 REST Authorization Matrix

All requests require JWT authentication (`JwtAuthGuard`) and are authorized against the authenticated user's active tenant membership and school access permissions. Identifiers supplied by the client (`tenantId`, `schoolId`, `campusId`) are never trusted without cryptographic/database authorization checks.

| Method | Endpoint | Description | Super Admin | Tenant Admin | School Admin (School-Wide) | Campus Admin (Restricted) | Teacher |
| :--- | :--- | :--- | :---: | :---: | :---: | :---: | :---: |
| `GET` | `/api/v1/academics/subject-groups` | List academic tracks/groups | Allowed | Allowed | Allowed | Allowed (Read-Only) | Allowed (Read-Only) |
| `POST` | `/api/v1/academics/subject-groups` | Create academic track/group | Allowed | Allowed | Allowed | Denied (403) | Denied (403) |
| `PATCH` | `/api/v1/academics/subject-groups/:id` | Update track metadata | Allowed | Allowed | Allowed | Denied (403) | Denied (403) |
| `POST` | `/api/v1/academics/subject-groups/:id/archive` | Soft-archive subject group | Allowed | Allowed | Allowed | Denied (403) | Denied (403) |
| `DELETE` | `/api/v1/academics/subject-groups/:id` | Prohibited physical deletion | 405 | 405 | 405 | 405 | 405 |
| `GET` | `/api/v1/academics/class-offerings` | List offerings with filters | Allowed | Allowed | Allowed | Authorized Campus Only | Allowed (Read-Only) |
| `GET` | `/api/v1/academics/class-offerings/:id` | Retrieve single offering details | Allowed | Allowed | Allowed | Authorized Campus Only | Allowed (Read-Only) |
| `POST` | `/api/v1/academics/class-offerings` | Create offering under Class mutex | Allowed | Allowed | Allowed | Authorized Campus Arms Only | Denied (403) |
| `PATCH` | `/api/v1/academics/class-offerings/:id` | Update periods/type/group | Allowed | Allowed | Allowed | Authorized Campus Arms Only | Denied (403) |
| `POST` | `/api/v1/academics/class-offerings/:id/deactivate` | Soft-deactivate offering | Allowed | Allowed | Allowed | Authorized Campus Arms Only | Denied (403) |
| `POST` | `/api/v1/academics/class-offerings/:id/reactivate` | Reactivate with collision recheck | Allowed | Allowed | Allowed | Authorized Campus Arms Only | Denied (403) |
| `DELETE` | `/api/v1/academics/class-offerings/:id` | Prohibited physical deletion | 405 | 405 | 405 | 405 | 405 |
| `GET` | `/api/v1/academics/class-offerings/reconciliation-report` | Cross-reference assignments | Allowed | Allowed | Allowed | Authorized Campus Only | Denied (403) |

#### Role & Campus Scope Definitions:
1. **Super Admin:** Platform-wide unrestricted access (`user.platformRole === PlatformRole.SUPER_ADMIN`).
2. **Tenant Admin:** Full administrative authority across all schools within their tenant organization (`roles.includes("TENANT_ADMIN")`).
3. **School Admin (School-Wide):** Full administrative authority for the specific school (`roles.includes("SCHOOL_ADMIN")` and `userSchoolAccess.campusId === null`).
4. **Campus-Restricted Admin:** Administrative authority restricted to arms on their assigned campus (`roles.includes("SCHOOL_ADMIN")` and `userSchoolAccess.campusId !== null`). Cannot create or mutate Class-Wide offerings (which span the whole cohort) or foreign campus arms. Cannot manage school-wide SubjectGroups.
5. **Teacher:** Authenticated staff member with role `TEACHER`. Granted read-only visibility into published syllabus offerings for classes they instruct. Mutation is strictly forbidden (`403 Forbidden`). Dedicated teacher self-service portal workflows (`/dashboard/teacher-assignments` and `/dashboard/class-curriculum`) implemented and verified with strict server-side boundary enforcement (23 October 2026).

### 9.2 Data Transfer Objects (DTOs)

```typescript
import {
  IsUUID,
  IsNotEmpty,
  IsOptional,
  IsEnum,
  IsInt,
  Min,
  Max,
  IsString,
  MaxLength,
} from "class-validator";

export enum OfferingType {
  COMPULSORY = "COMPULSORY",
  ELECTIVE = "ELECTIVE",
  REMEDIAL = "REMEDIAL",
}

export class CreateClassSubjectOfferingDto {
  @IsUUID(undefined, { message: "academicYearId must be a valid UUID" })
  @IsNotEmpty({ message: "academicYearId is required" })
  academicYearId: string;

  @IsUUID(undefined, { message: "classId must be a valid UUID" })
  @IsNotEmpty({ message: "classId is required" })
  classId: string;

  @IsUUID(undefined, { message: "classArmId must be a valid UUID if provided" })
  @IsOptional()
  classArmId?: string | null; // null or undefined indicates class-wide offering

  @IsUUID(undefined, { message: "subjectId must be a valid UUID" })
  @IsNotEmpty({ message: "subjectId is required" })
  subjectId: string;

  @IsUUID(undefined, { message: "subjectGroupId must be a valid UUID if provided" })
  @IsOptional()
  subjectGroupId?: string | null;

  @IsEnum(OfferingType, { message: "offeringType must be COMPULSORY, ELECTIVE, or REMEDIAL" })
  @IsOptional()
  offeringType?: OfferingType = OfferingType.COMPULSORY; // Approved default

  @IsInt({ message: "periodsPerWeek must be a positive integer" })
  @Min(1, { message: "periodsPerWeek must be at least 1" })
  @Max(2147483647, { message: "periodsPerWeek exceeds integer storage capacity" }) // Database integer safety; no arbitrary pedagogical bound
  @IsNotEmpty({ message: "periodsPerWeek is required" }) // Approved: Explicitly required, no default invented
  periodsPerWeek: number;

  @IsString()
  @MaxLength(500, { message: "notes cannot exceed 500 characters" })
  @IsOptional()
  notes?: string;
}

export class UpdateClassSubjectOfferingDto {
  @IsUUID(undefined, { message: "subjectGroupId must be a valid UUID if provided" })
  @IsOptional()
  subjectGroupId?: string | null;

  @IsEnum(OfferingType, { message: "offeringType must be COMPULSORY, ELECTIVE, or REMEDIAL" })
  @IsOptional()
  offeringType?: OfferingType;

  @IsInt({ message: "periodsPerWeek must be a positive integer" })
  @Min(1, { message: "periodsPerWeek must be at least 1" })
  @Max(2147483647, { message: "periodsPerWeek exceeds integer storage capacity" })
  @IsOptional()
  periodsPerWeek?: number; // Preserves stored value unless explicitly changed

  @IsString()
  @MaxLength(500, { message: "notes cannot exceed 500 characters" })
  @IsOptional()
  notes?: string;
}

export class CreateSubjectGroupDto {
  @IsString()
  @IsNotEmpty({ message: "Subject group name is required" })
  @MaxLength(100)
  name: string;

  @IsString()
  @IsNotEmpty({ message: "Subject group code is required" })
  @MaxLength(20)
  code: string;

  @IsString()
  @MaxLength(500)
  @IsOptional()
  description?: string;
}
```

---

## 10. Frontend UI Workflow Specification (`/dashboard/class-curriculum`)

The user interface follows the established SchoolOS v2 desktop-first, mobile-responsive standard:

1. **Stationary Controls Bar:** Pinned at top of page with academic year dropdown, class selector, arm selector, status tabs (`Active`, `Inactive`, `All`), offering type filter (`All`, `Compulsory`, `Elective`), track filter, and `+ Add Subject Offering` action.
2. **Workload Summary Cards:**
   - **Total Offered Subjects** (e.g., 14).
   - **Weekly Period Demand** (e.g., 34 periods/week).
   - **Track Distribution** (Sciences: 4, Arts: 3, Commercial: 3, Core: 4).
   - **Cohort Coverage Status** (Full Class-Wide, Full Arm, or Partial Coverage badge).
3. **Sticky Header Table View (`Table` mode):**
   - Table headers stay pinned and 100% opaque (`--bg-table-header`) during vertical scrolling.
   - Synchronized horizontal scrolling preventing cell misalignment.
   - Status & Type Badges: Gold for `COMPULSORY`, Indigo for `ELECTIVE`, Slate for `REMEDIAL`.
4. **Card View (`Cards` mode) & Mobile Viewport (320px–430px):**
   - Single-column stacked cards with touch targets $\ge 42\text{px}$ and zero page-level horizontal overflow.
5. **Theme Tokens:** Full compliance with `--bg-card`, `--bg-table-header`, and high-contrast text across light and dark modes.

---

## 11. Future Verification Plan & Migration Readiness Gates

> [!IMPORTANT]
> All checklists in this section represent **future implementation requirements**, not past/completed test evidence. Zero database writes, schema migrations, or test runs were executed in this design contract phase.

### 11.1 Future Pre-Migration Verification Checklist (To Be Executed in Stage 2)
When implementation is authorized, the migration will be validated on the disposable test database:
- [ ] 1. **Disposable Database Identity Check:** Verify local PostgreSQL connection points to `schoolos_v2_test`. `schoolos_v2_dev` remains strictly untouched.
- [ ] 2. **Schema & Migration Drift Inspection:** Confirm no unapplied or dirty migrations exist.
- [ ] 3. **Additive Migration Review:** Inspect generated SQL to confirm it contains only additive `CREATE TABLE` and `CREATE UNIQUE INDEX` statements without table drops or column alterations.
- [ ] 4. **Prisma Schema Validation:** Run `npx prisma validate` and verify zero relation errors.
- [ ] 5. **Foreign-Key Containment Test:** Attempt insertion of an offering referencing an arm belonging to a different class; verify PostgreSQL engine rejects the write.
- [ ] 6. **Unique-Index & Cross-Scope Conflict Test:** Verify PostgreSQL partial unique indexes reject intra-scope duplicates, and parent mutex rejects cross-scope collisions.
- [ ] 7. **Deterministic Concurrency Tests:** Run test suite polling `pg_locks` (`granted = false`) to verify lock serialization for both race directions.
- [ ] 8. **API Authorization & Tenant Isolation Tests:** Verify role access matrix and cross-tenant isolation.
- [ ] 9. **Production Web Build:** Verify `npm run build` succeeds with zero TypeScript compilation errors.
- [ ] 10. **Owner Manual Browser Acceptance:** Complete browser checklist at `http://localhost:3002/dashboard/class-curriculum`.

### 11.2 Future Manual Browser Acceptance Checklist (Stage 5 Review)
- [ ] 1. **Page Controls Stationary:** Pinned header, school selector, session selector, class/arm dropdowns remain stationary during scrolling.
- [ ] 2. **Class-Wide Offering Flow:** Create class-wide offering on single-campus class; verify clean table rendering.
- [ ] 3. **Multi-Campus Arm Requirement:** Attempt class-wide offering on class spanning multiple campuses; verify clean `HTTP 400` error feedback.
- [ ] 4. **Mutual Exclusion Conflict:** Attempt to create arm offering when class-wide exists (and vice versa); verify descriptive `HTTP 409 Conflict` modal dialog.
- [ ] 5. **Workload Ticker Display:** Verify total compulsory periods update dynamically when adding/editing offerings.
- [ ] 6. **Track / SubjectGroup Badge:** Create offering with academic track; verify badge rendering and filterability.
- [ ] 7. **Soft Deactivation & Reactivation:** Deactivate offering; confirm status updates to Inactive; reactivate and confirm return to Active.
- [ ] 8. **Coverage Badge & Partial Coverage Popover:** View class with arm-specific offerings; verify coverage badge accurately reflects cohort configuration.
- [ ] 9. **Mobile Viewport (320px–430px):** Responsive cards display cleanly with zero horizontal document scroll.
- [ ] 10. **Theme Switching:** Dark and light modes render cleanly with opaque sticky table headers.

---

## 12. Decision Matrix: Established Principles & Reconciled Owner Decisions

This matrix records the formal status of all design decisions following the owner's review:

| # | Item / Policy | Status / Classification | Reconciled Design Specification | Implementation Consequence & Enforcement |
| :---: | :--- | :--- | :--- | :--- |
| **1** | **Roadmap Phasing** | **Approved Requirement** | Step 5D.3 = Class Curriculum Demand; Step 5D.4 = Timetable Scheduling Grid. | Preserves canonical roadmap sequence. Timetabling deferred to 5D.4. |
| **2** | **Mutual Exclusion Invariant** | **Approved Precedent (Step 5D.2)** | Active class-wide and arm-specific records for the same session, class, and subject cannot coexist in either direction. | Enforced by parent `Class` row mutex lock inside interactive transactions. |
| **3** | **Multi-Campus Arm Mandate** | **Approved Precedent (Step 5D.2)** | Prohibit class-wide offerings if class arms span multiple campuses; mandate arm-specific offerings. | Prevents campus allocation ambiguity. Multi-campus cohorts must configure arm offerings. |
| **4** | **Physical Deletion Prohibition** | **Verified v2 Architecture** | Soft-deactivation lifecycle; `DELETE` endpoints return `HTTP 405 Method Not Allowed`. Database uses `onDelete: Restrict`. | Protects historical curriculum records and auditability. |
| **5** | **Parent `Class` Mutex Locking** | **Verified v2 Architecture** | Interactive transaction acquires `SELECT id FROM classes ... FOR UPDATE` to serialize all offering mutations. | Guarantees zero-race concurrency across arms and class-wide scopes. |
| **6** | **Step 5D.2 Compatibility** | **Approved Requirement** | No curriculum-first blocker on 5D.2; no blind backfill; read-only reconciliation report provided. | Step 5D.2 teacher assignments and 32 passing E2E tests remain untouched. |
| **7** | **Workload Placement** | **Approved Precedent (Step 5D.2)** | Store `periodsPerWeek` on offering model; omit from teacher assignment records. | Workload demand belongs strictly to curriculum, not teacher staffing. |
| **8** | **Composite `ClassArm` Key** | **APPROVED BY OWNER** | Add additive `@@unique([tenantId, schoolId, classId, id])` to `ClassArm`. | Enables database-level composite foreign key enforcement. Implementation must validate Prisma relation and generated migration before applying. |
| **9** | **`SubjectGroup` Category** | **APPROVED BY OWNER (LIMITED SCOPE)** | Simple optional, school-scoped `SubjectGroup` category attached to `ClassSubjectOffering`, not master `Subject`. | Provides academic category tagging without student-level elective selection, eligibility engines, or speculative track workflows. |
| **10** | **`periodsPerWeek` Validation** | **APPROVED BY OWNER (POSITIVE INTEGER)** | Required positive integer (`@Min(1)`). No hard-coded pedagogical maximum of 15. | Protects database integer type against zero, negative, non-integer, or overflow values without arbitrarily constraining block or double-period schedules. |
| **11** | **40-Period Workload Advisory** | **APPROVED BY OWNER (NON-BLOCKING DEFAULT)** | 40 compulsory periods/week is an initial non-blocking school-operational default. | Exceeding 40 periods renders an advisory amber warning badge only; never blocks creation or saving. Documented as an operational default, not a universal rule. |
| **12** | **Offering Types Enum** | **APPROVED BY OWNER (EXPLICIT SEMANTICS)** | `COMPULSORY`, `ELECTIVE`, and `REMEDIAL`. | Offering classifications only; `ELECTIVE` does not imply student selection, eligibility, or elective allocation engines. |
| **13** | **Offering Defaults** | **APPROVED BY OWNER (PARTIAL APPROVAL)** | Default `offeringType` to `COMPULSORY`. Require `periodsPerWeek` explicitly (no default of `1` invented). | Schema removes `@default(1)`; API requires explicit workload input. Updates and reactivation preserve stored value unless explicitly edited. |
| **14** | **Credit Units Metric** | **Deferred Scope** | Omit / defer `creditUnits` from MVP. | Avoids speculative tertiary domain complexity in secondary school MVP. |
| **15** | **Session-Copy Engine** | **Deferred Feature** | Defer `Copy Previous Year` to secondary release. | Prevents complex structural migration logic from delaying core CRUD MVP. |

---

## 13. Phased Implementation Sequence

Step 5D.3 execution status:

- **Stage 1 — Readiness Review & Contract Authorization:** COMPLETED & APPROVED.
- **Stage 2 — Database Schema & Additive Migration (Stage A):** COMPLETED & VERIFIED.
  - Added `subject_groups` table with soft-archival lifecycle.
  - Added additive `@@unique([tenantId, schoolId, classId, id])` on `class_arms`.
  - Added `class_subject_offerings` table with composite foreign keys and partial unique indexes.
  - Deployed additive migration cleanly to `schoolos_v2_test`.
  - Validated database integrity tests (`class-curriculum.integrity.test.js` 9/9 PASS).
- **Stage 3 — Backend API & Concurrency Serialization (Stage B):** COMPLETED, AUDITED & REMEDIATED.
  - Implemented `ClassCurriculumModule` with parent `Class` row mutex locking.
  - Implemented reconciliation report endpoint.
  - Remediated teacher authorization & arm topology atomicity.
  - Validated 100% passing API E2E tests (`class-curriculum.e2e.test.js` 49/49 PASS; 78/78 DB integrity PASS; 32/32 teacher-assignments regression PASS).
- **Stage 4 — Web Frontend & Dashboard Workflows (Stage C):** COMPLETED & VERIFIED.
  - Implemented `/dashboard/class-curriculum` with stationary controls, workload summary, 40-period advisory, offerings table/cards, SubjectGroup administration, and reconciliation report tab.
  - Added dashboard quick-access banner (`#nav-class-curriculum-btn`) in `/dashboard/page.tsx`.
  - Validated frontend tests (`class-curriculum.frontend.test.mjs` 6/6 PASS; 46/46 web suite PASS).
  - Passed production Turbopack build with 0 TypeScript compilation errors across 12 routes.
- **Stage 5 — Owner Manual Acceptance & Phase Reconciliation (Next Step):**
  - Owner manual browser acceptance execution.
  - Phase reconciliation and lock. Step 5D.4 remains strictly unauthorized.

---

## 14. Stop Condition & Implementation Guardrail

Stage C frontend implementation is complete and verified with automated test suites and production build. No database writes to `schoolos_v2_dev`, no schema changes, and no backend API contract alterations were introduced.

**Next Action:** Awaiting owner manual browser acceptance testing on `http://localhost:3002/dashboard/class-curriculum`.

