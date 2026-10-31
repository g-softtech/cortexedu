# SchoolOS v2 — Step 5F Stage 5: End-to-End Hardening, Multi-Tenant Audits & Acceptance Ledger
## Authoritative Technical Design & Implementation-Readiness Contract

> **DOCUMENT STATUS:** **AUTHORITATIVE DESIGN CONTRACT (FINAL DESIGN GATE — AWAITING IMPLEMENTATION AUTHORIZATION)**  
> **Preceding Baseline:** Branch `main` at commit [`9f8f655`](file:///c:/Users/gbemi/OneDrive/Desktop/schoolOS-v2) (*fix(cbt): resolve DEF-AUTH-01 by aligning frontend role gating with authoritative backend administrative permissions*)  
> **Documentation Baseline:** Commit [`69acec8`](file:///c:/Users/gbemi/OneDrive/Desktop/schoolOS-v2) (*docs(cbt): reconcile DEF-AUTH-01 automated test total to 141 passing tests*)  
> **Target Test Database:** `schoolos_v2_test` (46 tables verified; 15 applied migrations; `schoolos_v2_dev` strictly frozen at 21 tables)  
> **Automated Verification Baseline:** 141 / 141 passing tests across 9 CBT test suites (112 backend tests, 29 frontend tests)  
> **Scope Boundary:** Technical design, threat modeling, verification architecture, test matrices, and acceptance ledger only. **Zero application code, schema alterations, migrations, database writes, or runtime behavior modifications are authorized by this document.**

---

## 1. Executive Summary & Purpose

### 1.1 Objective & Context
Following the formal implementation and verification of:
- **Stage 1:** Additive Schema & Database Migration Tier (commit [`661a30b`](file:///c:/Users/gbemi/OneDrive/Desktop/schoolOS-v2))
- **Stage 2:** Backend Policy & Administrative Configuration Tier (commit [`e2b6bff`](file:///c:/Users/gbemi/OneDrive/Desktop/schoolOS-v2))
- **Stage 3:** Examination Lifecycle & Approval Gating Engine (commit [`acd222c`](file:///c:/Users/gbemi/OneDrive/Desktop/schoolOS-v2))
- **Stage 4:** Frontend Studio, Approval Queue & Settings UI Tier (commit [`02ac357`](file:///c:/Users/gbemi/OneDrive/Desktop/schoolOS-v2))
- **DEF-AUTH-01 Resolution:** Frontend/backend role alignment ensuring `SUPER_ADMIN`, `TENANT_ADMIN`, and `SCHOOL_ADMIN` possess authoritative administrative authority while `PRINCIPAL` is strictly excluded (commit [`9f8f655`](file:///c:/Users/gbemi/OneDrive/Desktop/schoolOS-v2))

Step 5F now enters **Stage 5: End-to-End Hardening, Multi-Tenant Audits & Acceptance Ledger**.

Stage 5 is the final acceptance and verification gate for the complete Computer-Based Testing (CBT) Publishing Permissions and Approval Workflow. Its primary purpose is not to add speculative product features, but to rigorously stress-test, harden, and document the empirical correctness, multi-tenant isolation, operational fault tolerance, concurrency safety, and mathematical integrity of the entire end-to-end CBT system.

### 1.2 Architectural Decoupling from Step 5G and Future Student CBT
To preserve architectural boundaries:
1. **Strictly Decoupled from Step 5G:** Stage 5 verifies upstream CBT authoring, policy, review, publication, student attempt sitting, objective grading, and closing. It does **not** ingest scores into `AssessmentScore` or `SubjectResult`, which remains strictly the charter of **Step 5G: CBT-to-Gradebook Integration Pipeline**.
2. **Strictly Decoupled from Future Student Direct Access:** Stage 5 acknowledges the approved product direction for student-facing direct-browser CBT access (examination-specific credentials, dedicated examination URL, invigilator verification) as an architectural boundary without implementing login flows, credential generation, or proctoring in Stage 5.

```mermaid
flowchart TD
    subgraph Step5FStage5["Step 5F — Stage 5: Hardening & Acceptance Gate (This Contract)"]
        direction TB
        PRE["1. Preflight Verification & Checkpoint Seal"] --> WORKFLOW["2. End-to-End Workflow Audit"]
        WORKFLOW --> MATRICES["3. Hardening & Threat Matrices<br/>(Lifecycle, Auth, Multi-Tenant, Concurrency)"]
        MATRICES --> SUITES["4. Hardening Test Suites Execution<br/>(141 Existing + Stage 5 Hardening)"]
        SUITES --> BROWSER["5. End-to-End Browser Acceptance"]
        BROWSER --> LEDGER["6. Consolidated Acceptance Ledger Seal"]
    end

    subgraph FuturePhases["Downstream Roadmaps (Strictly Out of Scope)"]
        direction LR
        STUDENT_ACCESS["Future Student CBT Phase:<br/>Direct URL, Exam Credentials, Invigilation"]
        STEP_5G["Step 5G Pipeline:<br/>CBT-to-Gradebook Ingestion & Result Publishing"]
    end

    Step5FStage5 -.->|Requires Formal Acceptance Gate| FuturePhases
```

---

## 2. Forensic Review of the Complete Existing CBT Workflow

An empirical inspection of the actual implementation across backend controllers, services, repositories, database models, and frontend interfaces reveals the exact deployed CBT workflow:

```mermaid
sequenceDiagram
    autonumber
    actor T as Teacher (Author)
    actor A as School Admin (Reviewer)
    actor S as Candidate Student
    participant API as NestJS API (:3005)
    participant DB as PostgreSQL (schoolos_v2_test)

    Note over T,DB: Phase 1: Authoring & Policy Configuration
    opt Policy Setup
        A->>API: PUT /api/v1/cbt/schools/:schoolId/policy (REQUIRE_APPROVAL)
        API->>DB: UPDATE acd_cbt_school_configs + INSERT acd_cbt_audit_logs
    end
    T->>API: POST /api/v1/cbt/exams (DRAFT, bound to AssessmentComponent)
    API->>DB: INSERT acd_cbt_exams (status: DRAFT, version: 1)
    T->>API: PUT /api/v1/cbt/exams/:id/questions (Objective Questions & Points)
    API->>DB: INSERT/UPDATE acd_cbt_questions & acd_cbt_options

    Note over T,DB: Phase 2: Submission & Approval Lifecycle
    alt School Policy: REQUIRE_APPROVAL
        T->>API: POST /api/v1/cbt/exams/:id/submit
        API->>DB: UPDATE status=PENDING_APPROVAL, version=version+1 + INSERT acd_cbt_audit_logs
        A->>API: GET /api/v1/cbt/exams/approval-queue
        API->>DB: SELECT pending exams (Enrich with canApprove & selfReviewBlocked)
        alt Return for Correction
            A->>API: POST /api/v1/cbt/exams/:id/return (reason >= 5 chars)
            API->>DB: UPDATE status=RETURNED_FOR_CORRECTION + INSERT acd_cbt_audit_logs
            T->>API: PUT /api/v1/cbt/exams/:id (Correct & Resubmit)
            API->>DB: UPDATE status=PENDING_APPROVAL + INSERT acd_cbt_audit_logs
        end
        A->>API: POST /api/v1/cbt/exams/:id/approve (Anti-Self-Approval Enforced)
        API->>DB: UPDATE status=APPROVED, version=version+1 + INSERT acd_cbt_audit_logs
        A->>API: POST /api/v1/cbt/exams/:id/publish (Re-validates 8 Invariants)
        API->>DB: UPDATE status=PUBLISHED, publishedPayload, presentationPayload + INSERT acd_cbt_audit_logs
    else School Policy: DIRECT_PUBLISH
        T->>API: POST /api/v1/cbt/exams/:id/publish (Direct Validation & Snapshot Compilation)
        API->>DB: UPDATE status=PUBLISHED, publishedPayload, presentationPayload + INSERT acd_cbt_audit_logs
    end

    Note over S,DB: Phase 3: Candidate Sitting & Grading
    S->>API: POST /api/v1/cbt/student/attempts/start
    API->>DB: Verify enrollment/cohort + INSERT acd_cbt_attempts & preallocated answer rows
    loop In-Progress Autosave
        S->>API: POST /api/v1/cbt/student/attempts/:id/save-answer (CAS versioning)
        API->>DB: UPDATE acd_cbt_attempt_answers SET answerPayload, version=version+1
    end
    S->>API: POST /api/v1/cbt/student/attempts/:id/submit
    API->>DB: Atomic grading (SINGLE/TRUE_FALSE/MULTI) + UPDATE status=SUBMITTED/TIMED_OUT
    S->>API: GET /api/v1/cbt/student/attempts/:id/result
    API-->>S: Return score summary (Privacy guarded by showScoreImmediate)
```

### 2.1 Concrete Architectural Mapping

| Workflow Step | API Endpoint / Route | Frontend Route | Key Service / Method | Primary Model / Tables | Authorization & Guards |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Policy Configuration** | `GET / PUT /api/v1/cbt/schools/:schoolId/policy` | `/dashboard/cbt/settings` | `CBTConfigService.updateSchoolPolicy` | `CBTSchoolConfig` (`acd_cbt_school_configs`), `CBTAuditLog` | `JwtAuthGuard`, `SUPER_ADMIN`, `TENANT_ADMIN`, `SCHOOL_ADMIN`. Teachers rejected (403). |
| **Exam Draft Creation** | `POST /api/v1/cbt/exams` | `/dashboard/cbt/exams` | `CBTExamService.createDraftExam` | `CBTExam` (`acd_cbt_exams`) | Primary teacher in `TeacherSubjectAssignment` or Admin. |
| **Question Synchronization** | `PUT /api/v1/cbt/exams/:id/questions` | `/dashboard/cbt/exams` (Studio modal) | `CBTQuestionService.syncQuestions` | `CBTQuestion`, `CBTOption` | Author teacher or Admin. Exam must be `DRAFT` or `RETURNED_FOR_CORRECTION`. |
| **Gradebook Linking** | `POST/PUT /api/v1/cbt/exams` (`assessmentComponentId`) | `/dashboard/cbt/exams` (Component dropdown) | `CBTExamService.createDraftExam` / `updateDraftExam` | `AssessmentComponent` (`assessment_components`) | 1:1 binding uniqueness enforced by `@@unique([tenantId, schoolId, assessmentComponentId])`. |
| **Submission for Approval** | `POST /api/v1/cbt/exams/:id/submit` | `/dashboard/cbt/exams` (Submit action) | `CBTApprovalService.submitForApproval` | `CBTExam`, `CBTAuditLog` | Author teacher or Admin. Pre-validates questions $\ge 1$, marks match component, objective types only. |
| **Approval Queue Listing** | `GET /api/v1/cbt/exams/approval-queue` | `/dashboard/cbt/approvals` | `CBTApprovalService.getApprovalQueue` | `CBTExam`, `StaffProfile` | `SUPER_ADMIN`, `TENANT_ADMIN`, `SCHOOL_ADMIN`. Enriches each item with `canApprove` and `selfReviewBlocked`. |
| **Return for Correction** | `POST /api/v1/cbt/exams/:id/return` | `/dashboard/cbt/approvals` (Return modal) | `CBTApprovalService.returnExamForCorrection` | `CBTExam`, `CBTAuditLog` | Administrative authority required. Validates mandatory `reason` ($\ge 5$ characters). |
| **Examination Approval** | `POST /api/v1/cbt/exams/:id/approve` | `/dashboard/cbt/approvals` (Approve modal) | `CBTApprovalService.approveExam` | `CBTExam`, `CBTAuditLog` | Strict anti-self-approval: `caller.userId !== author.userId && caller.userId !== exam.submittedBy`. |
| **Examination Publication** | `POST /api/v1/cbt/exams/:id/publish` | `/dashboard/cbt/exams` or `/approvals` | `CBTPublicationService.publishExam` | `CBTExam`, `CBTAuditLog` | Under `REQUIRE_APPROVAL`: Admin only and exam must be `APPROVED`. Under `DIRECT_PUBLISH`: Author/Admin on `DRAFT`. Re-validates 8 invariants, compiles frozen snapshots. |
| **Examination Closing** | `POST /api/v1/cbt/exams/:id/close` | `/dashboard/cbt/exams` | `CBTExamService.closeExam` | `CBTExam`, `CBTAuditLog` | Author/Admin. Transitions `PUBLISHED` or `ACTIVE` $\rightarrow$ `CLOSED`. |
| **Student Attempt Start** | `POST /api/v1/cbt/student/attempts/start` | `/dashboard/cbt` / `/cbt/runner/[id]` | `CBTAttemptService.startAttempt` | `CBTAttempt`, `CBTAttemptAnswer` | Student must be enrolled in class, matching arm/campus. Idempotent resume. Strict single-attempt constraint. |
| **Autosave Answer** | `POST /api/v1/cbt/student/attempts/:id/save-answer` | `/cbt/runner/[attemptId]` | `CBTAttemptService.saveAnswer` | `CBTAttemptAnswer` (`acd_cbt_attempt_answers`) | Student ownership check, zero-grace-period deadline check, CAS version increment (`version = version + 1`). |
| **Submit Attempt & Grading**| `POST /api/v1/cbt/student/attempts/:id/submit` | `/cbt/runner/[attemptId]` | `CBTAttemptService.submitAttempt` | `CBTAttempt`, `CBTAttemptAnswer` | Objective auto-grading engine. Transitions `IN_PROGRESS` $\rightarrow$ `SUBMITTED` (or `TIMED_OUT` if late). |
| **Student Result View** | `GET /api/v1/cbt/student/attempts/:id/result` | `/cbt/runner/[attemptId]` | `CBTAttemptService.getAttemptResult` | `CBTAttempt`, `CBTExam` | Student ownership check. Suppresses score if `showScoreImmediate: false`. Never leaks answer keys. |
| **Audit Log Trail** | Internal database transactions | Embedded in UI inspection drawers | `CBTRepository` transactional methods | `CBTAuditLog` (`acd_cbt_audit_logs`) | Append-only. Enforced inside same Prisma transaction as status updates. |

---

## 3. Stage 5 Hardening & Verification Requirements

### 3.1 Lifecycle Integrity & State Machine Matrix
The CBT lifecycle represents a deterministic finite state machine. Stage 5 must formally verify every permitted transition and verify that all invalid transitions are rejected fail-closed with HTTP `409 Conflict`.

```mermaid
stateDiagram-v2
    [*] --> DRAFT: Create Exam
    DRAFT --> PENDING_APPROVAL: Submit (under REQUIRE_APPROVAL)
    DRAFT --> PUBLISHED: Direct Publish (under DIRECT_PUBLISH)
    
    PENDING_APPROVAL --> RETURNED_FOR_CORRECTION: Admin Return (Reason >= 5 chars)
    PENDING_APPROVAL --> APPROVED: Admin Approve (Strict Anti-Self-Approval)
    
    RETURNED_FOR_CORRECTION --> PENDING_APPROVAL: Teacher Resubmit
    RETURNED_FOR_CORRECTION --> PUBLISHED: Direct Publish (if policy toggled to DIRECT)
    
    APPROVED --> PUBLISHED: Admin Publish (Re-verifies 8 Invariants)
    APPROVED --> RETURNED_FOR_CORRECTION: Admin Reopen / Return
    
    PUBLISHED --> ACTIVE: Start Window Reached
    PUBLISHED --> CLOSED: Admin/Teacher Close
    ACTIVE --> CLOSED: Admin/Teacher Close
    
    CLOSED --> ARCHIVED: Administrative Archive
    
    %% Invalid Transitions (Strictly Rejected)
    PENDING_APPROVAL --> PUBLISHED: 409 Conflict (Must be APPROVED first)
    APPROVED --> PENDING_APPROVAL: 409 Conflict
    PUBLISHED --> DRAFT: 409 Conflict (Immutable)
    CLOSED --> DRAFT: 409 Conflict (Immutable)
    CLOSED --> PUBLISHED: 409 Conflict
```

#### Detailed Transition Verification Matrix:
| From Status | Event / Endpoint | To Status | Permitted? | Condition / Assertion |
| :--- | :--- | :--- | :---: | :--- |
| `DRAFT` | `POST /submit` | `PENDING_APPROVAL` | **YES** | Policy must be `REQUIRE_APPROVAL`; valid questions & component link. |
| `DRAFT` | `POST /publish` | `PUBLISHED` | **CONDITIONAL** | Only if policy is `DIRECT_PUBLISH`. Rejects with `403` if policy is `REQUIRE_APPROVAL`. |
| `DRAFT` | `POST /approve` | — | **NO** | Rejects with `409 Conflict` (`INVALID_LIFECYCLE_TRANSITION`). |
| `DRAFT` | `POST /return` | — | **NO** | Rejects with `409 Conflict` (`INVALID_LIFECYCLE_TRANSITION`). |
| `PENDING_APPROVAL` | `POST /approve` | `APPROVED` | **YES** | Admin must not be author or submitter; increments version. |
| `PENDING_APPROVAL` | `POST /return` | `RETURNED_FOR_CORRECTION` | **YES** | Admin must provide non-empty reason ($\ge 5$ chars). |
| `PENDING_APPROVAL` | `POST /publish` | — | **NO** | Rejects with `409 Conflict` (`EXAM_NOT_APPROVED`). |
| `PENDING_APPROVAL` | `PUT /exams/:id` | — | **NO** | Rejects with `409 Conflict` (`CANNOT_EDIT_SUBMITTED_EXAM`). Content locked! |
| `PENDING_APPROVAL` | `PUT /questions` | — | **NO** | Rejects with `409 Conflict` (`CANNOT_EDIT_SUBMITTED_EXAM`). Questions locked! |
| `RETURNED_FOR_CORRECTION` | `PUT /exams/:id` | `RETURNED_FOR_CORRECTION` | **YES** | Editing unlocked for teacher revisions. |
| `RETURNED_FOR_CORRECTION` | `PUT /questions` | `RETURNED_FOR_CORRECTION` | **YES** | Question modifications unlocked. |
| `RETURNED_FOR_CORRECTION` | `POST /resubmit` | `PENDING_APPROVAL` | **YES** | Re-verifies pre-submission invariants; clears old return reason. |
| `RETURNED_FOR_CORRECTION` | `POST /approve` | — | **NO** | Rejects with `409 Conflict` (Must be resubmitted first). |
| `APPROVED` | `POST /publish` | `PUBLISHED` | **YES** | Admin only. Re-executes 8-step validation compiler and generates snapshots. |
| `APPROVED` | `PUT /exams/:id` | — | **NO** | Rejects with `409 Conflict` (`CANNOT_EDIT_APPROVED_EXAM`). Metadata locked! |
| `APPROVED` | `PUT /questions` | — | **NO** | Rejects with `409 Conflict` (`CANNOT_EDIT_APPROVED_EXAM`). Questions locked! |
| `APPROVED` | `POST /submit` | — | **NO** | Rejects with `409 Conflict` (`INVALID_LIFECYCLE_TRANSITION`). |
| `APPROVED` | `POST /attempts/start` | — | **NO** | Rejects with `400 BadRequest` (`EXAM_NOT_AVAILABLE`). Not active for students! |
| `PUBLISHED` | `POST /close` | `CLOSED` | **YES** | Transitions exam window to closed. |
| `PUBLISHED` | `PUT /exams/:id` | — | **NO** | Rejects with `409 Conflict` (`CANNOT_EDIT_PUBLISHED_EXAM`). |
| `PUBLISHED` | `PUT /questions` | — | **NO** | Rejects with `409 Conflict` (`CANNOT_EDIT_PUBLISHED_EXAM`). |
| `CLOSED` | `POST /publish` | — | **NO** | Rejects with `409 Conflict` (`EXAM_NOT_IN_DRAFT`). |
| `CLOSED` | `POST /close` | — | **NO** | Rejects with `409 Conflict` (`EXAM_ALREADY_CLOSED`). |
| `CLOSED` | `POST /attempts/start` | — | **NO** | Rejects with `400 BadRequest` (`EXAM_NOT_AVAILABLE`). |

---

### 3.2 Authorization & Role Boundary Matrix (Including DEF-AUTH-01)
Following the DEF-AUTH-01 resolution, CBT administrative privileges are strictly limited to `SUPER_ADMIN`, `TENANT_ADMIN`, and `SCHOOL_ADMIN`. Teachers hold authoring privileges for assigned cohorts. All other roles are completely unauthorized.

| Persona / Role Assignment | Configure Policy | View Approval Queue | Approve Exam | Return Exam | Publish Approved Exam | Direct Publish (DRAFT) | Create / Edit Draft Exam | Sitting Attempts (Student) |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **`SUPER_ADMIN` (Platform)** | **ALLOW** | **ALLOW** | **ALLOW** (Non-Author) | **ALLOW** | **ALLOW** | **ALLOW** | **ALLOW** | DENY (403 Non-Student) |
| **`TENANT_ADMIN` (Tenant-wide)**| **ALLOW** | **ALLOW** | **ALLOW** (Non-Author) | **ALLOW** | **ALLOW** | **ALLOW** | **ALLOW** | DENY (403 Non-Student) |
| **`SCHOOL_ADMIN` (School-wide)**| **ALLOW** | **ALLOW** | **ALLOW** (Non-Author) | **ALLOW** | **ALLOW** | **ALLOW** | **ALLOW** | DENY (403 Non-Student) |
| **`TEACHER` (Assigned Primary)**| DENY (403) | DENY (403) | DENY (403) | DENY (403) | DENY (403) | **ALLOW** (Under DIRECT) | **ALLOW** (Assigned Cohort)| DENY (403 Non-Student) |
| **`TEACHER` (Unassigned Cohort)**| DENY (403) | DENY (403) | DENY (403) | DENY (403) | DENY (403) | DENY (403) | DENY (403) | DENY (403 Non-Student) |
| **`PRINCIPAL` (Without Admin)** | **DENY (403)** | **DENY (403)** | **DENY (403)** | **DENY (403)** | **DENY (403)** | DENY (403) | DENY (403 No Assignment) | DENY (403 Non-Student) |
| **`VICE_PRINCIPAL` (Alone)** | **DENY (403)** | **DENY (403)** | **DENY (403)** | **DENY (403)** | **DENY (403)** | DENY (403) | DENY (403 No Assignment) | DENY (403 Non-Student) |
| **Dual: `[PRINCIPAL, SCHOOL_ADMIN]`**| **ALLOW** | **ALLOW** | **ALLOW** (Via Admin) | **ALLOW** | **ALLOW** | **ALLOW** | **ALLOW** | DENY (403 Non-Student) |
| **`STUDENT` (Enrolled in Cohort)**| DENY (403) | DENY (403) | DENY (403) | DENY (403) | DENY (403) | DENY (403) | DENY (403) | **ALLOW** (Published Only) |
| **`STUDENT` (Wrong Cohort/Campus)**| DENY (403) | DENY (403) | DENY (403) | DENY (403) | DENY (403) | DENY (403) | DENY (403) | **DENY (403 Cohort Mismatch)**|
| **Suspended / Inactive User** | DENY (403) | DENY (403) | DENY (403) | DENY (403) | DENY (403) | DENY (403) | DENY (403) | DENY (403 Inactive) |

---

### 3.3 Multi-Tenant and Cross-School Security Matrix
SchoolOS v2 relies on strict multi-tenant isolation. No authenticated entity in Tenant A or School A may inspect, mutate, or affect entities in Tenant B or School B.

```mermaid
flowchart LR
    subgraph TenantA["Tenant Alpha (School A1 & A2)"]
        direction TB
        EXAM_A["CBTExam (School A1)"]
        POLICY_A["CBTSchoolConfig (School A1)"]
        ATTEMPT_A["CBTAttempt (Student Alpha)"]
        AUDIT_A["CBTAuditLog (School A1)"]
    end

    subgraph TenantB["Tenant Beta (School B1)"]
        direction TB
        USER_B["User Beta (Admin / Teacher / Student)"]
    end

    USER_B -.->|Attempt Cross-Tenant PUT Policy| POLICY_A
    USER_B -.->|Attempt Cross-Tenant GET / PUT Exam| EXAM_A
    USER_B -.->|Attempt Cross-Tenant Start / Save Attempt| ATTEMPT_A
    USER_B -.->|Attempt Cross-Tenant Audit Log Leak| AUDIT_A

    POLICY_A x--x|Blocked: 403 Forbidden| USER_B
    EXAM_A x--x|Blocked: 404 Not Found| USER_B
    ATTEMPT_A x--x|Blocked: 404 / 403 Forbidden| USER_B
    AUDIT_A x--x|Blocked: Scoped Query (Zero Rows)| USER_B
```

#### Multi-Tenant & Cross-School Penetration Vectors:
1. **Cross-Tenant Policy Read/Write (`PEN-TEN-01`):**
   - User from Tenant B calls `GET /api/v1/cbt/schools/:schoolAId/policy` or `PUT /api/v1/cbt/schools/:schoolAId/policy`.
   - *Requirement:* Database tenant check rejects with `403 Forbidden` (`User does not belong to this school organization`).
2. **Cross-Tenant Examination Details & Question Sync (`PEN-TEN-02`):**
   - Teacher or Admin from Tenant B calls `GET /api/v1/cbt/exams/:examAId?schoolId=:schoolAId` or `PUT /api/v1/cbt/exams/:examAId/questions`.
   - *Requirement:* Rejects with `404 Not Found` (`CBT exam not found`) or `403 Forbidden`. Zero metadata or question leakage.
3. **Cross-Tenant Approval Queue Spoofing (`PEN-TEN-03`):**
   - Admin from Tenant B calls `GET /api/v1/cbt/exams/approval-queue?schoolId=:schoolAId`.
   - *Requirement:* Rejects with `403 Forbidden`. No pending exams from Tenant A are exposed.
4. **Cross-Tenant Exam Approval / Return Execution (`PEN-TEN-04`):**
   - Admin from Tenant B calls `POST /api/v1/cbt/exams/:examAId/approve` or `POST /api/v1/cbt/exams/:examAId/return`.
   - *Requirement:* Rejects with `404 Not Found` or `403 Forbidden`. Status and version remain untouched.
5. **Cross-School Exam Approval within Same Tenant (`PEN-SCH-01`):**
   - Admin possessing `SCHOOL_ADMIN` in School A1 attempts to approve an exam authored in School A2 (same tenant).
   - *Requirement:* `cbt-exam.service.ts` validates `membership.roleAssignments` specifically for the target `schoolId`. Rejects with `403 Forbidden` unless the user holds `TENANT_ADMIN` covering both schools.
6. **Cross-Tenant Student Sitting Attempt (`PEN-TEN-05`):**
   - Student from Tenant B calls `POST /api/v1/cbt/student/attempts/start` targeting an exam in School A.
   - *Requirement:* `resolveStudentContext` checks tenant membership and school enrollment; rejects with `403 Forbidden` (`You do not have access to this school organization`).
7. **Cross-Student Attempt Hijacking (`PEN-STU-01`):**
   - Student A attempts to call `GET /api/v1/cbt/student/attempts/:attemptBId` or `POST /save-answer` or `POST /submit`.
   - *Requirement:* Authoritative ownership check asserts `attempt.studentId === ctx.student.id`. Rejects with `403 Forbidden` (`You cannot modify another student's attempt answers`).
8. **Direct Identifier Guessing & Tampering (`PEN-ID-01`):**
   - Manipulating `questionId`, `optionId`, or `attemptId` across boundaries.
   - *Requirement:* Server-authoritative validation checks that `questionId` belongs to `exam.questions` and `optionId` belongs to `question.options`. Rejects with `400 BadRequest`.

---

### 3.4 Campus & Academic Boundary Invariants

#### 3.4.1 Empirical Forensic Findings
1. **Relational Schema Hierarchy:**
   - `Tenant` $\rightarrow$ `School` $\rightarrow$ `Campus`.
   - `StudentEnrollment` specifies `campusId String` (mandatory in schema).
   - `ClassArm` specifies `campusId String?` (optional in schema).
   - `CBTExam` specifies `classId String?` and `classArmId String?`. `CBTExam` does **not** have a direct `campusId` column.
2. **Current Deployed Scoping Logic:**
   - In `cbt-attempt.service.ts` lines 158-163:
     ```typescript
     if (exam.classArmId && exam.classArm?.campusId && enrollment.campusId !== exam.classArm.campusId) {
       throw new ForbiddenException({
         code: "WRONG_CAMPUS_COHORT",
         message: "Student is not located on the campus site targeted by this examination.",
       });
     }
     ```
3. **Identified Campus Boundary Risks (Documented Without Inventing New Unapproved Policies):**
   - *Risk C-1: Multi-Campus Whole-Class Examinations:* When an exam is created for an entire grade level (`classId` set, `classArmId` null), students from *all* campuses in the school can sit for it, provided their class matches. If a school intends an exam for only Campus A, it must be bound to a Class Arm assigned to Campus A.
   - *Risk C-2: Class Arm Missing Campus Association:* If a `ClassArm` record has `campusId = null`, the campus cohort check evaluates to false, allowing students enrolled on any campus in that arm to sit.
   - *Risk C-3: Student Campus Transfers:* If a student transfers to another campus mid-term and their `StudentEnrollment.campusId` is updated, they are immediately evaluated against their new campus. Any attempt started prior to transfer is preserved, but new attempts reflect the updated campus.

---

### 3.5 Concurrency & Transactional Integrity Matrix
Stage 5 must test concurrent load, racing conditions, and transaction abort semantics.

| Concurrency Scenario | Competing Operations | Concurrency Control Mechanism | Expected Outcome & Invariants |
| :--- | :--- | :--- | :--- |
| **Race 1: Concurrent Approvals** | Two admins trigger `POST /approve` on the same `PENDING_APPROVAL` exam simultaneously. | Optimistic locking on `version` (`exam.version === params.expectedVersion`) inside `$transaction`. | Exactly one succeeds (`200 OK`, `version = version + 1`, `APPROVED`). The second receives `409 Conflict` (`CONCURRENT_MUTATION_DETECTED`). |
| **Race 2: Concurrent Approve vs Return** | Admin 1 approves while Admin 2 returns for correction. | Optimistic locking on `version` and status check in `$transaction`. | Exactly one succeeds. The loser receives `409 Conflict`. Zero split-brain states. |
| **Race 3: Policy Switch vs Publish** | Admin switches policy to `REQUIRE_APPROVAL` while Teacher calls `/publish` on a `DRAFT`. | Policy lookup inside publication validation transaction. | If policy switch commits first, publication aborts with `403 Forbidden` (`APPROVAL_REQUIRED_BY_POLICY`). If publish commits first, exam becomes `PUBLISHED`. |
| **Race 4: Duplicate Submission** | Teacher double-clicks `/submit` or network retry sends duplicate requests. | Status check asserting `status IN ['DRAFT', 'RETURNED_FOR_CORRECTION']` inside `$transaction`. | First request transitions to `PENDING_APPROVAL`. Second request receives `409 Conflict` (`INVALID_LIFECYCLE_TRANSITION`). |
| **Race 5: Competing Autosaves (Same Question)** | Two autosaves on the same question arrive out-of-order or simultaneously. | Compare-And-Swap (CAS) on `CBTAttemptAnswer.version` (`UPDATE ... WHERE version = $version`). | Winner increments version and updates payload. Loser receives `409 Conflict` (`STALE_ANSWER_VERSION`). |
| **Race 6: Concurrent Attempt Starts** | Student double-clicks start exam or two browser tabs open simultaneously. | Database unique constraint `@@unique([examId, studentId])` + `P2002` error catcher. | Exactly one attempt row is created in DB. Second request catches `P2002` and idempotently returns the existing attempt session. |
| **Race 7: Autosave Racing Deadline Expiration** | Candidate saves answer at the exact millisecond deadline passes. | Server-authoritative timer check before save + CAS timeout finalization. | Server detects expiration, immediately finalizes attempt as `TIMED_OUT`, rejects save with `403 Forbidden` (`EXAM_DEADLINE_EXPIRED`). |
| **Race 8: Concurrent Attempt Finalization** | Candidate submits at exact moment server timeout triggers. | CAS status check (`finalizeAttemptCAS`: `WHERE status = 'IN_PROGRESS'`). | Exactly one process wins and sets status. The competing process re-reads the committed state and returns the finalized result idempotently. |
| **Fault 1: Audit Log Failure Rollback** | Database error injected during `cBTAuditLog.create` (e.g. disk full / constraint failure). | Wrapped in Prisma interactive `$transaction(async (tx) => { ... })`. | Entire transaction aborts. Examination status, version, and timestamps roll back cleanly. Zero un-audited mutations! |

---

### 3.6 Attempt & Grading Integrity Invariants

1. **Eligibility Enforcement:**
   - Active user check (`!user.isSuspended && user.isActive`).
   - Active student check (`student.status === StudentStatus.ACTIVE`).
   - Active academic enrollment check (`StudentEnrollment.status === ACTIVE` for current `academicYearId`).
   - Class cohort match (`enrollment.classId === exam.classId`).
   - Class arm match (`exam.classArmId` matches `enrollment.classArmId` if set).
   - Campus match (`exam.classArm.campusId === enrollment.campusId` if set).
2. **Single Attempt Strict Rule:**
   - Database constraint: `@@unique([examId, studentId])`.
   - Any attempt to restart after `SUBMITTED`, `TIMED_OUT`, or `CANCELLED` status returns `409 Conflict` (`ATTEMPT_ALREADY_COMPLETED` or `ATTEMPT_CANCELLED`).
3. **Server-Authoritative Timing:**
   - Authoritative deadline: $\min(\text{startedAt} + \text{durationMinutes}, \text{endDateTime})$.
   - Zero client trust: Client clock manipulation has 0 effect on server evaluation.
   - Zero grace period: Saves and submissions past deadline are finalized as `TIMED_OUT`.
4. **Secrecy & Answer-Key Leak Prevention:**
   - `presentationPayload` generated during publication completely omits `isCorrect` and `explanation`.
   - Candidate sitting endpoints (`/attempts/start`, `/attempts/:id`, `/attempts/:id/result`) return zero answer keys.
   - Result endpoint suppresses score display when `showScoreImmediate = false`.
5. **Deterministic Randomization:**
   - Shuffling seed derived from `sha256(attemptId + studentId)`.
   - Fisher-Yates shuffle produces identical question and option order across reloads for the same attempt, but distinct order for different candidates.
6. **Mathematical Grading Precision:**
   - `SINGLE_CHOICE` & `TRUE_FALSE`: binary point award.
   - `MULTIPLE_CHOICE`: all-or-nothing matching (partial matches receive 0.00).
   - Unanswered questions: 0.00 points without error.
   - Percentage calculation: `(totalScore / totalMarks) * 100` evaluated via `Prisma.Decimal` with `ROUND_HALF_UP` to exactly 2 decimal places.
   - Pass determination: `totalScore >= passMarks` if `passMarks` configured; else `percentage >= 50.00%`.
7. **Cancellation Handling:**
   - Attempts in `CANCELLED` status reject starting (`409 Conflict: ATTEMPT_CANCELLED`), reject saving answers (`409 Conflict`), and reject submission (`409 Conflict`).
   - The result endpoint returns a clear advisory: *"This examination attempt was cancelled by an administrator."*

---

### 3.7 Operational Reliability & Fault Tolerance
1. **Idempotent Retries:**
   - Repeated calls to `/submit` for an already finalized attempt return the existing score without re-running grading.
   - Repeated calls to `/attempts/start` return the existing in-progress session.
2. **Graceful Handling of Expired Sessions:**
   - Token expiration during exam sitting returns HTTP `401 Unauthorized`. Frontend preserves un-saved local input and prompts re-authentication without loss of state.
3. **Database Disconnections & Partial Failures:**
   - All multi-table updates are transaction-isolated. Partial writes (e.g. status updated but audit missing, or attempt finalized but question scores missing) are impossible.
4. **Network Glitch Handling in Runner:**
   - Autosave retry mechanism surfaces clear visual connection status ("Saving...", "Saved", "Offline - Retrying").

---

## 4. Consolidated Acceptance Ledger Specification

Stage 5 requires establishing a formal, persistent **Consolidated Acceptance Ledger** that records empirical verification evidence for every single CBT requirement across automated backend tests, frontend tests, and manual browser acceptance.

### 4.1 Acceptance Ledger Columns & Definitions
1. **Acceptance ID:** Unique identifier (e.g., `ACC-LIF-01`, `ACC-AUT-01`, `ACC-TEN-01`, `ACC-CON-01`, `ACC-GRD-01`, `ACC-BRW-01`).
2. **Category:** Domain classification (Lifecycle, Authorization, Multi-Tenant, Concurrency, Grading, Browser Acceptance).
3. **Requirement:** Canonical contract statement being verified.
4. **Test Scenario:** Concrete operational test flow.
5. **Expected Result:** Formal expected outcome (HTTP status code, error code, database state, UI element).
6. **Actual Result:** Empirical result observed during execution.
7. **Verification Method:** Test harness used (Jest / Node Test Runner / Manual Playwright Browser).
8. **Evidence Artifact:** Exact terminal command, test file link, or screenshot reference.
9. **Status:** `PASSED` / `FAILED` / `PENDING_AUTHORIZATION`.
10. **Outstanding Defect:** Reference to tracked defect if failed (e.g., `DEF-AUTH-01`).
11. **Checkpoint Commit:** Exact Git commit hash verifying the state.

### 4.2 Consolidated Acceptance Ledger Specification & Status

Every verification item is strictly classified as one of:
- **Previously Verified:** Validated in Stages 1–4 and maintained via continuous regression.
- **Newly Verified (Stage 5A):** Multi-tenant, cross-school, answer-key secrecy, and role isolation demonstrated via `cbt-multi-tenant-penetration.test.js`.
- **Deferred to Stage 5B:** Concurrency safety, race condition resolution, and transactional rollback tests.
- **Deferred to Stage 5D:** End-to-end manual browser acceptance walkthrough.

| Acceptance ID | Category | Requirement Statement | Test Scenario | Expected Outcome | Verification Method | Pass/Fail Status | Verification Scope | Checkpoint |
| :--- | :--- | :--- | :--- | :--- | :--- | :---: | :---: | :---: |
| `ACC-LIF-01` | Lifecycle | Submitting draft exam under `REQUIRE_APPROVAL` | Teacher calls `POST /submit` with valid questions & component | Status becomes `PENDING_APPROVAL`, version increments, audit logged | Automated E2E (`cbt-approval.e2e.test.js`) | **PASSED** | Previously Verified | `9f8f655` |
| `ACC-LIF-02` | Lifecycle | Content locking in `PENDING_APPROVAL` | Teacher calls `PUT /exams/:id` or `PUT /questions` while pending | Rejected with HTTP `409 Conflict` (`CANNOT_EDIT_SUBMITTED_EXAM`) | Automated E2E (`cbt-approval.e2e.test.js`) | **PASSED** | Previously Verified | `9f8f655` |
| `ACC-LIF-03` | Lifecycle | Return for correction with feedback | Admin calls `POST /return` with valid feedback string | Status becomes `RETURNED_FOR_CORRECTION`, reason stored, audit logged | Automated E2E (`cbt-approval.e2e.test.js`) | **PASSED** | Previously Verified | `9f8f655` |
| `ACC-LIF-04` | Lifecycle | Resubmission of returned exam | Teacher edits returned exam and calls `POST /resubmit` | Status returns to `PENDING_APPROVAL`, old return fields cleared | Automated E2E (`cbt-approval.e2e.test.js`) | **PASSED** | Previously Verified | `9f8f655` |
| `ACC-LIF-05` | Lifecycle | Distinct approval action | Admin calls `POST /approve` on pending exam | Status becomes `APPROVED`, exam remains student-inaccessible | Automated E2E (`cbt-approval.e2e.test.js`) | **PASSED** | Previously Verified | `9f8f655` |
| `ACC-LIF-06` | Lifecycle | Separate publication of approved exam | Admin calls `POST /publish` on approved exam | Re-validates 8 invariants, compiles snapshots, status `PUBLISHED` | Automated E2E (`cbt-approval.e2e.test.js`) | **PASSED** | Previously Verified | `9f8f655` |
| `ACC-AUT-01` | Authorization | Strict Anti-Self-Approval | Admin attempts to approve exam they authored or submitted | Rejected with HTTP `403 Forbidden` (`CANNOT_SELF_APPROVE_EXAMINATION`) | Automated E2E (`cbt-approval.e2e.test.js` & `cbt-multi-tenant-penetration.test.js`) | **PASSED** | Newly Verified (5A) | `Stage 5A` |
| `ACC-AUT-02` | Authorization | Principal role exclusion (DEF-AUTH-01) | User with `PRINCIPAL` role alone attempts policy/queue/approve/return | Rejected with HTTP `403 Forbidden` (`ADMINISTRATIVE_AUTHORITY_REQUIRED`) | Automated Unit & Penetration (`cbt-role-authorization.test.js` & `cbt-multi-tenant-penetration.test.js`) | **PASSED** | Newly Verified (5A) | `Stage 5A` |
| `ACC-AUT-03` | Authorization | Dual-Role Principal + School Admin | User holding `['PRINCIPAL', 'SCHOOL_ADMIN']` calls admin actions | Authorized via `SCHOOL_ADMIN` assignment (`200 OK`) | Automated Unit & Penetration (`cbt-role-authorization.test.js` & `cbt-multi-tenant-penetration.test.js`) | **PASSED** | Newly Verified (5A) | `Stage 5A` |
| `ACC-AUT-04` | Authorization | Teacher access to admin queue | Teacher calls `GET /approval-queue` | Rejected with HTTP `403 Forbidden` (`ADMINISTRATIVE_AUTHORITY_REQUIRED`) | Automated E2E (`cbt-approval.e2e.test.js` & `cbt-multi-tenant-penetration.test.js`) | **PASSED** | Newly Verified (5A) | `Stage 5A` |
| `ACC-AUT-05` | Authorization | Dual-School Admin Scope | SCHOOL_ADMIN with active UserSchoolAccess for School A1 and A2 | Can view approval queue in both School A1 and School A2 (`200 OK`) | Automated Penetration (`cbt-multi-tenant-penetration.test.js`) | **PASSED** | Newly Verified (5A) | `Stage 5A` |
| `ACC-TEN-01` | Multi-Tenant | Cross-tenant policy mutation | Tenant B admin calls `PUT /policy` on School A | Rejected with HTTP `403 Forbidden` | Automated Penetration (`cbt-multi-tenant-penetration.test.js`) | **PASSED** | Newly Verified (5A) | `Stage 5A` |
| `ACC-TEN-02` | Multi-Tenant | Cross-tenant approval attempt | Tenant B admin calls `POST /approve` on School A exam | Rejected with HTTP `403 Forbidden` / `404 Not Found` | Automated Penetration (`cbt-multi-tenant-penetration.test.js`) | **PASSED** | Newly Verified (5A) | `Stage 5A` |
| `ACC-TEN-03` | Multi-Tenant | Cross-tenant sitting attempt | Tenant B student calls `POST /attempts/start` on School A exam | Rejected with HTTP `403 Forbidden` | Automated Penetration (`cbt-multi-tenant-penetration.test.js`) | **PASSED** | Newly Verified (5A) | `Stage 5A` |
| `ACC-TEN-04` | Cross-School | Cross-school policy mutation (DEF-CBT-02) | School Admin A1 calls `PUT /policy` on School A2 | Rejected with HTTP `403 Forbidden` | Automated Penetration (`cbt-multi-tenant-penetration.test.js`) | **PASSED** | Newly Verified (5A) | `Stage 5A` |
| `ACC-TEN-05` | Cross-School | Cross-school approval queue & approve (DEF-CBT-02) | School Admin A1 calls queue/approve/return on School A2 exam | Rejected with HTTP `403 Forbidden` | Automated Penetration (`cbt-multi-tenant-penetration.test.js`) | **PASSED** | Newly Verified (5A) | `Stage 5A` |
| `ACC-TEN-06` | Cross-School | Tenant Admin cross-school authority | Tenant Admin A accesses School A1 and School A2 queues | Authorized within tenant boundary (`200 OK`) | Automated Penetration (`cbt-multi-tenant-penetration.test.js`) | **PASSED** | Newly Verified (5A) | `Stage 5A` |
| `ACC-CON-01` | Concurrency | Concurrent administrative approval (DEF-CBT-03) | 2 admins trigger simultaneous approve requests | Winner succeeds (200); Loser receives 409 Conflict | Automated Concurrency (`cbt-concurrency-resilience.test.js`) | **PASSED** | Newly Verified (5B) | `Stage 5B` |
| `ACC-CON-02` | Concurrency | Concurrent attempt start | Competing start requests for same student | Exactly 1 DB row created; second returns session idempotently | Automated E2E (`cbt-attempt.e2e.test.js`) | **PASSED** | Previously Verified | `9f8f655` |
| `ACC-CON-03` | Concurrency | Autosave CAS version race | Two writes on same question with identical version | Winner succeeds; Loser receives 409 Conflict | Automated E2E (`cbt-attempt.e2e.test.js`) | **PASSED** | Previously Verified | `9f8f655` |
| `ACC-CON-04` | Concurrency | Policy change racing publication | Admin switches policy to REQUIRE_APPROVAL while teacher publishes draft | Transaction aborts publication with 403/409 or commits cleanly | Automated Concurrency (`cbt-concurrency-resilience.test.js`) | **PASSED** | Newly Verified (5B) | `Stage 5B` |
| `ACC-CON-05` | Concurrency | Concurrent approve vs return (DEF-CBT-03) | Admin 1 approves while Admin 2 returns simultaneously | Exactly one succeeds (200), loser receives 409 Conflict | Automated Concurrency (`cbt-concurrency-resilience.test.js`) | **PASSED** | Newly Verified (5B) | `Stage 5B` |
| `ACC-CON-06` | Concurrency | Duplicate teacher submission (DEF-CBT-03) | Concurrent submissions on same draft exam | Winner succeeds (200); Loser receives 409 Conflict | Automated Concurrency (`cbt-concurrency-resilience.test.js`) | **PASSED** | Newly Verified (5B) | `Stage 5B` |
| `ACC-CON-07` | Concurrency | Autosave racing deadline expiration | Late answer save arriving after deadline | Rejected with 403 Forbidden; attempt transitions to TIMED_OUT | Automated Concurrency (`cbt-concurrency-resilience.test.js`) | **PASSED** | Newly Verified (5B) | `Stage 5B` |
| `ACC-CON-08` | Transaction | Transactional rollback atomicity | Simulated fault during approval/finalization | State rolls back completely; zero partial mutations | Automated Concurrency (`cbt-concurrency-resilience.test.js`) | **PASSED** | Newly Verified (5B) | `Stage 5B` |
| `ACC-GRD-01` | Grading | Objective auto-grading precision | Submit attempt with mixed single, multi, and true/false | Exact points awarded; multi-choice all-or-nothing enforced | Automated E2E (`cbt-attempt.e2e.test.js`) | **PASSED** | Previously Verified | `9f8f655` |
| `ACC-GRD-02` | Grading | Half-up decimal rounding boundary | Candidate scores 10/30 (33.33%) and 20/30 (66.67%) | Exact half-up decimal rounded to 2 decimal places | Automated E2E (`cbt-attempt.e2e.test.js`) | **PASSED** | Previously Verified | `9f8f655` |
| `ACC-SEC-01` | Secrecy | Presentation snapshot sanitization | Inspect `presentationPayload` on published exam | Zero `isCorrect` markers; zero `explanation` fields | Automated Penetration (`cbt-multi-tenant-penetration.test.js`) | **PASSED** | Newly Verified (5A) | `Stage 5A` |
| `ACC-SEC-02` | Secrecy | Runtime sitting answer-key secrecy | Inspect student attempt session GET, autosave, and result | Zero correct options or answer keys returned | Automated Penetration (`cbt-multi-tenant-penetration.test.js`) | **PASSED** | Newly Verified (5A) | `Stage 5A` |
| `ACC-BRW-01` | Browser Acceptance| End-to-end publishing policy & approval | Browser walkthrough of full authoring, queue, return, approve, publish | Visually confirmed in UI without console or network errors | Manual Browser Acceptance | *DEFERRED* | Stage 5D Deferred | `Stage 5D` |

---

## 5. Architectural Boundary: Student-Facing CBT Direct-Browser Access (Deferred Phase)

To preserve architectural clarity and product discipline, this future requirement is formally sealed as an **architectural invariant and future roadmap boundary**, with **zero implementation** authorized in Stage 5.

```mermaid
flowchart TD
    subgraph CoreSchoolOS["Core SchoolOS v2 Backend & Identity"]
        TENANT["Tenant & School Context"]
        STUDENT_PROFILE["StudentProfile (Authoritative Academic Identity)"]
        ENROLLMENT["StudentEnrollment (Class, Arm, Campus Roster)"]
        EXAM_DEF["CBTExam (One Definitive School Examination)"]
        GRADEBOOK["Gradebook Component & AssessmentScore (Step 5G)"]
    end

    subgraph FutureAccess["Future Student CBT Direct-Browser Layer (Deferred Phase)"]
        URL["Dedicated Examination Browser URL<br/>(e.g., https://cbt.schoolos.ng/exam/:examCode)"]
        CREDS["Examination-Specific Temporary Credentials<br/>(Username/PIN Distributed by School at Exam Time)"]
        INVIGILATOR["School-Level Identity & Invigilator Verification<br/>(Configurable Physical / Kiosk Verification)"]
    end

    EXAM_DEF --> URL
    CREDS --> URL
    URL --> INVIGILATOR
    INVIGILATOR -->|Resolves Authoritatively to| STUDENT_PROFILE
    STUDENT_PROFILE --> ENROLLMENT
    STUDENT_PROFILE --> CBT_ATTEMPT["CBTAttempt & Grading Engine"]
    CBT_ATTEMPT -.->|Finalized Scores Ingested via Step 5G| GRADEBOOK
```

### 5.1 Sealed Architectural Invariants:
1. **One Examination Definition:** The school authors exactly one canonical examination definition (`CBTExam`). No duplicate examination definitions are created for individual students or cohorts.
2. **Authoritative Eligible Roster:** Student eligibility is derived strictly from existing academic enrollments (`StudentEnrollment`), matching `academicYearId`, `classId`, and optional `classArmId` / `campusId`.
3. **Decoupled Student Portal:** The general Student Portal dashboard must **not** display the CBT examination launch link as an open entry point.
4. **Dedicated Browser Examination URL:** Students access the test through a dedicated, standalone browser URL distributed by the school when the examination session commences.
5. **Separation of Credentials:** Examination credentials (e.g. temporary examination username and secure PIN) must **not** be the student's ordinary portal password.
6. **Authoritative Resolution to Existing Student Profile:** Examination-specific credentials must resolve server-side to the student's canonical `StudentProfile`. **Zero duplicate student identities or records are ever created.**
7. **Invigilator Verification:** Credentials alone do not prove physical identity in an examination hall. The future architecture requires configurable school-level identity verification, including invigilator check-in and sign-off for formal exams.
8. **Permanent Academic Linking:** All sitting attempts, answer logs, and scores remain permanently bound to the student's academic profile and Gradebook records.

### 5.2 Recorded Dependencies & Future Design Questions:
- *Credential Generation & Distribution:* How are examination credentials generated? (Batch print, SMS to guardians, invigilator distribution slips).
- *Invigilator Authority & Kiosk Mode:* Will invigilators have a dedicated mobile verification screen to scan or check off students before exam activation?
- *Mid-Exam Re-authentication:* If a student's workstation crashes or browser closes, how does the invigilator re-authorize resumption on another workstation?
- *Zero Stage 5 Implementation:* All of the above workflows remain deferred. Zero code, zero models, and zero migrations relating to student credentials or direct URLs will be implemented in Stage 5.

---

## 6. Strict Scope Boundaries

To prevent scope creep, the following areas are **strictly excluded** from Stage 5:
- **NO Step 5G Implementation:** No Gradebook ingestion, no `AssessmentScore` compilation, no report card calculation.
- **NO Student Exam URL Implementation:** No dedicated public/standalone exam URL.
- **NO Student Credential Generation:** No exam-specific username/PIN generation or issuance.
- **NO Student Login Portal:** No standalone student authentication screens.
- **NO Invigilator Verification Implementation:** No invigilator check-in or supervisory screens.
- **NO Biometric or External Proctoring:** No webcam feeds, facial recognition, or browser-locking lockdown browsers.
- **NO Question Banks or Subjective Questions:** CBT remains strictly objective (Single Choice, Multiple Choice, True/False) bound directly to examinations.
- **NO Multiple Attempts:** Strictly single-attempt architecture remains enforced.
- **NO Schema or Migration Alterations:** The existing 46 tables and 15 applied migrations on `schoolos_v2_test` are fixed and frozen.
- **NO Changes to Frozen `schoolos_v2_dev`:** Database `schoolos_v2_dev` remains strictly frozen at 21 tables.

---

## 7. Proposed Stage 5 Implementation Sequence & Sub-Stages

When authorized, Stage 5 will execute across **four bounded, sequential sub-stages**:

```mermaid
flowchart LR
    SUB_5A["Sub-Stage 5A:<br/>Multi-Tenant & Security Penetration Suite"] --> SUB_5B["Sub-Stage 5B:<br/>Concurrency & Transactional Resilience Suite"]
    SUB_5B --> SUB_5C["Sub-Stage 5C:<br/>Consolidated Acceptance Ledger & Verification"]
    SUB_5C --> SUB_5D["Sub-Stage 5D:<br/>End-to-End Browser Acceptance & Stage 5 Closure"]
```

### Sub-Stage 5A: Multi-Tenant & Security Penetration Suite
- **Objective:** Implement and execute dedicated automated tests asserting multi-tenant and cross-school isolation across all CBT endpoints.
- **Scope:**
  - Create `apps/api/test/cbt-multi-tenant-penetration.test.js`.
  - Assert cross-tenant rejection on policy, exam details, questions, approval queue, approvals, returns, and attempts.
  - Assert cross-school rejection for same-tenant `SCHOOL_ADMIN`.
  - Assert answer-key secrecy and exclusion across all endpoints.
- **Entry Criteria:** Stage 5 authorization granted; baseline 141 tests passing; clean working tree.
- **Exit Criteria:** `cbt-multi-tenant-penetration.test.js` passes 100% with exit code 0; zero regressions.

### Sub-Stage 5B: Concurrency & Transactional Resilience Suite
- **Objective:** Implement and execute dedicated automated tests asserting concurrency safety, race condition resolution, and transaction rollback.
- **Scope:**
  - Create `apps/api/test/cbt-concurrency-resilience.test.js`.
  - Simulate simultaneous approvals by competing administrators.
  - Simulate policy changes racing with draft publication.
  - Simulate duplicate submission requests.
  - Test transactional rollback when audit log creation fails.
- **Entry Criteria:** Sub-Stage 5A complete; clean working tree.
- **Exit Criteria:** `cbt-concurrency-resilience.test.js` passes 100% with exit code 0; zero regressions.

### Sub-Stage 5C: Consolidated Acceptance Ledger Seal
- **Objective:** Populate the Consolidated Acceptance Ledger with empirical test evidence, commands, exit codes, and timestamps.
- **Scope:**
  - Compile the complete acceptance ledger across all CBT test suites.
  - Verify full monorepo compilation (`tsc --noEmit` and `next build`).
  - Verify database baselines (`dev`: 21 tables; `test`: 46 tables).
- **Entry Criteria:** Sub-Stages 5A and 5B passing.
- **Exit Criteria:** Acceptance ledger fully populated and committed.

### Sub-Stage 5D: End-to-End Browser Acceptance & Stage 5 Closure
- **Objective:** Conduct full manual browser acceptance walkthrough of the entire CBT publishing policy and approval workflow.
- **Scope:**
  - Browser walkthrough with owner: policy toggle, teacher draft, question authoring, component linking, submission, approval queue, return with feedback, correction, resubmission, approval, publication, and student sitting.
  - Final Stage 5 documentation checkpoint and closure.
- **Entry Criteria:** Sub-Stage 5C complete.
- **Exit Criteria:** Owner browser acceptance confirmed; Git checkpoint committed.

---

## 8. Exact Verification Commands

```powershell
# 1. Web TypeScript Typecheck (Zero Errors Required)
pnpm exec tsc --noEmit -p apps/web/tsconfig.json

# 2. Next.js Production Build (All 18 Routes Compiled)
pnpm --filter @schoolos/web build

# 3. CBT Backend Role Authorization Test Suite (6 Tests)
node apps/api/test/cbt-role-authorization.test.js

# 4. CBT Policy E2E Test Suite (26 Tests)
node apps/api/test/cbt-policy.e2e.test.js

# 5. CBT Approval Lifecycle E2E Test Suite (12 Tests)
node apps/api/test/cbt-approval.e2e.test.js

# 6. CBT Authoring E2E Test Suite (25 Tests)
node apps/api/test/cbt-authoring.e2e.test.js

# 7. CBT Sitting Attempt E2E Test Suite (43 Tests)
node apps/api/test/cbt-attempt.e2e.test.js

# 8. CBT Frontend Automated Suites (29 Tests Across 4 Suites)
node apps/web/test/cbt-stage4.frontend.test.mjs
node apps/web/test/cbt-approval.frontend.test.mjs
node apps/web/test/cbt-studio.frontend.test.mjs
node apps/web/test/cbt-runner.frontend.test.mjs

# 9. Database Safety Invariant Verification
$env:DATABASE_URL="postgresql://schoolos:schoolos_password@localhost:5432/schoolos_v2_dev"
node -e "const { PrismaClient } = require('@schoolos/database'); const p = new PrismaClient(); Promise.all([p.\$queryRaw\`SELECT count(*)::int FROM information_schema.tables WHERE table_schema='public'\`, p.\$queryRaw\`SELECT count(*)::int FROM _prisma_migrations\`]).then(([t,m]) => { console.log('DEV:', t[0].count, 'tables;', m[0].count, 'migrations'); p.\$disconnect(); });"

$env:DATABASE_URL="postgresql://schoolos:schoolos_password@localhost:5432/schoolos_v2_test"
node -e "const { PrismaClient } = require('@schoolos/database'); const p = new PrismaClient(); Promise.all([p.\$queryRaw\`SELECT count(*)::int FROM information_schema.tables WHERE table_schema='public'\`, p.\$queryRaw\`SELECT count(*)::int FROM _prisma_migrations\`]).then(([t,m]) => { console.log('TEST:', t[0].count, 'tables;', m[0].count, 'migrations'); p.\$disconnect(); });"
```

---

## 9. Identified Gaps, Risks & Technical Notes

1. **Attempt Cancellation Management:**
   - `CBTAttemptStatus.CANCELLED` is fully recognized by `CBTAttemptService` (which rejects attempts to resume or submit cancelled attempts), but no administrative HTTP endpoint (`POST /cbt/attempts/:id/cancel`) was requested or created in Stages 1-4.
   - *Design Decision:* Stage 5 hardening tests will assert the service's handling of `CANCELLED` status records in the database, while tracking the administrative cancellation endpoint as a future capability in candidate administration.
2. **Campus Scoping on Class-Level Exams:**
   - Multi-campus institutions creating exams at the whole-class level without specifying a `classArmId` allow all students in that class across all campuses to sit.
   - *Design Decision:* Document this as an operational consideration: schools requiring campus isolation must scope exams to specific Class Arms.
3. **Database Pre-flight Guardrails:**
   - Every Stage 5 hardening script must enforce fail-closed preflight checks asserting that the target database is explicitly `schoolos_v2_test` and never `schoolos_v2_dev`.

---

## 10. Sub-Stage 5A & 5B Closure & Strict Stop Condition

Sub-Stages 5A (**Multi-Tenant Penetration Suite**) and 5B (**Concurrency & Resilience Suite**) are **COMPLETED, VERIFIED, AND CLOSED**.
- **Defect DEF-CBT-02 resolved** with active `UserSchoolAccess` boundary enforcement.
- **Defect DEF-CBT-03 resolved** with atomic Compare-And-Swap (CAS) lifecycle state updates and optimistic versioning.
- **Stage 5B Suite (`cbt-concurrency-resilience.test.js`):** 12/12 scenarios passing (100% pass).
- **Stage 5A Suite (`cbt-multi-tenant-penetration.test.js`):** 34/34 assertions passing (100% pass).
- **Baseline Regression Suites:** 141/141 assertions passing (100% pass across 9 suites).
- **Total Monorepo CBT Test Suite Count:** **187/187 tests passing (100% pass rate)**.
- **TypeScript & Web Production Build:** 0 compilation errors (`tsc --noEmit` on web & api); 18/18 static/dynamic routes compiled.
- **Database Safety Invariants:** `schoolos_v2_dev` frozen at 21 tables / 5 migrations; `schoolos_v2_test` at 46 tables / 17 migrations (15 finished, 15 distinct); backup dump MD5 `A42F1BDE11F211294A453091BB8943F1` verified intact.
- **STRICT HARD GATE:** Implementation of **Sub-Stages 5C and 5D remains strictly deferred** and will not begin until explicit owner review and authorization.

---

## 11. Sub-Stage 5A Execution & DEF-CBT-02 Remediation Ledger

### 11.1 Database Migration Count Reconciliation
- `schoolos_v2_test._prisma_migrations` contains **17 total rows**, **15 finished migrations**, and **15 distinct migration names**.
- On 2026-10-25 during Step 5E development, two attempts for migration `20261025120000_add_gradebook_and_academic_results` aborted before succeeding on the third attempt. Both aborted rows have `finished_at = NULL` and `applied_steps_count = 0`.
- `schoolos_v2_dev._prisma_migrations` remains strictly frozen at **5 rows / 5 finished / 5 distinct**, with 21 public tables.

### 11.2 Security Defect Report: DEF-CBT-02
- **Defect ID:** `DEF-CBT-02`
- **Title:** Cross-School Boundary Leakage for `SCHOOL_ADMIN` in Multi-School Tenants
- **Severity:** High
- **Root Cause:**
  1. In `apps/api/src/modules/cbt/repositories/cbt.repository.ts` (`findUserWithRoles`), the query retrieved active tenant memberships and role assignments but omitted active `schoolAccess` (`UserSchoolAccess`) records.
  2. In `apps/api/src/modules/cbt/services/cbt-exam.service.ts` (`authorizeUser`), any user possessing `SCHOOL_ADMIN` on the tenant membership was granted `isAdmin = true` for any `schoolId` in the tenant without checking `UserSchoolAccess`.
- **Remediation Implemented:**
  1. `cbt.repository.ts`: Included `schoolAccess: { where: { status: 'ACTIVE' } }` in `findUserWithRoles`.
  2. `cbt-exam.service.ts`: Added strict check in `authorizeUser` requiring `user.schoolAccess.some(a => a.schoolId === schoolId && a.status === 'ACTIVE')` before granting `SCHOOL_ADMIN` administrative context.
  3. Non-administrative school users without school access or staff profiles receive HTTP `403 Forbidden`.
- **Empirical Proof:** All 4 previously failing tests in Group B (`B1`, `B2`, `B3`, `B4`) now pass with HTTP 403 Forbidden. Legitimate access across single-school admins, dual-school admins, tenant admins, and super admins passes 100% (`B5`, `B6`).

---

## 12. Sub-Stage 5B Execution & DEF-CBT-03 Remediation Ledger

### 12.1 Concurrency Defect Report: DEF-CBT-03
- **Defect ID:** `DEF-CBT-03`
- **Title:** Concurrent CBT Examination Lifecycle State Transitions
- **Severity:** High / Data Integrity
- **Affected Endpoints & Operations:**
  - `POST /api/v1/cbt/exams/:id/approve` (`approveExam`)
  - `POST /api/v1/cbt/exams/:id/return` (`returnExam`)
  - `POST /api/v1/cbt/exams/:id/submit` (`submitExam`)
- **Root Cause:**
  Under PostgreSQL's default `READ COMMITTED` transaction isolation, concurrent transactions both read the exam's status and version via `findUnique` before any row lock was taken. When both transactions evaluated in-memory assertions successfully, Transaction 1 updated the row via `tx.cBTExam.update({ where: { id } })`. When Transaction 1 committed, PostgreSQL re-evaluated Transaction 2's `WHERE "id" = $1` clause against the newly committed row; because the query predicate did not assert the expected status or version, Transaction 2 re-updated the record, incrementing `version` a second time and creating duplicate/contradictory audit logs.
- **Remediation Implemented:**
  In `apps/api/src/modules/cbt/repositories/cbt.repository.ts`:
  1. **Atomic CAS Update (`updateMany`):** Replaced unconditional `update` with conditional `updateMany` filtering strictly on:
     - `id: params.examId`
     - Valid source status:
       - `submitExam`: `{ in: [DRAFT, RETURNED_FOR_CORRECTION] }`
       - `approveExam`: `PENDING_APPROVAL`
       - `returnExam`: `PENDING_APPROVAL`
     - Expected version: strictly enforced against `exam.version` (the transaction's initial read version, even if omitted by the client).
  2. **Single-Winner Zero-Row Gate:** If `casResult.count === 0`, throws HTTP `409 Conflict` (`CONCURRENT_MUTATION_DETECTED`).
  3. **Transactional Audit Integrity:** The lifecycle update and audit-log insertion remain bound in a single transaction. A losing concurrent request updates 0 rows, throws 409, creates zero audit logs, and makes zero metadata alterations.
- **Empirical Proof:**
  - **C1:** Two concurrent approvals resolve with exactly one 200 OK and one 409 Conflict. Database version increments exactly once (1 -> 2); exactly one `EXAM_APPROVED` audit log recorded. Proven identically when `expectedVersion` is omitted.
  - **C2:** Concurrent approve vs. return resolves with exactly one 200 OK and one 409 Conflict. Final state and audit log strictly agree with winning operation; zero split-brain state.
  - **C3:** Policy switch racing publication prevents impermissible publication under `REQUIRE_APPROVAL` (403/409).
  - **C4:** Concurrent duplicate submissions resolve with exactly one 200 OK and one 409 Conflict. Version increments once; single `EXAM_SUBMITTED_FOR_APPROVAL` audit entry created.
  - **C5-C8:** Student attempt concurrency (competing CAS autosaves, start deduplication, late autosave deadline timeout, duplicate finalization idempotency) verified 100%.
  - **C9-C12:** Stale version rejection (409) and transactional atomicity rollbacks for policy, approval, and finalization verified 100%.
  - **Full Concurrency Suite (`cbt-concurrency-resilience.test.js`):** 12/12 scenarios passed (100%).
  - **Full CBT Monorepo Regression:** 187/187 tests passed across all 10 suites.
