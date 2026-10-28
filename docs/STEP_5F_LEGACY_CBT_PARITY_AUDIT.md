# SchoolOS v2 — Step 5F: Legacy CBT Parity Audit & Architectural Comparison

> **DOCUMENT STATUS:** **AUDITED, CORRECTED & SEALED (READY FOR IMPLEMENTATION AUTHORIZATION)**  
> **Legacy Reference Path:** `C:\Users\gbemi\OneDrive\Desktop\schoolOS` (Inspected & Verified, Strictly Read-Only)  
> **Target SchoolOS v2 Path:** `C:\Users\gbemi\OneDrive\Desktop\schoolOS-v2` (Active Workspace)  
> **Preceding Baseline:** Branch `main` at commit [`bd850e4`](file:///c:/Users/gbemi/OneDrive/Desktop/schoolOS-v2) (`docs(cbt): complete Step 5F legacy parity audit, design contract, and staged implementation plan`)  
> **Scope Boundary:** Investigation, code-path tracing, and architectural specification only. **No feature implementation, source code edits, Prisma schema alterations, migrations, database writes, or test executions are authorized by this document.**

---

## 1. Executive Summary & Verification of Project Locations

A comprehensive code-level forensic audit of Computer-Based Testing (CBT) was conducted across both project codebases:
1. **Legacy SchoolOS Project (`schoolos`):**
   - Verified Absolute Path: `C:\Users\gbemi\OneDrive\Desktop\schoolOS`
   - Verified as an existing monorepo with `apps/api-gateway`, `apps/web-app`, and `packages/core-platform`.
   - Used strictly as a read-only behavioral reference to inspect legacy CBT models, routes, services, UI components, and test suites.
   - Note on Test Evidence: Legacy test suites cited in this document were **inspected for design intent and test assertions** in the legacy repository; they were **not executed** as part of this audit, in accordance with the read-only constraint on legacy runtime.
2. **SchoolOS v2 Project (`schoolos-v2`):**
   - Verified Absolute Path: `C:\Users\gbemi\OneDrive\Desktop\schoolOS-v2`
   - Active, hardened repository featuring multi-tenant and multi-campus scoping, PostgreSQL check constraints, pure `Prisma.Decimal` arithmetic, and a fully accepted Step 5E Gradebook foundation (**133 / 133 automated tests executed and passing**).

---

## 2. Forensic Audit of Legacy CBT Implementation

### 2.1 Legacy File Ledger & Inspected Code Paths

| Subsystem | Legacy Source File Path | Traced Responsibility & Inspection Findings |
| :--- | :--- | :--- |
| **Prisma Schema** | `packages/core-platform/prisma/schema.prisma` (L1400–L1475) | Defines `CBTExam` (`acd_cbt_exams`), `CBTQuestion` (`acd_cbt_questions`), `CBTAttempt` (`acd_cbt_attempts`), `CBTAttemptAnswer` (`acd_cbt_attempt_answers`). Enums: `QuestionType`, `CBTStatus`, `CBTAttemptStatus`. Uses JavaScript `Float`. |
| **Prisma Migration** | `packages/core-platform/prisma/migrations/20261003120000_phase6c_cbt_schema_refactor` | Migration creating the 4 CBT tables and foreign keys to `AssessmentComponent`, `StaffProfile`, `Student`, `School`, and `Tenant`. |
| **NestJS Module** | `apps/api-gateway/src/modules/cbt/cbt.module.ts` | Registers controllers (`StudentPortalCBTController`, `TeacherCBTController`, `AdminCBTController`) and providers (`CBTAttemptService`, `CBTCompilerService`, `CBTService`, `AdminCBTService`, `TeacherCBTService`). |
| **Admin Controller** | `apps/api-gateway/src/modules/cbt/controllers/admin-cbt.controller.ts` | Endpoints at `/api/v1/academics/cbt/admin`: `POST /exams` (create draft), `PUT /exams/:id` (update draft), `PUT /exams/:id/questions` (sync questions), `POST /exams/:id/publish` (compile snapshots & publish), `POST /exams/:id/compile` (hand-off to compiler). |
| **Teacher Controller**| `apps/api-gateway/src/modules/cbt/controllers/teacher-cbt.controller.ts` | Endpoints at `/api/v1/academics/teacher/cbt`: `GET /exams`, `GET /exams/:id`, `GET /exams/:id/attempts`, `GET /attempts/:id`, `PUT /attempts/:id/review`, `POST /exams/:id/compile`. |
| **Student Controller**| `apps/api-gateway/src/modules/cbt/controllers/student-portal-cbt.controller.ts` | Endpoints at `/api/v1/portal/student/cbt`: `POST /:id/start`, `POST /:id/answer`, `POST /:id/submit`. |
| **Attempt Service** | `apps/api-gateway/src/modules/cbt/services/cbt-attempt.service.ts` | Implements student authorization, eligibility validation, `startAttempt` (with `sanitizePresentationPayload`), `saveAnswer` (server deadline enforcement & CAS version check), and `submitAttempt` (objective auto-grading). |
| **Admin Service** | `apps/api-gateway/src/modules/cbt/services/admin-cbt.service.ts` | Manages draft lifecycle, points validation ($\sum \text{points} = \text{maxScore}$), dual-payload generation (`gradingSnapshot` vs `presentationSnapshot`), and atomic publish transaction. |
| **Teacher Service** | `apps/api-gateway/src/modules/cbt/services/teacher-cbt.service.ts` | Scopes exams and attempts strictly to active `teacherSubjectAssignments` matching academic year, term, class, and arm. |
| **Compiler Service** | `apps/api-gateway/src/modules/cbt/services/cbt-compiler.service.ts` | Compiles GRADED attempts into `AssessmentScore` with `provenance: CBT`, respects `CBT_MANUAL_OVERRIDE`, records `ScoreAuditLog`, and calls `ResultsEngineService`. (Step 5G boundary). |
| **Admin Frontend** | `apps/web-app/src/app/dashboard/cbt/page.tsx` | UI for academic context filtering, exam listing, exam draft creation, question authoring modal, status change to PUBLISHED, and compilation trigger. |
| **Student Frontend** | `apps/web-app/src/app/portal/student/cbt/page.tsx` | UI for listing active CBT exams, exam taking modal, option selection with autosave dispatch, and final submission. |
| **Teacher Frontend** | `apps/web-app/src/app/portal/teacher/cbt/page.tsx` & subpages | Teacher CBT overview, exam attempt monitoring (`[examId]/page.tsx`), and subjective marking review page (`[examId]/attempts/[attemptId]/page.tsx`). |
| **Automated Tests Inspected** | `apps/api-gateway/src/modules/cbt/services/cbt-attempt-security.spec.ts` | Source code inspected: Verified unit assertions for class/arm scope, availability windows, snapshot secrecy, client score spoofing rejection, server-authoritative timer, and duplicate submission idempotency. |
| **Integration Test Inspected** | `apps/api-gateway/test/admin-cbt-isolated.ts` & `phase6g-cbt-results-integration.ts` | Source code inspected: Verified assertions for concurrent publication mutex, snapshot creation, and end-to-end gradebook compilation. |

---

### 2.2 Deep-Dive Tracing of Core Legacy Workflows

#### 1. Exam Creation & Scope Validation
- **Legacy Path:** `AdminCBTService.createDraft`
- Admin selects an `AssessmentComponent`. The system looks up `component.classId`, `component.subjectId`, etc.
- Resolves an active `TeacherSubjectAssignment` for author attribution.
- Enforces `availableFrom < availableTo` and creates a `CBTExam` in `DRAFT` status.
- *Identified Limitation:* The exam model was tightly coupled to `assessmentComponentId @unique` at creation time, preventing initial authoring flexibility.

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
  - `publishedPayload`: Contains full question definitions, `points`, `options`, `correctOption`, and `correctAnswerPayload`. Stored securely on the server.
  - `presentationPayload`: Stripped of all `correctOption`, `correctOptions`, and `correctAnswerPayload`.
- When a student calls `startAttempt`, `CBTAttemptService.sanitizePresentationPayload` runs an additional defensive pass stripping any secret fields.
- **Inspected Test Proof:** Unit assertions in `cbt-attempt-security.spec.ts` verify that the student presentation payload contains zero occurrences of `correctOption`.

#### 4. Student Sitting, Autosave & Timing
- **Legacy Path:** `CBTAttemptService.saveAnswer`
- When a student selects an option:
  - Server computes: $\text{authoritativeDeadline} = \min(\text{exam.availableTo}, \text{attempt.startTime} + \text{durationMinutes} \times 60000)$.
  - If server time exceeds the deadline, the answer is rejected with HTTP 403, and the attempt is forced to submit.
  - Validates that the selected option is a legitimate option within the published question snapshot.
  - Updates `CBTAttemptAnswer` with atomic CAS versioning (`updateMany({ where: { id, version }, data: { answerPayload, version: { increment: 1 } } })`).
- *Critical Defect in Legacy Frontend:* `apps/web-app/src/app/portal/student/cbt/page.tsx` hardcoded `expectedVersion: 1` on every autosave call, breaking the CAS sequence after the first answer.

#### 5. Objective Auto-Grading & Routing
- **Legacy Path:** `CBTAttemptService.processSubmission`
- Triggered on student submission or timer expiration.
- Atomic state change: `updateMany({ where: { id, status: 'IN_PROGRESS' }, data: { status: 'SUBMITTED', submitTime } })`.
- Objective scoring:
  - `SINGLE_CHOICE` & `TRUE_FALSE`: Compares `selectedOption === q.correctOption`. Awards `q.points`.
  - `MULTIPLE_CHOICE`: Compares `selectedOptions` array with `correctOptions` array (exact match). Awards `q.points`.
  - `SUBJECTIVE`: Flags `requiresManualReview = true`.
- If purely objective, status immediately transitions to `GRADED` with `totalScore`. If subjective, status transitions to `PENDING_REVIEW`.

#### 6. Idempotency & Single Attempt Rule
- Enforced single attempt via compound unique constraint `@@unique([tenantId, examId, studentId])`.
- Repeated calls to `submitAttempt` for an already-graded attempt return the existing `status` and `totalScore` without recalculating or creating duplicate records.
- Publication concurrency: Atomic CAS `updateMany({ where: { id, status: 'DRAFT' } })` ensures only one concurrent admin publish succeeds. Verified by inspected test in `admin-cbt-isolated.ts` (1 success, 9 conflict rejections).

---

## 3. Comprehensive Feature-Parity Matrix

| Feature / Subsystem | Legacy SchoolOS Inspected Behavior | Existing SchoolOS v2 Capability | Identified Weaknesses & Parity Gaps | Recommended v2 Implementation | Priority |
| :--- | :--- | :--- | :--- | :--- | :---: |
| **Exam Scoping** | Scoped by `tenantId`, `schoolId`, `teacherId`, and `assessmentComponentId`. | Multi-campus, academic years, terms, classes, arms exist in v2. | Legacy lacked `campusId` multi-campus isolation; tightly coupled draft to component. | Add `CBTExam` with `tenantId`, `schoolId`, `campusId`, `academicYearId`, `termId`, `subjectId`, `classId`, `armId`. Component link validated prior to publish. | **Initial Parity** |
| **Objective Questions** | `SINGLE_CHOICE`, `MULTIPLE_CHOICE`, `TRUE_FALSE`. Transactional sync. | Not implemented in v2. | Legacy used JSON blobs for options instead of typed relational entities. | Implement relational `CBTQuestion` and `CBTOption` models with exact point validation. | **Initial Parity** |
| **Subjective Questions** | In enum; teacher review UI existed. | Not implemented in v2. | Lacked rich text, autosave draft buffers, and character/word validation. | Reserve `SUBJECTIVE` in enum per Decision D; exclude from active initial scope. | **Deferred** |
| **Question Randomization** | **None.** Fixed static order for all candidates. | Not implemented in v2. | Candidates sitting side-by-side see identical question sequence. | Deterministic pseudo-randomization seeded by `hash(attemptId, studentId)` per Decision E. | **Hardening** |
| **Option Randomization** | **None.** Fixed index sequence 0, 1, 2, 3. | Not implemented in v2. | Option letters identical across all candidates. | Deterministic option shuffle per attempt seeded by `hash(attemptId, questionId)` per Decision E. | **Hardening** |
| **Answer Key Protection** | Dual snapshots (`publishedPayload` vs `presentationPayload`). | Not implemented in v2. | Legacy had solid server stripping, but lacked automated payload scanning tests. | Preserve dual-payload architecture; add automated tests scanning JSON responses for answer leaks. | **Initial Parity** |
| **Server Timer & Deadline** | Server calculates deadline; rejects late saves. | Not implemented in v2. | Legacy student UI lacked an interactive countdown clock (static badge only). | Implement real interactive countdown clock. Server rejects late saves with **zero grace period**. | **Hardening** |
| **Autosave & CAS** | Backend had atomic `updateMany` CAS. | Not implemented in v2. | Legacy frontend hardcoded `expectedVersion: 1`, breaking CAS sequence. | Track actual question versions in React state and in-flight queue for true end-to-end CAS concurrency. | **Hardening** |
| **Objective Marking** | Server-side marking in transaction. | `ResultsEngineService` in v2 handles decimal results. | Legacy used raw JavaScript `Float`, risking precision drift. | Implement pure `Prisma.Decimal` objective evaluation engine. Floating-point safe. | **Hardening** |
| **Attempt Policy** | Strict single attempt `@@unique([tenantId, examId, studentId])`. | Not implemented in v2. | None (single attempt is the approved policy). | Preserve the **strict single-attempt rule** via `@@unique([examId, studentId])`. Retakes deferred. | **Initial Parity** |
| **Student Test Runner** | Basic modal with long vertical scroll. | Not implemented in v2. | No question navigation drawer, review flags, or offline handling. | Modern responsive test-taking interface with collapsible drawer, flags, and offline detection. | **Hardening** |
| **Teacher Monitoring** | Assigned exam and attempt list. | `TeacherSubjectAssignment` verified in Step 5D/5E. | Teacher subjective scoring had no autosave. | Teacher CBT dashboard scoped to active assignments. | **Initial Parity** |
| **Gradebook Compilation** | `CBTCompilerService` wrote to `AssessmentScore`. | Step 5E models have `ScoreProvenance: CBT`. | N/A (Hand-off boundary). | Explicitly deferred to Step 5G. Zero Gradebook writes in Step 5F. | **Deferred to 5G** |
| **Question Banks** | Not implemented in legacy. | Not implemented in v2. | N/A. | Questions remain exam-specific per Decision F. | **Deferred** |

---

## 4. Key Architectural Insights for SchoolOS v2

1. **Strict Decoupling from Gradebook Compilation:**  
   Step 5F must focus exclusively on the examination engine: exam authoring, question management, student sitting, timer enforcement, and objective auto-grading. Downstream compilation into `AssessmentScore` rows is the dedicated domain of Step 5G.
2. **Elimination of JavaScript `Float` Precision Leaks:**  
   The legacy codebase used JavaScript `Float` for points and scores (`points Float`, `totalScore Float?`), creating subtle rounding discrepancies. SchoolOS v2 will enforce `Decimal(5, 2)` across all CBT models and services.
3. **True Per-Attempt Randomization (Decision E):**  
   The legacy codebase had zero shuffling. In SchoolOS v2, question and option sequences will be deterministically shuffled using a per-attempt hash seed. A student who refreshes their browser will see the exact same shuffled order, while a peer in the same room will see a different order.
4. **Resilient Frontend Autosave & Version Tracking:**  
   To resolve the legacy frontend bug (hardcoded `expectedVersion: 1`), SchoolOS v2 will implement an explicit state machine tracking `version` per question and managing an in-flight save queue that prevents stale overwrites.
5. **Zero-Grace-Period Server Timer:**  
   The server enforces the exact deadline. Requests arriving after the deadline are rejected immediately, protecting examination integrity without silent answer extensions.
6. **Multi-Campus Isolation:**  
   SchoolOS v2 requires `campusId` on all tenant-scoped academic models, ensuring complete isolation across multi-campus school configurations.
