# SchoolOS v2 — CBT Publishing Permissions & Approval Workflow — Authoritative Design Contract

> **DOCUMENT STATUS:** **AUTHORITATIVE DESIGN CONTRACT (READINESS REVIEW COMPLETE — PENDING OWNER APPROVAL)**  
> **Preceding Baseline:** Branch `main` at commit [`82999df`](file:///c:/Users/gbemi/OneDrive/Desktop/schoolOS-v2) (`docs(roadmap): reconcile post-Step 5F roadmap and sequence Step 5G readiness gate`)  
> **Previous Acceptance Checkpoint:** Commit [`f30247a`](file:///c:/Users/gbemi/OneDrive/Desktop/schoolOS-v2) (Step 5F manual browser acceptance confirmed for assessment-component linking & publishing)  
> **Target Database:** `schoolos_v2_test` (44 tables, 14 applied migrations; `schoolos_v2_dev` strictly frozen at 21 tables)  
> **Scope Boundary:** Architectural contract and technical specification only. **Zero application code, schema alterations, migrations, database writes, or runtime behavior modifications are authorized by this document.**

---

## 1. Executive Summary & Problem Formulation

### 1.1 Context & Objective
In Step 5F, SchoolOS v2 established the core Computer-Based Testing (CBT) Examination Engine, enabling teachers to draft objective tests, manage questions, link exams 1:1 to authoritative Gradebook `AssessmentComponent` records, and publish tests for candidate delivery. Under the baseline Step 5F implementation, any teacher with an active `PRIMARY` cohort assignment could directly publish their examination.

In institutional environments, academic assessment governance frequently requires strict quality control, pedagogical oversight, and syllabus verification prior to test activation. This design contract defines a **pluggable, school-level CBT Publishing Permissions & Approval Workflow** supporting two operational policies:
1. `DIRECT_PUBLISH`: Authorized teachers may directly publish their examinations once mathematically balanced and linked.
2. `REQUIRE_APPROVAL`: Examinations must be submitted by teachers to an administrative queue for formal review, where authorized administrators may either approve (and publish) or return the exam with mandatory correction feedback.

### 1.2 Architectural Decoupling from Step 5G
This design contract governs **upstream examination authoring, lifecycle state transitions, and publication governance**. It is strictly decoupled from **Step 5G (CBT-to-Gradebook Integration Pipeline)**:
- This document does **not** ingest scores into the Gradebook, modify `AssessmentScore`, or create `SubjectResult` entries.
- By stabilizing examination publishing governance here, Step 5G is guaranteed that any exam producing candidate scores has been cleared in strict accordance with the institution's publication policy.

```mermaid
flowchart TD
    subgraph Governance["CBT Publication Governance (Item 1 — This Contract)"]
        direction TB
        POLICY["School Policy: DIRECT_PUBLISH vs REQUIRE_APPROVAL<br/>(Admin Controlled)"]
        TEACHER["Teacher CBT Studio"] --> DRAFT["Exam in DRAFT"]
        DRAFT -->|Direct Publish Policy| PUB["PUBLISHED Exam<br/>(Snapshots Frozen)"]
        DRAFT -->|Require Approval Policy| SUB["Submit for Review"]
        SUB --> QUEUE["Admin Approval Queue<br/>(Status: PENDING_APPROVAL)"]
        QUEUE -->|Admin Rejection| RET["RETURNED_FOR_CORRECTION<br/>(Mandatory Reason)"]
        RET -->|Teacher Revision| SUB
        QUEUE -->|Admin Approval| APP["APPROVED / PUBLISHED"]
    end

    subgraph Step5G["Step 5G: CBT-to-Gradebook Ingestion (Future Scope)"]
        PUB -.->|Closed Exam Scores| ING["Gradebook Ingestion Pipeline"]
        ING -.->|ScoreProvenance: CBT| GB["AssessmentScore / SubjectResult"]
    end
```

---

## 2. Forensic Inspection of Existing Architecture

To ground this design in empirical reality rather than assumptions, the existing codebase was thoroughly audited:

| Domain | File / Module | Verified Existing Implementation | Design Implication |
| :--- | :--- | :--- | :--- |
| **CBT Models & States** | [`schema.prisma`](file:///c:/Users/gbemi/OneDrive/Desktop/schoolOS-v2/packages/database/prisma/schema.prisma#L1368-L1434) | `CBTExamStatus`: `DRAFT`, `PUBLISHED`, `ACTIVE`, `CLOSED`, `ARCHIVED`. Model `CBTExam` maps to `acd_cbt_exams`. Has `authorId` (StaffProfile FK), `assessmentComponentId`, snapshots `publishedPayload` / `presentationPayload`. | Currently lacks intermediate approval states (`PENDING_APPROVAL`, `APPROVED`, `RETURNED_FOR_CORRECTION`). Must be extended cleanly. |
| **Identity & Scoping** | [`jwt-auth.guard.ts`](file:///c:/Users/gbemi/OneDrive/Desktop/schoolOS-v2/apps/api/src/modules/identity/guards/jwt-auth.guard.ts), `auth.service.ts` | JWT derives `sub` (userId), `email`, and `platformRole`. Tenant membership and school access are verified per request against database records. | Tenant isolation must be maintained via composite keys `[tenantId, schoolId, id]` across all new endpoints. |
| **Role Primitives** | [`Role`](file:///c:/Users/gbemi/OneDrive/Desktop/schoolOS-v2/packages/database/prisma/schema.prisma#L375-L392), [`cbt-exam.service.ts`](file:///c:/Users/gbemi/OneDrive/Desktop/schoolOS-v2/apps/api/src/modules/cbt/services/cbt-exam.service.ts#L40-L131) | System recognizes `SUPER_ADMIN` (platform), `TENANT_ADMIN`, `SCHOOL_ADMIN`, and `TEACHER`. Admin authority is verified by role assignments or `PlatformRole.SUPER_ADMIN`. | Only `SUPER_ADMIN`, `TENANT_ADMIN`, and `SCHOOL_ADMIN` may configure policy or approve examinations. |
| **Teacher Authorization** | [`cbt.repository.ts`](file:///c:/Users/gbemi/OneDrive/Desktop/schoolOS-v2/apps/api/src/modules/cbt/repositories/cbt.repository.ts#L65-L100) | `findPrimaryTeacherAssignment`: requires active `StaffProfile`, active status, and `role: PRIMARY` in `TeacherSubjectAssignment` for (`academicYearId`, `subjectId`, `classId`, `classArmId`). | Teachers can only submit or edit exams for cohorts where they hold active primary teaching assignments. |
| **Audit Logging** | [`schema.prisma`](file:///c:/Users/gbemi/OneDrive/Desktop/schoolOS-v2/packages/database/prisma/schema.prisma#L483-L502), [`cbt-publication.service.ts`](file:///c:/Users/gbemi/OneDrive/Desktop/schoolOS-v2/apps/api/src/modules/cbt/services/cbt-publication.service.ts#L219) | `SecurityAuditLog` handles auth/identity events; `WorkflowAuditLog` handles Gradebook workflows. CBT currently only emits unstructured NestJS logger messages (`[CBT AUDIT]`). | A structured, queryable `CBTAuditLog` table is required to persist actor, action, previous/new status, reasons, and school scope. |
| **Configuration Patterns** | [`schema.prisma`](file:///c:/Users/gbemi/OneDrive/Desktop/schoolOS-v2/packages/database/prisma/schema.prisma#L1089-L1113) | `AcademicGradingConfig` provides an established pattern for school-specific settings, bound to `tenantId` and `schoolId` with unique constraints. | A dedicated, lightweight `CBTSchoolConfig` model follows established conventions. |
| **Publication Validation** | [`cbt-publication.service.ts`](file:///c:/Users/gbemi/OneDrive/Desktop/schoolOS-v2/apps/api/src/modules/cbt/services/cbt-publication.service.ts#L25-L155) | 8-step server-authoritative validation: active assignment check, draft status check, question count $\ge 1$, objective questions only, 1:1 `AssessmentComponent` linkage, mathematical mark match (`exam.totalMarks === component.maxScore === sum(question.points)`), date checks, and presentation snapshot sanitization (stripping `isCorrect` & `explanation`). | **Non-negotiable Step 5F baseline.** These validations must run during both direct publication and administrative approval/publication. |
| **Reusable Workflow Precedent** | [`gradebook-workflow.service.ts`](file:///c:/Users/gbemi/OneDrive/Desktop/schoolOS-v2/apps/api/src/modules/gradebook-workflow/services/gradebook-workflow.service.ts#L320-L450) | `GradebookSubmission` uses `WorkflowStatus` (`DRAFT` $\rightarrow$ `SUBMITTED` $\rightarrow$ `APPROVED` / `REJECTED` $\rightarrow$ `PUBLISHED`), mandatory rejection reasons, and row-level mutex locking. | Provides a proven, mature template for the CBT approval workflow implementation. |

---

## 3. Authoritative Design Specification

### 3.1 School-Level CBT Publishing Policy (Section A)

#### 3.1.1 Policy Modes
Each school in a tenant operates under one of two mutually exclusive policy modes:
1. `DIRECT_PUBLISH`:
   - Authorized teachers holding an active `PRIMARY` cohort assignment may author and immediately publish their CBT examinations directly.
   - Preserves complete functional parity with the Step 5F accepted browser workflow.
2. `REQUIRE_APPROVAL`:
   - Teachers may draft and balance examinations, but cannot directly publish them.
   - When authoring is complete, teachers submit the examination for administrative review.
   - Only authorized school administrators (`SCHOOL_ADMIN`, `TENANT_ADMIN`, `SUPER_ADMIN`) can approve or return examinations.

#### 3.1.2 Administrative Governance & Privilege Isolation
- **Configuration Authority:** Only users holding `SUPER_ADMIN`, `TENANT_ADMIN`, or `SCHOOL_ADMIN` authority in the target school may read or update the school's CBT policy.
- **Strict Role Gating:** Teachers attempting to update policy or approve submissions receive an immediate `403 Forbidden` (`ADMINISTRATIVE_AUTHORITY_REQUIRED`).
- **Separation of Duties:** A teacher cannot grant themselves publishing rights, bypass the approval queue, or approve their own submissions.

#### 3.1.3 Default Policy & Compatibility Justification
- **Recommended Default:** **`DIRECT_PUBLISH`**.
- **Justification:**
  - **Zero Regression Guarantee:** Existing test suites, seed scripts, and manual browser testing workflows (verified in Step 5F at commit `f30247a`) rely on direct teacher publishing. Defaulting to `DIRECT_PUBLISH` guarantees that existing workflows remain unbroken out of the box.
  - **Opt-In Oversight:** Schools requiring centralized academic governance can toggle the setting to `REQUIRE_APPROVAL` at any time via the administrative settings dashboard.
  - **Fallback Resolution:** If a school record has no corresponding `CBTSchoolConfig` row in the database, the backend dynamically resolves the effective policy to `DIRECT_PUBLISH`.

---

### 3.2 Examination Lifecycle State Machine (Section B)

#### 3.2.1 State Definitions
To support both direct and approval-based workflows without architectural drift, `CBTExamStatus` is extended with intermediate lifecycle states:

```prisma
enum CBTExamStatus {
  DRAFT                    // Authoring active; editable by author/admin
  PENDING_APPROVAL         // Submitted by teacher; locked for review; visible in approval queue
  RETURNED_FOR_CORRECTION  // Returned by administrator with review feedback; unlocked for editing
  APPROVED                 // Approved by administrator; ready for scheduled or immediate publication
  PUBLISHED                // Authoritative snapshots compiled and frozen; candidate sitting active
  ACTIVE                   // Operational delivery window actively ongoing
  CLOSED                   // Examination delivery concluded; sitting terminated
  ARCHIVED                 // Historical assessment record
}
```

#### 3.2.2 State Transition Matrix & Role Permissions

| From State | Action | Target State | Authorized Roles | Pre-Conditions & Constraints |
| :--- | :--- | :--- | :--- | :--- |
| `DRAFT` | **Update Draft** | `DRAFT` | Teacher (Author) / Admin | Active primary assignment; metadata & dates valid. |
| `DRAFT` | **Direct Publish** | `PUBLISHED` | Teacher (Author) / Admin | **Only allowed if school policy is `DIRECT_PUBLISH`**; all 8 publication checks must pass. |
| `DRAFT` | **Submit for Approval** | `PENDING_APPROVAL` | Teacher (Author) / Admin | **Only allowed if school policy is `REQUIRE_APPROVAL`**; validation checks pass ($\ge 1$ question, points balanced, component linked). |
| `PENDING_APPROVAL` | **Approve Exam** | `APPROVED` | `SCHOOL_ADMIN`, `TENANT_ADMIN`, `SUPER_ADMIN` | Author cannot self-approve unless explicitly configured (see Decision 1); marks & component re-verified. |
| `PENDING_APPROVAL` | **Approve & Publish** | `PUBLISHED` | `SCHOOL_ADMIN`, `TENANT_ADMIN`, `SUPER_ADMIN` | Compiles immutable snapshots atomically; transitions directly to `PUBLISHED`. |
| `PENDING_APPROVAL` | **Return for Correction**| `RETURNED_FOR_CORRECTION` | `SCHOOL_ADMIN`, `TENANT_ADMIN`, `SUPER_ADMIN` | **Mandatory non-empty return reason**; unlocks exam for teacher editing. |
| `RETURNED_FOR_CORRECTION` | **Update Draft** | `RETURNED_FOR_CORRECTION` | Teacher (Author) / Admin | Teacher addresses review feedback. |
| `RETURNED_FOR_CORRECTION` | **Resubmit** | `PENDING_APPROVAL` | Teacher (Author) / Admin | Pre-submission validations re-checked. |
| `APPROVED` | **Publish Exam** | `PUBLISHED` | `SCHOOL_ADMIN`, `TENANT_ADMIN`, `SUPER_ADMIN` | Compiles immutable server and presentation snapshots. |
| `PUBLISHED` / `ACTIVE` | **Close Exam** | `CLOSED` | Teacher (Author) / Admin | Transitions exam to closed; candidate attempts auto-finalized. |

#### 3.2.3 Policy Change Handling for In-Flight Examinations
- **Switch from `DIRECT_PUBLISH` $\rightarrow$ `REQUIRE_APPROVAL`:**
  - Existing `PUBLISHED` and `CLOSED` exams: completely unaffected (immutable).
  - Existing `DRAFT` exams: teachers can no longer call `/publish` directly; they must use `/submit` to enter the approval queue.
- **Switch from `REQUIRE_APPROVAL` $\rightarrow$ `DIRECT_PUBLISH`:**
  - Existing `PENDING_APPROVAL` exams: teachers may now publish directly from their studio, or administrators may still approve them from the queue.
  - Existing `RETURNED_FOR_CORRECTION` exams: teachers can make revisions and directly publish without resubmitting.

---

### 3.3 Authorization and Tenant Isolation (Section C)

#### 3.3.1 Boundary Assertions
Every CBT endpoint must strictly enforce the SchoolOS v2 multi-tenant hierarchy:
1. **Tenant Isolation:** The caller's active tenant membership must match the target school's `tenantId`.
2. **School Scoping:** The caller must hold active authorization in the specific target `schoolId`.
3. **Cross-School Action Prevention:** Queries for examinations, components, and configurations must include `WHERE tenantId = :tenantId AND schoolId = :schoolId`.
4. **Primary Teacher Gate:** For non-administrative callers, every draft creation, modification, submission, or closing operation must re-verify that the caller holds an active `PRIMARY` assignment in `TeacherSubjectAssignment` for that cohort.
5. **Administrative Queue Restriction:** Only administrative callers may query `/api/v1/cbt/exams/approval-queue` or execute `/approve` and `/return`.

#### 3.3.2 Concurrency & Race-Condition Safeguards
To prevent double-approvals, concurrent teacher edits during administrative review, or simultaneous publishing:
- **Optimistic Concurrency Control:** Model `CBTExam` includes a `version Int @default(1)` column.
- **Atomic Transitions:** Every state transition executes inside a Prisma database transaction (`db.$transaction`).
- **Pre-Condition Assertion:** Mutation updates assert both `id = :examId` and `status = :expectedStatus` (e.g. `UPDATE acd_cbt_exams SET status = 'APPROVED', version = version + 1 WHERE id = $1 AND status = 'PENDING_APPROVAL' AND version = $2`). If 0 rows are updated, a `409 Conflict` (`CONCURRENT_MUTATION_DETECTED`) is raised.

---

### 3.4 Auditability and Compliance (Section D)

#### 3.4.1 Proposed `CBTAuditLog` Data Model
All administrative policy modifications and exam lifecycle transitions must be recorded in a dedicated audit log table (`acd_cbt_audit_logs`):

```prisma
enum CBTAuditAction {
  POLICY_UPDATED
  EXAM_SUBMITTED_FOR_APPROVAL
  EXAM_APPROVED
  EXAM_RETURNED_FOR_CORRECTION
  EXAM_RESUBMITTED
  EXAM_PUBLISHED
  EXAM_CLOSED
}

model CBTAuditLog {
  id          String         @id @default(uuid())
  tenantId    String
  schoolId    String
  examId      String?        // Null for school-level policy updates
  actorUserId String
  actorRole   String
  action      CBTAuditAction
  fromStatus  CBTExamStatus?
  toStatus    CBTExamStatus?
  reason      String?        // Mandatory for EXAM_RETURNED_FOR_CORRECTION
  metadata    Json?          // Captured snapshot details, policy diffs, or client IP
  createdAt   DateTime       @default(now())

  tenant Tenant  @relation(fields: [tenantId], references: [id], onDelete: Cascade)
  school School  @relation(fields: [tenantId, schoolId], references: [tenantId, id], onDelete: Cascade)
  exam   CBTExam? @relation(fields: [examId], references: [id], onDelete: Cascade)

  @@index([tenantId, schoolId])
  @@index([examId])
  @@index([createdAt])
  @@map("acd_cbt_audit_logs")
}
```

---

### 3.5 API and Frontend Contracts (Section E)

#### 3.5.1 Proposed REST API Operations

```mermaid
sequenceDiagram
    autonumber
    actor Teacher
    actor Admin
    participant API as CBT API Controller
    participant Auth as Authorization & Policy Guard
    participant Pub as CBTPublicationService
    participant DB as schoolos_v2_test DB

    Note over Teacher, Admin: Scenario A: REQUIRE_APPROVAL Workflow
    Teacher->>API: POST /api/v1/cbt/exams/:id/submit
    API->>Auth: Verify active primary assignment & REQUIRE_APPROVAL policy
    Auth-->>API: Authorized
    API->>Pub: Validate 8 publication prerequisites
    Pub-->>API: Validated
    API->>DB: Atomic update status -> PENDING_APPROVAL, insert CBTAuditLog
    DB-->>Teacher: 200 OK (Status: PENDING_APPROVAL, Locked)

    Admin->>API: GET /api/v1/cbt/exams/approval-queue?schoolId=...
    API->>Auth: Verify SCHOOL_ADMIN / TENANT_ADMIN
    Auth-->>API: Authorized
    API->>DB: Fetch pending exams with component & point details
    DB-->>Admin: 200 OK (List of pending exams)

    alt Admin Returns for Correction
        Admin->>API: POST /api/v1/cbt/exams/:id/return { reason: "Fix Question 3" }
        API->>DB: Atomic update status -> RETURNED_FOR_CORRECTION, log reason
        DB-->>Teacher: Exam unlocked with return reason banner
    else Admin Approves & Publishes
        Admin->>API: POST /api/v1/cbt/exams/:id/approve { publishImmediately: true }
        API->>Pub: Compile publishedPayload & presentationPayload
        API->>DB: Atomic update status -> PUBLISHED, snapshots frozen
        DB-->>Admin: 200 OK (Status: PUBLISHED)
    end
```

##### 1. `GET /api/v1/cbt/schools/:schoolId/policy`
- **Auth:** All authenticated staff in the school (teachers need read access to adapt studio CTA buttons).
- **Response:**
  ```json
  {
    "success": true,
    "data": {
      "schoolId": "acad-school-a",
      "policy": "REQUIRE_APPROVAL",
      "updatedAt": "2026-10-30T08:00:00.000Z",
      "updatedBy": "admin-user-id"
    }
  }
  ```

##### 2. `PUT /api/v1/cbt/schools/:schoolId/policy`
- **Auth:** `SUPER_ADMIN`, `TENANT_ADMIN`, `SCHOOL_ADMIN`. Teachers strictly forbidden (`403`).
- **Request Body:**
  ```json
  {
    "policy": "REQUIRE_APPROVAL" // or "DIRECT_PUBLISH"
  }
  ```
- **Response:** `200 OK` with updated policy and audit log recorded.

##### 3. `POST /api/v1/cbt/exams/:id/submit`
- **Auth:** Teacher (Author with active primary assignment) or Admin.
- **Pre-conditions:** Exam status must be `DRAFT` or `RETURNED_FOR_CORRECTION`; school policy must be `REQUIRE_APPROVAL`; marks, question count, and Gradebook component linkage must be valid.
- **Response:** `200 OK` with updated status `PENDING_APPROVAL`.

##### 4. `POST /api/v1/cbt/exams/:id/approve`
- **Auth:** `SCHOOL_ADMIN`, `TENANT_ADMIN`, `SUPER_ADMIN`.
- **Request Body (Optional):**
  ```json
  {
    "publishImmediately": true, // Defaults to true; if false, transitions to APPROVED
    "notes": "Approved for midterm test"
  }
  ```
- **Response:** `200 OK` with status `PUBLISHED` (or `APPROVED`).

##### 5. `POST /api/v1/cbt/exams/:id/return`
- **Auth:** `SCHOOL_ADMIN`, `TENANT_ADMIN`, `SUPER_ADMIN`.
- **Request Body (Mandatory):**
  ```json
  {
    "reason": "Total question marks sum to 35, but examination totalMarks is configured to 40. Please add another 5-point question."
  }
  ```
- **Validation:** `reason` must be non-empty string ($\ge 5$ characters).
- **Response:** `200 OK` with status `RETURNED_FOR_CORRECTION`.

##### 6. `GET /api/v1/cbt/exams/approval-queue`
- **Auth:** Administrative roles only.
- **Query Params:** `schoolId`, `academicYearId`, `termId`, `subjectId`, `classId`.
- **Response:** List of pending exams enriched with author name, question counts, total points, and linked Gradebook component title.

---

### 3.6 Frontend User Experience and Navigation (Section E continued)

#### 3.6.1 Teacher CBT Studio (`/dashboard/cbt/exams`)
- **Dynamic Action Header Button:**
  - If school policy is `DIRECT_PUBLISH` $\rightarrow$ Orange primary CTA: **"Publish Exam"**.
  - If school policy is `REQUIRE_APPROVAL` $\rightarrow$ Teal primary CTA: **"Submit for Approval"**.
- **Status Indicators & Banners:**
  - `DRAFT`: Gray badge. Full authoring enabled.
  - `PENDING_APPROVAL`: Amber badge `Pending Approval`. All editing disabled (metadata, question edits, and component selection locked). Informational banner: *"This examination was submitted for administrative review on [Date]. Editing is locked pending decision."*
  - `RETURNED_FOR_CORRECTION`: Red badge `Returned for Correction`. Prominent alert banner rendered directly above question builder:
    > **Needs Revision from Administrator:**  
    > *"Total question marks sum to 35, but exam total marks is 40. Please correct question 4."*  
    > *Returned by Gbemisola Jayeoba on 30 Oct 2026, 09:15 AM*
    - Editing is re-enabled. Primary CTA becomes: **"Resubmit for Approval"**.

#### 3.6.2 Administrator Review Queue (`/dashboard/cbt/approvals`)
- Located adjacent to Gradebook Workflow at `/dashboard/cbt/approvals`.
- Structured review interface matching the established dark aesthetic (`#0B1528` / `#0F2744`, `#F59E0B` gold accents):
  - Filter bar: Academic Year, Term, Subject, Class Cohort.
  - Pending Review Table: Title, Author, Cohort, Questions, Total Marks, Linked Component, Submission Date.
  - Drawer / Modal Inspection: Allows administrator to inspect full question text, options, answer keys, points breakdown, and authoritative Gradebook component max score.
  - Action Controls:
    - **"Approve & Publish"** (One-click atomic verification, compilation, and publication).
    - **"Return for Correction"** (Opens modal with mandatory textarea for review feedback).

#### 3.6.3 School CBT Policy Settings (`/dashboard/cbt/settings`)
- Accessible only to administrators via the SchoolOS Dashboard under *"CBT Engine Settings"*.
- Simple, high-clarity radio selection card:
  - `(o) Direct Teacher Publishing (Default)`: Authorized primary teachers may directly publish exams.
  - `( ) Mandatory Administrative Approval`: Teacher submissions require review by a school administrator before activation.
- Save button with immediate toast feedback and audit logging.

---

### 3.7 Concurrency, Integrity & Backward Compatibility (Section F)

1. **Schema Migration Design (Conceptual Only — Zero Execution):**
   - Purely additive:
     - New model `CBTSchoolConfig` (`acd_cbt_school_configs`).
     - New model `CBTAuditLog` (`acd_cbt_audit_logs`).
     - New enum values for `CBTExamStatus` (`PENDING_APPROVAL`, `RETURNED_FOR_CORRECTION`, `APPROVED`).
     - New metadata fields on `CBTExam`: `submittedAt`, `submittedBy`, `approvedAt`, `approvedBy`, `returnedAt`, `returnedBy`, `returnReason`, `version`.
2. **Backward Compatibility Guarantee:**
   - Any school without a `CBTSchoolConfig` record automatically defaults to `DIRECT_PUBLISH`.
   - Existing `PUBLISHED` exams, attempts, and answer submissions remain 100% valid and unmodified.
   - Preserves all Step 5F test expectations and manual browser acceptance results.

---

### 3.8 Comprehensive Acceptance Criteria Matrix (Section G)

| Test Layer | Test Identifier | Scenario | Expected Outcome |
| :--- | :--- | :--- | :--- |
| **Unit** | `TEST-U-01` | Policy resolution with no config record | Returns default `DIRECT_PUBLISH`. |
| **Unit** | `TEST-U-02` | Policy update by non-admin identity | Throws `403 Forbidden` (`ADMINISTRATIVE_AUTHORITY_REQUIRED`). |
| **Unit** | `TEST-U-03` | Return examination with empty reason | Throws `400 BadRequest` (`RETURN_REASON_REQUIRED`). |
| **API** | `TEST-API-01`| Direct publish attempt under `REQUIRE_APPROVAL` policy | Teacher calling `/publish` receives `403 Forbidden` (`APPROVAL_REQUIRED_BY_POLICY`). |
| **API** | `TEST-API-02`| Submission of unlinked examination | Throws `400 BadRequest` (`ASSESSMENT_COMPONENT_REQUIRED`). |
| **API** | `TEST-API-03`| Submission of unbalanced examination | Throws `400 BadRequest` (`POINTS_TOTAL_MARKS_MISMATCH`). |
| **API** | `TEST-API-04`| Admin approves and publishes valid exam | Atomically compiles snapshots; status becomes `PUBLISHED`; audit log persisted. |
| **API** | `TEST-API-05`| Admin returns exam with correction reason | Status becomes `RETURNED_FOR_CORRECTION`; reason saved in audit log. |
| **API** | `TEST-API-06`| Teacher edits exam in `PENDING_APPROVAL` status | Throws `409 Conflict` (`CANNOT_EDIT_SUBMITTED_EXAM`). |
| **API** | `TEST-API-07`| Cross-tenant or cross-school review attempt | Returns `404 NotFound` or `403 Forbidden`. |
| **Concurrency**| `TEST-CONC-01`| Simultaneous approval and teacher edit | Version/status CAS prevents double-update; one caller receives `409 Conflict`. |
| **Frontend** | `TEST-FE-01` | Teacher Studio displays "Submit for Approval" when policy is `REQUIRE_APPROVAL` | Verified in DOM. |
| **Frontend** | `TEST-FE-02` | Teacher Studio renders feedback banner on returned exam | Feedback text visible in DOM; Resubmit button active. |
| **Frontend** | `TEST-FE-03` | Admin Approval Queue renders pending items and modal review | Queue renders correctly; Return modal requires text input. |
| **Browser** | `TEST-BRW-01`| Complete round-trip lifecycle in browser | Teacher drafts $\rightarrow$ submits $\rightarrow$ Admin returns $\rightarrow$ Teacher corrects $\rightarrow$ resubmits $\rightarrow$ Admin approves & publishes $\rightarrow$ Candidate sits test. |

---

## 4. Dependencies on Future Step 5G (CBT-to-Gradebook Integration)

While Step 5G is strictly future scope, this design ensures clean upstream handoffs:
1. **Target Status Invariance:** Step 5G's score ingestion worker will query candidate attempts where `exam.status IN ['PUBLISHED', 'CLOSED']`. Intermediate states (`PENDING_APPROVAL`, `RETURNED_FOR_CORRECTION`, `APPROVED`) will never trigger score compilation.
2. **Immutable Component Binding:** By locking `assessmentComponentId` upon submission and publication, Step 5G is guaranteed that the Gradebook component anchor never shifts post-publication.
3. **Decoupled Provenance:** Step 5G will independently record `ScoreProvenance: CBT` or `CBT_MANUAL_OVERRIDE` in `AssessmentScore`, preserving teacher overrides without conflicting with CBT publishing audit logs.

---

## 5. Unresolved Design Decisions for Owner Confirmation

Before implementation begins, the owner is requested to review and resolve the following three operational decisions:

### Decision 1: Administrator Self-Approval Policy
- **Question:** If a user holding `SCHOOL_ADMIN` authority authors a CBT examination (acting as a teacher), should they be permitted to approve their own examination, or should self-approval be strictly blocked (requiring a second administrator)?
- **Option A (Recommended for Flexibility):** Allow administrator self-approval, but log a prominent audit warning flag (`ADMIN_SELF_APPROVED`).
- **Option B (Strict Separation of Duties):** Strictly block self-approval with `403 Forbidden` (`CANNOT_SELF_APPROVE_SUBMISSION`). Requires at least two administrators in the school.

### Decision 2: Approval and Publishing Granularity
- **Question:** Should an administrator's approval action always immediately publish the examination, or should two distinct administrative actions exist: "Approve (Ready to Publish)" and "Publish (Active)"?
- **Option A (Recommended for Simplicity):** Provide a primary **"Approve & Publish"** button (default) with an optional secondary checkbox `[ ] Keep in Approved state without publishing immediately` for scheduled release.
- **Option B (Strict Two-Step):** Require two separate administrative steps: first "Approve", then a separate "Publish" click.

### Decision 3: In-App Notifications
- **Question:** When an administrator returns an examination for correction, should the teacher receive an in-app notification bell / badge, or is the alert banner in the Teacher CBT Studio sufficient for Stage 1?
- **Recommendation:** Implement the prominent alert banner in Teacher CBT Studio first; wire into platform notification service in a subsequent stage.
