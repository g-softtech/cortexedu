# SchoolOS v2 — Step 5F: Legacy CBT Parity Audit & Architectural Comparison

> **DOCUMENT STATUS:** **FINAL AUDIT & COMPARATIVE ANALYSIS**  
> **Legacy Reference Path:** `C:\Users\gbemi\OneDrive\Desktop\schoolOS` (Inspected & Verified, Strictly Read-Only)  
> **Target SchoolOS v2 Path:** `C:\Users\gbemi\OneDrive\Desktop\schoolOS-v2` (Active Workspace)  
> **Preceding Baseline:** Branch `main` at commit [`1093319`](file:///c:/Users/gbemi/OneDrive/Desktop/schoolOS-v2) (`docs(academics): formally close Step 5E upon owner manual acceptance and record Step 5F readiness`)  
> **Scope Boundary:** Investigation, code-path tracing, and architectural specification only. **No feature implementation, source code edits, Prisma schema alterations, migrations, database writes, or test executions are authorized by this document.**

---

## 1. Executive Summary & Verification of Project Locations

A comprehensive code-level forensic audit of Computer-Based Testing (CBT) was conducted across both project codebases:
1. **Legacy SchoolOS Project (`schoolos`):**
   - Verified Absolute Path: `C:\Users\gbemi\OneDrive\Desktop\schoolOS`
   - Verified as an existing monorepo with `apps/api-gateway`, `apps/web-app`, and `packages/core-platform`.
   - Used strictly as a read-only behavioral reference to inspect legacy CBT models, routes, services, UI components, and test suites.
2. **SchoolOS v2 Project (`schoolos-v2`):**
   - Verified Absolute Path: `C:\Users\gbemi\OneDrive\Desktop\schoolOS-v2`
   - Active, hardened repository featuring multi-tenant and multi-campus scoping, PostgreSQL check constraints, pure `Prisma.Decimal` arithmetic, and a fully accepted Step 5E Gradebook foundation (133/133 tests passed).

---

## 2. Forensic Audit of Legacy CBT Implementation

### 2.1 Legacy File Ledger & Traced Code Paths

| Subsystem | Legacy Source File Path | Traced Responsibility & Verification Findings |
| :--- | :--- | :--- |
| **Prisma Schema** | `packages/core-platform/prisma/schema.prisma` (L1400–L1475) | Defines `CBTExam` (`acd_cbt_exams`), `CBTQuestion` (`acd_cbt_questions`), `CBTAttempt` (`acd_cbt_attempts`), `CBTAttemptAnswer` (`acd_cbt_attempt_answers`). Enums: `QuestionType`, `CBTStatus`, `CBTAttemptStatus`. Uses JavaScript `Float`. |
| **Prisma Migration** | `packages/core-platform/prisma/migrations/20261003120000_phase6c_cbt_schema_refactor` | Migration creating the 4 CBT tables and relations to `AssessmentComponent`, `StaffProfile`, `Student`, `School`, and `Tenant`. |
| **NestJS Module** | `apps/api-gateway/src/modules/cbt/cbt.module.ts` | Registers controllers (`StudentPortalCBTController`, `TeacherCBTController`, `AdminCBTController`) and providers (`CBTAttemptService`, `CBTCompilerService`, `CBTService`, `AdminCBTService`, `TeacherCBTService`). |
| **Admin Controller** | `apps/api-gateway/src/modules/cbt/controllers/admin-cbt.controller.ts` | Endpoints at `/api/v1/academics/cbt/admin`: `POST /exams` (create draft), `PUT /exams/:id` (update draft), `PUT /exams/:id/questions` (sync questions), `POST /exams/:id/publish` (compile snapshots & publish), `POST /exams/:id/compile` (hand-off to compiler). |
| **Teacher Controller**| `apps/api-gateway/src/modules/cbt/controllers/teacher-cbt.controller.ts` | Endpoints at `/api/v1/academics/teacher/cbt`: `GET /exams`, `GET /exams/:id`, `GET /exams/:id/attempts`, `GET /attempts/:id`, `PUT /attempts/:id/review`, `POST /exams/:id/compile`. |
| **Student Controller**| `apps/api-gateway/src/modules/cbt/controllers/student-portal-cbt.controller.ts` | Endpoints at `/api/v1/portal/student/cbt`: `POST /:id/start`, `POST /:id/answer`, `POST /:id/submit`. |
| **Attempt Service** | `apps/api-gateway/src/modules/cbt/services/cbt-attempt.service.ts` | Implements student authorization, eligibility validation, `startAttempt` (with `sanitizePresentationPayload`), `saveAnswer` (server deadline enforcement & CAS version check), and `submitAttempt` (objective auto-grading). |
| **Admin Service** | `apps/api-gateway/src/modules/cbt/services/admin-cbt.service.ts` | Manages draft lifecycle, points validation ($\sum \text{points} = \text{component.maxScore}$), dual-payload generation (`gradingSnapshot` vs `presentationSnapshot`), and atomic publish transaction. |
| **Teacher Service** | `apps/api-gateway/src/modules/cbt/services/teacher-cbt.service.ts` | Scopes exams and attempts strictly to active `teacherSubjectAssignments` matching academic year, term, class, and arm. |
| **Compiler Service** | `apps/api-gateway/src/modules/cbt/services/cbt-compiler.service.ts` | Compiles GRADED attempts into `AssessmentScore` with `provenance: CBT`, respects `CBT_MANUAL_OVERRIDE`, records `ScoreAuditLog`, and calls `ResultsEngineService`. (Step 5G boundary). |
| **Admin Frontend** | `apps/web-app/src/app/dashboard/cbt/page.tsx` | UI for academic context filtering, exam listing, exam draft creation, question authoring modal, status change to PUBLISHED, and compilation trigger. |
| **Student Frontend** | `apps/web-app/src/app/portal/student/cbt/page.tsx` | UI for listing active CBT exams, exam taking modal, option selection with autosave dispatch, and final submission. |
| **Teacher Frontend** | `apps/web-app/src/app/portal/teacher/cbt/page.tsx` & subpages | Teacher CBT overview, exam attempt monitoring (`[examId]/page.tsx`), and subjective marking review page (`[examId]/attempts/[attemptId]/page.tsx`). |
| **Automated Tests** | `apps/api-gateway/src/modules/cbt/services/cbt-attempt-security.spec.ts` | Unit tests for class/arm scope, availability windows, snapshot secrecy, client score spoofing rejection, server-authoritative timer, and duplicate submission idempotency. |
| **Integration Test** | `apps/api-gateway/test/admin-cbt-isolated.ts` & `phase6g-cbt-results-integration.ts` | Integration tests verifying concurrent publication mutex, snapshot creation, and end-to-end gradebook compilation. |

---

### 2.2 Deep-Dive Tracing of Core Legacy Workflows

#### 1. Exam Creation & Scope Validation
- **Legacy Path:** `AdminCBTService.createDraft`
- An admin selects an `AssessmentComponent`. The system looks up `component.classId`, `component.subjectId`, etc.
- Resolves an active `TeacherSubjectAssignment` for author attribution.
- Enforces `availableFrom < availableTo` and creates a `CBTExam` in `DRAFT` status.
- *Limitation:* The exam model was tightly coupled to `assessmentComponentId @unique` from day one, preventing any standalone diagnostic or entrance test.

#### 2. Question Creation & Points Summation
- **Legacy Path:** `AdminCBTService.syncQuestions` & `AdminCBTService.publishExam`
- Questions were created by completely replacing all questions in a transaction (`tx.cBTQuestion.deleteMany` followed by `tx.cBTQuestion.createMany`).
- Supported types: `SINGLE_CHOICE`, `MULTIPLE_CHOICE`, `TRUE_FALSE`, `SUBJECTIVE`.
- When an exam is published:
  - Enforces `questions.length > 0` and `points > 0`.
  - Enforces that the total sum of question points equals `assessmentComponent.maxScore` ($| \sum \text{points} - \text{maxScore} | \le 0.01$).
  - For `SINGLE_CHOICE` and `MULTIPLE_CHOICE`, requires at least 2 options and validates that `correctOption` is within valid array bounds.

#### 3. Dual-Payload Architecture & Secrecy
- **Legacy Path:** `AdminCBTService.publishExam` lines 140–165
- When published, two snapshots are compiled:
  - `publishedPayload`: Contains full question details, `points`, `options`, `correctOption`, and `correctAnswerPayload`. Stored securely on the server.
  - `presentationPayload`: Stripped of all `correctOption`, `correctOptions`, and `correctAnswerPayload`.
- When a student calls `startAttempt`, `CBTAttemptService.sanitizePresentationPayload` runs an additional defensive pass stripping any secret fields.
- **Verification:** Unit tests in `cbt-attempt-security.spec.ts` verify that the student payload contains zero occurrences of `correctOption`.

#### 4. Student Sitting, Autosave & Timing
- **Legacy Path:** `CBTAttemptService.saveAnswer`
- When a student selects an option:
  - Validates `authoritativeDeadline = Math.min(exam.availableTo, attempt.startTime + durationMinutes * 60000)`.
  - If current server time exceeds the deadline, the attempt is immediately forced into submission, and the answer is rejected with HTTP 403.
  - Validates that the selected option is a legitimate option within the published question snapshot.
  - Updates `CBTAttemptAnswer` with atomic CAS versioning (`updateMany({ where: { id, version }, data: { answerPayload, version: { increment: 1 } } })`).
- *Defect in Legacy Frontend:* `apps/web-app/src/app/portal/student/cbt/page.tsx` hardcoded `expectedVersion: 1` on every autosave call, breaking the CAS sequence after the first answer!

#### 5. Objective Auto-Grading & Routing
- **Legacy Path:** `CBTAttemptService.processSubmission`
- Triggered on student submission or timer expiration.
- Atomic state change: `updateMany({ where: { id, status: 'IN_PROGRESS' }, data: { status: 'SUBMITTED', submitTime } })`.
- Objective scoring:
  - `SINGLE_CHOICE` & `TRUE_FALSE`: Compares `selectedOption === q.correctOption`. Awards `q.points`.
  - `MULTIPLE_CHOICE`: Compares `selectedOptions` array with `correctOptions` array (exact match). Awards `q.points`.
  - `SUBJECTIVE`: Flags `requiresManualReview = true`.
- If purely objective, status immediately transitions to `GRADED` with `totalScore`. If subjective, status transitions to `PENDING_REVIEW`.

#### 6. Idempotency & Concurrency Protection
- Repeated calls to `submitAttempt` for an already-graded attempt return the existing `status` and `totalScore` without recalculating or creating duplicate records.
- Publication concurrency: Atomic CAS `updateMany({ where: { id, status: 'DRAFT' } })` ensures only one concurrent admin publish succeeds. Verified by `admin-cbt-isolated.ts` (1 success, 9 conflict rejections).

---

## 3. Comprehensive Feature-Parity Matrix

| Feature / Capability | Legacy SchoolOS Implementation | SchoolOS v2 Baseline Status | Proposed SchoolOS v2 Architecture | Priority & Target Milestone |
| :--- | :--- | :--- | :--- | :--- |
| **Exam Creation & Management** | Supported via `AdminCBTController` and `admin-cbt.service.ts`. Statuses: `DRAFT`, `PUBLISHED`, `ACTIVE`, `CLOSED`. | Zero CBT models or routes exist in v2. | Add `CBTExam` model with `tenantId`, `schoolId`, `campusId`, `academicYearId`, `termId`, `subjectId`, `classId`, `armId`. Multi-campus scoped. | **Initial Parity** (Step 5F Stage 1–2) |
| **1:1 Gradebook Component Link** | Required `assessmentComponentId @unique` on draft creation. | `AssessmentComponent` exists and accepted in Step 5E. | Make `assessmentComponentId` optional in draft, but required prior to Gradebook compilation. | **Necessary Hardening** (Step 5F Stage 1) |
| **Objective Question Authoring** | Supported `SINGLE_CHOICE`, `MULTIPLE_CHOICE`, `TRUE_FALSE`. Transactional sync. | Not implemented. | Independent `CBTQuestion` and `CBTOption` relational entities with exact points validation. | **Initial Parity** (Step 5F Stage 2) |
| **Subjective Question Authoring** | Supported `SUBJECTIVE` in enum and teacher review UI, but lacked autosave drafts and word limits. | Not implemented. | Reserve `SUBJECTIVE` in enum per Decision D. Exclude from initial active authoring. | **Deferred Enhancement** (Post-Step 5F) |
| **Question Randomization** | **None.** All candidates received questions in identical order. | Not implemented. | Deterministic pseudo-randomization seeded by `hash(attemptId, studentId, questionId)` per Decision E. | **Necessary Hardening** (Step 5F Stage 3) |
| **Option Randomization** | **None.** Options were in fixed index order. | Not implemented. | Deterministic option shuffle per attempt per Decision E. | **Necessary Hardening** (Step 5F Stage 3) |
| **Dual-Payload Snapshot Secrecy** | Server `publishedPayload` vs client `presentationPayload`. | Not implemented. | Preserve dual-payload architecture. Guarantee zero answer keys in client payloads. | **Initial Parity** (Step 5F Stage 2) |
| **Server-Authoritative Timer** | Computed `deadline = min(availableTo, start + duration)`. Rejected late saves. | Not implemented. | Preserve server-authoritative deadline with 30s network grace period and auto-submit. | **Initial Parity** (Step 5F Stage 3) |
| **Autosave with CAS Versioning** | Backend had atomic `updateMany` on `version`, but frontend hardcoded `expectedVersion: 1`. | Not implemented. | True end-to-end CAS versioning tracking actual question versions in React state. | **Necessary Hardening** (Step 5F Stage 4) |
| **Autonomous Objective Marking** | Immediate grading for `SINGLE_CHOICE`, `MULTIPLE_CHOICE`, `TRUE_FALSE`. | Not implemented. | Pure `Prisma.Decimal` objective calculation engine. Floating-point safe. | **Necessary Hardening** (Step 5F Stage 3) |
| **Multi-Attempt Configuration** | Rigid 1-attempt constraint `@@unique([tenantId, examId, studentId])`. | Not implemented. | Configurable `maxAttempts` (default 1) with `@@unique([examId, studentId, attemptNumber])`. | **Necessary Hardening** (Step 5F Stage 1) |
| **Student UI & Test Runner** | Basic modal with vertical scroll; no live countdown timer; no question index drawer. | Not implemented. | Modern, responsive test-taking interface with live countdown timer, 5m/1m warnings, and question index. | **Necessary Hardening** (Step 5F Stage 4) |
| **Teacher Review Portal** | Read-only listing of assigned exams and attempts; manual subjective scoring. | Not implemented. | Teacher monitoring dashboard scoped by `TeacherSubjectAssignment`. | **Initial Parity** (Step 5F Stage 4) |
| **Gradebook Score Ingestion** | `CBTCompilerService` compiled scores into `AssessmentScore` with `provenance: CBT`. | Accepted in Step 5E (`AssessmentScore.provenance`). | Hand-off to dedicated Step 5G milestone. Zero direct Gradebook writes in Step 5F. | **Deferred to Step 5G** |
| **Centralized Question Banks** | Not implemented in legacy. | Not implemented. | Exam-specific questions only per Decision F. Centralized question banks deferred. | **Deferred Enhancement** (Post-Step 5F) |

---

## 4. Key Architectural Insights for SchoolOS v2

1. **Strict Decoupling from Gradebook Compilation:**  
   Step 5F must focus exclusively on the examination engine: exam authoring, question management, student sitting, timer enforcement, and objective auto-grading. Downstream compilation into `AssessmentScore` rows is the dedicated domain of Step 5G.
2. **Elimination of JavaScript `Float` Precision Leaks:**  
   The legacy codebase used JavaScript `Float` for points and scores (`points Float`, `totalScore Float?`), creating subtle rounding discrepancies. SchoolOS v2 will enforce `Decimal(5, 2)` across all CBT models and services.
3. **True Per-Attempt Randomization (Decision E):**  
   The legacy codebase had zero shuffling. In SchoolOS v2, question and option sequences will be deterministically shuffled using a per-attempt hash seed. A student who refreshes their browser will see the exact same shuffled order, while a peer in the same room will see a different order.
4. **Resilient Frontend Autosave & Timer:**  
   The legacy student frontend failed to track CAS versions and lacked an active visual countdown timer. SchoolOS v2 will implement an interactive timer component with synchronized server time checks and accurate local version tracking.
5. **Multi-Campus Isolation:**  
   SchoolOS v2 requires `campusId` on all tenant-scoped academic models, ensuring complete isolation across multi-campus school configurations.
