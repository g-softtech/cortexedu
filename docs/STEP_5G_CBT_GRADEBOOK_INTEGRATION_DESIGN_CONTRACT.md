# SchoolOS v2 — Step 5G: CBT-to-Gradebook Integration — Authoritative Design Contract

> **DOCUMENT STATUS:** **AUTHORITATIVE DESIGN CONTRACT (REVISED & RECONCILED — IMPLEMENTATION NOT YET AUTHORIZED)**  
> **Target SchoolOS v2 Path:** `C:\Users\gbemi\OneDrive\Desktop\schoolOS-v2` (Active Workspace)  
> **Preceding Baseline:** Branch `main` at commit [`4495250`](file:///c:/Users/gbemi/OneDrive/Desktop/schoolOS-v2) (`docs(cbt-gradebook): align latest checkpoint to fdf99f9 in master execution plan`)  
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
        TRIGGER["Two-Phase Decoupled Ingestion Pipeline"]
        SETTLE["Phase 1: Safe Exam Closure & Attempt Settlement<br/>(Sweeps Expired Attempts, Protects Active)"]
        INGEST_TX["Phase 2: Gradebook Score Ingestion Pipeline<br/>(Lock Parent Class -> Upsert AssessmentScore)"]
        OVERRIDE_GUARD["Manual Override Protection Guard<br/>(Preserves CBT_MANUAL_OVERRIDE)"]
        SCALER["Decimal Math & Clamping Engine<br/>ROUND_HALF_UP (2 Decimal Places)"]
        AUDITOR["ScoreAuditLog Generator<br/>provenance = CBT (Immutable)"]
        RECALC["ResultsEngineService.recalculateSubjectResult(tx)<br/>Weighted Total, Classifications & Version Increments"]

        TRIGGER --> SETTLE
        SETTLE --> INGEST_TX
        INGEST_TX --> OVERRIDE_GUARD
        OVERRIDE_GUARD --> SCALER
        SCALER --> AUDITOR
        AUDITOR --> RECALC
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
   - `AssessmentScore` (lines 1226–1255): `score` is nullable (`Decimal?`), `provenance` is enum `ScoreProvenance`.
   - `GradebookSubmission` (lines 1257–1302)
   - `ScoreAuditLog` (lines 1304–1336)
   - `CBTExam` (lines 1405–1466)
   - `CBTAttempt` (lines 1502–1531)
   - `CBTAttemptAnswer` (lines 1533–1550)
   - `CBTSchoolConfig` (lines 1556–1573)
   - `CBTAuditLog` (lines 1575–1601)
   - `ScoreProvenance` enum (lines 120–124): values `MANUAL`, `CBT`, `CBT_MANUAL_OVERRIDE`.
   - `StudentEnrollment` (lines 743–779)

2. **CBT Backend Implementation (`apps/api/src/modules/cbt/`):**
   - `services/cbt-exam.service.ts`: `authorizeUser` (lines 41–110), `createDraftExam`, `updateDraftExam`, and `closeExam` (lines 498–543).
   - `services/cbt-attempt.service.ts`: `startAttempt`, `getAttemptSession`, `saveAnswer` (lines 270–340), `submitAttempt` (lines 343–423), `getAttemptResult`, and internal `gradeAttempt` (lines 486–571).
   - `services/cbt-approval.service.ts`: Workflow submission, administrative review, anti-self-approval checks, and pre-submission component binding validation.
   - `services/cbt-publication.service.ts`: `publishExam`, policy enforcement, and component maxScore equivalence check.
   - `repositories/cbt.repository.ts`: Attempt lookups, CAS finalization (`finalizeAttemptCAS`, lines 1221–1269), `closeExam` transaction (lines 944–1025), and student enrollment resolution (`findActiveEnrollment`, lines 1048–1061).

3. **Gradebook Backend Implementation (`apps/api/src/modules/gradebook-config/`, `teacher-gradebook/`, `gradebook-workflow/`):**
   - `gradebook-config/services/gradebook-auth.service.ts`: `authorizeAdminAccess` (lines 19–85) vs `authorizeReadAccess` (lines 87–155).
   - `gradebook-config/services/results-engine.service.ts`: Pure `computeSubjectTotal` (lines 60–246) and transactional `recalculateSubjectResult` (lines 282–465).
   - `gradebook-config/services/assessment-component.service.ts`: Component CRUD and cohort weight validation.
   - `teacher-gradebook/services/teacher-gradebook.service.ts`: `authorizeTeacherAccess` (lines 46–130), `getMatrix` (lines 136–225), `saveDraft` (lines 257–688 with parent class mutex locking, submission lock checks, score validation, and audit logging), and `submitGradebook`.
   - `teacher-gradebook/repositories/teacher-gradebook.repository.ts`: Student enrollment queries, class mutex locking (`SELECT 1 FROM acd_classes WHERE id = $1 FOR UPDATE`), and score persistence.
   - `gradebook-workflow/services/gradebook-workflow.service.ts`: Submission, administrative approval, rejection, and reopening.

4. **Frontend UI Implementations (`apps/web/src/`):**
   - `components/gradebook/GradebookScoreMatrix.tsx`: Teacher gradebook score matrix with autosave, concurrency collision modal, and student score rows.
   - `app/dashboard/teacher-assignments/page.tsx`: Teacher assignments portal embedding `GradebookScoreMatrix` modal via `open-gradebook-btn` (lines 1125–1148, 1754–1890).
   - `app/dashboard/cbt/exams/page.tsx`: Teacher CBT Studio with component linking dropdown and publish controls.
   - `app/dashboard/cbt/approvals/page.tsx`: Administrative CBT approval queue.
   - `app/cbt/runner/[attemptId]/page.tsx`: Student CBT exam sitting runner.

---

### 2.2 Forensic Inspection of `gradeAttempt()` and Finalization Mechanics

A detailed analysis of `gradeAttempt()` in `apps/api/src/modules/cbt/services/cbt-attempt.service.ts` (lines 486–571) establishes:
1. **Pure In-Memory Synchronous Evaluation:**
   - `gradeAttempt(attempt)` does **not** call Prisma or perform any database operations.
   - It does **not** start a database transaction and does **not** require a transaction client.
   - It reads the immutable `publishedPayload.questions` array, extracts answer payloads from `attempt.answers`, evaluates scoring rules (all-or-nothing for multiple-choice, binary for single-choice/true-false), computes decimal points and percentage via `Decimal.js`, and returns `{ totalScore, percentage, isPassed, questionScores }`.
2. **Deterministic & Safe to Invoke Repeatedly:**
   - Because `gradeAttempt()` is a pure calculation function, calling it multiple times produces identical output with zero side effects and zero duplicate audit logs.
3. **Database Mutation Isolation:**
   - All persistence is performed exclusively by `cbt.repository.ts` `finalizeAttemptCAS(params)` (lines 1221–1269), which executes an atomic row-level update with a compare-and-swap predicate:
     ```sql
     UPDATE "acd_cbt_attempts"
     SET "status" = ${params.targetStatus}::"CBTAttemptStatus",
         "submittedAt" = ${params.submittedAt},
         "totalScore" = ${params.totalScore},
         "percentage" = ${params.percentage},
         "isPassed" = ${params.isPassed}
     WHERE "id" = ${params.attemptId}
       AND "status" = 'IN_PROGRESS'::"CBTAttemptStatus"
     ```
   - This CAS predicate guarantees that if a student concurrently submits at the exact moment the closure sweep runs, PostgreSQL row-level locking guarantees that **exactly one operation wins**:
     - If the student's submission wins, the attempt is recorded as `SUBMITTED` with student answers.
     - If the closure sweep wins, the attempt transitions to `TIMED_OUT` with whatever answers were autosaved.
     - In both cases, the attempt is sealed deterministically.

### 2.3 Closed-Examination Enforcement & Atomic Concurrency Protection across Student Operations

#### Forensic Code Analysis of Existing Student Mutation Endpoints
Inspection of `apps/api/src/modules/cbt/services/cbt-attempt.service.ts` and `apps/api/src/modules/cbt/repositories/cbt.repository.ts` reveals a critical security and concurrency vulnerability in the baseline implementation:
1. **`saveAnswer` Gap (`cbt-attempt.service.ts` lines 266–338):**
   - The method checks `attempt.status !== IN_PROGRESS` (line 281) and evaluates `serverNow >= attempt.deadline` (line 290).
   - **Vulnerability:** It **never checks `attempt.exam.status`**. If an administrator closes or force-closes an examination, but an individual attempt remains in an `IN_PROGRESS` state (or is unexpired), `saveAnswer` continues to process and validate answer submissions.
   - In `cbt.repository.ts` `saveAnswerCAS` (lines 1188–1197), the raw SQL predicate only checks:
     ```sql
     WHERE "attemptId" = ${params.attemptId}
       AND "questionId" = ${params.questionId}
       AND "version" = ${params.expectedVersion}
       AND (SELECT "status" FROM "acd_cbt_attempts" WHERE "id" = ${params.attemptId}) = 'IN_PROGRESS'::"CBTAttemptStatus"
     ```
     The SQL predicate does **not** join or verify `acd_cbt_exams.status = 'PUBLISHED'`.
2. **`submitAttempt` Gap (`cbt-attempt.service.ts` lines 343–423):**
   - The method checks idempotency (`SUBMITTED` / `TIMED_OUT`) and `CANCELLED` status.
   - **Vulnerability:** It **never checks `attempt.exam.status`**. If an unfinalized attempt arrives after the exam is closed, `submitAttempt` proceeds to grade and execute `finalizeAttemptCAS`, which also omits checking `acd_cbt_exams.status = 'PUBLISHED'`.

#### Dual-Layer Enforcement Architecture for Closed Examinations
Step 5G mandates a **Dual-Layer Invariant Defense** (Application Pre-Flight Guard + Atomic Database CAS Predicate) across all candidate mutation operations:

```
Candidate Action (saveAnswer / submitAttempt)
       │
       ▼
[Layer 1: Application-Level Invariant Pre-Check]
   - attempt.exam.status === PUBLISHED (Must be strictly PUBLISHED)
   - If exam.status === CLOSED: Immediate Rejection
       * saveAnswer: 409 Conflict: EXAM_NOT_ACTIVE
       * submitAttempt (unfinalized): 409 Conflict: EXAM_CLOSED
       * submitAttempt (already settled): 200 OK (Idempotent Cached Score)
       │
       ▼ (Passes to Data Access Layer)
       │
[Layer 2: Atomic Database CAS Subquery Predicate]
   - Atomically locks and evaluates in raw SQL:
       * Attempt status must equal 'IN_PROGRESS'
       * Parent Exam status must equal 'PUBLISHED'
   - If Phase 1 closed the exam concurrently:
       * SQL UPDATE matches 0 rows (atomic failure)
       * Zero answer writes succeed
       * Zero status transitions to SUBMITTED succeed
```

#### Exact Database CAS Predicates
1. **Atomic CAS Answer Update (`saveAnswerCAS`):**
   ```sql
   UPDATE "acd_cbt_attempt_answers"
   SET "answerPayload" = ${rawPayload}::jsonb,
       "version" = "version" + 1,
       "updatedAt" = NOW()
   WHERE "attemptId" = ${params.attemptId}
     AND "questionId" = ${params.questionId}
     AND "version" = ${params.expectedVersion}
     AND (
       SELECT a."status"
       FROM "acd_cbt_attempts" a
       WHERE a."id" = ${params.attemptId}
     ) = 'IN_PROGRESS'::"CBTAttemptStatus"
     AND (
       SELECT e."status"
       FROM "acd_cbt_exams" e
       JOIN "acd_cbt_attempts" a ON a."examId" = e."id"
       WHERE a."id" = ${params.attemptId}
     ) = 'PUBLISHED'::"CBTExamStatus"
   ```
   If the parent examination status has transitioned to `CLOSED` (or the attempt is no longer `IN_PROGRESS`), `updatedCount` evaluates to `0`. The operation fails atomically; the service detects the non-winning CAS, re-reads the fresh record, and throws HTTP 409 `EXAM_NOT_ACTIVE`.

2. **Atomic CAS Submission Finalization (`finalizeAttemptCAS`):**
   ```sql
   UPDATE "acd_cbt_attempts"
   SET "status" = ${params.targetStatus}::"CBTAttemptStatus",
       "submittedAt" = ${params.submittedAt},
       "totalScore" = ${params.totalScore},
       "percentage" = ${params.percentage},
       "isPassed" = ${params.isPassed}
   WHERE "id" = ${params.attemptId}
     AND "status" = 'IN_PROGRESS'::"CBTAttemptStatus"
     AND (
       SELECT e."status"
       FROM "acd_cbt_exams" e
       WHERE e."id" = "examId"
     ) = 'PUBLISHED'::"CBTExamStatus"
   ```
   If Phase 1 has already closed the exam or settled the candidate's attempt to `TIMED_OUT`, this update matches `0` rows. The student's incoming submission cannot overwrite the settled score. The service rereads the finalized attempt from the database and returns the settled result idempotently.

#### Safe Invalidation of Active Attempts on Forced Closure
When an administrator performs a forced closure (`forceClose: true`):
1. Phase 1 executes an atomic sweep of all `IN_PROGRESS` attempts in `acd_cbt_attempts`.
2. Each active attempt is transitioned to `TIMED_OUT` with `submittedAt = serverNow`.
3. Saved answers up to that second are evaluated via in-memory `gradeAttempt()`, and `totalScore` is persisted.
4. Because the attempt status is now `TIMED_OUT`, subsequent candidate network calls (`saveAnswer` or `submitAttempt`) fail Layer 2 CAS immediately. No late answer can overwrite the finalized state.
5. Mandatory administrative reason is logged in `CBTAuditLog` with action `EXAM_CLOSED`, preserving the complete audit history.

#### Candidate Experience & Expected API Responses Post-Closure
- **Candidate calling `POST /api/v1/cbt/student/attempts/:id/answers` after closure:**
  - **HTTP Status:** `409 Conflict`
  - **Response Payload:**
    ```json
    {
      "statusCode": 409,
      "error": "Conflict",
      "code": "EXAM_NOT_ACTIVE",
      "message": "Cannot save answer: Examination is 'CLOSED'. Active testing is closed."
    }
    ```
- **Candidate calling `POST /api/v1/cbt/student/attempts/:id/submit` after closure:**
  - **Case A (Attempt already finalized prior to closure or by Phase 1 sweep):**
    - **HTTP Status:** `200 OK` (Idempotent retrieval of stored score)
    - **Response Payload:**
      ```json
      {
        "success": true,
        "status": "TIMED_OUT",
        "totalScore": 45.00,
        "percentage": 75.00,
        "isPassed": true,
        "isFinalized": true
      }
      ```
  - **Case B (Attempt was in-flight and not yet settled):**
    - **HTTP Status:** `409 Conflict`
    - **Response Payload:**
      ```json
      {
        "statusCode": 409,
        "error": "Conflict",
        "code": "EXAM_CLOSED",
        "message": "The examination is closed. Student submissions are no longer accepted."
      }
      ```

---

## 3. Two-Phase Decoupled & Recoverable Architecture

### 3.1 Two-Phase Architecture Decision

A central architectural decision in Step 5G is whether Examination Closure and Gradebook Ingestion should occur in a single monolithic transaction or in two decoupled, recoverable operations.

**Decision: Step 5G adopts a Two-Phase Decoupled & Recoverable Architecture.**

```
[Phase 1: Safe Examination Closure & Attempt Settlement] (Independent Transaction)
  - Verify closure permissions (Author or Admin).
  - Verify unexpired active attempts (Reject if running unless forceClose: true).
  - Transactionally sweep and finalize all expired in-progress attempts (TIMED_OUT).
  - Transition CBTExam status: PUBLISHED ──> CLOSED (increment version).
  - Log CBTAuditLog (action: EXAM_CLOSED).
  - COMMIT PHASE 1 TRANSACTION.
       │
       ▼ (Exam is now permanently CLOSED. No candidate can submit further answers.)
       │
[Phase 2: Gradebook Score Ingestion Pipeline] (Independent Recoverable Transaction)
  - Invoked immediately following Phase 1, or on-demand via POST /api/v1/cbt/exams/:id/sync-gradebook.
  - Acquire row mutex lock on parent Class (SELECT ... FOR UPDATE).
  - Verify GradebookSubmission status === DRAFT or REJECTED.
  - Iterate cohort students:
      * Scale score to component maxScore.
      * Preserve CBT_MANUAL_OVERRIDE (skip unless overwriteManualOverrides: true).
      * Upsert AssessmentScore with provenance = CBT.
      * Insert ScoreAuditLog.
      * Recalculate SubjectResult via ResultsEngineService.recalculateSubjectResult(tx).
  - COMMIT PHASE 2 TRANSACTION.
```

### 3.2 Failure Recovery & Independent Resilience Guarantees

1. **Why Monolithic Coupling is Rejected:**
   - If exam closure and Gradebook ingestion were joined in a single database transaction, any Gradebook error (such as `409 GRADEBOOK_LOCKED` because a teacher already submitted the term gradebook, or a temporary locking contention on a student's result) would cause the **entire transaction to roll back**, reverting the exam to `PUBLISHED`!
   - This would leave the examination open for students to continue answering questions after the scheduled testing period ended.
2. **Resilience of Two-Phase Architecture:**
   - In the Two-Phase model, **Phase 1 guarantees that the exam is safely and permanently `CLOSED`**. Child attempts are settled.
   - If Phase 2 encounters a locked gradebook or transient failure:
     - The exam **remains safely closed**.
     - The synchronization status is set to `SYNC_FAILED` with the exact error details (e.g. `GRADEBOOK_LOCKED`).
     - Once an administrator reopens the gradebook, the teacher or admin simply calls `POST /api/v1/cbt/exams/:id/sync-gradebook`.
     - Phase 2 runs idempotently and ingests the scores without requiring exam re-closure or risking data loss.

### 3.3 Retry, Idempotency & Failure Recovery Guarantees

#### Safe Examination Closure Isolation
- Phase 1 runs in its own independent database transaction. Once committed, `CBTExam.status` is permanently `CLOSED` in PostgreSQL.
- If Phase 2 encounters a locked gradebook (`409 Conflict: GRADEBOOK_LOCKED`), a timeout, or a server disconnect:
  - Phase 1 **never rolls back**.
  - The examination **remains safely CLOSED**.
  - Student candidate sessions remain terminated; no candidate can start new attempts or modify answers.

#### Operational Synchronization Status Representation
To provide clear operational visibility without requiring schema migrations or new database columns:
1. **Computed Synchronization Status (Dynamic Evaluation):**
   When querying an exam via `GET /api/v1/cbt/exams/:id` or `GET /api/v1/cbt/exams`:
   - `NOT_APPLICABLE`: Exam has no `assessmentComponentId`.
   - `PENDING_EXAM_CLOSURE`: Exam is in `PUBLISHED` status.
   - If exam is `CLOSED`:
     * Compares finalized attempts (`status IN ('SUBMITTED', 'TIMED_OUT')`) against Gradebook `AssessmentScore` rows for `assessmentComponentId`.
     * `SYNC_PENDING`: Finalized attempts exist, but 0 matching scores exist in Gradebook.
     * `SYNC_FAILED`: Phase 2 was attempted and encountered an error (e.g. `GRADEBOOK_LOCKED`).
     * `SYNCED`: All eligible candidate scores match in Gradebook with `provenance: CBT`.
     * `SYNCED_WITH_MANUAL_OVERRIDES`: All eligible candidate scores match, with one or more scores manually edited by the teacher (`provenance: CBT_MANUAL_OVERRIDE`).
     * `SYNC_PARTIAL`: Partial score count (e.g. newly enrolled students or unattempted candidates).
2. **Persisted Sync State in `publishedPayload.syncState`:**
   Phase 2 records execution metadata directly inside `CBTExam.publishedPayload`:
   ```json
   {
     "syncState": {
       "status": "FAILED",
       "lastAttemptedAt": "2026-11-02T14:10:00.000Z",
       "attemptedBy": "user-uuid",
       "errorCode": "GRADEBOOK_LOCKED",
       "errorMessage": "Gradebook submission is in APPROVED status and locked for editing.",
       "syncedCount": 0,
       "skippedOverridesCount": 0,
       "totalEligibleCount": 25
     }
   }
   ```
   This surfaces immediate diagnostic visibility on the CBT Studio UI (e.g., Red warning badge: *"Sync Failed: Gradebook Locked"* with a direct *"Retry Gradebook Sync"* button).

#### Retry Without Reopening the Examination
- **Dedicated Retry Endpoint:** `POST /api/v1/cbt/exams/:id/sync-gradebook`.
- **Preconditions:** Caller must be Primary Teacher Author or School Admin; `exam.status` must be `CLOSED`.
- **No Examination Mutation:** Calling this endpoint **does NOT reopen the examination**, does NOT modify `exam.status`, does NOT alter attempt deadlines, and does NOT regenerate questions. It strictly re-runs the Phase 2 Gradebook ingestion transaction.

#### Repeated Retries & Audit Deduplication
- **Score Upsert Idempotency:** `AssessmentScore` enforces `@@unique([tenantId, schoolId, subjectResultId, assessmentComponentId])`. Repeated sync executions update the existing score row in place; duplicate rows can never be created.
- **Audit Log Deduplication & No-Op Detection:**
  Before creating a `ScoreAuditLog` entry, Phase 2 checks:
  ```ts
  if (existingScore && existingScore.score.equals(newScore) && existingScore.provenance === ScoreProvenance.CBT) {
    // Score is identical and provenance is CBT. Skip ScoreAuditLog creation.
    continue;
  }
  ```
  Retrying a synchronization when scores are already ingested creates **zero duplicate `ScoreAuditLog` entries**.

#### Transactional Atomicity (Zero Corrupted Gradebook State)
Phase 2 runs inside a single database transaction (`db.$transaction`):
1. Mutex locks parent Class (`SELECT 1 FROM acd_classes WHERE id = $1 FOR UPDATE`).
2. Verifies `GradebookSubmission.status` under lock.
3. Upserts scores and recalculates `SubjectResult` rows.
If an error occurs at any point during Phase 2 (e.g. on student 18 of 25):
- **All Phase 2 mutations roll back 100%.**
- Zero scores are modified; zero audit logs are persisted.
- The Gradebook is never left in an inconsistent, partially synchronized state.

---

## 4. Active-Attempt Settlement & Safe Closure Protocol

To prevent eligible candidates from being omitted or abandoned in an indefinite state when an exam is closed, `closeExam` enforces the following lifecycle settlement rules across all 5 candidate categories:

```mermaid
flowchart TD
    START([Initiate closeExam]) --> QUERY[Query All Enrolled Students & CBT Attempts]
    
    QUERY --> CAT1{Attempt Status?}
    
    CAT1 -- "SUBMITTED" --> S1[Category 1: Already Sealed & Graded<br/>Proceed Directly to Ingestion Pipeline]
    CAT1 -- "TIMED_OUT" --> S2[Category 2: Already Finalized at Deadline<br/>Proceed Directly to Ingestion Pipeline]
    CAT1 -- "CANCELLED" --> S3[Category 3: Malpractice / Admin Void<br/>Strictly Ineligible for Ingestion]
    CAT1 -- "NONE (No Attempt)" --> S4[Category 4: Unattempted Candidate<br/>Score = NULL, isIncomplete = true<br/>No Automated Penalty]
    
    CAT1 -- "IN_PROGRESS" --> CAT2{Deadline Passed?<br/>serverNow >= deadline}
    
    CAT2 -- Yes --> S5[Category 5A: Expired In-Progress<br/>Atomic Transactional Sweep:<br/>Transition to TIMED_OUT<br/>Auto-Grade Saved Responses<br/>Proceed to Ingestion Pipeline]
    
    CAT2 -- No --> CAT3{forceClose === true?<br/>Admin Authority Required}
    CAT3 -- No --> ERR[Category 5B: Unexpired Active Attempt<br/>REJECT with 409 ACTIVE_ATTEMPTS_RUNNING<br/>Protect Candidate Sitting]
    CAT3 -- Yes --> S6[Category 5C: Forced Admin Cutoff<br/>Transition to TIMED_OUT at serverNow<br/>Auto-Grade Saved Responses<br/>Log Mandatory Audit Reason<br/>Proceed to Ingestion Pipeline]
    
    S1 --> INGEST([Phase 2: Gradebook Score Ingestion])
    S2 --> INGEST
    S5 --> INGEST
    S6 --> INGEST
```

#### Detailed Categorical Specifications

1. **Category 1: `SUBMITTED` Attempts:**
   - Attempt finished within deadline. Sealed and auto-graded (`totalScore` persisted).
   - Ingestion scales `totalScore` to component `maxScore` and upserts `AssessmentScore`.
2. **Category 2: `TIMED_OUT` Attempts:**
   - Candidate timer expired while sitting or autosaving. Sealed and auto-graded up to deadline.
   - Ingestion scales `totalScore` and upserts `AssessmentScore`.
3. **Category 3: `IN_PROGRESS` Attempts:**
   - **Case 3A (Expired: `serverNow >= attempt.deadline`):**
     If candidate timer expired while offline or disconnected, Phase 1 executes an **automatic transactional sweep**:
     - Transitions attempt status to `TIMED_OUT` with `submittedAt = attempt.deadline`.
     - Invokes `gradeAttempt(attempt)` against authoritative `publishedPayload`.
     - Updates all `CBTAttemptAnswer` rows (`awardedScore`, `isCorrect`).
     - Logs `CBTAuditLog` with action `EXAM_CLOSED` (reason: `"Automatic timeout sweep during exam closure"`).
     - Settled and eligible for Gradebook score scaling in Phase 2.
   - **Case 3B (Unexpired: `serverNow < attempt.deadline`):**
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
     - **Administrative Force-Close Option (`forceClose: true`):** If an administrator must terminate the exam prematurely for institutional cutoff, supplying `forceClose: true` (**RESTRICTED TO ADMINISTRATORS ONLY**) immediately transitions all unexpired in-progress attempts to `TIMED_OUT` at `serverNow`, grades answers autosaved up to that second, logs a mandatory audit reason, and permits Phase 2 ingestion.
4. **Category 4: Candidates Who Never Started an Attempt:**
   - Enrolled cohort students with zero `CBTAttempt` records.
   - In Gradebook: `AssessmentScore` is recorded as **unentered (`score: null`, `isAbsent: false`, `isExempt: false`)**, leaving `SubjectResult.isIncomplete = true`.
   - **Zero Automated Penalty Guarantee:** The system **never fabricates a zero score or absence automatically**. The teacher retains full discretion in the Gradebook matrix to mark the candidate absent (`isAbsent: true`, contributing 0.00) or exempt (`isExempt: true`).
5. **Category 5: `CANCELLED` Attempts:**
   - Attempts cancelled by an administrator (e.g. for exam malpractice).
   - Ineligible for score ingestion.

---

## 5. Assessment Component Integrity & Scoping Rules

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
   - Associated `GradebookSubmission.status` must be `DRAFT` or `REJECTED`. If `SUBMITTED`, `APPROVED`, or `PUBLISHED`, score mutation is strictly blocked with `409 Conflict: GRADEBOOK_LOCKED`.

---

## 6. Score Scaling, Precision & Clamping

### 6.1 Authoritative Mathematical Formula

The score ingested into `AssessmentScore.score` is calculated as:

$$\text{Ingested Score} = \left( \frac{S_{\text{CBT}}}{M_{\text{CBT}}} \right) \times M_{\text{comp}}$$

Where:
- $S_{\text{CBT}}$ = Candidate's total score achieved on the CBT attempt (`CBTAttempt.totalScore`).
- $M_{\text{CBT}}$ = Total marks configured on the examination (`CBTExam.totalMarks`).
- $M_{\text{comp}}$ = Maximum score configured on the linked Gradebook component (`AssessmentComponent.maxScore`).

### 6.2 Equivalence Baseline & Scaling Generalization
Under the baseline publishing invariants verified in Step 5F (`cbt-publication.service.ts` line 132):
$$M_{\text{CBT}} = M_{\text{comp}} \quad (\text{tolerance: } \pm 0.01)$$

Therefore, in standard operation, $(M_{\text{comp}} / M_{\text{CBT}}) = 1.0000$, and $\text{Ingested Score} = S_{\text{CBT}}$.

However, the mathematical scaling engine evaluates the full formula to support:
1. Floating-point or decimal conversions between differing point scales.
2. Future multi-part or weighted component links.
3. Strict arithmetic validation.

### 6.3 Edge Cases, Clamping, and Rounding Rules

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

## 7. Idempotency, Concurrency & Transaction Boundaries

### 7.1 Authoritative Relational Keys & Uniqueness Constraints

| Entity | Composite Unique Constraint | Enforcement Guarantee |
| :--- | :--- | :--- |
| **`CBTExam`** | `@@unique([tenantId, schoolId, assessmentComponentId])` | Exactly one CBT exam can link to a component. |
| **`CBTAttempt`** | `@@unique([examId, studentId])` | Exactly one attempt per candidate per exam. |
| **`SubjectResult`** | `@@unique([tenantId, schoolId, academicYearId, termId, enrollmentId, subjectId])` | Exactly one term subject result per student enrollment. |
| **`AssessmentScore`** | `@@unique([tenantId, schoolId, subjectResultId, assessmentComponentId])` | Exactly one score per component per student result. |

### 7.2 Concurrency Serialization in Phase 2
1. **Parent Class Mutex Lock:** `SELECT 1 FROM acd_classes WHERE id = $classId FOR UPDATE`. Serializes CBT sync with concurrent teacher draft edits (`saveDraft`), preventing race conditions.
2. **Gradebook Lock Verification:** Verifies `GradebookSubmission.status` under lock.
3. **Batch Student Iteration:** Upserts `SubjectResult` and `AssessmentScore`, logs `ScoreAuditLog`, and invokes `ResultsEngineService.recalculateSubjectResult(tx)`.

---

## 8. Role-Based Access Control & Forced-Closure Authorization

### 8.1 Authorization Matrix Across All Step 5G Operations

The backend authorization checks strictly align with the SchoolOS v2 authorization architecture:

| Operation | Permitted Roles | Required Scoping & Prerequisites | Rejection Code & Message |
| :--- | :--- | :--- | :--- |
| **Ordinary Examination Closure** (`POST /exams/:id/close` with `forceClose: false`) | **Primary Teacher Author** OR **School Admin** (`SUPER_ADMIN`, `TENANT_ADMIN`, `SCHOOL_ADMIN`) | Active `PRIMARY` teacher assignment for the cohort (if teacher); Active `UserSchoolAccess` (if school admin); **0 active unexpired attempts running**. | `409 Conflict: ACTIVE_ATTEMPTS_RUNNING` (if unexpired attempts running); `403 Forbidden: PRIMARY_TEACHER_ASSIGNMENT_REQUIRED`. |
| **Forced Examination Closure** (`POST /exams/:id/close` with `forceClose: true`) | **ADMINISTRATORS ONLY** (`SUPER_ADMIN`, `TENANT_ADMIN`, `SCHOOL_ADMIN`) | Active `UserSchoolAccess` for target school; **mandatory `reason` string (min 10 chars)**. **TEACHERS STRICTLY EXCLUDED.** | `403 Forbidden: ADMINISTRATIVE_AUTHORITY_REQUIRED` (Teachers attempting forced closure receive immediate 403). |
| **Gradebook Synchronization** (`POST /exams/:id/sync-gradebook`) | **Primary Teacher Author** OR **School Admin** (`SUPER_ADMIN`, `TENANT_ADMIN`, `SCHOOL_ADMIN`) | Exam must be in `CLOSED` status; Gradebook must be in `DRAFT` or `REJECTED` status. | `400 BadRequest: EXAM_NOT_CLOSED`; `409 Conflict: GRADEBOOK_LOCKED`. |
| **Explicit Overwrite of Manual Override** (`overwriteManualOverrides: true`) | **School Admin** (`SUPER_ADMIN`, `TENANT_ADMIN`, `SCHOOL_ADMIN`) OR **Primary Teacher Author** | Mandatory `reason` string explaining why teacher's manual adjustment is being replaced. | `403 Forbidden: PRIMARY_TEACHER_OR_ADMIN_REQUIRED`. |

### 8.2 Strict Separation of Duties for Forced Closure
An examination author who is only a teacher **does not gain forced closure authority merely by authoring the exam**. Terminating ongoing student sittings before their timers expire is an extraordinary institutional intervention restricted strictly to administrators. If a non-admin teacher supplies `forceClose: true`, the API rejects the request:
```json
{
  "statusCode": 403,
  "error": "Forbidden",
  "code": "ADMINISTRATIVE_AUTHORITY_REQUIRED",
  "message": "Only an authorized school administrator may force-close an examination with active candidate sittings. Teachers do not possess forced termination authority."
}
```

---

## 9. Failure Recovery, Error Codes & Operational Visibility

| Error Code | HTTP Status | Condition | Action |
| :--- | :---: | :--- | :--- |
| `EXAM_NOT_ACTIVE` | 409 | Candidate attempted `saveAnswer` or `submitAttempt` on an exam not in `PUBLISHED` status. | Refresh exam status; answer writes are blocked. |
| `EXAM_CLOSED` | 409 | Candidate attempted unfinalized submission on an exam in `CLOSED` status. | Sittings have ended; attempt settled by institutional closure. |
| `ACTIVE_ATTEMPTS_RUNNING` | 409 | Attempts are currently in progress with unexpired deadlines. | Wait for timer expiration or request administrator forced closure. |
| `ADMINISTRATIVE_AUTHORITY_REQUIRED` | 403 | Non-admin teacher attempted `forceClose: true`. | Forced closure requires administrator role. |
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

### 10.2 Accurate Source Provenance Preservation on Cancellation

1. **Preserving True Provenance on Cancellation:**
   - Under PostgreSQL schema rules, `AssessmentScore.score` is nullable (`Decimal?`).
   - When a CBT attempt is cancelled by an administrator (e.g. for exam malpractice), the score value is voided:
     ```ts
     data: {
       score: null,
       // PROVENANCE IS PRESERVED: Strictly remains ScoreProvenance.CBT!
       // A CBT-originated score does NOT become MANUAL merely because it was voided.
     }
     ```
   - **`provenance` strictly remains `ScoreProvenance.CBT`** (or `ScoreProvenance.CBT_MANUAL_OVERRIDE` if previously overridden). It is **never misrepresented as `MANUAL`**.
2. **Cancellation Audit Record:**
   - A `ScoreAuditLog` entry is recorded:
     - `previousScore`: The previously ingested score value.
     - `newScore`: `null`.
     - `actorUserId`: Administrator who cancelled the attempt.
     - `actorRole`: `SCHOOL_ADMIN`.
     - `reason`: `"CBT attempt [attemptId] cancelled by administrator: [mandatory reason] (score voided; provenance preserved as CBT)"`.
3. **Protection of Manual Overrides:**
   - If a student's score has `provenance === 'CBT_MANUAL_OVERRIDE'`, cancelling the CBT attempt **does not erase the teacher's manual override**. The score is preserved; the cancellation is noted in the audit log.
4. **Gradebook Workflow Lock Guard:**
   - If the Gradebook is in `SUBMITTED`, `APPROVED`, or `PUBLISHED` status, any attempt cancellation or sync attempting to modify Gradebook scores is **BLOCKED** with `409 Conflict: GRADEBOOK_LOCKED`. Formal administrative reopening of the gradebook is mandatory before scores can change.

---

## 11. Forensic Verification of Paper-Examination & Manual Score-Entry Workflow

### 11.1 Forensic Code Inspection & Workflow Boundaries

An inspection of the existing Step 5E implementation clarifies the exact current architecture for manual score entry and paper examinations:

1. **Current Score Entry Entry Point:**
   - Score entry is currently accessed via the `GradebookScoreMatrix` modal mounted within `apps/web/src/app/dashboard/teacher-assignments/page.tsx` (lines 1870–1885).
   - Teachers click `"Gradebook"` on an active teaching allocation.
2. **Current Backend Authorization Invariants:**
   - In `apps/api/src/modules/teacher-gradebook/services/teacher-gradebook.service.ts` (lines 102–118), score entry **STRICTLY REQUIRES AN ACTIVE TEACHER ASSIGNMENT** (`TeacherAssignment`). If a teacher does not hold an active assignment for that class, arm, and subject in that session, the API returns `403 Forbidden: TEACHER_NOT_ASSIGNED`.
   - In `apps/api/src/modules/gradebook-config/services/gradebook-auth.service.ts` (lines 19–85), `AssessmentComponent` creation and configuration is an **ADMINISTRATIVE FUNCTION** (`authorizeAdminAccess`). Teachers have read-only access to components (`authorizeReadAccess`) and **cannot define assessment components on the fly**.
3. **Ordinary Paper Examination Support:**
   - Teachers **can** enter paper-examination scores directly into `GradebookScoreMatrix` without creating any CBT exams, provided:
     a) An administrator has configured the assessment component (e.g. "Written Exam", maxScore: 60) via `/dashboard/gradebook-config`.
     b) The teacher has been assigned to that class cohort via `/dashboard/teacher-assignments`.
   - In this flow, scores are saved with `provenance: MANUAL`. Verified by 22/22 tests in `apps/api/test/teacher-gradebook.e2e.test.js`.

### 11.2 Independent Workflow Gap & Roadmap Registration
An independent self-service workflow where an unassigned teacher can arbitrarily select an academic session, term, class, arm, and subject, create an ad-hoc paper assessment component, and enter scores **does not currently exist** in SchoolOS v2 architecture.

**Roadmap Decision:** The independent paper-examination workflow is **not** complete independent of the assignment system. It is formally registered on the roadmap under **Post-5G Gradebook Usability & Navigation Completion (Item 3)** to implement:
1. A dedicated top-level route `/dashboard/teacher-gradebook` with session, term, class, arm, and subject selector dropdowns.
2. Architectural review of whether teachers should be granted ad-hoc assessment component creation authority or if component creation remains strictly administrative.
3. Support for unassigned or substitute teacher grading delegations.

---

## 12. Downstream Milestone: School-Branded Results & Individualized Performance Comments

### 12.1 School-Specific Report Card Branding (Item 4)
- **Tenant & School Scoping:** Every school within a tenant must have its own isolated branding configuration (`acd_school_report_branding`). One school's branding never affects another.
- **Visual Assets & Metadata:** Configurable school logo URL, primary/secondary colors, official postal address, school motto, accreditation badges, and digital signature/stamp placeholders for Principal and Form Teacher.
- **Authoritative Data Source:** Generated strictly from published Gradebook results (`SubjectResult`, `AssessmentScore`, `GradingScale`, `armRank`, `classRank`).
- **Output Formats:** High-fidelity print stylesheet (`@media print`) and downloadable PDF document formats.
- **Configurable Layouts:** Layout options without altering underlying calculation formulas.

### 12.2 Individualized Student Performance Comments
- **Evidence-Grounded Standard:** Remarks reflect actual student academic evidence (subject strengths, weaknesses, term-over-term improvement, ranking position).
- **Anti-Boilerplate Standard:** Strictly prohibits identical copy-pasted comments across an entire class.
- **Zero-Invention Standard:** When academic evidence is partial, remarks state strictly factual summaries without fabricating claims.
- **Teacher/Admin Review & Editing:** Authorized teachers and administrators may review, customize, and edit comments in the UI.
- **Append-Only Audit History:** Edits record `previousRemark`, `newRemark`, `actorUserId`, and timestamps.
- **Relational Binding:** Scoped strictly to student enrollment, academic session, term, and school.

---

## 13. Schema & Migration Decision

### 13.1 Conclusion: 100% Zero-Migration Architecture

**Decision: Step 5G can and will be implemented with ZERO database schema changes and ZERO Prisma migrations.**

- Relational links and indexes already exist in `schema.prisma`.
- `AssessmentScore.score` is confirmed nullable (`Decimal?`).
- PostgreSQL enum `ScoreProvenance` already contains `'MANUAL'`, `'CBT'`, and `'CBT_MANUAL_OVERRIDE'`.
- Audit logs and reason fields already accommodate full sync traces and cancellation details.
- `schoolos_v2_test` (46 tables, 15 migrations) and `schoolos_v2_dev` (21 tables, 5 migrations) remain 100% protected against schema drift.

---

## 14. Comprehensive Automated Test Strategy

Dedicated test suite to be created during implementation: `apps/api/test/cbt-gradebook-integration.e2e.test.js` (24 test cases):
- **Closed-Examination Enforcement (4 tests):**
  1. `saveAnswer` rejected with `409 EXAM_NOT_ACTIVE` when exam status is `CLOSED`.
  2. `submitAttempt` returns stored score idempotently (`200 OK`) if already settled.
  3. `submitAttempt` rejected with `409 EXAM_CLOSED` if attempt unfinalized on closed exam.
  4. Atomic CAS predicate in `saveAnswerCAS` and `finalizeAttemptCAS` blocks mutation if exam status changes concurrently.
- **Active-Attempt Settlement (3 tests):** Automatic settlement of expired in-progress attempts on closure; rejection of closure when active unexpired attempts exist (`409 ACTIVE_ATTEMPTS_RUNNING`); administrative forced closure (`forceClose: true`) finalizes at `serverNow` with audit log.
- **Forced-Closure RBAC (2 tests):** Non-admin teacher attempting `forceClose: true` is rejected with `403 ADMINISTRATIVE_AUTHORITY_REQUIRED`; administrator with active access succeeds.
- **Functional Ingestion (5 tests):** Score scaling, zero score (0.00), perfect score, fractional half-up rounding, unattempted candidate handling (`score: null`).
- **Eligibility & Locks (3 tests):** Missing component, locked gradebook rejection (`409 GRADEBOOK_LOCKED`), scope mismatch (`422 COMPONENT_SCOPE_MISMATCH`).
- **Idempotency, Retries & Concurrency (3 tests):** Repeated sync execution without exam reopening (zero duplicate score rows and zero duplicate audit logs); simultaneous sync and draft save (Class mutex serialization); atomic transaction rollback on simulated fault with zero partial score persistence.
- **Override Protection & Cancellation (2 tests):** Re-sync preserves `CBT_MANUAL_OVERRIDE`; attempt cancellation sets `score: null` while strictly preserving `provenance = CBT`.
- **Recalculation & Security (2 tests):** Automatic `SubjectResult` recalculation; cross-tenant/school sync rejection.

---

## 15. Implementation Plan (7 Small, Verifiable Stages)

- **Stage 1: Core Ingestion Service & Math Engine:** Create `CBTGradebookIntegrationService`, implement pure scaling, clamping, and `ROUND_HALF_UP` math with unit tests.
- **Stage 2: Active-Attempt Settlement & Transactional Ingestion:** Implement expired attempt sweep, parent Class mutex locking, component validation, cohort enrollment iteration, `AssessmentScore` upsert, and `ResultsEngineService.recalculateSubjectResult(tx)`.
- **Stage 3: CBT Integration Controller & Manual Re-sync API:** Add `POST /api/v1/cbt/exams/:id/sync-gradebook` endpoint and hook trigger into `closeExam`.
- **Stage 4: Gradebook Matrix CBT Provenance Exposure & Override Handling:** Expose `provenance` in `getMatrix` and transition `CBT` to `CBT_MANUAL_OVERRIDE` in `saveDraft`.
- **Stage 5: Comprehensive Automated Integration & Concurrency Test Suites:** Execute 20-test E2E suite and run full regression suites (Gradebook 5E + CBT 5F + Concurrency 5B).
- **Stage 6: Frontend Integration:** Add Sync Status pill and buttons to CBT Studio; add `CBT` and `CBT (Edited)` badges to `GradebookScoreMatrix.tsx`.
- **Stage 7: Manual Browser Acceptance Verification & Final Ledger Seal:** End-to-end browser walkthrough and final plan seal.

---

## 16. Implementation Gate & Strict Stop Condition

> [!CAUTION]
> **STOP CONDITION: DESIGN AND PLANNING ONLY.**  
> Implementation of Step 5G is **strictly unauthorized** until the project owner formally reviews and accepts this Design Contract and Implementation Plan.  
> No application files, database migrations, schema definitions, or test files have been altered.
