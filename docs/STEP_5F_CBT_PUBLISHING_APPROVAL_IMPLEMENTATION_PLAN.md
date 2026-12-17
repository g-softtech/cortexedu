# SchoolOS v2 — CBT Publishing Permissions & Approval Workflow — Staged Implementation Plan

> **DOCUMENT STATUS:** **REFINED STAGED IMPLEMENTATION PLAN (OWNER DECISIONS SEALED — FINAL DESIGN GATE)**  
> **Authoritative Design Contract:** [`docs/STEP_5F_CBT_PUBLISHING_APPROVAL_DESIGN.md`](file:///c:/Users/gbemi/OneDrive/Desktop/schoolOS-v2/docs/STEP_5F_CBT_PUBLISHING_APPROVAL_DESIGN.md)  
> **Preceding Baseline:** Branch `main` at commit [`ca080a8`](file:///c:/Users/gbemi/OneDrive/Desktop/schoolOS-v2)  
> **Target Database:** `schoolos_v2_test` (44 tables verified; 14 applied migrations; `schoolos_v2_dev` strictly frozen at 21 tables)  
> **Scope Boundary:** Planning and execution methodology only. **Zero application code, schema alterations, migrations, database writes, or runtime behavior modifications are authorized by this document.**

---

## 1. Execution Philosophy & Phased Milestones

To implement the CBT Publishing Permissions & Approval Workflow in strict accordance with the owner's decisions (Decision 1: Strict Separation of Duties; Decision 2: Separate Approval and Publication; Decision 3: Alert Banner Notifications), implementation is divided into **5 sequential, reviewable stages**:

```mermaid
flowchart LR
    S1["Stage 1: Additive Schema & DB Migration Tier"] --> S2["Stage 2: Backend Policy & Admin Configuration Tier"]
    S2 --> S3["Stage 3: Examination Lifecycle & Approval Engine Tier"]
    S3 --> S4["Stage 4: Frontend Studio, Queue & Settings UI Tier"]
    S4 --> S5["Stage 5: End-to-End Hardening & Acceptance Tier"]
```

Each stage must satisfy an explicit **Acceptance Gate** before the next stage may commence.

---

## 2. Detailed Staged Execution Plan

### Stage 1: Additive Schema & Database Migration Tier

- **Objective:** Establish the persistent data layer for school-level publishing policies, workflow audit logs, and extended examination lifecycle states, with zero breaking changes to existing data.
- **Files to Modify / Create:**
  1. `packages/database/prisma/schema.prisma`:
     - Add enum `CBTPublishingPolicy { DIRECT_PUBLISH, REQUIRE_APPROVAL }`.
     - Add model `CBTSchoolConfig` (`acd_cbt_school_configs`):
       - `id`, `tenantId`, `schoolId`, `publishingPolicy` (default: `DIRECT_PUBLISH`), `updatedByUserId`, `createdAt`, `updatedAt`.
       - Relations: `Tenant`, `School`, `User` (`updatedBy`).
       - Constraints: `@@unique([tenantId, schoolId])`.
     - Add enum values to `CBTExamStatus`:
       - `PENDING_APPROVAL`, `RETURNED_FOR_CORRECTION`, `APPROVED`.
     - Extend model `CBTExam`:
       - `submittedAt DateTime?`, `submittedBy String?`, `approvedAt DateTime?`, `approvedBy String?`, `returnedAt DateTime?`, `returnedBy String?`, `returnReason String?`, `version Int @default(1)`.
     - Add enum `CBTAuditAction` and model `CBTAuditLog` (`acd_cbt_audit_logs`):
       - `id`, `tenantId`, `schoolId`, `examId`, `actorUserId`, `actorRole`, `action`, `fromStatus`, `toStatus`, `reason`, `metadata`, `createdAt`.
  2. Migration Directory:
     - `packages/database/prisma/migrations/20261031120000_add_cbt_publishing_policy_and_approval_workflow/migration.sql`.
- **Database Safety & Pre-flight Protocol:**
  - Verify effective target database is `schoolos_v2_test` via `SELECT current_database()`.
  - Confirm `schoolos_v2_dev` remains completely untouched.
  - Generate migration using deterministic diff: `prisma migrate diff --from-url "$env:DATABASE_URL" --to-schema-datamodel ./prisma/schema.prisma --script`.
  - Deploy migration using non-interactive `prisma migrate deploy`.
  - Re-generate Prisma Client: `pnpm --filter @schoolos/database build`.
- **Stage 1 Acceptance Gate:**
  - Target database `schoolos_v2_test` contains the 2 new tables (`acd_cbt_school_configs`, `acd_cbt_audit_logs`).
  - Total table count in `schoolos_v2_test` increases cleanly from 44 to 46 (estimate confirmed post-migration).
  - Frozen `schoolos_v2_dev` remains untouched at exactly 21 tables.
  - All existing Step 5F automated tests pass without modification.

---

### Stage 2: Backend Policy & Administrative Configuration Tier (COMPLETED)

- **Status:** **Completed & Verified** (26/26 Automated E2E Tests Passing in `apps/api/test/cbt-policy.e2e.test.js`).
- **Objective:** Provide secure, multi-tenant administrative endpoints to configure and query the school's CBT publishing policy.
- **Implemented Components:**
  1. `apps/api/src/modules/cbt/dto/cbt-policy.dto.ts`:
     - `UpdateCBTPolicyDto`: validates `policy: CBTPublishingPolicy` (`DIRECT_PUBLISH` | `REQUIRE_APPROVAL`).
     - `CBTPolicyResponseDto`: typed response envelope with `schoolId`, `tenantId`, `publishingPolicy`, `isDefault`, `updatedAt`, `updatedByUserId`.
  2. `apps/api/src/modules/cbt/repositories/cbt.repository.ts`:
     - `findSchoolConfig(tenantId, schoolId)`: queries `CBTSchoolConfig` (`acd_cbt_school_configs`).
     - `getEffectiveSchoolPolicy(tenantId, schoolId)`: dynamic fallback to `DIRECT_PUBLISH` if no record exists.
     - `upsertSchoolPolicyWithAudit(...)`: atomic transaction upserting config and creating `CBTAuditLog` with action `POLICY_UPDATED`.
     - `publishExam(...)`: enhanced with transactional policy assertion preventing in-flight race condition publications.
  3. `apps/api/src/modules/cbt/services/cbt-config.service.ts`:
     - `getSchoolPolicy(userId, schoolId)`: resolves active policy dynamically without inserting phantom rows.
     - `updateSchoolPolicy(userId, schoolId, dto)`: strictly gated to `SUPER_ADMIN`, `TENANT_ADMIN`, and `SCHOOL_ADMIN`. Rejects teachers with 403 `ADMINISTRATIVE_AUTHORITY_REQUIRED`. Suppresses duplicate audit events when policy is unchanged.
  4. `apps/api/src/modules/cbt/controllers/cbt-config.controller.ts`:
     - `GET /api/v1/cbt/schools/:schoolId/policy` (Read access for all school staff).
     - `PUT /api/v1/cbt/schools/:schoolId/policy` (Gated to school administrators).
  5. `apps/api/src/modules/cbt/services/cbt-publication.service.ts`:
     - Under `REQUIRE_APPROVAL`: direct publication by teachers is denied with `403 Forbidden` (`code: APPROVAL_REQUIRED_BY_POLICY`).
     - Under `DIRECT_PUBLISH`: preserves direct publication with all 8 Step 5F server-side validations.
     - Switching policy never alters or auto-publishes existing examinations.
  6. E2E Test Suite:
     - `apps/api/test/cbt-policy.e2e.test.js` (26/26 tests passing).
- **Stage 2 Acceptance Gate:**
  - Administrative users (`SUPER_ADMIN`, `TENANT_ADMIN`, `SCHOOL_ADMIN`) can toggle between `DIRECT_PUBLISH` and `REQUIRE_APPROVAL`.
  - Teachers receive `403 Forbidden` (`ADMINISTRATIVE_AUTHORITY_REQUIRED`) on `PUT`.
  - Audit log is created upon policy update with actor, actor role, previous policy, new policy, and timestamp.
  - Policy change to `REQUIRE_APPROVAL` blocks direct publishing with `APPROVAL_REQUIRED_BY_POLICY`.
  - Atomicity verified: audit insertion failure causes full rollback of config changes.
  - Multi-tenant and multi-school isolation verified.

---

### Stage 3: Examination Lifecycle & Approval Gating Engine (COMPLETED)

- **Status:** **Completed & Verified** (12/12 Automated E2E Tests Passing in `apps/api/test/cbt-approval.e2e.test.js`, 6/6 Frontend Approval Unit Tests Passing in `apps/web/test/cbt-approval.frontend.test.mjs`, and 100% full regression pass).
- **Objective:** Enforce the complete approval lifecycle, strict separation of duties (no self-approval), return-for-correction path, separate approval and publication actions, and re-validation of publication invariants.
- **Implemented Components:**
  1. `apps/api/src/modules/cbt/dto/workflow-actions.dto.ts` (Created):
     - `SubmitExamDto`, `ApproveExamDto`, `ReturnExamDto` (validates mandatory `reason` $\ge 5$ characters), `QueryApprovalQueueDto`.
  2. `apps/api/src/modules/cbt/services/cbt-approval.service.ts` (Created):
     - `submitForApproval(userId, schoolId, examId, dto)`:
       - Checks school policy is `REQUIRE_APPROVAL`.
       - Re-verifies author holds active primary teacher assignment.
       - Runs pre-submission validations (question count $\ge 1$, points balanced to totalMarks, gradebook component linked).
       - Transitions exam status to `PENDING_APPROVAL` with version CAS check.
       - Records `submittedBy = userId`, `submittedAt = now()`.
       - Emits `CBTAuditLog` with `EXAM_SUBMITTED_FOR_APPROVAL` (or `EXAM_RESUBMITTED` on resubmission).
     - `getApprovalQueue(userId, schoolId, query)`:
       - Restricted to administrators (`SCHOOL_ADMIN`, `TENANT_ADMIN`, `SUPER_ADMIN`).
       - Returns pending exams enriched with author name, cohort, question count, marks, and flags `canApprove` and `selfReviewBlocked`.
     - `approveExam(userId, schoolId, examId, dto)`:
       - Restricted to administrators.
       - **Strict Separation of Duties Check (Owner Decision 1):** Asserts `caller.userId !== authorStaff.userId` AND `caller.userId !== exam.submittedBy`. Throws `403 Forbidden` (`CANNOT_SELF_APPROVE_EXAMINATION`) on violation.
       - Re-verifies that exam is in `PENDING_APPROVAL` status.
       - **Separate Action Rule (Owner Decision 2):** Transitions status to `APPROVED` (does **not** publish; exam remains unavailable to candidates).
       - Locks examination against author edits.
       - Records `approvedBy = userId`, `approvedAt = now()`.
       - Emits `CBTAuditLog` with `EXAM_APPROVED`.
     - `returnExamForCorrection(userId, schoolId, examId, dto)`:
       - Restricted to administrators.
       - Validates non-empty `reason` ($\ge 5$ characters).
       - Transitions status to `RETURNED_FOR_CORRECTION` and unlocks exam for author editing.
       - Sets `returnedBy = userId`, `returnedAt = now()`, `returnReason = dto.reason`.
       - Emits `CBTAuditLog` with `EXAM_RETURNED_FOR_CORRECTION`.
  3. `apps/api/src/modules/cbt/services/cbt-publication.service.ts`:
     - Updated `publishExam`:
       - Under `REQUIRE_APPROVAL`: Caller must be an administrator, and exam must be in `APPROVED` status. Throws `409 Conflict: EXAM_NOT_APPROVED` if unapproved, and `403 Forbidden` if called by unprivileged teacher.
       - Under `DIRECT_PUBLISH`: Caller may be author (with active primary assignment) or administrator, and exam must be in `DRAFT` status.
       - **Authoritative Publication Invariant Re-verification:** Re-runs all 8 Step 5F checks (mathematical mark match, component link, question points, dates, duration, objective questions only) before compiling snapshots.
       - Atomically compiles snapshots and marks `PUBLISHED`.
       - Emits `CBTAuditLog` with `EXAM_PUBLISHED`.
  4. `apps/api/src/modules/cbt/services/cbt-exam.service.ts` & `cbt-question.service.ts`:
     - Strictly block metadata and question edits if status is `PENDING_APPROVAL` (`409 Conflict: CANNOT_EDIT_SUBMITTED_EXAM`) or `APPROVED` (`409 Conflict: CANNOT_EDIT_APPROVED_EXAM`).
     - Allow edits if status is `DRAFT` or `RETURNED_FOR_CORRECTION`.
  5. `apps/api/src/modules/cbt/repositories/cbt.repository.ts`:
     - Implemented `submitExam`, `getApprovalQueue`, `approveExam`, `returnExam`, and extended `publishExam` with policy enforcement, CAS concurrency protection, and atomic audit logging.
  6. `apps/api/src/modules/cbt/controllers/cbt-exam.controller.ts`:
     - Mounted endpoints: `GET /approval-queue` (prior to `:id`), `POST /:id/submit`, `POST /:id/resubmit`, `POST /:id/approve`, `POST /:id/return`.
  7. `apps/web/src/app/dashboard/cbt/exams/page.tsx`:
     - Enhanced Exam Management studio with:
       - Status badge coverage for all states: `DRAFT`, `PENDING_APPROVAL`, `APPROVED`, `RETURNED_FOR_CORRECTION`, `PUBLISHED`, `CLOSED`.
       - Prominent Teacher Studio Return Alert Banner with verbatim reviewer comments and direct action to edit/resubmit.
       - Informational Pending and Approved status banners.
       - Content locking for `PENDING_APPROVAL` and `APPROVED`.
       - Role- and policy-sensitive action buttons: "Submit for Approval", "Resubmit for Approval", "Publish Exam", "View Exam", "Approval Queue".
       - Administrator Approval Queue modal with strict anti-self-approval warning pill and disabled approve action for author/submitter.
- **Stage 3 Acceptance Gate: PASSED**
  - Automated tests verify strict separation of duties (administrator self-approval blocked across all roles: `SCHOOL_ADMIN`, `TENANT_ADMIN`, `SUPER_ADMIN`).
  - Approval transitions exam to `APPROVED` without making it active for students.
  - Separate `/publish` call re-validates all 8 invariants and transitions to `PUBLISHED`.
  - Return requires $\ge 5$ character reason; unlocks exam for editing with verbatim comments.
  - Concurrency tests prove atomic locking and version increments.

---

### Stage 4: Frontend UI Extensions (Teacher Studio, Queue & Settings) (COMPLETED & VERIFIED)

- **Status:** **Completed, Browser-Verified & Accepted** (Commit `02ac357909c8704db9ef629f912d16ee3417f9bf` on `main`).
- **Objective:** Extend Teacher CBT Exam Studio and provide dedicated administrative approval and policy management interfaces adhering to the established SchoolOS design system.
- **Files Modified / Created:**
  1. `apps/web/src/app/dashboard/cbt/exams/page.tsx`:
     - Fetch active school policy upon load.
     - Adapt action button: "Publish Exam" vs "Submit for Approval".
     - Display status badges (`DRAFT`, `PENDING_APPROVAL`, `RETURNED_FOR_CORRECTION`, `APPROVED`, `PUBLISHED`).
     - Render locked banner for submitted exams (`PENDING_APPROVAL`) and approved exams (`APPROVED`) with `data-testid="cbt-editor-locked-banner"`.
     - Disable Edit Metadata modal when locked (`disabled={isSubmittingForm || !isEditable}`).
     - Direct navigation in header to Approvals Hub and Policy Settings for administrators.
     - **Decision 3 Alert Banner:** Render prominent red alert banner for `RETURNED_FOR_CORRECTION` displaying reviewer name, timestamp, and verbatim return reason, with "Edit Examination" and "Resubmit for Approval" CTAs.
  2. `apps/web/src/app/dashboard/cbt/approvals/page.tsx` (Created):
     - Dedicated administrative review queue following SchoolOS v2 design system.
     - Metrics header: Total Pending Review, Actionable For You, Self-Authored Blocked, Approved Ready to Publish.
     - Dual tabs: "Pending Review" and "Approved & Ready to Publish".
     - Inspection drawer showing exam questions, options, point balance, and linked assessment component.
     - Action buttons: "Approve Examination" (transitions to `APPROVED`) and "Return for Correction" (opens modal for reason).
     - For `APPROVED` exams: prominent "Publish Exam to Students" action with Step 5F invariant checks.
     - **Anti-Self-Approval UI Feedback (Owner Decision 1):** If current administrator is the author/submitter, approval button is disabled with amber badge and tooltip: *"You authored this examination. Strict separation of duties requires another administrator to review and approve."*
  3. `apps/web/src/app/dashboard/cbt/settings/page.tsx` (Created):
     - Dedicated administrative policy toggle card (`DIRECT_PUBLISH` vs `REQUIRE_APPROVAL`).
     - Real-time dirty tracking and save mutation (`PUT /api/v1/cbt/schools/:schoolId/policy`).
     - Policy transition safeguards callout documenting that changing policy does not alter or auto-publish existing drafts or approved exams.
  4. Navigation Integration:
     - `apps/web/src/app/dashboard/cbt/page.tsx`: quick navigation buttons to Approvals Queue and Policy Settings for administrators.
     - `apps/web/src/app/dashboard/page.tsx`: navigation banner and card links to CBT Approvals and CBT Settings for administrators.
- **Stage 4 Acceptance Gate: PASSED & VERIFIED**
  - **Live Browser Acceptance (9 / 9 Scenarios PASSED):**
    1. *Teacher CBT Studio & Editing Locks:* **PASS** — Draft created, 2 questions synced (10 pts), submitted to review (`PENDING_APPROVAL`), metadata edit & question sync strictly blocked with `409 Conflict`. Web `/dashboard/cbt/exams` served HTTP 200.
    2. *Administrative Approval Queue:* **PASS** — Queue retrieved (`GET /api/v1/cbt/exams/approval-queue?schoolId=...`), exam present with `canApprove=true`, `selfReviewBlocked=false`. Web `/dashboard/cbt/approvals` served HTTP 200.
    3. *Examination Inspection Drawer:* **PASS** — Detailed examination fetched (`GET /api/v1/cbt/exams/:id`), returned full question bank, answer keys, balanced point tally (10.0 / 10.0), and linked assessment component.
    4. *Self-Approval Restriction:* **PASS** — Admin-authored/submitted exam returned `selfReviewBlocked=true` and `canApprove=false` in queue. Approval attempt by author rejected with `403 Forbidden` (`CANNOT_SELF_APPROVE_EXAMINATION`).
    5. *Return-for-Correction & Min 5-Char Reason:* **PASS** — Reason < 5 chars rejected with `400 Bad Request`. Valid reason transitioned exam to `RETURNED_FOR_CORRECTION`, editing re-enabled for teacher, and resubmission returned status to `PENDING_APPROVAL`.
    6. *Approval & Separate Publication:* **PASS** — Independent Admin B approved exam (`APPROVED`); verified `publishedPayload` remained `null`; separate publish action transitioned exam to `PUBLISHED` and compiled snapshots.
    7. *School CBT Publishing Policy Settings:* **PASS** — Default resolved to `DIRECT_PUBLISH` (`isDefault: true`); teacher `PUT` blocked with `403 Forbidden`; admin `PUT` updated policy to `REQUIRE_APPROVAL` (HTTP 200). Web `/dashboard/cbt/settings` served HTTP 200.
    8. *Navigation from CBT Hub & Main Dashboard:* **PASS** — All 5 routes (`/dashboard`, `/dashboard/cbt`, `/dashboard/cbt/exams`, `/dashboard/cbt/approvals`, `/dashboard/cbt/settings`) served HTTP 200 OK.
    9. *Direct-Publish & Require-Approval Policy Behavior:* **PASS** — Under `DIRECT_PUBLISH`, teacher directly published exam; policy switch to `REQUIRE_APPROVAL` preserved existing published exam intact (`PUBLISHED`); transition safeguards verified.
  - **Automated Test Evidence (133 / 133 Tests Passed, 100%):**
    - `apps/web/test/cbt-stage4.frontend.test.mjs`: 9 / 9 passed (Exit code 0).
    - `apps/web/test/cbt-approval.frontend.test.mjs`: 6 / 6 passed (Exit code 0).
    - `apps/web/test/cbt-studio.frontend.test.mjs`: 6 / 6 passed (Exit code 0).
    - `apps/web/test/cbt-runner.frontend.test.mjs`: 6 / 6 passed (Exit code 0).
    - `apps/api/test/cbt-approval.e2e.test.js`: 12 / 12 passed (Exit code 0, target: `schoolos_v2_test`).
    - `apps/api/test/cbt-policy.e2e.test.js`: 26 / 26 passed (Exit code 0, target: `schoolos_v2_test`).
    - `apps/api/test/cbt-authoring.e2e.test.js`: 25 / 25 passed (Exit code 0, target: `schoolos_v2_test`).
    - `apps/api/test/cbt-attempt.e2e.test.js`: 43 / 43 passed (Exit code 0, target: `schoolos_v2_test`).
  - **Build & Compilation Verification:**
    - Web TypeScript check (`tsc --noEmit` on `@schoolos/web`): clean exit code 0.
    - Next.js production build (`pnpm --filter @schoolos/web build`): clean exit code 0 (18 / 18 routes statically compiled).
  - **Authorization Consistency Audit (DEF-AUTH-01 RESOLVED & VERIFIED):**
    - **Authoritative Role Decision:** Canonical SchoolOS v2 role model, database schema, and design contract inspection confirmed that CBT administrative authority is strictly limited to `SUPER_ADMIN` (platform), `TENANT_ADMIN` (tenant-wide), and `SCHOOL_ADMIN` (school-wide). `PRINCIPAL` is not an approved CBT administrative role.
    - **Frontend Correction:** Removed the unsupported assumption (`'PRINCIPAL'`, `'VICE_PRINCIPAL'`, and raw `'ADMIN'`) consistently across all 4 affected CBT pages:
      * `apps/web/src/app/dashboard/cbt/approvals/page.tsx`
      * `apps/web/src/app/dashboard/cbt/settings/page.tsx`
      * `apps/web/src/app/dashboard/cbt/exams/page.tsx`
      * `apps/web/src/app/dashboard/cbt/page.tsx`
    - **Authoritative Gating:** All CBT administrative views and controls now strictly check `user?.platformRole === 'SUPER_ADMIN' || roles.includes('SUPER_ADMIN') || roles.includes('TENANT_ADMIN') || roles.includes('SCHOOL_ADMIN')`. Users holding solely `PRINCIPAL`, `VICE_PRINCIPAL`, or `TEACHER` are denied administrative UI visibility and direct navigation access. Dual-role users holding both `PRINCIPAL` and `SCHOOL_ADMIN` are granted access via their authoritative `SCHOOL_ADMIN` assignment.
    - **Focused Automated Test Evidence:**
      * Backend E2E Suite (`apps/api/test/cbt-role-authorization.test.js`): 6 / 6 tests passed (100%). Verifies that `PRINCIPAL` and `TEACHER` users without administrative roles are strictly rejected with `403 Forbidden` (`ADMINISTRATIVE_AUTHORITY_REQUIRED` or `APPROVAL_REQUIRED_BY_POLICY`) across policy updates, approval queue reads, approvals, and returns, while `SCHOOL_ADMIN`, `TENANT_ADMIN`, and `SUPER_ADMIN` are permitted.
      * Frontend Suite (`apps/web/test/cbt-stage4.frontend.test.mjs`): 11 / 11 tests passed (100%). Verifies role decision logic and enforces zero occurrences of `PRINCIPAL` or `VICE_PRINCIPAL` in CBT frontend role gating.
      * Total passing tests expanded to 141 / 141 tests across 9 monorepo CBT test suites (112 backend tests across 5 suites, 29 frontend tests across 4 suites). Next.js production build (`next build`) compiled 18/18 routes with zero TypeScript errors.
  - **Database Safety Verification:**
    - `schoolos_v2_dev`: strictly frozen at 21 tables and 5 applied migrations.
    - `schoolos_v2_test`: verified at 46 tables and 15 applied migrations.
    - Backup preserved: `scratch/backups/schoolos_v2_test_pre_cleanup_2026-10-25T08-15-18-181Z.dump`.
  - **DEF-AUTH-01 Checkpoint Commit:** `9f8f65582f347eb108155e1c4ec8198f3b499e4b` on `main` (Stage 4 baseline `02ac357909c8704db9ef629f912d16ee3417f9bf`). Working tree clean. Zero git push performed (no remote configured).

---

### Stage 5: End-to-End Hardening, Multi-Tenant Audits & Acceptance Ledger

- **Stage 5 Technical Design Status:** Formally defined and sealed at [docs/STEP_5F_STAGE_5_HARDENING_DESIGN_CONTRACT.md](file:///c:/Users/gbemi/OneDrive/Desktop/schoolOS-v2/docs/STEP_5F_STAGE_5_HARDENING_DESIGN_CONTRACT.md). Implementation awaits explicit owner authorization.
- **Objective:** Validate system resilience across roles, tenant boundaries, race conditions, and complete manual browser acceptance.
- **Execution Checklist:**
  1. Full automated test suite execution:
     - Policy suite.
     - Lifecycle and approval suite.
     - Strict separation of duties (self-approval rejection across `SCHOOL_ADMIN`, `TENANT_ADMIN`, `SUPER_ADMIN`).
     - Separate approval vs publication verification.
     - Deadlock advisory verification (single admin author scenario).
     - Multi-tenant boundary penetration tests.
     - Existing Step 5F regression suites (authoring, attempt sitting, scoring, secrecy).
  2. Multi-tenant audit:
     - Verify tenant A admin cannot view or approve tenant B examinations.
  3. Manual Browser Acceptance Run:
     - Test direct publish flow.
     - Switch policy to `REQUIRE_APPROVAL`.
     - Test teacher submission, locked state, admin return with reason, teacher correction, resubmission, admin approval, and separate admin publication.
  4. Verification of database table counts and frozen `schoolos_v2_dev`.
- **Stage 5 Acceptance Gate:**
  - Owner manual browser acceptance confirmed.
  - Clean working tree with documentation and test ledger committed.

---

## 3. Risk Assessment & Mitigation Strategies

| Risk Identifier | Potential Failure Mode | Severity | Mitigation Strategy |
| :--- | :--- | :--- | :--- |
| **RISK-01** | Accidentally mutating frozen `schoolos_v2_dev` during Prisma migration. | **CRITICAL** | Strict fail-closed pre-flight script asserting `current_database() === 'schoolos_v2_test'`. Explicit `$env:DATABASE_URL` injection on every command. |
| **RISK-02** | Breaking existing Step 5F browser testing flows for schools already configured. | **HIGH** | Default policy resolves to `DIRECT_PUBLISH` for any school missing a configuration record. Existing Step 5F test scripts continue running unmodified. |
| **RISK-03** | Administrator attempts to approve an exam they authored to bypass review. | **HIGH** | Backend strictly compares authenticated caller identity against both `authorId` (resolved via `StaffProfile.userId`) and `submittedBy`, returning `403 Forbidden` (`CANNOT_SELF_APPROVE_EXAMINATION`). |
| **RISK-04** | Examination invariants change between administrative approval and publication. | **HIGH** | Publication endpoint re-runs the entire 8-step server-authoritative validation suite immediately before snapshot compilation. |
| **RISK-05** | Race condition: Teacher modifies questions while administrator is reviewing/approving. | **HIGH** | Exam status switches to `PENDING_APPROVAL` atomically upon submission, which strictly forbids question edits. Optimistic locking on `version` detects any concurrent mutation. |

---

## 4. Explicit Out-of-Scope Boundaries

The following areas are **strictly excluded** from this implementation plan:
1. **Step 5G CBT-to-Gradebook Integration:** No score compilation into `AssessmentScore`, no report card updates, and no Gradebook provenance logic.
2. **Student Test Runner Alterations:** The test runner (`/cbt/runner/[attemptId]`) and countdown timer engine remain completely unchanged.
3. **Subjective Question Engine:** Subjective essay grading remains out of scope; only objective questions are supported.
4. **Third-Party Email / SMS Notifications:** Alert banners and status queues are handled within the core application; external notifications are deferred.
5. **Student-Facing CBT Direct-Browser Access & Examination Credential Distribution:** Deferred to a future, separately scoped phase. The standard Student Portal must not provide a direct exam launch link.


---

## 5. Architectural Decision: Student-Facing CBT Direct-Browser Access & Identity Verification (Deferred Phase)

- **Access Channel:** Students access CBT examinations through a dedicated SchoolOS v2 CBT URL opened directly in a browser.
- **Credential Distribution:** The school distributes the examination URL and examination-specific username/password to students when the examination is due.
- **Decoupled Student Portal:** The normal Student Portal dashboard must not display the CBT examination launch link as the standard examination entry point.
- **Identity Resolution & De-duplication:** Examination-specific credentials must resolve authoritatively to the student's existing SchoolOS student record (`StudentProfile`). No duplicate student identities are created.
- **Authoritative Backend Governance:** The backend remains strictly authoritative for student identity association, school/tenant isolation, examination eligibility, class cohort matching, schedule windows, attempt limits, objective grading, and result recording.
- **Credential Separation:** Examination-specific credentials must not be the same as ordinary Student Portal credentials.
- **Invigilator & Physical Verification:** Credentials alone do not prove who is physically taking the examination. The architecture requires configurable school-level identity verification, including invigilator verification for supervised/formal examinations.
- **Academic Profile Integration:** Results remain permanently associated with the student's existing academic profile and Gradebook records.
- **Implementation Status:** Formally documented as an architectural invariant during Step 5F, and subsequently implemented in the separate CBT Direct Browser Access phase on `schoolos_v2_staging` (migration `20261202100000_cbt_direct_access_and_invigilator_verification`, `/cbt/access`, `CBTExamCredential`, `CBTAttemptVerification`, and `CBT_CANDIDATE` token isolation) — **Pending Owner Browser E2E Acceptance**.
