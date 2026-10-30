# SchoolOS v2 — CBT Publishing Permissions & Approval Workflow — Authoritative Design Contract

> **DOCUMENT STATUS:** **REFINED AUTHORITATIVE DESIGN CONTRACT (OWNER DECISIONS SEALED — FINAL DESIGN GATE)**  
> **Preceding Baseline:** Branch `main` at commit [`ca080a8`](file:///c:/Users/gbemi/OneDrive/Desktop/schoolOS-v2) (`docs(cbt): seal CBT publishing permissions and approval workflow design contract and implementation plan`)  
> **Previous Acceptance Checkpoint:** Commit [`f30247a`](file:///c:/Users/gbemi/OneDrive/Desktop/schoolOS-v2) (Step 5F manual browser acceptance confirmed for assessment-component linking & publishing)  
> **Target Database:** `schoolos_v2_test` (44 tables verified; 14 applied migrations; `schoolos_v2_dev` strictly frozen at 21 tables)  
> **Scope Boundary:** Architectural contract and technical specification only. **Zero application code, schema alterations, migrations, database writes, or runtime behavior modifications are authorized by this document.**

---

## 1. Executive Summary & Problem Formulation

### 1.1 Context & Objective
In Step 5F, SchoolOS v2 established the core Computer-Based Testing (CBT) Examination Engine, enabling teachers to draft objective tests, manage questions, link exams 1:1 to authoritative Gradebook `AssessmentComponent` records, and publish tests for candidate delivery. Under the baseline Step 5F implementation, any teacher with an active `PRIMARY` cohort assignment could directly publish their examination.

In institutional environments, academic assessment governance frequently requires strict quality control, pedagogical oversight, and syllabus verification prior to test activation. Following the owner's formal review and decisions, this refined design contract defines an **authoritative, school-level CBT Publishing Permissions & Approval Workflow** supporting two operational policies:
1. `DIRECT_PUBLISH`: Authorized teachers holding an active `PRIMARY` cohort assignment may publish their examinations directly, preserving full compatibility with Step 5F.
2. `REQUIRE_APPROVAL`: Examinations must be submitted by teachers to an administrative queue for formal review, where authorized administrators may either approve the exam or return it with mandatory correction feedback. Approval does **not** automatically publish the exam; publication is a distinct, audited operational action.

### 1.2 Architectural Decoupling from Step 5G
This design contract governs **upstream examination authoring, lifecycle state transitions, approval governance, and publication execution**. It is strictly decoupled from **Step 5G (CBT-to-Gradebook Integration Pipeline)**:
- This document does **not** ingest scores into the Gradebook, modify `AssessmentScore`, or create `SubjectResult` entries.
- Approval alone does **not** make scores eligible for Gradebook ingestion; only examinations that have successfully reached `PUBLISHED` or `CLOSED` status generate sitting attempts eligible for future Step 5G ingestion.
- By stabilizing examination publishing governance here, Step 5G is guaranteed that any exam producing candidate scores has been cleared in strict accordance with the institution's publication policy.

```mermaid
flowchart TD
    subgraph Governance["CBT Publication Governance (Item 1 — This Contract)"]
        direction TB
        POLICY["School Policy: DIRECT_PUBLISH vs REQUIRE_APPROVAL<br/>(Admin Controlled)"]
        TEACHER["Teacher CBT Studio"] --> DRAFT["Exam in DRAFT"]
        
        %% DIRECT PUBLISH PATH
        DRAFT -->|Direct Publish Policy| PUB["PUBLISHED Exam<br/>(Snapshots Frozen)"]
        
        %% REQUIRE APPROVAL PATH
        DRAFT -->|Require Approval Policy| SUB["Submit for Review"]
        SUB --> QUEUE["Admin Approval Queue<br/>(Status: PENDING_APPROVAL)"]
        
        %% REVIEW ACTIONS
        QUEUE -->|Admin Return| RET["RETURNED_FOR_CORRECTION<br/>(Mandatory Reason, Re-editable)"]
        RET -->|Teacher Revision & Resubmit| SUB
        QUEUE -->|Admin Approval<br/>(Strict Anti-Self-Approval)| APP["APPROVED Exam<br/>(Locked, Not Active for Students)"]
        
        %% PUBLICATION OF APPROVED EXAM
        APP -->|Separate Admin Publication Action<br/>(Re-verifies 8 Publication Invariants)| PUB
        PUB -->|Close Exam Window| CLS["CLOSED Exam"]
    end

    subgraph Step5G["Step 5G: CBT-to-Gradebook Ingestion (Future Scope)"]
        PUB -.->|Closed / Completed Attempts Only| ING["Gradebook Ingestion Pipeline"]
        CLS -.->|Finalized Scores| ING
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
| **Role Primitives** | [`Role`](file:///c:/Users/gbemi/OneDrive/Desktop/schoolOS-v2/packages/database/prisma/schema.prisma#L375-L392), [`cbt-exam.service.ts`](file:///c:/Users/gbemi/OneDrive/Desktop/schoolOS-v2/apps/api/src/modules/cbt/services/cbt-exam.service.ts#L40-L131) | System recognizes `SUPER_ADMIN` (platform), `TENANT_ADMIN`, `SCHOOL_ADMIN`, and `TEACHER`. Admin authority is verified by role assignments or `PlatformRole.SUPER_ADMIN`. | Only `SUPER_ADMIN`, `TENANT_ADMIN`, and `SCHOOL_ADMIN` may configure policy, review the approval queue, or approve examinations. |
| **Teacher Authorization** | [`cbt.repository.ts`](file:///c:/Users/gbemi/OneDrive/Desktop/schoolOS-v2/apps/api/src/modules/cbt/repositories/cbt.repository.ts#L65-L100) | `findPrimaryTeacherAssignment`: requires active `StaffProfile`, active status, and `role: PRIMARY` in `TeacherSubjectAssignment` for (`academicYearId`, `subjectId`, `classId`, `classArmId`). | Teachers can only submit or edit exams for cohorts where they hold active primary teaching assignments. |
| **Audit Logging** | [`schema.prisma`](file:///c:/Users/gbemi/OneDrive/Desktop/schoolOS-v2/packages/database/prisma/schema.prisma#L483-L502), [`cbt-publication.service.ts`](file:///c:/Users/gbemi/OneDrive/Desktop/schoolOS-v2/apps/api/src/modules/cbt/services/cbt-publication.service.ts#L219) | `SecurityAuditLog` handles auth/identity events; `WorkflowAuditLog` handles Gradebook workflows. CBT currently only emits unstructured NestJS logger messages (`[CBT AUDIT]`). | A structured, queryable `CBTAuditLog` table is required to persist actor, action, previous/new status, reasons, and school scope. |
| **Configuration Patterns** | [`schema.prisma`](file:///c:/Users/gbemi/OneDrive/Desktop/schoolOS-v2/packages/database/prisma/schema.prisma#L1089-L1113) | `AcademicGradingConfig` provides an established pattern for school-specific settings, bound to `tenantId` and `schoolId` with unique constraints. | A dedicated, lightweight `CBTSchoolConfig` model follows established conventions. |
| **Publication Validation** | [`cbt-publication.service.ts`](file:///c:/Users/gbemi/OneDrive/Desktop/schoolOS-v2/apps/api/src/modules/cbt/services/cbt-publication.service.ts#L25-L155) | 8-step server-authoritative validation: active assignment check, draft status check, question count $\ge 1$, objective questions only, 1:1 `AssessmentComponent` linkage, mathematical mark match (`exam.totalMarks === component.maxScore === sum(question.points)`), date checks, and presentation snapshot sanitization (stripping `isCorrect` & `explanation`). | **Non-negotiable Step 5F baseline.** These validations must run during both direct publication and when publishing an approved examination. |
| **Reusable Workflow Precedent** | [`gradebook-workflow.service.ts`](file:///c:/Users/gbemi/OneDrive/Desktop/schoolOS-v2/apps/api/src/modules/gradebook-workflow/services/gradebook-workflow.service.ts#L320-L450) | `GradebookSubmission` uses `WorkflowStatus` (`DRAFT` $\rightarrow$ `SUBMITTED` $\rightarrow$ `APPROVED` / `REJECTED` $\rightarrow$ `PUBLISHED`), mandatory rejection reasons, and row-level mutex locking. | Provides a proven, mature template for the CBT approval workflow implementation. |

---

## 3. Owner Decisions Incorporated

### 3.1 Decision 1: Strict Separation of Duties (No Administrator Self-Approval)
- **Rule:** A user must **never** approve an examination they authored or submitted, even if they hold `SCHOOL_ADMIN`, `TENANT_ADMIN`, or `SUPER_ADMIN` authority.
- **Backend Enforcement:**
  - Upon invocation of `/approve`, the backend inspects both the examination's authoritative `authorId` (resolved via `StaffProfile.userId`) and `submittedBy`.
  - If `req.user.sub === author.userId` OR `req.user.sub === exam.submittedBy`, the request is immediately rejected with HTTP `403 Forbidden` (`CANNOT_SELF_APPROVE_EXAMINATION`).
  - No frontend hiding or disabling is relied upon for security.
- **No-Eligible-Approver Deadlock Handling:**
  - If a school has only one administrator and that administrator authored the examination, the examination **remains pending**.
  - The approval queue displays an explicit advisory banner: *"Awaiting review by another administrator. As the author, you cannot approve your own submission."*
  - An authorized `TENANT_ADMIN` (covering this school) or platform `SUPER_ADMIN` who is **not** the author/submitter may approve the examination.
  - The system will **never silently bypass mandatory approval** to resolve an administrative shortage.

### 3.2 Decision 2: Distinct Approval and Publication Actions
- **Rule:** Approval and publication are **separate, independently authorized and audited actions**.
- **Lifecycle Sequence:**
  $$\text{DRAFT} \underset{\text{Return}}{\stackrel{\text{Submit}}{\rightleftharpoons}} \text{PENDING\_APPROVAL} \longrightarrow \text{APPROVED} \longrightarrow \text{PUBLISHED} \longrightarrow \text{CLOSED}$$
- **State Semantics:**
  - `APPROVED`: The examination has met administrative review standards. **It remains completely unavailable to students.** The student test runner will refuse to start attempts for exams in `APPROVED` status.
  - **Immutability of Approved Exams:** Once an examination enters `APPROVED` status, its metadata, question points, answer keys, and Gradebook component linkage are **strictly locked against author edits**. Any mutation attempt by the teacher returns `409 Conflict` (`CANNOT_EDIT_APPROVED_EXAM`).
  - **Invalidation of Approval upon Reopening:** If an administrator or author reopens/returns an approved exam, it transitions to `RETURNED_FOR_CORRECTION` (or `DRAFT`), completely invalidating the prior approval. It must undergo full re-submission and a new approval decision before it can ever be published.
- **Publication Invariant Re-verification:**
  - When an authorized administrator triggers `/publish` on an `APPROVED` exam, the backend **re-runs all 8 authoritative CBT publication validations** (`cbt-publication.service.ts`).
  - If any underlying academic record (e.g. `AssessmentComponent` max marks, subject assignment, or academic term dates) has changed since approval, publication is rejected with HTTP `400 BadRequest` or `409 Conflict`.
- **Direct Publish Preservation:** Schools configured with `DIRECT_PUBLISH` preserve the accepted Step 5F workflow: eligible teachers transition an exam from `DRAFT` directly to `PUBLISHED` in a single validated step.

### 3.3 Decision 3: Teacher Notification on Return
- **Rule:** The primary feedback mechanism for returned examinations is a **prominent alert banner in the Teacher CBT Studio (`/dashboard/cbt/exams`)**.
- **Banner Specifications:**
  - Clearly identifies that the examination was returned for correction.
  - Verbatim display of the administrator's mandatory return reason.
  - Identifies the reviewing administrator's name and return timestamp.
  - Renders direct action buttons: "Edit Examination" and "Resubmit for Approval".
  - Remains permanently visible on the examination card and detail view until the teacher resubmits a revised draft.
  - External notification systems (SMS, email, bell-icon push) are deferred as future enhancements.

---

## 4. Refined Architectural Specification

### 4.1 School Policy Changes & In-Flight Examination Behavior (Section B.1)

#### 4.1.1 Transition: `DIRECT_PUBLISH` $\longrightarrow$ `REQUIRE_APPROVAL`
- **Existing `PUBLISHED` & `CLOSED` Exams:** Completely unaffected. Compiled snapshots remain immutable.
- **Existing `DRAFT` Exams:** Teachers can no longer call `/publish` directly. Any direct publish call returns `403 Forbidden` (`APPROVAL_REQUIRED_BY_POLICY`). Teachers must use `/submit` to enter the administrative approval queue.
- **Race Condition Handling:** If a teacher submits `/publish` at the exact millisecond an administrator switches policy to `REQUIRE_APPROVAL`, the publication transaction reads the school's policy inside the database transaction (`SELECT ... FOR UPDATE` or serializable check). If the policy has changed to `REQUIRE_APPROVAL`, the transaction aborts with `403 Forbidden`.

#### 4.1.2 Transition: `REQUIRE_APPROVAL` $\longrightarrow$ `DIRECT_PUBLISH`
- **Existing `PENDING_APPROVAL` & `APPROVED` Exams:** 
  - They are **never silently or automatically published**.
  - The teacher may now directly publish from their studio, or an administrator may publish them.
- **Existing `RETURNED_FOR_CORRECTION` Exams:**
  - The teacher may complete corrections and publish directly without waiting for administrative review.
- **Integrity Rule:** In neither direction does a policy change retroactively alter examination statuses or bypass required publication validations.

---

### 4.2 Comprehensive Authorization and Tenant Isolation Matrix (Section B.2)

Every CBT operation enforces multi-tenant scoping and role privileges:

| Operation | Endpoint | Authorized Roles | Tenant & School Scoping Checks | Academic & Ownership Checks |
| :--- | :--- | :--- | :--- | :--- |
| **Read Policy** | `GET /api/v1/cbt/schools/:schoolId/policy` | `TEACHER`, `SCHOOL_ADMIN`, `TENANT_ADMIN`, `SUPER_ADMIN` | Caller must belong to the school's tenant and have active school access. | None (informational read for UI adaptivity). |
| **Update Policy** | `PUT /api/v1/cbt/schools/:schoolId/policy` | `SCHOOL_ADMIN`, `TENANT_ADMIN`, `SUPER_ADMIN` | Caller must hold administrative authority in the target school. | Non-admins rejected with `403 Forbidden` (`ADMINISTRATIVE_AUTHORITY_REQUIRED`). |
| **Submit for Approval** | `POST /api/v1/cbt/exams/:id/submit` | Teacher (Author) / Admin | `exam.tenantId === caller.tenantId` AND `exam.schoolId === caller.schoolId`. | Non-admins must be the author (`exam.authorId === caller.staffProfileId`) AND hold active `PRIMARY` assignment in `TeacherSubjectAssignment`. |
| **Read Approval Queue**| `GET /api/v1/cbt/exams/approval-queue` | `SCHOOL_ADMIN`, `TENANT_ADMIN`, `SUPER_ADMIN` | Query scoped strictly to caller's authorized `schoolId` and `tenantId`. | Teachers rejected with `403 Forbidden`. |
| **Approve Exam** | `POST /api/v1/cbt/exams/:id/approve` | `SCHOOL_ADMIN`, `TENANT_ADMIN`, `SUPER_ADMIN` | Caller must hold admin authority in target school. | **Strict Anti-Self-Approval:** `caller.userId !== author.userId` AND `caller.userId !== exam.submittedBy`. |
| **Return for Correction** | `POST /api/v1/cbt/exams/:id/return` | `SCHOOL_ADMIN`, `TENANT_ADMIN`, `SUPER_ADMIN` | Caller must hold admin authority in target school. | Validates non-empty `reason` ($\ge 5$ characters). |
| **Publish Approved Exam** | `POST /api/v1/cbt/exams/:id/publish` | `SCHOOL_ADMIN`, `TENANT_ADMIN`, `SUPER_ADMIN` (under `REQUIRE_APPROVAL`) | Caller must hold admin authority in target school. | Exam must be in `APPROVED` status; re-runs full 8-step publication validations. |
| **Direct Publish** | `POST /api/v1/cbt/exams/:id/publish` | Teacher (Author) / Admin (under `DIRECT_PUBLISH`) | Caller must belong to target school. | Non-admins must be the author with active `PRIMARY` assignment; exam in `DRAFT` status; runs full 8-step validations. |
| **Edit Returned Exam** | `PUT /api/v1/cbt/exams/:id` | Teacher (Author) / Admin | Scoped to caller's school and tenant. | Re-verifies active `PRIMARY` teacher assignment. Exam must be `DRAFT` or `RETURNED_FOR_CORRECTION`. |
| **Close Exam** | `POST /api/v1/cbt/exams/:id/close` | Teacher (Author) / Admin | Scoped to caller's school and tenant. | Exam must currently be in `PUBLISHED` or `ACTIVE` status. |

---

### 4.3 Approval Integrity, Concurrency, and Stale State Prevention (Section B.3)

To ensure mathematical and procedural integrity across concurrent operations:

1. **Optimistic Concurrency Control:**
   - Model `CBTExam` incorporates a `version Int @default(1)` column.
   - Any state mutation asserts the expected status and version atomically:
     ```sql
     UPDATE acd_cbt_exams
     SET status = 'APPROVED', version = version + 1, approved_by = $1, approved_at = NOW()
     WHERE id = $2 AND status = 'PENDING_APPROVAL' AND version = $3;
     ```
   - If 0 rows are affected, a `409 Conflict` (`CONCURRENT_MUTATION_DETECTED`) is thrown, rolling back the transaction.
2. **Prevention of Editing During Review:**
   - When an exam transitions to `PENDING_APPROVAL`, it becomes strictly read-only.
   - Any attempt to call `PUT /api/v1/cbt/exams/:id` or `PUT /api/v1/cbt/exams/:id/questions` checks `status IN ['DRAFT', 'RETURNED_FOR_CORRECTION']`. If `status === 'PENDING_APPROVAL'`, it immediately raises `409 Conflict` (`CANNOT_EDIT_SUBMITTED_EXAM`).
3. **Prevention of Stale Invariant Drift:**
   - Even though an administrator approved an exam, publication does **not** rely on cached validity.
   - At the exact moment `/publish` is invoked, the compiler verifies:
     - Component max score still equals exam total marks.
     - Linked `AssessmentComponent` still exists in active status.
     - Sum of question points still equals exam total marks.
     - Exam start/end dates are still valid.
     - No subjective questions were slipped in.
   - If any check fails, publication aborts.

---

### 4.4 Audit Events & Fault-Tolerant Transaction Integrity (Section B.4)

#### 4.4.1 Audit Record Schema
Audit records are persisted to a dedicated table (`acd_cbt_audit_logs`) capturing:
- `id`: UUID primary key.
- `tenantId` & `schoolId`: Strict multi-tenant scope.
- `examId`: Optional reference (null for school-wide policy changes).
- `actorUserId`: The authenticated caller's User ID (`sub`).
- `actorRole`: The authoritative role utilized for the action (`SUPER_ADMIN`, `TENANT_ADMIN`, `SCHOOL_ADMIN`, `TEACHER`).
- `action`: Enum `CBTAuditAction` (`POLICY_UPDATED`, `EXAM_SUBMITTED_FOR_APPROVAL`, `EXAM_APPROVED`, `EXAM_RETURNED_FOR_CORRECTION`, `EXAM_RESUBMITTED`, `EXAM_PUBLISHED`, `EXAM_CLOSED`).
- `fromStatus` & `toStatus`: State machine transitions.
- `reason`: Mandatory non-empty string for `EXAM_RETURNED_FOR_CORRECTION`; optional administrative notes for other actions.
- `metadata`: JSON payload recording policy before/after diffs, client IP address, or snapshot metadata.
- `createdAt`: ISO 8601 server timestamp.

#### 4.4.2 Protection & Failure Semantics
- **Tamper Resistance:** The `CBTAuditLog` model is append-only. No `UPDATE` or `DELETE` endpoints, methods, or Prisma operations are defined in the application layer.
- **Transactional Failure Behavior:** The audit log record is created **inside the exact same Prisma database transaction** as the status update. If the audit log write fails (e.g. database disk failure or constraint violation), the entire transaction rolls back. **No state transition is ever committed without its corresponding audit record.**

---

### 4.5 Existing Schools and Compatibility Ledger (Section B.5)

- **Default Setting Justification:** Defaulting to `DIRECT_PUBLISH` ensures that:
  - Existing schools in the database continue operating without administrative deadlock.
  - The Step 5F browser acceptance test verified at commit `f30247a` remains 100% reproducible.
  - Dynamic fallback: if a school has no row in `CBTSchoolConfig`, the query resolves dynamically to `DIRECT_PUBLISH`.
- **Existing Data Invariants:**
  - Already `PUBLISHED` exams: Retain their frozen payloads and allow candidate attempts.
  - Already `CLOSED` exams: Remain closed.
  - Existing `DRAFT` exams: Remain in `DRAFT`. Under `DIRECT_PUBLISH`, they can be published directly; if the school toggles to `REQUIRE_APPROVAL`, they seamlessly transition to requiring submission.

---

### 4.6 Schema & Migration Readiness Review (Section B.6)

An inspection of `packages/database/prisma/schema.prisma` confirms that the following changes are purely additive:
1. **Mandatory New Models:**
   - `CBTSchoolConfig` (`acd_cbt_school_configs`): 1 row per school (`@@unique([tenantId, schoolId])`).
   - `CBTAuditLog` (`acd_cbt_audit_logs`): Append-only audit trail.
2. **Mandatory Enum Additions:**
   - `CBTPublishingPolicy`: `DIRECT_PUBLISH`, `REQUIRE_APPROVAL`.
   - `CBTExamStatus`: add `PENDING_APPROVAL`, `RETURNED_FOR_CORRECTION`, `APPROVED`.
   - `CBTAuditAction`: policy and lifecycle audit event types.
3. **Mandatory Model Enhancements (`CBTExam`):**
   - `submittedAt DateTime?`, `submittedBy String?`
   - `approvedAt DateTime?`, `approvedBy String?`
   - `returnedAt DateTime?`, `returnedBy String?`, `returnReason String?`
   - `version Int @default(1)`
4. **Estimated Test Database Impact:**
   - Physical table count in `schoolos_v2_test` increases by exactly **2 tables** (from 44 to 46).
   - This remains an architectural design estimate until the migration is formally generated and authorized.
   - `schoolos_v2_dev` remains strictly frozen at 21 tables.

---

### 4.7 Step 5G Ingestion Pipeline Boundary (Section B.7)

To preserve architectural clarity:
1. **Upstream Invariant Guarantee:** Step 5G will only query candidate attempts where `exam.status IN ['PUBLISHED', 'CLOSED']`.
2. **Approved Exams Ineligible:** An exam in `APPROVED` status cannot have candidate attempts and will be completely ignored by the Step 5G ingestion pipeline.
3. **Independence of Score Provenance:** Step 5G will define its own score provenance rules (`ScoreProvenance: CBT | CBT_MANUAL_OVERRIDE`), attempt idempotency, teacher manual overrides, and transaction conflict handling. Nothing in this publishing approval contract implements Gradebook writes.

---

## 5. Comprehensive Acceptance Test Scenarios

The following matrix defines the test coverage required during Stage 5 before closure:

| Test ID | Category | Scenario | Expected Result |
| :--- | :--- | :--- | :--- |
| `TC-AUTH-01` | Authorization | Teacher attempts to change school CBT policy | `403 Forbidden` (`ADMINISTRATIVE_AUTHORITY_REQUIRED`). |
| `TC-AUTH-02` | Authorization | Administrator changes school CBT policy | `200 OK`; `CBTSchoolConfig` updated; `CBTAuditLog` recorded. |
| `TC-SELF-01` | Separation of Duties | School Admin attempts to approve an exam they authored | `403 Forbidden` (`CANNOT_SELF_APPROVE_EXAMINATION`). |
| `TC-SELF-02` | Separation of Duties | Tenant Admin attempts to approve an exam they authored | `403 Forbidden` (`CANNOT_SELF_APPROVE_EXAMINATION`). |
| `TC-SELF-03` | Separation of Duties | Super Admin attempts to approve an exam they authored | `403 Forbidden` (`CANNOT_SELF_APPROVE_EXAMINATION`). |
| `TC-SELF-04` | Separation of Duties | Second School Admin approves exam authored by first admin | `200 OK`; status becomes `APPROVED`; audit log records second admin ID. |
| `TC-LIFE-01` | Lifecycle | Teacher submits draft exam under `REQUIRE_APPROVAL` | `200 OK`; status becomes `PENDING_APPROVAL`; exam locked. |
| `TC-LIFE-02` | Lifecycle | Teacher attempts to edit exam in `PENDING_APPROVAL` status | `409 Conflict` (`CANNOT_EDIT_SUBMITTED_EXAM`). |
| `TC-LIFE-03` | Lifecycle | Admin returns exam with empty reason | `400 BadRequest` (`RETURN_REASON_REQUIRED`). |
| `TC-LIFE-04` | Lifecycle | Admin returns exam with valid reason | `200 OK`; status becomes `RETURNED_FOR_CORRECTION`; exam unlocked. |
| `TC-LIFE-05` | Lifecycle | Teacher corrects returned exam and resubmits | `200 OK`; status returns to `PENDING_APPROVAL`. |
| `TC-LIFE-06` | Lifecycle | Admin approves exam | `200 OK`; status becomes `APPROVED`; exam remains unpublished. |
| `TC-LIFE-07` | Lifecycle | Student attempts to start exam in `APPROVED` status | `400 BadRequest` or `404 NotFound` (`EXAM_NOT_PUBLISHED`). |
| `TC-PUB-01` | Publication | Teacher calls `/publish` on draft under `REQUIRE_APPROVAL` | `403 Forbidden` (`APPROVAL_REQUIRED_BY_POLICY`). |
| `TC-PUB-02` | Publication | Admin publishes `APPROVED` exam with valid invariants | `200 OK`; status becomes `PUBLISHED`; snapshots frozen. |
| `TC-PUB-03` | Publication | Admin publishes `APPROVED` exam after component max score was altered | `400 BadRequest` (`MARKS_COMPONENT_MISMATCH`); publish rejected. |
| `TC-POL-01` | Policy Change | Switch `DIRECT` $\rightarrow$ `REQUIRE_APPROVAL` with existing drafts | Existing drafts can no longer be directly published; must be submitted. |
| `TC-POL-02` | Policy Change | Switch `REQUIRE_APPROVAL` $\rightarrow$ `DIRECT` with pending exams | Pending exams are NOT auto-published; teacher can now directly publish. |
| `TC-CONC-01`| Concurrency | Concurrent approval by two administrators | One succeeds; second receives `409 Conflict` (`CONCURRENT_MUTATION_DETECTED`). |
| `TC-TEN-01` | Multi-Tenant | Admin from Tenant A attempts to approve exam from Tenant B | `404 NotFound` or `403 Forbidden`. |
| `TC-AUD-01` | Auditability | Database error injected during audit log creation | Entire approval transaction rolls back; exam status remains `PENDING_APPROVAL`. |
| `TC-REG-01` | Regression | Full Step 5F direct publish workflow in a `DIRECT_PUBLISH` school | Passes 100% identically to Step 5F baseline. |

---

## 6. Architectural Questions & Operational Clarifications

All three core design decisions have been resolved and incorporated. The following operational implementation notes are confirmed:
1. **Deadlock Escalation Path:** When a single school administrator authors a test in a school with no second administrator, the approved escalation path is for a designated `TENANT_ADMIN` or platform `SUPER_ADMIN` to perform the review. The system provides clear UI messaging explaining why the author cannot approve it.
2. **Reopening Approved Exams:** Once an examination is `APPROVED`, any structural change (modifying questions, duration, or marks) requires returning the exam to `RETURNED_FOR_CORRECTION` (or `DRAFT`), which automatically revokes approval.
3. **Audit Immutability:** Audit records are strictly append-only, enforced by omitting write/update/delete handlers at the API and repository layers.
