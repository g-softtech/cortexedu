# SchoolOS v2 — Step 5F: Computer-Based Testing (CBT) Examination Engine — Staged Implementation Plan

> **DOCUMENT STATUS:** **COMPLETED, HARDENED & OWNER ACCEPTANCE CONFIRMED (30 OCTOBER 2026)**  
> **Preceding Baseline:** Branch `main` at commit [`e2437ec`](file:///c:/Users/gbemi/OneDrive/Desktop/schoolOS-v2)  
> **Authoritative Design Contract:** [`docs/STEP_5F_FINAL_DESIGN_CONTRACT.md`](file:///c:/Users/gbemi/OneDrive/Desktop/schoolOS-v2/docs/STEP_5F_FINAL_DESIGN_CONTRACT.md)  
> **Legacy CBT Parity Audit:** [`docs/STEP_5F_LEGACY_CBT_PARITY_AUDIT.md`](file:///c:/Users/gbemi/OneDrive/Desktop/schoolOS-v2/docs/STEP_5F_LEGACY_CBT_PARITY_AUDIT.md)  
> **Target Database:** `schoolos_v2_test` (44 tables verified; 14 applied migrations)  
> **Scope Boundary:** Step 5F Stages 1–5 fully complete, tested, and verified. Owner manual browser acceptance confirmed for CBT assessment-component linking and publishing. Step 5G and deferred publishing permissions follow-up are strictly gated.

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
  4. Stage 1 Migration Safety Verification & Datasource Analysis:
     - **Datasource Selection Mechanism:** Prisma resolves its datasource from `packages/database/prisma/schema.prisma` via `env("DATABASE_URL")`. If the process environment does not define `DATABASE_URL`, Prisma automatically loads `packages/database/.env`, which defaults to the **frozen `schoolos_v2_dev` database**.
     - **Inadvertent Dev Target Prevention:** Every script, migration command, and test suite must explicitly inject `$env:DATABASE_URL="postgresql://schoolos:schoolos_password@localhost:5432/schoolos_v2_test"`. Before any operation, a pre-flight Node script runs `verifyLiveTargetConnection(prisma, 'schoolos_v2_test')` which executes `SELECT current_database()` and halts immediately if the target is anything other than `schoolos_v2_test`.
     - **Migration Command Assessment (`migrate dev --create-only` vs `migrate diff` + `deploy`):** `prisma migrate dev --create-only` is **not approved** because it requires shadow database generation, can prompt for interactive database resets upon unmanaged drift detection, and is incompatible with non-interactive headless workflows. Instead, the project's verified procedure uses deterministic schema diffing followed by non-interactive deployment.
  5. **Authoritative 10-Step Stage 1 Execution Runbook:**
     - **Step 1: Git Working-Tree Verification:** Assert clean Git working tree on branch `main` at the approved documentation checkpoint.
     - **Step 2: Live Target Database Pre-flight Check:** Execute read-only connection query `SELECT current_database()`.
     - **Step 3: Fail-Closed Database Name Assertion:** Abort execution immediately (`process.exit(1)`) unless the returned database name is exactly `'schoolos_v2_test'`.
     - **Step 4: Backup Integrity Confirmation:** Confirm `scratch/backups/schoolos_v2_test_pre_cleanup_2026-10-25T08-15-18-181Z.dump` exists and has size $\ge 290,000$ bytes before any schema edits.
     - **Step 5: Additive Schema Edit & Migration Generation:**
       - Append the 4 CBT models and 3 enums to `packages/database/prisma/schema.prisma`.
       - Create directory `packages/database/prisma/migrations/20261028120000_add_cbt_examination_engine/`.
       - Generate pure additive SQL without shadow database or interactive prompts:
         ```powershell
         $env:DATABASE_URL="postgresql://schoolos:schoolos_password@localhost:5432/schoolos_v2_test"
         pnpm --filter @schoolos/database exec prisma migrate diff --from-url "$env:DATABASE_URL" --to-schema-datamodel ./prisma/schema.prisma --script > packages/database/prisma/migrations/20261028120000_add_cbt_examination_engine/migration.sql
         ```
       - *(Prerequisite Analysis: `prisma migrate diff` with `--from-migrations` strictly requires `--shadow-database-url`. Using `--from-url "$env:DATABASE_URL"` compares the clean 39-table `schoolos_v2_test` catalog directly against `./prisma/schema.prisma` completely read-only, producing the identical additive SQL without creating or requiring a shadow database).*
     - **Step 6: SQL Inspection & Constraint Injection:** Inspect the generated SQL file and append the 5 verified PostgreSQL check constraints (`chk_cbt_exam_duration`, `chk_cbt_exam_marks`, `chk_cbt_exam_dates`, `chk_cbt_question_points`, `chk_cbt_attempt_scores`).
     - **Step 7: Non-Interactive Migration Deployment:** Apply the approved migration strictly to `schoolos_v2_test`:
       ```powershell
       $env:DATABASE_URL="postgresql://schoolos:schoolos_password@localhost:5432/schoolos_v2_test"
       pnpm --filter @schoolos/database prisma migrate deploy
       ```
     - **Step 8: Post-Migration Catalog & Schema Verification:**
       - Verify `_prisma_migrations` status: 14 active applied migrations (16 total rows including 2 historical rollbacks).
       - Verify table count increases from 39 to 44 tables in `schoolos_v2_test` (5 CBT tables added).
       - Assert all 5 check constraints, compound foreign keys, and unique indexes exist in PostgreSQL information schema.
     - **Step 9: Prisma Client Generation & Build:**
       ```powershell
       pnpm --filter @schoolos/database prisma generate
       pnpm --filter @schoolos/database build
       ```
     - **Step 10: Fail-Closed Database Integrity Test Suite Execution:**
       - Author and run `packages/database/test/cbt.integrity.test.js` using `createIsolatedTestClient('schoolos_v2_test')`.
       - Verify 100% pass across all 11 database test suites (108 tests: 96 existing + 12 CBT tests).
       - Assert `schoolos_v2_dev` remains strictly frozen at 21 tables and 5 migrations.
- **Verification Gate (PASSED):** 12/12 pass on `cbt.integrity.test.js` and 108/108 across all 11 database test suites. Zero drift against `schoolos_v2_test`. Exactly 44 tables. Frozen baseline `schoolos_v2_dev` untouched (21 tables, 5 migrations).

---

---

### Stage 2: CBT Core Authoring, Validation & Publication Engine Tier (COMPLETED & VERIFIED ON MAIN)
- **Objectives & Completed Artifacts:**
  1. Created NestJS module `apps/api/src/modules/cbt/cbt.module.ts`.
  2. Implemented `CBTExamService` (`createDraftExam`, `updateDraftExam`, `getExamById`, `listExams`, `closeExam`):
     - Multi-campus & tenant scoping: verifies `tenantId`, `schoolId`, `campusId`.
     - Teacher assignment authorization: queries active `TeacherSubjectAssignment` record; enforces `PRIMARY` teacher assignment gate; rejects unauthorized teachers with 403 (`PRIMARY_TEACHER_ASSIGNMENT_REQUIRED`).
  3. Implemented `CBTQuestionService` for atomic transactional syncing of questions, options, and points:
     - Strict objective-only boundary: `SINGLE_CHOICE`, `MULTIPLE_CHOICE`, `TRUE_FALSE`.
     - Explicit rejection of `SUBJECTIVE` questions with 400 Bad Request (`SUBJECTIVE_NOT_SUPPORTED`).
     - Enforces positive points and minimum 2 options per question.
  4. Implemented `CBTPublicationService`:
     - Validates that total question points sum exactly to `exam.totalMarks` and linked `AssessmentComponent.maxScore` ($| \sum \text{points} - \text{totalMarks} | \le 0.01$).
     - Enforces that all questions have at least 2 options and valid correct answers.
     - Compiles immutable `publishedPayload` (with authoritative answer keys for scoring) and `presentationPayload` (student-safe; completely stripped of all `isCorrect` flags and `explanation` text).
     - Atomically transitions status to `PUBLISHED` and records structured audit logs.
  5. Implemented `CBTExamController` exposing REST endpoints under `@Controller("api/v1/cbt/exams")`.
  6. Enforced strict post-publication immutability: editing exam metadata or questions for non-`DRAFT` exams is rejected with 409 Conflict (`CANNOT_EDIT_PUBLISHED_EXAM`).
- **Verification Gate (PASSED):** 25/25 tests passing in `apps/api/test/cbt-authoring.e2e.test.js` with 100% fixture teardown. Full regression clean across API and database.

---

### Stage 3: Student Attempt Session, Randomization & Objective Auto-Grading Engine Tier (COMPLETED & VERIFIED ON MAIN)
- **Objectives & Completed Artifacts:**
  1. Implemented `CBTRandomizerService` (Decision E):
     - Question permutation: deterministic Fisher-Yates shuffle seeded by $\text{HMAC\_SHA256}(\text{candidateId}, \text{attemptId}, \text{examId})$.
     - Option permutation: deterministic Fisher-Yates shuffle seeded by $\text{HMAC\_SHA256}(\text{candidateId}, \text{attemptId}, q.\text{id})$.
     - Preserves relational `CBTOption.id` for objective scoring.
     - Resumption invariance: browser refresh and reconnect re-derives identical order.
  2. Implemented `CBTAttemptService`:
     - `startAttempt`: Verifies student enrollment, active status, and class/arm cohort. Pre-allocates blank answer records with version 1 in a single transaction. Returns sanitized `presentationPayload` and existing `savedAnswers` with integer versions. Enforces single-attempt rule (`@@unique([examId, studentId])`).
     - `saveAnswer`: Computes server deadline $\min(\text{endDateTime}, \text{startedAt} + \text{duration})$. Enforces **zero grace period**; rejects late requests immediately with HTTP 403 `EXAM_DEADLINE_EXPIRED` and marks attempt as `TIMED_OUT`. Executes atomic CAS:
       `UPDATE acd_cbt_attempt_answers SET answer_payload = $payload, version = version + 1 WHERE id = $id AND version = $expectedVersion`.
     - **Finalization Concurrency Safety Contract (Consistency Check C Backstop):**
       Finalization executes atomic conditional state transition via row-level CAS:
       `UPDATE "acd_cbt_attempts" SET "status" = $targetStatus, ... WHERE "id" = $attemptId AND "status" = 'IN_PROGRESS'`.
       If 0 rows are updated, duplicate submission or race conditions return existing finalized result idempotently.
     - `submitAttempt`: Atomically transitions status `IN_PROGRESS -> SUBMITTED` via atomic CAS. Evaluates objective answers (`SINGLE_CHOICE`, `MULTIPLE_CHOICE`, `TRUE_FALSE`). Enforces exact all-or-nothing matching for `MULTIPLE_CHOICE`. Computes pure `Prisma.Decimal` score and percentage with half-up 2-decimal rounding. Transitions to `GRADED`.
     - `getAttemptResult`: Privacy-guaranteed result inspection. Withholds scores when `showScoreImmediate: false`; never leaks answer keys or question correctness markers.
  3. Registered REST endpoints under `/api/v1/cbt/student` in `CBTStudentController`.
- **Verification Gate (PASSED):** 43/43 tests passing in `apps/api/test/cbt-attempt.e2e.test.js` with 100% fixture teardown. Full CBT API suite passing (68/68 CBT API tests: 25 authoring + 43 attempt, plus 12 CBT database integrity tests = 80 CBT tests total). Full database test suite passing (108/108 tests). Zero compilation errors in `@schoolos/api` (`tsc`) and `@schoolos/database` (`tsc -b`).

---

### Stage 4: Frontend Exam Studio & Interactive Student Test Runner Tier (COMPLETED & VERIFIED ON MAIN)
- **Delivered Deliverables & Implementation:**
  1. Author Admin/Teacher Exam Studio (`apps/web/src/app/dashboard/cbt/exams/page.tsx`):
     - Filterable examination list with status badges (`DRAFT`, `PUBLISHED`, `CLOSED`), time windows, and total/pass marks.
     - Multi-step draft exam creation modal with academic context bindings (academic year, term, subject, class, arm, assessment component).
     - Interactive objective question composer supporting `SINGLE_CHOICE`, `MULTIPLE_CHOICE`, and `TRUE_FALSE` with dynamic choice management, option ordering, points allocation, and live total point validation bar.
     - Strict exclusion of subjective questions per Step 5F scope boundary.
     - Atomic publication trigger with point-matching validation alerts and confirmation modal.
     - Exam closure action with preserved snapshot audit retention.
  2. Author Student Examination Center & Portal (`apps/web/src/app/dashboard/cbt/page.tsx`):
     - Active published examination catalog with metadata badges, time windows, and start examination trigger.
     - Pre-flight examination start modal explaining timer rules, continuous autosave, and strict deadline.
     - Integration with `POST /api/v1/cbt/student/attempts/start` navigating candidates directly to `/cbt/runner/[attemptId]`.
     - Staff navigation banner with direct access to Teacher Exam Studio.
  3. Author Student Examination Runner (`apps/web/src/app/cbt/runner/[attemptId]/page.tsx`):
     - Full-screen focused candidate testing canvas with question navigation palette (answered, current, unanswered pills, flagged for review).
     - Server-authoritative countdown timer with persistent remaining time calculation, urgent visual warnings (< 5 min amber, < 1 min emergency pulse), and automatic submission on expiration.
     - Debounced concurrency-safe autosave with CAS optimistic locking (`expectedVersion`), in-flight status indicators (`saving`, `saved`, `conflict`, `error`), pending buffer queue, and automatic retry.
     - Safe attempt finalization review modal showing completion statistics and unanswered warnings.
     - Privacy-guaranteed post-submission result card with immediate score display when authorized (`showScoreImmediate: true`) or institutional review notice withholding scores (`showScoreImmediate: false`). Answer keys and explanations zero-leaked.
  4. Dashboard Integration: Direct navigation banner on `/dashboard` directing staff to Exam Studio and students to Candidate Runner.
- **Verification Gate (PASSED):** Next.js 16 production build (`pnpm --filter @schoolos/web build`) compiled with 0 TypeScript errors across all 16 static/dynamic routes. Direct frontend test coverage clean across `cbt-studio.frontend.test.mjs` (5/5) and `cbt-runner.frontend.test.mjs` (6/6), with all 89 web frontend tests passing (100%).

---

### Stage 5: Monorepo Production Build & Full Hardening Gate (COMPLETED & ACCEPTED — 30 OCTOBER 2026)
- **Hardening Findings & Build Ledger:**
  1. **Next.js Production Build (`@schoolos/web`):**
     - Command: `pnpm --filter @schoolos/web build`
     - Status: **PASSED (Exit Code: 0)** across all 16 static/dynamic routes.
     - Prerendered routes verified: `/cbt/runner/[attemptId]`, `/dashboard/cbt`, `/dashboard/cbt/exams`, `/dashboard`, `/login`.
  2. **TypeScript Compilation Across Monorepo:**
     - `@schoolos/web`: `pnpm --filter @schoolos/web exec tsc --noEmit` -> **PASSED (Exit Code: 0, 0 errors)**
     - `@schoolos/api`: `pnpm --filter @schoolos/api build` (`tsc`) -> **PASSED (Exit Code: 0, 0 errors)**
     - `@schoolos/database`: `pnpm --filter @schoolos/database exec tsc -b` -> **PASSED (Exit Code: 0, 0 errors)**
  3. **Automated Frontend Regression Verification:**
     - `cbt-studio.frontend.test.mjs`: 6/6 tests passing (100%), including component API response parser, loading state, cohort prerequisite guidance, and modal contracts.
     - `cbt-runner.frontend.test.mjs`: 6/6 tests passing (100%).
     - Full web test suite: 90/90 tests passing (100%) across `apps/web/test/*.test.mjs`.
  4. **Automated Backend & Database Regression Verification (Target: `schoolos_v2_test`):**
     - `cbt.integrity.test.js`: 12/12 passing (100%), verifying PostgreSQL check constraints, compound foreign keys, and single-attempt uniqueness.
     - `cbt-authoring.e2e.test.js`: 25/25 passing (100%), verifying draft exam lifecycle, objective question types, point balance publication gates, answer-key secrecy, and immutability.
     - `cbt-attempt.e2e.test.js`: 43/43 passing (100%), verifying student candidate session start, deterministic randomization, atomic CAS autosave, server-authoritative timer, and objective scoring.
     - Full CBT test coverage: 92/92 automated tests passing across 5 suites (12 DB + 25 authoring + 43 attempt + 12 frontend).
  5. **Security, Secrecy & Database Integrity Audit:**
     - Verified `CBTRandomizerService.randomizePresentationQuestions()` completely strips `isCorrect`, `explanation`, and `publishedPayload` from candidate payloads.
     - Verified `CBTAttemptService` strictly enforces student eligibility, class cohort, class arm, single-attempt, server-authoritative timer, and privacy-protected result display (`showScoreImmediate`).
     - Target database `schoolos_v2_test` verified at 44 tables and 14 migrations.
     - Baseline database `schoolos_v2_dev` verified strictly frozen and untouched at 21 tables and 5 migrations.
  6. **Owner Manual Browser Acceptance (CONFIRMED — 30 OCTOBER 2026):**
     - **Acceptance Status:** **PASSED & CONFIRMED BY OWNER**
     - **Accepted Workflow:** The owner manually tested and verified the CBT assessment-component linking and publishing workflow in the browser at `http://localhost:3002/dashboard/cbt/exams`.
     - **Verified Actions:**
       1. Logged into Teacher CBT Exam Studio with verified teacher credentials (`tosinjaiyeoba@yahoo.com`).
       2. Opened examination metadata modal for `JSS 3 MID TERM TEST`.
       3. Selected Class Cohort (`Other Class 1792965182672`).
       4. Populated and linked authoritative Gradebook component (`Continuous Assessment 1792964512284`, Max: 20 marks).
       5. Balanced total exam marks and question points to 20.00 / 20.00.
       6. Successfully published the examination without assessment component errors.
     - **Scope Boundary Note:** Only the CBT assessment-component linking and publishing workflow has been accepted by the owner. No other untested workflows are claimed as accepted.
- **Verification Gate (PASSED):** All builds reproducible with exit code 0; 0 compiler errors; 92/92 CBT tests passing; manual browser acceptance confirmed.

---

## 4. Planned Follow-Up (Deferred Beyond Step 5F Scope)

The following enhancement is documented as a planned follow-up and was explicitly deferred during Step 5F closure:

### CBT Publishing Permissions & Approval Workflow
- **School-Level Configurable Policy:** A configurable setting allowing each school to determine whether teachers can publish CBT exams directly or whether publication requires mandatory administrative review and approval.
- **Administrative Control:** The school-level policy is controlled and configured exclusively by School Administrators (`SCHOOL_ADMIN`, `TENANT_ADMIN`, `SUPER_ADMIN`).
- **Role/Permission Model Reuse:** Reuses existing SchoolOS v2 role and permission primitives (`TEACHER`, `SCHOOL_ADMIN`, `TENANT_ADMIN`, `SUPER_ADMIN`).
- **Backend Enforcement:** Server-side gating on all publish and approval endpoints to enforce the configured school policy.
- **Governance & Auditability:** Strict multi-tenant isolation, subject/class authorization checks, examination state machine validation (`DRAFT` $\rightarrow$ `SUBMITTED_FOR_APPROVAL` $\rightarrow$ `APPROVED` $\rightarrow$ `PUBLISHED`), and structured audit logging.
- **Automated Verification:** Comprehensive automated tests for both direct-publish mode, approval workflow mode, and unauthorized action rejections.
- **Reconciliation Note:** Before implementation begins, this feature must be formally reconciled with and authorized in `CURRENT_MASTER_EXECUTION_PLAN.md`. It is strictly excluded from Step 5F.

---

## 3. Strict Guardrails & Safety Protocols

1. **`schoolos_v2_test` Only:** All migrations and tests execute exclusively against `schoolos_v2_test`.
2. **Frozen `schoolos_v2_dev` Baseline:** Untouched at all times (remains at 21 tables, 5 migrations).
3. **Legacy SchoolOS Project:** Untouched; strictly read-only behavioral reference.
4. **Step 5G Boundary:** Zero writes to `AssessmentScore` or `GradebookSubmission` during Step 5F.
5. **No Schema Edits Before Authorization:** Stage 1 will only begin after the owner explicitly approves this implementation plan.
