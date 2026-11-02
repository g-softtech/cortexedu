# SchoolOS v2 — Step 5G: CBT-to-Gradebook Integration — Authoritative Design Contract

> **DOCUMENT STATUS:** **AUTHORITATIVE DESIGN CONTRACT (DESIGN & PLANNING ONLY — IMPLEMENTATION NOT YET AUTHORIZED)**  
> **Target SchoolOS v2 Path:** `C:\Users\gbemi\OneDrive\Desktop\schoolOS-v2` (Active Workspace)  
> **Preceding Baseline:** Branch `main` at commit [`8141aec`](file:///c:/Users/gbemi/OneDrive/Desktop/schoolOS-v2) (`docs(cbt): align latest checkpoint to a47b69c in master execution plan`)  
> **Target Test Database:** `schoolos_v2_test` (46 tables verified; 15 applied migrations; `schoolos_v2_dev` frozen at 21 tables)  
> **Automated Suite Baseline:** 197 / 197 passing tests across 12 test files  
> **Stage 5D Disposition Baseline:** 39 PASS, 5 DEFERRED, 0 FAIL (Reconciled & Closed 2 November 2026)  
> **Scope Boundary:** Architectural contract, system integration design, transaction models, and test matrices only. **Zero application code, schema alterations, migrations, database writes, or test suite alterations are authorized by this document.**

---

## 1. Executive Summary & Problem Formulation

### 1.1 Context and Mission
In **Step 5E**, SchoolOS v2 established the **Academic Gradebook & Results Engine**, supporting hierarchical assessment components, term-level grading scale configurations, weighted score calculations (`ResultsEngineService`), optimistic concurrency control, append-only score audit logging (`ScoreAuditLog`), and formal gradebook approval workflows (`GradebookSubmission`).

In **Step 5F**, SchoolOS v2 established the **Computer-Based Testing (CBT) Examination Engine**, supporting objective question authoring, dual publishing policies (`DIRECT_PUBLISH` vs `REQUIRE_APPROVAL`), anti-self-approval security, single-sitting attempts, server-authoritative timer enforcement, deterministic randomization, instant auto-grading, and student impersonation prevention (DEF-CBT-05 & DEF-CBT-06).

While Step 5F mandated a 1:1 relational link from `CBTExam` to `AssessmentComponent` during authoring and publishing, **zero score compilation into the Gradebook was authorized in Step 5F**. Completed student CBT attempts currently reside solely within the CBT domain (`CBTAttempt` and `CBTAttemptAnswer`).

**Step 5G bridges this architectural boundary.** The mission of Step 5G is to automatically, securely, and idempotently ingest finalized CBT attempt scores into the Gradebook `AssessmentScore` ledger for the linked `AssessmentComponent`, and automatically trigger authoritative recalculation of students' term subject totals (`SubjectResult`), without manual teacher re-entry and without compromising Gradebook workflow locks or multi-tenant security boundaries.

```mermaid
flowchart TD
    subgraph Step5F["Step 5F: CBT Examination Engine (Completed & Verified)"]
        direction TB
        EXAM["CBTExam (status: PUBLISHED / CLOSED)<br/>assessmentComponentId: 1:1 Anchor"]
        ATTEMPT["CBTAttempt (status: SUBMITTED / TIMED_OUT)<br/>totalScore, percentage, isPassed"]
        ANSWERS["CBTAttemptAnswer<br/>awardedScore, isCorrect"]
        EXAM --> ATTEMPT
        ATTEMPT --> ANSWERS
    end

    subgraph Step5G["Step 5G: CBT-to-Gradebook Integration Pipeline (This Contract)"]
        direction TB
        TRIGGER["Authoritative Ingestion Trigger<br/>(closeExam / Manual Re-sync API)"]
        VALIDATOR["Pre-Ingestion Scoping & Component Validator<br/>(Tenant, School, Cohort, Lock Checks)"]
        SCALER["Decimal Math & Clamping Engine<br/>ROUND_HALF_UP (2 Decimal Places)"]
        INGEST_TX["Atomic CAS Transaction Boundary<br/>Lock Parent Class -> Upsert AssessmentScore"]
        AUDITOR["ScoreAuditLog Generator<br/>provenance = CBT / CBT_MANUAL_OVERRIDE"]
        RECALC["ResultsEngineService.recalculateSubjectResult(tx)<br/>Weighted Total, Classifications & Version Increments"]

        TRIGGER --> VALIDATOR
        VALIDATOR --> SCALER
        SCALER --> INGEST_TX
        INGEST_TX --> AUDITOR
        INGEST_TX --> RECALC
    end

    subgraph Step5E["Step 5E: Academic Gradebook & Results (Completed & Verified)"]
        direction TB
        COMP["AssessmentComponent<br/>maxScore, weight, sequenceOrder"]
        SCORE["AssessmentScore (provenance: CBT)<br/>score, maxScore, version"]
        RESULT["SubjectResult<br/>totalScore, letterGrade, remark, isIncomplete"]
        WORKFLOW["GradebookSubmission<br/>(DRAFT, SUBMITTED, APPROVED, PUBLISHED)"]

        COMP -.-> SCORE
        SCORE --> RESULT
        RESULT -.-> WORKFLOW
    end

    ATTEMPT --> TRIGGER
    INGEST_TX ==> SCORE
    RECALC ==> RESULT
```

---

## 2. Architectural Findings & Current State Review

### 2.1 Files, Services, Repositories, and Functions Inspected

A comprehensive, read-only architectural inspection was performed across the SchoolOS v2 codebase:

1. **Database Schema & Relational Models (`packages/database/prisma/schema.prisma`):**
   - `AssessmentType` (lines 1119–1141)
   - `AssessmentComponent` (lines 1143–1182)
   - `SubjectResult` (lines 1184–1224)
   - `AssessmentScore` (lines 1226–1255)
   - `GradebookSubmission` (lines 1257–1302)
   - `ScoreAuditLog` (lines 1304–1336)
   - `CBTExam` (lines 1405–1466)
   - `CBTAttempt` (lines 1502–1531)
   - `CBTAttemptAnswer` (lines 1533–1550)
   - `CBTSchoolConfig` (lines 1556–1573)
   - `CBTAuditLog` (lines 1575–1601)
   - `ScoreProvenance` enum (lines 120–124)
   - `StudentEnrollment` (lines 743–779)

2. **CBT Backend Implementation (`apps/api/src/modules/cbt/`):**
   - `services/cbt-exam.service.ts`: Authoring, cohort assignment verification, `createDraftExam`, `updateDraftExam`, and `closeExam`.
   - `services/cbt-attempt.service.ts`: `startAttempt`, `getAttemptSession`, `saveAnswer`, `submitAttempt`, `getAttemptResult`, and internal `gradeAttempt`.
   - `services/cbt-approval.service.ts`: Workflow submission, administrative review, anti-self-approval checks, and pre-submission component binding validation.
   - `services/cbt-publication.service.ts`: `publishExam`, policy enforcement, and component maxScore equivalence check.
   - `repositories/cbt.repository.ts`: Attempt lookups, CAS finalization (`finalizeAttemptCAS`), `closeExam` transaction, and student enrollment resolution.

3. **Gradebook Backend Implementation (`apps/api/src/modules/gradebook-config/`, `teacher-gradebook/`, `gradebook-workflow/`):**
   - `gradebook-config/services/results-engine.service.ts`: Pure `computeSubjectTotal` and transactional `recalculateSubjectResult`.
   - `gradebook-config/services/assessment-component.service.ts`: Component CRUD and cohort weight validation.
   - `teacher-gradebook/services/teacher-gradebook.service.ts`: `getMatrix`, `saveDraft` (with parent class mutex locking, submission lock checks, score validation, and audit logging), and `submitGradebook`.
   - `teacher-gradebook/repositories/teacher-gradebook.repository.ts`: Student enrollment queries, class mutex locking (`SELECT 1 FROM acd_classes WHERE id = $1 FOR UPDATE`), and score persistence.
   - `gradebook-workflow/services/gradebook-workflow.service.ts`: Submission, administrative approval, rejection, and reopening.

4. **Frontend UI Implementations (`apps/web/src/`):**
   - `components/gradebook/GradebookScoreMatrix.tsx`: Teacher gradebook score matrix with autosave, concurrency collision modal, and student score rows.
   - `app/dashboard/cbt/exams/page.tsx`: Teacher CBT Studio with component linking dropdown and publish controls.
   - `app/dashboard/cbt/approvals/page.tsx`: Administrative CBT approval queue.
   - `app/cbt/runner/[attemptId]/page.tsx`: Student CBT exam sitting runner.

---

### 2.2 Key Architectural Strengths Already in Place

The V2 architecture already contains several foundational design assets that Step 5G can leverage directly without redesign:

1. **Pre-Existing 1:1 Relational Binding:**
   - In `packages/database/prisma/schema.prisma`, `CBTExam` defines:
     ```prisma
     assessmentComponentId String?
     assessmentComponent   AssessmentComponent? @relation(fields: [tenantId, schoolId, assessmentComponentId], references: [tenantId, schoolId, id], onDelete: Restrict)
     @@unique([tenantId, schoolId, assessmentComponentId])
     ```
   - This database constraint strictly prevents two distinct CBT examinations from linking to the same `AssessmentComponent` within the same school and tenant.
   - Foreign key constraint `onDelete: Restrict` prevents accidental deletion of an `AssessmentComponent` once a `CBTExam` is anchored to it.

2. **Published Exam Invariants Already Enforced:**
   - In `cbt-approval.service.ts` (lines 99–135) and `cbt-publication.service.ts` (lines 97–137), an examination cannot be submitted for approval or published without an authoritative `assessmentComponentId`.
   - The publishing engine verifies that:
     - The component belongs to the identical tenant and school.
     - The component matches the exam's `academicYearId`, `termId`, and `subjectId`.
     - The component matches the exam's `classId` (and `classArmId` if arm-scoped).
     - The exam's `totalMarks` equals the component's `maxScore` (`Math.abs(examTotalMarks - compMaxScore) <= 0.01`).

3. **Database Enum `ScoreProvenance` Already Provisioned:**
   - PostgreSQL enum `ScoreProvenance` in database `schoolos_v2_test` already contains:
     ```sql
     'MANUAL', 'CBT', 'CBT_MANUAL_OVERRIDE'
     ```
   - `AssessmentScore.provenance` defaults to `MANUAL`, allowing clear differentiation of CBT-generated scores.

4. **Production Calculation Engine Ready for Transaction Reuse:**
   - `ResultsEngineService.recalculateSubjectResult(tx, { tenantId, schoolId, subjectResultId })` accepts a Prisma transaction client `tx` and performs the complete authoritative recalculation of weights, exemptions, decimal rounding (`ROUND_HALF_UP`), and grade scale boundary mapping.

---

### 2.3 Confirmed Integration Gaps

Despite the structural anchors above, the following integration gaps currently exist:

| Architectural Area | Current State | Confirmed Gap |
| :--- | :--- | :--- |
| **Score Ingestion Code** | None | Zero lines of code exist to read completed `CBTAttempt` scores and write them to `AssessmentScore`. |
| **Ingestion Trigger** | None | No event, webhook, background task, or controller endpoint exists to initiate score synchronization. |
| **Score Provenance Setting** | Set to `MANUAL` only | `ScoreProvenance.CBT` and `ScoreProvenance.CBT_MANUAL_OVERRIDE` are never assigned anywhere in the codebase. |
| **Gradebook UI Visibility** | Provenance hidden | `teacher-gradebook.service.ts` `getMatrix` does not return `provenance` in `scoresRecord`, so the web matrix cannot display CBT badges. |
| **Manual Override Tracking** | Overwrites blindly | When a teacher edits an existing score in `teacher-gradebook.service.ts` `saveDraft`, it does not check if the score was originally `CBT` to transition `provenance` to `CBT_MANUAL_OVERRIDE`. |
| **CBT Sync Status Visibility** | None | Neither `CBTExam` nor the CBT Studio UI displays whether attempt scores have been synchronized to the Gradebook. |
| **Unattempted Student Handling** | Undefined | No policy or mechanism exists for dealing with enrolled students who never sat for the CBT exam when synchronizing scores. |

---

## 3. Authoritative Business Workflow & Ingestion Triggers

### 3.1 Trigger Options & Trade-Off Analysis

A central architectural decision in CBT-to-Gradebook integration is determining **when** a student's CBT attempt score becomes eligible for Gradebook ingestion.

Three models were evaluated:

| Model | Description | Pros | Cons & System Risks |
| :--- | :--- | :--- | :--- |
| **Option A: Real-Time Ingestion on Submit** | When candidate calls `submitAttempt`, the API immediately writes to `AssessmentScore` and recalculates `SubjectResult`. | Teacher sees scores in Gradebook matrix immediately as each student finishes sitting. | **Severe Concurrency Contention:** 40 students submitting within a 5-minute window compete for Class row locks and `SubjectResult` locks, causing transaction timeouts.<br/>**Premature Exposure:** If an exam question has a flaw and requires administrative annulment/rescoring mid-exam, partial Gradebook scores require complex rollbacks.<br/>**Fragmented Recalculation:** `SubjectResult` is recalculated 40 separate times instead of once per cohort. |
| **Option B: Purely Asynchronous Background Cron** | A polling worker periodically queries closed exams and ingests attempts in the background. | Completely decoupled from user requests; non-blocking. | In introduces eventual consistency lag. Requires external queue or worker process (e.g. BullMQ/Redis) not currently part of the lean SchoolOS v2 stack. Teachers cannot immediately view results upon exam closure. |
| **Option C: Exam Finalization / Closure Ingestion with On-Demand Re-Sync (RECOMMENDED)** | Scores are ingested when the examination reaches terminal status (`closeExam` or window closure). Additionally, an explicit, idempotent `POST /api/v1/cbt/exams/:id/sync-gradebook` endpoint is provided for authorized teachers and administrators. | **Zero In-Flight Contention:** All attempts are sealed before ingestion begins.<br/>**Cohort Completeness:** Exam is complete; missing/unattempted students are known and evaluated deterministically.<br/>**100% Idempotent & Recoverable:** If an ingestion fails or a teacher makes an authorized manual CBT score correction, the re-sync endpoint can be executed safely at any time.<br/>**Preserves Lean Stack:** Operates synchronously and reliably within standard NestJS services and PostgreSQL transactions without external queues. |

---

### 3.2 Recommended Authoritative Business Workflow

**Decision: Option C (Exam Finalization / Closure Ingestion with On-Demand Re-Sync) is selected as the authoritative integration trigger.**

The complete lifecycle from authoring to Gradebook availability follows seven formal phases:

```
[Phase 1: CBT Authoring]
  Teacher creates CBTExam and links AssessmentComponent
  Publishing invariants verified: Total Marks === Component Max Score (1:1)
       │
       ▼
[Phase 2: Examination Sitting Window]
  Exam is PUBLISHED. Candidates sit for examination.
  Attempts transition: IN_PROGRESS ──> SUBMITTED / TIMED_OUT (Auto-graded)
  Scores remain isolated in CBTAttempt. Zero Gradebook mutations occur.
       │
       ▼
[Phase 3: Examination Closure (Primary Trigger)]
  Teacher or Admin executes POST /api/v1/cbt/exams/:id/close
  Exam transitions from PUBLISHED ──> CLOSED.
  Automated synchronous invocation of CBTGradebookIntegrationService.syncExamScoresToGradebook().
       │
       ▼
[Phase 4: Pre-Ingestion Invariant & Lock Verification]
  Verify Exam is CLOSED and assessmentComponentId is valid.
  Acquire row lock on parent Class (SELECT ... FOR UPDATE).
  Verify GradebookSubmission status === DRAFT (reject if locked/submitted).
       │
       ▼
[Phase 5: Atomic Cohort Ingestion Transaction]
  For each enrolled student in the class cohort:
    - If student has finalized CBTAttempt:
        Scale score to component maxScore.
        Upsert AssessmentScore with provenance = CBT.
        Record ScoreAuditLog (reason: "CBT Exam [Title] Finalization").
    - If student has NO attempt:
        Leave score as NULL (unentered), preserving isIncomplete flag,
        OR respect administrative absence policy.
    - Recalculate SubjectResult via ResultsEngineService.recalculateSubjectResult(tx).
       │
       ▼
[Phase 6: Audit & Operational Logging]
  Increment CBTExam version.
  Record CBTAuditLog (action: EXAM_CLOSED, metadata contains syncSummary).
  Commit database transaction.
       │
       ▼
[Phase 7: On-Demand Re-Sync Control (Exception & Recovery)]
  If an attempt was manually corrected, or a late timeout was resolved,
  authorized Teacher/Admin calls POST /api/v1/cbt/exams/:id/sync-gradebook.
  Executes identical idempotent workflow; updates modified scores only.
```

---

### 3.3 Detailed Lifecycle Questions & Explicit Resolutions

1. **When should a CBT result become eligible for Gradebook ingestion?**
   - A CBT result becomes eligible **only** when the individual attempt is finalized (`status === 'SUBMITTED'` or `'TIMED_OUT'`) **and** the parent examination has reached `status === 'CLOSED'` (or an authorized manual re-sync is initiated by a teacher/admin).
   - In-progress attempts (`IN_PROGRESS`) and cancelled attempts (`CANCELLED`) are **strictly ineligible**.

2. **Should a successfully submitted attempt be ingested immediately, or should ingestion wait until the examination is closed?**
   - **Ingestion must wait until the examination is closed.** As established in the trade-off analysis, waiting until exam closure eliminates lock contention during sitting rush hours, prevents premature Gradebook recalculations, and guarantees that student scores cannot be invalidated by mid-exam question cancellations.

3. **How should the system handle an examination with candidates who have not yet attempted it?**
   - Enrolled students who never started an attempt will have **no `CBTAttempt` record**.
   - **Default Policy (Conservative Integrity):** The ingestion engine leaves the student's `AssessmentScore` row for that component as **unentered (`score: null`, `isAbsent: false`)**, leaving `SubjectResult.isIncomplete = true`.
   - The teacher retains the manual Gradebook capability to mark the student as `isAbsent: true` (awarding 0.00) or enter an excused exemption (`isExempt: true`).
   - The system **must not fabricate an absence or a zero score** automatically, preventing irreversible penalties for students with legitimate medical or administrative excuses.

4. **How should late submissions, cancellations, and administrative corrections be handled?**
   - **Late Submissions / Timeouts:** If a student's sitting crosses the deadline while offline, server timeout finalization transitions the attempt to `TIMED_OUT` and awards the auto-graded score. If this occurs after exam closure, the teacher runs the on-demand re-sync endpoint to ingest the late timeout.
   - **Cancellations:** If an attempt is `CANCELLED` by an administrator (e.g. for malpractice), its score is marked null/void in CBT. If previously ingested into Gradebook, re-syncing clears the `AssessmentScore` (`score: null`) and logs a `ScoreAuditLog` with reason `"CBT attempt cancelled"`.
   - **Administrative Question Corrections:** If an admin corrects a question point value or answer key post-exam and re-grades attempts, executing the on-demand re-sync endpoint atomically updates `AssessmentScore`, increments the version, and recalculates `SubjectResult`.

5. **What happens when an examination is reopened, if reopening is supported?**
   - In SchoolOS v2 CBT, **reopening a closed exam is strictly prohibited** (`exam.status === CLOSED` throws `ConflictException("Exam is already closed.")`). Once closed, an exam's questions, attempts, and answers are permanently immutable.
   - If a future phase ever authorizes an administrative reopen workflow, that workflow must acquire the parent Class lock and mark linked `AssessmentScore` records with a warning flag.

6. **What happens when a previously submitted result is corrected or invalidated?**
   - Re-syncing compares the existing `AssessmentScore.score` against the new scaled score.
   - If different, it updates `AssessmentScore.score`, sets `provenance = ScoreProvenance.CBT`, increments `version`, creates a `ScoreAuditLog`, and invokes `ResultsEngineService.recalculateSubjectResult(tx)`.

7. **How should failed ingestion be retried?**
   - Ingestion is **100% idempotent**. Re-running `POST /api/v1/cbt/exams/:id/sync-gradebook` re-evaluates all enrolled candidates against their finalized attempts. Any score already matching the database is skipped without redundant audit logs or version increments.

8. **How can administrators and teachers determine whether a result was successfully synchronized?**
   - In CBT Studio (`/dashboard/cbt/exams`): An Ingestion Status Banner displays `SYNCED` (with timestamp and count of ingested scores) or `SYNC_PENDING` / `SYNC_FAILED`.
   - In Gradebook Matrix (`/dashboard/teacher-gradebook`): Cells populated via CBT display a distinct `CBT` provenance pill. Hovering displays the exam title and sync timestamp.

---

## 4. Assessment Component Integrity & Scoping Rules

To guarantee that scores are never injected into an illegitimate or mismatched Gradebook structure, the ingestion engine must verify eight strict pre-ingestion invariants:

```mermaid
flowchart TD
    START([Start Ingestion Check]) --> C1{Component Exists?}
    C1 -- No --> ERR1[Fail: ASSESSMENT_COMPONENT_NOT_FOUND]
    C1 -- Yes --> C2{Tenant & School Match?}
    C2 -- No --> ERR2[Fail: TENANT_OR_SCHOOL_MISMATCH]
    C2 -- Yes --> C3{Academic Year & Term Match?}
    C3 -- No --> ERR3[Fail: ACADEMIC_CYCLE_MISMATCH]
    C3 -- Yes --> C4{Subject Matches Exam?}
    C4 -- No --> ERR4[Fail: SUBJECT_MISMATCH]
    C4 -- Yes --> C5{Class & Arm Match?}
    C5 -- No --> ERR5[Fail: COHORT_MISMATCH]
    C5 -- Yes --> C6{Component MaxScore > 0?}
    C6 -- No --> ERR6[Fail: INVALID_COMPONENT_MAX_SCORE]
    C6 -- Yes --> C7{AssessmentType Active?}
    C7 -- No --> ERR7[Fail: ASSESSMENT_TYPE_INACTIVE]
    C7 -- Yes --> C8{Gradebook Unlocked?}
    C8 -- No --> ERR8[Fail: GRADEBOOK_LOCKED]
    C8 -- Yes --> PASS([All Invariants Passed: Proceed to Ingestion])
```

### Detailed Invariant Specifications

1. **Existence Invariant (`ASSESSMENT_COMPONENT_NOT_FOUND`):**
   - `CBTExam.assessmentComponentId` must be non-null and resolve to an active row in `acd_assessment_components`.
2. **Tenant & School Isolation (`TENANT_OR_SCHOOL_MISMATCH`):**
   - `component.tenantId === exam.tenantId` and `component.schoolId === exam.schoolId`.
3. **Academic Cycle Matching (`ACADEMIC_CYCLE_MISMATCH`):**
   - `component.academicYearId === exam.academicYearId` and `component.termId === exam.termId`.
4. **Subject Matching (`SUBJECT_MISMATCH`):**
   - `component.subjectId === exam.subjectId`.
5. **Class & Class Arm Cohort Scoping (`COHORT_MISMATCH`):**
   - If exam has `classId`, component must have identical `classId`.
   - If exam has `classArmId`, component must either match that `classArmId` or be a class-wide component (`classArmId === null`).
6. **Valid Maximum Score (`INVALID_COMPONENT_MAX_SCORE`):**
   - `Number(component.maxScore) > 0`.
7. **Active Assessment Type (`ASSESSMENT_TYPE_INACTIVE`):**
   - `component.assessmentType.isActive === true`.
8. **Gradebook Lock Guardrail (`GRADEBOOK_LOCKED`):**
   - The corresponding `GradebookSubmission` for that class/arm and subject must be in status `DRAFT` or `REJECTED`. If it is `SUBMITTED`, `APPROVED`, or `PUBLISHED`, score mutation is strictly blocked.

---

## 5. Score Scaling, Precision & Clamping

### 5.1 Authoritative Mathematical Formula

The score ingested into `AssessmentScore.score` is calculated as:

$$\text{Ingested Score} = \left( \frac{S_{\text{CBT}}}{M_{\text{CBT}}} \right) \times M_{\text{comp}}$$

Where:
- $S_{\text{CBT}}$ = Candidate's total score achieved on the CBT attempt (`CBTAttempt.totalScore`).
- $M_{\text{CBT}}$ = Total marks configured on the examination (`CBTExam.totalMarks`).
- $M_{\text{comp}}$ = Maximum score configured on the linked Gradebook component (`AssessmentComponent.maxScore`).

### 5.2 Equivalence Invariant & Scaling Generalization
Under the baseline publishing invariants verified in Step 5F (`cbt-publication.service.ts` line 132):
$$M_{\text{CBT}} = M_{\text{comp}} \quad (\text{tolerance: } \pm 0.01)$$

Therefore, in standard operation, the scaling factor $(M_{\text{comp}} / M_{\text{CBT}}) = 1.0000$, and $\text{Ingested Score} = S_{\text{CBT}}$.

However, the mathematical scaling engine **must still evaluate the full formula** to support:
1. Floating-point or decimal conversions between differing point scales.
2. Future multi-part or weighted component links.
3. Strict arithmetic validation.

### 5.3 Edge Cases, Clamping, and Rounding Rules

1. **Zero Denominator Guard:**
   - If $M_{\text{CBT}} \le 0$, the calculation halts with `INVALID_EXAM_TOTAL_MARKS`.
2. **Zero Score Handling:**
   - If $S_{\text{CBT}} = 0$, the ingested score is strictly `0.00` (Decimal).
3. **Maximum Score Handling:**
   - If $S_{\text{CBT}} = M_{\text{CBT}}$, the ingested score is exactly equal to $M_{\text{comp}}$.
4. **Range Clamping:**
   - The calculated score must be clamped to the closed interval $[0.00, M_{\text{comp}}]$:
     $$\text{Clamped Score} = \max\left(0, \min\left(\text{Ingested Score}, M_{\text{comp}}\right)\right)$$
5. **Canonical Rounding Utility:**
   - Rounding must use **`Prisma.Decimal.ROUND_HALF_UP` to two decimal places**, exactly matching `ResultsEngineService`:
     ```ts
     const scaledScore = new Prisma.Decimal(rawAttemptScore)
       .dividedBy(examTotalMarks)
       .times(componentMaxScore)
       .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
     ```

---

## 6. Idempotency, Concurrency & Transaction Integrity

### 6.1 Authoritative Relational Keys & Uniqueness Constraints

To guarantee zero duplicate score rows, the integration relies on existing schema constraints:

| Entity | Composite Unique Constraint | Enforcement Guarantee |
| :--- | :--- | :--- |
| **`CBTExam`** | `@@unique([tenantId, schoolId, assessmentComponentId])` | Exactly one CBT exam can link to a component. |
| **`CBTAttempt`** | `@@unique([examId, studentId])` | Exactly one attempt per candidate per exam. |
| **`SubjectResult`** | `@@unique([tenantId, schoolId, academicYearId, termId, enrollmentId, subjectId])` | Exactly one term subject result per student enrollment. |
| **`AssessmentScore`** | `@@unique([tenantId, schoolId, subjectResultId, assessmentComponentId])` | Exactly one score per component per student result. |

### 6.2 Transaction Boundaries & Mutual Exclusion

Ingestion operations must execute within a strict **PostgreSQL database transaction** (`db.$transaction`) adhering to the following concurrency protocol:

```mermaid
sequenceDiagram
    autonumber
    actor Caller as Teacher / Admin
    participant Service as CBTGradebookIntegrationService
    participant DB as PostgreSQL (Transaction tx)
    participant Engine as ResultsEngineService

    Caller->>Service: syncExamScoresToGradebook(examId)
    Service->>DB: BEGIN TRANSACTION (tx)
    
    %% 1. Parent Class Mutex Lock
    Note over Service,DB: 1. Acquire Class Mutex Lock
    Service->>DB: SELECT 1 FROM acd_classes WHERE id = $classId FOR UPDATE
    
    %% 2. Verify Gradebook Lock State
    Note over Service,DB: 2. Verify Submission Status Under Lock
    Service->>DB: SELECT status FROM acd_gradebook_submissions WHERE ...
    alt Gradebook is SUBMITTED or APPROVED
        Service-->>Caller: ABORT: 409 GRADEBOOK_LOCKED
    end

    %% 3. Iterate Cohort Enrollments
    Note over Service,DB: 3. Process Cohort Students
    loop For each Enrolled Student in Cohort
        Service->>DB: Find or Create SubjectResult
        Service->>DB: Query Finalized CBTAttempt (if any)
        
        alt Attempt Exists & Finalized
            Service->>DB: Upsert AssessmentScore (provenance: CBT)
            Service->>DB: Insert ScoreAuditLog (reason: CBT Finalization)
            Service->>Engine: recalculateSubjectResult(tx, subjectResultId)
            Engine->>DB: Update SubjectResult (totalScore, grade, version++)
        else No Attempt
            Note over Service,DB: Leave score unentered (isIncomplete: true)
        end
    end

    %% 4. Update Exam Audit & Version
    Service->>DB: Update CBTExam (version++)
    Service->>DB: Insert CBTAuditLog (action: EXAM_CLOSED, metadata)
    Service->>DB: COMMIT TRANSACTION
    Service-->>Caller: 200 OK (syncSummary)
```

### 6.3 Concurrency Scenarios & Safe Resolutions

1. **Repeated Ingestion Requests / Duplicate Clicks:**
   - Protected by the parent Class mutex lock (`SELECT ... FOR UPDATE`). Competing requests queue on the row lock; the second request reads already-ingested scores with identical values and performs zero mutations.
2. **Teacher Draft Edit Racing with CBT Ingestion:**
   - Both `saveDraft` in `teacher-gradebook.service.ts` and `syncExamScoresToGradebook` acquire the same parent Class lock (`lockParentClass(tx, classId)`). They serialize safely.
3. **Worker Retries / Process Interruption:**
   - Because the entire batch commits atomically, process interruption results in full PostgreSQL rollback. Zero orphaned or partially recalculated records remain.
4. **Manual Teacher Override of CBT Score:**
   - When a teacher later adjusts a score in the Gradebook matrix, `teacher-gradebook.service.ts` will detect `existingScore.provenance === 'CBT'` and update `provenance` to `ScoreProvenance.CBT_MANUAL_OVERRIDE`, creating an audit log.

---

## 7. Gradebook Recalculation Engine Integration

### 7.1 Single Engine Invariant
Step 5G **must not introduce a competing calculation engine**. All score totals, weighted contributions, exemption renormalizations, and grading scale classifications must be executed by the existing, verified `ResultsEngineService`.

### 7.2 Transactional Invocation
Recalculation must occur **inside the ingestion transaction**:
```ts
const calcResult = await this.resultsEngine.recalculateSubjectResult(tx, {
  tenantId: exam.tenantId,
  schoolId: exam.schoolId,
  subjectResultId: subjectResult.id,
});
```

**Benefits of In-Transaction Recalculation:**
1. **Atomicity:** A failure in grading scale lookup or component configuration rolls back the score insertion, preventing orphaned score records.
2. **Consistency:** Teachers opening the Gradebook matrix immediately see up-to-date weighted totals and letter grades.
3. **Audit Trail:** `SubjectResult.version` is incremented synchronously alongside `AssessmentScore.version`.

---

## 8. Multi-Tenant Security, Scoping & RBAC

### 8.1 Multi-Tenant Isolation
Every query, join, and transaction must be strictly scoped by `tenantId` and `schoolId`:
- Cross-tenant or cross-school lookups are blocked by compound keys `[tenantId, schoolId, id]`.
- An administrator from School A1 cannot trigger score synchronization for an exam in School A2 (enforced by `UserSchoolAccess` scoping).

### 8.2 Role-Based Access Control (RBAC)
Authorization to trigger CBT score synchronization is restricted to:
1. **The Exam Author (Teacher):**
   - Must hold an active `PRIMARY` teacher assignment for that subject, academic year, class, and class arm.
2. **Authorized School Administrators:**
   - Roles `SCHOOL_ADMIN`, `TENANT_ADMIN`, or `SUPER_ADMIN` with active administrative access to that school.
3. **Principals & Non-Admin Staff:**
   - Principals without school administrative delegations cannot mutate or trigger synchronization (DEF-AUTH-01 enforcement).

---

## 9. Failure Recovery, Error Codes & Operational Visibility

### 9.1 Error Code Registry

| Error Code | HTTP Status | Trigger Condition | Remediation Guidance |
| :--- | :---: | :--- | :--- |
| `EXAM_NOT_CLOSED` | 400 | Attempted sync on exam in `DRAFT`, `PENDING_APPROVAL`, or `PUBLISHED` status. | Close the examination before synchronizing scores. |
| `ASSESSMENT_COMPONENT_NOT_LINKED` | 400 | Exam has no `assessmentComponentId`. | Link an AssessmentComponent in CBT Studio. |
| `ASSESSMENT_COMPONENT_NOT_FOUND` | 404 | Linked component does not exist in this school. | Check Gradebook Configuration. |
| `GRADEBOOK_LOCKED` | 409 | Gradebook is in `SUBMITTED`, `APPROVED`, or `PUBLISHED` status. | Gradebook must be reopened before synchronizing scores. |
| `COMPONENT_SCOPE_MISMATCH` | 422 | Component subject/term/class does not match exam. | Realign component link in CBT Studio. |
| `INVALID_EXAM_TOTAL_MARKS` | 422 | Exam `totalMarks` is 0 or negative. | Correct question marks in CBT Studio. |
| `UNAUTHORIZED_SYNC_REQUEST` | 403 | Caller is neither the primary teacher author nor an admin. | Authorize primary teacher or school admin. |

### 9.2 Operational Logging & Ingestion Summary

Upon successful synchronization, an operational summary is logged and returned:
```json
{
  "success": true,
  "examId": "46c1532c-41af-4136-a019-6f0b913c9fe9",
  "assessmentComponentId": "db016c13-7f21-4c15-905b-4b129286b310",
  "totalEnrolled": 25,
  "scoresIngested": 23,
  "scoresUpdated": 0,
  "unattemptedStudents": 2,
  "failedStudents": 0,
  "syncedAt": "2026-11-02T13:30:00.000Z"
}
```

---

## 10. Auditability & Provenance Transitions

### 10.1 Provenance Lifecycle State Machine

```mermaid
stateDiagram-v2
    [*] --> MANUAL: Teacher enters score manually in Gradebook
    [*] --> CBT: Exam finalized / Ingestion pipeline runs
    
    CBT --> CBT_MANUAL_OVERRIDE: Teacher manually edits CBT score in Gradebook Matrix
    CBT_MANUAL_OVERRIDE --> CBT: Teacher clicks "Re-sync from CBT" (Optional Reset)
    
    MANUAL --> CBT: CBT exam linked & synchronized (Overwrites manual draft)
```

### 10.2 Append-Only Audit Records
1. **`ScoreAuditLog`:**
   - `actorUserId`: User who triggered synchronization (or system actor).
   - `actorRole`: `TEACHER` or `SCHOOL_ADMIN`.
   - `previousScore`: Null (on initial insert) or previous Decimal value.
   - `newScore`: Ingested scaled score.
   - `reason`: `"CBT Examination Sync: [Exam Title] (Attempt [ID])"`.
2. **`CBTAuditLog`:**
   - Action: `EXAM_CLOSED`.
   - Metadata: Records `syncedScoresCount`, `unattemptedCount`, and `timestamp`.

---

## 11. Schema & Migration Decision

### 11.1 Conclusion: 100% Zero-Migration Architecture

**Decision: Step 5G can and will be implemented with ZERO database schema changes and ZERO Prisma migrations.**

### 11.2 Forensic Justification
1. **Relational Links Exist:** `CBTExam.assessmentComponentId` and `AssessmentScore.assessmentComponentId` are fully indexed and constrained.
2. **Enum Values Provisioned:** `ScoreProvenance` in PostgreSQL already contains `'MANUAL'`, `'CBT'`, and `'CBT_MANUAL_OVERRIDE'`.
3. **Audit Structures Ready:** `ScoreAuditLog` and `CBTAuditLog` have flexible metadata and reason fields capable of storing full sync traces.
4. **Zero Migration Risk:** By avoiding database schema mutations, the verified baselines of `schoolos_v2_test` (46 tables, 15 migrations) and `schoolos_v2_dev` (21 tables, 5 migrations) remain 100% protected against schema corruption or drift.

---

## 12. Frontend & User Experience Requirements

### 12.1 CBT Studio (`/dashboard/cbt/exams`)
- **"Close & Sync to Gradebook" Button:** In the exam management header, replacing or complementing the current Close Exam button for published exams.
- **Sync Status Pill:** Displays `Gradebook: Synced (23/25)` with a green checkmark or `Gradebook: Not Linked` if standalone.
- **"Re-sync Gradebook" Action:** Available for closed exams, allowing teachers to safely re-trigger synchronization.

### 12.2 Teacher Gradebook Matrix (`/dashboard/teacher-gradebook`)
- **CBT Provenance Pill:** Cells whose score was ingested from CBT display a subtle purple `CBT` badge next to the numeric value.
- **CBT Manual Override Indicator:** Cells manually edited after CBT ingestion display an amber `CBT (Edited)` badge.
- **API Response Enrichment:** `teacher-gradebook.service.ts` `getMatrix` is updated to include `provenance` in `scoresRecord`:
  ```ts
  scoresRecord[s.assessmentComponentId] = {
    id: s.id,
    score: s.score !== null ? Number(s.score) : null,
    provenance: s.provenance, // EXPOSED IN STEP 5G
    // ...
  };
  ```

---

## 13. Comprehensive Automated Test Strategy

Implementation will require a dedicated test suite: `apps/api/test/cbt-gradebook-integration.e2e.test.js`.

### 13.1 Test Case Matrix

| Suite Group | Test Case ID | Description | Expected Outcome |
| :--- | :--- | :--- | :--- |
| **Functional** | `TC-INT-01` | Successful score ingestion on exam close | Attempt score accurately scaled and persisted in `AssessmentScore` with `provenance = CBT`. |
| | `TC-INT-02` | Zero score ingestion | Candidate scoring 0 receives `score: 0.00`, `isAbsent: false`. |
| | `TC-INT-03` | Perfect score ingestion | Candidate scoring total marks receives exact `component.maxScore`. |
| | `TC-INT-04` | Fractional score & half-up rounding | Score with repeating decimals rounds cleanly with `ROUND_HALF_UP` to 2 places. |
| | `TC-INT-05` | Unattempted candidate handling | Student without attempt remains unentered (`score: null`), `isIncomplete: true`. |
| **Eligibility** | `TC-INT-06` | Missing component rejection | Exam without linked component skips ingestion gracefully with warning. |
| | `TC-INT-07` | Locked Gradebook rejection | Ingestion on `SUBMITTED` gradebook throws `409 GRADEBOOK_LOCKED`. |
| | `TC-INT-08` | Scope mismatch rejection | Component with mismatched subject or class is rejected with `422 COMPONENT_SCOPE_MISMATCH`. |
| **Idempotency** | `TC-INT-09` | Repeated sync execution | Running sync twice produces identical score values, zero duplicate rows, zero duplicate audit logs. |
| | `TC-INT-10` | Score correction re-sync | Updating a CBT attempt score and re-syncing updates `AssessmentScore` and increments version. |
| **Concurrency** | `TC-INT-11` | Simultaneous sync and draft save | Ingestion acquires Class mutex lock; draft save serializes cleanly without deadlock. |
| | `TC-INT-12` | Atomic transaction rollback | Simulated fault during student 24 rolls back all 23 previous score writes completely. |
| **Recalculation**| `TC-INT-13` | Automatic SubjectResult recalculation | `SubjectResult.totalScore`, `letterGrade`, and `remark` update immediately upon ingestion. |
| **Provenance** | `TC-INT-14` | Teacher override marks CBT_MANUAL_OVERRIDE | Editing an ingested CBT score in Gradebook matrix sets `provenance = CBT_MANUAL_OVERRIDE`. |
| **Security** | `TC-INT-15` | Cross-tenant / cross-school rejection | Sync request targeting another school's exam returns `403 Forbidden` / `404 Not Found`. |
| | `TC-INT-16` | Unauthorized user rejection | Non-primary teacher and non-admin callers receive `403 Forbidden`. |

---

## 14. Implementation Plan (Small, Verifiable Stages)

Implementation of Step 5G will be executed in **7 discrete, independently verifiable stages**:

### Stage 1: Core Ingestion Service & Math Engine (Backend Service)
- Create `apps/api/src/modules/cbt/services/cbt-gradebook-integration.service.ts`.
- Implement pure score scaling, clamping, and `ROUND_HALF_UP` logic.
- Unit tests for arithmetic edge cases (0 score, max score, fractional score, zero denominator).

### Stage 2: Transactional Ingestion & ResultsEngine Recalculation (Backend Repository)
- Implement `syncExamScoresToGradebook(examId, actorUserId, actorRole)` in `CBTGradebookIntegrationService`.
- Implement parent Class mutex locking, component validation, and enrollment iteration.
- Integrate with `ResultsEngineService.recalculateSubjectResult(tx)`.
- Write append-only `ScoreAuditLog` records.

### Stage 3: CBT Integration Controller & Manual Re-sync API
- Add `POST /api/v1/cbt/exams/:id/sync-gradebook` endpoint in `cbt-exam.controller.ts`.
- Hook synchronous ingestion trigger into `closeExam` in `cbt-exam.service.ts`.
- Add RBAC guards (`PrimaryTeacherAssignmentGuard`, `AdminAuthorityGuard`).

### Stage 4: Gradebook Matrix CBT Provenance Exposure & Override Handling
- Update `teacher-gradebook.service.ts` `getMatrix` to expose `provenance`.
- Update `saveDraft` in `teacher-gradebook.service.ts` to transition `provenance` from `CBT` to `CBT_MANUAL_OVERRIDE` when a teacher edits an ingested score.

### Stage 5: Comprehensive Automated Integration & Concurrency Test Suites
- Create and execute `apps/api/test/cbt-gradebook-integration.e2e.test.js` covering all 16 test cases in Section 13.
- Run full regression suites (Gradebook 5E + CBT 5F + Concurrency 5B).

### Stage 6: Frontend Integration
- Update CBT Studio (`/dashboard/cbt/exams`) with Sync Status pill, "Close & Sync" action, and "Re-sync" button.
- Update `GradebookScoreMatrix.tsx` with `CBT` and `CBT (Edited)` provenance badges.
- Frontend component tests (`cbt-gradebook.frontend.test.mjs`).

### Stage 7: Manual Browser Acceptance Verification & Final Ledger Seal
- Execute end-to-end browser walkthrough: Author exam -> Sit attempt -> Close & Sync -> Verify Gradebook Matrix -> Edit score -> Verify override badge.
- Reconcile and seal Step 5G in `CURRENT_MASTER_EXECUTION_PLAN.md`.

---

## 15. Implementation Gate & Strict Stop Condition

> [!CAUTION]
> **STOP CONDITION: DESIGN AND PLANNING ONLY.**  
> Implementation of Step 5G is **strictly unauthorized** until the project owner formally reviews and accepts this Design Contract and Implementation Plan.  
> No application files, database migrations, schema definitions, or test files have been altered.
