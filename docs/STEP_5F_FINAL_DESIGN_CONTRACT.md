# SchoolOS v2 — Step 5F: Computer-Based Testing (CBT) Examination Engine — Final Design Contract

> **DOCUMENT STATUS:** **AUTHORITATIVE DESIGN CONTRACT (STAGE 1 PRE-IMPLEMENTATION CHECKS SEALED)**  
> **Legacy Reference Path:** `C:\Users\gbemi\OneDrive\Desktop\schoolOS` (Audited & Verified, Read-Only)  
> **Target SchoolOS v2 Path:** `C:\Users\gbemi\OneDrive\Desktop\schoolOS-v2` (Active Workspace)  
> **Preceding Baseline:** Branch `main` at commit [`68874d7`](file:///c:/Users/gbemi/OneDrive/Desktop/schoolOS-v2) (`docs(cbt): seal Step 5F Stage 1 pre-implementation checks, schema alignment, and outcome matrix`)  
> **Scope Boundary:** Architectural contract and specification only. **No feature implementation, source code edits, Prisma schema alterations, migrations, database writes, or test executions are authorized by this document.**

---

## 1. Executive Summary & Canonical Roadmap Alignment

### 1.1 Objective & Decoupled Domain Architecture
Step 5F introduces the **Computer-Based Testing (CBT) Examination Engine** in SchoolOS v2. It establishes an independent, secure, and responsive digital assessment platform that supports objective question authoring, student sitting, server-authoritative timer enforcement, deterministic randomization, and instant auto-grading.

In strict adherence to the platform's modular architecture:
- **Step 5F is strictly decoupled from the Gradebook.** Step 5F manages the creation, sitting, and objective scoring of exams. It does **not** write to or modify `AssessmentScore` or `SubjectResult` records.
- **Compilation into the Gradebook is Step 5G.** The downstream pipeline that ingests completed CBT scores into the Gradebook (anchoring 1:1 to an `AssessmentComponent`, setting `provenance = CBT`, and honoring `CBT_MANUAL_OVERRIDE`) is isolated to Step 5G.

```mermaid
flowchart TD
    subgraph Step5F["Step 5F: CBT Examination Engine (In Scope)"]
        direction TB
        AUTH[Authoring Studio: Admin / Primary Assigned Teacher] --> EXAM[CBTExam Definition: Single Attempt, Scoped by Class/Arm]
        EXAM --> QUES[CBTQuestions: SINGLE_CHOICE, MULTIPLE_CHOICE, TRUE_FALSE]
        QUES --> SNAP[Publication & Snapshot Compiler]
        SNAP -->|Authoritative Snapshot| PUB[publishedPayload: Answer Keys Server-Only]
        SNAP -->|Sanitized Snapshot| PRES[presentationPayload: Answer Keys Strictly Stripped]
        PRES --> SEED[Deterministic Seed: HMAC_SHA256(attemptId, studentId / questionId)]
        SEED --> RUNNER[Student Test Runner: Informational Countdown Timer & Drawer]
        RUNNER -->|Autosave Heartbeat| CAS[Atomic CAS Versioned Answer Persistence]
        RUNNER -->|Submit / Strict Deadline| ENGINE[Server-Side Objective Marking Engine]
        ENGINE --> ATTEMPT[CBTAttempt Sealed: Total Score, Percentage, Status: SUBMITTED / TIMED_OUT]
    end

    subgraph Step5G["Step 5G: CBT Ingestion Pipeline (Future Boundary)"]
        ATTEMPT -.->|Closed Exam Compilation| COMPILER[CBT Score Ingestion Compiler]
        COMPILER -.->|provenance: CBT| GB[Gradebook AssessmentScore: Step 5E Accepted Tables]
    end
```

### 1.2 Migration History Forensic Reconciliation & Database Baselines
A read-only forensic query of the `_prisma_migrations` catalog across both databases establishes the exact historical baseline:

1. **`schoolos_v2_test` Catalog Reconciliation:**
   - Physical table count: **39 tables**.
   - Migration directories on disk (`packages/database/prisma/migrations/`): **exactly 13 directories**.
   - Total rows in `_prisma_migrations`: **15 records**.
   - **Audit Reconciliation of Rows 13, 14, and 15:**
     - Rows 1 through 12: Migrations applied cleanly (`finished_at IS NOT NULL`, `applied_steps_count: 1`, `rolled_back_at: null`).
     - Row 13: `20261025120000_add_gradebook_and_academic_results` | `finished_at: null` | `rolled_back_at: Sun Oct 25 2026 13:12:08 GMT+0100` | `applied_steps_count: 0`.
     - Row 14: `20261025120000_add_gradebook_and_academic_results` | `finished_at: null` | `rolled_back_at: Sun Oct 25 2026 13:17:51 GMT+0100` | `applied_steps_count: 0`.
     - Row 15: `20261025120000_add_gradebook_and_academic_results` | `finished_at: Sun Oct 25 2026 13:19:19 GMT+0100` | `rolled_back_at: null` | `applied_steps_count: 1`.
   - **Conclusion:** The two additional rows in `_prisma_migrations` represent historical rolled-back attempts of the Gradebook migration recorded by the Prisma CLI during Step 5E development. The number of **active, successfully applied migrations is exactly 13**, matching the 13 migration folders on disk 1:1. Zero database repair or mutation is required.
2. **`schoolos_v2_dev` Frozen Baseline:**
   - Physical table count: **21 tables**.
   - Migration count: **5 migrations** (`finished_at IS NOT NULL`, `rolled_back_at: null`).
   - Status: Completely untouched and strictly frozen.
3. **Verified Test Database Backup:**
   - File path: `scratch/backups/schoolos_v2_test_pre_cleanup_2026-10-25T08-15-18-181Z.dump`
   - Size: 290,582 bytes (verified present and intact on disk).

---

## 2. Core Architectural Policies & Decisions

### 2.1 Multi-Tenant Scoping & Campus Scope Resolution
- Every CBT entity (`CBTExam`, `CBTAttempt`) is strictly scoped by compound foreign keys:
  - `tenantId` (Tenant isolation)
  - `schoolId` (School institution)
  - `academicYearId` & `termId` (Temporal academic boundary)
  - `subjectId` (Academic subject)
- **Targeting Boundaries:**
  - `classId`: Limits exam to an entire grade level (e.g. `SS1`).
  - `classArmId`: Limits exam to a specific arm (e.g. `SS1-Gold`).
- **Campus Scope Resolution (Resolution of `CBTExam.campusId`):**
  - In SchoolOS v2, `Class` is school-wide. Physical campus sites are modeled via `ClassArm.campusId` and `StudentEnrollment.campusId`.
  - Neither `AssessmentComponent` nor `GradebookSubmission` stores an independent `campusId` column.
  - Storing `campusId` on `CBTExam` introduces redundant data that can conflict with `ClassArm.campusId` (e.g., an exam assigned to an arm on Campus A having `exam.campusId` set to Campus B).
  - **Authoritative Rule:** `CBTExam` does **not** store an independent `campusId` field.
    - If `classArmId` is specified, campus scope is derived authoritatively from `ClassArm.campusId`.
    - If `classArmId` is null, the exam is class-wide and eligible across all campuses where arms of that class operate.
    - Candidate student eligibility is verified through `StudentEnrollment.campusId` matching `ClassArm.campusId`.

### 2.2 Complete Server-Side Authorization Specifications (Zero Client Trust)
Under no circumstances does the server trust client-supplied IDs as proof of authority. All checks query authoritative database records:

1. **Authenticated User School & Tenant Context:**
   - Evaluated from verified JWT claims (`user.sub`, `req.workspace.tenantId`, `req.workspace.schoolId`).
   - Cross-referenced against `UserSchoolAccess` and `TenantMembership` to confirm `status = ACTIVE`.
2. **Teacher Authorization & PRIMARY Role Gate:**
   - Authoritative staff profile lookup:
     ```typescript
     const staff = await prisma.staffProfile.findFirst({
       where: { tenantId, schoolId, userId, status: StaffStatus.ACTIVE },
       include: { primaryCampus: true, campusAllocations: true }
     });
     if (!staff) throw new ForbiddenException("Active staff profile not found");
     ```
   - Active subject assignment lookup:
     ```typescript
     const assignment = await prisma.teacherSubjectAssignment.findFirst({
       where: {
         tenantId, schoolId, staffProfileId: staff.id,
         academicYearId: exam.academicYearId,
         subjectId: exam.subjectId,
         classId: exam.classId,
         status: AssignmentStatus.ACTIVE,
         OR: [
           { classArmId: exam.classArmId || null },
           { classArmId: null }
         ]
       }
     });
     if (!assignment) throw new ForbiddenException("Teacher lacks active subject assignment for this cohort");
     ```
   - **PRIMARY Teacher Role Gate:**
     - Creating, editing, publishing, or closing an exam is strictly restricted to PRIMARY teachers:
       `if (assignment.role !== AssignmentRole.PRIMARY) throw new ForbiddenException("Only the primary subject teacher or an administrator may author or publish exams.");`
     - Assistant teachers (`AssignmentRole.ASSISTANT`) are restricted to read-only viewing of exam drafts and student attempt summaries.
   - **Campus Allocation Gate:**
     - If `exam.classArmId` is set, the arm's campus (`ClassArm.campusId`) must match `staff.primaryCampusId` or an active entry in `staff.campusAllocations`.
   - **Class-Wide Assignment Scope:**
     - A teacher with `classArmId = null` holds a class-wide assignment. However, this authorizes action only within their allocated campus(es). It does not bypass campus allocation.
3. **Student Authorization & Enrollment Matching:**
   - Authoritative student profile lookup:
     ```typescript
     const student = await prisma.student.findFirst({
       where: { tenantId, schoolId, userId, status: StudentStatus.ACTIVE }
     });
     if (!student) throw new ForbiddenException("Active student profile not found");
     ```
   - Active enrollment lookup:
     ```typescript
     const enrollment = await prisma.studentEnrollment.findFirst({
       where: {
         tenantId, schoolId, studentId: student.id,
         academicYearId: exam.academicYearId,
         status: EnrollmentStatus.ACTIVE
       }
     });
     if (!enrollment) throw new ForbiddenException("Student has no active enrollment for this academic session");
     ```
   - Cohort eligibility matching:
     - Grade level check: `enrollment.classId === exam.classId`.
     - Arm check: If `exam.classArmId != null`, `enrollment.classArmId === exam.classArmId`.
     - Campus check: If `exam.classArmId != null`, `enrollment.campusId === classArm.campusId`.
   - Exam window availability:
     - `exam.status IN (CBTExamStatus.PUBLISHED, CBTExamStatus.ACTIVE)`.
     - `serverNow >= exam.startDateTime && serverNow < exam.endDateTime`.
   - Attempt ownership:
     - All attempt reads, answer saves, and submissions strictly filter:
       `where: { id: attemptId, studentId: student.id, tenantId, schoolId }`.
     - Client-supplied IDs are selectors only, never authority.
4. **Administrative Privileges & Boundaries:**
   - Platform `SUPER_ADMIN`: Possesses cross-tenant administrative authority, but when invoking school-scoped API endpoints, must operate strictly within the target school and tenant (`school.tenantId === requestedTenantId`). Platform role never silently bypasses tenant isolation to cross data between tenants.
   - `TENANT_ADMIN` & `SCHOOL_ADMIN`: Validated via `TenantMembership` -> `roleAssignments.role.code`. Authorized for all subjects and classes within their organization/school.
5. **Concrete Authorization Test Suite Matrix:**
   The automated test suite (`apps/api/test/cbt-authorization.e2e.test.js`) will verify the following 9 test gates:
   1. *Cross-Tenant Attempt:* Student in Tenant A attempts to start/resume exam in Tenant B $\rightarrow$ HTTP 403 / 404.
   2. *Cross-School Attempt:* Student in School A attempts exam in School B $\rightarrow$ HTTP 403 / 404.
   3. *Wrong-Campus Attempt:* Student enrolled on Campus 1 attempts exam targeted to Campus 2 arm $\rightarrow$ HTTP 403 Forbidden.
   4. *Wrong-Class Attempt:* Student in SS1 attempts SS2 exam $\rightarrow$ HTTP 403 Forbidden.
   5. *Wrong-Arm Attempt:* Student in SS1-Gold attempts SS1-Diamond exam $\rightarrow$ HTTP 403 Forbidden.
   6. *Inactive Assignment:* Teacher with `INACTIVE` assignment attempts to create/publish exam $\rightarrow$ HTTP 403 Forbidden.
   7. *Assistant Teacher Authoring Gate:* Teacher with `ASSISTANT` role attempts to publish exam $\rightarrow$ HTTP 403 Forbidden.
   8. *Inactive Enrollment:* Student with `WITHDRAWN` or `TRANSFERRED` enrollment attempts to start exam $\rightarrow$ HTTP 403 Forbidden.
   9. *Cross-Student Attempt Access:* Student B attempts to read or mutate Student A's attempt $\rightarrow$ HTTP 403 / 404.

### 2.3 Strict Single-Attempt Rule (Approved Parity Scope)
- Each student is permitted **exactly one attempt per exam**.
- Database constraint: Compound unique index `@@unique([examId, studentId])`.
- Multi-attempt configurations, practice-exam modes, and retakes are **not approved** for Step 5F and are documented as deferred future enhancements.

### 2.4 Supported Objective Question Types (Decision D)
Step 5F is strictly limited to objective question types that can be automatically and authoritatively marked by the server:
1. `SINGLE_CHOICE`: Exactly 1 correct option out of $N$ available options ($N \ge 2$).
2. `MULTIPLE_CHOICE`: 1 or more correct options out of $N$ options ($N \ge 2$). Evaluated against the authoritative correct options set.
3. `TRUE_FALSE`: Binary truth option (True/False).
- *Extensibility Reservation:* The enum `CBTQuestionType` reserves `SUBJECTIVE` so that future milestones can introduce essay questions without breaking database migrations.

### 2.5 Exam-Specific Questions (Decision F)
- Questions are attached directly to an individual `CBTExam` via `CBTQuestion.examId -> CBTExam.id`.
- Reusable centralized question banks and departmental taxonomies are explicitly deferred to post-Step 5F.

### 2.6 Dual-Payload Architecture & Answer Key Secrecy
To completely eliminate client-side inspection or network snooping:
- **`publishedPayload` (Server-Only):** Compiled during publication. Contains complete question definitions, options, correct answer IDs, and grading rubrics. Retained exclusively on the server.
- **`presentationPayload` (Student-Facing):** Compiled during publication and delivered via `POST /api/v1/cbt/student/attempts/start`. Stripped of all `isCorrect`, `correctOptionId`, `correctOptionIds`, and explanation fields.
- **Runtime Defensive Sanitization:** A secondary sanitizer pass (`sanitizePresentationPayload`) runs defensively whenever an attempt payload is served, verifying that no answer keys leak into JSON responses.

### 2.7 Deterministic Per-Attempt Randomization Contract (Decision E)
To prevent answer sharing between candidates sitting side-by-side while guaranteeing resume stability:
1. **Question Order Shuffling:**
   - Seed derivation: $\text{Seed}_Q = \text{HMAC\_SHA256}(\text{attemptId}, \text{studentId})$
   - Permutation algorithm: Deterministic Fisher-Yates shuffle driven by a 32-bit integer pseudo-random number generator (PRNG) initialized with $\text{Seed}_Q$.
2. **Option Order Shuffling (Per Question):**
   - Seed derivation: $\text{Seed}_{O, q} = \text{HMAC\_SHA256}(\text{attemptId}, q.\text{id})$
   - Permutation algorithm: Deterministic Fisher-Yates shuffle driven by PRNG initialized with $\text{Seed}_{O, q}$.
3. **Resumption Invariance:**
   - Because seeds depend strictly on immutable server identifiers (`attemptId`, `studentId`, `questionId`), reloading the exam on another device or after a browser refresh re-derives the **exact same permutation**.
4. **Relational ID Preservation for Evaluation:**
   - Each option retains its persistent relational UUID (`CBTOption.id`).
   - The student presentation payload includes only `id` and `content`.
   - When the student submits an answer `{ questionId, selectedOptionId }`, the server evaluates the selection by looking up `selectedOptionId` directly in the authoritative `publishedPayload`. The shuffle order is purely visual and never alters option identity or scoring keys.

### 2.8 Server-Authoritative Timer & Deterministic Outcomes (Zero Grace Period)
- Client-side countdown timers in the browser are **purely informational**; the server is the sole authoritative arbiter of time.
- **Authoritative Deadline Calculation:**
  $$\text{deadline} = \min(\text{exam.endDateTime}, \text{attempt.startedAt} + \text{exam.durationMinutes} \times 60000)$$
- **Zero Grace Period:**
  - No 30-second or silent grace period is permitted.
  - The request arrival time is evaluated by the server timestamp at the moment the request enters the database transaction: $\text{serverNow} = \text{new Date()}$.

#### 2.8.1 Deterministic Outcome Matrix (10 Canonical Concurrency & Lifecycle Scenarios)

The engine enforces a single authoritative state machine based on `enum CBTAttemptStatus { IN_PROGRESS, SUBMITTED, TIMED_OUT, CANCELLED }`:
- **Submission vs Timeout Distinction:** `SUBMITTED` and `TIMED_OUT` are the two definitive terminal scored states. `SUBMITTED` denotes explicit candidate submission before the deadline; `TIMED_OUT` denotes finalization triggered by deadline expiration.
- **Scored State Verification:** Both terminal states atomically evaluate objective questions, compute `totalScore`, `percentage`, and `isPassed`, and seal the attempt. A separate `GRADED` status is intentionally omitted to prevent ambiguous intermediate states. An attempt is fully graded if and only if `status IN ('SUBMITTED', 'TIMED_OUT') AND totalScore IS NOT NULL`.
- **Single Winner Rule:** Exactly one database transaction wins the atomic CAS transition `WHERE status = 'IN_PROGRESS'`. Any racing transaction receives row count 0, rolls back any redundant evaluation, rereads the winner's committed row, and returns the identical sealed result.

| # | Scenario | Pre-Condition & Timing Check | Atomic CAS Execution Query | Resulting Stored Status | Score State | HTTP Response Code & Body |
| :- | :--- | :--- | :--- | :--- | :--- | :--- |
| **1** | **Start and Resume** | Attempt in `IN_PROGRESS`; $\text{serverNow} \le \text{deadline}$ | Idempotent read / initialization query | `IN_PROGRESS` (unchanged) | Raw answers pre-created at `version: 1, payload: null` | HTTP 200 `{ attemptId, status: "IN_PROGRESS", deadline, presentationPayload, savedAnswers }` |
| **2** | **First Answer Insertion & Subsequent CAS Updates** | Attempt in `IN_PROGRESS`; $\text{serverNow} \le \text{deadline}$ | `UPDATE acd_cbt_attempt_answers SET answer_payload = $payload, version = version + 1 WHERE attempt_id = $id AND question_id = $qId AND version = $expectedVersion;` | `IN_PROGRESS` (unchanged) | In-flight answer updated; version increments monotonically | HTTP 200 `{ success: true, newVersion: version + 1 }` |
| **3** | **Concurrent Autosaves for Same Question** | Multiple requests for same $q_1$ with identical `expectedVersion = V` | First query updates row count 1 ($V \rightarrow V+1$); second query receives row count 0 | `IN_PROGRESS` (unchanged) | Winner persists answer; loser does not overwrite | Winner: HTTP 200 `{ success: true, newVersion: V + 1 }`<br>Loser: HTTP 409 Conflict `{ error: "VERSION_CONFLICT", currentVersion: V + 1, currentPayload }` |
| **4** | **Autosave Arriving At or After Deadline** | Attempt in `IN_PROGRESS`; $\text{serverNow} > \text{deadline}$ | Mutation rejected; triggers atomic timeout: `UPDATE acd_cbt_attempts SET status = 'TIMED_OUT', submitted_at = deadline, total_score = $score, percentage = $pct, is_passed = $pass WHERE id = $id AND status = 'IN_PROGRESS';` | `TIMED_OUT` | Persisted answers evaluated; late answer strictly discarded; missing scored 0.00 | HTTP 403 Forbidden `{ error: "EXAM_DEADLINE_EXPIRED", status: "TIMED_OUT", totalScore, percentage, isPassed }` |
| **5** | **Submission Arriving Before Deadline** | Attempt in `IN_PROGRESS`; $\text{serverNow} \le \text{deadline}$ | Atomic submit: `UPDATE acd_cbt_attempts SET status = 'SUBMITTED', submitted_at = serverNow, total_score = $score, percentage = $pct, is_passed = $pass WHERE id = $id AND status = 'IN_PROGRESS';` | `SUBMITTED` | Pure Decimal $\sum \text{points}$ scored atomically in transaction; sealed | HTTP 200 `{ success: true, status: "SUBMITTED", totalScore, percentage, isPassed }` |
| **6** | **Submission Arriving After Deadline** | Attempt in `IN_PROGRESS`; $\text{serverNow} > \text{deadline}$ | Late submit rejected as normal submit; finalized as timeout: `UPDATE acd_cbt_attempts SET status = 'TIMED_OUT', submitted_at = deadline, total_score = $score, percentage = $pct, is_passed = $pass WHERE id = $id AND status = 'IN_PROGRESS';` | `TIMED_OUT` | Persisted answers evaluated; missing scored 0.00; sealed | HTTP 200 `{ status: "TIMED_OUT", totalScore, percentage, isPassed, message: "Deadline expired before submission. Persisted answers evaluated." }` |
| **7** | **Submission Racing Timeout Worker** | Student `POST /submit` and background worker execute concurrently on `status = 'IN_PROGRESS'` | CAS on `acd_cbt_attempts WHERE status = 'IN_PROGRESS'`: exactly one operation obtains row count 1; second receives row count 0 | `SUBMITTED` (if student wins) or `TIMED_OUT` (if worker wins) | Scored exactly once by winning transaction; losing transaction rereads sealed row | Winning operation returns sealed result; losing operation fetches and returns identical sealed result (zero duplicate scoring) |
| **8** | **Duplicate Submission / Request Retries (Idempotency)** | Attempt already in `SUBMITTED` or `TIMED_OUT` | CAS `WHERE status = 'IN_PROGRESS'` returns row count 0; triggers read of existing record | Stored status unchanged (`SUBMITTED` or `TIMED_OUT`) | Stored score unchanged (pure read) | HTTP 200 `{ success: true, status, totalScore, percentage, isPassed, isFinalized: true }` |
| **9** | **Timeout Worker Racing Admin Close / Sweeper** | Multiple background processes or admin actions sweep expired attempts concurrently | CAS `WHERE status = 'IN_PROGRESS'` matches at most one process | `TIMED_OUT` or `CLOSED` | Scored exactly once | Winning process seals attempt; losing sweeper safely no-ops on row count 0 |
| **10** | **Failed Transaction During Finalization** | Transient database connectivity failure or constraint violation during submit/timeout transaction | Transaction rolls back completely (`ROLLBACK`) | `IN_PROGRESS` (unmodified) | Persisted answers preserved intact at last valid version | HTTP 500 Internal Error / Service Unavailable; attempt remains safely recoverable for immediate retry or next sweeper run |

#### 2.8.2 Authoritative Scoring, Percentage & Pass Determination Formulas

In strict accordance with Step 5E decimal arithmetic conventions:
1. **Objective Answer Scoring Engine:**
   - **`SINGLE_CHOICE`:** If `selectedOptionId === question.correctOptionId`, then $\text{awardedScore} = q.\text{points}$; otherwise $0.00$.
   - **`MULTIPLE_CHOICE`:** All-or-nothing evaluation. If and only if the candidate's selected option IDs set matches the authoritative `correctOptionIds` set exactly ($\text{Selected} = \text{Correct}$), then $\text{awardedScore} = q.\text{points}$; otherwise $0.00$.
   - **`TRUE_FALSE`:** If `selectedOptionId === question.correctOptionId`, then $\text{awardedScore} = q.\text{points}$; otherwise $0.00$.
   - **Unanswered / Null Selections:** If an answer row has `answerPayload == null` or an option is unselected, $\text{awardedScore} = 0.00$.
2. **Total Score Accumulation:**
   $$\text{totalScore} = \sum_{q \in \text{Questions}} \text{awardedScore}_q$$
   Stored as `Prisma.Decimal(5, 2)`.
3. **Percentage Formula (Exact Decimal Half-Up):**
   $$\text{percentage} = \text{new Decimal}(\text{totalScore}).\text{dividedBy}(\text{exam.totalMarks}).\text{times}(100).\text{toDecimalPlaces}(2, \text{Decimal.ROUND\_HALF\_UP})$$
   - Division by `exam.totalMarks` is guaranteed mathematically safe and non-zero by PostgreSQL check constraint `chk_cbt_exam_marks (total_marks > 0)`.
   - Result is clamped to $[0.00, 100.00]$ and stored as `Prisma.Decimal(5, 2)`.
4. **Pass Determination (`isPassed`):**
   - If `exam.passMarks` is configured (`exam.passMarks != null`):
     $$\text{isPassed} = \text{totalScore} \ge \text{exam.passMarks}$$
   - If `exam.passMarks` is omitted (`exam.passMarks == null`):
     $$\text{isPassed} = \text{percentage} \ge 50.00 \quad (\text{Standard 50.00\% baseline})$$

#### 2.8.3 State Machine Specification for `CANCELLED` Status

`CBTAttemptStatus.CANCELLED` represents administrative nullification and is governed by strict lifecycle rules:
1. **Authorized Actor:** Only a School Administrator or Tenant Administrator holding `CBT_EXAM_MANAGE` permissions may cancel an attempt. Teachers and students are strictly barred from transitioning an attempt to `CANCELLED`.
2. **Permitted Source States:** An attempt may be transitioned to `CANCELLED` from `IN_PROGRESS`, `SUBMITTED`, or `TIMED_OUT`.
3. **Endpoint & Mandatory Reason:**
   - Route: `POST /api/v1/cbt/exams/:examId/attempts/:id/cancel`
   - Payload: `{ "reason": string }` (minimum 5 characters; rejects blank or missing reason with HTTP 400).
4. **Relational & Downstream Impact:**
   - Attempt row is updated to `status = 'CANCELLED'`.
   - Existing score values (`totalScore`, `percentage`) are retained for statutory audit purposes, but the attempt is flagged inactive.
   - **Step 5G Boundary:** Cancelled attempts are **strictly ignored** by the downstream Step 5G Gradebook compilation pipeline and will never create or overwrite `AssessmentScore` records.
   - **Single Attempt Invariant:** Cancellation frees the student from active attempt blocking only if explicitly authorized by an administrative reset action; otherwise `@@unique([examId, studentId])` preserves the historical audit trail.
5. **Immutable Audit Trail:**
   - The operation writes an audit row to `SecurityAuditLog` recording `actorUserId`, `tenantId`, `schoolId`, `attemptId`, `reason`, and timestamp.

#### 2.8.4 Atomic Finalization Transaction Architecture & Answer Freeze

1. **Single PostgreSQL Transaction:**
   All scoring, status transition, timestamping, and score persistence execute inside a single transactional block:
   ```typescript
   await prisma.$transaction(async (tx) => {
     // Step A: Atomic CAS lock on attempt
     const attempt = await tx.cbtAttempt.findFirst({
       where: { id: attemptId, status: CBTAttemptStatus.IN_PROGRESS }
     });
     if (!attempt) return null; // Losing race or already finalized
     
     // Step B: Authoritative evaluation against publishedPayload
     const { totalScore, percentage, isPassed } = evaluateObjectiveAnswers(exam.publishedPayload, attempt.answers);
     
     // Step C: Terminal transition & seal
     return await tx.cbtAttempt.update({
       where: { id: attemptId },
       data: {
         status: targetStatus, // SUBMITTED or TIMED_OUT
         submittedAt: submitTimestamp,
         totalScore,
         percentage,
         isPassed
       }
     });
   }, { timeout: 10000, maxWait: 5000 });
   ```
2. **Transaction Failure & Safe Recovery:**
   - If a constraint fails or connectivity drops before commit, PostgreSQL rolls back all writes within `tx`.
   - The attempt remains in `IN_PROGRESS`.
   - Answers saved in earlier autosave transactions remain completely untouched and uncorrupted.
   - Zero half-finalized attempts can ever exist.
3. **Post-Finalization Answer Freeze:**
   - Once committed to `SUBMITTED`, `TIMED_OUT`, or `CANCELLED`, any subsequent autosave request (`PUT /answers`) is rejected immediately with HTTP 403 Forbidden.
   - Database update query includes `WHERE attempt_id = $id AND (SELECT status FROM acd_cbt_attempts WHERE id = $id) = 'IN_PROGRESS'`, providing a database-level backstop that returns 0 rows affected even if application checks fail.
4. **Losing Concurrent Operation Rereads Authoritative Result:**
   - If student submit races with a timeout sweeper or retry, the losing operation receives `null` from Step A.
   - It performs an idempotent read: `tx.cbtAttempt.findUnique({ where: { id: attemptId } })`.
   - It returns the authoritative winner's result with HTTP 200 `{ success: true, status, totalScore, percentage, isPassed, isFinalized: true }`.

### 2.9 Autosave & Concurrency Contract (Safe First Insert & Monotonic CAS)
The legacy frontend bug (hardcoded `expectedVersion: 1`) and first-insert race conditions are completely eliminated:

1. **Safe First Insert via Pre-Creation of Answer Rows:**
   - When an attempt is started (`POST /attempts/start`), the server generates `CBTAttemptAnswer` records for all questions in the exam within the attempt initialization transaction:
     `version: 1, answerPayload: null`.
   - **Benefit:** Every subsequent student autosave is an atomic CAS `UPDATE`, completely eliminating `INSERT` vs `UPDATE` race conditions, compound unique key conflicts (`P2002`), and schema ambiguity.
2. **Initial Version Discovery & State Loading:**
   - On start or resume (`POST /attempts/start` or `GET /attempts/:id`), the API returns the full answer state:
     ```json
     {
       "attempt": { "id": "uuid", "status": "IN_PROGRESS", "deadline": "2026-10-28T12:00:00Z" },
       "examPayload": { "questions": [...] },
       "savedAnswers": [
         { "questionId": "q1", "selectedOptionId": "opt-a", "version": 2 },
         { "questionId": "q2", "selectedOptionId": null, "version": 1 }
       ]
     }
     ```
   - Frontend populates an in-memory map: `answerVersions: Map<string, number>`.
3. **Autosave Dispatch & Sequential Queue:**
   - When an option is clicked for question $q$, the frontend dispatches:
     `PUT /api/v1/cbt/student/attempts/:id/answers` with payload `{ "questionId": "q1", "selectedOptionId": "opt-b", "expectedVersion": 2 }`.
   - Rapid clicks on the same question are buffered in a per-question sequential queue, ensuring requests are sent with strictly monotonic `expectedVersion` values.
4. **Server Atomic CAS Update:**
   ```sql
   UPDATE acd_cbt_attempt_answers
   SET answer_payload = $payload, version = version + 1, updated_at = NOW()
   WHERE attempt_id = $attemptId AND question_id = $questionId AND version = $expectedVersion;
   ```
5. **Response & Concurrency Handling:**
   - **Success (row count == 1):** Server returns HTTP 200 `{ success: true, newVersion: 3 }`. Client updates `answerVersions.set("q1", 3)`.
   - **Conflict (row count == 0):** Server returns HTTP 409 Conflict with `{ error: "VERSION_CONFLICT", currentVersion: 3, currentAnswerPayload: { ... } }`. Client updates version map and UI safely.
6. **Network Reconnect & Resume Safety:**
   - On page refresh or network reconnect, the client re-fetches `/attempts/:id`, repopulating persisted selections and current versions with zero data loss.

### 2.10 Assessment Component Lifecycle Boundaries

```mermaid
stateDiagram-v2
    [*] --> DRAFT: Step 1. Draft Authoring
    DRAFT --> VALIDATED: Step 2. Component Validation (Component.maxScore == Exam.totalMarks)
    VALIDATED --> PUBLISHED: Step 3. Publication & Freezing (Dual-Payload Snapshots Compiled)
    PUBLISHED --> ACTIVE: Exam Window Opens (now >= startDateTime)
    ACTIVE --> CLOSED: Step 4. Exam Close & Attempt Finalization (now >= endDateTime or Admin Close)
    CLOSED --> GRADEBOOK_INGESTED: Step 5. Step 5G Compilation Pipeline (AssessmentScore provenance: CBT)
```

1. **Step 1: Draft Authoring (`DRAFT`):** Author specifies basic info, subject, class/arm, instructions, duration, and adds questions. Component link is optional in initial draft.
2. **Step 2: Assessment Component Validation:** Prior to publication, the exam must link to an `AssessmentComponent`. Enforces:
   - Component scope matches exam scope `(academicYearId, termId, classId, subjectId, classArmId)`.
   - Total question points equal `AssessmentComponent.maxScore` ($| \sum \text{points} - \text{maxScore} | \le 0.01$).
3. **Step 3: Publication & Freezing (`PUBLISHED`):** Freezes exam content. Generates immutable `publishedPayload` and sanitized `presentationPayload`. Once published, questions cannot be modified.
4. **Step 4: Exam Close & Attempt Finalization (`CLOSED`):** Exam window closes. All active attempts are sealed to `SUBMITTED` or `TIMED_OUT`.
5. **Step 5: Gradebook Compilation (Step 5G Boundary):** Ingestion into `AssessmentScore` is deferred to Step 5G. Zero Gradebook scores are written during Step 5F.

---

## 3. Database Schema & Migration Specification

### 3.1 Proposed Prisma Schema Models (SchoolOS v2 Conventions)

```prisma
enum CBTQuestionType {
  SINGLE_CHOICE
  MULTIPLE_CHOICE
  TRUE_FALSE
  SUBJECTIVE // Reserved for future post-5F roadmap
}

enum CBTExamStatus {
  DRAFT
  PUBLISHED
  ACTIVE
  CLOSED
  ARCHIVED
}

enum CBTAttemptStatus {
  IN_PROGRESS
  SUBMITTED
  TIMED_OUT
  CANCELLED
}

model CBTExam {
  id                    String            @id @default(uuid())
  tenantId              String
  schoolId              String
  academicYearId        String
  termId                String
  subjectId             String
  classId               String?           // Optional class scope
  classArmId            String?           // Optional arm scope
  assessmentComponentId String?           @unique // 1:1 anchor to Gradebook Component
  authorId              String            // FK to StaffProfile

  title                 String
  instructions          String?
  durationMinutes       Int
  totalMarks            Decimal           @db.Decimal(5, 2)
  passMarks             Decimal?          @db.Decimal(5, 2)

  startDateTime         DateTime
  endDateTime           DateTime
  status                CBTExamStatus     @default(DRAFT)

  randomizeQuestions    Boolean           @default(true)
  randomizeOptions      Boolean           @default(true)
  allowReview           Boolean           @default(true)
  showScoreImmediate    Boolean           @default(false)

  publishedPayload      Json?             // Authoritative server-side snapshot with keys
  presentationPayload   Json?             // Sanitized student-facing presentation snapshot

  createdAt             DateTime          @default(now())
  updatedAt             DateTime          @updatedAt

  tenant              Tenant              @relation(fields: [tenantId], references: [id], onDelete: Cascade)
  school              School              @relation(fields: [tenantId, schoolId], references: [tenantId, id], onDelete: Cascade)
  academicYear        AcademicYear        @relation(fields: [tenantId, schoolId, academicYearId], references: [tenantId, schoolId, id], onDelete: Restrict)
  term                AcademicTerm        @relation(fields: [termId], references: [id], onDelete: Restrict)
  subject             Subject             @relation(fields: [tenantId, schoolId, subjectId], references: [tenantId, schoolId, id], onDelete: Restrict)
  class               Class?              @relation(fields: [tenantId, schoolId, classId], references: [tenantId, schoolId, id], onDelete: SetNull)
  classArm            ClassArm?           @relation(fields: [tenantId, schoolId, classId, classArmId], references: [tenantId, schoolId, classId, id], onDelete: SetNull)
  author              StaffProfile        @relation(fields: [tenantId, schoolId, authorId], references: [tenantId, schoolId, id], onDelete: Restrict)
  assessmentComponent AssessmentComponent? @relation(fields: [tenantId, schoolId, assessmentComponentId], references: [tenantId, schoolId, id], onDelete: SetNull)

  questions           CBTQuestion[]
  attempts            CBTAttempt[]

  @@unique([tenantId, schoolId, id])
  @@index([tenantId, schoolId, status])
  @@index([subjectId, academicYearId, termId])
  @@map("acd_cbt_exams")
}

model CBTQuestion {
  id                   String             @id @default(uuid())
  examId               String
  questionType         CBTQuestionType    @default(SINGLE_CHOICE)
  questionText         String
  explanation          String?            // Hidden from student during exam
  points               Decimal            @default(1.00) @db.Decimal(5, 2)
  orderIndex           Int                @default(0)

  options              CBTOption[]
  attemptAnswers       CBTAttemptAnswer[]

  createdAt            DateTime           @default(now())
  updatedAt            DateTime           @updatedAt

  exam                 CBTExam            @relation(fields: [examId], references: [id], onDelete: Cascade)

  @@index([examId, orderIndex])
  @@map("acd_cbt_questions")
}

model CBTOption {
  id                   String             @id @default(uuid())
  questionId           String
  content              String
  isCorrect            Boolean            @default(false)
  orderIndex           Int                @default(0)

  question             CBTQuestion        @relation(fields: [questionId], references: [id], onDelete: Cascade)

  @@index([questionId, orderIndex])
  @@map("acd_cbt_options")
}

model CBTAttempt {
  id                   String             @id @default(uuid())
  tenantId             String
  schoolId             String
  examId               String
  studentId            String
  status               CBTAttemptStatus   @default(IN_PROGRESS)

  startedAt            DateTime           @default(now())
  deadline             DateTime
  submittedAt          DateTime?

  totalScore           Decimal?           @db.Decimal(5, 2)
  percentage           Decimal?           @db.Decimal(5, 2)
  isPassed             Boolean?
  seed                 String             // Deterministic shuffle seed

  answers              CBTAttemptAnswer[]

  exam                 CBTExam            @relation(fields: [examId], references: [id], onDelete: Cascade)
  student              Student            @relation(fields: [tenantId, schoolId, studentId], references: [tenantId, schoolId, id], onDelete: Cascade)
  tenant               Tenant             @relation(fields: [tenantId], references: [id], onDelete: Cascade)
  school               School             @relation(fields: [tenantId, schoolId], references: [tenantId, id], onDelete: Cascade)

  @@unique([examId, studentId])          // Strict Single Attempt Rule
  @@unique([tenantId, schoolId, id])
  @@index([studentId, status])
  @@index([tenantId, schoolId, status])
  @@map("acd_cbt_attempts")
}

model CBTAttemptAnswer {
  id                   String             @id @default(uuid())
  attemptId            String
  questionId           String
  answerPayload        Json?              // null on first insert, updated on autosave
  isCorrect            Boolean?
  awardedScore         Decimal?           @db.Decimal(5, 2)
  version              Int                @default(1)

  createdAt            DateTime           @default(now())
  updatedAt            DateTime           @updatedAt

  attempt              CBTAttempt         @relation(fields: [attemptId], references: [id], onDelete: Cascade)
  question             CBTQuestion        @relation(fields: [questionId], references: [id], onDelete: Cascade)

  @@unique([attemptId, questionId])
  @@map("acd_cbt_attempt_answers")
}
```

### 3.2 PostgreSQL Database Constraints (Additive Migration)
In addition to Prisma model declarations, the migration will enforce relational integrity constraints:
1. `chk_cbt_exam_duration`: `CHECK (duration_minutes > 0)`
2. `chk_cbt_exam_marks`: `CHECK (total_marks > 0 AND (pass_marks IS NULL OR pass_marks <= total_marks))`
3. `chk_cbt_exam_dates`: `CHECK (start_date_time < end_date_time)`
4. `chk_cbt_question_points`: `CHECK (points > 0)`
5. `chk_cbt_attempt_scores`: `CHECK (total_score IS NULL OR total_score >= 0)`

---

## 4. API Route Contracts & Error Handling

All endpoints are prefixed with `/api/v1/cbt` and require `JwtAuthGuard` and `PoliciesGuard`:

### 4.1 Administrative & Teacher Authoring Endpoints

| Method | Endpoint | Authorized Roles | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/cbt/exams` | Admin, Assigned Teacher | Creates a new CBT exam in `DRAFT` status with academic context and duration. |
| `GET` | `/api/v1/cbt/exams` | Admin, Teacher | Lists exams with filters (`academicYearId`, `termId`, `classId`, `status`). Scoped to assigned classes for teachers. |
| `GET` | `/api/v1/cbt/exams/:id` | Admin, Teacher | Retrieves full exam details including questions and options (answer keys included for authorized authors). |
| `PUT` | `/api/v1/cbt/exams/:id` | Admin, Teacher | Updates metadata, schedule, instructions (strictly rejected if not in `DRAFT`). |
| `PUT` | `/api/v1/cbt/exams/:id/questions` | Admin, Teacher | Synchronizes questions, options, correct answers, and points. |
| `POST` | `/api/v1/cbt/exams/:id/publish` | Admin, Teacher | Validates $\sum \text{points} = \text{totalMarks}$, compiles snapshots, locks status to `PUBLISHED`. |
| `POST` | `/api/v1/cbt/exams/:id/close` | Admin, Teacher | Transitions active/published exam to `CLOSED` (finalizing all attempts). |
| `GET` | `/api/v1/cbt/exams/:id/attempts` | Admin, Teacher | Lists candidate attempts, submission times, and calculated scores. |

### 4.2 Student Examination Center Endpoints

| Method | Endpoint | Authorized Roles | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/cbt/student/available` | Student | Lists exams available to the authenticated student matching their active enrollment. |
| `POST` | `/api/v1/cbt/student/attempts/start` | Student | Validates enrollment and availability; creates attempt (single attempt rule); returns sanitized `presentationPayload` and any `savedAnswers`. |
| `GET` | `/api/v1/cbt/student/attempts/:id` | Student | Resumes attempt; returns current question presentation and persisted `savedAnswers` with versions. |
| `PUT` | `/api/v1/cbt/student/attempts/:id/answers` | Student | Autosaves answer with strict server deadline check and atomic CAS version verification (`expectedVersion`). |
| `POST` | `/api/v1/cbt/student/attempts/:id/submit` | Student | Finalizes attempt, evaluates objective answers, seals score, transitions to `GRADED`. |
| `GET` | `/api/v1/cbt/student/attempts/:id/result` | Student | Returns candidate score summary (if `showScoreImmediate = true` or exam is closed). |

---

## 5. Security, Authorization & Integrity Guarantees

1. **Answer Key Secrecy:** Student responses never receive `isCorrect`, `correctOptionId`, or question explanations. Verified via automated payload scanner tests.
2. **Server-Authoritative Clock (Zero Grace Period):** Client machine time is completely ignored. Any request arriving after $\text{deadline}$ is rejected with HTTP 403.
3. **Atomic CAS Versioning:** Concurrent answer saves on the same question increment version numbers; stale network requests fail cleanly without overwriting newer answers.
4. **Idempotent Scoring:** Repeated clicks on "Submit" return the existing sealed grade without duplicate calculation.
5. **Strict Single-Attempt Rule:** Enforced via compound unique constraint `@@unique([examId, studentId])`.
6. **Immutable Audit Trails:** Exam publication and administrative status changes create immutable audit log entries recording actor, IP address, and question counts.

---

## 6. Explicit Exclusions & Deferred Capabilities

1. **Subjective Essay Marking:** Reserved in enum, excluded from active implementation.
2. **Centralized Question Banks:** Questions remain exam-specific per Decision F.
3. **Configurable Retakes / Multi-Attempts:** Single attempt strictly enforced; multi-attempt policies deferred.
4. **Direct Gradebook Auto-Compilation:** Compilation of CBT scores into `AssessmentScore` is the dedicated domain of **Step 5G**.
5. **AI/Webcam Proctoring:** Heavy external proctoring libraries are excluded. Standard focus-loss detection can be introduced non-intrusively.
