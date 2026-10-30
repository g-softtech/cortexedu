# SchoolOS v2 — CBT Publishing Permissions & Approval Workflow — Staged Implementation Plan

> **DOCUMENT STATUS:** **STAGED IMPLEMENTATION PLAN (READINESS REVIEW COMPLETE — PENDING OWNER APPROVAL)**  
> **Authoritative Design Contract:** [`docs/STEP_5F_CBT_PUBLISHING_APPROVAL_DESIGN.md`](file:///c:/Users/gbemi/OneDrive/Desktop/schoolOS-v2/docs/STEP_5F_CBT_PUBLISHING_APPROVAL_DESIGN.md)  
> **Preceding Baseline:** Branch `main` at commit [`82999df`](file:///c:/Users/gbemi/OneDrive/Desktop/schoolOS-v2)  
> **Target Database:** `schoolos_v2_test` (44 tables verified; 14 applied migrations; `schoolos_v2_dev` strictly frozen at 21 tables)  
> **Scope Boundary:** Planning and execution methodology only. **Zero application code, schema alterations, migrations, database writes, or runtime behavior modifications are authorized by this document.**

---

## 1. Execution Philosophy & Phased Milestones

To implement the CBT Publishing Permissions & Approval Workflow without risking the accepted Step 5F baseline or corrupting test database integrity, work is structured into **5 sequential, reviewable stages**:

```mermaid
flowchart LR
    S1["Stage 1: Additive Schema & DB Migration"] --> S2["Stage 2: Backend Policy & Admin Config"]
    S2 --> S3["Stage 3: Examination Lifecycle & Approval Engine"]
    S3 --> S4["Stage 4: Frontend Studio, Queue & Settings UI"]
    S4 --> S5["Stage 5: End-to-End Hardening & Acceptance"]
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
     - Add enum `CBTAuditAction` and model `CBTAuditLog` (`acd_cbt_audit_logs`).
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
  - Total table count in `schoolos_v2_test` increases cleanly from 44 to 46.
  - Frozen `schoolos_v2_dev` remains untouched at exactly 21 tables.
  - All existing Step 5F automated tests pass without modification.

---

### Stage 2: Backend Policy & Administrative Configuration Tier

- **Objective:** Provide secure, multi-tenant administrative endpoints to configure and query the school's CBT publishing policy.
- **Files to Modify / Create:**
  1. `apps/api/src/modules/cbt/dto/cbt-policy.dto.ts` (New):
     - `UpdateCBTPolicyDto`: validates `policy: CBTPublishingPolicy`.
     - `CBTPolicyResponseDto`.
  2. `apps/api/src/modules/cbt/services/cbt-config.service.ts` (New):
     - `getSchoolPolicy(userId, schoolId)`: Resolves active policy; defaults dynamically to `DIRECT_PUBLISH` if no record exists.
     - `updateSchoolPolicy(userId, schoolId, dto)`: Gated strictly to `SUPER_ADMIN`, `TENANT_ADMIN`, and `SCHOOL_ADMIN`. Emits `CBTAuditLog`.
  3. `apps/api/src/modules/cbt/controllers/cbt-config.controller.ts` (New):
     - `GET /api/v1/cbt/schools/:schoolId/policy` (Read access for all school staff).
     - `PUT /api/v1/cbt/schools/:schoolId/policy` (Restricted to school administrators).
  4. Unit / Integration Tests:
     - `apps/api/test/cbt-policy.service.spec.ts`.
- **Stage 2 Acceptance Gate:**
  - Administrative users can toggle between `DIRECT_PUBLISH` and `REQUIRE_APPROVAL`.
  - Teachers receive `403 Forbidden` (`ADMINISTRATIVE_AUTHORITY_REQUIRED`) on `PUT`.
  - Audit log is created upon policy update with actor, previous policy, new policy, and timestamp.

---

### Stage 3: Examination Lifecycle & Approval Gating Engine

- **Objective:** Enforce the complete approval lifecycle, locking submitted exams, managing admin reviews, and gating direct publication based on active school policy.
- **Files to Modify / Create:**
  1. `apps/api/src/modules/cbt/dto/workflow-actions.dto.ts` (New):
     - `SubmitExamDto`, `ApproveExamDto`, `ReturnExamDto` (validates mandatory `reason`).
  2. `apps/api/src/modules/cbt/services/cbt-approval.service.ts` (New):
     - `submitForApproval(userId, schoolId, examId)`:
       - Checks policy is `REQUIRE_APPROVAL`.
       - Re-verifies author holds active primary teacher assignment.
       - Runs pre-submission validations (question count $\ge 1$, points balanced, component linked).
       - Transitions exam status to `PENDING_APPROVAL` with version CAS check.
       - Logs audit event.
     - `getApprovalQueue(userId, schoolId, query)`:
       - Restricted to admins.
       - Returns pending exams enriched with cohort, question count, and marks.
     - `approveExam(userId, schoolId, examId, dto)`:
       - Restricted to admins.
       - Runs full 8-step publication validations.
       - If `publishImmediately: true` (default), compiles snapshots and marks `PUBLISHED`. If false, marks `APPROVED`.
       - Logs audit event.
     - `returnExamForCorrection(userId, schoolId, examId, dto)`:
       - Restricted to admins.
       - Validates non-empty `reason`.
       - Transitions status to `RETURNED_FOR_CORRECTION` and unlocks exam for teacher editing.
       - Logs audit event.
  3. `apps/api/src/modules/cbt/services/cbt-publication.service.ts`:
     - Update `publishExam`: Check school policy. If `REQUIRE_APPROVAL` and caller is not an administrator, throw `403 Forbidden` (`APPROVAL_REQUIRED_BY_POLICY`).
  4. `apps/api/src/modules/cbt/services/cbt-exam.service.ts`:
     - Update `updateDraftExam`: Block edits if status is `PENDING_APPROVAL` (`409 Conflict: CANNOT_EDIT_SUBMITTED_EXAM`). Allow edits if status is `DRAFT` or `RETURNED_FOR_CORRECTION`.
  5. `apps/api/src/modules/cbt/controllers/cbt-exam.controller.ts`:
     - Mount endpoints: `/submit`, `/approve`, `/return`, `/approval-queue`.
- **Stage 3 Acceptance Gate:**
  - Automated tests verify both `DIRECT_PUBLISH` and `REQUIRE_APPROVAL` paths.
  - Teacher cannot directly publish when policy is `REQUIRE_APPROVAL`.
  - Admin return requires non-empty reason.
  - Concurrency test proves atomic locking and version increments.

---

### Stage 4: Frontend UI Extensions (Teacher Studio, Queue & Settings)

- **Objective:** Extend Teacher CBT Exam Studio and provide dedicated administrative approval and policy management interfaces.
- **Files to Modify / Create:**
  1. `apps/web/src/app/dashboard/cbt/exams/page.tsx`:
     - Fetch active school policy upon load.
     - Adapt action button: "Publish Exam" vs "Submit for Approval".
     - Display status badges (`PENDING_APPROVAL`, `RETURNED_FOR_CORRECTION`).
     - Render locked banner for submitted exams.
     - Render red alert banner with administrator return reason for returned exams.
  2. `apps/web/src/app/dashboard/cbt/approvals/page.tsx` (New):
     - Administrative review queue following `/dashboard/gradebook-workflow` styling.
     - Inspection drawer showing exam questions, options, point balance, and linked component.
     - Action buttons: "Approve & Publish", "Return for Correction" (with modal prompt for reason).
  3. `apps/web/src/app/dashboard/cbt/settings/page.tsx` (New):
     - Administrative policy toggle card (`DIRECT_PUBLISH` vs `REQUIRE_APPROVAL`).
  4. Navigation Integration:
     - Update `apps/web/src/app/dashboard/page.tsx` to surface CBT Approvals and CBT Settings for administrators.
- **Stage 4 Acceptance Gate:**
  - Teacher sees responsive, real-time UI state transitions.
  - Admin can inspect, approve, and return examinations seamlessly in the browser.
  - Complete dark and light theme visual harmony adhering to navy/gold/teal tokens.

---

### Stage 5: End-to-End Hardening, Multi-Tenant Audits & Acceptance Ledger

- **Objective:** Validate system resilience across roles, tenant boundaries, race conditions, and complete manual browser acceptance.
- **Execution Checklist:**
  1. Full automated test suite execution:
     - Policy suite.
     - Lifecycle and approval suite.
     - Multi-tenant boundary penetration tests.
     - Existing Step 5F regression suites (authoring, attempt sitting, scoring, secrecy).
  2. Multi-tenant audit:
     - Verify tenant A admin cannot view or approve tenant B examinations.
  3. Manual Browser Acceptance Run:
     - Test direct publish flow.
     - Switch policy to `REQUIRE_APPROVAL`.
     - Test teacher submission, locked state, admin return with reason, teacher correction, resubmission, and admin approval & publication.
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
| **RISK-03** | Race condition: Teacher modifies questions while administrator is reviewing/approving. | **HIGH** | Exam status switches to `PENDING_APPROVAL` atomically upon submission, which strictly forbids question edits. Optimistic locking on `version` detects any concurrent mutation. |
| **RISK-04** | Administrator approves an examination that lacks an assessment component or has unbalanced points. | **HIGH** | Approval handler re-runs the full 8-step server-authoritative publication validation suite before committing the approval. |
| **RISK-05** | Unauthorized teacher modifies school policy via raw API calls. | **HIGH** | Policy update endpoint enforced at the service level using `authorizeAdminAccess`, denying non-admin callers regardless of client payload. |

---

## 4. Explicit Out-of-Scope Boundaries

The following areas are **strictly excluded** from this implementation plan:
1. **Step 5G CBT-to-Gradebook Integration:** No score compilation into `AssessmentScore`, no report card updates, and no Gradebook provenance logic.
2. **Student Test Runner Alterations:** The test runner (`/cbt/runner/[attemptId]`) and countdown timer engine remain completely unchanged.
3. **Subjective Question Engine:** Subjective essay grading remains out of scope; only objective questions are supported.
4. **Third-Party Email / SMS Notifications:** Alert banners and status queues are handled within the core application; external notifications are deferred.
