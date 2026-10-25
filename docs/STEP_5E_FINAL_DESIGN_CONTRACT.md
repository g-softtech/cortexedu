# SchoolOS v2 — Step 5E: Gradebook & Academic Results — Final Design Contract & Implementation Readiness Gate

> **DOCUMENT STATUS:** **FINAL DESIGN CONTRACT (OWNER DECISIONS RESOLVED & APPROVED — READY FOR IMPLEMENTATION GATE)**  
> **Preceding Baseline:** Branch `main` at commit [`9f9b0cf`](file:///c:/Users/gbemi/OneDrive/Desktop/schoolOS-v2) (`fix(web): apply role, subject, and class filters to teacher assignments list view`)  
> **Preserved Timetable Recovery Branch:** `recovery/step-5d4-work` at commit [`9dfadbc`](file:///c:/Users/gbemi/OneDrive/Desktop/schoolOS-v2) (isolated, untouched)  
> **Scope Boundary:** Architectural specification and design contract only. **No feature implementation, source code edits, Prisma schema alterations, migrations, database writes, or test executions are authorized by this document.**

---

## 1. Executive Summary & Canonical Roadmap Alignment

### 1.1 Objective & Decoupled Domain Architecture
Step 5E establishes the **Gradebook & Academic Results** vertical slice in SchoolOS v2. It transitions the platform from curriculum planning and staff allocation into authoritative academic evaluation, score governance, and results publication.

The architecture decouples the grading domain into five cleanly separated tiers:
1. **Assessment Configuration Tier (Administrative):** School-specific grading scales, letter grade boundaries, assessment types (e.g., CA1, CA2, Terminal Exam, Practical), and class/arm/subject weighted components.
2. **Teacher Gradebook Tier (Self-Service Entry):** Server-authorized score-entry matrix strictly scoped to verified `TeacherSubjectAssignment` records, with autosave, draft validation, and primary teacher submission gates.
3. **Calculation & Results Engine Tier (Authoritative Computation):** Pure, floating-point safe mathematical calculation of weighted totals ($\sum \frac{\text{score}}{\text{maxScore}} \times \text{weight}$), numerical precision rounding (2 decimal places), and boundary matching for grades and remarks.
4. **Workflow & Governance Tier (State Machine):** Four-stage auditable lifecycle (`DRAFT` $\rightarrow$ `SUBMITTED` $\rightarrow$ `APPROVED` $\rightarrow$ `PUBLISHED`), with authorized administrative rejection and reopening protocols, backed by immutable append-only audit logs.
5. **Stakeholder Results Delivery Tier (Public Portals):** Secure, authenticated result presentation for Students and verified Guardians, strictly guarded so that unapproved or draft results can never leak, featuring a responsive, print-ready terminal report card using print-specific CSS.

```mermaid
flowchart TD
    subgraph Tier1["Tier 1: Assessment Configuration (Admin)"]
        GS[GradingScale: WAEC Standard] --> GB[GradeBoundaries: A1, B2, C4, F9]
        AT[AssessmentTypes: CA1, CA2, Exam] --> AC[AssessmentComponents: SS1-Gold Physics 15% / 15% / 70%]
        AC -.->|Enforces Sum to 100%| CE
    end

    subgraph Tier2["Tier 2: Teacher Gradebook (Self-Service)"]
        TSA[TeacherSubjectAssignment: Primary Teacher] -->|Authorizes Entry| TG[Teacher Gradebook Matrix]
        TG -->|Autosave Drafts| AS[AssessmentScores: Student raw marks]
    end

    subgraph Tier3["Tier 3: Results Engine (Authoritative)"]
        AS --> CE[Results Engine Calculation]
        GB --> CE
        CE --> SR[SubjectResult: Total Score, Grade, Remark, Ranks]
    end

    subgraph Tier4["Tier 4: Workflow Governance"]
        TG -->|Primary Teacher Only| SUB[Status: SUBMITTED]
        SUB -->|Admin Review| APP[Status: APPROVED]
        APP -->|Admin Action| PUB[Status: PUBLISHED]
        SUB -->|Admin Rejection + Reason| REJ[Status: REJECTED]
        PUB -->|Authorized Reopen + Reason| REO[Status: DRAFT]
        PUB -.->|Triggers| AUD[ScoreAuditLog & WorkflowAuditLog]
    end

    subgraph Tier5["Tier 5: Results Delivery"]
        PUB --> SP[Student Portal Results]
        PUB --> PP[Parent Portal Child Results]
        PUB --> PR[Print-Ready Terminal Report Card]
    end

    subgraph FutureCBT["Future Step 5F: CBT Engine Boundary"]
        CBT[CBT Graded Attempt] -.->|ScoreProvenance: CBT| AS
    end
```

### 1.2 Core MVP Scope vs. Deferred Capabilities

| Feature Component | Scope Allocation | Technical Justification & Owner Approval Status |
| :--- | :---: | :--- |
| **`GradingScale` & `GradeBoundary`** | **IN SCOPE (Core Foundation)** | Enables school-specific evaluation standards (e.g. WAEC, IGCSE, Primary 4-point) with letter grades and remarks. |
| **`AcademicGradingConfig`** | **IN SCOPE (Core Foundation)** | Binds an authoritative grading scale to a specific `(schoolId, academicYearId, termId)`. |
| **`AssessmentType` Catalog** | **IN SCOPE (Core Foundation)** | Configurable assessment categories (CA1, CA2, Mid-Term, Terminal Exam, Practical) with active/inactive toggles. |
| **`AssessmentComponent` Weighting** | **IN SCOPE (Approved Decision A)** | Configurable components per class/arm/subject with `maxScore` and `weight`. Enforces 100% total weight validation ($\pm 0.01$). |
| **Teacher Gradebook Entry Grid** | **IN SCOPE (Core MVP)** | Desktop and mobile matrix for inline score entry, keyboard navigation, and immediate draft saving. |
| **Strict `TeacherSubjectAssignment` Auth** | **IN SCOPE (Security Standard)** | Enforces subject-level teaching authority. Class teacher alone does NOT grant subject score entry rights. |
| **Primary Teacher Submission Gate** | **IN SCOPE (Legacy Parity)** | Only the designated `PRIMARY` teacher may submit the gradebook for review; assistants and co-teachers may only draft. |
| **State Machine Governance** | **IN SCOPE (Audit Requirement)** | `DRAFT` $\rightarrow$ `SUBMITTED` $\rightarrow$ `APPROVED` $\rightarrow$ `PUBLISHED`, with mandatory reason capture on reject and reopen. |
| **Class & Arm Rankings** | **IN SCOPE (Approved Decision B)** | Standard competition ranking ($1, 2, 2, 4$) for arm rank and class rank computed on publication; strictly hidden in draft. |
| **Print-Ready Terminal Report Card** | **IN SCOPE (Approved Decision C)** | Responsive web view with print-specific CSS (`@media print`); uses authoritative published data without heavy PDF libs. |
| **Immutable Score & Workflow Audits** | **IN SCOPE (Security Standard)** | Append-only `ScoreAuditLog` and `WorkflowAuditLog` tracking actor, timestamps, previous/new values, and reasons. |
| **Student & Parent Result Portals** | **IN SCOPE (Core MVP)** | Secure views strictly filtering `status: 'PUBLISHED'`. Parent access verified against `StudentGuardian` links. |
| **CBT Integration Ingestion Contract** | **IN SCOPE (Contract Only)** | Architectural contract for future CBT scores (`provenance: CBT`, `CBT_MANUAL_OVERRIDE`). No CBT models or UI. |
| **Objective CBT Engine** | **DEFERRED (Step 5F — Decision D & E)** | Exam authoring, deterministic question/option shuffle, student test-taking, and auto-grading belong to Step 5F. |
| **Reusable Question Banks** | **DEFERRED (Post-Step 5F — Decision F)** | Exam-specific questions in initial CBT slice; centralized question banks deferred. |
| **Lesson Notes & Scheme of Work** | **DEFERRED (Step 5H)** | Pedagogical weekly planning and instructional supervision belong to dedicated Step 5H. |
| **Timetable Allocation Grid** | **DEFERRED (Step 5I)** | Preserved in `recovery/step-5d4-work`; scheduled to be revisited after evaluation and instructional slices. |

---

## 2. Evidence-Backed Baseline & Verification

### 2.1 Active SchoolOS v2 Baseline Verification
Read-only inspection of the SchoolOS v2 repository confirms:
- **Project Directory:** `c:\Users\gbemi\OneDrive\Desktop\schoolOS-v2`
- **Current Branch:** `main`
- **Exact HEAD Commit:** [`9f9b0cf`](file:///c:/Users/gbemi/OneDrive/Desktop/schoolOS-v2) (`fix(web): apply role, subject, and class filters to teacher assignments list view`)
- **Working Tree:** Completely clean (`nothing to commit, working tree clean`).
- **Preserved Recovery Branch:** `recovery/step-5d4-work` at commit [`9dfadbc`](file:///c:/Users/gbemi/OneDrive/Desktop/schoolOS-v2), isolated and preserved.
- **Current Prisma Model Count:** 28 models. Zero grading, score, assessment, or CBT models exist in v2.

### 2.2 Verified Prerequisites Present in v2
All architectural prerequisites required to anchor Step 5E are fully implemented, verified by automated test suites, and locked on `main`:
1. **Academic Structure (Step 4):** `AcademicYear`, `AcademicTerm`, `Class`, and `ClassArm` (with composite keys and campus hierarchy).
2. **Student Enrollments (Step 5A/5B):** `Student`, `Guardian`, `StudentGuardian`, and `StudentEnrollment` (providing the verified roster of active students per class/arm).
3. **Staff Profiles & Allocations (Step 5C):** `StaffProfile` and `StaffCampusAllocation` (providing verified teacher identities and campus stations).
4. **Subject Catalog (Step 5D.1):** `Subject` (normalized school-wide catalog with active/archived status).
5. **Teacher Subject Assignments (Step 5D.2):** `TeacherSubjectAssignment` (establishing class-level and arm-level teaching allocations, `AssignmentRole: PRIMARY | CO_TEACHER | ASSISTANT`, and secondary campus allocation validation).
6. **Class Curriculum Offerings (Step 5D.3):** `ClassSubjectOffering` (establishing formal curriculum demand, `periodsPerWeek`, and parent class row mutex locking).
7. **Teacher Self-Service Portal (Step 5D.3 Extension):** Role-gated teacher views in `/dashboard` and backend isolation.

---

## 3. Owner Decisions Record (APPROVED)

The following six product and architectural decisions have been explicitly approved by the owner and form the binding policy baseline for Step 5E:

### Decision A: Assessment Components and Weights (APPROVED)
- **Approved Policy:** Configurable assessment components and weights per school, class, arm, and subject.
- **100% Weight Mandate:** Active applicable components for any class/arm/subject must sum to exactly **100%** ($\pm 0.01$ floating-point/decimal tolerance). Any deviation throws an `InvalidComponentWeightException` (HTTP `409 Conflict`).
- **Scope Specificity:** Configuration is scoped to `(tenantId, schoolId, academicYearId, termId, classId, subjectId, optional classArmId)`. Arm-specific components override class-wide components of the same `AssessmentType`.
- **Handling Structural Edits on Existing Gradebooks & Historical Reproducibility:**
  1. `DRAFT` / `REJECTED`: Score entries recalculate against the updated component structure upon the next save/recalculate action.
  2. `SUBMITTED`: Component configurations are locked against structural edits (adding/removing components or altering weights) while a gradebook submission is pending review. Administrators must either reject the submission back to `DRAFT` or approve it before configuration changes can occur.
  3. `APPROVED` / `PUBLISHED`: Published results are permanently frozen against structural configuration edits. An edit to an assessment component will **never** silently mutate previously published student scores.
  4. **Immutable Configuration Snapshotting:** To guarantee that published results remain 100% historically reproducible even if an administrator subsequently reconfigures component weights or grading scales for future sessions:
     - `AssessmentScore` directly snapshots `weight Decimal(5, 2)` alongside `maxScore Decimal(5, 2)` at score calculation time.
     - `SubjectResult` permanently persists `totalScore`, `letterGrade`, `remark`, and references `gradingScaleId`.
     - The calculation that generated `SubjectResult.totalScore` ($\sum \frac{\text{score}_i}{\text{maxScore}_i} \times \text{weight}_i$) is mathematically reproducible from the persisted score rows alone without relying on mutable parent component rows. To modify a published cohort, an administrator must execute a formal, audited **Reopen** action.

### Decision B: Class and Arm Rankings (APPROVED)
- **Approved Policy:** SchoolOS v2 will compute both **Arm Rank** (position within the student's specific class arm) and **Class Rank** (position across all eligible arms of the same class grade level within the school).
- **Ranking Algorithm:** Standard competition ranking (**"1224"** ranking). If two students tie for 1st place, both are ranked 1st, and the subsequent student is ranked 3rd.
- **Population & Multi-Campus Scope Boundaries:**
  - **Arm Rank Population:** All students with `StudentEnrollment.status = 'ACTIVE'` in the specific `ClassArm` for that `(schoolId, academicYearId, termId)`. Because every `ClassArm` is stationed at a specific physical campus (`ClassArm.campusId`), Arm Rank is inherently **campus-contained**.
  - **Class Rank Population:** All students with `StudentEnrollment.status = 'ACTIVE'` across all arms of that `Class` within the `School` for that `(academicYearId, termId)`. Evaluated **school-wide** because a `Class` represents a uniform academic grade level (e.g., SS1) with identical curriculum offerings and grading scales across campuses.
  - Multi-campus isolation: Cross-tenant and cross-school comparisons are strictly prohibited. Results views display the student's campus station alongside both their local Arm Rank and school-wide Class Rank.
- **Subject vs. Cumulative Ranking:**
  - *Subject Ranking:* Computed per `SubjectResult` based on `totalScore`.
  - *Cumulative Termly Ranking:* Computed based on the student's **weighted percentage average** across completed subjects, ensuring students taking 8 subjects vs 9 subjects are fairly evaluated on percentage mastery rather than total gross marks.
- **Absence, Exemption & Incomplete Results:**
  - Absent components contribute 0.00; the student is ranked with their earned total.
  - Exempt components are normalized out of the calculation; the student is ranked based on their non-exempt mastery percentage.
  - Incomplete results: If any applicable component is unresolved (neither numeric score, absent, nor exempt), `isIncomplete = true` and the student receives `armRank = null` and `classRank = null`.
- **Visibility & Leakage Guard:** Rankings are calculated **only upon Gradebook publication** (`status = 'PUBLISHED'`) and are **strictly invisible** while any gradebook is in `DRAFT`, `SUBMITTED`, or `REJECTED` status.

### Decision C: Printable / Print-Ready Terminal Report Cards (APPROVED)
- **Approved Policy:** Step 5E includes an official, print-ready terminal report card web view styled with dedicated print stylesheets (`@media print`).
- **Phasing Scope:** The report-card implementation is strictly assigned to **Stage 7** (Stakeholder Results & Printable Report Card). It does not block earlier administrative configuration (Stage 3) or score entry (Stage 4).
- **No Heavy PDF Library:** Eliminates complex binary dependencies (e.g. Puppeteer, Chrome headless, or native C++ canvas bindings). Printing is triggered via the browser's native print engine (`window.print()`).
- **Student Photograph Specification:**
  - Uses the correct student's existing \`Student.photoUrl\` where available in the database.
  - When a photograph is absent (null/empty), renders a professional fallback consisting of a 35mm $\times$ 45mm academic passport container displaying an SVG silhouette and the student's uppercase initials.
  - Includes a configurable school-level toggle to show or hide student photographs on report cards.
  - Preserves student privacy and strict tenant/school isolation; photos are served only via authenticated, tenant-scoped URLs.
- **School-Specific Branding Specification:**
  - Renders the verified school's name, logo, configured brand colours, and available contact details.
  - Professional Branding Fallback: When optional branding (logo, custom brand colors, contact details) is unavailable, the report card gracefully falls back to an elegant typographic header with official \`School.name\`, a standardized academic seal SVG, campus station name, and school code.
  - Universal Printing Palette: Screen preview displays school brand color accents; the \`@media print\` stylesheet enforces crisp, high-contrast monochrome printing (`#000000` / `#333333`) on standard white backgrounds to ensure universal legibility and zero print ink bleeding.
- **Individualized Student Comments & Governance:**
  - **Subject-Teacher Remarks:** Persisted directly on \`SubjectResult.remark\`, auto-matched from the applicable grade boundary and editable by the subject teacher during draft score entry.
  - **Class-Teacher Overall Comments & Principal Endorsements:** Supported per student and reporting period. Class teachers provide qualitative holistic evaluation; principals/head teachers provide institutional endorsements where enabled by the school workflow.
  - **Comment Governance:** Configurable school-level policies define which comments are mandatory prior to gradebook publication. Authorized staff edit and save comments strictly for their assigned cohorts and term.
  - **Comment Banks:** Optional school-managed comment banks assist staff with standardized academic progress templates, but comments remain individually reviewable and editable. Generic comments are never forced onto students.
  - **Evidence-Based Suggestions:** Any performance-informed comment suggestion must be grounded strictly in actual recorded results, fully editable, and confirmed by an authorized staff member. Automated AI-generated comments and synthetic achievements are strictly prohibited.
  - **Publication Lifecycle:** All comments are editable during \`DRAFT\`, locked during \`SUBMITTED\` and \`APPROVED\`, visible to students and guardians strictly upon \`PUBLISHED\`, and reverted to editable if reopened by an authorized administrator.
- **Strict Attendance Fallback Rule (No Hidden Attendance Dependency):** The report card may render an attendance summary **only when authoritative, correctly scoped attendance data is available through an existing supported contract**. If attendance data is unavailable, the report card must cleanly omit the summary or display `"Attendance: Not recorded / N/A"`. Under no circumstances may the system invent, infer, or silently substitute attendance values.
- **Export Extensibility:** Clean HTML structure ensures that server-side PDF generation can be layered on in a future phase if required without altering the data contract.

### Decision D: Initial CBT Question Types (APPROVED — Future Step 5F Boundary)
- **Approved Policy:** The initial Computer-Based Testing (CBT) engine in Step 5F will support objective-only question types:
  1. `SINGLE_CHOICE` (Single-select multiple choice)
  2. `MULTIPLE_CHOICE` (Multi-select multiple choice)
  3. `TRUE_FALSE`
- **Exclusion:** Subjective essay questions and manual teacher marking workflows are deferred to a subsequent enhancement.
- **Extensibility:** Schema enums will reserve `SUBJECTIVE` to prevent future breaking migrations.

### Decision E: CBT Question and Option Randomization (APPROVED — Future Step 5F Boundary)
- **Approved Policy:** Step 5F will implement deterministic per-attempt pseudo-randomization of questions and answer options.
- **Stability on Reconnect:** Randomization is seeded deterministically using `hash(attemptId, questionId)`, guaranteeing that if a student refreshes their browser or resumes an interrupted attempt, the presentation sequence remains identical.
- **Answer Key Security:** Sanitized student presentation payloads (`presentationPayload`) will strictly strip answer keys and rubrics.

### Decision F: Reusable Question Banks (APPROVED — Future Step 5F Boundary)
- **Approved Policy:** Question banks are deferred. The initial CBT engine will attach questions directly to an individual `CBTExam`. Centralized departmental question repositories will be evaluated as a post-CBT enhancement.

### 3.4 School-Specific Grading Policy Contract & Historical Preservation Architecture (APPROVED)
- **Core Product Mandate:** SchoolOS v2 provides a secure academic engine that applies each school's authorized grading configuration rather than forcing one universal grading scale, assessment structure, pass mark, or academic policy.
- **Strict Roadmap Stage Boundaries:**
  - **Stage 3 (Configuration Tier — ACCEPTED):** Configurable grading scales, boundaries, grade points, assessment types, and assessment components scoped to school, class, arm, and subject.
  - **Stage 4 (Teacher Score Entry & Concurrency Controls — AUTHORIZED):** Raw score entry, component-level persistence, input range validation, autosave with visual status, version-based optimistic concurrency (`expectedVersion`), and primary-teacher submission workflow. Stage 4 strictly records raw marks and does NOT perform final score aggregation or letter grade classification.
  - **Stage 5 (Calculation Engine & Audit Trail — FUTURE):** Resolves the applicable school grading policy, executes authoritative decimal calculation of total scores, assigns letter grades and remarks, and calculates rankings upon publication.
- **Grading Scale Resolution Hierarchy (Stage 5 Target):**
  1. *Tier 1 (Subject Override):* Future capability for subjects requiring distinct scales (e.g. Practical, Music, Foreign Language).
  2. *Tier 2 (Class / Grade Level Binding):* Binding a specific scale to `(schoolId, academicYearId, termId, classId)` (e.g. Primary 4-point vs Senior Secondary WAEC 9-point).
  3. *Tier 3 (School-Wide Term Default):* `AcademicGradingConfig` matching `(schoolId, academicYearId, termId)`.
  4. *Tier 4 (School-Wide Default):* `GradingScale` where `isDefault = true`.
  5. *Safety Abort:* If no grading scale resolves, calculation halts with an explicit actionable error (`NO_APPLICABLE_GRADING_SCALE`) rather than guessing a system default.
- **Historical Result Protection & Immutability:**
  - Published results must never be silently altered when a school updates its grading scales or assessment structures for subsequent terms.
  - `AssessmentScore` snapshots `maxScore Decimal(5, 2)` and `weight Decimal(5, 2)` at score entry time.
  - `SubjectResult` permanently persists `totalScore`, `letterGrade`, `remark`, and references `gradingScaleId`.
  - When a school modifies grading boundaries, existing scales referenced by published results remain frozen (`CONFIGURATION_LOCKED_ACTIVE_RESULTS`), requiring administrators to create a new scale version for future sessions.
  - Recalculation of published results requires an audited, formal **Reopen** action (`WorkflowAuditLog`).

---

## 4. Explicit Prevention of Legacy Defects (Mandatory Regression Protections)

The v2 implementation explicitly guards against the defects and security vulnerabilities identified during the legacy discovery:

### 4.1 Defect 1: Gradebook Save/Reload Score Duplication (The "Multiplication Bug")
- **Legacy Flaw:** Documented in [`forensic_gradebook_reload_bug.md`](file:///C:/Users/gbemi/OneDrive/Desktop/schoolOS/forensic_gradebook_reload_bug.md), the legacy frontend mapped scores by array index or first-element lookup instead of by unique component ID. On reload, the score entered into the first component (e.g. CA = 23) was populated into all other components. When the teacher saved again, the multiplied values were persisted ($23 + 23 + 23 = 69$).
- **v2 Mandatory Contract:**
  1. The API response for gradebooks must return scores keyed by a composite identifier: `${studentId}:${assessmentComponentId}`.
  2. The frontend React state must store and update score inputs using a two-dimensional map: `scores[studentId][assessmentComponentId]`.
  3. Under no circumstance may score state fall back to array indexing or first-element extraction.
  4. Automated frontend test suite must assert that entering distinct scores across 3 components (e.g. 15, 12, 60), saving, and re-fetching returns exactly 15, 12, and 60 without cross-field contamination.

### 4.2 Defect 2: Calculation Integrity Across Save/Reload Cycles
- **Legacy Flaw:** Edits to one student's score or a single component occasionally triggered unintended recalculations of unrelated records due to broad unindexed update operations.
- **v2 Mandatory Contract:**
  1. Score updates must execute inside a database transaction scoped strictly to the affected `subjectResultId`.
  2. Each score mutation recalculates only the specific `SubjectResult` row for that student enrollment.
  3. Automated regression tests must verify that saving a score for Student A does not alter the total score, grade, or audit history of Student B.

### 4.3 Defect 3: Concurrent Teacher Editing & Stale Writes
- **Legacy Flaw:** If two teachers (or a teacher across two tabs) edited a gradebook simultaneously, the last write silently overwrote previous edits without conflict detection.
- **v2 Mandatory Contract:**
  1. Introduce an optimistic concurrency control token (`version: Int`) on `GradebookSubmission` and `AssessmentScore`.
  2. Every draft save request must supply `expectedVersion`. If the stored version is higher, the API rejects the request with HTTP `409 Conflict` and payload `{ error: 'STALE_RECORD_CONFLICT', currentVersion }`.
  3. The frontend must display a conflict modal prompting the teacher to review the latest changes before overwriting.

### 4.4 Defect 4: Workflow Race Protection & Concurrency Control
- **Legacy Flaw:** Submissions, approvals, and rejections lacked transaction-level row locks, allowing concurrent approval and rejection requests to create race conditions.
- **v2 Mandatory Contract:**
  1. Every workflow state transition (`submit`, `approve`, `reject`, `publish`, `reopen`) must execute inside an interactive transaction acquiring an explicit row lock:
     ```sql
     SELECT id, status, version FROM acd_gradebook_submissions WHERE id = :id FOR UPDATE;
     ```
  2. Inside the transaction, verify that the current status matches the expected precondition. If the status has changed, abort immediately with HTTP `409 Conflict`.

### 4.5 Defect 5: Authorization Bypass & Scope Gating
- **Legacy Flaw:** In some endpoints, possession of a general teacher role allowed querying gradebooks across the school if the user knew the class and subject IDs.
- **v2 Mandatory Contract:**
  1. Server-side validation must query `TeacherSubjectAssignment` for `(teacherId, classId, armId, subjectId, academicYearId, status: 'ACTIVE')`.
  2. A Form Teacher / Class Teacher role alone confers **zero** authority to view or edit subject gradebooks.
  3. Co-teachers and assistants are strictly blocked from invoking the `submitGradebook` endpoint (HTTP `403 Forbidden`). Only the teacher with `role = 'PRIMARY'` may submit.

### 4.6 Defect 6: Result Leakage to Students and Parents
- **Legacy Flaw:** Unapproved draft scores or rejected results were occasionally leaked if student endpoints omitted the status filter.
- **v2 Mandatory Contract:**
  1. Database queries for student and parent result views must hardcode `status: 'PUBLISHED'` at the database repository level:
     ```typescript
     where: { tenantId, schoolId, enrollmentId: { in: enrollmentIds }, status: ResultStatus.PUBLISHED }
     ```
  2. If a gradebook is reopened by an administrator, all corresponding `SubjectResult` records are atomically updated to `status: 'DRAFT'`, making them immediately invisible in student and parent portals.

### 4.7 Defect 7: Transactional Publication Integrity
- **Legacy Flaw:** If a network interruption occurred during bulk publication of subject results, some students received published status while others remained in draft.
- **v2 Mandatory Contract:**
  1. Publication must occur within a single database transaction:
     - Update `GradebookSubmission` to `PUBLISHED`.
     - Update all matching `SubjectResult` records to `PUBLISHED` with `publishedAt = now()`.
     - Calculate class and arm rankings.
     - Create `WorkflowAuditLog`.
  2. If any step fails, the entire transaction rolls back completely.

### 4.8 Defect 8: Assessment Component Scope Mismatches (Application-Level Score Integrity)
- **Legacy Flaw:** In loosely validated legacy endpoints, raw scores could be submitted against an assessment component belonging to a different subject, class cohort, or academic term, creating orphaned and mismatched scores.
- **v2 Mandatory Contract:**
  1. While the database schema enforces multi-tenant isolation and composite uniqueness `@@unique([tenantId, schoolId, subjectResultId, assessmentComponentId])`, the application service in Stage 4 must perform strict relational scope validation.
  2. The service must verify that the target `assessmentComponentId` matches the exact `subjectId`, `classId`, `academicYearId`, `termId`, and applicable `classArmId` (or class-wide `null` arm) of the associated `SubjectResult`.
  3. Attempting to record a score against a mismatched component must be rejected with HTTP `422 Unprocessable Entity` (`COMPONENT_SCOPE_MISMATCH`).

---

## 5. Proposed Data Models & Database Design (Prisma Specification)

All new entities use the `acd_` prefix to denote the Academics / Evaluation domain, enforce multi-tenant isolation via composite foreign keys, use PostgreSQL `Decimal` types for numerical precision, and prohibit physical deletion of historical evaluation records.

```mermaid
erDiagram
    Tenant ||--o{ School : owns
    School ||--o{ GradingScale : configures
    GradingScale ||--o{ GradeBoundary : defines
    School ||--o{ AcademicGradingConfig : applies
    School ||--o{ AssessmentType : categorizes
    School ||--o{ AssessmentComponent : structures
    AssessmentComponent ||--o{ AssessmentScore : records
    StudentEnrollment ||--o{ SubjectResult : receives
    SubjectResult ||--o{ AssessmentScore : contains
    School ||--o{ GradebookSubmission : tracks
    AssessmentScore ||--o{ ScoreAuditLog : audits
    GradebookSubmission ||--o{ WorkflowAuditLog : audits

    GradingScale {
        string id PK
        string tenantId FK
        string schoolId FK
        string name
        string code
        string description
        boolean isDefault
        AcademicStatus status
    }

    GradeBoundary {
        string id PK
        string gradingScaleId FK
        decimal minScore
        decimal maxScore
        string letterGrade
        decimal gradePoint
        string remark
    }

    AssessmentComponent {
        string id PK
        string schoolId FK
        string academicYearId FK
        string termId FK
        string classId FK
        string classArmId FK
        string subjectId FK
        string assessmentTypeId FK
        string title
        decimal maxScore
        decimal weight
        int sequenceOrder
    }

    AssessmentScore {
        string id PK
        string subjectResultId FK
        string assessmentComponentId FK
        decimal score
        decimal maxScore
        boolean isAbsent
        boolean isExempt
        ScoreProvenance provenance
        int version
    }

    SubjectResult {
        string id PK
        string enrollmentId FK
        string subjectId FK
        decimal totalScore
        string letterGrade
        string remark
        int armRank
        int classRank
        boolean isIncomplete
        ResultStatus status
        datetime publishedAt
    }

    GradebookSubmission {
        string id PK
        string classId FK
        string classArmId FK
        string subjectId FK
        WorkflowStatus status
        string submittedBy FK
        datetime submittedAt
        string approvedBy FK
        datetime approvedAt
        string rejectionReason
        string reopenReason
    }
```

### 5.1 Enums

```prisma
enum ResultStatus {
  DRAFT
  FINALIZED
  PUBLISHED
}

enum WorkflowStatus {
  DRAFT
  SUBMITTED
  APPROVED
  REJECTED
  PUBLISHED
}

enum ScoreProvenance {
  MANUAL
  CBT
  CBT_MANUAL_OVERRIDE
}
```

### 5.2 Grading Scale & Boundaries (`acd_grading_scales`, `acd_grade_boundaries`)

```prisma
model GradingScale {
  id          String         @id @default(uuid())
  tenantId    String
  schoolId    String
  name        String
  code        String
  description String?
  isDefault   Boolean        @default(false)
  status      AcademicStatus @default(ACTIVE)
  createdAt   DateTime       @default(now())
  updatedAt   DateTime       @updatedAt

  tenant     Tenant                  @relation(fields: [tenantId], references: [id], onDelete: Cascade)
  school     School                  @relation(fields: [schoolId], references: [id], onDelete: Cascade)
  boundaries GradeBoundary[]
  configs    AcademicGradingConfig[]
  results    SubjectResult[]

  @@unique([tenantId, schoolId, code])
  @@index([tenantId, schoolId, status])
  @@map("acd_grading_scales")
}

model GradeBoundary {
  id             String   @id @default(uuid())
  tenantId       String
  schoolId       String
  gradingScaleId String
  minScore       Decimal  @db.Decimal(5, 2)
  maxScore       Decimal  @db.Decimal(5, 2)
  letterGrade    String
  gradePoint     Decimal  @default(0.0) @db.Decimal(4, 2)
  remark         String
  sequenceOrder  Int      @default(0)
  createdAt      DateTime @default(now())
  updatedAt      DateTime @updatedAt

  tenant       Tenant       @relation(fields: [tenantId], references: [id], onDelete: Cascade)
  school       School       @relation(fields: [schoolId], references: [id], onDelete: Cascade)
  gradingScale GradingScale @relation(fields: [gradingScaleId], references: [id], onDelete: Cascade)

  @@unique([tenantId, schoolId, gradingScaleId, letterGrade])
  @@index([gradingScaleId, minScore(sort: Desc)])
  @@map("acd_grade_boundaries")
}

model AcademicGradingConfig {
  id             String   @id @default(uuid())
  tenantId       String
  schoolId       String
  academicYearId String
  termId         String
  gradingScaleId String
  createdAt      DateTime @default(now())
  updatedAt      DateTime @updatedAt

  tenant       Tenant       @relation(fields: [tenantId], references: [id], onDelete: Cascade)
  school       School       @relation(fields: [schoolId], references: [id], onDelete: Cascade)
  academicYear AcademicYear @relation(fields: [academicYearId], references: [id], onDelete: Restrict)
  term         AcademicTerm @relation(fields: [termId], references: [id], onDelete: Restrict)
  gradingScale GradingScale @relation(fields: [gradingScaleId], references: [id], onDelete: Restrict)

  @@unique([tenantId, schoolId, academicYearId, termId])
  @@map("acd_academic_grading_configs")
}
```

### 5.3 Assessment Types & Components (`acd_assessment_types`, `acd_assessment_components`)

```prisma
model AssessmentType {
  id          String   @id @default(uuid())
  tenantId    String
  schoolId    String
  code        String
  name        String
  description String?
  isSystem    Boolean  @default(false)
  isActive    Boolean  @default(true)
  createdAt   DateTime @default(now())
  updatedAt   DateTime @updatedAt

  tenant     Tenant                @relation(fields: [tenantId], references: [id], onDelete: Cascade)
  school     School                @relation(fields: [schoolId], references: [id], onDelete: Cascade)
  components AssessmentComponent[]

  @@unique([tenantId, schoolId, code])
  @@index([tenantId, schoolId, isActive])
  @@map("acd_assessment_types")
}

model AssessmentComponent {
  id               String   @id @default(uuid())
  tenantId         String
  schoolId         String
  academicYearId   String
  termId           String
  classId          String
  classArmId       String?
  subjectId        String
  assessmentTypeId String
  title            String
  maxScore         Decimal  @db.Decimal(5, 2)
  weight           Decimal  @db.Decimal(5, 2) // Percentage weight (e.g. 15.00 for 15%)
  sequenceOrder    Int      @default(0)
  createdAt        DateTime @default(now())
  updatedAt        DateTime @updatedAt

  tenant         Tenant            @relation(fields: [tenantId], references: [id], onDelete: Cascade)
  school         School            @relation(fields: [schoolId], references: [id], onDelete: Cascade)
  academicYear   AcademicYear      @relation(fields: [academicYearId], references: [id], onDelete: Restrict)
  term           AcademicTerm      @relation(fields: [termId], references: [id], onDelete: Restrict)
  class          Class             @relation(fields: [classId], references: [id], onDelete: Restrict)
  arm            ClassArm?         @relation(fields: [classArmId], references: [id], onDelete: Restrict)
  subject        Subject           @relation(fields: [subjectId], references: [id], onDelete: Restrict)
  assessmentType AssessmentType    @relation(fields: [assessmentTypeId], references: [id], onDelete: Restrict)
  scores         AssessmentScore[]

  @@index([tenantId, schoolId, academicYearId, termId, classId, subjectId])
  @@map("acd_assessment_components")
}
```

### 5.4 Subject Results & Assessment Scores (`acd_subject_results`, `acd_assessment_scores`)

```prisma
model SubjectResult {
  id             String       @id @default(uuid())
  tenantId       String
  schoolId       String
  academicYearId String
  termId         String
  enrollmentId   String
  subjectId      String
  gradingScaleId String?
  totalScore     Decimal?     @db.Decimal(5, 2)
  letterGrade    String?
  remark         String?
  armRank        Int?         // Position in class arm (Decision B)
  classRank      Int?         // Position in whole class cohort (Decision B)
  isIncomplete   Boolean      @default(false)
  status         ResultStatus @default(DRAFT)
  publishedAt    DateTime?
  version        Int          @default(1)
  createdAt      DateTime     @default(now())
  updatedAt      DateTime     @updatedAt

  tenant       Tenant            @relation(fields: [tenantId], references: [id], onDelete: Cascade)
  school       School            @relation(fields: [schoolId], references: [id], onDelete: Cascade)
  academicYear AcademicYear      @relation(fields: [academicYearId], references: [id], onDelete: Restrict)
  term         AcademicTerm      @relation(fields: [termId], references: [id], onDelete: Restrict)
  enrollment   StudentEnrollment @relation(fields: [enrollmentId], references: [id], onDelete: Restrict)
  subject      Subject           @relation(fields: [subjectId], references: [id], onDelete: Restrict)
  gradingScale GradingScale?     @relation(fields: [gradingScaleId], references: [id], onDelete: Restrict)
  scores       AssessmentScore[]
  auditLogs    ScoreAuditLog[]

  @@unique([tenantId, schoolId, academicYearId, termId, enrollmentId, subjectId])
  @@index([tenantId, schoolId, status])
  @@index([enrollmentId, status])
  @@map("acd_subject_results")
}

model AssessmentScore {
  id                    String          @id @default(uuid())
  tenantId              String
  schoolId              String
  subjectResultId       String
  assessmentComponentId String
  score                 Decimal?        @db.Decimal(5, 2)
  maxScore              Decimal         @db.Decimal(5, 2)
  weight                Decimal         @db.Decimal(5, 2) // Snapshotted component weight at evaluation time
  isAbsent              Boolean         @default(false)
  isExempt              Boolean         @default(false)
  provenance            ScoreProvenance @default(MANUAL)
  version               Int             @default(1)
  createdAt             DateTime        @default(now())
  updatedAt             DateTime        @updatedAt

  tenant              Tenant              @relation(fields: [tenantId], references: [id], onDelete: Cascade)
  school              School              @relation(fields: [schoolId], references: [id], onDelete: Cascade)
  subjectResult       SubjectResult       @relation(fields: [subjectResultId], references: [id], onDelete: Cascade)
  assessmentComponent AssessmentComponent @relation(fields: [assessmentComponentId], references: [id], onDelete: Restrict)
  auditLogs           ScoreAuditLog[]

  @@unique([tenantId, schoolId, subjectResultId, assessmentComponentId])
  @@index([assessmentComponentId])
  @@map("acd_assessment_scores")
}
```

### 5.5 Workflow Governance & Audit Logs (`acd_gradebook_submissions`, `acd_score_audit_logs`, `acd_workflow_audit_logs`)

```prisma
model GradebookSubmission {
  id              String          @id @default(uuid())
  tenantId        String
  schoolId        String
  academicYearId  String
  termId          String
  classId         String
  classArmId      String?
  subjectId       String
  status          WorkflowStatus  @default(DRAFT)
  submittedBy     String?         // StaffProfile.id
  submittedAt     DateTime?
  approvedBy      String?         // User.id
  approvedAt      DateTime?
  rejectedBy      String?         // User.id
  rejectedAt      DateTime?
  rejectionReason String?
  reopenedBy      String?         // User.id
  reopenedAt      DateTime?
  reopenReason    String?
  version         Int             @default(1)
  createdAt       DateTime        @default(now())
  updatedAt       DateTime        @updatedAt

  tenant       Tenant              @relation(fields: [tenantId], references: [id], onDelete: Cascade)
  school       School              @relation(fields: [schoolId], references: [id], onDelete: Cascade)
  academicYear AcademicYear        @relation(fields: [academicYearId], references: [id], onDelete: Restrict)
  term         AcademicTerm        @relation(fields: [termId], references: [id], onDelete: Restrict)
  class        Class               @relation(fields: [classId], references: [id], onDelete: Restrict)
  arm          ClassArm?           @relation(fields: [classArmId], references: [id], onDelete: Restrict)
  subject      Subject             @relation(fields: [subjectId], references: [id], onDelete: Restrict)
  auditLogs    WorkflowAuditLog[]

  @@unique([tenantId, schoolId, academicYearId, termId, classId, classArmId, subjectId])
  @@index([tenantId, schoolId, status])
  @@map("acd_gradebook_submissions")
}

model ScoreAuditLog {
  id                String   @id @default(uuid())
  tenantId          String
  schoolId          String
  subjectResultId   String
  assessmentScoreId String
  studentId         String
  actorUserId       String
  actorRole         String
  previousScore     Decimal? @db.Decimal(5, 2)
  newScore          Decimal? @db.Decimal(5, 2)
  previousIsAbsent  Boolean  @default(false)
  newIsAbsent       Boolean  @default(false)
  previousIsExempt  Boolean  @default(false)
  newIsExempt       Boolean  @default(false)
  reason            String?
  createdAt         DateTime @default(now())

  tenant          Tenant          @relation(fields: [tenantId], references: [id], onDelete: Cascade)
  school          School          @relation(fields: [schoolId], references: [id], onDelete: Cascade)
  subjectResult   SubjectResult   @relation(fields: [subjectResultId], references: [id], onDelete: Cascade)
  assessmentScore AssessmentScore @relation(fields: [assessmentScoreId], references: [id], onDelete: Cascade)
  student         Student         @relation(fields: [studentId], references: [id], onDelete: Cascade)

  @@index([tenantId, schoolId, assessmentScoreId])
  @@index([studentId, createdAt])
  @@map("acd_score_audit_logs")
}

model WorkflowAuditLog {
  id                    String         @id @default(uuid())
  tenantId              String
  schoolId              String
  gradebookSubmissionId String
  actorUserId           String
  actorRole             String
  fromStatus            WorkflowStatus
  toStatus              WorkflowStatus
  reason                String?
  createdAt             DateTime       @default(now())

  tenant              Tenant              @relation(fields: [tenantId], references: [id], onDelete: Cascade)
  school              School              @relation(fields: [schoolId], references: [id], onDelete: Cascade)
  gradebookSubmission GradebookSubmission @relation(fields: [gradebookSubmissionId], references: [id], onDelete: Cascade)

  @@index([tenantId, schoolId, gradebookSubmissionId])
  @@map("acd_workflow_audit_logs")
}
```

---

## 6. Calculation Engine, Absence/Exemption & Precision Specification

### 6.1 Pure Mathematical Formula
The authoritative total score for a student in a subject is computed by summing the weighted contributions of all active, non-exempt assessment components:

$$\text{TotalScore} = \sum_{i \in \text{applicable}} \left( \frac{\text{score}_i}{\text{maxScore}_i} \times \text{weight}_i \right)$$

### 6.2 Component Weight Sum Validation & Active Configuration Locking (Stage 3 Governance)
Before computing scores or permitting gradebook submissions, the configuration validation engine verifies that the active applicable components total 100%:

$\left| \left( \sum_{i=1}^{n} \text{weight}_i \right) - 100.00 \right| \le 0.01$

- **Concurrency-Safe Validation:** Component weight mutations in Stage 3 must execute within interactive database transactions with cohort-level locking to prevent race conditions where two simultaneous configuration requests produce an invalid aggregate total.
- **Active Configuration Locking Rule:** Once student scores or gradebook submissions reference an assessment component or grading scale (`scores.length > 0` or `submissions.length > 0`), its weights, maximum scores, and boundary ranges become **read-only / locked**. Direct mutations are rejected with HTTP `409 Conflict` (`CONFIGURATION_LOCKED_ACTIVE_RESULTS`). Modifying locked configurations requires an explicit administrative unlock workflow that audits the action and triggers complete recalculation of dependent results.
- **Error Response:** If component weights deviate from 100.00% by more than 0.01, the validation engine aborts with `InvalidComponentWeightException` (HTTP `409 Conflict`), stating: `"Applicable assessment components must sum to 100.00%. Current sum: ${totalWeight}%"`.

### 6.3 Numerical Precision & Decimal Arithmetic
- Uses Prisma `Decimal(5, 2)` at the database tier and `Decimal.js` in the NestJS service tier to avoid binary floating-point representation errors.
- Intermediate division uses 8 decimal places of precision.
- The final total score is rounded to exactly **two decimal places** using standard half-up arithmetic:
  ```typescript
  const roundedTotal = new Decimal(rawTotal).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber();
  ```

### 6.4 Absence vs. Exemption Semantics & Edge Cases

| Dimension | Absent (`isAbsent: true`) | Exempt (`isExempt: true`) |
| :--- | :--- | :--- |
| **Score Value** | Set to `0.00` | Stored as `null` |
| **Mutual Exclusion** | `isExempt` must be `false` | `isAbsent` must be `false` |
| **Calculation Contribution** | Contributes `0.00` to total | Excluded from calculation denominator |
| **Formula Behavior** | Evaluated normally (0 points earned) | Remaining non-exempt weights renormalized to 100% |
| **Evaluation Completeness** | Counts as evaluated (absent) | Counts as evaluated (exempted) |
| **Report Card Display** | Rendered as `ABS` badge with 0 marks | Rendered as `EXM` badge with `--` |
| **Audit Log Tracking** | `previousIsAbsent` / `newIsAbsent` logged | `previousIsExempt` / `newIsExempt` logged |

#### 6.4.1 Exemption Renormalization Formula
When one or more components are marked exempt, the earned points from evaluated non-exempt components are normalized across the remaining active weight:

$$\text{TotalScore} = \frac{\sum_{j \in C_{\text{eval}}} \left( \frac{\text{score}_j}{\text{maxScore}_j} \times \text{weight}_j \right)}{\sum_{j \in C_{\text{eval}}} \text{weight}_j} \times 100$$

Where $C_{\text{eval}} = C_{\text{scored}} \cup C_{\text{absent}}$ represents all applicable non-exempt components, and for any $j \in C_{\text{absent}}$, $\text{score}_j = 0.00$.

#### 6.4.2 Resolution of Absence & Exemption Edge Cases
1. **Case 1: Every applicable component is exempt:**
   - If $\sum_{j \in C_{\text{eval}}} \text{weight}_j = 0.00$, division by zero is strictly avoided.
   - The engine assigns `totalScore = null`, `letterGrade = 'EXM'`, `remark = 'Fully Exempt'`, and `gradePoint = null`.
   - The student is considered evaluated (fully exempt), but is excluded from both numerator and denominator when calculating cumulative termly averages.
2. **Case 2: A student has an absent component while other components remain ungraded:**
   - An absent component receives $0.00$ marks, but **evaluation completeness is strictly separate from numerical score**.
   - Because other components remain ungraded, the student's result is flagged `isIncomplete = true`.
   - The gradebook submission is blocked: a teacher cannot submit a gradebook where a student has absent components alongside ungraded components.
3. **Case 3: Some components are exempt while others remain incomplete:**
   - The student remains `isIncomplete = true`.
   - The gradebook cannot transition to `SUBMITTED` until every non-exempt component has an explicit numeric score or absent mark.
4. **Case 4: An otherwise complete gradebook contains students with differing exemptions:**
   - Fully supported. Each student's total score is computed using their own individualized non-exempt weight denominator $W_{\text{eval}}$.
   - All students who are complete (all components have a score, absent, or exempt status) are eligible for subject ranking based on their normalized percentage `totalScore`.
5. **Case 5: State Transitions (Absent $\leftrightarrow$ Numeric Mark $\leftrightarrow$ Exempt):**
   - **Validation:** Mutual exclusion is enforced by a database CHECK constraint (`CHECK NOT (is_absent AND is_exempt)`) and API payload validation.
   - **Transition (Absent $\rightarrow$ Numeric):** Clears `isAbsent = false`, sets `score = numericScore`, recalculates $W_{\text{eval}}$ and `totalScore`, and generates a `ScoreAuditLog` recording `previousIsAbsent: true, newIsAbsent: false, previousScore: 0.00, newScore: val`.
   - **Transition (Numeric $\rightarrow$ Exempt):** Sets `score = null`, `isAbsent = false`, `isExempt = true`, recalculates $W_{\text{eval}}$ and `totalScore`, and generates a `ScoreAuditLog` recording `previousScore: val, newScore: null, previousIsExempt: false, newIsExempt: true`.
   - **Concurrency Safety:** Every update checks `expectedVersion` against `AssessmentScore.version`, incrementing the version atomically inside an interactive transaction with a row lock on `SubjectResult`.

---

### 6.5 Grade-Boundary Validation Rules & Canonical Domain Semantics

The condition `boundary[i].minScore < boundary[i+1].maxScore` is insufficient by itself to guarantee valid boundaries. SchoolOS v2 establishes the following canonical boundary validation specification:

#### 6.5.1 Canonical Sort Order
Boundaries within a `GradingScale` must be sorted in **strictly descending order** by `minScore`:
$$minScore_0 > minScore_1 > minScore_2 > \dots > minScore_{n-1}$$
(Equivalently, ordered by descending `gradePoint` or ascending `sequenceOrder`).

#### 6.5.2 Interval Semantics (Half-Open Intervals)
Each grade boundary represents a score interval defined as follows:
- **Top Boundary (Index 0, e.g., A1):** Closed interval $[minScore_0, maxScore_0]$ where $maxScore_0 = 100.00$. A student score $s$ matches if $minScore_0 \le s \le 100.00$.
- **Intermediate & Lower Boundaries (Index $k > 0$, e.g., B2 through F9):** Half-open interval $[minScore_k, maxScore_k)$ where $minScore_k$ is inclusive and $maxScore_k$ is exclusive. A student score $s$ matches if $minScore_k \le s < maxScore_k$.

#### 6.5.3 Contiguity & Adjacent Boundary Validation (No Gaps, No Overlaps)
For every adjacent pair of boundaries in the sorted list ($i$ and $i+1$, where boundary $i$ has higher scores than boundary $i+1$):
$$minScore_i = maxScore_{i+1}$$

- **Overlap Detection:** If $minScore_i < maxScore_{i+1}$, an overlap exists of size $maxScore_{i+1} - minScore_i$. The configuration is rejected with error code `BOUNDARY_OVERLAP_DETECTED`.
- **Gap Detection:** If $minScore_i > maxScore_{i+1}$, an unassigned gap exists of size $minScore_i - maxScore_{i+1}$. The configuration is rejected with error code `BOUNDARY_GAP_DETECTED`.

#### 6.5.4 Full Permitted Score Range Coverage ($[0.00, 100.00]$)
A valid grading scale must form an exact partition of the permitted score range $[0.00, 100.00]$:
1. **Upper Bound Anchor:** The highest boundary (index 0) must have $maxScore_0 = 100.00$.
2. **Lower Bound Anchor:** The lowest boundary (index $n-1$) must have $minScore_{n-1} = 0.00$.
3. **Internal Validity:** For every boundary $k$, $minScore_k < maxScore_k$ and $minScore_k \ge 0.00$.
4. **Mathematical Partition Guarantee:**
   $$\bigcup_{k=0}^{n-1} I_k = [0.00, 100.00] \quad \text{and} \quad I_j \cap I_k = \emptyset \quad (\forall j \neq k)$$
   Every possible score $s \in [0.00, 100.00]$ maps to **exactly one** grade boundary.

#### 6.5.5 Exact Boundary Score Assignment
Because lower bounds are inclusive ($s \ge minScore_k$) and intermediate upper bounds are exclusive ($s < maxScore_k$):
- A score exactly on a boundary threshold $T = minScore_k$ is assigned to boundary $k$.
- **Concrete Example (Standard WAEC Scale):**
  - A1: $[75.00, 100.00]$
  - B2: $[70.00, 75.00)$
  - B3: $[65.00, 70.00)$
  - A student with score **$75.00$** receives **A1** (since $75.00 \ge 75.00$).
  - A student with score **$74.99$** receives **B2** (since $70.00 \le 74.99 < 75.00$).
  - A student with score **$70.00$** receives **B2** (since $70.00 \ge 70.00$).
  - A student with score **$69.99$** receives **B3** (since $65.00 \le 69.99 < 70.00$).

#### 6.5.6 Rejection of Invalid Configurations
The `GradingScaleValidationService` evaluates every scale mutation against the complete rule set. If any rule is violated, the transaction aborts with HTTP `422 Unprocessable Entity` and a structured error payload:
```json
{
  "statusCode": 422,
  "error": "INVALID_GRADING_SCALE_CONFIGURATION",
  "message": "Grade boundary configuration is invalid.",
  "details": [
    {
      "code": "BOUNDARY_GAP_DETECTED",
      "boundaryA": "A1",
      "boundaryB": "B2",
      "gapSize": 2.00,
      "message": "Gap between A1 minScore (75.00) and B2 maxScore (73.00)."
    }
  ]
}
```

---

### 6.6 Authoritative Score Matching Implementation
```typescript
function matchGradeBoundary(
  roundedTotal: number,
  boundaries: Array<{ minScore: Decimal; maxScore: Decimal; letterGrade: string; remark: string; gradePoint: Decimal }>
): { letterGrade: string; remark: string; gradePoint: number } {
  const score = new Decimal(roundedTotal);

  for (let i = 0; i < boundaries.length; i++) {
    const b = boundaries[i];
    const isTopBoundary = i === 0;

    // Top boundary is closed [min, max]; others are half-open [min, max)
    const matches = isTopBoundary
      ? score.gte(b.minScore) && score.lte(b.maxScore)
      : score.gte(b.minScore) && score.lt(b.maxScore);

    if (matches) {
      return {
        letterGrade: b.letterGrade,
        remark: b.remark,
        gradePoint: b.gradePoint.toNumber()
      };
    }
  }

  // Fallback for edge cases outside range (e.g., negative score due to bug)
  return { letterGrade: 'F', remark: 'Fail', gradePoint: 0.0 };
}
```

---

## 7. Class & Arm Ranking Specification (Approved Decision B)

### 7.1 Multi-Campus Hierarchy & Population Boundaries
SchoolOS v2's domain hierarchy is: **Organization (Tenant) $\rightarrow$ School $\rightarrow$ Class (Grade Level) $\rightarrow$ Campus $\rightarrow$ ClassArm**.

The ranking engine reconciles multi-campus boundaries with academic evaluation as follows:

1. **Arm Rank Population (Campus-Contained):**
   - **Population:** All students with `StudentEnrollment.status = 'ACTIVE'` enrolled in the specific `ClassArm` for that `(schoolId, academicYearId, termId)`.
   - **Campus Containment:** Because each `ClassArm` is physically stationed at a specific campus (`ClassArm.campusId`), Arm Rank is **inherently campus-contained**. It compares a student only against peers in their immediate classroom cohort (e.g., SS1-Gold at Cluster 5).
2. **Class Rank Population (School-Wide Across Eligible Arms):**
   - **Population:** All students with `StudentEnrollment.status = 'ACTIVE'` enrolled across **all arms of that `Class` within the `School`** for that `(academicYearId, termId)`.
   - **Rationale for School-Wide Class Rank:**
     - A `Class` (e.g., SS1) represents a uniform academic grade level across the entire school. Curriculum offerings (`ClassSubjectOffering`), syllabi, and grading scales are defined at the school level.
     - In multi-campus institutions, termly academic reporting benchmark students across all arms of that grade level in the school (e.g., "Ranked 4th out of 115 SS1 students in Demo High School").
     - Multi-campus isolation is fully maintained: class ranking is strictly confined to the single `School` (never cross-school or cross-tenant). The student's campus station is clearly rendered on the report card alongside both their Arm Rank and Class Rank.
3. **Arms Distributed Across Campuses:**
   - When SS1 has arms stationed across multiple campuses (e.g., SS1-Gold at Cluster 5 and SS1-Silver at Main Campus), each arm computes its own local Arm Rank (e.g., 1st of 35 in SS1-Gold).
   - Simultaneously, Class Rank evaluates all active SS1 students across both campuses together (e.g., 2nd of 70 in SS1 School-Wide).

### 7.2 Standard Competition Ranking Algorithm ("1224" Rule)
Rankings are computed using standard competition ranking:
```typescript
function computeCompetitionRanks(records: Array<{ id: string; score: number }>): Map<string, number> {
  // Sort descending by score; secondary sort by ID for determinism
  const sorted = [...records].sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
  const ranks = new Map<string, number>();

  let currentRank = 1;
  for (let i = 0; i < sorted.length; i++) {
    if (i > 0 && sorted[i].score === sorted[i - 1].score) {
      // Tie: assign identical rank as previous student
      ranks.set(sorted[i].id, ranks.get(sorted[i - 1].id)!);
    } else {
      // Advance rank to current 1-based index (e.g. 1, 2, 2, 4)
      currentRank = i + 1;
      ranks.set(sorted[i].id, currentRank);
    }
  }
  return ranks;
}
```

### 7.3 Completeness, Absences, Exemptions & Differing Subject Combinations
1. **Active Enrollment Filter:**
   - Only students with `StudentEnrollment.status = 'ACTIVE'` for the evaluated academic year and term are ranked. Withdrawn, transferred, or suspended enrollments are unranked (`rank = null`).
2. **Subject Combinations & Differing Subject Counts:**
   - In senior secondary classes, students take different subject counts (e.g., Science students take 9 subjects while Arts students take 8 subjects).
   - Subject Rank is calculated per `SubjectResult` based on `totalScore`.
   - Cumulative Class/Arm Rank is computed using the **Cumulative Weighted Percentage Average** across completed subjects, NOT total gross marks:
     $$\text{WeightedTermAverage} = \frac{\sum_{s \in \text{completed subjects}} \text{TotalScore}_s}{N_{\text{completed subjects}}}$$
   - This ensures an 8-subject student with an 85.00% average is correctly ranked above a 9-subject student with a 72.00% average.
3. **Absences:**
   - An absent component contributes $0.00$. An absent subject contributes $0.00$. The student remains eligible and is ranked with their earned score.
4. **Exemptions:**
   - An exempt component is normalized out of the subject denominator. An entire exempt subject is excluded from both the numerator and denominator of the term average. The student is ranked based on their non-exempt subjects.
5. **Incomplete Results:**
   - If a student has any unresolved assessment component (neither numeric score, absent, nor exempt), their `SubjectResult` is flagged `isIncomplete = true`.
   - Incomplete students receive `armRank = null` and `classRank = null`. They are excluded from ranking until all component marks are resolved.

### 7.4 Visibility & Leakage Guard
- Rankings are calculated **strictly upon Gradebook publication** (`status = 'PUBLISHED'`).
- Draft, submitted, and rejected gradebooks have `armRank = null` and `classRank = null`.
- Public portal queries (Student and Parent) hardcode `where: { status: 'PUBLISHED' }`. Draft rankings or unapproved results can **never** be viewed by students or parents.

---

## 8. Role-Based Authorization & Scope Boundaries

### 8.1 Server-Side Teaching Authority Verification
Authorization is strictly evaluated on the server using the existing v2 `TeacherSubjectAssignment` entity:
```typescript
async function verifyTeacherGradingAuthority(params: {
  tenantId: string;
  schoolId: string;
  userId: string;
  classId: string;
  classArmId?: string;
  subjectId: string;
  academicYearId: string;
}) {
  const staff = await db.staffProfile.findFirst({
    where: { tenantId: params.tenantId, schoolId: params.schoolId, userId: params.userId, status: 'ACTIVE' },
    include: { campusAllocations: { where: { status: 'ACTIVE' } } }
  });
  if (!staff) throw new ForbiddenException("Active staff profile not found.");

  const assignment = await db.teacherSubjectAssignment.findFirst({
    where: {
      tenantId: params.tenantId,
      schoolId: params.schoolId,
      staffProfileId: staff.id,
      classId: params.classId,
      subjectId: params.subjectId,
      status: 'ACTIVE',
      OR: [
        { classArmId: null }, // Class-wide assignment
        { classArmId: params.classArmId } // Arm-specific assignment
      ]
    }
  });

  if (!assignment) {
    throw new ForbiddenException("You are not assigned to teach this subject and class.");
  }

  return { staff, assignment, isPrimary: assignment.role === 'PRIMARY' };
}
```

### 8.2 Key Authorization Rules
1. **Subject Authority Isolation:** A user who is a Form Teacher / Class Teacher for Class SS1-Gold has **no** authority to enter or edit Physics scores for SS1-Gold unless they hold an explicit `TeacherSubjectAssignment` for Physics.
2. **Primary Teacher Submission Constraint:** Assistants (`role = 'ASSISTANT'`) and Co-Teachers (`role = 'CO_TEACHER'`) can view the gradebook and save draft scores. However, only the `PRIMARY` teacher can invoke the `submitGradebook` endpoint. Requests from non-primary teachers are rejected with HTTP `403 Forbidden`.
3. **Multi-Campus Isolation:** The teacher's assigned campus stations (primary or active secondary allocation) must match the arm's campus station. Mismatched allocations reject mutations with HTTP `403 Forbidden`.
4. **Administrative Permissions:** Review, approval, publication, and reopening require administrative privileges:
   - `academics:read_gradebook` $\rightarrow$ View gradebook submissions and score sheets.
   - `academics:manage_assignments` $\rightarrow$ Configure grading scales, types, components.
   - `academics:publish_results` $\rightarrow$ Approve, publish, and reopen gradebook submissions.

---

## 9. Lifecycle State Machine & Workflow Specification

```mermaid
stateDiagram-v2
    [*] --> DRAFT : Teacher saves draft scores
    DRAFT --> DRAFT : Teacher edits & updates scores
    DRAFT --> SUBMITTED : Primary Teacher submits sheet
    SUBMITTED --> APPROVED : Administrator reviews & approves
    SUBMITTED --> REJECTED : Administrator rejects (requires reason)
    REJECTED --> DRAFT : Teacher reopens to revise
    APPROVED --> PUBLISHED : Administrator publishes results
    PUBLISHED --> DRAFT : Administrator reopens (requires reason)
```

### 9.1 State Machine Transition Rules

| Transition | Permitted Roles | Precondition | State Mutations | Audit Record Generated |
| :--- | :--- | :--- | :--- | :--- |
| **Save Draft** | Primary Teacher, Co-Teacher, Assistant | Status is `DRAFT` or `REJECTED`. | Upsert `AssessmentScore`, recalculate `SubjectResult` (status remains `DRAFT`). | `ScoreAuditLog` (per score changed) |
| **Submit for Review** | Primary Teacher Only | Status is `DRAFT` or `REJECTED`. All students have scores or explicit absent/exempt flags. | `GradebookSubmission.status` $\rightarrow$ `SUBMITTED`. Inputs locked for teachers. | `WorkflowAuditLog` (`DRAFT` $\rightarrow$ `SUBMITTED`) |
| **Approve** | School Admin, VP Academics | Status is `SUBMITTED`. | `GradebookSubmission.status` $\rightarrow$ `APPROVED`. `approvedBy` and `approvedAt` recorded. | `WorkflowAuditLog` (`SUBMITTED` $\rightarrow$ `APPROVED`) |
| **Reject** | School Admin, VP Academics | Status is `SUBMITTED`. Non-empty reason string provided. | `GradebookSubmission.status` $\rightarrow$ `REJECTED`. Rejection reason saved. Teacher unlocked. | `WorkflowAuditLog` (`SUBMITTED` $\rightarrow$ `REJECTED`, reason captured) |
| **Publish** | School Admin, Principal | Status is `APPROVED`. | `GradebookSubmission.status` $\rightarrow$ `PUBLISHED`. All matching `SubjectResult` rows set to `PUBLISHED`. Compute rankings. | `WorkflowAuditLog` (`APPROVED` $\rightarrow$ `PUBLISHED`) |
| **Reopen** | School Admin, Principal | Status is `PUBLISHED`. Non-empty reason string provided. | `GradebookSubmission.status` $\rightarrow$ `DRAFT`. All matching `SubjectResult` rows reverted to `DRAFT`. | `WorkflowAuditLog` (`PUBLISHED` $\rightarrow$ `DRAFT`, reason captured) |

---

## 10. API Specification & Request/Response Contracts

### 10.1 Administrative Configuration Endpoints
- `POST /api/v1/academics/results/components` $\rightarrow$ Create assessment component with weight and maxScore.
- `GET /api/v1/academics/results/components` $\rightarrow$ List components and verify 100% total weight.
- `GET /api/v1/academics/results/scales` $\rightarrow$ List grading scales and boundaries.
- `POST /api/v1/academics/results/scales` $\rightarrow$ Create grading scale.
- `POST /api/v1/academics/results/boundaries` $\rightarrow$ Add non-overlapping grade boundary.

### 10.2 Teacher Gradebook Endpoints
- `GET /api/v1/academics/teacher-portal/gradebooks/scope` $\rightarrow$ List assigned grading scope for authenticated teacher.
- `GET /api/v1/academics/teacher-portal/gradebooks` $\rightarrow$ Load gradebook sheet: student roster, components, scores, version.
- `POST /api/v1/academics/teacher-portal/gradebooks/draft` $\rightarrow$ Save draft scores transactionally with optimistic concurrency (`expectedVersion`).
- `POST /api/v1/academics/teacher-portal/gradebooks/submit` $\rightarrow$ Submit gradebook for review (Primary teacher only).

### 10.3 Workflow & Review Endpoints
- `GET /api/v1/academics/gradebook-workflow/submissions` $\rightarrow$ List submissions filtered by year, term, class, status.
- `POST /api/v1/academics/gradebook-workflow/approve` $\rightarrow$ Approve submission (`SUBMITTED` $\rightarrow$ `APPROVED`).
- `POST /api/v1/academics/gradebook-workflow/reject` $\rightarrow$ Reject submission with mandatory `reason`.
- `POST /api/v1/academics/gradebook-workflow/publish` $\rightarrow$ Publish gradebook, activate rankings, update `SubjectResult.status = PUBLISHED`.
- `POST /api/v1/academics/gradebook-workflow/reopen` $\rightarrow$ Reopen gradebook with mandatory `reason`, revert `SubjectResult.status = DRAFT`.

### 10.4 Student & Parent Result Endpoints
- `GET /api/v1/portal/student/results` $\rightarrow$ Query published results for authenticated student (`status: 'PUBLISHED'`).
- `GET /api/v1/portal/parent/children/:childId/results` $\rightarrow$ Query published results for authorized child (`status: 'PUBLISHED'`).

---

## 11. Frontend Architecture, UX Design & Printable Report Card (Approved Decision C)

### 11.1 Teacher Gradebook View (`/dashboard/teacher-assignments` Self-Service Mode)
1. **Interactive Score Matrix:**
   - Sticky header row with Assessment Components, max marks, and weights.
   - Sticky left column with student number, name, and status badge.
   - Cells contain numeric input fields with inline validation:
     - Border glows red if `score > maxScore`.
     - Pressing `A` toggles Absent (`isAbsent: true`).
     - Pressing `X` toggles Exempt (`isExempt: true`).
   - Keyboard navigation: Arrow keys navigate between cells; `Enter` moves down to next student; `Tab` moves to next component.
2. **Autosave & Concurrency Feedback:**
   - Debounced auto-save (800ms) with visual status pill: `● Unsaved changes`, `↻ Saving...`, `✓ All scores saved`.
   - Conflict warning modal if `expectedVersion` is stale.
3. **Status Banners & Action Bar:**
   - Visual banners for `SUBMITTED`, `REJECTED` (with reviewer reason), `APPROVED`, and `PUBLISHED`.
   - Primary Teacher "Submit Gradebook" button with checklist modal.

### 11.2 Print-Ready Terminal Report Card (`/dashboard/results/print/[studentId]`) — Stage 7 Specification
- **Print Stylesheet (`@media print`):**
  - Hides navigation bars, sidebars, action buttons, modals, and dark background fills.
  - Page size pinned to standard A4 portrait with 12mm print margins.
  - Screen preview renders school brand color accents; print mode enforces readable, ink-efficient high-contrast monochrome (`#000000` / `#333333`) on crisp white backgrounds.
- **Visual Report Card Layout:**
  1. **Header Block:** School Crest/Logo (with typography & SVG seal fallback), School Name, Address/Station, Academic Year & Term, Campus Station.
  2. **Student Profile Block:**
     - Student Full Name, Student Number, Class & Arm, Gender.
     - **Passport Photograph:** Rendered from \`Student.photoUrl\` if available and school photo toggle is enabled; otherwise renders a professional 35mm $\times$ 45mm initials silhouette avatar fallback.
     - **Attendance Summary:** Strictly conditional. Rendered only when authoritative attendance data exists from a supported contract; if unavailable, renders *"Attendance: Not recorded / N/A"*.
  3. **Subject Results Matrix:** Table listing Subject, Component Scores (e.g. CA1, CA2, Exam), Total Score, Letter Grade, Subject Remark (from \`SubjectResult.remark\`), Arm Position, and Class Position.
  4. **Performance Summary Card:** Total Points Earned, Cumulative Weighted Average, Arm Rank (e.g. 1st of 35), Class Rank (e.g. 3rd of 105).
  5. **Grading Legend:** Table displaying active Grade Boundaries (A1 = 75–100%, etc.), grade points, and remarks.
  6. **Individualized Comments & Endorsements Block:**
     - **Class Teacher's Overall Comment:** Holistic qualitative evaluation of student demeanor, academic growth, and conduct.
     - **Principal's / Head Teacher's Endorsement:** Executive institutional comment and approval stamp.
     - **Resumption Date & Signature Lines:** Official school resumption date for next term and physical signature lines.
     - **Comment Governance:** Configurable mandatory requirements, auditability, locked upon publication, and zero AI-generated comments.

---

## 12. Future CBT Integration Boundary (Contract Specification)

While Computer-Based Testing (CBT) is deferred to Step 5F, Step 5E establishes the foundational integration contract:

### 12.1 Direct Gradebook Anchor (1:1 Relationship)
- A CBT Exam maps **1:1** to an `AssessmentComponent` via a unique foreign key:
  `CBTExam.assessmentComponentId @unique -> AssessmentComponent.id`.
- The exam's maximum score must equal `AssessmentComponent.maxScore`.

### 12.2 Score Provenance Tracking
`AssessmentScore.provenance` tracks the source of the score:
1. `MANUAL`: Score entered directly by teacher in Gradebook.
2. `CBT`: Score auto-ingested from a completed, graded CBT attempt.
3. `CBT_MANUAL_OVERRIDE`: Score initially came from CBT, but was subsequently edited and overridden by the teacher in the Gradebook.

### 12.3 Ingestion Rules & Conflict Resolution
When CBT scores are compiled into the Gradebook:
1. **Status Precondition:** The CBT Exam status must be `CLOSED`.
2. **Gradebook Lock Precondition:** The `GradebookSubmission` must be in `DRAFT` or `REJECTED` status. Ingestion into `SUBMITTED`, `APPROVED`, or `PUBLISHED` sheets is strictly rejected.
3. **Override Protection:** If an `AssessmentScore` row already has `provenance = 'CBT_MANUAL_OVERRIDE'` or a non-null `MANUAL` score, the compiler **skips** it to avoid overwriting deliberate teacher marks.
4. **Audit Logging:** Score creation or update via CBT compiler generates a `ScoreAuditLog` with `actorRole = 'SYSTEM_CBT_COMPILER'`, `reason = 'CBT Exam Auto-Compilation'`.

---

## 13. Automated Tests & Manual Acceptance Traceability Matrix

### 13.1 Automated Test Suites (Target: `schoolos_v2_test`)

| Test Suite File | Test Scope & Assertions | Target Pass Rate |
| :--- | :--- | :---: |
| `packages/database/test/gradebook.integrity.test.js` | Schema integrity: composite unique keys, tenant isolation, cascade deletes, check constraints, negative FK tests. | 100% (Required for lock) |
| `apps/api/test/results-engine.spec.ts` | Unit tests: Decimal arithmetic, 100% weight validation, rounding precision, boundary grade matching, exemption normalization. | 100% (Required for lock) |
| `apps/api/test/teacher-gradebook.e2e.test.js` | API E2E: scope discovery, score entry, draft saving, primary submission gate, assistant rejection, version conflicts. | 100% (Required for lock) |
| `apps/api/test/gradebook-workflow.e2e.test.js` | API E2E: approve, reject with reason, publish, reopen with reason, row mutex lock under concurrency, rankings. | 100% (Required for lock) |
| `apps/api/test/portal-results.e2e.test.js` | API E2E: student results isolation, guardian child verification, unpublished score invisibility, reopen retraction. | 100% (Required for lock) |
| `apps/web/test/gradebook.frontend.test.mjs` | Frontend tests: composite key mapping (no score duplication), autosave pills, responsive layouts. | 100% (Required for lock) |

### 13.2 Manual Browser Acceptance Checklist

1. [ ] **Grade Configuration Setup:** Admin navigates to `/dashboard/academics/gradebooks/config`, creates WAEC grading scale, sets boundaries (A1 $\ge 75$, B2 $\ge 70$, etc.), and creates CA1 (15%), CA2 (15%), and Exam (70%) components for SS1 Physics.
2. [ ] **Teacher Scope Discovery:** Log in as authorized Primary Teacher (`tosinjaiyeoba@yahoo.com`). Navigate to Teacher Self-Service Gradebook. Verify SS1-Gold Physics appears in assignment scope selector.
3. [ ] **Score Entry & Autosave:** Enter scores for Emeka Okonkwo (CA1 = 18, CA2 = 16, Exam = 82). Verify debounced auto-save pill transitions from "Unsaved changes" to "All scores saved".
4. [ ] **Score Duplication Regression Check:** Refresh browser. Verify CA1 is still 18, CA2 is still 16, and Exam is still 82. Assert that scores did NOT copy across components.
5. [ ] **Assistant Restriction Check:** Log in as Assistant Teacher. Verify score inputs are editable for drafting, but the "Submit for Review" button is disabled or hidden with explicit helper text.
6. [ ] **Primary Teacher Submission:** Primary teacher clicks "Submit Gradebook for Review". Confirm submission. Verify gradebook enters read-only `SUBMITTED` state.
7. [ ] **Student Invisibility Verification:** Log in as Student Emeka Okonkwo. Navigate to `/dashboard/results`. Verify results for this term are **not visible** (submission is still pending approval).
8. [ ] **Admin Approval & Publication:** Log in as School Administrator. Open Gradebook Workflow dashboard. Review SS1-Gold Physics submission. Click "Approve", then click "Publish Results".
9. [ ] **Student & Parent Result Visibility:** Student refreshes `/dashboard/results`. Verify Physics results appear with Total = 82.90, Grade = A1, Remark = Distinction, Arm Rank = 1, Class Rank = 1. Parent logs in and verifies identical published result card for their child.
10. [ ] **Printable Report Card Verification:** In the student results view, click "Print Report Card". Verify the clean A4 print preview renders school branding, metadata, subject scores, rankings, remarks, and signature lines without UI navigation clutter.
11. [ ] **Authorized Reopening:** Admin reopens published gradebook with reason: *"Correction to Exam score"*. Student refreshes portal and verifies results become immediately hidden while in `DRAFT`.

---

## 14. Implementation Roadmap & Readiness Gate

### 14.1 Database Migration Status & Forensic Schema Audit
Read-only forensic inspection across the filesystem, repository history, and live PostgreSQL catalogs establishes:

1. **Filesystem Migration Folders (`packages/database/prisma/migrations`):**
   - Exactly **12** migration directories exist on disk:
     1. `20261013084102_init`
     2. `20261014003000_add_campus_hierarchy`
     3. `20261014020000_add_academic_structure`
     4. `20261014040000_add_student_guardian_domain`
     5. `20261015060000_add_student_enrollments`
     6. `20261017122307_add_staff_profiles_and_allocations`
     7. `20261017133000_correct_staff_enums_and_tenant_retention`
     8. `20261019090000_add_departments_and_staff_metadata`
     9. `20261020130000_add_subjects_and_curriculum_catalog`
     10. `20261020160000_add_teacher_subject_assignments`
     11. `20261021170000_add_class_subject_offerings`
     12. `20261024010000_add_department_dual_scope`

2. **Development Database Records (`schoolos_v2_dev`):**
   - Total records in `_prisma_migrations`: **5**.
   - Physical table count in `public` schema: **21 tables** (exactly matching migrations 1 through 5).
   - Applied & Finished: 5 (migrations 1 through 5). Failed: 0.
   - Pending migrations on disk not yet applied to dev: **7** (migrations 6 through 12).
   - Guardrail status: Preserved untouched as the stable local development baseline per Part V protocol.

3. **Test Database Records & Physical Schema Objects (`schoolos_v2_test`):**
   - Total records in `_prisma_migrations`: **14**.
   - Physical table count in `public` schema: **34 tables**.
     - Exactly **28 application tables** matching all 28 models currently defined in `packages/database/prisma/schema.prisma`.
     - Exactly **1 migration tracking table** (`_prisma_migrations`).
     - Exactly **5 orphaned Timetable tables** created by the historical migration (`bell_schedules`, `classroom_venues`, `timetable_entries`, `timetable_period_slots`, `timetable_schedules`).
     - Note on `schoolos_v2_dev`: Dev contains 21 tables (20 models + `_prisma_migrations`) because it was frozen at migration 5. Migrations 6 through 12 add 8 additional models, yielding 28 application models.
   - Applied & Finished matching filesystem: **12** (all 12 migrations present on disk are applied and finished).
   - Historical Timetable Migration Records: **2** records for `20261022220000_add_timetable_allocation_grid` (Record 12: rolled back; Record 13: finished).
   - **Physical Schema Artifacts Still Present in `schoolos_v2_test`:**
     - 5 Timetable tables: `bell_schedules`, `classroom_venues`, `timetable_entries`, `timetable_period_slots`, `timetable_schedules`.
     - 7 Stored procedures and trigger functions: `check_timetable_cohort_mutual_exclusion`, `check_timetable_scope_mutual_exclusion`, `trg_fn_enforce_schedule_initial_draft`, `trg_fn_enforce_schedule_status_lifecycle`, `trg_fn_prevent_published_schedule_delete`, `sp_publish_timetable_schedule`, `sp_archive_timetable_schedule`.
     - 10 Triggers across `timetable_entries` and `timetable_schedules`.
     - 3 PostgreSQL enums: `TimetableScheduleStatus`, `VenueStatus`, `VenueType`.
   - **Critical Migration Safety Finding:** The missing migration directory does NOT represent only obsolete metadata; the physical test database actually contains the schema objects created by that migration (100% accounted for by the surviving migration SQL on `recovery/step-5d4-work`). Merely deleting the two rows from `_prisma_migrations` would leave orphaned physical tables, triggers, and enums in PostgreSQL, creating silent database drift against `schema.prisma`.
   - **Preflight Remediation Requirement:** When authorized, Stage 1 will safely execute a pre-cleanup backup followed by a clean rebuild of `schoolos_v2_test` from the 12 authoritative disk migrations, bringing it to an exact 28-model (29 tables total) match with `schema.prisma` and 0 drift before any Step 5E migration is generated.

### 14.2 Controlled 5-Stage Implementation-Readiness Gate
The implementation phase of Step 5E must NOT begin with prescriptive schema changes or migrations. Instead, the implementation phase must execute the following 5-stage controlled gate:

1. **Stage 1 (Contract & Schema Verification):** Verify the final design contract against the active SchoolOS v2 Prisma schema, existing entities, and system architecture.
2. **Stage 2 (Constraint & Modeling Confirmation):** Confirm the exact model relationships, tenant/school scoping, uniqueness constraints, Decimal(5,2) precision, deletion protection (`onDelete: Restrict`), audit retention, and PostgreSQL check constraints.
3. **Stage 3 (Test Database Migration History Reconciliation):** Verify the test database migration history and safely resolve any blocking migration ambiguity (specifically the orphaned `20261022220000_add_timetable_allocation_grid` records on `schoolos_v2_test`) through a separately authorized execution plan before generating or applying new migrations.
4. **Stage 4 (Scoped Implementation Plan):** Produce a detailed, scoped implementation plan structured with clear stages for schema, backend API, frontend web, automated test suites, manual acceptance checklist, documentation updates, and Git checkpoints.
5. **Stage 5 (Owner Implementation Authorization Gate):** Pause and wait for explicit owner authorization before editing any implementation files, running migrations, or modifying database contents.

### 14.3 Preserved Downstream Roadmap
The canonical module sequence remains bound and visible:
1. **Step 5E:** Gradebook & Academic Results Foundation (Design finalized; implementation gated).
2. **Step 5F:** Computer-Based Testing (CBT) Examination Engine (Objective-only question types, deterministic per-attempt randomization, exam-specific questions).
3. **Step 5G:** CBT-to-Gradebook Ingestion Pipeline (1:1 component anchor, score provenance tracking, manual override protection).
4. **Step 5H:** Lesson Notes & Instructional Supervision (Weekly pedagogical lesson planning, HOD review, instructional audit logs).
5. **Step 5I:** Timetable Scheduling & Allocation Grid (Re-engaging timetable grid using preserved `recovery/step-5d4-work` material only after explicit owner authorization).
6. **Step 6:** Phase Locking & Production Readiness Checkpoint.

### 14.4 Formal Readiness Declaration
This document defines the complete, validated architectural specification for Step 5E. **Implementation remains strictly blocked pending explicit owner authorization to proceed through the implementation-readiness gate.**
