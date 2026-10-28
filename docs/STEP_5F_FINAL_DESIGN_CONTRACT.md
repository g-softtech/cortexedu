# SchoolOS v2 — Step 5F: Computer-Based Testing (CBT) Examination Engine — Final Design Contract

> **DOCUMENT STATUS:** **AUTHORITATIVE DESIGN CONTRACT (STAGE 1 PRE-IMPLEMENTATION CHECKS SEALED)**  
> **Legacy Reference Path:** `C:\Users\gbemi\OneDrive\Desktop\schoolOS` (Audited & Verified, Read-Only)  
> **Target SchoolOS v2 Path:** `C:\Users\gbemi\OneDrive\Desktop\schoolOS-v2` (Active Workspace)  
> **Preceding Baseline:** Branch `main` at commit [`820a9b0`](file:///c:/Users/gbemi/OneDrive/Desktop/schoolOS-v2) (`docs(cbt): resolve Step 5F design corrections for deterministic shuffle, zero-grace timer, single attempt, and autosave CAS`)  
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
        AUTH[Authoring Studio: Admin / Assigned Teacher] --> EXAM[CBTExam Definition: Single Attempt, Scoped by Class/Arm]
        EXAM --> QUES[CBTQuestions: SINGLE_CHOICE, MULTIPLE_CHOICE, TRUE_FALSE]
        QUES --> SNAP[Publication & Snapshot Compiler]
        SNAP -->|Authoritative Snapshot| PUB[publishedPayload: Answer Keys Server-Only]
        SNAP -->|Sanitized Snapshot| PRES[presentationPayload: Answer Keys Strictly Stripped]
        PRES --> SEED[Deterministic Seed: HMAC_SHA256(attemptId, studentId / questionId)]
        SEED --> RUNNER[Student Test Runner: Informational Countdown Timer & Drawer]
        RUNNER -->|Autosave Heartbeat| CAS[Atomic CAS Versioned Answer Persistence]
        RUNNER -->|Submit / Strict Deadline| ENGINE[Server-Side Objective Marking Engine]
        ENGINE --> ATTEMPT[CBTAttempt Sealed: Total Score, Percentage, Status: GRADED / TIMED_OUT]
    end

    subgraph Step5G["Step 5G: CBT Ingestion Pipeline (Future Boundary)"]
        ATTEMPT -.->|Closed Exam Compilation| COMPILER[CBT Score Ingestion Compiler]
        COMPILER -.->|provenance: CBT| GB[Gradebook AssessmentScore: Step 5E Accepted Tables]
    end
```

---

## 2. Core Architectural Policies & Decisions

### 2.1 Multi-Tenant & Multi-Campus Scoping
- Every CBT entity (`CBTExam`, `CBTAttempt`) is strictly scoped by compound foreign keys:
  - `tenantId` (Tenant isolation)
  - `schoolId` (School institution)
  - `campusId` (Physical campus site)
  - `academicYearId` & `termId` (Temporal academic boundary)
  - `subjectId` (Academic subject)
- **Targeting Boundaries:**
  - `classId`: Limits exam to an entire grade level (e.g. `SS1`).
  - `classArmId`: Limits exam to a specific arm (e.g. `SS1-Gold`).
  - If both `classId` and `classArmId` are specified, only students actively enrolled in that exact arm are permitted to take the exam.

### 2.2 Server-Side Authorization & Campus Boundary Specifications (No Client Trust)
Under no circumstances does the server trust client-supplied IDs as proof of authority. All checks query authoritative database records:

1. **Authenticated User School & Tenant Context:**
   - Evaluated from verified JWT claims (`user.sub`, `req.workspace.tenantId`, `req.workspace.schoolId`).
   - Cross-referenced against `UserSchoolAccess` and `TenantMembership` to confirm `status = ACTIVE`.
2. **Exam School & Campus Ownership:**
   - Exam queries always filter `where: { id: examId, tenantId: req.workspace.tenantId, schoolId: req.workspace.schoolId }`.
   - If `exam.campusId` is specified, the user must hold valid access to that physical campus.
3. **Teacher Active Subject Assignment & Campus Allocation:**
   - Authoritative lookup:
     ```typescript
     const staff = await prisma.staffProfile.findFirst({
       where: { tenantId, schoolId, userId, status: StaffStatus.ACTIVE }
     });
     if (!staff) throw new ForbiddenException("Active staff profile not found");
     ```
   - Assignment lookup matching academic context:
     ```typescript
     const assignment = await prisma.teacherSubjectAssignment.findFirst({
       where: {
         tenantId, schoolId, staffProfileId: staff.id,
         academicYearId: exam.academicYearId,
         subjectId: exam.subjectId,
         classId: exam.classId,
         status: AssignmentStatus.ACTIVE
       }
     });
     if (!assignment) throw new ForbiddenException("Teacher lacks active subject assignment for this class context");
     ```
   - Scope resolution:
     - If `exam.classArmId` is set and `assignment.classArmId` is set, they must match: `assignment.classArmId === exam.classArmId`.
     - If `assignment.classArmId` is null, the teacher holds a class-wide assignment and is authorized across all arms of that class.
   - Campus allocation: If `exam.campusId` is set, verified via `staff.primaryCampusId === exam.campusId` or an active `StaffCampusAllocation`.
4. **Student Active Enrollment, Class/Arm Eligibility & Ownership:**
   - Authoritative lookup:
     ```typescript
     const student = await prisma.student.findFirst({
       where: { tenantId, schoolId, userId, status: StudentStatus.ACTIVE }
     });
     if (!student) throw new ForbiddenException("Active student profile not found");
     
     const enrollment = await prisma.studentEnrollment.findFirst({
       where: {
         tenantId, schoolId, studentId: student.id,
         academicYearId: exam.academicYearId,
         status: EnrollmentStatus.ACTIVE
       }
     });
     if (!enrollment) throw new ForbiddenException("Student has no active enrollment for this academic year");
     ```
   - Eligibility matching:
     - `enrollment.classId === exam.classId`
     - If `exam.classArmId` is not null: `enrollment.classArmId === exam.classArmId`
     - If `exam.campusId` is not null: `enrollment.campusId === exam.campusId`
   - Attempt ownership: `where: { id: attemptId, studentId: student.id, tenantId, schoolId }`. A student can never read or mutate another student's attempt.
5. **Administrative Privileges & Scope:**
   - Users with verified `SUPER_ADMIN` or school-level `ADMIN` roles possess school-wide oversight across all subjects, departments, and arms within their authorized `(tenantId, schoolId)`.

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

#### 2.8.1 Deterministic Outcome Matrix for Autosave, Submission, Sweepers, and Races

| Scenario | Timing Check ($\text{serverNow}$ vs $\text{deadline}$) | Atomic CAS Transition Query | Resulting Attempt Status | Score State | HTTP Response to Client |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Autosave arriving before deadline** | $\text{serverNow} \le \text{deadline}$ | `UPDATE acd_cbt_attempt_answers ... WHERE version = expectedVersion` | `IN_PROGRESS` (unchanged) | In-flight raw answer updated | HTTP 200 `{ success: true, newVersion: version + 1 }` |
| **Autosave arriving at/after deadline** | $\text{serverNow} > \text{deadline}$ | Rejects update; triggers timeout transition `UPDATE acd_cbt_attempts SET status = 'TIMED_OUT', submit_time = deadline WHERE status = 'IN_PROGRESS'` | `TIMED_OUT` (or already finalized) | Persisted answers scored server-side | HTTP 403 Forbidden `{ error: "EXAM_DEADLINE_EXPIRED", status: "TIMED_OUT", totalScore }` |
| **Submission arriving before deadline** | $\text{serverNow} \le \text{deadline}$ | `UPDATE acd_cbt_attempts SET status = 'SUBMITTED', submit_time = serverNow WHERE status = 'IN_PROGRESS'` | `GRADED` (objective answers evaluated immediately) | Pure Decimal $\sum \text{points}$, sealed | HTTP 200 `{ success: true, status: "GRADED", totalScore, percentage }` |
| **Submission arriving after deadline** | $\text{serverNow} > \text{deadline}$ | Rejects late submission; triggers timeout transition `UPDATE acd_cbt_attempts SET status = 'TIMED_OUT', submit_time = deadline WHERE status = 'IN_PROGRESS'` | `TIMED_OUT` (evaluates persisted answers) | Persisted answers scored server-side | HTTP 200 `{ status: "TIMED_OUT", totalScore, percentage, message: "Exam deadline expired. Persisted answers evaluated." }` |
| **Timeout sweeper racing with student submission** | Concurrency race on `status = 'IN_PROGRESS'` | SQL CAS on `acd_cbt_attempts`: exactly one query obtains row count 1; second receives row count 0 | `GRADED` or `TIMED_OUT` (whichever arrived first) | Scored exactly once by the winning transaction | Winning operation returns sealed result; losing operation fetches and returns the identical sealed result |
| **Repeated submission / retry (idempotency)** | Already `SUBMITTED`, `GRADED`, or `TIMED_OUT` | Attempt queried by `(examId, studentId)`: already sealed | Status unchanged (`GRADED` or `TIMED_OUT`) | Score unchanged | HTTP 200 `{ success: true, status, totalScore, isFinalized: true }` (zero duplicate scoring) |
| **Scoring persisted answers after timeout** | Triggered by sweeper or post-deadline request | Iterates all questions in `publishedPayload`; matches against `CBTAttemptAnswer`. Unanswered questions awarded 0.00 | `TIMED_OUT` | Pure Decimal $\sum \text{awardedScore}$ sealed | Guaranteed: Previously saved answers are **never erased**, post-deadline answers are **never admitted**, score is calculated deterministically |

### 2.9 Autosave & Concurrency Contract (Remediating Legacy Frontend Bug)
The legacy frontend bug (hardcoded `expectedVersion: 1`) is strictly eliminated by an explicit state machine and contract:
1. **Initial Version Discovery:**
   - When an attempt is started or resumed (`POST /attempts/start` or `GET /attempts/:id`), the API returns the current state of all persisted answers:
     ```json
     {
       "attempt": { "id": "...", "status": "IN_PROGRESS", "deadline": "..." },
       "examPayload": { "questions": [...] },
       "savedAnswers": [
         { "questionId": "q1", "selectedOptionId": "opt-a", "version": 3 }
       ]
     }
     ```
   - The frontend stores an in-memory version map: `answerVersions: Map<string, number>`.
2. **Autosave Dispatch:**
   - On option selection, the frontend sends:
     `PUT /api/v1/cbt/student/attempts/:id/answers`
     Payload: `{ "questionId": "q1", "selectedOptionId": "opt-b", "expectedVersion": 3 }`
3. **Server Atomic CAS Update:**
   ```sql
   UPDATE acd_cbt_attempt_answers
   SET answer_payload = $payload, version = version + 1, updated_at = NOW()
   WHERE attempt_id = $attemptId AND question_id = $questionId AND version = $expectedVersion;
   ```
4. **Response & Concurrency Handling:**
   - **Success (row count == 1):** Server returns `{ "success": true, "newVersion": 4 }`. Frontend updates `answerVersions.set("q1", 4)`.
   - **Conflict (row count == 0):** Server returns HTTP 409 Conflict with `{ "currentVersion": 4, "currentAnswerPayload": { ... } }`.
   - **In-Flight Queue:** If a student rapidly toggles options on question $q1$, subsequent clicks are buffered until the in-flight request for $q1$ completes, ensuring requests are dispatched with monotonic `expectedVersion` values.
5. **Resume & Refresh Safety:**
   - On page refresh or network reconnect, the client re-fetches `/attempts/:id`, instantly populating the UI with the authoritative persisted selections and current version numbers.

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
4. **Step 4: Exam Close & Attempt Finalization (`CLOSED`):** Exam window closes. All active attempts are sealed to `GRADED` or `TIMED_OUT`.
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
  GRADED
  CANCELLED
}

model CBTExam {
  id                    String            @id @default(uuid())
  tenantId              String
  schoolId              String
  campusId              String?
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
  campus              Campus?             @relation(fields: [tenantId, schoolId, campusId], references: [tenantId, schoolId, id], onDelete: SetNull)
  academicYear        AcademicYear        @relation(fields: [tenantId, schoolId, academicYearId], references: [tenantId, schoolId, id], onDelete: Restrict)
  term                AcademicTerm        @relation(fields: [termId], references: [id], onDelete: Restrict)
  subject             Subject             @relation(fields: [tenantId, schoolId, subjectId], references: [tenantId, schoolId, id], onDelete: Restrict)
  class               Class?              @relation(fields: [tenantId, schoolId, classId], references: [tenantId, schoolId, id], onDelete: SetNull)
  classArm            ClassArm?           @relation(fields: [tenantId, schoolId, classArmId], references: [tenantId, schoolId, id], onDelete: SetNull)
  author              StaffProfile        @relation(fields: [tenantId, schoolId, authorId], references: [tenantId, schoolId, id], onDelete: Restrict)
  assessmentComponent AssessmentComponent? @relation(fields: [tenantId, schoolId, assessmentComponentId], references: [tenantId, schoolId, id], onDelete: SetNull)

  questions           CBTQuestion[]
  attempts            CBTAttempt[]

  @@unique([tenantId, schoolId, id])
  @@index([tenantId, schoolId, campusId, status])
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
  campusId             String?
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
  campus               Campus?            @relation(fields: [tenantId, schoolId, campusId], references: [tenantId, schoolId, id], onDelete: SetNull)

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
  answerPayload        Json               // e.g. { "selectedOptionId": "..." } or { "selectedOptionIds": ["..."] }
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
