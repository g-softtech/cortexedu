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
2. **Category:** Domain classification (Lifecycle, Authorization, Multi-Tenant, Concurrency, Grading, Secrecy, Browser Acceptance).
3. **Requirement:** Canonical contract statement being verified.
4. **Test Scenario:** Concrete operational test flow.
5. **Expected Outcome:** Formal expected outcome (HTTP status code, error code, database state, UI element).
6. **Verification Method:** Test harness used (Jest / Node Test Runner / Manual Browser).
7. **Evidence Classification:**
   - **`VERIFIED`**: Empirical evidence is run, available, and consistent in this environment.
   - **`REPORTED`**: Prior completion report exists with verified implementation.
   - **`NOT VERIFIED`**: Supporting evidence is missing or inaccessible.
   - **`NOT APPLICABLE`**: Criterion does not apply to this stage scope.
   - **`PENDING_OWNER_ACCEPTANCE`**: Prepared manual browser protocol awaiting owner execution.
8. **Outstanding Defect:** Reference to tracked defect if remediated (e.g., `DEF-AUTH-01`, `DEF-CBT-02`, `DEF-CBT-03`).
9. **Checkpoint Commit:** Exact Git commit hash verifying the state.

### 4.2 Consolidated Acceptance Ledger Specification & Status

Every verification item is strictly classified according to the 4-tier evidentiary classification rule:
- **Stages 1–4:** Reconciled at baseline commit `9f8f655` (141 regression tests across exactly 9 suites).
- **Stage 5A:** Multi-tenant & security penetration suite (`34/34`, checkpoint `e79b8a4`, DEF-CBT-02 resolved).
- **Stage 5B:** Concurrency & transactional resilience suite (`12/12`, checkpoint `1d62923`, DEF-CBT-03 resolved).
- **Stage 5C:** Consolidated ledger reconciliation and Stage 5D protocol preparation (`VERIFIED`).
- **Stage 5D:** End-to-end owner manual browser acceptance walkthrough (`PENDING_OWNER_ACCEPTANCE`).

| Acceptance ID | Category | Requirement Statement | Test Scenario | Expected Outcome | Verification Method | Status | Defect Reference | Checkpoint |
| :--- | :--- | :--- | :--- | :--- | :--- | :---: | :---: | :---: |
| `ACC-LIF-01` | Lifecycle | Submitting draft exam under `REQUIRE_APPROVAL` | Teacher calls `POST /submit` with valid questions & component | Status becomes `PENDING_APPROVAL`, version increments, audit logged | Automated E2E (`cbt-approval.e2e.test.js`) | **VERIFIED** | Clean | `9f8f655` |
| `ACC-LIF-02` | Lifecycle | Content locking in `PENDING_APPROVAL` | Teacher calls `PUT /exams/:id` or `PUT /questions` while pending | Rejected with HTTP `409 Conflict` (`CANNOT_EDIT_SUBMITTED_EXAM`) | Automated E2E (`cbt-approval.e2e.test.js`) | **VERIFIED** | Clean | `9f8f655` |
| `ACC-LIF-03` | Lifecycle | Return for correction with feedback | Admin calls `POST /return` with valid feedback string | Status becomes `RETURNED_FOR_CORRECTION`, reason stored, audit logged | Automated E2E (`cbt-approval.e2e.test.js`) | **VERIFIED** | Clean | `9f8f655` |
| `ACC-LIF-04` | Lifecycle | Resubmission of returned exam | Teacher edits returned exam and calls `POST /resubmit` | Status returns to `PENDING_APPROVAL`, old return fields cleared | Automated E2E (`cbt-approval.e2e.test.js`) | **VERIFIED** | Clean | `9f8f655` |
| `ACC-LIF-05` | Lifecycle | Distinct approval action | Admin calls `POST /approve` on pending exam | Status becomes `APPROVED`, exam remains student-inaccessible | Automated E2E (`cbt-approval.e2e.test.js`) | **VERIFIED** | Clean | `9f8f655` |
| `ACC-LIF-06` | Lifecycle | Separate publication of approved exam | Admin calls `POST /publish` on approved exam | Re-validates 8 invariants, compiles snapshots, status `PUBLISHED` | Automated E2E (`cbt-approval.e2e.test.js`) | **VERIFIED** | Clean | `9f8f655` |
| `ACC-AUT-01` | Authorization | Strict Anti-Self-Approval | Admin attempts to approve exam they authored or submitted | Rejected with HTTP `403 Forbidden` (`CANNOT_SELF_APPROVE_EXAMINATION`) | Automated E2E & Penetration | **VERIFIED** | Clean | `e79b8a4` |
| `ACC-AUT-02` | Authorization | Principal role exclusion (DEF-AUTH-01) | User with `PRINCIPAL` role alone attempts policy/queue/approve/return | Rejected with HTTP `403 Forbidden` (`ADMINISTRATIVE_AUTHORITY_REQUIRED`) | Automated Unit & Penetration | **VERIFIED** | DEF-AUTH-01 | `9f8f655` |
| `ACC-AUT-03` | Authorization | Dual-Role Principal + School Admin | User holding `['PRINCIPAL', 'SCHOOL_ADMIN']` calls admin actions | Authorized via `SCHOOL_ADMIN` assignment (`200 OK`) | Automated Unit & Penetration | **VERIFIED** | DEF-AUTH-01 | `9f8f655` |
| `ACC-AUT-04` | Authorization | Teacher access to admin queue | Teacher calls `GET /approval-queue` | Rejected with HTTP `403 Forbidden` (`ADMINISTRATIVE_AUTHORITY_REQUIRED`) | Automated E2E & Penetration | **VERIFIED** | Clean | `e79b8a4` |
| `ACC-AUT-05` | Authorization | Dual-School Admin Scope | SCHOOL_ADMIN with active UserSchoolAccess for School A1 and A2 | Can view approval queue in both School A1 and School A2 (`200 OK`) | Automated Penetration (`cbt-multi-tenant-penetration.test.js`) | **VERIFIED** | DEF-CBT-02 | `e79b8a4` |
| `ACC-TEN-01` | Multi-Tenant | Cross-tenant policy mutation | Tenant B admin calls `PUT /policy` on School A | Rejected with HTTP `403 Forbidden` | Automated Penetration (`cbt-multi-tenant-penetration.test.js`) | **VERIFIED** | Clean | `e79b8a4` |
| `ACC-TEN-02` | Multi-Tenant | Cross-tenant approval attempt | Tenant B admin calls `POST /approve` on School A exam | Rejected with HTTP `403 Forbidden` / `404 Not Found` | Automated Penetration (`cbt-multi-tenant-penetration.test.js`) | **VERIFIED** | Clean | `e79b8a4` |
| `ACC-TEN-03` | Multi-Tenant | Cross-tenant sitting attempt | Tenant B student calls `POST /attempts/start` on School A exam | Rejected with HTTP `403 Forbidden` | Automated Penetration (`cbt-multi-tenant-penetration.test.js`) | **VERIFIED** | Clean | `e79b8a4` |
| `ACC-TEN-04` | Cross-School | Cross-school policy mutation (DEF-CBT-02) | School Admin A1 calls `PUT /policy` on School A2 | Rejected with HTTP `403 Forbidden` | Automated Penetration (`cbt-multi-tenant-penetration.test.js`) | **VERIFIED** | DEF-CBT-02 | `e79b8a4` |
| `ACC-TEN-05` | Cross-School | Cross-school approval queue & approve (DEF-CBT-02) | School Admin A1 calls queue/approve/return on School A2 exam | Rejected with HTTP `403 Forbidden` | Automated Penetration (`cbt-multi-tenant-penetration.test.js`) | **VERIFIED** | DEF-CBT-02 | `e79b8a4` |
| `ACC-TEN-06` | Cross-School | Tenant Admin cross-school authority | Tenant Admin A accesses School A1 and School A2 queues | Authorized within tenant boundary (`200 OK`) | Automated Penetration (`cbt-multi-tenant-penetration.test.js`) | **VERIFIED** | Clean | `e79b8a4` |
| `ACC-CON-01` | Concurrency | Concurrent administrative approval (DEF-CBT-03) | 2 admins trigger simultaneous approve requests | Winner succeeds (200); Loser receives 409 Conflict | Automated Concurrency (`cbt-concurrency-resilience.test.js`) | **VERIFIED** | DEF-CBT-03 | `1d62923` |
| `ACC-CON-02` | Concurrency | Concurrent attempt start | Competing start requests for same student | Exactly 1 DB row created; second returns session idempotently | Automated E2E (`cbt-attempt.e2e.test.js`) | **VERIFIED** | Clean | `9f8f655` |
| `ACC-CON-03` | Concurrency | Autosave CAS version race | Two writes on same question with identical version | Winner succeeds; Loser receives 409 Conflict | Automated E2E (`cbt-attempt.e2e.test.js`) | **VERIFIED** | Clean | `9f8f655` |
| `ACC-CON-04` | Concurrency | Policy change racing publication | Admin switches policy to REQUIRE_APPROVAL while teacher publishes draft | Transaction aborts publication with 403/409 or commits cleanly | Automated Concurrency (`cbt-concurrency-resilience.test.js`) | **VERIFIED** | Clean | `1d62923` |
| `ACC-CON-05` | Concurrency | Concurrent approve vs return (DEF-CBT-03) | Admin 1 approves while Admin 2 returns simultaneously | Exactly one succeeds (200), loser receives 409 Conflict | Automated Concurrency (`cbt-concurrency-resilience.test.js`) | **VERIFIED** | DEF-CBT-03 | `1d62923` |
| `ACC-CON-06` | Concurrency | Duplicate teacher submission (DEF-CBT-03) | Concurrent submissions on same draft exam | Winner succeeds (200); Loser receives 409 Conflict | Automated Concurrency (`cbt-concurrency-resilience.test.js`) | **VERIFIED** | DEF-CBT-03 | `1d62923` |
| `ACC-CON-07` | Concurrency | Autosave racing deadline expiration | Late answer save arriving after deadline | Rejected with 403 Forbidden; attempt transitions to TIMED_OUT | Automated Concurrency (`cbt-concurrency-resilience.test.js`) | **VERIFIED** | Clean | `1d62923` |
| `ACC-CON-08` | Transaction | Transactional rollback atomicity | Simulated fault during approval/finalization | State rolls back completely; zero partial mutations | Automated Concurrency (`cbt-concurrency-resilience.test.js`) | **VERIFIED** | Clean | `1d62923` |
| `ACC-GRD-01` | Grading | Objective auto-grading precision | Submit attempt with mixed single, multi, and true/false | Exact points awarded; multi-choice all-or-nothing enforced | Automated E2E (`cbt-attempt.e2e.test.js`) | **VERIFIED** | Clean | `9f8f655` |
| `ACC-GRD-02` | Grading | Half-up decimal rounding boundary | Candidate scores 10/30 (33.33%) and 20/30 (66.67%) | Exact half-up decimal rounded to 2 decimal places | Automated E2E (`cbt-attempt.e2e.test.js`) | **VERIFIED** | Clean | `9f8f655` |
| `ACC-SEC-01` | Secrecy | Presentation snapshot sanitization | Inspect `presentationPayload` on published exam | Zero `isCorrect` markers; zero `explanation` fields | Automated Penetration (`cbt-multi-tenant-penetration.test.js`) | **VERIFIED** | Clean | `e79b8a4` |
| `ACC-SEC-02` | Secrecy | Runtime sitting answer-key secrecy | Inspect student attempt session GET, autosave, and result | Zero correct options or answer keys returned | Automated Penetration (`cbt-multi-tenant-penetration.test.js`) | **VERIFIED** | Clean | `e79b8a4` |
| `ACC-BRW-01` | Browser Acceptance| End-to-end publishing policy & approval | 44-card manual browser walkthrough across 7 operational areas | Visually confirmed in UI without console or network errors | Manual Browser Acceptance (Section 13) | **39 PASS / 5 DEFERRED / 0 FAIL** (Reconciled & Closed 2 Nov 2026) | 39 Pass / 5 Deferred | `Stage 5D` | |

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

## 10. Sub-Stage 5A, 5B & 5C Closure & Strict Stop Condition

Sub-Stages 5A (**Multi-Tenant Penetration Suite**), 5B (**Concurrency & Resilience Suite**), and 5C (**Consolidated Acceptance Ledger Seal & Protocol Definition**) are **COMPLETED, VERIFIED, AND SEALED**.
- **Defect DEF-CBT-02 resolved** with active `UserSchoolAccess` boundary enforcement (Checkpoint `e79b8a4`).
- **Defect DEF-CBT-03 resolved** with atomic Compare-And-Swap (CAS) lifecycle state updates and optimistic versioning (Checkpoint `1d62923`).
- **Stage 5B Concurrency Suite (`cbt-concurrency-resilience.test.js`):** 12/12 scenarios passing (100% pass).
- **Stage 5A Penetration Suite (`cbt-multi-tenant-penetration.test.js`):** 34/34 assertions passing (100% pass).
- **Baseline Regression Suites:** 141/141 assertions passing (100% pass across exactly 9 suites).
- **Total Monorepo CBT Test Suite Count:** **187/187 tests passing (100% pass rate)**.
- **TypeScript & Web Production Build:** 0 compilation errors (`tsc --noEmit` on web & api); 18/18 static/dynamic routes compiled cleanly (exit code 0).
- **Database Safety Invariants:** `schoolos_v2_dev` frozen at 21 tables / 5 migrations; `schoolos_v2_test` at 46 tables / 17 migrations (15 finished, 15 distinct); backup dump MD5 `A42F1BDE11F211294A453091BB8943F1` verified intact.
- **Sub-Stage 5D Readiness:** **READY FOR OWNER ACCEPTANCE**. All 44 acceptance test cards defined across 7 operational areas.
- **STRICT HARD GATE & STOP CONDITION:** The agent must **STOP immediately**. The owner will perform the manual browser acceptance walkthrough in Stage 5D. No automatic Stage 5D tests, no Step 5G implementation, and no standalone student login/URL implementation is authorized.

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


---

## 13. Stage 5D Owner Manual Browser Acceptance Protocol

> [!IMPORTANT]
> **Owner-Led Manual Acceptance Protocol:** This protocol provides a structured, exhaustive, sequential acceptance test suite for the SchoolOS v2 application owner to execute directly in the browser environment.
> - **Active Application URL:** `http://localhost:3002`
> - **Authoritative Test Database:** `schoolos_v2_test` via Backend API on Port `3005`
> - **Product Boundary Note:** Dedicated student examination URLs and temporary PIN / examination-specific student credentials remain deferred future work. This protocol strictly validates the currently supported direct student runner sitting experience (`/cbt/runner/[attemptId]`). The absence of standalone student credentials or dedicated student exam URLs is expected architectural decoupling and must **NOT** be recorded as an acceptance failure.
> - **Evaluation Rule:** Do not modify or mark any Stage 5D test as PASSED prior to owner execution. All test cards are initialized to **`PENDING_OWNER_ACCEPTANCE`**.

---

### Area A: Examination Authoring

#### Test Card TC-BRW-A1: Open CBT Studio & Dashboard Navigation
- **Test ID:** `TC-BRW-A1`
- **Area:** A. Examination Authoring
- **Navigation Path:** `http://localhost:3002/dashboard/cbt`
- **Preconditions:** Signed in as an authorized teacher (e.g., `tosinjaiyeoba@yahoo.com`) or school administrator (`school.admin@schoolos.test`).
- **Actions:**
  1. Navigate to `/dashboard/cbt` via the sidebar navigation item or direct URL.
  2. Inspect the page header, academic context selector, examination statistics cards, status filter tabs, and exam data table.
- **Expected Result:** CBT Studio dashboard renders cleanly with active academic context, status filter pills (`ALL`, `DRAFT`, `PENDING_APPROVAL`, `APPROVED`, `PUBLISHED`, `CLOSED`), and a prominent "Create Examination" primary action button.
- **Verification Status:** `[x] PASS   [ ] FAIL   (Status: PASSED)`
- **Owner Notes & Evidence:**
  ```text
  Verified PASS by project owner on 2 November 2026.
  ```

---

#### Test Card TC-BRW-A2: Create Draft Examination
- **Test ID:** `TC-BRW-A2`
- **Area:** A. Examination Authoring
- **Navigation Path:** `http://localhost:3002/dashboard/cbt` $\rightarrow$ Click "Create Examination"
- **Preconditions:** Authorized teacher or administrator session active on CBT Studio.
- **Actions:**
  1. Click "Create Examination" button.
  2. In the modal dialog, select Academic Year, Term, Class, Arm, Subject, and enter title: *"First Term Mid-Term Examination"*.
  3. Submit the form.
- **Expected Result:** A new draft examination record is created with status `DRAFT`, version 1, and the browser redirects into the examination authoring studio (`/dashboard/cbt/[examId]`).
- **Verification Status:** `[x] PASS   [ ] FAIL   (Status: PASSED)`
- **Owner Notes & Evidence:**
  ```text
  Verified PASS by project owner on 2 November 2026.
  ```

---

#### Test Card TC-BRW-A3: Configure Examination Metadata, Duration, Dates & Marks
- **Test ID:** `TC-BRW-A3`
- **Area:** A. Examination Authoring
- **Navigation Path:** `http://localhost:3002/dashboard/cbt/[examId]` (Configuration Tab)
- **Preconditions:** Draft examination created in `TC-BRW-A2`.
- **Actions:**
  1. Set `durationMinutes` to 45 (within 5–300 minutes).
  2. Set `totalMarks` to 20.00.
  3. Set `passingPercentage` to 50.00.
  4. Configure valid `startsAt` (now or future) and `endsAt` (`endsAt > startsAt`).
  5. Toggle randomization settings: `shuffleQuestions = true`, `shuffleOptions = true`, `showScoreImmediate = true`.
  6. Click "Save Configuration".
- **Expected Result:** Configuration saves successfully with a confirmation toast. Saved values persist on page refresh.
- **Verification Status:** `[x] PASS   [ ] FAIL   (Status: PASSED)`
- **Owner Notes & Evidence:**
  ```text
  Verified PASS by project owner on 2 November 2026.
  ```

---

#### Test Card TC-BRW-A4: Create & Edit Supported Objective Questions
- **Test ID:** `TC-BRW-A4`
- **Area:** A. Examination Authoring
- **Navigation Path:** `http://localhost:3002/dashboard/cbt/[examId]` (Questions Tab)
- **Preconditions:** Draft examination open in authoring studio.
- **Actions:**
  1. Add Question 1: Type `SINGLE_CHOICE`, prompt *"What is the capital of Nigeria?"*, 4 options (Abuja [Correct], Lagos, Kano, Ibadan), points = 10.00.
  2. Add Question 2: Type `TRUE_FALSE`, prompt *"The Atlantic Ocean borders Nigeria to the south."*, 2 options (True [Correct], False), points = 5.00.
  3. Add Question 3: Type `MULTIPLE_CHOICE`, prompt *"Select primary colours."*, 4 options (Red [Correct], Blue [Correct], Green, Yellow), points = 5.00.
  4. Click "Save Questions".
- **Expected Result:** All 3 questions are saved atomically. The question list displays question type badges, point allocations, and correct option indicators for the author/admin view.
- **Verification Status:** `[x] PASS   [ ] FAIL   (Status: PASSED)`
- **Owner Notes & Evidence:**
  ```text
  Verified PASS by project owner on 2 November 2026.
  ```

---

#### Test Card TC-BRW-A5: Question Points & Examination Total Marks Mathematical Validation
- **Test ID:** `TC-BRW-A5`
- **Area:** A. Examination Authoring
- **Navigation Path:** `http://localhost:3002/dashboard/cbt/[examId]` (Questions Summary)
- **Preconditions:** Exam total marks set to 20.00.
- **Actions:**
  1. Verify points balance counter shows 20.00 / 20.00 (Balanced).
  2. Edit Question 3 points from 5.00 to 10.00 (total becomes 25.00 / 20.00).
  3. Observe validation banner: *"Sum of question points (25.00) does not match examination total marks (20.00)"*.
  4. Attempt to publish or submit; verify action is disabled.
  5. Restore Question 3 points to 5.00; verify validation indicator clears.
- **Expected Result:** Exact mathematical balance ($|\sum \text{points} - \text{totalMarks}| \le 0.01$) is enforced by the UI. Unbalanced questions block submission.
- **Verification Status:** `[x] PASS   [ ] FAIL   (Status: PASSED)`
- **Owner Notes & Evidence:**
  ```text
  Verified PASS by project owner on 2 November 2026.
  ```

---

#### Test Card TC-BRW-A6: Gradebook Assessment-Component Linking
- **Test ID:** `TC-BRW-A6`
- **Area:** A. Examination Authoring
- **Navigation Path:** `http://localhost:3002/dashboard/cbt/[examId]` (Configuration Tab)
- **Preconditions:** Gradebook Assessment Component exists for class/subject (e.g., "Mid-Term Test", maxScore = 20.00).
- **Actions:**
  1. Open Assessment Component dropdown.
  2. Select the matching assessment component ("Mid-Term Test - 20 Marks").
  3. Click "Save Configuration".
- **Expected Result:** Assessment component binds cleanly (`assessmentComponentId` populated). The exam header displays the linked component badge.
- **Verification Status:** `[x] PASS   [ ] FAIL   (Status: PASSED)`
- **Owner Notes & Evidence:**
  ```text
  Verified PASS by project owner on 2 November 2026.
  ```

---

#### Test Card TC-BRW-A7: Authoring Permissions & Cohort Scoping
- **Test ID:** `TC-BRW-A7`
- **Area:** A. Examination Authoring
- **Navigation Path:** `http://localhost:3002/dashboard/cbt`
- **Preconditions:** Two teacher profiles: Teacher A (assigned to Subject/Class) and Teacher B (not assigned).
- **Actions:**
  1. Sign in as Teacher B.
  2. Attempt to open Teacher A's examination studio URL (`/dashboard/cbt/[examId]`).
- **Expected Result:** Access is rejected with HTTP 403 Forbidden or redirects with an authorization error banner. Unassigned teachers cannot view or edit exams outside their teaching allocations.
- **Verification Status:** `[x] PASS   [ ] FAIL   (Status: PASSED)`
- **Owner Notes & Evidence:**
  ```text
  Verified PASS via Priority 2 automated browser acceptance on 5 November 2026.
  Teacher B (Chemistry assignment only) signed in and accessed /dashboard/cbt/exams.
  Exam list strictly omitted Teacher A's Physics draft examination. Direct access attempt to Teacher A's examination returned HTTP 403 Forbidden ("You are not authorized to view this exam.").
  Captured screenshot: TC_BRW_A7_unassigned_teacher_rejected.png.
  ```

---

### Area B: Direct Publishing Policy

#### Test Card TC-BRW-B1: Verify Default Policy (`DIRECT_PUBLISH`) on Fresh School
- **Test ID:** `TC-BRW-B1`
- **Area:** B. Direct Publishing Policy
- **Navigation Path:** `http://localhost:3002/dashboard/cbt/settings`
- **Preconditions:** Signed in as School Administrator (`school.admin@schoolos.test`).
- **Actions:**
  1. Navigate to CBT Publishing Settings.
  2. Inspect the default policy radio selector and description.
- **Expected Result:** Default policy is `DIRECT_PUBLISH`. Explanatory card indicates teachers may publish exams directly without prior administrative review.
- **Verification Status:** `[x] PASS   [ ] FAIL   (Status: PASSED)`
- **Owner Notes & Evidence:**
  ```text
  Verified PASS by project owner on 2 November 2026.
  ```

---

#### Test Card TC-BRW-B2: Authorized Teacher Direct Publication under `DIRECT_PUBLISH` Policy
- **Test ID:** `TC-BRW-B2`
- **Area:** B. Direct Publishing Policy
- **Navigation Path:** `http://localhost:3002/dashboard/cbt/[examId]`
- **Preconditions:** School policy is `DIRECT_PUBLISH`. Draft exam has balanced questions and linked component. Signed in as assigned teacher.
- **Actions:**
  1. Open draft exam in authoring studio.
  2. Click "Publish Examination" primary action button.
  3. Confirm publication in dialog.
- **Expected Result:** Exam transitions directly to `PUBLISHED` status with green badge. No approval queue hop occurs.
- **Verification Status:** `[x] PASS   [ ] FAIL   (Status: PASSED)`
- **Owner Notes & Evidence:**
  ```text
  Verified PASS by project owner on 2 November 2026.
  ```

---

#### Test Card TC-BRW-B3: Policy Mutation Role Boundary
- **Test ID:** `TC-BRW-B3`
- **Area:** B. Direct Publishing Policy
- **Navigation Path:** `http://localhost:3002/dashboard/cbt/settings`
- **Preconditions:** Teacher account, Principal account (without School Admin role), and School Administrator account.
- **Actions:**
  1. Sign in as Teacher; attempt to access `/dashboard/cbt/settings`.
  2. Sign in as Principal; attempt to mutate policy to `REQUIRE_APPROVAL`.
  3. Sign in as School Administrator; update policy to `REQUIRE_APPROVAL`.
- **Expected Result:** Teacher access is blocked (link hidden / 403 Forbidden). Principal alone is denied administrative policy mutation (DEF-AUTH-01). School Administrator successfully updates policy to `REQUIRE_APPROVAL`.
- **Verification Status:** `[x] PASS   [ ] FAIL   (Status: PASSED)`
- **Owner Notes & Evidence:**
  ```text
  Verified PASS via Priority 2 automated browser acceptance and reconciliation on 5 November 2026.
  Sequential role boundary verified:
  1. Teacher A accessed /dashboard/cbt/settings: Rendered "Administrative Authority Required" panel (TC_BRW_B3_01_teacher_settings_denied.png).
  2. Principal accessed /dashboard/cbt/settings: Rendered "Administrative Authority Required" panel; direct PUT policy rejected with HTTP 403 Forbidden (TC_BRW_B3_02_principal_settings_denied.png).
  3. School Administrator A1 accessed /dashboard/cbt/settings: Loaded settings controls, selected REQUIRE_APPROVAL, saved successfully; UI displayed "APPROVAL REQUIRED" badge and database confirmed CBTSchoolConfig.publishingPolicy = 'REQUIRE_APPROVAL' (TC_BRW_B3_03_admin_policy_updated.png).
  4. Dual-Role Principal + School Admin (holding both PRINCIPAL and SCHOOL_ADMIN) accessed /dashboard/cbt/settings: Loaded settings canvas, mutated policy to REQUIRE_APPROVAL, saved successfully with HTTP 200 and verified DB persistence (TC_BRW_B3_04_dual_role_principal_admin_allowed.png), confirming DEF-AUTH-01 multi-role boundary resolution.
  ```

---

#### Test Card TC-BRW-B4: Publication Blocked for Teacher when Policy is `REQUIRE_APPROVAL`
- **Test ID:** `TC-BRW-B4`
- **Area:** B. Direct Publishing Policy
- **Navigation Path:** `http://localhost:3002/dashboard/cbt/[newDraftExamId]`
- **Preconditions:** Policy set to `REQUIRE_APPROVAL`. New draft exam created with balanced questions. Signed in as Teacher.
- **Actions:**
  1. Open draft exam in authoring studio.
  2. Inspect available primary action buttons.
- **Expected Result:** "Publish Examination" button is NOT rendered. Primary action button is strictly "Submit for Approval". Direct publication by teacher is completely blocked.
- **Verification Status:** `[x] PASS   [ ] FAIL   (Status: PASSED)`
- **Owner Notes & Evidence:**
  ```text
  Verified PASS by project owner on 2 November 2026.
  ```

---

### Area C: Approval Workflow

#### Test Card TC-BRW-C1: Submit Draft Examination for Approval
- **Test ID:** `TC-BRW-C1`
- **Area:** C. Approval Workflow
- **Navigation Path:** `http://localhost:3002/dashboard/cbt/[examId]`
- **Preconditions:** School policy is `REQUIRE_APPROVAL`. Balanced draft exam. Signed in as Teacher.
- **Actions:**
  1. Click "Submit for Approval".
  2. Enter submission note: *"First term test ready for HOD review."*
  3. Confirm submission.
- **Expected Result:** Exam transitions to `PENDING_APPROVAL` status with yellow badge. Version increments to 2. Toast indicates successful submission.
- **Verification Status:** `[x] PASS   [ ] FAIL   (Status: PASSED)`
- **Owner Notes & Evidence:**
  ```text
  Verified PASS by project owner on 2 November 2026.
  ```

---

#### Test Card TC-BRW-C2: Examination Visibility in School Administrative Approval Queue
- **Test ID:** `TC-BRW-C2`
- **Area:** C. Approval Workflow
- **Navigation Path:** `http://localhost:3002/dashboard/cbt/approval-queue`
- **Preconditions:** Exam submitted in `TC-BRW-C1`. Signed in as School Administrator (`school.admin@schoolos.test`).
- **Actions:**
  1. Open Approval Queue.
  2. Locate the submitted examination row.
- **Expected Result:** Examination appears in the queue with status `PENDING_APPROVAL`, author name, class/subject, question count (3), total marks (20.00), and submission timestamp.
- **Verification Status:** `[x] PASS   [ ] FAIL   (Status: PASSED)`
- **Owner Notes & Evidence:**
  ```text
  Verified PASS by project owner on 2 November 2026.
  ```

---

#### Test Card TC-BRW-C3: Strict Anti-Self-Approval Enforcement
- **Test ID:** `TC-BRW-C3`
- **Area:** C. Approval Workflow
- **Navigation Path:** `http://localhost:3002/dashboard/cbt/approval-queue`
- **Preconditions:** An examination authored or submitted by the currently signed-in administrator.
- **Actions:**
  1. Sign in as author administrator and open Approval Queue.
  2. Locate the exam and attempt to approve it.
- **Expected Result:** "Approve" button is disabled with tooltip *"You cannot approve an examination you authored or submitted"*. Direct API calls reject with HTTP 403 `CANNOT_SELF_APPROVE_EXAMINATION`.
- **Verification Status:** `[x] PASS   [ ] FAIL   (Status: PASSED)`
- **Owner Notes & Evidence:**
  ```text
  Verified PASS by project owner on 2 November 2026.
  ```

---

#### Test Card TC-BRW-C4: Examination Approval by Distinct Authorized Administrator
- **Test ID:** `TC-BRW-C4`
- **Area:** C. Approval Workflow
- **Navigation Path:** `http://localhost:3002/dashboard/cbt/approval-queue`
- **Preconditions:** Signed in as a distinct administrator who did NOT author or submit the examination.
- **Actions:**
  1. Open examination drawer in Approval Queue.
  2. Review question items and options.
  3. Click "Approve Examination" and confirm.
- **Expected Result:** Exam status updates to `APPROVED` (blue badge). Version increments to 3. Approval audit log created with reviewer user ID. Exam drops out of the pending queue.
- **Verification Status:** `[x] PASS   [ ] FAIL   (Status: PASSED)`
- **Owner Notes & Evidence:**
  ```text
  Verified PASS by project owner on 2 November 2026.
  ```

---

#### Test Card TC-BRW-C5: Approval State Decoupling
- **Test ID:** `TC-BRW-C5`
- **Area:** C. Approval Workflow
- **Navigation Path:** `http://localhost:3002/dashboard/cbt/[examId]`
- **Preconditions:** Exam approved in `TC-BRW-C4`.
- **Actions:**
  1. Inspect exam status in CBT Studio.
  2. Verify if students can discover or start this exam.
- **Expected Result:** Status is strictly `APPROVED` (not `PUBLISHED`). Students cannot access or sit the exam. Approval grants governance clearance without premature deployment.
- **Verification Status:** `[x] PASS   [ ] FAIL   (Status: PASSED)`
- **Owner Notes & Evidence:**
  ```text
  Verified PASS by project owner on 2 November 2026.
  ```

---

#### Test Card TC-BRW-C6: Return Examination for Correction with Mandatory Reason
- **Test ID:** `TC-BRW-C6`
- **Area:** C. Approval Workflow
- **Navigation Path:** `http://localhost:3002/dashboard/cbt/approval-queue`
- **Preconditions:** Distinct administrator reviewing a pending exam.
- **Actions:**
  1. Open examination drawer.
  2. Click "Return for Correction".
  3. Attempt to submit with empty feedback string.
  4. Enter valid reason: *"Please clarify Question 1 options and re-verify point allocation."*
  5. Confirm return.
- **Expected Result:** Empty reason is blocked by form validation. Valid return transitions exam to `RETURNED_FOR_CORRECTION` (orange badge). Audit log recorded.
- **Verification Status:** `[x] PASS   [ ] FAIL   (Status: PASSED)`
- **Owner Notes & Evidence:**
  ```text
  Verified PASS by project owner on 2 November 2026.
  ```

---

#### Test Card TC-BRW-C7: Return Feedback & Reviewer Metadata Display in Author Studio View
- **Test ID:** `TC-BRW-C7`
- **Area:** C. Approval Workflow
- **Navigation Path:** `http://localhost:3002/dashboard/cbt/[examId]`
- **Preconditions:** Signed in as author teacher whose exam was returned in `TC-BRW-C6`.
- **Actions:**
  1. Open the returned exam in CBT Studio.
  2. Inspect the feedback banner.
- **Expected Result:** A prominent alert banner displays: Status *"Returned for Correction"*, Reviewer name, return timestamp, and the exact returned reason string.
- **Verification Status:** `[x] PASS   [ ] FAIL   (Status: PASSED)`
- **Owner Notes & Evidence:**
  ```text
  Verified PASS by project owner on 2 November 2026.
  ```

---

#### Test Card TC-BRW-C8: Edit and Resubmit Returned Examination
- **Test ID:** `TC-BRW-C8`
- **Area:** C. Approval Workflow
- **Navigation Path:** `http://localhost:3002/dashboard/cbt/[examId]`
- **Preconditions:** Exam in `RETURNED_FOR_CORRECTION`. Signed in as author teacher.
- **Actions:**
  1. Edit Question 1 prompt and options as requested.
  2. Click "Save Questions".
  3. Click "Resubmit for Approval".
- **Expected Result:** Question modifications save cleanly. Resubmission succeeds, transitioning status back to `PENDING_APPROVAL`.
- **Verification Status:** `[x] PASS   [ ] FAIL   (Status: PASSED)`
- **Owner Notes & Evidence:**
  ```text
  Verified PASS by project owner on 2 November 2026.
  ```

---

#### Test Card TC-BRW-C9: Clean Metadata Reset on Resubmission
- **Test ID:** `TC-BRW-C9`
- **Area:** C. Approval Workflow
- **Navigation Path:** `http://localhost:3002/dashboard/cbt/approval-queue`
- **Preconditions:** Resubmitted exam from `TC-BRW-C8`. Administrator session.
- **Actions:**
  1. Open resubmitted exam in Approval Queue.
  2. Inspect reviewer feedback and return fields.
- **Expected Result:** Stale returned reason and return date are cleared. Exam displays as a clean pending submission.
- **Verification Status:** `[x] PASS   [ ] FAIL   (Status: PASSED)`
- **Owner Notes & Evidence:**
  ```text
  Verified PASS by project owner on 2 November 2026.
  ```

---

#### Test Card TC-BRW-C10: Immutability Locking during `PENDING_APPROVAL` and `APPROVED` States
- **Test ID:** `TC-BRW-C10`
- **Area:** C. Approval Workflow
- **Navigation Path:** `http://localhost:3002/dashboard/cbt/[examId]`
- **Preconditions:** Exam currently in `PENDING_APPROVAL` or `APPROVED`. Teacher session.
- **Actions:**
  1. Open authoring studio for the locked exam.
  2. Attempt to modify title, duration, points, or questions.
- **Expected Result:** Inputs are rendered read-only with a lock warning banner (*"Examination is locked under administrative review"*). Direct API mutations return HTTP 409 `CANNOT_EDIT_SUBMITTED_EXAM`.
- **Verification Status:** `[x] PASS   [ ] FAIL   (Status: PASSED)`
- **Owner Notes & Evidence:**
  ```text
  Verified PASS by project owner on 2 November 2026.
  ```

---

### Area D: Publishing and Lifecycle

#### Test Card TC-BRW-D1: Publish Approved Examination under `REQUIRE_APPROVAL` Policy
- **Test ID:** `TC-BRW-D1`
- **Area:** D. Publishing and Lifecycle
- **Navigation Path:** `http://localhost:3002/dashboard/cbt/[examId]`
- **Preconditions:** Policy is `REQUIRE_APPROVAL`. Exam status is `APPROVED`. Signed in as Administrator or assigned teacher.
- **Actions:**
  1. Open approved examination in studio.
  2. Click "Publish Examination".
  3. Confirm publication in modal dialog.
- **Expected Result:** Status transitions to `PUBLISHED` (green badge). Snapshots compiled in backend without exposing answer keys in presentation payload.
- **Verification Status:** `[x] PASS   [ ] FAIL   (Status: PASSED)`
- **Owner Notes & Evidence:**
  ```text
  Verified PASS by project owner on 2 November 2026.
  ```

---

#### Test Card TC-BRW-D2: Examination Lifecycle & Status Badge Visibility across Studio & Dashboard
- **Test ID:** `TC-BRW-D2`
- **Area:** D. Publishing and Lifecycle
- **Navigation Path:** `http://localhost:3002/dashboard/cbt`
- **Preconditions:** Examinations existing across various statuses (`DRAFT`, `PENDING_APPROVAL`, `APPROVED`, `PUBLISHED`, `CLOSED`).
- **Actions:**
  1. Toggle status filter tabs on the CBT Studio index.
  2. Verify status badge colours and counts.
- **Expected Result:** Badges render consistently (`DRAFT` gray, `PENDING_APPROVAL` yellow, `APPROVED` blue, `PUBLISHED` green, `CLOSED` neutral). Table filtering reflects active filter accurately.
- **Verification Status:** `[x] PASS   [ ] FAIL   (Status: PASSED)`
- **Owner Notes & Evidence:**
  ```text
  Verified PASS by project owner on 2 November 2026.
  ```

---

#### Test Card TC-BRW-D3: Policy Mutation State Isolation
- **Test ID:** `TC-BRW-D3`
- **Area:** D. Publishing and Lifecycle
- **Navigation Path:** `http://localhost:3002/dashboard/cbt/settings` $\rightarrow$ `/dashboard/cbt`
- **Preconditions:** Existing exams in `DRAFT` and `PUBLISHED` states.
- **Actions:**
  1. As Administrator, switch school policy from `REQUIRE_APPROVAL` to `DIRECT_PUBLISH` (or vice versa).
  2. Return to CBT Studio and inspect existing exams.
- **Expected Result:** Policy changes apply only to future submission/publishing operations. Existing exams remain unaltered with zero state drift.
- **Verification Status:** `[x] PASS   [ ] FAIL   (Status: PASSED)`
- **Owner Notes & Evidence:**
  ```text
  Verified PASS by project owner on 2 November 2026.
  ```

---

#### Test Card TC-BRW-D4: Closed Examination Immutability
- **Test ID:** `TC-BRW-D4`
- **Area:** D. Publishing and Lifecycle
- **Navigation Path:** `http://localhost:3002/dashboard/cbt/[examId]`
- **Preconditions:** A published exam closed via "Close Examination" action. Status is `CLOSED`.
- **Actions:**
  1. Open closed examination in studio.
  2. Attempt to edit metadata, edit questions, or re-publish.
- **Expected Result:** Closed exam is strictly immutable. Edit controls are hidden/disabled; API rejects mutations with HTTP 409 Conflict.
- **Verification Status:** `[x] PASS   [ ] FAIL   (Status: PASSED)`
- **Owner Notes & Evidence:**
  ```text
  Verified PASS by project owner on 2 November 2026.
  ```

---

### Area E: Student Attempt Experience

#### Test Card TC-BRW-E1: Access Supported Student Attempt / Runner Workflow
- **Test ID:** `TC-BRW-E1`
- **Area:** E. Student Attempt Experience
- **Navigation Path:** `http://localhost:3002/cbt/runner/[attemptId]`
- **Preconditions:** Published examination exists. Student attempt session initialized.
- **Actions:**
  1. Open student runner URL for the active attempt session.
  2. Inspect layout, candidate header, question canvas, palette, and timer.
- **Expected Result:** Runner UI renders cleanly with zero console errors or hydration failures.
- **Verification Status:** `[x] PASS   [ ] FAIL   (Status: PASSED)`
- **Owner Notes & Evidence:**
  ```text
  Verified PASS by project owner on 2 November 2026.
  ```

---

#### Test Card TC-BRW-E2: Active Eligible Student Access Verification
- **Test ID:** `TC-BRW-E2`
- **Area:** E. Student Attempt Experience
- **Navigation Path:** `http://localhost:3002/cbt/runner/[attemptId]`
- **Preconditions:** Candidate is an active student enrolled in the exam's target class and arm.
- **Actions:**
  1. Candidate opens their allocated runner session.
- **Expected Result:** Session initializes Question 1, question palette, and begins timer countdown authoritatively.
- **Verification Status:** `[x] PASS   [ ] FAIL   (Status: PASSED)`
- **Owner Notes & Evidence:**
  ```text
  Verified PASS by project owner on 2 November 2026.
  ```

---

#### Test Card TC-BRW-E3: Ineligible Student Access Rejection
- **Test ID:** `TC-BRW-E3`
- **Area:** E. Student Attempt Experience
- **Navigation Path:** `http://localhost:3002/cbt/runner/[attemptId]`
- **Preconditions:** Candidate is enrolled in a different class cohort or inactive student status.
- **Actions:**
  1. Ineligible candidate attempts to access attempt session or start sitting on mismatched exam.
- **Expected Result:** Access rejected with HTTP 403 Forbidden (`WRONG_CLASS_COHORT` or `INACTIVE_STUDENT`). Runner displays clear access-denied message.
- **Verification Status:** `[x] PASS   [ ] FAIL   (Status: PASSED)`
- **Owner Notes & Evidence:**
  ```text
  Verified PASS via Priority 2 automated browser acceptance on 5 November 2026.
  Ineligible student candidate (enrolled in SS2 Silver Arm) signed in and viewed /dashboard/cbt.
  Attempt to start published exam authored for SS1 Gold Arm was rejected with HTTP 403 Forbidden (WRONG_CLASS_COHORT: "Student is enrolled in a different grade/class level than this examination.").
  Captured screenshot: TC_BRW_E3_ineligible_student_rejected.png.
  ```

---

#### Test Card TC-BRW-E4: Candidate Instructions & Question Presentation
- **Test ID:** `TC-BRW-E4`
- **Area:** E. Student Attempt Experience
- **Navigation Path:** `http://localhost:3002/cbt/runner/[attemptId]`
- **Preconditions:** Sitting session active.
- **Actions:**
  1. Inspect exam header: title, duration, question counter, and instructions.
  2. Inspect question prompt rendering and option choices.
- **Expected Result:** Instructions clearly displayed; objective questions formatted with radio buttons (single-choice/true-false) or checkboxes (multiple-choice).
- **Verification Status:** `[x] PASS   [ ] FAIL   (Status: PASSED)`
- **Owner Notes & Evidence:**
  ```text
  Verified PASS by project owner on 2 November 2026.
  ```

---

#### Test Card TC-BRW-E5: Answer Selection & Concurrency-Safe Autosave Feedback
- **Test ID:** `TC-BRW-E5`
- **Area:** E. Student Attempt Experience
- **Navigation Path:** `http://localhost:3002/cbt/runner/[attemptId]`
- **Preconditions:** Sitting session active.
- **Actions:**
  1. Select an answer option for Question 1.
  2. Observe saving indicator in runner header / palette.
- **Expected Result:** Autosave indicator changes from "Saving..." to "Saved". Palette updates question status to "Answered". Answer persists on browser page reload.
- **Verification Status:** `[x] PASS   [ ] FAIL   (Status: PASSED)`
- **Owner Notes & Evidence:**
  ```text
  Verified PASS by project owner on 2 November 2026.
  ```

---

#### Test Card TC-BRW-E6: Question Palette Navigation & Authoritative Timer Countdown
- **Test ID:** `TC-BRW-E6`
- **Area:** E. Student Attempt Experience
- **Navigation Path:** `http://localhost:3002/cbt/runner/[attemptId]`
- **Preconditions:** Multi-question exam session active.
- **Actions:**
  1. Use "Next" and "Previous" navigation buttons.
  2. Jump between questions by clicking numbers in the question palette.
  3. Observe remaining time countdown.
- **Expected Result:** Navigation transitions smoothly without losing selected answers. Countdown timer decrements synchronously every second.
- **Verification Status:** `[x] PASS   [ ] FAIL   (Status: PASSED)`
- **Owner Notes & Evidence:**
  ```text
  Verified PASS by project owner on 2 November 2026.
  ```

---

#### Test Card TC-BRW-E7: Explicit Candidate Submission & Session Finalization
- **Test ID:** `TC-BRW-E7`
- **Area:** E. Student Attempt Experience
- **Navigation Path:** `http://localhost:3002/cbt/runner/[attemptId]`
- **Preconditions:** All or partial questions answered.
- **Actions:**
  1. Click "Submit Examination".
  2. Review summary dialog showing answered vs. unanswered counts.
  3. Confirm submission.
- **Expected Result:** Attempt transitions to `COMPLETED`; timer halts; runner locks inputs and transitions to result or completion confirmation screen.
- **Verification Status:** `[x] PASS   [ ] FAIL   (Status: PASSED)`
- **Owner Notes & Evidence:**
  ```text
  Verified PASS by project owner on 2 November 2026.
  ```

---

#### Test Card TC-BRW-E8: Objective Auto-Grading & Immediate Score Display
- **Test ID:** `TC-BRW-E8`
- **Area:** E. Student Attempt Experience
- **Navigation Path:** `http://localhost:3002/cbt/runner/[attemptId]/result`
- **Preconditions:** Exam configured with `showScoreImmediate = true`. Attempt completed in `TC-BRW-E7`.
- **Actions:**
  1. View result screen following submission.
  2. Verify total score, percentage, and passing status badge.
- **Expected Result:** Auto-graded score displays immediately (e.g., 15.00 / 20.00 — 75.00% — Passed). Half-up rounding correctly applied.
- **Verification Status:** `[x] PASS   [ ] FAIL   (Status: PASSED)`
- **Owner Notes & Evidence:**
  ```text
  Verified PASS by project owner on 2 November 2026.
  ```

---

#### Test Card TC-BRW-E9: Idempotent Duplicate Submission / Finalization Safeguard
- **Test ID:** `TC-BRW-E9`
- **Area:** E. Student Attempt Experience
- **Navigation Path:** `http://localhost:3002/cbt/runner/[attemptId]`
- **Preconditions:** Attempt finalized in `TC-BRW-E7`.
- **Actions:**
  1. Refresh the runner URL or click back button.
  2. Attempt to resubmit or change an answer.
- **Expected Result:** Session remains in `COMPLETED` state. Form is locked; resubmission is rejected idempotently without altering score or creating duplicate rows.
- **Verification Status:** `[x] PASS   [ ] FAIL   (Status: PASSED)`
- **Owner Notes & Evidence:**
  ```text
  Verified PASS by project owner on 2 November 2026. Initial loading hang was caused by student session being logged out. Once logged back into Ada Lovelace account, examination loaded, submitted, and refreshed with score persisting as expected.
  ```

---

#### Test Card TC-BRW-E10: Strict Student View Sanitization
- **Test ID:** `TC-BRW-E10`
- **Area:** E. Student Attempt Experience
- **Navigation Path:** DevTools (Network & Elements) on Runner and Result screens
- **Preconditions:** Active runner or result screen open in Chrome.
- **Actions:**
  1. Open Chrome DevTools Network tab.
  2. Inspect response payloads for `GET /attempts/:id` and `GET /attempts/:id/result`.
  3. Search payloads and DOM for `isCorrect` or `explanation`.
- **Expected Result:** Zero matches found. No answer key data is sent to the client browser at any point during student sitting.
- **Verification Status:** `[x] PASS   [ ] FAIL   (Status: PASSED)`
- **Owner Notes & Evidence:**
  ```text
  Verified PASS by project owner on 2 November 2026.
  ```

---

### Area F: Security and Tenant Boundaries

#### Test Card TC-BRW-F1: School-Specific Administrative Scoping (`UserSchoolAccess`)
- **Test ID:** `TC-BRW-F1`
- **Area:** F. Security and Tenant Boundaries
- **Navigation Path:** `http://localhost:3002/dashboard/cbt/approval-queue`
- **Preconditions:** User is `SCHOOL_ADMIN` with active `UserSchoolAccess` for School A1 only.
- **Actions:**
  1. Sign in and open Approval Queue for School A1.
- **Expected Result:** Approval queue displays examinations for School A1 with full administrative authority (`200 OK`).
- **Verification Status:** `[x] PASS   [ ] FAIL   (Status: PASSED)`
- **Owner Notes & Evidence:**
  ```text
  Verified PASS via Priority 2 automated browser acceptance and reconciliation on 5 November 2026.
  1. School Admin A1 signed in and opened /dashboard/cbt/approvals for School A1.
  2. UI verified: Page displayed clear governance instructions ("Independent administrative governance for candidate computer-based examinations • Reconciliation Academy Alpha").
  3. Isolation verified: Approval queue contained School A1 pending exam ("SS1 Physics Mid-Term (School A1 Pending)") and strictly excluded School A2 pending exam ("SS1 Chemistry Mid-Term (School A2 Pending)").
  4. Backend authorization verified: Direct API request for School A1 queue returned HTTP 200 (1 item); direct API request attempting to query School A2 queue returned HTTP 403 Forbidden ("No active staff profile or school access found for this school.").
  Captured screenshot: TC_BRW_F1_school_a1_isolated_queue.png.
  ```

---

#### Test Card TC-BRW-F2: Cross-School Administrative Access Rejection (DEF-CBT-02 Boundary)
- **Test ID:** `TC-BRW-F2`
- **Area:** F. Security and Tenant Boundaries
- **Navigation Path:** `http://localhost:3002/dashboard/cbt/approval-queue?schoolId=[SchoolA2]`
- **Preconditions:** User is `SCHOOL_ADMIN` for School A1 only (no `UserSchoolAccess` for School A2).
- **Actions:**
  1. Switch school context in URL/selector to School A2 within the same tenant.
  2. Attempt to view queue, approve, return, or alter policy for School A2.
- **Expected Result:** Access strictly blocked with HTTP 403 Forbidden. UI displays access-denied banner. Cross-school leakage is completely prevented (DEF-CBT-02 resolution confirmed).
- **Verification Status:** `[x] PASS   [ ] FAIL   (Status: PASSED)`
- **Owner Notes & Evidence:**
  ```text
  Verified PASS by project owner on 2 November 2026. As documented in acceptance evaluation, School A1 administrator attempted to access School A2 approval queue and was strictly denied access (HTTP 403 Forbidden), verifying DEF-CBT-02 cross-school boundary enforcement.
  ```

---

#### Test Card TC-BRW-F3: Unauthorized Role Lifecycle Action Rejection
- **Test ID:** `TC-BRW-F3`
- **Area:** F. Security and Tenant Boundaries
- **Navigation Path:** `http://localhost:3002/dashboard/cbt`
- **Preconditions:** User holds `PRINCIPAL` role without `SCHOOL_ADMIN` or `TENANT_ADMIN`.
- **Actions:**
  1. Sign in as Principal.
  2. Inspect navigation options and attempt to access administrative queues or policy settings.
- **Expected Result:** Administrative queues and settings links are hidden. Direct endpoint calls return HTTP 403 Forbidden (`ADMINISTRATIVE_AUTHORITY_REQUIRED`). DEF-AUTH-01 resolution confirmed.
- **Verification Status:** `[x] PASS   [ ] FAIL   (Status: PASSED)`
- **Owner Notes & Evidence:**
  ```text
  Verified PASS via Priority 2 automated browser acceptance on 5 November 2026.
  Principal (role PRINCIPAL without administrative delegations) signed in:
  1. /dashboard/cbt navigation: Approvals and Policy buttons were completely hidden (DEF-AUTH-01).
  2. Direct navigation to /dashboard/cbt/approvals: Rendered "Administrative Authority Required" panel.
  3. Direct lifecycle mutation API calls (POST /approve, POST /return): Rejected with HTTP 403 Forbidden (ADMINISTRATIVE_AUTHORITY_REQUIRED).
  Captured screenshot: TC_BRW_F3_principal_queue_denied.png.
  ```

---

#### Test Card TC-BRW-F4: Anti-Self-Approval UI & API Block
- **Test ID:** `TC-BRW-F4`
- **Area:** F. Security and Tenant Boundaries
- **Navigation Path:** `http://localhost:3002/dashboard/cbt/approval-queue`
- **Preconditions:** Administrator authors an exam and submits it.
- **Actions:**
  1. As the author administrator, view the Approval Queue.
  2. Inspect the "Approve" button state and attempt click.
- **Expected Result:** Approve button is disabled with visual notice; backend API rejects any forced request with HTTP 403 `CANNOT_SELF_APPROVE_EXAMINATION`.
- **Verification Status:** `[x] PASS   [ ] FAIL   (Status: PASSED)`
- **Owner Notes & Evidence:**
  ```text
  Verified PASS by project owner on 2 November 2026.
  ```

---

#### Test Card TC-BRW-F5: Answer Key Leakage Audit across Browser DevTools
- **Test ID:** `TC-BRW-F5`
- **Area:** F. Security and Tenant Boundaries
- **Navigation Path:** Browser DevTools (Console & Network tabs)
- **Preconditions:** Standard student candidate sitting.
- **Actions:**
  1. Filter network calls by `cbt` or `attempts`.
  2. Inspect response payloads for `/start`, `/:id`, `/save-answer`, `/submit`, and `/result`.
  3. Search responses for strings: `isCorrect`, `correctOptionId`, `explanation`.
- **Expected Result:** Zero matches found. No answer key data is sent to the client browser at any point during examination sitting.
- **Verification Status:** `[x] PASS   [ ] FAIL   (Status: PASSED)`
- **Owner Notes & Evidence:**
  ```text
  Verified PASS by project owner on 2 November 2026.
  ```

---

### Area G: Responsive and Usability Checks

#### Test Card TC-BRW-G1: Desktop Viewport Inspection (1440px / 1920px Full Width)
- **Test ID:** `TC-BRW-G1`
- **Area:** G. Responsive and Usability Checks
- **Navigation Path:** `/dashboard/cbt`, `/dashboard/cbt/approval-queue`, `/dashboard/cbt/[examId]`, `/cbt/runner/[attemptId]`
- **Preconditions:** Desktop display (1440px or 1920px width).
- **Actions:**
  1. Inspect all primary CBT views at full desktop width.
  2. Check layout margins, table columns, drawer panels, and whitespace.
- **Expected Result:** Clean multi-column layouts; no awkward text truncation; comfortable padding and visual hierarchy.
- **Verification Status:** `[x] PASS   [ ] FAIL   (Status: PASSED)`
- **Owner Notes & Evidence:**
  ```text
  Verified PASS by project owner on 2 November 2026.
  ```

---

#### Test Card TC-BRW-G2: Tablet Viewport Inspection (768px - 1024px iPad / Portrait / Landscape)
- **Test ID:** `TC-BRW-G2`
- **Area:** G. Responsive and Usability Checks
- **Navigation Path:** All CBT screens under responsive emulation (768px - 1024px width).
- **Preconditions:** Chrome DevTools Device Mode set to iPad / 768px width.
- **Actions:**
  1. Test sidebar collapsible behavior.
  2. Inspect question palette wrap on runner view.
  3. Verify table horizontal scroll behavior.
- **Expected Result:** Sidebar collapses cleanly to hamburger menu; question palette wraps neatly; tables remain usable without breaking viewport width.
- **Verification Status:** `[x] PASS   [ ] FAIL   (Status: PASSED)`
- **Owner Notes & Evidence:**
  ```text
  Verified PASS by project owner on 2 November 2026.
  ```

---

#### Test Card TC-BRW-G3: Mobile Viewport Inspection (375px - 414px Mobile Device Width)
- **Test ID:** `TC-BRW-G3`
- **Area:** G. Responsive and Usability Checks
- **Navigation Path:** All CBT screens under responsive emulation (375px - 414px width).
- **Preconditions:** Chrome DevTools Device Mode set to iPhone / Pixel (375px - 414px width).
- **Actions:**
  1. Inspect exam creation form and question editor cards.
  2. Inspect student runner question canvas, timer bar, and submit button.
  3. Test modal dialogs and bottom action bars.
- **Expected Result:** Forms stack vertically; touch targets are at least $44\text{px}$; question text and options remain legible; zero horizontal page blow-out.
- **Verification Status:** `[x] PASS   [ ] FAIL   (Status: PASSED)`
- **Owner Notes & Evidence:**
  ```text
  Verified PASS by project owner on 2 November 2026.
  ```

---

#### Test Card TC-BRW-G4: UI Element Integrity
- **Test ID:** `TC-BRW-G4`
- **Area:** G. Responsive and Usability Checks
- **Navigation Path:** Across all CBT views.
- **Preconditions:** Standard browser session.
- **Actions:**
  1. Inspect modal dialogs (Create Exam, Return Reason, Publish Confirm, Submit Confirm).
  2. Inspect dropdowns, tooltips, toast notifications, status badges, and button states (active, hover, disabled).
- **Expected Result:** Modals center properly with backdrop darkening; dropdown menus stay within viewport; badges have high contrast; toasts dismiss cleanly.
- **Verification Status:** `[x] PASS   [ ] FAIL   (Status: PASSED)`
- **Owner Notes & Evidence:**
  ```text
  Verified PASS by project owner on 2 November 2026.
  ```

---

### 13.1 Stage 5D Acceptance Obligations Resolution (Resolved in Priority 2 — 5 November 2026)

Originally deferred on 2 November 2026 due to environment test-account provisioning prerequisites, all five deferred browser acceptance items were **formally executed and verified on 5 November 2026 under Priority 2**, bringing the Stage 5D browser acceptance ledger to **44 PASS, 0 DEFERRED, 0 FAIL (44 total cards)**.

| Card ID | Card Title & Area | Status | Verification & Resolution Evidence | Captured Artifact Screenshot |
| :--- | :--- | :---: | :--- | :--- |
| **`TC-BRW-A7`** | Authoring Permissions & Cohort Scoping (Area A) | **PASSED** | Teacher B (assigned to Chemistry only) signed in; Teacher A's Physics draft exam was strictly unlisted; direct API attempt returned HTTP 403 Forbidden ("You are not authorized to view this exam."). | [TC_BRW_A7_unassigned_teacher_rejected.png](file:///C:/Users/gbemi/.gemini/antigravity/brain/5b67e175-36f1-413f-a3db-a8b62c7f0a04/TC_BRW_A7_unassigned_teacher_rejected.png) |
| **`TC-BRW-B3`** | Policy Mutation Role Boundary (Area B) | **PASSED** | Teacher A and Principal alone rendered "Administrative Authority Required"; direct PUT rejected with HTTP 403; School Admin A1 and Dual-Role Principal+Admin updated policy to `REQUIRE_APPROVAL` with confirmed DB persistence. | [TC_BRW_B3_01_teacher_settings_denied.png](file:///C:/Users/gbemi/.gemini/antigravity/brain/5b67e175-36f1-413f-a3db-a8b62c7f0a04/TC_BRW_B3_01_teacher_settings_denied.png)<br>[TC_BRW_B3_02_principal_settings_denied.png](file:///C:/Users/gbemi/.gemini/antigravity/brain/5b67e175-36f1-413f-a3db-a8b62c7f0a04/TC_BRW_B3_02_principal_settings_denied.png)<br>[TC_BRW_B3_03_admin_policy_updated.png](file:///C:/Users/gbemi/.gemini/antigravity/brain/5b67e175-36f1-413f-a3db-a8b62c7f0a04/TC_BRW_B3_03_admin_policy_updated.png)<br>[TC_BRW_B3_04_dual_role_principal_admin_allowed.png](file:///C:/Users/gbemi/.gemini/antigravity/brain/5b67e175-36f1-413f-a3db-a8b62c7f0a04/TC_BRW_B3_04_dual_role_principal_admin_allowed.png) |
| **`TC-BRW-E3`** | Ineligible Student Access Rejection (Area E) | **PASSED** | Candidate enrolled in SS2 Silver Arm attempted to start sitting for SS1 Gold Arm exam; rejected with HTTP 403 Forbidden (`WRONG_CLASS_COHORT: Student is enrolled in a different grade/class level than this examination.`). | [TC_BRW_E3_ineligible_student_rejected.png](file:///C:/Users/gbemi/.gemini/antigravity/brain/5b67e175-36f1-413f-a3db-a8b62c7f0a04/TC_BRW_E3_ineligible_student_rejected.png) |
| **`TC-BRW-F1`** | School-Specific Administrative Scoping (Area F) | **PASSED** | School Admin A1 opened `/dashboard/cbt/approvals` for School A1: Queue displayed clear instructions and listed School A1 pending exam while strictly excluding School A2 pending exam; backend cross-school API query rejected with HTTP 403. | [TC_BRW_F1_school_admin_queue.png](file:///C:/Users/gbemi/.gemini/antigravity/brain/5b67e175-36f1-413f-a3db-a8b62c7f0a04/TC_BRW_F1_school_admin_queue.png)<br>[TC_BRW_F1_school_a1_isolated_queue.png](file:///C:/Users/gbemi/.gemini/antigravity/brain/5b67e175-36f1-413f-a3db-a8b62c7f0a04/TC_BRW_F1_school_a1_isolated_queue.png) |
| **`TC-BRW-F3`** | Unauthorized Role Lifecycle Rejection (Area F) | **PASSED** | Principal-only identity: Approvals and Policy buttons hidden in CBT nav; direct queue access rendered "Administrative Authority Required"; lifecycle approve API returned HTTP 403 Forbidden (`ADMINISTRATIVE_AUTHORITY_REQUIRED`). | [TC_BRW_F3_principal_queue_denied.png](file:///C:/Users/gbemi/.gemini/antigravity/brain/5b67e175-36f1-413f-a3db-a8b62c7f0a04/TC_BRW_F3_principal_queue_denied.png) |

> [!IMPORTANT]
> **Mandatory Security Guarantee:** The deferral of these five manual browser checks does **NOT** weaken backend security, cohort scoping, or tenant isolation. All corresponding backend authorization guards (`PRIMARY_TEACHER_ASSIGNMENT_REQUIRED`, `ADMINISTRATIVE_AUTHORITY_REQUIRED`, `WRONG_CLASS_COHORT`, `UserSchoolAccess`) remain fully active in production code and verified by the automated test suite (197/197 passing tests across 12 files).

---

## 14. Sub-Stage 5C Execution Ledger & Consolidated Seal

### 14.1 Stage-by-Stage Acceptance Reconciliation

| Stage | Milestone Description | Automated Test Results | Status | Implementation Checkpoint | Documentation Checkpoint |
| :--- | :--- | :---: | :---: | :---: | :---: |
| **Stage 1** | Additive Schema & DB Migration | 12 / 12 (DB Integrity) | **VERIFIED** | `02ac357` | `02ac357` |
| **Stage 2** | Backend Policy & Authoring Services | 25 / 25 (Authoring E2E) | **VERIFIED** | `02ac357` | `02ac357` |
| **Stage 3** | Lifecycle, Approval & Sitting Engine | 81 / 81 (Policy, Approval, Attempt) | **VERIFIED** | `02ac357` | `02ac357` |
| **Stage 4** | Frontend Studio, Approval Queue & UI | 29 / 29 (4 Frontend Suites) | **VERIFIED** | `02ac357` | `02ac357` |
| **DEF-AUTH-01** | Role Authorization Remediation | 6 / 6 (Role Auth Suite) | **VERIFIED** | `9f8f655` | `69acec8` |
| **Stage 5A** | Multi-Tenant & Security Penetration (DEF-CBT-02) | 34 / 34 (Penetration Suite) | **VERIFIED** | `e79b8a4` | `e79b8a4` |
| **Stage 5B** | Concurrency & Transactional Resilience (DEF-CBT-03) | 12 / 12 (Concurrency Suite) | **VERIFIED** | `1d62923` | `1d62923` |
| **Stage 5C** | Consolidated Acceptance Ledger Seal | N/A (Documentation & Audit) | **VERIFIED** | Current Checkpoint | Current Checkpoint |
| **Stage 5D** | Owner Manual Browser Acceptance | 44 Protocol Cards (Section 13) | **39 PASS / 5 DEFERRED / 0 FAIL** | 39 Pass / 5 Deferred (Closed 2 Nov 2026) | Reconciled Ledger |

---

### 14.2 Test Inventory & Reconciliation Totals

The complete SchoolOS v2 CBT automated test inventory comprises **187 / 187 passing tests (100% pass rate)**:

1. **Stage 5A Security & Penetration Suite (34 Tests):**
   - `apps/api/test/cbt-multi-tenant-penetration.test.js` (34 tests passing)
2. **Stage 5B Concurrency & Transactional Resilience Suite (12 Tests):**
   - `apps/api/test/cbt-concurrency-resilience.test.js` (12 tests passing)
3. **CBT Baseline Regression Suites (141 Tests Across Exactly 9 Suites):**
   - Backend Role Authorization: `apps/api/test/cbt-role-authorization.test.js` (6 tests)
   - Stage 4 Frontend Integration: `apps/web/test/cbt-stage4.frontend.test.mjs` (11 tests)
   - Approval Frontend: `apps/web/test/cbt-approval.frontend.test.mjs` (6 tests)
   - Studio Frontend: `apps/web/test/cbt-studio.frontend.test.mjs` (6 tests)
   - Runner Frontend: `apps/web/test/cbt-runner.frontend.test.mjs` (6 tests)
   - Policy E2E: `apps/api/test/cbt-policy.e2e.test.js` (26 tests)
   - Approval E2E: `apps/api/test/cbt-approval.e2e.test.js` (12 tests)
   - Authoring E2E: `apps/api/test/cbt-authoring.e2e.test.js` (25 tests)
   - Attempt Engine E2E: `apps/api/test/cbt-attempt.e2e.test.js` (43 tests)

$$\text{Total Automated Tests} = 34 + 12 + 141 = 187 \text{ (100\% Passing)}$$

---

### 14.3 Defect Closure Reconciliation

1. **DEF-AUTH-01: Administrative Role Gating Alignment**
   - **Issue:** Frontend allowed `PRINCIPAL` to view admin controls, but authoritative backend rejected actions with 403.
   - **Remediation:** Frontend gating aligned strictly with backend administrative authority. `PRINCIPAL` alone cannot administer CBT; dual-role users holding `SCHOOL_ADMIN` or `TENANT_ADMIN` succeed cleanly.
   - **Checkpoint:** Commit `9f8f65582f347eb108155e1c4ec8198f3b499e4b`
2. **DEF-CBT-02: Cross-School Boundary Leakage for SCHOOL_ADMIN**
   - **Issue:** `SCHOOL_ADMIN` in a multi-school tenant could access queues and mutate policy for sibling schools in the same tenant.
   - **Remediation:** Enforced active `UserSchoolAccess` verification in `findUserWithRoles` and `authorizeUser`. Restricted school admin operations to the exact authorized school.
   - **Checkpoint:** Commit `e79b8a4e928f16afef83f1bdd038645257d90442`
3. **DEF-CBT-03: Concurrent CBT Examination Lifecycle State Transitions**
   - **Issue:** Race condition during simultaneous approvals, returns, or submissions under `READ COMMITTED` isolation resulted in double transitions and duplicate audit logs.
   - **Remediation:** Replaced unconditional updates with atomic PostgreSQL Compare-And-Swap (CAS) queries (`updateMany`) asserting valid source status and expected version. Zero-row mutations throw HTTP 409 Conflict; transaction aborts cleanly with zero partial writes.
   - **Checkpoint:** Commit `1d629237c6df52f9f3b043bac157615243021b0e`
4. **DEF-CBT-04: Teacher CBT Studio Subject Dropdown Integration Gap**
   - **Status:** **RESOLVED — OWNER BROWSER ACCEPTANCE PASSED** (Verified 2 November 2026)
   - **Issue:** The Teacher CBT Studio subject dropdown failed to load subjects for teachers because `loadMetadata` unconditionally queried the administrative catalog (`/api/v1/subjects`), which correctly returns `403 Forbidden` for non-administrators. This left the subject dropdown empty, blocked teachers from creating exams for their assigned classes, and prevented the Gradebook Component Link dropdown from querying cohort components.
   - **Remediation:** In `apps/web/src/app/dashboard/cbt/exams/page.tsx`, branched subject metadata retrieval on `isAdmin`. Administrators continue to load the school-wide curriculum catalog via `/api/v1/subjects`, while teachers fetch their active teaching assignments via `/api/v1/teacher-assignments/my-assignments`. Deduplicated active assigned subjects by `subject.id`. Scoped class and arm selection to teacher assignments. Provided informative loading, empty, and error UI states, along with explicit prompts when a subject must be selected before gradebook components can be loaded.
   - **Automated Verification:** 8/8 tests in `cbt-studio.frontend.test.mjs` (Subtests 7 & 8 passing), full web test suite passing, clean TypeScript check (`tsc --noEmit`), and Next.js production build passing (18/18 static routes).
   - **Owner Browser Acceptance Evidence:** Verified by the project owner on 2 November 2026:
     - **Page:** `/dashboard/cbt/exams`
     - **Role / Account:** Teacher — `tosinjaiyeoba@yahoo.com`
     - **School:** Academic School A
     - **Academic Session:** 2026/2027 Academic Session
     - **Term:** Second Term
     - **Class Cohort:** Senior Secondary 1
     - **Arm:** Gold
     - **Expected Subject:** `Mathematics (Test) (MATH_1792954027378)`
     - **Actual Result:** Subject appeared in the Subject dropdown and was selectable, without the admin-only subjects error.

5. **DEF-CBT-05: Attempt-Start Student Impersonation**
   - **Status:** **RESOLVED — VERIFIED VIA DEDICATED SECURITY TEST SUITE** (Checkpoint `36584e67cd4b87380110b8962b21cce09bcee141`)
   - **Issue:** Authenticated tenant member could supply an arbitrary `studentId` in `POST /api/v1/cbt/student/attempts/start` request body, overriding caller identity and starting exam attempts on behalf of other candidates.
   - **Remediation:** Corrected `resolveStudentContext` in `cbt-attempt.service.ts` so authenticated JWT identity (`sub` / `userId`) is strictly authoritative. Any supplied `studentId` that does not match authenticated identity throws HTTP 403 `STUDENT_ID_MISMATCH` before database lookups or attempt creation.
   - **Automated Verification:** Case 2 of `cbt-attempt-authorization.security.test.js` (PASSED).

6. **DEF-CBT-06: CBT Attempt Ownership Validation Failure**
   - **Status:** **RESOLVED — VERIFIED VIA DEDICATED SECURITY TEST SUITE** (Checkpoint `36584e67cd4b87380110b8962b21cce09bcee141`)
   - **Issue:** Runner operations passed `attempt.studentId` as requested identifier to `resolveStudentContext`, causing ownership comparison to evaluate tautologically (`attempt.studentId === attempt.studentId`), permitting unauthorized sessions, answer tampering, and results viewing.
   - **Remediation:** Derived caller student identity independently from authenticated JWT claims across all 4 runner operations (`getAttemptSession`, `saveAnswer`, `submitAttempt`, `getAttemptResult`). Rejecting mismatches with HTTP 403 `STUDENT_ID_MISMATCH` before data exposure, answer mutation, or grading. Blocked staff/admins from runner endpoints.
   - **Automated Verification:** Cases 3–7 of `cbt-attempt-authorization.security.test.js` (PASSED).

---

### 14.4 Database & Backup Baseline Integrity

- **`schoolos_v2_test`:**
  - 46 public tables.
  - 17 migration rows.
  - 15 finished migrations.
  - 15 distinct migration names.
  - Two historical aborted migration attempts from 2026-10-25 preserved without tampering.
- **`schoolos_v2_dev`:**
  - Strictly frozen baseline.
  - 21 public tables.
  - 5 migration rows (5 finished).
- **Pre-Cleanup Test Backup Dump:**
  - File: `scratch/backups/schoolos_v2_test_pre_cleanup_2026-10-25T08-15-18-181Z.dump`
  - Size: 290,582 bytes
  - Verified MD5 Hash: `A42F1BDE11F211294A453091BB8943F1`

---

### 14.5 Build & Typecheck Verification

- **API TypeScript (`pnpm --filter @schoolos/api exec tsc --noEmit`):** 0 errors (exited 0).
- **Web TypeScript (`pnpm --filter @schoolos/web exec tsc --noEmit`):** 0 errors (exited 0).
- **Web Production Build (`pnpm --filter @schoolos/web build`):** Exited 0; all 18 static/dynamic routes compiled cleanly (`BUILD_ID` verified).

---

### 14.6 Active Daemons

- **API Server Daemon (Port 3005):** Active and responsive, connected to `schoolos_v2_test`.
- **Web Server Daemon (Port 3002):** Active and responsive (`Next.js 16.3.4 (Turbopack)`).

---

### 14.7 Stage 5C Seal & Next Authorized Action

Sub-Stage 5C is **FORMALLY SEALED**.
- **Stage 5D Status:** **READY FOR OWNER ACCEPTANCE**.
- **Next Authorized Action:** The project owner will execute the 44-card manual browser acceptance protocol detailed in Section 13.
- **Strict Stop Condition:** The agent must **STOP** immediately. No automated Stage 5D execution, no Step 5G implementation, and no code mutations are permitted.
