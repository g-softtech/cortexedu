# SchoolOS v2 — Step 5F: Computer-Based Testing (CBT) Examination Engine — Staged Implementation Plan

> **DOCUMENT STATUS:** **AUTHORITATIVE IMPLEMENTATION PLAN (STAGE 1 PRE-IMPLEMENTATION CHECKS SEALED)**  
> **Preceding Baseline:** Branch `main` at commit [`820a9b0`](file:///c:/Users/gbemi/OneDrive/Desktop/schoolOS-v2) (`docs(cbt): resolve Step 5F design corrections for deterministic shuffle, zero-grace timer, single attempt, and autosave CAS`)  
> **Authoritative Design Contract:** [`docs/STEP_5F_FINAL_DESIGN_CONTRACT.md`](file:///c:/Users/gbemi/OneDrive/Desktop/schoolOS-v2/docs/STEP_5F_FINAL_DESIGN_CONTRACT.md)  
> **Legacy CBT Parity Audit:** [`docs/STEP_5F_LEGACY_CBT_PARITY_AUDIT.md`](file:///c:/Users/gbemi/OneDrive/Desktop/schoolOS-v2/docs/STEP_5F_LEGACY_CBT_PARITY_AUDIT.md)  
> **Target Database:** `schoolos_v2_test` (39 tables baseline; additive migration adds 4 CBT tables)  
> **Scope Boundary:** Planning document only. **No implementation or code edits may commence until explicit owner authorization.**

---

## 1. Execution Philosophy & Phased Milestones

Step 5F implements an independent, secure Computer-Based Testing (CBT) examination subsystem in SchoolOS v2. To ensure zero risk to existing accepted features and zero database corruption, implementation is divided into **5 sequential stages**:

```mermaid
flowchart LR
    S1[Stage 1: Schema & DB Integrity] --> S2[Stage 2: Authoring & Publication]
    S2 --> S3[Stage 3: Attempt & Grading Engine]
    S3 --> S4[Stage 4: Frontend Studio & Runner]
    S4 --> S5[Stage 5: Full Hardening & Audit]
```

---

## 2. Detailed Staged Execution Plan

### Stage 1: Database Schema & Relational Integrity Tier
- **Objectives:**
  1. Add 4 Prisma models (`CBTExam`, `CBTQuestion`, `CBTOption`, `CBTAttempt`, `CBTAttemptAnswer`) and 3 enums (`CBTQuestionType`, `CBTExamStatus`, `CBTAttemptStatus`) to `packages/database/prisma/schema.prisma`.
  2. Enforce SchoolOS v2 relational conventions:
     - Compound foreign keys: `[tenantId, schoolId, ...]`
     - Field naming: `classArmId` (ClassArm), `termId` (AcademicTerm), `authorId` (StaffProfile).
     - Strict single attempt rule: `@@unique([examId, studentId])` on `CBTAttempt`.
  3. Generate additive migration `20261028120000_add_cbt_examination_engine` with PostgreSQL check constraints:
     - `chk_cbt_exam_duration`: `duration_minutes > 0`
     - `chk_cbt_exam_marks`: `total_marks > 0 AND (pass_marks IS NULL OR pass_marks <= total_marks)`
     - `chk_cbt_exam_dates`: `start_date_time < end_date_time`
     - `chk_cbt_question_points`: `points > 0`
     - `chk_cbt_attempt_scores`: `total_score IS NULL OR total_score >= 0`
  4. Migration Execution Protocol & Database Safeguards:
     - Target database: `schoolos_v2_test` on `localhost:5432`.
     - Command:
       ```powershell
       $env:DATABASE_URL="postgresql://schoolos:schoolos_password@localhost:5432/schoolos_v2_test"
       pnpm --filter @schoolos/database prisma migrate dev --name add_cbt_examination_engine --create-only
       # (Inject PostgreSQL check constraints into migration.sql)
       pnpm --filter @schoolos/database prisma migrate deploy
       pnpm --filter @schoolos/database prisma generate
       ```
     - Verification: Frozen baseline `schoolos_v2_dev` is never targeted and remains at 21 tables.
  5. Author database integrity test suite `packages/database/test/cbt.integrity.test.js`:
     - Employs `createIsolatedTestClient('schoolos_v2_test')` which enforces fail-closed abort if `DATABASE_URL` is not `schoolos_v2_test`.
     - Employs `verifyLiveTargetConnection(prisma, 'schoolos_v2_test')` confirming `SELECT current_database()` returns `schoolos_v2_test`.
     - Cascade delete tests: deleting exam removes questions, options, and attempt answers.
     - Single-attempt unique constraint test: second attempt for same `(examId, studentId)` rejected with PostgreSQL code `23505`.
     - Check constraint rejection tests: negative points, duration = 0, invalid dates.
- **Verification Gate:** 100% pass on `cbt.integrity.test.js` and all 102 existing database tests. Zero drift against `schoolos_v2_test`.

---

### Stage 2: CBT Core Authoring, Validation & Publication Engine Tier
- **Objectives:**
  1. Create NestJS module `apps/api/src/modules/cbt/cbt.module.ts`.
  2. Implement `CBTExamService` for exam lifecycle (`createDraft`, `updateExam`, `closeExam`):
     - Multi-campus scoping: verifies `tenantId`, `schoolId`, `campusId`.
     - Teacher assignment authorization: queries active `TeacherSubjectAssignment` record; rejects unauthorized teachers.
  3. Implement `CBTQuestionService` for syncing questions, options, and points.
  4. Implement `CBTPublicationService`:
     - Validates that total question points sum exactly to `exam.totalMarks` and linked `AssessmentComponent.maxScore` ($| \sum \text{points} - \text{maxScore} | \le 0.01$).
     - Enforces that all questions have at least 2 options and valid correct answers.
     - Compiles immutable `publishedPayload` (with answer keys) and `presentationPayload` (answer keys stripped).
     - Atomically transitions status to `PUBLISHED` and logs immutable audit action.
  5. Expose REST endpoints under `/api/v1/cbt/exams`.
- **Verification Gate:** Author `apps/api/test/cbt-authoring.e2e.test.js` (validating draft creation, teacher scope authorization, points mismatch rejection, atomic publication, and payload secrecy).

---

### Stage 3: Student Attempt Session, Randomization & Objective Auto-Grading Engine Tier
- **Objectives:**
  1. Implement `CBTRandomizerService` (Decision E):
     - Question permutation: deterministic Fisher-Yates shuffle seeded by $\text{HMAC\_SHA256}(\text{attemptId}, \text{studentId})$.
     - Option permutation: deterministic Fisher-Yates shuffle seeded by $\text{HMAC\_SHA256}(\text{attemptId}, q.\text{id})$.
     - Preserves relational `CBTOption.id` for objective scoring.
     - Resumption invariance: browser refresh re-derives identical order.
  2. Implement `CBTAttemptService`:
     - `startAttempt`: Verifies student enrollment, class/arm scope, and active exam window. Returns sanitized `presentationPayload` and existing `savedAnswers` with integer versions. Enforces single-attempt rule.
     - `saveAnswer`: Computes server deadline $\min(\text{endDateTime}, \text{startedAt} + \text{duration})$. Enforces **zero grace period**; rejects late requests immediately with HTTP 403. Executes atomic CAS:
       `UPDATE acd_cbt_attempt_answers SET answer_payload = $payload, version = version + 1 WHERE id = $id AND version = $expectedVersion`.
     - `submitAttempt`: Atomically transitions status `IN_PROGRESS -> SUBMITTED`. Evaluates objective answers (`SINGLE_CHOICE`, `MULTIPLE_CHOICE`, `TRUE_FALSE`). Computes pure `Prisma.Decimal` score and percentage. Transitions to `GRADED`.
  3. Expose REST endpoints under `/api/v1/cbt/student`.
- **Verification Gate:** Author unit test suite `apps/api/test/cbt-marking.unit.test.js` (100% objective grading accuracy), `apps/api/test/cbt-randomization.unit.test.js` (reproducibility and secrecy), and `apps/api/test/cbt-attempt.e2e.test.js` (zero-grace-period timer rejection, CAS version increments, atomic race resolution).

---

### Stage 4: Frontend Exam Studio & Interactive Student Test Runner Tier
- **Objectives:**
  1. Author Admin/Teacher Exam Studio (`apps/web/src/app/dashboard/cbt/page.tsx`):
     - Academic context filters, exam listing, status cards.
     - Multi-step exam creation modal.
     - Interactive question composer with dynamic options and live point sum validator bar.
     - Single-click atomic publication with feedback alerts.
  2. Author Student Examination Center (`apps/web/src/app/dashboard/cbt/student/page.tsx` or `/student/cbt`):
     - Active exam list with "Start Exam" confirmation modal.
     - Focused examination canvas: fixed top countdown timer with 5m/1m color warnings.
     - In-flight autosave queue: buffers option selections per question, sending monotonic `expectedVersion` values and resolving 409 conflicts safely.
     - Collapsible question drawer with Answered, Flagged, and Unanswered pills.
     - Safe submission modal with answered questions summary.
     - Offline detection banner with automatic reconnection retries.
  3. Author Teacher Monitoring UI (`apps/web/src/app/dashboard/cbt/teacher/page.tsx`):
     - Real-time candidate attempt progress table and score summaries.
- **Verification Gate:** Author `apps/web/test/cbt-studio.frontend.test.mjs` and `apps/web/test/cbt-runner.frontend.test.mjs`.

---

### Stage 5: Monorepo Production Build & Full Hardening Gate
- **Objectives:**
  1. Run full automated regression suites across database, API, and web.
  2. Verify production bundle compilation (`tsc` on API, `next build` on web).
  3. Prepare comprehensive manual browser testing guide for owner acceptance.
  4. Create Git checkpoint commit on `main`.
- **Verification Gate:** Zero errors across all test suites, zero TypeScript compiler errors, clean Next.js build.

---

## 3. Strict Guardrails & Safety Protocols

1. **`schoolos_v2_test` Only:** All migrations and tests execute exclusively against `schoolos_v2_test`.
2. **Frozen `schoolos_v2_dev` Baseline:** Untouched at all times (remains at 21 tables, 5 migrations).
3. **Legacy SchoolOS Project:** Untouched; strictly read-only behavioral reference.
4. **Step 5G Boundary:** Zero writes to `AssessmentScore` or `GradebookSubmission` during Step 5F.
5. **No Schema Edits Before Authorization:** Stage 1 will only begin after the owner explicitly approves this implementation plan.
