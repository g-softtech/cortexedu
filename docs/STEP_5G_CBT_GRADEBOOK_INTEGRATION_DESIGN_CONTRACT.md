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

### 2.3 Closed-Examination Enforcement & Concurrency-Safe Synchronization Boundary

#### Forensic Code Analysis of Existing Student Mutation Endpoints
Inspection of `apps/api/src/modules/cbt/services/cbt-attempt.service.ts` and `apps/api/src/modules/cbt/repositories/cbt.repository.ts` reveals critical serialization and transaction flow gaps in the baseline implementation:
1. **`saveAnswer` Gap (`cbt-attempt.service.ts` lines 266–338):**
   - The method checks `attempt.status !== IN_PROGRESS` (line 281) and evaluates `serverNow >= attempt.deadline` (line 290).
   - **Vulnerability:** It **never checks `attempt.exam.status`**. If an administrator closes or force-closes an examination, but an individual attempt remains in an `IN_PROGRESS` state (or is unexpired), `saveAnswer` continues to process and validate answer submissions.
   - In `cbt.repository.ts` `saveAnswerCAS` (lines 1188–1197), the raw SQL predicate only checks `acd_cbt_attempts.status = 'IN_PROGRESS'`. It does **not** verify `acd_cbt_exams.status = 'PUBLISHED'`.
2. **`submitAttempt` Gap (`cbt-attempt.service.ts` lines 343–423):**
   - The method checks idempotency (`SUBMITTED` / `TIMED_OUT`) and `CANCELLED` status.
   - **Vulnerability:** It **never checks `attempt.exam.status`**. If an unfinalized attempt arrives after the exam is closed, `submitAttempt` proceeds to grade and execute `finalizeAttemptCAS`, which also omits checking `acd_cbt_exams.status = 'PUBLISHED'`.
3. **The MVCC Read-Subquery Concurrency Race:**
   - A naive SQL subquery predicate such as `AND (SELECT status FROM acd_cbt_exams ...) = 'PUBLISHED'` **does not guarantee serialization** under PostgreSQL Read Committed snapshot isolation. If Transaction T1 (`closeExam`) commits `status = 'CLOSED'` while Transaction T2 (`saveAnswer`) executes against an earlier snapshot, T2 could read `PUBLISHED` and commit an answer write or submission finalization on a closed exam.

#### Unified Synchronization Boundary via PostgreSQL Row-Level Locking
To close this concurrency race with deterministic database-level serialization, all candidate mutations and administrative lifecycle operations coordinate through the **same parent-exam synchronization boundary**:

```
                       Parent Exam Synchronization Boundary
                               ("acd_cbt_exams")
                                      │
            ┌─────────────────────────┴─────────────────────────┐
            ▼                                                   ▼
Candidate Operations                                Lifecycle Operations
(saveAnswer, submitAttempt)                         (closeExam, forceClose)
            │                                                   │
1. Acquire FOR SHARE lock on                        1. Acquire FOR UPDATE lock on
   parent CBT exam row                                 parent CBT exam row
   (Compatible with concurrent                         (Exclusive: blocks all FOR SHARE
   candidate operations)                               and FOR UPDATE requests)
            │                                                   │
2. Verify exam.status === PUBLISHED                 2. Acquire FOR UPDATE on active
   (If CLOSED, abort with 409)                         child attempts (ORDER BY id ASC)
            │                                                   │
3. Acquire FOR UPDATE lock on                       3. Settle active attempts to TIMED_OUT;
   candidate's single attempt row                      auto-grade answers committed to date
            │                                                   │
4. Perform CAS write & version increment            4. Transition exam.status = CLOSED;
   COMMIT TRANSACTION                                  Log CBTAuditLog; COMMIT TRANSACTION
```

#### Exact Transaction Boundaries & Lock Acquisition Order
To enforce consistent serialization, all transactions acquire row-level locks in the exact same strict hierarchical order:
- **Tier 1 (Parent):** `acd_cbt_exams` (`id = $examId`)
- **Tier 2 (Child):** `acd_cbt_attempts` (`id = $attemptId` or `WHERE examId = $examId`)
- **Tier 3 (Leaf):** `acd_cbt_attempt_answers` (`attemptId`, `questionId`)

##### 1. Candidate Answer Save (`saveAnswer`):
Runs inside an explicit database transaction:
```sql
-- Step 1: Tier 1 Shared Lock on Parent Exam
SELECT id, status FROM "acd_cbt_exams" WHERE id = $examId FOR SHARE;
-- Check: if status !== 'PUBLISHED' -> ROLLBACK & throw 409 EXAM_NOT_ACTIVE

-- Step 2: Tier 2 Exclusive Lock on Candidate Attempt
SELECT id, status, deadline, version FROM "acd_cbt_attempts" WHERE id = $attemptId FOR UPDATE;
-- Check: if status !== 'IN_PROGRESS' -> ROLLBACK & throw 409 ATTEMPT_ALREADY_FINALIZED
```

##### 2. Correct Deadline-Triggered Settlement Transaction Sequence:
If under the Tier 2 attempt lock, `serverNow >= attempt.deadline` is detected:
> [!IMPORTANT]
> **Resolution of Rollback Contradiction:** Rolling back the transaction would undo the timeout settlement. The system must **COMMIT** the timeout settlement to PostgreSQL first, and only then return or throw the deadline expiration error.

Exact execution sequence:
1. The new answer payload provided in the request is **rejected** (omitted from `acd_cbt_attempt_answers`).
2. The pure in-memory calculation `gradeAttempt(attempt, exam.publishedPayload)` is evaluated against answers committed prior to the deadline.
3. The attempt row in `acd_cbt_attempts` is updated:
   `status = 'TIMED_OUT'`
   `submittedAt = attempt.deadline`
   `totalScore = grading.totalScore`
   `percentage = grading.percentage`
   `isPassed = grading.isPassed`
4. Answer scores in `acd_cbt_attempt_answers` are updated with `awardedScore` and `isCorrect`.
5. **COMMIT THE DATABASE TRANSACTION.** (All timeout settlement effects are permanently persisted).
6. **POST-COMMIT:** The endpoint throws HTTP 403 Forbidden with `EXAM_DEADLINE_EXPIRED`:
   ```json
   {
     "statusCode": 403,
     "error": "Forbidden",
     "code": "EXAM_DEADLINE_EXPIRED",
     "message": "Examination deadline has expired. This attempt has been closed and submitted with saved answers evaluated.",
     "attemptStatus": "TIMED_OUT",
     "totalScore": 42.00
   }
   ```
   *Concurrency Immunity:* Because the attempt is committed as `TIMED_OUT`, any concurrent or subsequent request (`saveAnswer` or `submitAttempt`) acquiring the lock sees `status === 'TIMED_OUT'`, executes zero mutations, and cannot overwrite the settled score.

##### 3. Candidate Submission Finalization (`submitAttempt`):
Runs inside an explicit database transaction:
```sql
-- Step 1: Tier 1 Shared Lock on Parent Exam
SELECT id, status FROM "acd_cbt_exams" WHERE id = $examId FOR SHARE;
-- Check: if status === 'CLOSED' and attempt unfinalized -> ROLLBACK & throw 409 EXAM_CLOSED

-- Step 2: Tier 2 Exclusive Lock on Candidate Attempt
SELECT id, status, deadline, version FROM "acd_cbt_attempts" WHERE id = $attemptId FOR UPDATE;
-- Idempotency: if status IN ('SUBMITTED', 'TIMED_OUT') -> COMMIT & return stored score

-- Step 3: Evaluate in-memory gradeAttempt(), then atomic update
UPDATE "acd_cbt_attempts"
SET "status" = $targetStatus::"CBTAttemptStatus",
    "submittedAt" = $submittedAt,
    "totalScore" = $totalScore,
    "percentage" = $percentage,
    "isPassed" = $isPassed
WHERE "id" = $attemptId AND "status" = 'IN_PROGRESS'::"CBTAttemptStatus";
```

##### 4. Examination Closure & Forced Settlement (`closeExam`):
Runs inside an explicit database transaction:
```sql
-- Step 1: Tier 1 Exclusive Lock on Parent Exam
SELECT id, status, version, totalMarks FROM "acd_cbt_exams" WHERE id = $examId FOR UPDATE;
-- Check: if status !== 'PUBLISHED' -> ROLLBACK & throw 409 EXAM_NOT_PUBLISHED

-- Step 2: Tier 2 Exclusive Locks on ALL Active In-Progress Attempts
SELECT id, studentId, deadline, status, version 
FROM "acd_cbt_attempts" 
WHERE "examId" = $examId AND "status" = 'IN_PROGRESS'::"CBTAttemptStatus" 
ORDER BY id ASC FOR UPDATE;
-- Check: if !forceClose && any attempt has serverNow < deadline -> ROLLBACK & throw 409 ACTIVE_ATTEMPTS_RUNNING
-- Check: if forceClose && !isAdmin -> ROLLBACK & throw 403 ADMINISTRATIVE_AUTHORITY_REQUIRED

-- Step 3: Settle active attempts to TIMED_OUT and auto-grade saved answers
-- Step 4: Update Parent Exam to CLOSED
UPDATE "acd_cbt_exams" SET "status" = 'CLOSED'::"CBTExamStatus", "version" = "version" + 1 WHERE "id" = $examId;

-- Step 5: Insert CBTAuditLog with action EXAM_CLOSED
-- Step 6: COMMIT TRANSACTION
```

---

### 2.4 Repository-Wide Survey of Timeout & Settlement Pathways

An exhaustive forensic inspection of the SchoolOS v2 repository confirms exactly four timeout/settlement pathways:

1. **Pathway 1: Request-Triggered Active Sitting Timeout (`saveAnswer`):**
   - *Trigger:* Candidate attempts to autosave an answer after `serverNow >= attempt.deadline`.
   - *Lock Protocol:* Acquires `FOR SHARE` on `acd_cbt_exams`, then `FOR UPDATE` on `acd_cbt_attempts`.
   - *Settlement:* Rejects late answer payload, grades existing answers, transitions attempt to `TIMED_OUT`, commits transaction, and throws HTTP 403 `EXAM_DEADLINE_EXPIRED`.
2. **Pathway 2: Request-Triggered Session Retrieval Timeout (`getAttemptSession` / `startAttempt`):**
   - *Trigger:* Candidate opens or refreshes the exam runner after deadline expiration.
   - *Implementation:* Calls `internalFinalizeTimeout` in `cbt-attempt.service.ts` (lines 194, 257).
   - *Lock Protocol:* Acquires `FOR SHARE` on `acd_cbt_exams`, then `FOR UPDATE` on `acd_cbt_attempts`. Evaluates in-memory grading, updates attempt to `TIMED_OUT`, commits, and returns read-only expired session payload.
3. **Pathway 3: Student Late Submission (`submitAttempt`):**
   - *Trigger:* Candidate clicks submit after timer expiration.
   - *Lock Protocol:* Acquires `FOR SHARE` on `acd_cbt_exams`, then `FOR UPDATE` on `acd_cbt_attempts`.
   - *Settlement:* Evaluates `isLate = serverNow >= attempt.deadline`, sets `targetStatus = TIMED_OUT`, persists score, commits, and returns HTTP 200 with `TIMED_OUT` status.
4. **Pathway 4: Examination Closure Sweep (Ordinary & Forced Closure):**
   - *Trigger:* Teacher or administrator calls `closeExam` (`POST /api/v1/cbt/exams/:id/close`).
   - *Lock Protocol:* Acquires `FOR UPDATE` on `acd_cbt_exams`, then `FOR UPDATE` on all active `acd_cbt_attempts` (`ORDER BY id ASC`).
   - *Settlement:* Ordinary closure sweeps expired in-progress attempts; forced closure sweeps all active attempts to `TIMED_OUT` at `serverNow`.
5. **Background Workers / Crons Assessment:**
   - **CRITICAL ARCHITECTURAL FINDING:** There are **ZERO background timeout cron jobs, queue workers, or scheduled interval tasks** in `apps/api`.
   - All settlement in SchoolOS v2 is strictly request-driven or lifecycle-driven. No background worker exists or is invented.

---

### 2.5 Cross-Domain Lock Interaction & Deadlock Analysis

#### 1. Analysis of Entities & Lock Paths
| Domain | Entity / Table | Locking Mechanism | Invoking Services |
| :--- | :--- | :--- | :--- |
| **CBT** | `acd_cbt_exams` | `FOR SHARE` (candidates), `FOR UPDATE` (closure) | `CbtAttemptService`, `CbtExamService` |
| **CBT** | `acd_cbt_attempts` | `FOR UPDATE` (single attempt or `ORDER BY id ASC`) | `CbtAttemptService`, `CbtExamService` |
| **CBT** | `acd_cbt_attempt_answers` | Row `UPDATE` under attempt lock | `CbtAttemptService` |
| **Gradebook** | `acd_classes` | `FOR UPDATE` (Parent Class Mutex) | `TeacherGradebookService.saveDraft`, `ResultsEngineService`, `CBTGradebookIntegrationService` (Phase 2) |
| **Gradebook** | `acd_gradebook_submissions` | Read under Class Mutex; conditional write | `TeacherGradebookService`, `GradebookWorkflowService` |
| **Gradebook** | `acd_subject_results` | Row `UPDATE` / `INSERT` under Class Mutex | `ResultsEngineService.recalculateSubjectResult` |
| **Gradebook** | `acd_assessment_scores` | Row `UPSERT` under Class Mutex | `TeacherGradebookService`, `CBTGradebookIntegrationService` |

#### 2. Cross-Domain Lock Hierarchy Proof
- **Does Gradebook `saveDraft` ever acquire CBT locks?**
  **NO.** `TeacherGradebookService.saveDraft` locks `acd_classes` and updates Gradebook scores/results. It never touches CBT tables.
- **Does Candidate CBT Sitting (`saveAnswer`, `submitAttempt`) ever acquire Gradebook locks?**
  **NO.** Student sitting operations lock `acd_cbt_exams` and `acd_cbt_attempts`. They never touch `acd_classes` or Gradebook tables.
- **Does CBT Examination Closure (Phase 1) ever acquire Gradebook locks?**
  **NO.** Phase 1 is strictly isolated to CBT tables.
- **Does CBT Gradebook Ingestion (Phase 2) hold CBT locks while locking the Class?**
  **NO.** Phase 1 commits all CBT locks before Phase 2 begins. Phase 2 queries the `CLOSED` exam and finalized attempts using read-only non-locking queries, then enters its own transaction locking `acd_classes`.
- **Conclusion:** There is **zero lock interleaving across domains**. No transaction ever holds a Class lock and waits for a CBT lock, or holds a CBT lock and waits for a Class lock.

#### 3. Bounded Retry Policy for Deadlocks & Serialization Failures
Although lock hierarchy is strictly defined, PostgreSQL multi-row transactions can experience transient serialization failures (`40001` `serialization_failure`) or deadlock detections (`40P01` `deadlock_detected`) under heavy concurrent load.

To ensure resilience, all transactional write operations across both CBT and Gradebook domains implement a **bounded exponential backoff retry wrapper**:
- **Maximum Retries:** 3 attempts.
- **Backoff Formula:** $t_{\text{backoff}} = 50\text{ms} \times 2^{\text{attempt}} + \text{random}(0, 25\text{ms})$ (50ms, 100ms, 200ms with jitter).
- **Retry Conditions:** Specifically catches PostgreSQL error codes `40P01` and `40001`.
- **Non-Retryable Errors:** Permission rejections (`403`), validation errors (`400`, `422`), and workflow locks (`409 GRADEBOOK_LOCKED`) fail immediately without retry.
- If retries are exhausted, the transaction rolls back cleanly and returns HTTP 409 Conflict with diagnostic logging.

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

### 3.3 Candidate-by-Candidate Reconciliation Standard & Multi-Arm Recovery

#### Safe Examination Closure Isolation
- Phase 1 runs in its own independent database transaction. Once committed, `CBTExam.status` is permanently `CLOSED` in PostgreSQL.
- If Phase 2 encounters a locked gradebook (`409 Conflict: GRADEBOOK_LOCKED`), a timeout, or a server disconnect:
  - Phase 1 **never rolls back**.
  - The examination **remains safely CLOSED**.
  - Student candidate sessions remain terminated; no candidate can start new attempts or modify answers.

#### Candidate-by-Candidate Reconciliation Standard
> [!IMPORTANT]
> **Aggregate Row-Count Proof Rejected:** A simple count comparison (e.g. `scoresCount === attemptsCount`) is **explicitly rejected** as sufficient proof of successful synchronization. An aggregate count can easily mask mismatched student IDs, unattempted students given incorrect scores, or missing grades balanced by phantom rows.

Step 5G enforces **Candidate-by-Candidate Verification**:

1. **Eligible Cohort Resolution:**
   - For an arm-scoped exam (`exam.classArmId !== null`): Active student enrollments in `acd_student_enrollments` for that `classId`, `classArmId`, `academicYearId`, `termId`, and `schoolId`.
   - For a class-wide exam (`exam.classId !== null`, `exam.classArmId === null`): The union of active student enrollments across all arms in that `classId`.
2. **Deterministic Verification for Every Candidate in Cohort:**
   For every enrolled candidate $S_i$:
   - **Case 1: Candidate Has Cancelled Attempt:**
     Excluded from score ingestion. In Gradebook, candidate score must be `null` (or if previously ingested, cleared to `null` with provenance preserved as `CBT`, unless overridden by teacher).
   - **Case 2: Candidate Has No Attempt (Unattempted):**
     In Gradebook, `AssessmentScore` is unentered (`score: null`, `isAbsent: false`, `isExempt: false`). Zero automated penalty or absence fabricated. Leaves `SubjectResult.isIncomplete = true`.
   - **Case 3: Candidate Has Finalized Attempt (`SUBMITTED` or `TIMED_OUT`):**
     Calculate exact expected scaled score:
     $$S_{\text{expected}} = \text{ROUND\_HALF\_UP}\left(\left(\frac{A_i.\text{totalScore}}{E.\text{totalMarks}}\right) \times C.\text{maxScore}, 2\right)$$
     Verify that in Gradebook:
     * Candidate's student identity matches ($S_i.\text{id} === A_i.\text{studentId}$).
     * Tenant and school IDs match ($E.\text{tenantId}, E.\text{schoolId}$).
     * Resolves to a valid `SubjectResult` matching $(S_i.\text{enrollmentId}, E.\text{subjectId}, E.\text{academicYearId}, E.\text{termId})$.
     * Resolves to an `AssessmentScore` matching $(E.\text{assessmentComponentId}, \text{subjectResultId})$.
     * Provenance & Score Verification:
       - If `provenance === 'CBT'`: `score` must match $S_{\text{expected}}$ exactly (tolerance $\pm 0.01$).
       - If `provenance === 'CBT_MANUAL_OVERRIDE'`: Verified as a preserved manual teacher adjustment.
       - If score does not match $S_{\text{expected}}$ and is not marked `CBT_MANUAL_OVERRIDE`: Candidate is flagged as **UNRECONCILED**.
3. **Authoritative Status Derived from Candidate Reconciliation:**
   - **`FULLY_SYNCED`:** Every eligible candidate with a finalized attempt is reconciled with matching scaled score and `provenance === 'CBT'`.
   - **`SYNCED_WITH_MANUAL_OVERRIDES`:** Every eligible candidate with a finalized attempt is reconciled, and one or more candidates have `provenance === 'CBT_MANUAL_OVERRIDE'`.
   - **`SYNC_PARTIAL`:** Some eligible candidates with finalized attempts are reconciled, but at least one candidate is unreconciled or missing an `AssessmentScore`.
   - **`SYNC_PENDING`:** Zero eligible candidates with finalized attempts are reconciled (or Phase 2 failed and rolled back).

---

### 3.4 Multi-Arm Progress, Arm-by-Arm Transaction Isolation & Recovery

#### Cohort Definitions by Exam Scope
1. **Arm-Specific Examination (`exam.classArmId !== null`):**
   - Eligible candidate set = Students enrolled in that single arm.
   - Ingestion runs in a single transaction locking that arm's parent Class.
2. **Class-Wide Examination Spanning Multiple Arms (`exam.classId !== null`, `exam.classArmId === null`):**
   - Eligible candidate set = All students enrolled across all arms of the class (e.g. SS1 Gold, SS1 Silver, SS1 Bronze).
   - Ingestion is executed **arm by arm**:
     * The ingestion pipeline iterates through each distinct `classArmId` in the class.
     * For each arm $K$, it executes an independent database transaction:
       1. Acquires parent Class mutex lock (`SELECT id FROM acd_classes WHERE id = $classId FOR UPDATE`).
       2. Verifies arm's Gradebook submission lock (`gradebookSubmission.status === DRAFT | REJECTED`).
       3. Reconciles and upserts scores for Arm $K$'s candidates.
       4. Recalculates Arm $K$'s subject results.
       5. Commits Arm $K$'s transaction.
     * **Independent Arm Resilience:** If Arm 2 fails (e.g. Arm 2's gradebook was submitted and locked `409 GRADEBOOK_LOCKED`):
       - Arm 2's transaction rolls back completely.
       - Arm 1 (which previously committed) **remains committed and valid**.
       - Arm 3 continues or halts based on configuration.
       - The composite status reflects **`SYNC_PARTIAL`**. An examination **can NEVER report `FULLY_SYNCED` while any eligible arm remains unreconciled**.

#### Targeted Arm Retry & Deduplication
When an authorized user retries `POST /api/v1/cbt/exams/:id/sync-gradebook`:
1. The service evaluates the candidate reconciliation for each arm.
2. For an arm that is already `FULLY_SYNCED` or `SYNCED_WITH_MANUAL_OVERRIDES`:
   - The no-op check detects that all scores and provenances match.
   - **Zero scores are mutated, zero `ScoreAuditLog` records are inserted, and zero CPU cycles are spent recalculating unchanged results.**
3. The pipeline focuses execution strictly on the unreconciled / failed arms.
4. Once the previously locked arm is reopened and synchronized, all arms become reconciled, and the exam status transitions to `FULLY_SYNCED`.

#### Synchronization Metadata & Schema Dependency Reality
- **`publishedPayload` Immutability Enforced:** `publishedPayload` is the authoritative, immutable published exam snapshot. Mutating it with operational sync metadata is strictly prohibited.
- **Dynamic Derivation:** Under the current zero-migration schema, synchronization status across all arms is **authoritatively and deterministically derived from live relational state** (`AssessmentScore` vs `CBTAttempt`).
- **Formal Schema Requirement Registered:** Persistent, durable tracking of error strings (e.g. `lastSyncError`, `failedAt`, `armSyncState`) directly on the exam entity requires a future dedicated schema migration (e.g. adding columns to `acd_cbt_exams` or a dedicated `acd_cbt_sync_runs` table). Step 5G does not fabricate durable failure records without this schema support.

#### Practical Transaction Sizing & Cohort Limits
- Arm cohorts in SchoolOS v2 typically contain 25 to 50 students (max ~60).
- Processing an arm cohort of 30–60 students requires ~90–180 SQL statements, executing in **< 80 milliseconds** under the parent Class mutex lock.
- Single-transaction operational limit: up to **100 students**.
- Multi-arm cohorts (> 100 students) are safely partitioned into per-arm transactions, guaranteeing that large classes do not risk transaction timeouts or unrecoverable bulk rollbacks.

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

### 12.3 Preserved Outstanding Deferred Browser Acceptance Register (Step 5F Stage 5D)
As established by formal owner decision on 2 November 2026, the five deferred manual browser acceptance test cards from Step 5F Stage 5D remain strictly preserved and carried forward into the future dedicated Examination Access & Multi-Role Authorization Phase when role-specific identities and test environments are provisioned. They are not marked passed, replaced, or closed:
1. **`TC-BRW-A7`**: Authoring Permissions & Cohort Scoping — second teacher with a different subject allocation.
2. **`TC-BRW-B3`**: Policy Mutation Role Boundary — Principal-only account and a clarified multi-role approval walkthrough.
3. **`TC-BRW-E3`**: Ineligible Student Access Rejection — an ineligible student cohort.
4. **`TC-BRW-F1`**: School-Specific Administrative Scoping — school-specific A1 queue verification, with clearer instructions.
5. **`TC-BRW-F3`**: Unauthorized Role Lifecycle Rejection — Principal-only authorization boundary.

All corresponding backend authorization guards (`PRIMARY_TEACHER_ASSIGNMENT_REQUIRED`, `ADMINISTRATIVE_AUTHORITY_REQUIRED`, `WRONG_CLASS_COHORT`, `UserSchoolAccess`) remain enforced in production code.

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

## 15. Implementation Plan & Progress Tracking (7 Small, Verifiable Stages)

- [x] **Stage 1: Core CBT-to-Gradebook Ingestion Foundation & Concurrency Guards (COMPLETED & VERIFIED — 2 NOV 2026):**
  - **Service Implementation:** Created `CBTGradebookIntegrationService` in `apps/api/src/modules/cbt/services/cbt-gradebook-integration.service.ts`:
    - Pure score scaling formula `(sCBT / mCBT) * mComp`, clamped strictly to `[0, mComp]`, and rounded `ROUND_HALF_UP` to 2 decimal places using `Prisma.Decimal`.
    - Authoritative historical enrollment resolution (`resolveAuthoritativeEnrollment`) with strict fail-closed transfer guardrails (rejects ambiguous multiple enrollments or class mismatches).
    - Candidate-by-candidate cohort reconciliation (`reconcileCandidates`) rejecting aggregate row counts and evaluating each candidate's state (`SYNCED`, `SKIPPED_OVERRIDE`, `SKIPPED_CANCELLED`, `UNATTEMPTED`, `UNRECONCILED`, `AMBIGUOUS_ENROLLMENT`).
    - Multi-arm transactional isolation with Parent Class mutex locking (`SELECT id FROM "classes" WHERE id = $1 FOR UPDATE`).
    - Gradebook submission lock guardrail (`409 Conflict: GRADEBOOK_LOCKED` on `SUBMITTED`, `APPROVED`, `PUBLISHED`).
    - Score provenance enforcement (`ScoreProvenance.CBT`), manual override preservation (`ScoreProvenance.CBT_MANUAL_OVERRIDE` preserved by default; optional `overwriteManualOverrides: true`), and audit log deduplication.
    - Exclusion of cancelled attempts (score reset to `null`, provenance remains `CBT`).
    - Unattempted candidate handling (`score: null`, zero automated penalties, `isAbsent: false`).
    - Bounded exponential backoff retry (`executeWithRetry`) handling transient PostgreSQL concurrency codes (`40P01` deadlock, `40001` serialization failure).
    - Transactional recalculation of `SubjectResult` totals and grade classifications via `ResultsEngineService.recalculateSubjectResult(tx)`.
  - **Closed-Exam Concurrency & Timeout Invariants:**
    - Updated `cbt-attempt.service.ts` and `cbt.repository.ts`:
      - `saveAnswer`: verifies parent exam is `PUBLISHED`; throws `409 Conflict: EXAM_NOT_ACTIVE` if closed.
      - `submitAttempt`: verifies parent exam is `PUBLISHED`; throws `409 Conflict: EXAM_CLOSED` if closed (unless already finalized, which returns stored score idempotently).
      - Deadline-triggered timeout in `saveAnswer`: evaluates auto-grading, commits `TIMED_OUT` settlement transaction to PostgreSQL, then throws `403 Forbidden: EXAM_DEADLINE_EXPIRED` (permanently resolving the rollback contradiction).
      - CAS updates in `saveAnswerCAS` and `finalizeAttemptCAS` enforce parent exam `status = 'PUBLISHED'`.
  - **Module Wiring:**
    - Registered `CBTGradebookIntegrationService` in `CBTModule` (`apps/api/src/modules/cbt/cbt.module.ts`), importing `GradebookConfigModule` for `ResultsEngineService`.
  - **Automated Verification & Reconciled Test Arithmetic:**
    - `cbt-gradebook-integration.unit.test.js`: **20/20 PASS** (100%), including 8 authoritative historical resolution tests.
    - `cbt-gradebook-stage1.integration.test.js`: **13/13 PASS** against `schoolos_v2_test` (100%), including post-exam arm transfers, withdrawn student ingestion, and ambiguous placement fail-closed behavior.
    - Regression suites: **8/8 PASS** security tests (`cbt-attempt-authorization.security.test.js`), **9/9 PASS** results engine unit tests, **12/12 PASS** grading scale tests.
    - **Total Passing Automated Suite:** **62/62 tests PASS** (100%).
    - **Test Arithmetic Explanation:** The prior summary referenced "45 tests passing", which was an inadvertent arithmetic typo for 55 ($16 + 10 + 8 + 9 + 12 = 55$). With the addition of 4 new historical resolution unit tests and 3 new integration tests in this acceptance reconciliation, the total is now **62 tests** ($20 + 13 + 8 + 9 + 12 = 62$).
    - **Database Connectivity:** Direct TCP loopback to PostgreSQL on `localhost:5432` requires unsandboxed execution mode (`BypassSandbox: true`) due to sandbox network isolation.
    - **Database Baseline & Zero-Migration Enforcement:** Zero schema changes or migrations introduced; `schoolos_v2_dev` strictly preserved at 21 tables; `schoolos_v2_test` verified at 46 tables. Discovered PostgreSQL partial unique index `student_enrollments_single_active_idx` on `(studentId, academicYearId) WHERE status = 'ACTIVE'`.
    - **Historical Enrollment Invariant:** Uses `[enrollmentDate, exitDate ?? Infinity)` matching attempt timestamp `attempt.startedAt`. The present-day `status === ACTIVE` tie-breaker was completely removed. Fails closed with `AMBIGUOUS_HISTORICAL_ENROLLMENT` on overlapping records; sets rollup status to `SYNC_PARTIAL` (never `FULLY_SYNCED`). Post-exam transfers to new class or arm are never written into the new cohort; scores are anchored strictly to the historical enrollment.
- [x] **Stage 2 (COMPLETED & VERIFIED — 2 NOV 2026): CBT Examination Lifecycle & Settlement Pipeline:**
  - **Shared Pure Objective Auto-Grading Engine (`apps/api/src/modules/cbt/utils/cbt-grading.util.ts`):**
    - Extracted pure function `gradeCBTAttempt(attempt, examContext)` returning `CBTGradingResult` with `totalScore`, `percentage`, `isPassed`, and per-question score breakdown (`awardedScore`, `isCorrect`).
    - Uses `Prisma.Decimal` with `ROUND_HALF_UP` to 2 decimal places, clamped strictly to $[0, \text{totalMarks}]$ and $[0, 100\%]$.
    - Guarantees complete mathematical and behavioral parity between autosave timeout settlement, candidate late submission, and administrative exam closure cutoff.
  - **Atomic Examination Closure with Hierarchical Row Locking (`CBTRepository.closeExam`):**
    - **Tier 1 Parent Lock:** `SELECT id, status, version, "totalMarks", "passMarks", "publishedPayload", "tenantId", "schoolId" FROM "acd_cbt_exams" WHERE id = $1 FOR UPDATE`. Serializes against all concurrent student answer saves (`FOR SHARE`), attempt submissions, and closure operations.
    - **Idempotency:** If the exam is already `CLOSED`, immediately returns the existing record without throwing, mutating attempts, or creating duplicate `CBTAuditLog` records.
    - **Compare-And-Swap (CAS) Version Guard:** If `expectedVersion` is supplied, validates that `exam.version === expectedVersion`; otherwise rejects with `409 Conflict: CONCURRENT_MUTATION_DETECTED`.
    - **Tier 2 Deterministic Attempt Locks:** Selects all `IN_PROGRESS` attempts belonging to the exam and locks them exclusively using `ORDER BY id ASC FOR UPDATE` to guarantee deadlock-free concurrency.
    - **Active Attempt Protection:** Separates unfinished attempts into expired ($serverNow \ge deadline$) vs unexpired ($serverNow < deadline$). If `!forceClose` and unexpired attempts exist, rejects closure with `409 Conflict: ACTIVE_ATTEMPTS_RUNNING`, returning `activeAttemptsCount` and `latestDeadline` while leaving the exam `PUBLISHED`.
    - **Attempt Settlement Pipeline:**
      - Expired attempts: automatically settled with `status = TIMED_OUT`, `submittedAt = deadline`, and objective auto-grading of saved answers against `publishedPayload`.
      - Forced closure unexpired attempts: settled with `status = TIMED_OUT`, `submittedAt = serverNow`, and objective auto-grading of saved answers.
      - Unattempted candidates and cancelled attempts: strictly protected and preserved without phantom attempts or status mutations.
    - **Atomic Status & Version Transition:** Updates parent exam `status = CLOSED`, increments `version`, and writes comprehensive `CBTAuditLog` record with `action = EXAM_CLOSED`, `actorUserId`, `actorRole`, `reason`, `settledAttemptsCount`, `expiredSettledCount`, `forcedSettledCount`, and `settledAttemptIds`.
  - **Service-Tier Authorization & Concurrency Resilience (`CBTExamService.closeExam`):**
    - **Administrative Force-Closure Gate:** Restricts `forceClose: true` strictly to authorized administrators (`SUPER_ADMIN`, `TENANT_ADMIN`, `SCHOOL_ADMIN`). Rejects teachers with `403 Forbidden: ADMINISTRATIVE_AUTHORITY_REQUIRED`.
    - **Mandatory Justification Gate:** Enforces non-empty reason of at least 5 characters (`reason.trim().length >= 5`) for forced closure; rejects with `400 BadRequest: FORCED_CLOSURE_REASON_REQUIRED`.
    - **Ordinary Closure Authorization:** For non-admin authors, verifies active primary teacher cohort assignment via `findPrimaryTeacherAssignment`; rejects unauthorized staff with `403 Forbidden`.
    - **Concurrency Resilience (`executeWithRetry`):** Wraps repository execution in bounded exponential backoff retry catching transient PostgreSQL errors `40P01` (deadlock detected) and `40001` (serialization failure).
  - **Controller Exposure (`CBTExamController.closeExam`):**
    - Updated `@Post(":id/close")` endpoint to parse `forceClose`, `reason`, and `expectedVersion` from body and pass to `CBTExamService`.
  - **Automated Verification:**
    - Dedicated Stage 2 integration test suite (`apps/api/test/cbt-exam-lifecycle-stage2.integration.test.js`): **11/11 PASS** (100%).
    - Zero regressions across existing suites: **73/73 tests PASS** (11 Stage 2 + 13 Stage 1 + 20 Gradebook unit + 8 security + 9 results engine + 12 grading scale).
    - Database safety verified: `schoolos_v2_dev` frozen at 21 tables; `schoolos_v2_test` at 46 tables; 0 migrations.
- [x] **Stage 3: CBT Integration Controller & Manual Re-sync API (COMPLETED & VERIFIED):**
  - **DTO Definition (`apps/api/src/modules/cbt/dto/sync-gradebook.dto.ts`):** Created `SyncGradebookDto` supporting optional `schoolId`, `overwriteManualOverrides`, `overrideReason`, and `classArmId`.
  - **Endpoint Implementation (`POST /api/v1/cbt/exams/:id/sync-gradebook`):** Exposed in `CBTExamController` with authenticated user context and school query parameter support.
  - **Service Authorization & Synchronization Gate (`CBTExamService.syncGradebook`):**
    - Resolves authoritative examination record from the database first, never trusting caller-supplied `schoolId`.
    - Independently validates caller's tenant membership and active school access against the exam's authoritative `exam.schoolId` and `exam.tenantId`.
    - Rejects forged or mismatched `schoolId` and cross-school / cross-tenant requests.
    - Rejects non-closed examinations with `400 BadRequest: EXAM_NOT_CLOSED`.
    - Restricts synchronization access to authorized administrators (`SUPER_ADMIN`, `TENANT_ADMIN`, `SCHOOL_ADMIN`) and primary teacher authors holding active assignments; strictly rejects principal-only users and non-authors with `403 Forbidden: AUTHOR_OR_ADMIN_REQUIRED`.
    - **Administrative Manual Override Restriction:** `overwriteManualOverrides: true` is strictly restricted to administrative roles (`SUPER_ADMIN`, `TENANT_ADMIN`, `SCHOOL_ADMIN`). Teacher-authors can synchronize while preserving manual overrides, but are rejected with `403 Forbidden: ADMIN_OVERRIDE_REQUIRED` if they attempt to overwrite manual overrides, even with a reason provided.
    - Mandatory override justification: explicit override by administrator requires `overrideReason.trim().length >= 5`; otherwise rejects with `400 BadRequest: OVERRIDE_REASON_REQUIRED`.
    - Subordinate delegation: calls `CBTGradebookIntegrationService.syncGradebookForExam` without duplicating score-writing logic.
    - Gradebook lock protection: rejects synchronization with `409 Conflict: GRADEBOOK_LOCKED` on `SUBMITTED`, `APPROVED`, or `PUBLISHED` gradebook workflows.
  - **Phase 1 to Phase 2 Automatic Trigger (`CBTExamService.closeExam`):**
    - Following successful Phase 1 exam closure and attempt settlement transaction commit, automatically invokes Phase 2 score ingestion if `exam.assessmentComponentId` is configured.
    - Try/catch isolation ensures Phase 1 closure is never rolled back if Gradebook locks or downstream issues occur.
    - Populates and returns `syncResult?: IngestionResult` in `ExamCloseResult`.
  - **Automated Verification:**
    - Dedicated Stage 3 integration test suite (`apps/api/test/cbt-gradebook-stage3.integration.test.js`): **15/15 PASS** (100%).
    - Full regression suites across system: **88/88 tests PASS** (15 Stage 3 + 11 Stage 2 + 13 Stage 1 + 20 Gradebook unit + 8 security + 9 results engine + 12 grading scale).
    - Database safety verified: `schoolos_v2_dev` frozen at 21 tables; `schoolos_v2_test` at 46 tables; 0 migrations.
- [x] **Stage 4: Gradebook Matrix CBT Provenance Exposure & Override Handling:** COMPLETED & VERIFIED (3 November 2026).
  - **Backend Matrix Ingestion Contract (`TeacherGradebookService.getMatrix`):**
    - Exposes authoritative `provenance` field (`MANUAL`, `CBT`, `CBT_MANUAL_OVERRIDE`) in `scores[componentId].provenance`.
    - Safe null/unentered score handling: unentered cells remain undefined/null without provenance distortion or phantom record creation.
  - **Atomic Manual Override Transition (`TeacherGradebookService.saveDraft`):**
    - Inside parent class row-locked transaction (`lockParentClass`), mutations to scores with `provenance === ScoreProvenance.CBT` atomically transition `provenance` to `ScoreProvenance.CBT_MANUAL_OVERRIDE`.
    - Mutations to `MANUAL` scores remain strictly `ScoreProvenance.MANUAL`.
    - Brand new scores are initialized with `ScoreProvenance.MANUAL`.
    - Client-supplied provenance is completely ignored (backend determines transitions strictly from persisted DB state).
    - Transitions are audited in `ScoreAuditLog` with explicit reason (`"Teacher draft score edit (CBT manual override)"`).
    - Optimistic concurrency versioning (`expectedVersion`) and Gradebook submission locks (`GRADEBOOK_LOCKED` on `SUBMITTED`, `APPROVED`, `PUBLISHED`) strictly enforced.
  - **Subsequent CBT Synchronization Invariants:**
    - Subsequent `syncGradebook` runs preserve `CBT_MANUAL_OVERRIDE` scores by default (reported as `SKIPPED_OVERRIDE`, scores unmodified).
    - Teacher authors cannot overwrite manual overrides (rejected with `403 Forbidden: ADMIN_OVERRIDE_REQUIRED`).
    - Authorized administrators (`SUPER_ADMIN`, `TENANT_ADMIN`, `SCHOOL_ADMIN`) can explicitly overwrite overrides with mandatory justification (`overrideReason >= 5 chars`), resetting provenance back to `CBT` with an audit log trail.
  - **Frontend Matrix UI Integration (`apps/web/src/components/gradebook/GradebookScoreMatrix.tsx`):**
    - TypeScript interfaces (`CellScoreState`, `StudentRow`) updated with `provenance?: 'MANUAL' | 'CBT' | 'CBT_MANUAL_OVERRIDE'`.
    - Discrete SchoolOS v2 teal badge for `CBT` (`rgba(20, 184, 166, 0.15)` bg, `#2DD4BF` text, border `rgba(45, 212, 191, 0.3)`).
    - Discrete SchoolOS v2 gold/amber badge for `CBT (Edited)` (`rgba(245, 158, 11, 0.15)` bg, `#FBBF24` text, border `rgba(251, 191, 36, 0.35)`).
    - Clean default for `MANUAL` (no badge noise).
    - Added provenance and status legend bar beneath the matrix table.
  - **Automated Verification:**
    - Dedicated Stage 4 integration test suite (`apps/api/test/cbt-gradebook-stage4.integration.test.js`): **15/15 PASS** (100%).
    - Full regression suites across system: **103/103 tests PASS** (15 Stage 4 + 15 Stage 3 + 11 Stage 2 + 13 Stage 1 + 20 CBT Unit + 8 Security + 9 Results Engine + 12 Grading Scale).
    - Database safety verified: `schoolos_v2_dev` frozen at 21 tables; `schoolos_v2_test` at 46 tables; 0 migrations.
    - Zero build errors in `@schoolos/api` (`tsc`) and `@schoolos/web` (`tsc --noEmit`).
- [x] **Stage 5: Comprehensive Automated Integration & Concurrency Test Suites:** COMPLETED & VERIFIED (3 November 2026).
  - **Dedicated E2E Suite (`apps/api/test/cbt-gradebook-integration.e2e.test.js`):** 24/24 passing tests covering the complete Section 14 test matrix:
    - *Closed-Examination Enforcement (Tests 1–4):* `saveAnswer` rejected with `409 EXAM_NOT_ACTIVE`; `submitAttempt` returns 200 OK idempotently on settled attempt; `submitAttempt` rejected with `409 EXAM_CLOSED` on unfinalized attempt; atomic CAS predicates (`saveAnswerCAS` and `finalizeAttemptCAS`) verify parent exam status and block concurrent writes.
    - *Active-Attempt Settlement (Tests 5–7):* Automatic settlement of deadline-expired in-progress attempts on closure (`TIMED_OUT`); ordinary closure rejected with `409 ACTIVE_ATTEMPTS_RUNNING` when unexpired attempts exist; administrative forced closure (`forceClose: true`) terminates at `serverNow` with `CBTAuditLog`.
    - *Forced-Closure RBAC (Tests 8–9):* Non-admin teacher attempting `forceClose: true` is rejected with `403 ADMINISTRATIVE_AUTHORITY_REQUIRED`; administrator with active access succeeds with valid justification ($\ge 5$ characters).
    - *Functional Ingestion & Scaling (Tests 10–14):* Proportional score scaling `(raw / total) * maxScore`; zero score (0.00 / total $\to$ 0.00 scaled); perfect score (total / total $\to$ maxScore); fractional half-up rounding (`ROUND_HALF_UP` to 2 decimal places); unattempted candidate handling (`score: null`, zero penalty, `isAbsent: false`).
    - *Eligibility & Locks (Tests 15–17):* Missing assessment component configuration rejects ingestion; locked gradebook rejection (`409 GRADEBOOK_LOCKED` on `SUBMITTED`, `APPROVED`, `PUBLISHED`); component scope mismatch rejection (`422 COMPONENT_SCOPE_MISMATCH`).
    - *Idempotency, Retries & Concurrency (Tests 18–20):* Repeated sync execution creates zero duplicate score rows and zero duplicate audit logs; simultaneous sync and draft save serialized via parent Class mutex lock (`lockParentClass`); atomic transaction rollback on simulated fault with zero partial score persistence.
    - *Override Protection & Cancellation (Tests 21–22):* Subsequent CBT sync preserves `CBT_MANUAL_OVERRIDE` score and surfaces `SKIPPED_OVERRIDE`; attempt cancellation resets Gradebook score to `null` while strictly preserving `provenance = CBT`.
    - *Recalculation & Security (Tests 23–24):* Automatic `SubjectResult` recalculation (total score, letter grade, remark, rankings); cross-tenant and cross-school synchronization access strictly rejected.
  - **Full Automated Regression Battery:** **127 / 127 tests passing (100%)** across 9 test files:
    - Stage 5 Comprehensive E2E Suite (`apps/api/test/cbt-gradebook-integration.e2e.test.js`): **24/24 PASS**
    - Stage 4 Gradebook Matrix Suite (`apps/api/test/cbt-gradebook-stage4.integration.test.js`): **15/15 PASS**
    - Stage 3 Integration Suite (`apps/api/test/cbt-gradebook-stage3.integration.test.js`): **15/15 PASS**
    - Stage 2 Lifecycle Suite (`apps/api/test/cbt-exam-lifecycle-stage2.integration.test.js`): **11/11 PASS**
    - Stage 1 Core Suite (`apps/api/test/cbt-gradebook-stage1.integration.test.js`): **13/13 PASS**
    - CBT Gradebook Unit Suite (`apps/api/test/cbt-gradebook-integration.unit.test.js`): **20/20 PASS**
    - Dedicated Security Suite (`apps/api/test/cbt-attempt-authorization.security.test.js`): **8/8 PASS**
    - Results Engine Unit Suite (`apps/api/test/results-engine.unit.test.js`): **9/9 PASS**
    - Grading Scale Unit Suite (`apps/api/test/grading-scale-validation.unit.test.js`): **12/12 PASS**
  - **Database Baseline Invariants:** `schoolos_v2_dev` strictly preserved at 21 tables; `schoolos_v2_test` at 46 tables; 0 schema migrations.
  - **Build Verification:** `@schoolos/api` (`tsc`) and `@schoolos/web` (`tsc --noEmit`) pass cleanly with 0 errors.
- [x] **Stage 6: CBT Studio Sync Status Indicators, Reconciliation Breakdown & Manual Synchronization Interface:** COMPLETED & VERIFIED (3 November 2026).
  - **Backend Read-Only Sync-Status Endpoint (`GET /api/v1/cbt/exams/:id/sync-status`):**
    - Implemented in `CBTExamController` and `CBTExamService.getSyncStatus`.
    - 100% read-only, non-mutating query resolving candidate-by-candidate reconciliation via `CBTGradebookIntegrationService.reconcileCandidates`.
    - Handles unlinked examinations cleanly, returning `status: "NOT_LINKED"` with empty metrics without crashing or erroring.
    - Resolves authoritative examination record from the database first, strictly rejecting foreign tenants (`403 Forbidden`) and cross-school / mismatched school IDs (`404 CBT_EXAM_NOT_FOUND`).
    - Gated strictly to authorized administrators (`SUPER_ADMIN`, `TENANT_ADMIN`, `SCHOOL_ADMIN`) and primary teacher authors holding active assignments; rejects unauthorized staff with `403 Forbidden`.
  - **CBT Studio Status Indicators & Reconciliation Metrics (`apps/web`):**
    - Created `CBTSyncStatusPill` (`apps/web/src/components/cbt/CBTSyncStatusPill.tsx`) with all 5 status presentations (`FULLY_SYNCED`, `SYNCED_WITH_MANUAL_OVERRIDES`, `SYNC_PARTIAL`, `SYNC_PENDING`, `NOT_LINKED`), responsive color tokens, and compact mode for card lists.
    - Displayed `CBTSyncStatusPill` in the exam detail header when an exam is `CLOSED` and in left-hand exam list items for `CLOSED` exams.
    - Created `CBTSyncResultBanner` (`apps/web/src/components/cbt/CBTSyncResultBanner.tsx`) displaying candidate breakdown metrics (Synced, Overrides, Unattempted, Cancelled, Issues) and a collapsible candidate issue inspector with actionable remediation guidance for cohort mismatches or ambiguous enrollments.
  - **Manual Synchronization Interface (`apps/web/src/components/cbt/CBTSyncModal.tsx`):**
    - Action button in exam detail header dynamically displays "Sync to Gradebook" for pending/partial exams or "Re-sync Gradebook" for fully synced exams.
    - Modal features role-aware administrative overwrite checkbox: visible only to administrators (`isAdmin: true`), strictly hidden for teachers.
    - Mandatory justification textarea requiring $\ge 5$ trimmed characters with live counter and double-submission protection (disabled submit button and loading spinner during submission).
    - Human-friendly translation of backend error codes (`GRADEBOOK_LOCKED`, `COMPONENT_SCOPE_MISMATCH`, `AUTHOR_OR_ADMIN_REQUIRED`, `ADMIN_OVERRIDE_REQUIRED`, `OVERRIDE_REASON_REQUIRED`).
  - **Automated Verification:**
    - Dedicated Stage 6 integration test suite (`apps/api/test/cbt-gradebook-stage6.integration.test.js`): **16/16 PASS** (100%).
    - Dedicated Stage 6 frontend component & logic suite (`apps/web/test/cbt-sync-ui.frontend.test.mjs`): **5/5 PASS** (100%).
    - Selected regression battery: **148/148 PASS** across 11 targeted test suites (16 Stage 6 Integration + 5 Stage 6 Frontend + 24 Stage 5 E2E + 15 Stage 4 + 15 Stage 3 + 11 Stage 2 + 13 Stage 1 + 20 Gradebook Unit + 8 Security + 9 Results Engine + 12 Grading Scale). Note: this represents exhaustive regression across all 11 CBT-to-Gradebook suites, not a whole-monorepo run.
    - Multi-arm reconciliation coverage observation: Stage 6 verified the arm summary aggregation contract on the primary cohort in the response payload structure and frontend banner (`CBTSyncResultBanner`), while dual-arm concurrent cohort isolation and transactional multi-arm isolation was proven and verified in Stages 1 and 5 (Stage 1 Test 11, Stage 5 Tests 19 & 21).
    - Database baseline evidence & verification status:
      - Schema stability: `packages/database/prisma/schema.prisma` is completely unmodified; zero migrations have been generated.
      - Historical baseline evidence & Live verification: Verified live table counts: exactly 21 for `schoolos_v2_dev`, exactly 46 tables and 17 migration rows (15 finished rows and 2 failed unfinished rows; preserved as-is without modification or deletion) for `schoolos_v2_test`, and 0 test tenant residue (verified: 0 records in both protected databases for slug `stage6-sync-tenant` and slug `disposable-sync-tenant`).
    - Zero build errors in `@schoolos/api` (`tsc`) and `@schoolos/web` (`tsc --noEmit`).
  - **Stage 6 Owner Browser Acceptance Walkthrough (FULLY EXECUTED & PASSED 5 NOV 2026):**
    - `TC-BRW-G6-A` (CBT Studio Sync Status & Reconciliation Metrics): **PASS** (Owner verified: Header displays emerald `Fully Synced`, left list displays compact `Synced`, banner renders candidate metrics `Synced: 1, Overrides: 0, Unattempted: 1, Total: 2`).
    - `TC-BRW-G6-B(1)` (Sync Confirmation Modal Metadata Inspection): **PASS** (Owner verified: Modal displays accurate title, exam title, linked component `STAGE 5D TEST EXAM COMPONENT (Max: 20 pts)`, cohort, candidate counts, and scaling policy).
    - `TC-BRW-G6-B(2)` (Score Synchronization Execution): **PASS**
      - *Browser UI Execution:* **PASS** (Chrome CDP genuine browser walkthrough: Authenticated as `sync.admin@schoolos.test` on `/dashboard/cbt/exams`, selected exam, opened sync modal, verified `#overwrite-overrides-checkbox` present. Checked toggle: `#override-reason-textarea` rendered. Validation verified: `< 5` characters strictly disabled `#confirm-sync-btn`; entering valid justification `Administrative committee recount and score reconciliation` reactively enabled submit. Submitted synchronization: modal closed and banner rendered with metrics `Synced: 2, Overrides Preserved: 0, Unattempted: 1, Total Candidates: 4`. Navigated to `/dashboard/teacher-assignments`, opened Gradebook matrix modal, and verified Marie Curie's score reset from 18.00 to 10.00, provenance badge reset to `CBT`, and ResultsEngine derived total recalculated to 50.00% Grade C Credit. Database audit verified: exactly 2 logs, second log has `actorRole = SCHOOL_ADMIN`, `student = Marie Curie`, `previousScore = 18.00`, `newScore = 10.00`, justification verified).
      - *Isolated API / Integration Execution:* **PASS** (Fully verified against disposable database clone `schoolos_v2_disposable_e2e`).
    - `TC-BRW-G6-C` (Admin Manual-Override Gate & Justification Validation): **PASS** (Owner verified: Admin overwrite toggle revealed textarea; live counter displayed `5 / 5 min chars` in green; submit button reactively enabled only at >= 5 characters; administrative sync reset manual override from 18.00 to 10.00 with provenance `CBT`; ResultsEngine derived total recalculated to 50.00 `C`; audit log written with actor role `SCHOOL_ADMIN`).
    - `TC-BRW-G6-D(1)` (Teacher Boundary & Modal Inspection): **PASS** (Owner verified: Teacher view confirmed: administrative tabs hidden; `Re-sync Gradebook` modal rendered with administrative overwrite section 100% absent).
    - `TC-BRW-G6-D(2)` (Teacher Score Synchronization Execution): **PASS**
      - *Browser UI Execution:* **PASS** (Chrome CDP genuine browser walkthrough: Authenticated as `sync.teacher@schoolos.test` on `/dashboard/cbt/exams`, selected exam, opened sync modal, verified `#overwrite-overrides-checkbox` strictly absent. Confirmed synchronization: modal closed and banner rendered with metrics `Synced: 1, Overrides Preserved: 1, Unattempted: 1, Total Candidates: 4`. Toggled reconciliation issues list: verified Galileo Galilei displayed under `AMBIGUOUS_ENROLLMENT` with explanation `Authoritative historical enrollment resolution failed: AMBIGUOUS_HISTORICAL_ENROLLMENT. CBT attempt and score preserved; sync blocked without guessing.`. Navigated to `/dashboard/teacher-assignments`, opened Gradebook matrix modal, and verified Isaac Newton ingested at 20.00 / 100.00% / Grade A Distinction with provenance `CBT`; Marie Curie manual override 18.00 strictly preserved with `CBT (Edited)` badge; Albert Einstein unattempted with empty score; Galileo Galilei present on active class roster but 0 scores written by CBT sync (score input cell strictly empty `—`, incomplete status, historical cohort ambiguity safely guarded without guessing). Database audit verified: exactly 1 log, `actorRole = TEACHER`, `student = Isaac Newton`, `previousScore = null` (distinguished from 0.00), `newScore = 20.00`).
      - *Isolated API / Integration Execution:* **PASS** (Fully verified against disposable database clone `schoolos_v2_disposable_e2e`).
    - `TC-BRW-G6-E` (Responsive Layout & Light/Dark Theme Validation): **PASS** (Owner verified: `#theme-toggle` confirmed in root layout header at `top: 1rem; right: 1.5rem`; desktop layout, metrics grid, and modal fit without overflow).
  - **Stage 6 Acceptance Disposition:** **FULL OWNER ACCEPTANCE — COMPLETE & FORMALLY CLOSED (5 NOVEMBER 2026).** All seven browser acceptance checks (`TC-BRW-G6-A`, `TC-BRW-G6-B(1)`, `TC-BRW-G6-B(2)`, `TC-BRW-G6-C`, `TC-BRW-G6-D(1)`, `TC-BRW-G6-D(2)`, `TC-BRW-G6-E`) have PASSED with genuine browser-level execution, captured artifact screenshots, and end-to-end database provenance/audit evidence.
  - **Arm-Level vs. Exam-Level Status Aggregation Reconciliation:**
    - *Reconciliation Rule:* In `CBTGradebookIntegrationService.reconcileCandidates`, status aggregation operates on two distinct scopes:
      1. *Arm-Level Status:* Calculated strictly per cohort arm based on candidates whose authoritative historical enrollment places them in that arm. For Gold Arm (`arm-s6-gold`), all 3 enrolled candidates are accounted for: Student 1 (synced), Student 2 (unattempted), Student 3 (synced after admin override). With 0 issues and 0 unreconciled scores in that cohort, Gold Arm transitions to `FULLY_SYNCED`.
      2. *Exam-Level Status:* Aggregates across the entire examination cohort (all class arms plus unassigned candidates). Candidates whose historical enrollment cannot be authoritatively resolved without guessing (Student 4, triggering `AMBIGUOUS_HISTORICAL_ENROLLMENT`) are placed into the `"Unassigned Cohort"` summary (`classArmId: null`) with `issueCount = 1`, `unreconciledCount = 1`. Under the contract rule (`if (totalIssues > 0 || totalUnreconciled > 0) overallStatus = (totalSynced + totalSkippedOverrides > 0) ? "SYNC_PARTIAL" : "SYNC_PENDING"`), the presence of any unresolved candidate in any cohort prevents the overall examination from becoming `FULLY_SYNCED`.
      3. *Architectural Invariant:* Arm-level status reflects the local synchronization health of students authoritatively belonging to that arm; exam-level status fails closed across all cohorts. Both statuses are mathematically and architecturally consistent.
      4. *Active Roster Scope vs. Historical Exam Scope:* Galileo Galilei (`STU_SYNC_04`) holds an `ACTIVE` current enrollment in Gold Arm (Enrollment B: `status: ACTIVE`), so he legitimately appears on the teacher's active Gradebook matrix roster (`TeacherGradebookRepository.getEnrolledStudents`). However, because his historical enrollment during the exam window was ambiguous (overlapping Enrollment A: `TRANSFERRED` until 2026-10-20 and Enrollment B: `ACTIVE` from 2026-09-15), CBT synchronization strictly failed closed with `AMBIGUOUS_HISTORICAL_ENROLLMENT` and refused to ingest his CBT attempt score (15.00). His Gradebook score input therefore remained completely blank (`—`) and 0 scores were written, proving that CBT sync guarded the cohort boundary without guessing while preserving the teacher's active roster.
  - **Disposable Database Clone Evidence Record:**
    - Disposable PostgreSQL clone `schoolos_v2_disposable_e2e` created from `schoolos_v2_test` via `pg_dump -F c` and `pg_restore`.
    - Verified clone integrity: exactly 46 base tables, matching unique partial index `student_enrollments_single_active_idx`.
    - Verified migration history: exactly 17 migration rows, comprising 15 finished migrations and 2 historical unfinished migration rows (preserved as-is without repair or modification).
    - Isolated UUID-compliant fixtures created exclusively in the disposable clone (Tenant with slug `stage6-sync-tenant`, School, Admin, Teacher, Class, Arm, Subject, Component, Exam, and 4 candidate students).
    - Full synchronization sequence executed via genuine Chrome browser and verified via API and database: Teacher ordinary sync, Admin override replacement, idempotency repeat, audit log creation, Results Engine derived totals recalculation, and Teacher Gradebook matrix endpoint verification.
    - Captured browser screenshots saved in artifact directory:
      - `TC_BRW_G6_01_teacher_exam_selected.png` (Teacher view on `/dashboard/cbt/exams`, exam selected)
      - `TC_BRW_G6_02_teacher_modal_no_admin_toggle.png` (Teacher sync modal with overwrite toggle strictly absent)
      - `TC_BRW_G6_03_teacher_sync_result_with_issues.png` (Teacher sync result banner and expanded issues list with Galileo Galilei `AMBIGUOUS_ENROLLMENT`)
      - `TC_BRW_G6_04_teacher_gradebook_matrix_scores.png` (Gradebook matrix modal on `/dashboard/teacher-assignments` showing Newton 20.00 `CBT`, Curie 18.00 `CBT (Edited)`, Einstein empty, Galileo empty)
      - `TC_BRW_G6_05_admin_sync_modal_with_justification.png` (Admin sync modal with overwrite checkbox checked and valid justification)
      - `TC_BRW_G6_06_admin_sync_completed_banner.png` (Admin sync result banner reporting 2 Synced, 0 Overrides Preserved, 1 Unattempted, 4 Total)
      - `TC_BRW_G6_07_admin_gradebook_matrix_recalculated.png` (Gradebook matrix modal showing Marie Curie reset to 10.00 `CBT` and recalculated to 50.00% Grade C)
    - API server connection cleanly restored to `schoolos_v2_test` on port 3005 (`/api/v1/health` confirmed `database: "schoolos_v2_test"`).
    - Disposable database clone `schoolos_v2_disposable_e2e` and temporary dump file safely dropped.
    - Protected databases verified untouched: `schoolos_v2_dev` (21 tables) and `schoolos_v2_test` (46 tables, 17 migration rows, 0 test tenant residue for slug `stage6-sync-tenant` or `disposable-sync-tenant`).
    - Zero Prisma migrations and zero schema changes performed.
- [x] **Stage 7: Manual Browser Acceptance Verification & Final Ledger Seal:** COMPLETED & SEALED (5 November 2026).
  - Reconciled full multi-stage acceptance ledger across all seven stages (Stages 1–7) of Step 5G.
  - Reused accepted Stage 6 browser walkthrough evidence: All 7 browser test cards (`TC-BRW-G6-A`, `TC-BRW-G6-B(1)`, `TC-BRW-G6-B(2)`, `TC-BRW-G6-C`, `TC-BRW-G6-D(1)`, `TC-BRW-G6-D(2)`, `TC-BRW-G6-E`) passed with genuine headless Chrome browser execution, captured artifact screenshots (`TC_BRW_G6_01` through `TC_BRW_G6_07`), and verified database provenance/audit records. Zero browser tests remain unexecuted or outstanding.
  - Verified full regression suite across Step 5G: **148/148 automated tests passing (100%)** across 11 targeted test suites, 0 compiler errors in `@schoolos/api` (`tsc`) and `@schoolos/web` (`tsc --noEmit`).
  - Verified database baseline stability: `schoolos_v2_dev` frozen at 21 tables; `schoolos_v2_test` frozen at 46 tables, 17 migration rows, 0 test tenant residue. Zero migrations and zero schema alterations performed.
  - Final Step 5G Disposition: **STEP 5G (STAGES 1 THROUGH 7) IS 100% COMPLETE, FULLY ACCEPTED, AND FORMALLY SEALED.**

---

## 16. Implementation Gate & Strict Stop Condition

> [!IMPORTANT]
> **STEP 5G STATUS — 100% COMPLETED, FORMALLY ACCEPTED, AND SEALED (5 NOVEMBER 2026):**  
> All seven stages of Step 5G (Stages 1 through 7) have been fully implemented, verified, regression-tested, browser-accepted, and sealed.  
> Following the owner's ordered completion directive:  
> 1. **Priority 1 (Sealed):** Step 5G is 100% complete and closed.  
> 2. **Priority 2 (Next Authorized Milestone):** Five Deferred Step 5D Browser Acceptance Obligations (`TC-BRW-A7`, `TC-BRW-B3`, `TC-BRW-E3`, `TC-BRW-F1`, `TC-BRW-F3`). Strictly pending explicit owner authorization.  
> 3. **Priority 3 (Deferred):** Post-Step-5G Gradebook Requirements (3A: Paper Exam / Manual Score Entry, 3B: School-Branded Report Cards, 3C: Individualized Student Performance Comments). Strictly deferred pending Priority 2 completion.
