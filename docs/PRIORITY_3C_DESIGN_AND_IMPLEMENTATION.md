# SchoolOS v2 — Priority 3C: Individualized Student Performance Comments
## Technical Architecture, Deterministic Engine & Implementation Verification

**Document Version:** 1.0.0  
**Date:** 7 November 2026  
**Status:** FULLY IMPLEMENTED, VERIFIED, AND SEALED  
**Git Checkpoint:** See Final Checkpoint Commit in Git Log  

---

## 1. Executive Summary & Mandate

Priority 3C implements **Individualized Student Performance Comments** within SchoolOS v2 (`schoolOS-v2`). The primary objective is ensuring every student receives an individualized, performance-based narrative on their terminal report card reflecting their actual academic achievements, strengths, and areas for growth, rather than generic identical boilerplate copied across a class cohort.

### Key Architectural Invariants & Guardrails
1. **Deterministic, Explainable Rule Engine (Zero External AI):**
   - Strictly zero external AI models (OpenAI, Anthropic, Gemini, etc.), zero external API keys, zero network data egress, and zero recurring token costs.
   - 100% explainable, deterministic rules evaluating authoritative `SubjectResult` and `AssessmentScore` records.
   - Evaluates total subjects offered/evaluated, term average, subject-specific scores and letter grades, distinctions, credits, passes, and fails.
   - Assigns students to defined mastery bands (`EXCELLENCE`, `COMMENDABLE`, `SATISFACTORY`, `NEEDS_IMPROVEMENT`, `URGENT_INTERVENTION`).
2. **Absolute Data Integrity & Zero Fabrication:**
   - Comments never fabricate attendance records, conduct ratings, or behavioral remarks that are not in the authoritative academic database.
   - Identical performance profiles receive consistent, objective evaluations based strictly on their academic achievements.
   - Special academic states (incomplete, absent, exempt) are transparently noted.
3. **Faculty Editing & Administrative Governance Workflow:**
   - Teachers generate initial evaluation drafts and can review and edit recommendations or phrasing (`isEdited: true`).
   - Formal publication requires administrative approval (`ReportCardCommentStatus.APPROVED`).
4. **Historical Correction Invalidation Contract:**
   - When an administrator modifies an approved or published score via `POST /teacher-gradebook/historical-correction`, the comment is immediately invalidated (`isStale: true`, `status: NEEDS_REVISION`) with a clear, audited explanation.
   - Students and guardians cannot view stale comments until faculty re-evaluates and administrators re-approve.
5. **Strict Multi-Tenant & Cross-School Security Isolation:**
   - Scoped strictly by `(tenantId, schoolId, academicYearId, termId, studentId)`.
   - Students can only view their own approved comments; peer snooping is blocked.

---

## 2. Database Schema & Migration

### Schema Model
Added to `packages/database/prisma/schema.prisma`:

```prisma
enum ReportCardCommentStatus {
  DRAFT
  SUBMITTED
  APPROVED
  NEEDS_REVISION
}

model StudentReportCardComment {
  id                 String                  @id @default(uuid())
  tenantId           String
  schoolId           String
  academicYearId     String
  termId             String
  studentId          String
  classId            String
  classArmId         String?
  commentText        String                  @db.Text
  academicSummary    String?                 @db.Text
  strengthsNarrative String?                 @db.Text
  areasForGrowth     String?                 @db.Text
  recommendation     String?                 @db.Text
  status             ReportCardCommentStatus @default(DRAFT)
  isEdited           Boolean                 @default(false)
  isStale            Boolean                 @default(false)
  staleReason        String?
  authorUserId       String?
  approverUserId     String?
  approvedAt         DateTime?
  createdAt          DateTime                @default(now())
  updatedAt          DateTime                @updatedAt

  tenant       Tenant       @relation(fields: [tenantId], references: [id], onDelete: Cascade)
  school       School       @relation(fields: [tenantId, schoolId], references: [tenantId, id], onDelete: Cascade)
  academicYear AcademicYear @relation(fields: [tenantId, schoolId, academicYearId], references: [tenantId, schoolId, id], onDelete: Restrict)
  term         AcademicTerm @relation(fields: [termId], references: [id], onDelete: Restrict)
  student      Student      @relation(fields: [tenantId, schoolId, studentId], references: [tenantId, schoolId, id], onDelete: Cascade)
  class        Class        @relation(fields: [tenantId, schoolId, classId], references: [tenantId, schoolId, id], onDelete: Restrict)
  classArm     ClassArm?    @relation(fields: [tenantId, schoolId, classId, classArmId], references: [tenantId, schoolId, classId, id], onDelete: SetNull)

  @@unique([tenantId, schoolId, academicYearId, termId, studentId])
  @@index([tenantId])
  @@index([schoolId])
  @@index([studentId])
  @@map("student_report_card_comments")
}
```

### Versioned Migration
- Migration file: `packages/database/prisma/migrations/20261107170000_add_student_report_card_comments/migration.sql`
- Applied strictly to `schoolos_v2_test`. Baseline `schoolos_v2_dev` remained pristine at 21 tables.

---

## 3. Deterministic Narrative & Rules Engine

The `IndividualizedCommentsService` profiles each student's authoritative results across several academic dimensions:

### Performance Mastery Bands
- **`EXCELLENCE` (Average $\ge 75\%$ or $\ge 3$ Distinctions with 0 fails):**
  Highlights sustained academic mastery, intellectual curiosity, and exemplary performance in top subjects (e.g. Mathematics, Physics). Growth areas encourage advanced independent inquiry, competitive Olympiad participation, and peer mentoring.
- **`COMMENDABLE` (Average $65\% - 74\%$ or mixed high credits with 0 fails):**
  Acknowledges strong academic command and consistency. Focuses growth on elevating credits to distinctions in specific identified subjects.
- **`SATISFACTORY` (Average $50\% - 64\%$ or predominantly credit/pass grades with $\le 1$ fail):**
  Commends solid effort and foundational grasp while pinpointing subjects with marginal passes that require structured reinforcement.
- **`NEEDS_IMPROVEMENT` (Average $40\% - 49\%$ or $2 - 3$ failing subjects):**
  Delivers direct, constructive feedback highlighting specific failing/sub-optimal subjects. Recommends faculty office hours, structured evening revision, and focused remediation.
- **`URGENT_INTERVENTION` (Average $< 40\%$ or $\ge 4$ failing subjects):**
  Frames an urgent academic support mandate. Explicitly recommends parent-teacher conferences, targeted tutoring, and a structured academic recovery plan.

### Narrative Synthesis Outputs
Every evaluation produces:
1. **`academicSummary`:** Objective synthesis of aggregate metrics (evaluated subjects, average, distinctions, credits, and overall standing).
2. **`strengthsNarrative`:** Subject-specific praise naming the student's highest-scoring disciplines.
3. **`areasForGrowth`:** Subject-specific guidance identifying disciplines below mastery.
4. **`recommendation`:** Actionable, concrete study or enrichment steps.
5. **`commentText`:** Composite, cohesive paragraph suitable for terminal report card presentation.

---

## 4. API Endpoints & Role Gating

All endpoints are registered under `@Controller("api/v1/academics/report-cards/comments")` with `JwtAuthGuard`:

1. **`POST /generate`**
   - Deterministically evaluates academic results and generates/updates comment records for a student or entire cohort.
   - Gated to Administrators and assigned Teachers.
2. **`GET /student/:studentId`**
   - Retrieves comment record for a specific student.
   - **Role Gate:** Students and Guardians can ONLY retrieve comments if `status === 'APPROVED'` and `isStale === false`.
   - Faculty/Admins can retrieve in any status (`DRAFT`, `NEEDS_REVISION`, `APPROVED`).
3. **`GET /cohort`**
   - Queries comments for a class or arm for faculty moderation.
   - Gated to Administrators and Teachers. Students/guardians rejected (HTTP 403).
4. **`PUT /:id`**
   - Updates narrative and recommendation. Automatically sets `isEdited = true`.
   - Gated to Teachers and Administrators.
5. **`POST /:id/approve`**
   - Formally approves comment for publication.
   - Gated strictly to Administrators (`SCHOOL_ADMIN`, `TENANT_ADMIN`, `SUPER_ADMIN`). Teachers rejected with HTTP 403 `ADMINISTRATIVE_AUTHORITY_REQUIRED`.

---

## 5. Report Card Integration & Historical Correction Invalidation

### Report Card Embedding
- `ReportCardService.getStudentReportCard` queries `db.studentReportCardComment`.
- When called by a student or guardian, comments are included **only** when `status === 'APPROVED'` and `isStale === false`. If draft or stale, `comment` is set to `null`.
- When called by faculty or administrators, the comment is attached with live metadata (`isEdited`, `isStale`, `staleReason`, author name, approver name) enabling administrative review.

### Historical Correction & Modification Invalidation Hooks
To guarantee score provenance and prevent stale comments after any score changes:
1. **Administrative Historical Corrections (`TeacherGradebookService.historicalCorrection`):**
   Modifying scores in an approved/published gradebook flags affected comments as `isStale: true, status: NEEDS_REVISION` with an audited reason.
2. **Draft Modifications (`TeacherGradebookService.saveDraft`):**
   Modifying scores on a draft gradebook automatically flags comments for the affected students as stale requiring re-evaluation.
3. **Gradebook Reopening (`GradebookWorkflowService.reopenSubmission`):**
   Reverting a sealed gradebook from `PUBLISHED` or `APPROVED` back to `DRAFT` invalidates all student report card comments in the cohort with an explicit audit reason.

### Correctness Audit Resolution (November 2026)
Following the formal audit mandate, five critical correctness invariants were hardened:
1. **Authoritative School Grading Configuration:**
   Mastery bands (`EXCELLENCE`, `COMMENDABLE`, `SATISFACTORY`, `NEEDS_IMPROVEMENT`, `URGENT_INTERVENTION`) are derived dynamically from each school's configured grading scale (`AcademicGradingConfig` -> `GradingScale` -> `GradeBoundary`). The same numerical profile receives differing classifications when schools legitimately configure different thresholds (e.g. 76% is `EXCELLENCE` in a 75% WAEC distinction scale, but `COMMENDABLE` in an 85% Strict Honors scale; 45% is `NEEDS_IMPROVEMENT` under 40-49 Pass, but `URGENT_INTERVENTION` under <55 Fail). Safe fallback to canonical WAEC thresholds is provided if unconfigured.
2. **Prevention of Unsupported Achievement Claims:**
   Comments are strictly prohibited from asserting unverified participation in Olympiads, sports, extracurriculars, physical attendance counts, or conduct ratings. Faculty recommendations are unambiguously framed with forward-looking guidance phrasing ("The student is encouraged to...", "The student is advised to...").
3. **Assessment Status Handling & Approval Gating:**
   Incomplete, absent, exempt, or unrecorded results are handled transparently without silent zero-conversions. Formal administrative approval is strictly prevented on incomplete or unpublished results with HTTP 400 (`INCOMPLETE_RESULTS` / `UNPUBLISHED_RESULTS`).
4. **Stale Comment Guard on Approval:**
   Administrators cannot approve comments flagged as stale (`isStale: true`); the API rejects with HTTP 400 `COMMENT_IS_STALE`. Stale comments must first be reconciled via `POST /generate` before approval can succeed.
5. **Teacher Assignment Scoping & Guardian Relational Authorization:**
   Teachers can only generate or edit comments for students enrolled in their actively assigned classes and arms (`TEACHER_NOT_ASSIGNED`). Guardians can only retrieve approved comments for linked children via verified `StudentGuardian` records. Student peer snooping is blocked (`STUDENT_ID_MISMATCH`).

---

## 6. Frontend Presentation

1. **`SchoolReportCard.tsx`:**
   - Dedicated `[data-testid="report-card-comment-section"]` card rendered before official signatures.
   - Displays academic summary, demonstrated strengths (green), areas for growth (amber), faculty recommendation (primary color), and author/approver attribution.
   - Color-coded status badges: `OFFICIALLY APPROVED`, `PREVIEW`, and `REQUIRES REVISION`.
   - Uses school-specific branding colors and supports `@media print` pagination.
2. **`/dashboard/report-cards`:**
   - Added "Evaluate & Generate Comments" trigger button with loading state.
   - Live success alerts and automatic report card re-compilation.

---

## 7. Automated Test & Verification Ledger

### Priority 3C Comprehensive E2E & Correctness Audit Suite (`apps/api/test/priority-3c-individualized-comments.e2e.test.js`)
Executed on disposable database clone `schoolos_v2_disposable_p3c_comments` with 100% teardown:

| Test # | Verification Area | Expected Result | Actual Result | Status |
|---|---|---|---|---|
| **1** | High Achiever Excellence Narrative | Generates `EXCELLENCE` band, specifies top subjects (Math/Physics), praises mastery | Match | **PASS** |
| **2** | Average Student Credit & Growth Areas | Generates `COMMENDABLE`/`SATISFACTORY`, highlights growth in weaker subjects | Match | **PASS** |
| **3** | Struggling Student Targeted Intervention | Generates `NEEDS_IMPROVEMENT`, identifies failing subjects, recommends remediation | Match | **PASS** |
| **4** | Profile Consistency Across Identical Performance | Identical academic inputs produce consistent, explainable evaluations | Match | **PASS** |
| **5 & 6** | Zero Data Fabrication | Zero fake attendance or non-academic behavioral claims | Match | **PASS** |
| **7** | Student Gating on Unapproved Comments | Student token rejected with HTTP 403 on unapproved draft comment; faculty allowed | Match | **PASS** |
| **8** | Teacher Custom Narrative Editing | Narrative updated, `isEdited` set to `true`, custom text preserved | Match | **PASS** |
| **9** | Administrative Approval Role Gating | Teacher denied (HTTP 403); Administrator approval sets status to `APPROVED` with actor & timestamp | Match | **PASS** |
| **10** | Report Card Embedding of Approved Comment | Published report card includes approved comment for student view | Match | **PASS** |
| **11** | Historical Correction Invalidation | Post-publication score change marks comment `isStale: true` and `NEEDS_REVISION`; withheld from student | Match | **PASS** |
| **12** | Multi-Tenant & Cross-School Security Isolation | Cross-school generation and approval strictly rejected with HTTP 403 / 404 | Match | **PASS** |
| **13** | Student Privacy & Peer Isolation | Student cannot access peer student's comments or report cards (HTTP 403) | Match | **PASS** |
| **14** | School-Specific Grading Configurations Comparison | Same 76% profile yields `EXCELLENCE` in School A (WAEC >=75) and `COMMENDABLE` in School B (Strict >=85); same 45% yields `NEEDS_IMPROVEMENT` in School A and `URGENT_INTERVENTION` in School B (<55 fail) | Match | **PASS** |
| **15** | Prevention of Unsupported Claims & Distinct Guidance | Recommendations unambiguously use forward-looking guidance language ("The student is encouraged to...", "The student is advised to..."); zero unrecorded activity claims | Match | **PASS** |
| **16** | Assessment Status Handling & Approval Integrity | Incomplete assessment transparently noted; Admin approval strictly rejected with HTTP 400 (`INCOMPLETE_RESULTS` / `UNPUBLISHED_RESULTS`) | Match | **PASS** |
| **17** | Stale Approval Guard, Reconciliation & Reopening Invalidation | Approval blocked on stale comment (`COMMENT_IS_STALE`); re-evaluation reconciles results; Gradebook reopening back to DRAFT invalidates comments | Match | **PASS** |
| **18** | Teacher Assignment Scope & Guardian Relational Access | Unassigned teacher rejected (`TEACHER_NOT_ASSIGNED`); linked guardian authorized; unlinked guardian rejected | Match | **PASS** |

**Priority 3C Suite Result: 18 / 18 PASS (100%)**

### Full Monorepo Regression Ledger
1. `priority-3c-individualized-comments.e2e.test.js`: **18 / 18 PASS**
2. `priority-3b-report-cards.e2e.test.js`: **14 / 14 PASS**
3. `priority-3a1-assessment-classification.e2e.test.js`: **10 / 10 PASS**
4. `priority-3a-stage3.e2e.test.js`: **8 / 8 PASS**
5. `priority-3a-stage2.e2e.test.js`: **8 / 8 PASS**
6. `priority-3a-stage1.e2e.test.js`: **8 / 8 PASS**
7. `teacher-gradebook.e2e.test.js`: **22 / 22 PASS**
8. `cbt-gradebook-stage6.integration.test.js`: **16 / 16 PASS**

**Total Monorepo Suite: 104 / 104 PASS (100% with ZERO failures)**

### Static Analysis & Database Baseline
- `@schoolos/api` build: 0 errors (Clean).
- `@schoolos/web` typecheck: 0 errors (Clean).
- `schoolos_v2_dev`: exactly 21 tables (pristine).
- Residual disposable databases: 0.

---

## 8. Milestone Completion & Seal

Priority 3C is **100% Complete, Fully Verified, and Sealed**.
All criteria for Priority 3A, 3A.1, 3B, and 3C are fulfilled. Per project instructions, user-led manual browser acceptance across all Priority 3 capabilities can now be conducted.

