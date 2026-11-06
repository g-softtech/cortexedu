# SCHOOL OS V2 — PRIORITY 3A STAGE 3 DESIGN CONTRACT AND IMPLEMENTATION PLAN
## Remarking, Audit Reasons & Historical Corrections Workflow

---

### Executive Summary

Priority 3A Stage 3 establishes a secure, auditable, and concurrency-safe architecture for **score remarking**, **documented audit reasons**, and **administrative historical corrections** across the Gradebook lifecycle in SchoolOS v2.

In production academic environments, score adjustments occur under distinct circumstances:
1. **Teacher Score Remarking in Draft State:** During continuous evaluation, a teacher re-evaluates a student's submission (e.g., following script re-verification or remarking of coursework) and documents a specific professional reason (e.g., *"Remarking following script moderation"*).
2. **Score Audit History Discovery:** Teachers and school administrators require full, chronological visibility into every mutation of a student's component score, identifying who modified it, when, the exact previous and new values, and the justification.
3. **Administrative Historical Corrections on Sealed/Published Gradebooks:** Once results are submitted, approved, or published, scores are locked against ordinary teacher edits. When a genuine correction is mandated by school leadership (e.g., post-publication examination appeal or administrative review), an authorized administrator can apply a surgical historical correction with mandatory documented justification, without silently rewriting history, bypassing audit trails, or corrupting published cohort rankings.
4. **Governance Workflow Reopening:** School administrators can unseal an `APPROVED` or `PUBLISHED` gradebook back to `DRAFT` with mandatory documented justification ($\ge 5$ characters), ensuring that all subsequent grade adjustments re-traverse the authoritative submission $\rightarrow$ review $\rightarrow$ approval $\rightarrow$ publication pipeline.

---

### Strict Architecture Guardrails

1. **Zero Schema Migrations:**
   - The PostgreSQL database schema baseline is frozen. `ScoreAuditLog` (`acd_score_audit_logs`) and `WorkflowAuditLog` (`acd_workflow_audit_logs`) already possess all required columns:
     - `ScoreAuditLog`: `id`, `tenantId`, `schoolId`, `subjectResultId`, `assessmentScoreId`, `studentId`, `actorUserId`, `actorRole`, `previousScore`, `newScore`, `previousIsAbsent`, `newIsAbsent`, `previousIsExempt`, `newIsExempt`, `reason`, `createdAt`.
     - `WorkflowAuditLog`: `id`, `tenantId`, `schoolId`, `gradebookSubmissionId`, `actorUserId`, `actorRole`, `fromStatus`, `toStatus`, `reason`, `createdAt`.
   - Zero additive or destructive schema migrations are permitted.
2. **Database Protection:**
   - Local database `schoolos_v2_dev` (21 tables) is strictly preserved and untouched.
   - Database `schoolos_v2_test` (46 tables) remains 100% clean and pristine.
   - All automated test executions run against disposable database clones (`schoolos_v2_disposable_p3a3`) that are automatically created and dropped.
3. **Immutability of Audit Trails:**
   - `ScoreAuditLog` records are strictly append-only. They are never updated, deleted, or truncated.
   - `WorkflowAuditLog` records are strictly append-only.
4. **Provenance Preservation:**
   - Initial manual entries have `provenance = MANUAL`.
   - Scores imported from CBT have `provenance = CBT`.
   - Any manual edit or historical correction applied to a CBT score transitions provenance to `CBT_MANUAL_OVERRIDE`. Manual scores remain `MANUAL`.
5. **Optimistic Concurrency & Row Locking:**
   - Concurrency conflicts are prevented through row mutex locks on the parent `Class` entity (`lockParentClass`) and strict validation of `expectedVersion`.
   - Any concurrent or out-of-date modification is rejected with HTTP 409 `STALE_RECORD_CONFLICT`.
6. **Role-Based Authority Boundaries:**
   - Teachers can only remark scores on draft gradebooks within their assigned subjects and class arms.
   - Administrative historical corrections strictly require `ADMIN` authority (`SUPER_ADMIN`, `TENANT_ADMIN`, `SCHOOL_ADMIN`). Teachers and principals without administrative roles are rejected with HTTP 403 `ADMINISTRATIVE_AUTHORITY_REQUIRED`.

---

### Detailed API Specifications

#### 1. Teacher Draft Score Remarking
- **Endpoints:**
  - `POST /api/v1/academics/teacher-gradebook/save-draft`
- **DTO Enhancements:**
  - `SaveDraftScoreItemDto`: `@IsOptional() @IsString() reason?: string;`
  - `SaveDraftFlatScoreDto`: `@IsOptional() @IsString() reason?: string;`
  - `SaveDraftGradebookDto`: `@IsOptional() @IsString() reason?: string;`
- **Behavior:**
  - When saving scores, if `s.reason` or `dto.reason` is provided, that value is persisted in the `reason` field of `ScoreAuditLog`.
  - Default fallbacks:
    - CBT override: `"Teacher draft score edit (CBT manual override)"`
    - Manual update: `"Teacher draft score edit"`
    - Initial entry: `"Initial draft score entry"`

#### 2. Score Audit History Discovery
- **Endpoint:**
  - `GET /api/v1/academics/teacher-gradebook/score-audit-history`
- **Query Parameters:**
  - `schoolId` (UUID, required)
  - `studentId` (UUID, required)
  - `academicYearId` (UUID, required)
  - `termId` (UUID, required)
  - `classId` (UUID, required)
  - `classArmId` (UUID, optional)
  - `subjectId` (UUID, required)
  - `assessmentComponentId` (UUID, optional)
- **Authorization:**
  - Validates user via `authorizeTeacherAccess`. Teachers must be assigned to the subject/class cohort. Administrators have school-wide oversight. Cross-school requests rejected with HTTP 403 `Forbidden`.
- **Response Structure:**
  ```json
  {
    "success": true,
    "data": [
      {
        "id": "uuid",
        "assessmentComponentId": "uuid",
        "componentTitle": "Continuous Assessment 1",
        "componentType": "Continuous Assessment",
        "maxScore": 20.0,
        "previousScore": 14.5,
        "newScore": 18.0,
        "previousIsAbsent": false,
        "newIsAbsent": false,
        "previousIsExempt": false,
        "newIsExempt": false,
        "reason": "Remarking following script verification",
        "actorUserId": "uuid",
        "actorRole": "PRIMARY",
        "actorName": "Isaac Newton",
        "createdAt": "2026-11-06T00:00:00.000Z"
      }
    ]
  }
  ```

#### 3. Administrative Historical Correction
- **Endpoint:**
  - `POST /api/v1/academics/teacher-gradebook/historical-correction`
- **Payload (`HistoricalCorrectionDto`):**
  - `schoolId` (UUID, required)
  - `studentId` (UUID, required)
  - `assessmentComponentId` (UUID, required)
  - `academicYearId` (UUID, required)
  - `termId` (UUID, required)
  - `classId` (UUID, required)
  - `classArmId` (UUID, optional)
  - `subjectId` (UUID, required)
  - `newScore` (number | null, optional)
  - `isAbsent` (boolean, required)
  - `isExempt` (boolean, required)
  - `correctionReason` (string, required, $\ge 5$ characters)
  - `expectedVersion` (number, required)
- **Authorization:**
  - Restricted strictly to `SUPER_ADMIN`, `TENANT_ADMIN`, and `SCHOOL_ADMIN`. Teachers and principals without administrative role rejected with HTTP 403 `ADMINISTRATIVE_AUTHORITY_REQUIRED`.
- **Validation:**
  - `correctionReason` cannot be blank and must be at least 5 characters; otherwise HTTP 400 `CORRECTION_REASON_REQUIRED`.
  - `isAbsent` and `isExempt` cannot both be true; otherwise HTTP 400 `SCORE_ABSENT_EXEMPT_CONFLICT`.
  - `newScore` must be within $[0, \text{maxScore}]$ if provided; otherwise HTTP 400 `SCORE_OUT_OF_RANGE`.
  - Student must be enrolled in the cohort; otherwise HTTP 400 `STUDENT_NOT_ENROLLED`.
  - Assessment component must belong to the target class and subject; otherwise HTTP 422 `COMPONENT_SCOPE_MISMATCH`.
  - Optimistic concurrency: `subjectResult.version === dto.expectedVersion` (or `score.version === dto.expectedVersion`); otherwise HTTP 409 `STALE_RECORD_CONFLICT`.
- **Transactional Execution:**
  1. Row lock parent Class (`lockParentClass`).
  2. If score has `provenance = CBT`, set `provenance = CBT_MANUAL_OVERRIDE`.
  3. Create immutable `ScoreAuditLog` with `reason: "Historical correction: " + correctionReason.trim()`.
  4. Update `AssessmentScore` with new values and increment version.
  5. Recalculate `SubjectResult` via `ResultsEngineService`.
  6. If `GradebookSubmission` is `PUBLISHED`, recalculate class and arm rankings ($1, 2, 2, 4$) to keep standard competition ranks accurate.
  7. Record `WorkflowAuditLog` on `GradebookSubmission` noting the administrative historical correction.

#### 4. Governance Reopening Extension
- **Endpoint:**
  - `POST /api/v1/academics/gradebook-workflow/submissions/:id/reopen`
- **Reopening Enhancements:**
  - Allows reopening both `APPROVED` and `PUBLISHED` submissions back to `DRAFT`.
  - Reverts `GradebookSubmission.status` to `DRAFT`.
  - Reverts associated `SubjectResult.status` to `DRAFT`.
  - Requires `reopenReason` with at least 5 characters.
  - Creates `WorkflowAuditLog` with `fromStatus: submission.status`, `toStatus: DRAFT`, and documented `reason`.

---

### Frontend UI Component Specifications

1. **`GradebookScoreAuditModal.tsx`:**
   - Dedicated modal component rendering the complete chronological audit timeline for any cell.
   - Element IDs for test automation and accessibility:
     - Modal container: `#gradebook-audit-modal`
     - Modal title: `#audit-modal-title`
     - Close button: `#btn-close-audit-modal`
     - Audit timeline list: `#audit-history-list`
     - Audit entry items: `.audit-history-item`
     - Remark reason input: `#input-remark-reason`
     - Save remark button: `#btn-submit-remark`
     - Historical correction section: `#historical-correction-section`
     - Correction score input: `#input-correction-score`
     - Correction absent checkbox: `#chk-correction-abs`
     - Correction exempt checkbox: `#chk-correction-exm`
     - Correction reason input: `#input-correction-reason`
     - Apply correction button: `#btn-apply-correction`
     - Feedback alerts: `#audit-modal-success-banner`, `#audit-modal-error-banner`
2. **`GradebookScoreMatrix.tsx` Integration:**
   - Cell history trigger button added to each cell:
     `#btn-audit-${studentId}-${componentId}`
   - Clicking opens the modal with preloaded student and component context.
   - On save or correction, updates matrix data and triggers recalculation.

---

### Verification and Test Plan

Automated test suite `apps/api/test/priority-3a-stage3.e2e.test.js`:
- **Scenario 1:** Teacher draft score remarking with custom reason stored in `ScoreAuditLog`.
- **Scenario 2:** Score audit history discovery endpoint (`GET /score-audit-history`) returning actor attribution, timestamps, and previous/new values.
- **Scenario 3:** Administrative authority gate: teachers rejected from historical corrections with HTTP 403 `ADMINISTRATIVE_AUTHORITY_REQUIRED`.
- **Scenario 4:** Documented reason requirement: empty or <5 char reason rejected with HTTP 400 `CORRECTION_REASON_REQUIRED`.
- **Scenario 5:** Optimistic concurrency: stale `expectedVersion` rejected with HTTP 409 `STALE_RECORD_CONFLICT`.
- **Scenario 6:** Administrative historical correction on `PUBLISHED` gradebook: preserves CBT override provenance, creates `ScoreAuditLog` and `WorkflowAuditLog`, and recalculates totals and rankings.
- **Scenario 7:** Governance reopening: unsealing `APPROVED` and `PUBLISHED` gradebooks back to `DRAFT` with mandatory reason and requiring re-approval.
- **Scenario 8:** Multi-tenant and cross-school security isolation.
