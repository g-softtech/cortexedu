# SchoolOS v2 — Step 5F: Computer-Based Testing (CBT) Examination Engine — Final Design Contract

> **DOCUMENT STATUS:** **FINAL DESIGN CONTRACT (AUDITED & ARCHITECTED — READY FOR IMPLEMENTATION PLAN)**  
> **Legacy Reference Path:** `C:\Users\gbemi\OneDrive\Desktop\schoolOS` (Audited & Verified, Read-Only)  
> **Target SchoolOS v2 Path:** `C:\Users\gbemi\OneDrive\Desktop\schoolOS-v2` (Active Workspace)  
> **Preceding Baseline:** Branch `main` at commit [`1093319`](file:///c:/Users/gbemi/OneDrive/Desktop/schoolOS-v2) (`docs(academics): formally close Step 5E upon owner manual acceptance and record Step 5F readiness`)  
> **Scope Boundary:** Architectural contract and specification only. **No feature implementation, source code edits, Prisma schema alterations, migrations, database writes, or test executions are authorized by this document.**

---

## 1. Executive Summary & Canonical Roadmap Alignment

### 1.1 Objective & Decoupled Domain Architecture
Step 5F introduces the **Computer-Based Testing (CBT) Examination Engine** in SchoolOS v2. It establishes a secure, autonomous, and responsive digital assessment platform that supports objective question authoring, student sitting, server-authoritative timer enforcement, deterministic randomization, and instant auto-grading.

In adherence to the platform's modular architecture:
- **Step 5F is strictly decoupled from the Gradebook.** Step 5F manages the creation, sitting, and objective scoring of exams. It does **not** write to or modify `AssessmentScore` or `SubjectResult` records.
- **Compilation into the Gradebook is Step 5G.** The downstream pipeline that ingests completed CBT scores into the Gradebook (anchoring 1:1 to an `AssessmentComponent`, setting `provenance = CBT`, and honoring `CBT_MANUAL_OVERRIDE`) is isolated to Step 5G.

```mermaid
flowchart TD
    subgraph Step5F["Step 5F: CBT Examination Engine (In Scope)"]
        direction TB
        AUTH[Authoring Studio: Admin / Assigned Teacher] --> EXAM[CBTExam Definition: Configurable Timing & Policies]
        EXAM --> QUES[CBTQuestions: SINGLE_CHOICE, MULTIPLE_CHOICE, TRUE_FALSE]
        QUES --> SNAP[Publication & Snapshot Compiler]
        SNAP -->|Secure Snapshot| PUB[publishedPayload: Answer Keys Encrypted / Server-Only]
        SNAP -->|Sanitized Snapshot| PRES[presentationPayload: Answer Keys Strictly Stripped]
        PRES --> SEED[Deterministic Seed: hash(attemptId, studentId, questionId)]
        SEED --> RUNNER[Student Test Runner: Interactive Countdown Timer & Drawer]
        RUNNER -->|Autosave Heartbeat| CAS[Atomic CAS Versioned Answer Persistence]
        RUNNER -->|Submit / Time Expiry| ENGINE[Server-Side Objective Marking Engine]
        ENGINE --> ATTEMPT[CBTAttempt Sealed: Total Score, Percentage, Status: GRADED]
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
- Optional audience targeting:
  - `classId`: Limits exam to an entire grade level (e.g. `SS1`).
  - `armId`: Limits exam to a specific arm (e.g. `SS1-Gold`).
  - If both `classId` and `armId` are specified, only students actively enrolled in that exact arm are permitted to take the exam.

### 2.2 Teacher Authorization via Active Assignments
- An administrative user (`ADMIN`, `SUPER_ADMIN`) has school-wide authoring rights.
- A teaching staff user (`TEACHER`) is authorized to create, edit, publish, and monitor CBT exams **only** for classes and subjects where they hold an active `TeacherSubjectAssignment` record matching the exam's academic year, term, class, and arm.

### 2.3 Supported Objective Question Types (Decision D)
Step 5F is strictly limited to objective question types that can be automatically and authoritatively marked by the server:
1. `SINGLE_CHOICE`: Exactly 1 correct option out of $N$ available options ($N \ge 2$).
2. `MULTIPLE_CHOICE`: 1 or more correct options out of $N$ options ($N \ge 2$). Configurable scoring policy per exam (Exact Match vs Partial Credit with penalty).
3. `TRUE_FALSE`: Binary truth option (True/False).
- *Extensibility Reservation:* The enum `CBTQuestionType` reserves `SUBJECTIVE` so that future milestones can introduce essay questions without breaking database migrations.

### 2.4 Exam-Specific Questions (Decision F)
- Questions are attached directly to an individual `CBTExam` via `CBTQuestion.examId -> CBTExam.id`.
- Reusable centralized question banks and departmental taxonomies are explicitly deferred to post-Step 5F.

### 2.5 Dual-Payload Architecture & Answer Key Secrecy
To completely eliminate client-side inspection or network snooping:
- **`publishedPayload` (Server-Only):** Compiled during publication. Contains complete question definitions, options, correct answer indices/IDs, and grading rubrics. Retained exclusively on the server.
- **`presentationPayload` (Student-Facing):** Compiled during publication and delivered via `POST /api/v1/cbt/student/attempts/start`. Stripped of all `isCorrect`, `correctOption`, `correctAnswerPayload`, and explanation fields.
- **Runtime Defense:** A secondary sanitizer pass (`sanitizePresentationPayload`) runs defensively whenever an attempt payload is served, verifying that no answer keys leak into JSON responses.

### 2.6 Deterministic Per-Attempt Pseudo-Randomization (Decision E)
- Candidates sitting in the same classroom must not see questions or options in the identical order.
- **Deterministic Permutation:** When an attempt is created, a unique seed is computed:
  $$\text{Seed} = \text{SHA256}(\text{attemptId} + \text{studentId} + \text{questionId})$$
- Questions and options are shuffled pseudo-randomly using this seed.
- **Resumption Invariance:** If a student experiences a power dropout, network reconnection, or browser refresh, reloading the attempt regenerates the exact same permutation.

### 2.7 Server-Authoritative Timer & Grace Period
- Client-side countdown timers are for user feedback only; they do not control exam deadlines.
- When an attempt is started, the server computes:
  $$\text{deadline} = \min(\text{exam.endDateTime}, \text{attempt.startedAt} + \text{exam.durationMinutes} \times 60000)$$
- Submissions or autosave answers received after $\text{deadline} + 30\text{s}$ (network latency allowance) are rejected, and the attempt is transitioned to `TIMED_OUT` or auto-graded based on in-flight saved answers.

### 2.8 Atomic CAS Answer Persistence & Concurrency
- In-flight student responses are autosaved on every selection via `PUT /api/v1/cbt/student/attempts/:id/answers`.
- Each answer row tracks an integer `version`. The update query enforces atomic Compare-And-Swap (CAS):
  ```sql
  UPDATE acd_cbt_attempt_answers
  SET answer_payload = $1, version = version + 1, updated_at = NOW()
  WHERE id = $2 AND version = $3;
  ```
  If another client thread saved a newer answer, the update count is 0, and the server returns HTTP 409 Conflict, preserving answer integrity.

### 2.9 Pure Decimal Precision (Zero Floating-Point Drift)
- All question points, exam total marks, and attempt scores are modeled as PostgreSQL `Decimal(5, 2)` (`Prisma.Decimal`).
- Raw JavaScript `Float` math is strictly prohibited to prevent IEEE-754 precision bugs ($0.1 + 0.2 \ne 0.3$).

---

## 3. Database Schema & Migration Specification

### 3.1 Proposed Prisma Schema Models

```prisma
enum CBTQuestionType {
  SINGLE_CHOICE
  MULTIPLE_CHOICE
  TRUE_FALSE
  SUBJECTIVE // Reserved for future post-5F milestone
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
  armId                 String?           // Optional arm scope
  assessmentComponentId String?           @unique // Optional 1:1 anchor to Gradebook Component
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
  maxAttempts           Int               @default(1)

  publishedPayload      Json?             // Authoritative server-side snapshot with keys
  presentationPayload   Json?             // Sanitized student-facing presentation snapshot

  createdAt             DateTime          @default(now())
  updatedAt             DateTime          @updatedAt

  tenant                Tenant            @relation(fields: [tenantId], references: [id], onDelete: Cascade)
  school                School            @relation(fields: [schoolId], references: [id], onDelete: Cascade)
  campus                Campus?           @relation(fields: [campusId], references: [id], onDelete: SetNull)
  academicYear          AcademicYear      @relation(fields: [academicYearId], references: [id], onDelete: Cascade)
  term                  Term              @relation(fields: [termId], references: [id], onDelete: Cascade)
  subject               Subject           @relation(fields: [subjectId], references: [id], onDelete: Cascade)
  class                 Class?            @relation(fields: [classId], references: [id], onDelete: SetNull)
  arm                   Arm?              @relation(fields: [armId], references: [id], onDelete: SetNull)
  author                StaffProfile      @relation(fields: [authorId], references: [id], onDelete: Restrict)
  assessmentComponent   AssessmentComponent? @relation(fields: [assessmentComponentId], references: [id], onDelete: SetNull)

  questions             CBTQuestion[]
  attempts              CBTAttempt[]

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
  attemptNumber        Int                @default(1)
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
  student              Student            @relation(fields: [studentId], references: [id], onDelete: Cascade)
  tenant               Tenant             @relation(fields: [tenantId], references: [id], onDelete: Cascade)
  school               School             @relation(fields: [schoolId], references: [id], onDelete: Cascade)

  @@unique([examId, studentId, attemptNumber])
  @@index([studentId, status])
  @@index([tenantId, schoolId, status])
  @@map("acd_cbt_attempts")
}

model CBTAttemptAnswer {
  id                   String             @id @default(uuid())
  attemptId            String
  questionId           String
  answerPayload        Json               // e.g. { selectedOptionId: "..." } or { selectedOptionIds: ["..."] }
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
| `GET` | `/api/v1/cbt/exams` | Admin, Teacher | Lists exams with filters (`academicYearId`, `termId`, `classId`, `status`). |
| `GET` | `/api/v1/cbt/exams/:id` | Admin, Teacher | Retrieves full exam details including questions and options (answer keys included for authors). |
| `PUT` | `/api/v1/cbt/exams/:id` | Admin, Teacher | Updates metadata, schedule, instructions (strictly rejected if not in `DRAFT`). |
| `PUT` | `/api/v1/cbt/exams/:id/questions` | Admin, Teacher | Synchronizes questions, options, correct answers, and points. |
| `POST` | `/api/v1/cbt/exams/:id/publish` | Admin, Teacher | Validates $\sum \text{points} = \text{totalMarks}$, compiles snapshots, locks status to `PUBLISHED`. |
| `POST` | `/api/v1/cbt/exams/:id/close` | Admin, Teacher | Transitions active/published exam to `CLOSED` (ready for Step 5G compilation). |
| `GET` | `/api/v1/cbt/exams/:id/attempts` | Admin, Teacher | Lists candidate attempts, submission times, and calculated scores. |

### 4.2 Student Examination Center Endpoints

| Method | Endpoint | Authorized Roles | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/cbt/student/available` | Student | Lists exams available to the authenticated student matching their active enrollment. |
| `POST` | `/api/v1/cbt/student/attempts/start` | Student | Validates eligibility, creates attempt, and returns sanitized `presentationPayload`. |
| `PUT` | `/api/v1/cbt/student/attempts/:id/answers` | Student | Autosaves answer with atomic CAS check (`expectedVersion`). |
| `POST` | `/api/v1/cbt/student/attempts/:id/submit` | Student | Finalizes attempt, evaluates objective answers, seals score, transitions to `GRADED`. |
| `GET` | `/api/v1/cbt/student/attempts/:id/result` | Student | Returns candidate score summary (if `showScoreImmediate = true` or exam is closed). |

---

## 5. Frontend Workflows & User Experiences

### 5.1 Admin & Teacher Exam Studio (`/dashboard/cbt`)
- **Header & Filters:** Multi-campus selector, academic year, term, class, and subject filters.
- **Exam Builder Modal / Form:**
  - Tab 1: *General Info:* Title, Subject, Class/Arm scope, Duration (mins), Total Marks, Pass Mark.
  - Tab 2: *Scheduling & Rules:* Start Date/Time, End Date/Time, Randomize Questions toggle, Randomize Options toggle, Immediate Score Reveal toggle.
  - Tab 3: *Question Composer:* Add question button, select question type (`SINGLE_CHOICE`, `MULTIPLE_CHOICE`, `TRUE_FALSE`), enter question text, add options, mark correct answer checkbox/radio, assign points.
  - Real-time Total Point Validation Bar: Displays live point sum vs exam total marks (e.g. `Current: 45 / Target: 50 pts`). The "Publish Exam" button remains disabled until points match exactly.

### 5.2 Student Examination Center (`/portal/student/cbt` or `/dashboard/cbt/take`)
- **Exam Lounge:** Card grid of available exams with title, subject, duration, and status badge. "Start Exam" triggers an acknowledgment modal ("Once started, the timer cannot be paused").
- **Interactive Exam Runner:**
  - *Fixed Top Navigation:* Remaining time countdown clock with warning colors (Green $\rightarrow$ Yellow at 5m $\rightarrow$ Red Pulsing at 1m), student name, and "Submit Exam" button.
  - *Main Test Canvas:* Clear question card with numbered prompt, points label, and distinct touch-friendly option selector cards.
  - *Left/Bottom Question Drawer:* Grid of question pills (1 to $N$) with visual statuses:
    - Slate: Unanswered
    - Emerald: Answered & Autosaved
    - Amber: Flagged for Review
  - *Resilience Banner:* If internet drops, an amber banner appears: "Offline - Retrying connection... Your answers are preserved locally."

---

## 6. Security, Authorization & Integrity Guarantees

1. **Answer Key Secrecy:** Student responses never receive `isCorrect`, `correctOption`, or question explanations. Verified via automated payload scanner tests.
2. **Server-Authoritative Clock:** Client machine time is completely ignored. Submissions after $\text{deadline} + 30\text{s}$ are rejected or auto-submitted as `TIMED_OUT`.
3. **Atomic CAS Versioning:** Concurrent answer saves on the same question increment version numbers; stale network requests fail cleanly without overwriting newer answers.
4. **Idempotent Scoring:** Repeated clicks on "Submit" return the existing sealed grade.
5. **Multi-Attempt Protection:** Enforced via compound unique constraint `@@unique([examId, studentId, attemptNumber])`.
6. **Immutable Audit Trails:** Exam publication and administrative status changes create immutable audit log entries recording actor, IP address, and question counts.

---

## 7. Explicit Exclusions & Deferred Capabilities

1. **Subjective Essay Marking:** Reserved in enum, excluded from active implementation.
2. **Centralized Question Banks:** Questions remain exam-specific per Decision F.
3. **Direct Gradebook Auto-Compilation:** Compilation of CBT scores into `AssessmentScore` is the dedicated domain of **Step 5G**.
4. **AI/Webcam Proctoring:** Heavy external proctoring libraries are excluded. Standard focus-loss detection can be introduced non-intrusively.
