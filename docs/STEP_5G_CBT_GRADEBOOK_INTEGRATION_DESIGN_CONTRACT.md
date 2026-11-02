# SchoolOS v2 — Step 5G: CBT-to-Gradebook Integration — Authoritative Design Contract

> **DOCUMENT STATUS:** **AUTHORITATIVE DESIGN CONTRACT (REVISED & RECONCILED — IMPLEMENTATION NOT YET AUTHORIZED)**  
> **Target SchoolOS v2 Path:** `C:\Users\gbemi\OneDrive\Desktop\schoolOS-v2` (Active Workspace)  
> **Preceding Baseline:** Branch `main` at commit [`326dd75`](file:///c:/Users/gbemi/OneDrive/Desktop/schoolOS-v2) (`docs(cbt-gradebook): align latest checkpoint to 6d461b9 in master execution plan`)  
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
        SETTLE["Active-Attempt Settlement Protocol<br/>(Sweep Expired / Guard Active)"]
        VALIDATOR["Pre-Ingestion Scoping & Component Validator<br/>(Tenant, School, Cohort, Lock Checks)"]
        OVERRIDE_GUARD["Manual Override Protection Guard<br/>(Preserves CBT_MANUAL_OVERRIDE)"]
        SCALER["Decimal Math & Clamping Engine<br/>ROUND_HALF_UP (2 Decimal Places)"]
        INGEST_TX["Atomic CAS Transaction Boundary<br/>Lock Parent Class -> Upsert AssessmentScore"]
        AUDITOR["ScoreAuditLog Generator<br/>provenance = CBT / CBT_MANUAL_OVERRIDE"]
        RECALC["ResultsEngineService.recalculateSubjectResult(tx)<br/>Weighted Total, Classifications & Version Increments"]

        TRIGGER --> SETTLE
        SETTLE --> VALIDATOR
        VALIDATOR --> OVERRIDE_GUARD
        OVERRIDE_GUARD --> SCALER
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
   - `services/cbt-exam.service.ts`: Authoring, cohort assignment verification, `createDraftExam`, `updateDraftExam`, and `closeExam` (lines 498–543).
   - `services/cbt-attempt.service.ts`: `startAttempt`, `getAttemptSession`, `saveAnswer` (lines 270–340), `submitAttempt` (lines 343–423), `getAttemptResult`, and internal `gradeAttempt` (lines 486–571).
   - `services/cbt-approval.service.ts`: Workflow submission, administrative review, anti-self-approval checks, and pre-submission component binding validation.
   - `services/cbt-publication.service.ts`: `publishExam`, policy enforcement, and component maxScore equivalence check.
   - `repositories/cbt.repository.ts`: Attempt lookups, CAS finalization (`finalizeAttemptCAS`, lines 1221–1269), `closeExam` transaction (lines 944–1025), and student enrollment resolution (`findActiveEnrollment`, lines 1048–1061).

3. **Gradebook Backend Implementation (`apps/api/src/modules/gradebook-config/`, `teacher-gradebook/`, `gradebook-workflow/`):**
   - `gradebook-config/services/results-engine.service.ts`: Pure `computeSubjectTotal` (lines 60–246) and transactional `recalculateSubjectResult` (lines 282–465).
   - `gradebook-config/services/assessment-component.service.ts`: Component CRUD and cohort weight validation.
   - `teacher-gradebook/services/teacher-gradebook.service.ts`: `getMatrix` (lines 136–225), `saveDraft` (lines 257–688 with parent class mutex locking, submission lock checks, score validation, and audit logging), and `submitGradebook`.
   - `teacher-gradebook/repositories/teacher-gradebook.repository.ts`: Student enrollment queries, class mutex locking (`SELECT 1 FROM acd_classes WHERE id = $1 FOR UPDATE`), and score persistence.
   - `gradebook-workflow/services/gradebook-workflow.service.ts`: Submission, administrative approval, rejection, and reopening.

4. **Frontend UI Implementations (`apps/web/src/`):**
   - `components/gradebook/GradebookScoreMatrix.tsx`: Teacher gradebook score matrix with autosave, concurrency collision modal, and student score rows.
   - `app/dashboard/teacher-assignments/page.tsx`: Teacher assignments portal embedding `GradebookScoreMatrix` modal via `open-gradebook-btn`.
   - `app/dashboard/cbt/exams/page.tsx`: Teacher CBT Studio with component linking dropdown and publish controls.
   - `app/dashboard/cbt/approvals/page.tsx`: Administrative CBT approval queue.
   - `app/cbt/runner/[attemptId]/page.tsx`: Student CBT exam sitting runner.

---

### 2.2 Forensic Analysis of the Active-Attempt Exam-Closure Gap

Inspection of `apps/api/src/modules/cbt/repositories/cbt.repository.ts` (lines 966–1006) reveals a critical lifecycle finding:
```ts
const updated = await tx.cBTExam.update({
  where: { id: examId },
  data: {
    status: CBTExamStatus.CLOSED,
    version: { increment: 1 },
  },
});
```
**The existing `closeExam` implementation updates the parent `CBTExam` row only.** It does **not** query or update child `CBTAttempt` records.
Consequently:
- Changing the parent exam status to `CLOSED` does **not** automatically finalize child attempts.
- If a candidate started an attempt and closed their browser or lost internet connectivity, their attempt record remains in `status: 'IN_PROGRESS'`.
- In `cbt-attempt.service.ts`, `saveAnswer` and `submitAttempt` check `attempt.status !== IN_PROGRESS` and `serverNow >= attempt.deadline`, but do **not** check whether `attempt.exam.status === CLOSED`.

**Architectural Consequence for Step 5G:**
If an administrator closes an examination while attempts remain `IN_PROGRESS`, an ingestion pipeline that reads only `SUBMITTED` or `TIMED_OUT` attempts would **silently omit** those students from Gradebook scoring. Step 5G must formally define and implement the **Active-Attempt Settlement Protocol** prior to ingestion.

---

## 3. Authoritative Business Workflow & Ingestion Triggers

### 3.1 Trigger Options & Trade-Off Analysis

| Model | Mechanics | Evaluation & Trade-offs | Recommendation |
| :--- | :--- | :--- | :--- |
| **Option A: Real-Time Ingestion on Submit** | When candidate calls `submitAttempt`, API immediately writes to `AssessmentScore` and recalculates `SubjectResult`. | **High Risk:** 40 students submitting in a 5-minute rush compete for Class row locks and `SubjectResult` locks, causing transaction timeouts. Incomplete class cohorts appear in Gradebook. If an exam question has an error and is cancelled mid-exam, partial Gradebook scores require complex rollbacks. | **REJECTED** |
| **Option B: Pure Asynchronous Polling Cron** | Background daemon queries closed exams and ingests attempts periodically. | **High Complexity:** Introduces eventual consistency lag and requires external queue infrastructure (e.g. BullMQ/Redis) not in the lean V2 stack. Teachers cannot immediately view results upon exam closure. | **REJECTED** |
| **Option C: Exam Finalization on Close with On-Demand Re-Sync** | Scores are ingested synchronously when the exam transitions to `CLOSED` (`closeExam`). Additionally, an explicit, idempotent `POST /api/v1/cbt/exams/:id/sync-gradebook` endpoint is provided for authorized teachers and admins. | **Zero In-Flight Contention:** All attempts are settled before ingestion starts.<br/>**Cohort Completeness:** Full class cohort evaluated deterministically.<br/>**100% Idempotent & Recoverable:** Re-running safely updates modified scores only.<br/>**Lean Architecture:** Runs synchronously in PostgreSQL transactions without external queues. | **RECOMMENDED & SEALED** |

---

### 3.2 Active-Attempt Settlement & Safe Examination Closure Protocol

To prevent eligible candidates from being omitted or abandoned in an indefinite state when an exam is closed, `closeExam` and `syncExamScoresToGradebook` enforce the following explicit lifecycle settlement rules across all 5 candidate categories:

```mermaid
flowchart TD
    START([Initiate closeExam / syncGradebook]) --> QUERY[Query All Enrolled Students & CBT Attempts]
    
    QUERY --> CAT1{Attempt Status?}
    
    CAT1 -- "SUBMITTED" --> S1[Category 1: Already Sealed & Graded<br/>Proceed Directly to Score Scaling]
    CAT1 -- "TIMED_OUT" --> S2[Category 2: Already Finalized at Deadline<br/>Proceed Directly to Score Scaling]
    CAT1 -- "CANCELLED" --> S3[Category 3: Malpractice / Admin Void<br/>Strictly Ineligible for Ingestion]
    CAT1 -- "NONE (No Attempt)" --> S4[Category 4: Unattempted Candidate<br/>Score = NULL, isIncomplete = true<br/>No Automated Penalty]
    
    CAT1 -- "IN_PROGRESS" --> CAT2{Deadline Passed?<br/>serverNow >= deadline}
    
    CAT2 -- Yes --> S5[Category 5A: Expired In-Progress<br/>Atomic Transactional Sweep:<br/>Transition to TIMED_OUT<br/>Auto-Grade Saved Responses<br/>Proceed to Score Scaling]
    
    CAT2 -- No --> CAT3{forceClose === true?<br/>Admin Authority Required}
    CAT3 -- No --> ERR[Category 5B: Unexpired Active Attempt<br/>REJECT with 409 ACTIVE_ATTEMPTS_RUNNING<br/>Protect Candidate Sitting]
    CAT3 -- Yes --> S6[Category 5C: Forced Admin Cutoff<br/>Transition to TIMED_OUT at serverNow<br/>Auto-Grade Saved Responses<br/>Log Mandatory Audit Reason<br/>Proceed to Score Scaling]
    
    S1 --> INGEST([Proceed to AssessmentScore Ingestion])
    S2 --> INGEST
    S5 --> INGEST
    S6 --> INGEST
```

#### Detailed Categorical Specifications

1. **Category 1: `SUBMITTED` Attempts:**
   - The candidate finished within their deadline and successfully invoked `submitAttempt`.
   - The attempt is sealed and auto-graded (`awardedScore` persisted on all answers, `totalScore` computed).
   - Ingestion scales `totalScore` to the component `maxScore` and upserts `AssessmentScore`.

2. **Category 2: `TIMED_OUT` Attempts:**
   - The candidate's timer expired while sitting or autosaving.
   - The attempt is sealed and auto-graded up to the deadline.
   - Ingestion scales `totalScore` and upserts `AssessmentScore`.

3. **Category 3: `IN_PROGRESS` Attempts (Active-Attempt Settlement Protocol):**
   - **Case 3A: Expired In-Progress (`serverNow >= attempt.deadline`):**
     If candidate's timer expired while offline or disconnected, the closure transaction executes an **automatic transactional sweep**:
     - Transitions attempt status to `TIMED_OUT` with `submittedAt = attempt.deadline`.
     - Invokes `gradeAttempt(attempt)` against authoritative `publishedPayload`.
     - Updates all `CBTAttemptAnswer` rows (`awardedScore`, `isCorrect`).
     - Logs `CBTAuditLog` with action `EXAM_CLOSED` (reason: `"Automatic timeout sweep during exam closure"`).
     - The attempt is now settled and proceeds immediately to Gradebook score scaling in the same transaction.
   - **Case 3B: Unexpired In-Progress (`serverNow < attempt.deadline`):**
     - **Default Safe Closure Policy (Candidate Protection):** The closure request is **REJECTED** with HTTP `409 Conflict: ACTIVE_ATTEMPTS_RUNNING`:
       ```json
       {
         "statusCode": 409,
         "error": "Conflict",
         "code": "ACTIVE_ATTEMPTS_RUNNING",
         "message": "Cannot close examination: 2 candidate(s) currently have active sittings with remaining time. Closure cannot proceed until student deadlines expire or attempts are finalized.",
         "activeAttemptsCount": 2,
         "latestDeadline": "2026-11-02T14:15:00.000Z"
       }
       ```
     - **Administrative Force-Close Option (`forceClose: true`):** If an administrator must terminate the exam prematurely for institutional reasons (e.g. emergency or scheduled period cutoff), an authorized administrator (`SCHOOL_ADMIN`, `TENANT_ADMIN`) may pass `forceClose: true` with a mandatory `reason`. This immediately transitions all unexpired in-progress attempts to `TIMED_OUT`, grades answers autosaved up to that second, logs an audit entry, and ingests the scores.

4. **Category 4: Candidates Who Never Started an Attempt:**
   - Enrolled cohort students with zero `CBTAttempt` records.
   - Handled via Gradebook integrity policy: `AssessmentScore` is recorded as **unentered (`score: null`, `isAbsent: false`, `isExempt: false`)**, leaving `SubjectResult.isIncomplete = true`.
   - **Zero Automated Penalty Guarantee:** The system **never fabricates a zero score or absence automatically**. The teacher retains full discretion in the Gradebook matrix to mark the candidate absent (`isAbsent: true`, contributing 0.00) or exempt (`isExempt: true`).

5. **Category 5: `CANCELLED` Attempts:**
   - Attempts cancelled by an administrator (e.g. for exam malpractice).
   - Ineligible for score ingestion.
   - If an attempt is cancelled **after** initial ingestion, see Section 10 for safe cancellation rules.

---

## 4. Assessment Component Integrity & Scoping Rules

Pre-ingestion validation enforces eight strict invariants:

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
   - Associated `GradebookSubmission.status` must be `DRAFT` or `REJECTED`. If `SUBMITTED`, `APPROVED`, or `PUBLISHED`, score mutation is strictly blocked.

---

## 5. Score Scaling, Precision & Clamping

### 5.1 Authoritative Mathematical Formula

The score ingested into `AssessmentScore.score` is calculated as:

$$\text{Ingested Score} = \left( \frac{S_{\text{CBT}}}{M_{\text{CBT}}} \right) \times M_{\text{comp}}$$

Where:
- $S_{\text{CBT}}$ = Candidate's total score achieved on the CBT attempt (`CBTAttempt.totalScore`).
- $M_{\text{CBT}}$ = Total marks configured on the examination (`CBTExam.totalMarks`).
- $M_{\text{comp}}$ = Maximum score configured on the linked Gradebook component (`AssessmentComponent.maxScore`).

### 5.2 Equivalence Baseline & Scaling Generalization
Under the baseline publishing invariants verified in Step 5F (`cbt-publication.service.ts` line 132):
$$M_{\text{CBT}} = M_{\text{comp}} \quad (\text{tolerance: } \pm 0.01)$$

Therefore, in standard operation, the scaling factor $(M_{\text{comp}} / M_{\text{CBT}}) = 1.0000$, and $\text{Ingested Score} = S_{\text{CBT}}$.

However, the mathematical scaling engine **must still evaluate the full formula** to support:
1. Floating-point or decimal conversions between differing point scales.
2. Future multi-part or weighted component links.
3. Strict arithmetic validation.

### 5.3 Edge Cases, Clamping, and Rounding Rules

1. **Zero Denominator Guard:**
   - If $M_{\text{CBT}} \le 0$, calculation halts with `INVALID_EXAM_TOTAL_MARKS`.
2. **Zero Score Handling:**
   - If $S_{\text{CBT}} = 0$, ingested score is strictly `0.00` (Decimal).
3. **Maximum Score Handling:**
   - If $S_{\text{CBT}} = M_{\text{CBT}}$, ingested score equals exact $M_{\text{comp}}$.
4. **Range Clamping:**
   - Score is clamped to $[0.00, M_{\text{comp}}]$:
     $$\text{Clamped Score} = \max\left(0, \min\left(\text{Ingested Score}, M_{\text{comp}}\right)\right)$$
5. **Canonical Rounding Utility:**
   - Rounding must use **`Prisma.Decimal.ROUND_HALF_UP` to two decimal places**, matching `ResultsEngineService`.

---

## 6. Idempotency, Concurrency & Transaction Integrity

### 6.1 Authoritative Relational Keys & Uniqueness Constraints

| Entity | Composite Unique Constraint | Enforcement Guarantee |
| :--- | :--- | :--- |
| **`CBTExam`** | `@@unique([tenantId, schoolId, assessmentComponentId])` | Exactly one CBT exam can link to a component. |
| **`CBTAttempt`** | `@@unique([examId, studentId])` | Exactly one attempt per candidate per exam. |
| **`SubjectResult`** | `@@unique([tenantId, schoolId, academicYearId, termId, enrollmentId, subjectId])` | Exactly one term subject result per student enrollment. |
| **`AssessmentScore`** | `@@unique([tenantId, schoolId, subjectResultId, assessmentComponentId])` | Exactly one score per component per student result. |

### 6.2 Transaction Boundaries & Mutual Exclusion

Ingestion operations execute within a strict **PostgreSQL database transaction** (`db.$transaction`):
1. **Parent Class Mutex Lock:** `SELECT 1 FROM acd_classes WHERE id = $classId FOR UPDATE`. Serializes CBT sync with concurrent teacher draft edits (`saveDraft`).
2. **Gradebook Lock Verification:** Verifies `GradebookSubmission.status` under lock.
3. **Batch Student Iteration:**
   - Upsert `SubjectResult` and `AssessmentScore`.
   - Log `ScoreAuditLog`.
   - Invoke `ResultsEngineService.recalculateSubjectResult(tx)`.
4. **Audit & Commit:** Increment `CBTExam.version`, record `CBTAuditLog`.

---

## 7. Gradebook Recalculation Engine Integration

- **Single Engine Invariant:** Step 5G introduces **zero competing calculation engines**.
- **Transactional Invocation:** `ResultsEngineService.recalculateSubjectResult(tx, { tenantId, schoolId, subjectResultId })` is called directly on the active transaction client `tx` for each student.
- **Immediate Consistency:** Student weighted totals, letter grades, and remarks are updated synchronously upon score ingestion.

---

## 8. Multi-Tenant Security, Scoping & RBAC

- **Tenant Scoping:** All queries enforce compound keys `[tenantId, schoolId, ...]`. Cross-school leakage is blocked at the database layer.
- **Role Permissions:** Ingestion trigger is restricted to:
  - **Exam Author (Teacher):** Must hold an active `PRIMARY` teacher assignment for the subject, academic year, class, and arm.
  - **School Administrators:** Roles `SCHOOL_ADMIN`, `TENANT_ADMIN`, `SUPER_ADMIN` with active `UserSchoolAccess`.
  - **Principal Scoping:** Principals without school administrative delegations are rejected (`DEF-AUTH-01`).

---

## 9. Failure Recovery, Error Codes & Operational Visibility

| Error Code | HTTP Status | Condition | Action |
| :--- | :---: | :--- | :--- |
| `ACTIVE_ATTEMPTS_RUNNING` | 409 | Attempts are currently in progress with unexpired deadlines. | Wait for timer expiration or pass `forceClose: true`. |
| `EXAM_NOT_CLOSED` | 400 | Exam is not in `CLOSED` status. | Close exam before synchronizing. |
| `ASSESSMENT_COMPONENT_NOT_LINKED` | 400 | Exam has no `assessmentComponentId`. | Link component in CBT Studio. |
| `ASSESSMENT_COMPONENT_NOT_FOUND` | 404 | Component does not exist. | Verify Gradebook configuration. |
| `GRADEBOOK_LOCKED` | 409 | Gradebook is `SUBMITTED`, `APPROVED`, or `PUBLISHED`. | Reopen gradebook before sync. |
| `COMPONENT_SCOPE_MISMATCH` | 422 | Component subject/class does not match exam. | Realign component in CBT Studio. |
| `INVALID_EXAM_TOTAL_MARKS` | 422 | Exam `totalMarks` $\le 0$. | Correct question points in Studio. |
| `UNAUTHORIZED_SYNC_REQUEST` | 403 | Caller is neither primary teacher nor admin. | Verify assignment / role access. |

---

## 10. Manual Score Override Protection & Safe Cancellation Protocol

### 10.1 Provenance State Machine & Immutability Rules

```mermaid
stateDiagram-v2
    [*] --> MANUAL: Teacher enters score manually in Gradebook
    [*] --> CBT: Exam finalized / Ingestion pipeline runs
    
    CBT --> CBT_MANUAL_OVERRIDE: Teacher manually edits CBT score in Gradebook Matrix
    
    CBT_MANUAL_OVERRIDE --> CBT_MANUAL_OVERRIDE: Subsequent CBT re-sync runs (PRESERVED BY DEFAULT)
    CBT_MANUAL_OVERRIDE --> CBT: Explicit Authorized Force-Sync (overwriteManualOverrides: true)
    
    MANUAL --> CBT: CBT exam linked & synchronized (Overwrites unlinked manual draft)
```

### 10.2 Re-Synchronization Behavioral Invariants

1. **Protection of Manual Overrides:**
   - When a re-sync executes, any `AssessmentScore` with `provenance === 'CBT_MANUAL_OVERRIDE'` is **preserved intact by default**.
   - The sync engine skips mutating the score, increments zero versions on that record, and records the student in the response summary under `skippedOverrides`.
2. **Explicit Authorized Overwrite Process:**
   - A manual override may only be replaced if the caller explicitly supplies `overwriteManualOverrides: true` and a mandatory `reason`.
   - Requires `SCHOOL_ADMIN` authority or the primary teacher who made the override.
   - Logs `ScoreAuditLog` with `previousScore` (the manual override), `newScore` (the newly scaled CBT score), and `reason: "Explicit CBT re-sync overwrite of manual override: " + reason`.
3. **Safe Cancellation of Ingested Attempts:**
   - If an attempt is cancelled after scores have been ingested:
     - **Case A (`provenance === CBT`):** Score is cleared (`score: null`, `isAbsent: false`), returning the student to unentered status, and logging `ScoreAuditLog` (`"CBT attempt cancelled by administrator"`).
     - **Case B (`provenance === CBT_MANUAL_OVERRIDE`):** **DO NOT ERASE.** The teacher explicitly assigned this score in the Gradebook. The score remains untouched; the cancellation is noted in the audit log.
4. **Gradebook Lock State Protection:**
   - If the Gradebook is in `SUBMITTED`, `APPROVED`, or `PUBLISHED` status:
     - Any re-sync or attempt cancellation attempting to alter Gradebook scores is **BLOCKED** with `409 Conflict: GRADEBOOK_LOCKED`.
     - An authorized administrator must formally reopen the Gradebook before any CBT adjustments or cancellations can mutate academic records.

---

## 11. Forensic Verification of Paper-Examination & Manual Score-Entry Workflow

### 11.1 Forensic Code Inspection & Verification Evidence

An architectural review of the existing Step 5E implementation confirms that **SchoolOS v2 already fully supports paper examinations and manual score entry without requiring a CBT exam**:

1. **Teacher Score Entry UI:**
   - Mounted via `GradebookScoreMatrix` inside `apps/web/src/app/dashboard/teacher-assignments/page.tsx` (lines 1870–1885).
   - Teachers click "Gradebook" (`id="open-gradebook-btn-${a.id}"`) on any active teaching assignment to open the score matrix.
2. **Backend API Endpoints:**
   - `GET /api/v1/academics/teacher-gradebook/matrix`: Retrieves enrolled students, active components, and current scores.
   - `POST /api/v1/academics/teacher-gradebook/save-draft`: Validates ranges $[0, \text{maxScore}]$, checks absent/exempt consistency, acquires parent Class mutex lock (`SELECT 1 FROM acd_classes WHERE id = $1 FOR UPDATE`), checks submission locks, upserts `AssessmentScore` with `provenance: MANUAL`, records `ScoreAuditLog`, and calls `ResultsEngineService.recalculateSubjectResult(tx)`.
   - `POST /api/v1/academics/teacher-gradebook/submit`: Enforces completeness and transitions `GradebookSubmission` to `SUBMITTED`.
3. **Ordinary Paper Examination Support:**
   - Any component configured in `AssessmentComponent` (e.g. "Written Exam", "Midterm Test", "Paper Exam", "Practical") is populated directly and manually by teachers.
   - Fully independent of CBT: `CBTExam` is completely optional.
   - Verified by 22/22 automated E2E tests in `apps/api/test/teacher-gradebook.e2e.test.js` and 6/6 frontend unit tests in `apps/web/test/teacher-gradebook.frontend.test.mjs`.

### 11.2 Usability Enhancement Registered on Roadmap
While the core scoring engine and UI modal are 100% complete, a dedicated top-level route `/dashboard/teacher-gradebook` (in addition to the current modal in `/dashboard/teacher-assignments`) is registered on the roadmap under **Post-5G Gradebook Usability Completion** as an ergonomic enhancement.

---

## 12. Downstream Milestone: School-Branded Results & Individualized Performance Comments

### 12.1 School-Specific Report Card Branding
- **Tenant & School Scoping:** Every school within a tenant must have its own isolated branding configuration (`acd_school_report_branding`). One school's branding never affects another.
- **Visual Assets & Metadata:** Configurable school logo URL, primary/secondary school colors, official school name, postal address, motto, institutional accreditation badges, and digital signature/stamp placeholders for Principal and Form Teacher.
- **Authoritative Data Source:** Generated strictly from published Gradebook results (`SubjectResult`, `AssessmentScore`, `GradingScale`, `classRank`, `armRank`).
- **Output Formats:** High-fidelity print stylesheet (`@media print`) and downloadable PDF document formats.
- **Configurable Layouts:** Layout options (e.g., standard Nigerian Secondary termly format, continuous assessment breakdown table, attendance ledger summary) without altering underlying calculation formulas.

### 12.2 Individualized Student Performance Comments
- **Evidence-Grounded Insights:** Remarks must reflect the student's actual performance evidence (e.g. highest-scoring subjects, subjects below pass mark, term-over-term improvement, ranking position).
- **Anti-Boilerplate Standard:** Strictly prohibits identical copy-pasted comments across an entire class.
- **Zero Invention Standard:** If insufficient academic evidence exists, the system states strictly factual remarks; it never invents performance claims.
- **Teacher/Admin Review & Editing:** Authorized teachers and administrators may review, edit, or customize generated comments in the UI.
- **Audit History:** Edits to remarks must record `previousRemark`, `newRemark`, `actorUserId`, and timestamp.
- **Relational Binding:** Scoped strictly to student enrollment, academic session, term, and school.

---

## 13. Schema & Migration Decision

### 13.1 Conclusion: 100% Zero-Migration Architecture

**Decision: Step 5G can and will be implemented with ZERO database schema changes and ZERO Prisma migrations.**

- Relational links and indexes already exist in `schema.prisma`.
- PostgreSQL enum `ScoreProvenance` already contains `'MANUAL'`, `'CBT'`, and `'CBT_MANUAL_OVERRIDE'`.
- Audit logs and reason fields already accommodate full sync traces.
- `schoolos_v2_test` (46 tables, 15 migrations) and `schoolos_v2_dev` (21 tables, 5 migrations) remain 100% protected against schema drift.

---

## 14. Comprehensive Automated Test Strategy

Dedicated test suite to be created during implementation: `apps/api/test/cbt-gradebook-integration.e2e.test.js` (18 test cases):
- **Active-Attempt Settlement (2 tests):** Automatic settlement of expired in-progress attempts on closure; rejection of closure when active unexpired attempts exist (`409 ACTIVE_ATTEMPTS_RUNNING`).
- **Functional Ingestion (5 tests):** Score scaling, zero score (0.00), perfect score, fractional half-up rounding, unattempted candidate handling (`score: null`).
- **Eligibility & Locks (3 tests):** Missing component, locked gradebook rejection (`409 GRADEBOOK_LOCKED`), scope mismatch (`422 COMPONENT_SCOPE_MISMATCH`).
- **Idempotency & Concurrency (4 tests):** Repeated sync execution (zero duplicates), score correction re-sync, simultaneous sync and draft save (Class mutex serialization), atomic transaction rollback on simulated fault.
- **Override Protection & Cancellation (2 tests):** Re-sync preserves `CBT_MANUAL_OVERRIDE`; attempt cancellation preserves manual override while resetting non-overridden scores.
- **Recalculation & Security (2 tests):** Automatic `SubjectResult` recalculation; cross-tenant/school sync rejection.

---

## 15. Implementation Plan (7 Small, Verifiable Stages)

- **Stage 1: Core Ingestion Service & Math Engine:** Create `CBTGradebookIntegrationService`, implement pure scaling, clamping, and `ROUND_HALF_UP` math with unit tests.
- **Stage 2: Active-Attempt Settlement & Transactional Ingestion:** Implement expired attempt sweep, parent Class mutex locking, component validation, cohort enrollment iteration, `AssessmentScore` upsert, and `ResultsEngineService.recalculateSubjectResult(tx)`.
- **Stage 3: CBT Integration Controller & Manual Re-sync API:** Add `POST /api/v1/cbt/exams/:id/sync-gradebook` endpoint and hook trigger into `closeExam`.
- **Stage 4: Gradebook Matrix CBT Provenance Exposure & Override Handling:** Expose `provenance` in `getMatrix` and transition `CBT` to `CBT_MANUAL_OVERRIDE` in `saveDraft`.
- **Stage 5: Comprehensive Automated Integration & Concurrency Test Suites:** Execute 18-test E2E suite and run full regression suites (Gradebook 5E + CBT 5F + Concurrency 5B).
- **Stage 6: Frontend Integration:** Add Sync Status pill and buttons to CBT Studio; add `CBT` and `CBT (Edited)` badges to `GradebookScoreMatrix.tsx`.
- **Stage 7: Manual Browser Acceptance Verification & Final Ledger Seal:** End-to-end browser walkthrough and final plan seal.

---

## 16. Implementation Gate & Strict Stop Condition

> [!CAUTION]
> **STOP CONDITION: DESIGN AND PLANNING ONLY.**  
> Implementation of Step 5G is **strictly unauthorized** until the project owner formally reviews and accepts this Design Contract and Implementation Plan.  
> No application files, database migrations, schema definitions, or test files have been altered.
