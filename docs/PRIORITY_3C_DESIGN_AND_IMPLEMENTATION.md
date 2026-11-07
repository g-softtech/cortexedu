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

### Historical Correction Invalidation Hook
In `TeacherGradebookService.historicalCorrection`:
```ts
// Invalidate existing report card comment if present (mark as stale requiring revision)
await tx.studentReportCardComment.updateMany({
  where: {
    tenantId: school.tenantId,
    schoolId: dto.schoolId,
    academicYearId: dto.academicYearId,
    termId: dto.termId,
    studentId: dto.studentId,
  },
  data: {
    isStale: true,
    status: "NEEDS_REVISION",
    staleReason: `Historical score correction in ${comp.title} (${existingScore?.score ?? 'unentered'} -> ${newScoreVal ?? 'cleared'}) requires comment re-evaluation.`,
  },
});
```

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

### Priority 3C Comprehensive E2E Suite (`apps/api/test/priority-3c-individualized-comments.e2e.test.js`)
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

**Priority 3C Suite Result: 13 / 13 PASS (100%)**

### Full Monorepo Regression Ledger
1. `priority-3c-individualized-comments.e2e.test.js`: **13 / 13 PASS**
2. `priority-3b-report-cards.e2e.test.js`: **14 / 14 PASS**
3. `priority-3a1-assessment-classification.e2e.test.js`: **10 / 10 PASS**
4. `priority-3a-stage3.e2e.test.js`: **8 / 8 PASS**
5. `priority-3a-stage2.e2e.test.js`: **8 / 8 PASS**
6. `priority-3a-stage1.e2e.test.js`: **8 / 8 PASS**
7. `teacher-gradebook.e2e.test.js`: **22 / 22 PASS**
8. `cbt-gradebook-stage6.integration.test.js`: **16 / 16 PASS**

**Total Monorepo Suite: 99 / 99 PASS (100% with ZERO failures)**

### Static Analysis & Database Baseline
- `@schoolos/api` build: 0 errors (Clean).
- `@schoolos/web` typecheck: 0 errors (Clean).
- `schoolos_v2_dev`: exactly 21 tables (pristine).
- Residual disposable databases: 0.

---

## 8. Milestone Completion & Seal

Priority 3C is **100% Complete, Fully Verified, and Sealed**.
All criteria for Priority 3A, 3A.1, 3B, and 3C are fulfilled. Per project instructions, user-led manual browser acceptance across all Priority 3 capabilities can now be conducted.
