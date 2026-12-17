# SchoolOS v2 — Step 5E: Gradebook & Academic Results — Staged Implementation Plan

> **DOCUMENT STATUS:** **STAGED IMPLEMENTATION PLAN (AWAITING OWNER IMPLEMENTATION AUTHORIZATION GATE)**  
> **Preceding Baseline:** Branch `main` at commit [`9f9b0cf`](file:///c:/Users/gbemi/OneDrive/Desktop/schoolOS-v2) (`fix(web): apply role, subject, and class filters to teacher assignments list view`)  
> **Preserved Recovery Branch:** `recovery/step-5d4-work` at commit [`9dfadbc`](file:///c:/Users/gbemi/OneDrive/Desktop/schoolOS-v2) (isolated, untouched)  
> **Authoritative Design Contract:** [`docs/STEP_5E_FINAL_DESIGN_CONTRACT.md`](file:///c:/Users/gbemi/OneDrive/Desktop/schoolOS-v2/docs/STEP_5E_FINAL_DESIGN_CONTRACT.md)  
> **Master Execution Plan:** [`CURRENT_MASTER_EXECUTION_PLAN.md`](file:///c:/Users/gbemi/OneDrive/Desktop/schoolOS-v2/CURRENT_MASTER_EXECUTION_PLAN.md)  
> **Scope Boundary:** This document provides the engineering roadmap and phased acceptance gates for Step 5E. **Implementation remains strictly blocked pending explicit owner authorization.**

---

## 1. Preflight Analysis & Architectural Mapping

### 1.1 Existing v2 Entities Reused
Step 5E directly leverages established, verified models from Steps 1 through 5D.3 without reinventing core domain structures:

| Existing v2 Model | Step Introduced | Role in Step 5E Gradebook Architecture |
| :--- | :---: | :--- |
| `Tenant` | Step 2 | Multi-tenant root isolation across all assessment configurations and results. |
| `School` | Step 2 | Institutional scope for grading scales, assessment types, and cohort rankings. |
| `Campus` | Step 3 Hierarchy | Station context for class arms and staff allocations; physical isolation anchor. |
| `AcademicYear` | Step 4 | Academic session binding for grading configurations, components, and submissions. |
| `AcademicTerm` | Step 4 | Termly evaluation boundary (e.g., Term 1, Term 2, Term 3). |
| `Class` | Step 4 | Grade-level cohort (e.g., SS1) providing the school-wide benchmark for Class Rank. |
| `ClassArm` | Step 4 | Campus-stationed arm cohort (e.g., SS1-Gold) providing the population for Arm Rank. |
| `Student` | Step 5A | Official student identity and numbering (`studentNumber`, names, gender, photo). |
| `Guardian` / `StudentGuardian` | Step 5A | Parent portal authorization gating; verifies parent-child link for result access. |
| `StudentEnrollment` | Step 5B | Authoritative roster of active students (`status = 'ACTIVE'`) eligible for grading. |
| `StaffProfile` | Step 5C | Teacher profile identity; records `submittedBy` in gradebook submissions. |
| `StaffCampusAllocation`| Step 5C | Validates teacher's primary or secondary campus eligibility against arm campus. |
| `Subject` | Step 5D.1 | School-wide normalized subject catalog entity for score entry and result sheets. |
| `TeacherSubjectAssignment`| Step 5D.2 | Server-side authorization authority; checks teaching role (`PRIMARY`, `CO_TEACHER`, `ASSISTANT`). |
| `ClassSubjectOffering` | Step 5D.3 | Verifies formal curriculum demand and active subject offering for that class/arm. |

### 1.2 Proposed New Entities
Step 5E introduces ten genuinely new models under the Academics domain (`acd_` table prefix):

```mermaid
erDiagram
    Tenant ||--o{ GradingScale : configures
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
```

1. **`GradingScale` (`acd_grading_scales`):** Named grading framework (e.g., "WAEC Standard Secondary", "Early Years 4-Point").
2. **`GradeBoundary` (`acd_grade_boundaries`):** Mathematical score intervals with letter grades, grade points, and remarks.
3. **`AcademicGradingConfig` (`acd_academic_grading_configs`):** Binds a default grading scale to a specific `(schoolId, academicYearId, termId)`.
4. **`AssessmentType` (`acd_assessment_types`):** Assessment categories (e.g., CA1, CA2, Terminal Exam, Practical).
5. **`AssessmentComponent` (`acd_assessment_components`):** Weighted components per class/arm/subject (e.g., CA1 15%, CA2 15%, Exam 70%).
6. **`AssessmentScore` (`acd_assessment_scores`):** Student component marks, raw score, max score, `isAbsent`, `isExempt`, and provenance.
7. **`SubjectResult` (`acd_subject_results`):** Final aggregated subject score, letter grade, remark, arm rank, class rank, and completion status.
8. **`GradebookSubmission` (`acd_gradebook_submissions`):** Workflow lifecycle tracker (`DRAFT` $\rightarrow$ `SUBMITTED` $\rightarrow$ `APPROVED` $\rightarrow$ `PUBLISHED` / `REJECTED` / `REOPEN`).
9. **`ScoreAuditLog` (`acd_score_audit_logs`):** Append-only audit record of every score mutation, absent toggle, or exemption change.
10. **`WorkflowAuditLog` (`acd_workflow_audit_logs`):** Append-only audit record of gradebook state transitions with reviewer reasons.

### 1.3 Relational, Precision & Audit Constraints
* **Composite Foreign Keys & Multi-Tenant Scoping:** All new models enforce `tenantId` and `schoolId` scoping with composite foreign keys matching v2 conventions (`@@unique([tenantId, schoolId, id])`).
* **PostgreSQL Decimal Precision:**
  * Component weights: `Decimal(5, 2)` (e.g. `15.00` for 15.00%).
  * Component maxScore: `Decimal(5, 2)` (e.g. `20.00` or `100.00`).
  * Student scores: `Decimal(5, 2)` (supports fractional marks, e.g. `14.50`).
  * Final aggregated scores: `Decimal(5, 2)` with half-up rounding (`Decimal.ROUND_HALF_UP`).
  * Grade points: `Decimal(4, 2)` (e.g. `4.00`, `3.50`).
* **Database Check Constraints:**
  * `CHECK (min_score < max_score)` and `CHECK (min_score >= 0.00 AND max_score <= 100.00)` on `acd_grade_boundaries`.
  * `CHECK (weight > 0.00 AND weight <= 100.00)` on `acd_assessment_components`.
  * `CHECK NOT (is_absent AND is_exempt)` on `acd_assessment_scores`.
  * `CHECK (score >= 0.00 AND score <= max_score)` when `score IS NOT NULL`.
* **Deletion Behaviors:**
  * `onDelete: Restrict` for all links to `AcademicYear`, `AcademicTerm`, `Class`, `ClassArm`, `Subject`, and `StudentEnrollment` to prevent accidental cascading destruction of academic history.
  * `onDelete: Cascade` strictly scoped from parent to child within the evaluation domain (e.g. `GradingScale` $\rightarrow$ `GradeBoundary`, `SubjectResult` $\rightarrow$ `AssessmentScore`).
  * Prohibit physical deletion of historical gradebook records.
* **Audit Retention:** Append-only audit tables (`ScoreAuditLog` and `WorkflowAuditLog`) retain actor user ID, previous and new values, timestamps, and mandatory reason strings for rejections and reopenings.

---

## 2. Forensic Migration Preflight & First-Principles Safety Assessment

### 2.1 Verified Facts & Live Database Object Inventory
Read-only forensic inspection across the filesystem, Git recovery history, and live PostgreSQL catalogs establishes:

```
+--------------------------------------------------------------------------------------------------------------------------------+
| FORENSIC MIGRATION & SCHEMA OBJECT AUDIT                                                                                       |
+--------------------+-------------------------+-------------------------+-------------------------------------------------------+
| Source             | Migration Count         | Physical Table Count    | Schema Objects & Drift State                          |
+--------------------+-------------------------+-------------------------+-------------------------------------------------------+
| Filesystem (Disk)  | 12 migration folders    | N/A (code repository)   | Baseline migrations 1 through 12 present on disk      |
| schema.prisma      | N/A (datamodel)         | 28 application models   | Canonical schema defines exactly 28 models/tables     |
| schoolos_v2_dev    | 5 migration records     | 21 physical tables      | Baseline matching migrations 1-5 (20 models + meta)   |
| schoolos_v2_test   | 14 migration records    | 34 physical tables      | 28 schema tables + 1 meta + 5 timetable tables        |
+--------------------+-------------------------+-------------------------+-------------------------------------------------------+
```

1. **Filesystem Migration Folders (`packages/database/prisma/migrations`):** Exactly **12** migration directories exist on disk:
   * `20261013084102_init`
   * `20261014003000_add_campus_hierarchy`
   * `20261014020000_add_academic_structure`
   * `20261014040000_add_student_guardian_domain`
   * `20261015060000_add_student_enrollments`
   * `20261017122307_add_staff_profiles_and_allocations`
   * `20261017133000_correct_staff_enums_and_tenant_retention`
   * `20261019090000_add_departments_and_staff_metadata`
   * `20261020130000_add_subjects_and_curriculum_catalog`
   * `20261020160000_add_teacher_subject_assignments`
   * `20261021170000_add_class_subject_offerings`
   * `20261024010000_add_department_dual_scope`
2. **`schoolos_v2_dev` Records & Schema:** Exactly **5** applied migrations. Physical table count in `public` schema is **21 tables** (20 application tables created by migrations 1 through 5, plus `_prisma_migrations`). Migrations 6 through 12 have not been applied to dev, preserving dev as the stable local development baseline per Part V protocol.
3. **`schoolos_v2_test` Records & Physical Schema Breakdown:**
   * Contains **14 records** in `_prisma_migrations` (12 active migrations matching disk + 2 historical records for `20261022220000_add_timetable_allocation_grid`: Record 12 rolled back, Record 13 finished).
   * Contains **34 physical tables** in `public` schema:
     - Exactly **28 application tables** matching all 28 models defined in `packages/database/prisma/schema.prisma`.
     - Exactly **1 migration tracking table** (`_prisma_migrations`).
     - Exactly **5 orphaned Timetable tables**: `bell_schedules`, `classroom_venues`, `timetable_entries`, `timetable_period_slots`, `timetable_schedules`.
   * **Surviving Timetable Database Objects (100% Accounted For by Recovery Branch):**
     - 5 Tables with 28 indexes and 21 foreign key constraints.
     - 7 Stored functions / procedures: `check_timetable_cohort_mutual_exclusion`, `check_timetable_scope_mutual_exclusion`, `trg_fn_enforce_schedule_initial_draft`, `trg_fn_enforce_schedule_status_lifecycle`, `trg_fn_prevent_published_schedule_delete`, `sp_publish_timetable_schedule`, `sp_archive_timetable_schedule`.
     - 10 Triggers across `timetable_entries` and `timetable_schedules`.
     - 3 PostgreSQL enums: `TimetableScheduleStatus`, `VenueStatus`, `VenueType`.
   * **Test Data Contents & Usage Audit:**
     - `schoolos_v2_test` contains 13 tenant rows, 16 school rows, 51 user rows, 9 student rows, 99 staff rows, and 7 timetable schedules.
     - **Empirical Disposability Finding:** 100% of the rows in `schoolos_v2_test` are transient test fixtures generated by previous automated test runs (`packages/database/test/*.test.js`), containing generated test slugs and timestamps (`tt-tenant-1792728754439`, `eligible.48703@schoolos.test`).
     - Zero customer data, zero production data, and zero manual seed data exist in `schoolos_v2_test`.
     - All 9 test suites in `packages/database/test/` create their required fixtures using `upsert` or dynamic creation. When executed against a clean, empty schema, the test battery automatically self-seeds all required fixtures.

### 2.2 First-Principles Evaluation of Migration Questions

#### 1. Does the missing migration directory represent only obsolete metadata, or might the test database still contain physical schema objects?
**Verified Finding:** It represents **real physical database objects**, not merely obsolete metadata. As proven by live inspection, `schoolos_v2_test` contains 5 physical timetable tables, 7 stored functions/procedures, 10 triggers, 28 indexes, 21 foreign key constraints, and 3 PostgreSQL enums created by that migration.

#### 2. Can the historical timetable migration's original SQL and complete effects be established without modifying Git history?
**Verified Finding:** **Yes, 100%.** Surviving Git history on the preserved recovery branch `recovery/step-5d4-work` contains the exact file `packages/database/prisma/migrations/20261022220000_add_timetable_allocation_grid/migration.sql`. Read-only inspection reveals that every single surviving timetable object in `schoolos_v2_test` is 100% accounted for by this SQL file.

#### 3. What does Prisma actually compare when checking migration history, and which command outputs establish consistency versus schema drift?
* **`prisma migrate status` (Metadata Check Only):** Only verifies the 1:1 correspondence between folders on disk and rows in `_prisma_migrations`. It asserts checksums, start/finish timestamps, and rollbacks. **It does NOT compare PostgreSQL tables against `schema.prisma`.** Therefore, an output of "12 applied migrations" from `prisma migrate status` establishes metadata consistency only, NOT zero schema drift.
* **`prisma db diff` / `prisma migrate dev` (Physical Schema Drift Check):** Compares physical PostgreSQL database catalogs against `schema.prisma`. If physical tables (e.g. `timetable_schedules`) exist in PostgreSQL that are absent from `schema.prisma`, `prisma migrate dev` detects unmanaged schema objects and reports schema drift.

#### 4. Is deleting the two migration records safe if timetable schema changes remain in the test database?
**Verified Finding:** **No, it is NOT safe.** Deleting only the two rows from `_prisma_migrations` leaves orphaned physical tables, triggers, and enums in PostgreSQL. When `prisma migrate dev` is subsequently run to apply Step 5E models, Prisma detects the orphaned tables as unmanaged drift and prompts for a destructive database reset. Furthermore, if timetable work is re-introduced in Step 5I, re-running the timetable migration would fail with `relation "timetable_schedules" already exists`.

#### 5. Evaluation of Reconciliation Options
* **Option A (Restoring historical migration folder to `main`):** **REJECTED.** Timetable code was rolled back from `main` to `ba29335`. Restoring the timetable migration folder to `main` would introduce migration files for models that do not exist in `main`'s `schema.prisma`, creating permanent schema-to-migration divergence on `main`.
* **Option B (Surgical Reverse DDL Drop + Metadata Deletion):** **VIABLE BUT ERROR-PRONE.** Executes custom `DROP TABLE ... CASCADE`, `DROP FUNCTION ... CASCADE`, and `DROP TYPE ...` scripts, followed by deleting the 2 migration rows. High risk of human error or leaving orphaned constraints and sequences, and does not restore a pristine migration history sequence.
* **Option C (Safety-Archived Clean Rebuild from 12 Authoritative Disk Migrations — RECOMMENDED):**
  1. Take a full pre-cleanup logical backup (`pg_dump`) of `schoolos_v2_test` to scratch storage.
  2. Drop and recreate `schoolos_v2_test` and apply the 12 clean migrations from disk (`prisma migrate deploy`).
  3. Guarantees:
     - Exactly 12 migration records matching disk in exact order.
     - Exactly 28 application tables matching the 28 models in `schema.prisma` (+ 1 `_prisma_migrations` = 29 tables).
     - Complete elimination of all 13 orphaned timetable objects.
     - Genuine zero drift between schema, migrations, and database.
  4. Run the existing 9 database test suites to verify business constraints and self-seed required fixtures.

#### 6. Could a proposed repair cause migrations to re-execute, fail, or silently leave objects behind?
* Metadata-only deletion silently leaves 13 schema objects behind.
* Running migrations without dropping existing timetable objects causes `CREATE TABLE` collision failures.
* Option C (safety-archived clean rebuild) completely eliminates both failure modes.

#### 7. Exact Preconditions, Safeguards, Verification Commands & Abort Conditions
* **Preconditions:** Explicit owner authorization to execute Stage 1; verified database identity = `schoolos_v2_test`.
* **Safeguards:**
  - Execute pre-cleanup backup: `pg_dump -h localhost -p 5432 -U schoolos -d schoolos_v2_test -F c -f "scratch/pre_cleanup_test_backup.dump"`.
  - Verify port = 5432 and user = `schoolos`.
  - Run `SELECT current_database();` before any DDL. Confirm `schoolos_v2_dev` is completely unreferenced and untouched.
* **Verification Commands:**
  ```sql
  SELECT current_database(); -- Must return 'schoolos_v2_test'
  SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public'; -- Must equal 29 (28 models + _prisma_migrations)
  SELECT count(*) FROM _prisma_migrations; -- Must equal 12
  SELECT count(*) FROM pg_proc WHERE proname LIKE '%timetable%'; -- Must equal 0
  SELECT count(*) FROM pg_type WHERE typname IN ('TimetableScheduleStatus', 'VenueStatus', 'VenueType'); -- Must equal 0
  ```
  Followed by `npx prisma migrate status` reporting 12 applied migrations, and `npx prisma db diff --from-schema-datamodel prisma/schema.prisma --to-url "$DATABASE_URL" --exit-code` exiting with 0.
* **Abort Conditions:** If `current_database() != 'schoolos_v2_test'`, abort immediately. If any table drops fail due to active locks, abort.

#### 8. Target Database Verification & Dev/Legacy Isolation
* Local development database `schoolos_v2_dev` has 5 migrations, 21 tables (20 models + meta), and remains strictly unreferenced.
* Legacy database (port 3000) runs under separate credentials and ports and is completely isolated.
* Test helper (`packages/database/test/test-helper.js`) enforces target verification at runtime:
  `verifyLiveTargetConnection(prisma, 'schoolos_v2_test')`.

#### 9. Minimum Safe Remediation Path
The minimum safe remediation is Option C: take a pre-cleanup safety backup, execute a clean rebuild of disposable database `schoolos_v2_test` from the 12 authoritative migrations on disk (`prisma migrate deploy`), verify the 28 application tables and zero drift, and run the 9 database test suites to self-seed fixtures.

#### 10. Status of Blocker
**The orphaned timetable artifacts on `schoolos_v2_test` constitute a hard prerequisite gate for implementation.** However, it is fully understood, diagnosed, and documented. It will be executed cleanly in Stage 1 only after explicit owner authorization.

---

---

## 3. Results of Final Design Integrity Checks

### 3.1 Check C1: Ranking Policy Consistency
* **Arm Rank:** Campus-contained (`ClassArm.campusId`). Ranks students within their immediate classroom cohort.
* **Class Rank:** School-wide across all eligible arms of that `Class` within the `School`.
* **Consistency Assessment:** Fully consistent. `Class` (e.g. SS1) defines uniform academic curriculum demand and grading scales across the school. In multi-campus institutions, standard academic reporting benchmarks students across all arms of that grade level in the school. Campus isolation is preserved because comparisons never cross schools or tenants, and campus station is explicitly displayed on result cards.
* **Differing Subject Combinations:** Senior secondary students taking 8 vs 9 subjects are fairly evaluated by computing cumulative rank on **Cumulative Weighted Percentage Average** across completed subjects ($\frac{\sum \text{TotalScore}_s}{N_{\text{completed}}}$).
* **Incomplete Results:** Any student with unresolved component marks (`isIncomplete = true`) receives `armRank = null` and `classRank = null`.
* **Visibility Guard:** Rankings are calculated and displayed **strictly upon Gradebook publication** (`status = 'PUBLISHED'`); draft, submitted, and rejected sheets have null ranks.

### 3.2 Check C2: Grade-Boundary Mathematics Verification
* **Interval Coverage:** Stated boundaries form an exact mathematical partition of $[0.00, 100.00]$:
  $$\bigcup_{k=0}^{n-1} I_k = [0.00, 100.00] \quad \text{and} \quad I_j \cap I_k = \emptyset \quad (\forall j \neq k)$$
* **Top Boundary:** Closed interval $[minScore_0, 100.00]$.
* **Intermediate & Lower Boundaries:** Half-open intervals $[minScore_k, maxScore_k)$ (inclusive min, exclusive max).
* **Contiguity:** $minScore_i = maxScore_{i+1}$ for all adjacent pairs.
* **Gap & Overlap Detection:**
  * Overlap: $minScore_i < maxScore_{i+1}$ (rejected with `BOUNDARY_OVERLAP_DETECTED`).
  * Gap: $minScore_i > maxScore_{i+1}$ (rejected with `BOUNDARY_GAP_DETECTED`).
* **Exact Boundary Assignment:** A score on threshold $T = minScore_k$ belongs to boundary $k$ (e.g. $75.00$ matches A1 $[75.00, 100.00]$, $74.99$ matches B2 $[70.00, 75.00)$).
* **Precision:** Floating-point safe arithmetic using PostgreSQL `Decimal(5, 2)` and `Decimal.js` with half-up rounding.

### 3.3 Check C3: Absence vs. Exemption & Completeness Verification
* **Mathematical Formula:** Verified consistent with configurable weights:
  $$\text{TotalScore} = \frac{\sum_{j \in C_{\text{eval}}} \left( \frac{\text{score}_j}{\text{maxScore}_j} \times \text{weight}_j \right)}{\sum_{j \in C_{\text{eval}}} \text{weight}_j} \times 100$$
  Where $C_{\text{eval}} = C_{\text{scored}} \cup C_{\text{absent}}$, and for $j \in C_{\text{absent}}$, $\text{score}_j = 0.00$.
* **Critical Completeness Separation:** An absent component receives $0.00$ marks, but **evaluation completeness is strictly separate from numeric score**. If other components are unrecorded, the student is flagged `isIncomplete = true` and gradebook submission is blocked. A zero score from absence cannot mark a student as having completed all assessments.
* **All Components Exempt:** Division by zero is avoided; engine assigns `totalScore = null`, `letterGrade = 'EXM'`, `remark = 'Fully Exempt'`, and omits the subject from cumulative term averages.
* **Mutual Exclusion & Concurrency:** `!(isAbsent && isExempt)` enforced at schema and API layers. Concurrency protected via `expectedVersion` and row locks.

---

## 4. Ten-Stage Implementation Roadmap

The implementation of Step 5E is partitioned into ten sequential, reviewable stages. Each stage defines explicit scope, existing and new files, database migration considerations, authorization requirements, automated test cases (with concrete negative assertions), manual criteria, definition of done, documentation updates, and Git checkpoints:

```mermaid
flowchart TD
    S1[Stage 1: Test DB Migration History Remediation] --> S2[Stage 2: Schema & Database Integrity]
    S2 --> S3[Stage 3: Gradebook Configuration & Validation]
    S3 --> S4[Stage 4: Teacher Score Entry & Concurrency Controls]
    S4 --> S5[Stage 5: Calculation Engine & Audit Trail]
    S5 --> S6[Stage 6: Submission, Review & Publication Workflow]
    S6 --> S7[Stage 7: Stakeholder Results & Printable Report Card]
    S7 --> S8[Stage 8: Automated Regression & Security Test Suite]
    S8 --> S9[Stage 9: Manual Browser Acceptance & UI Review]
    S9 --> S10[Stage 10: Documentation & Final Checkpoint]
```

---

### Stage 1: Migration-History Remediation (Test DB Preflight Gate) — COMPLETED & VERIFIED (25 October 2026)
* **Objective & Explicit Scope:** Reconcile migration metadata and physical schema on `schoolos_v2_test` only. Safely resolve the two historical timetable migration records (`20261022220000_add_timetable_allocation_grid`) and eliminate the 13 orphaned physical schema objects (5 timetable tables, 7 stored functions/procedures, 10 triggers, and 3 enums) identified during forensic inspection. Execute a pre-cleanup backup followed by a clean rebuild of `schoolos_v2_test` from the 12 authoritative disk migrations so that Prisma CLI operates with genuine zero drift.
* **Existing Files to Inspect:** `packages/database/prisma/migrations/` (12 migration folders), `packages/database/test/test-helper.js` (`verifyLiveTargetConnection`), `packages/database/prisma/schema.prisma`.
* **Expected Files, Models, APIs & UI Areas:**
  - No application code, schema, or API files are created or modified in this stage.
  - Scratch execution script `scratch/rebuild-test-db.js` (stored in artifact directory) to:
    1. Take a full pre-cleanup logical backup of `schoolos_v2_test` via `pg_dump` to `scratch/pre_cleanup_test_backup.dump`.
    2. Safely drop and recreate database `schoolos_v2_test` on local PostgreSQL port 5432.
    3. Apply all 12 disk migrations: `pnpm --filter @schoolos/database prisma migrate deploy`.
* **Database Migration & Rollback Considerations:**
  - Operates strictly on `schoolos_v2_test`.
  - Target database identity verified via `SELECT current_database();` before any DDL execution.
  - `schoolos_v2_dev` (5 migrations, 21 tables) and legacy database on port 3000 remain completely untouched.
  - Rollback / Recovery: If any step fails, restore `schoolos_v2_test` from `scratch/pre_cleanup_test_backup.dump` using `pg_restore`.
* **Authorization & Tenant-Isolation Requirements:** Preflight database maintenance gate; requires explicit owner authorization before execution.
* **Automated Test Cases & Expected Behavior:**
  - Target connection assertion: `verifyLiveTargetConnection(prisma, 'schoolos_v2_test')` succeeds; attempting to execute against `schoolos_v2_dev` aborts immediately.
  - Migration status verification: `npx prisma migrate status` outputs exactly 12 applied migrations, 0 pending migrations.
  - Schema drift verification: `npx prisma db diff --from-schema-datamodel packages/database/prisma/schema.prisma --to-url "$DATABASE_URL" --exit-code` exits with code 0 (asserting exact physical catalog parity with `schema.prisma`).
  - Physical catalog parity: `SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public'` returns exactly 29 tables (28 application tables matching the 28 models in `schema.prisma` plus 1 `_prisma_migrations` table; zero timetable tables remaining).
  - Trigger and procedure cleanup: `SELECT count(*) FROM pg_proc WHERE proname LIKE '%timetable%'` returns 0.
  - Enum cleanup: `SELECT count(*) FROM pg_type WHERE typname IN ('TimetableScheduleStatus', 'VenueStatus', 'VenueType')` returns 0.
  - Self-seeding & test verification: Run `pnpm --filter @schoolos/database test`. All 9 baseline database test suites pass 100% and cleanly self-seed all required test fixtures.
* **Manual Acceptance Criteria:** Owner inspects `_prisma_migrations` row count (exactly 12 rows matching the 12 filesystem folders), confirms 28 application tables (+ 1 meta table = 29 tables) in `schoolos_v2_test`, and verifies zero timetable objects.
* **Definition of Done:** `schoolos_v2_test` has 100% parity with `schema.prisma` and the 12 disk migrations with zero orphaned objects, zero drift, and all 9 database test suites passing.
* **Documentation Updates:** Record completion of preflight database remediation in `CURRENT_MASTER_EXECUTION_PLAN.md`.
* **Git Checkpoint Requirements:** None (database maintenance operation only; zero code changes).
* **Next-Stage Prerequisite:** Stage 1 verified clean before Stage 2 schema modifications are created.
* **Stage 1 Execution & Verification Record (25 October 2026):**
  - **Authorization:** Owner authorized Option C (Safety-Archived Clean Rebuild of `schoolos_v2_test` only) with all mandatory guardrails.
  - **Backup Path:** `scratch/backups/schoolos_v2_test_pre_cleanup_2026-10-25T08-15-18-181Z.dump` (290,582 bytes). Verified with `pg_restore --list` (477 TOC entries), test-restored to temporary DB `schoolos_v2_test_val_1792916118184` (34 tables restored), then dropped.
  - **Rebuild Execution & Deployed Migrations (Authoritative List):**
    - Connections terminated, `schoolos_v2_test` dropped & recreated owned by `schoolos`.
    - Deployed all 12 disk migrations in sequence via `pnpm --filter @schoolos/database prisma migrate deploy` targeting `schoolos_v2_test`:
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
    - `prisma migrate status` verified: "Database schema is up to date!", 12 applied migrations matching disk 1:1, 0 pending, 0 failed.
  - **Physical Schema Parity & Table Name Reconciliation:**
    - Physical table count: Exactly 29 tables in `public` schema (28 application tables matching the 28 models in `schema.prisma` + 1 `_prisma_migrations` tracking table). Missing tables: 0, Extra tables: 0.
    - Table Reconciliation (resolving nomenclature discrepancies in earlier reports):
      - `security_audit_logs` (verified canonical name; reconciling reported `audit_logs`)
      - `academic_terms` (verified canonical name; reconciling reported `terms`)
      - `roles` with `member_role_assignments` as the role-assignment junction table (verified canonical structure; reconciling reported `user_roles`)
      - `staff_campus_allocations` (verified canonical name; reconciling reported `staff_department_memberships`)
      - `tenant_memberships` (verified canonical name; reconciling reported `user_tenant_memberships`)
    - Complete 28 Application Tables Verified: `tenants`, `schools`, `campuses`, `users`, `roles`, `permissions`, `tenant_memberships`, `member_role_assignments`, `user_school_accesses`, `academic_years`, `academic_terms`, `grading_periods`, `classes`, `class_arms`, `student_profiles`, `guardians`, `student_guardians`, `student_academic_enrollments`, `staff_profiles`, `staff_status_histories`, `staff_campus_allocations`, `departments`, `subjects`, `curricula`, `teacher_subject_assignments`, `class_subject_offerings`, `security_audit_logs`, `session_records`.
    - `prisma migrate diff` verified 0 table/column differences. All 13 partial unique indexes verified.
  - **Timetable Residue:** 0 timetable tables (0/5), 0 timetable enums (0/3), 0 stored procedures/functions (0/7), 0 triggers (0/10).
  - **Automated Tests Status:** Automated test run reported during Stage 1 cleanup execution: `pnpm --filter @schoolos/database test` passed with exit code 0 (88 / 88 tests passed total; fixtures dynamically self-seeded). *Distinction:* In adherence to strictly read-only forensic reconciliation guardrails, test suites were not rerun during the post-cleanup forensic investigation.
  - **Isolation Evidence:** `schoolos_v2_dev` untouched (21 tables, 5 migrations). Legacy DB & runtime on port 3000 untouched. `recovery/step-5d4-work` branch untouched at commit `9dfadbc663855a708acf0aeb99bdfd80da344ca0`. `main` at HEAD `9f9b0cfd2d5862ef890e10490b2b77d741a019b1`. Zero code, schema, or migration changes.
  - **Distinction of Verified Evidence vs Reported Results & Limitations:**
    - *Directly Verified Forensic Findings:* Git repository identity, commit hashes, backup archive file & TOC readability, 12 actual migration directories on disk matching database records 1:1, 29 physical tables matching `schema.prisma`, 0 timetable residue objects, untouched dev DB and legacy port.
    - *Reported by Cleanup Execution (Not Rerun During Reconciliation):* 88/88 test suite pass reported during cleanup run; not re-executed during read-only investigation.
    - *Remaining Limitations:* Read-only verification did not perform active database writes or re-execute the test runner; `schoolos_v2_dev` remains frozen at migration 5 until Step 5E implementation.
  - **Current Gate:** Stage 1 is fully completed and verified. Stage 2 (Schema & Database Integrity) implementation remains strictly blocked pending explicit owner authorization.

---

### Stage 2: Schema & Database Integrity (COMPLETED & VERIFIED 25 October 2026)

* **Stage 2 Execution & Verification Record (25 October 2026):**
  - **Authorization:** Stage 2 (Schema & Database Integrity) approved by owner; executed exclusively against disposable target \`schoolos_v2_test\`.
  - **Prisma Schema Enhancements:**
    - 3 Enums added: \`ResultStatus\` (\`DRAFT\`, \`FINALIZED\`, \`PUBLISHED\`), \`WorkflowStatus\` (\`DRAFT\`, \`SUBMITTED\`, \`APPROVED\`, \`REJECTED\`, \`PUBLISHED\`), and \`ScoreProvenance\` (\`MANUAL\`, \`CBT\`, \`CBT_MANUAL_OVERRIDE\`).
    - 10 Models added with table mappings: \`GradingScale\` (\`acd_grading_scales\`), \`GradeBoundary\` (\`acd_grade_boundaries\`), \`AcademicGradingConfig\` (\`acd_academic_grading_configs\`), \`AssessmentType\` (\`acd_assessment_types\`), \`AssessmentComponent\` (\`acd_assessment_components\`), \`AssessmentScore\` (\`acd_assessment_scores\`), \`SubjectResult\` (\`acd_subject_results\`), \`GradebookSubmission\` (\`acd_gradebook_submissions\`), \`ScoreAuditLog\` (\`acd_score_audit_logs\`), \`WorkflowAuditLog\` (\`acd_workflow_audit_logs\`).
    - Composite foreign keys \`(tenantId, schoolId)\` enforced on all 10 models.
    - Reciprocal relations connected to \`Tenant\`, \`School\`, \`AcademicYear\`, \`AcademicTerm\`, \`Class\`, \`ClassArm\`, \`Student\`, \`StudentEnrollment\`, \`Subject\`.
  - **Migration Generation & Application:**
    - Migration: \`20261025120000_add_gradebook_and_academic_results\`
    - Custom PostgreSQL Check Constraints (9):
      1. \`chk_assessment_scores_absent_exempt\`: \`CHECK (NOT ("isAbsent" AND "isExempt"))\`
      2. \`chk_assessment_scores_range\`: \`CHECK ("score" IS NULL OR ("score" >= 0.00 AND "score" <= "maxScore"))\`
      3. \`chk_assessment_scores_max\`: \`CHECK ("maxScore" > 0.00)\`
      4. \`chk_assessment_scores_weight\`: \`CHECK ("weight" >= 0.00 AND "weight" <= 100.00)\`
      5. \`chk_assessment_components_max\`: \`CHECK ("maxScore" > 0.00)\`
      6. \`chk_assessment_components_weight\`: \`CHECK ("weight" >= 0.00 AND "weight" <= 100.00)\`
      7. \`chk_grade_boundaries_range\`: \`CHECK ("minScore" >= 0.00 AND "maxScore" <= 100.00 AND "minScore" <= "maxScore")\`
      8. \`chk_grade_boundaries_point\`: \`CHECK ("gradePoint" >= 0.00)\`
      9. \`chk_subject_results_total\`: \`CHECK ("totalScore" IS NULL OR ("totalScore" >= 0.00 AND "totalScore" <= 100.00))\`
    - Custom Partial Unique Indexes (3):
      1. \`idx_active_class_wide_gradebook_submission\`: ON \`acd_gradebook_submissions ("tenantId", "schoolId", "academicYearId", "termId", "classId", "subjectId") WHERE ("classArmId" IS NULL)\`
      2. \`idx_active_class_wide_assessment_component\`: ON \`acd_assessment_components ("tenantId", "schoolId", "academicYearId", "termId", "classId", "subjectId", "assessmentTypeId") WHERE ("classArmId" IS NULL)\`
      3. \`idx_active_arm_assessment_component\`: ON \`acd_assessment_components ("tenantId", "schoolId", "academicYearId", "termId", "classId", "classArmId", "subjectId", "assessmentTypeId") WHERE ("classArmId" IS NOT NULL)\`
    - Target Database: Exclusively \`schoolos_v2_test\` via \`prisma migrate deploy\`.
  - **Automated Verification:**
    - Schema validation: \`prisma validate\` returned 0.
    - Client & Build: \`prisma generate\` and \`tsc -b\` succeeded cleanly.
    - Storage Engine Integrity Suite: \`packages/database/test/gradebook.integrity.test.js\` — 14 / 14 tests PASSED (100%).
    - Full Database Regression Suite: \`pnpm --filter @schoolos/database test\` — 102 / 102 tests PASSED across all 10 suites (100%).
    - Schema Diff: \`prisma migrate diff\` returned "No difference detected."
  - **Reconciliation & Safeguards:**
    - Public tables in \`schoolos_v2_test\`: Exactly 39 tables (28 baseline + 10 Gradebook + 1 tracking).
    - Timetable residue: 0 tables, 0 enums, 0 triggers.
    - Protected databases: \`schoolos_v2_dev\` completely untouched (21 tables, 5 migrations).
  - **Stage Boundary:** Stage 2 is complete and verified. (Stage 3 Gradebook Configuration & Validation is also completed & verified; Stage 4 remains blocked pending authorization).

* **Objective & Explicit Scope:** Add the 10 Step 5E Prisma models and enums to `packages/database/prisma/schema.prisma`, generate migration `20261025120000_add_gradebook_and_academic_results`, apply it exclusively to `schoolos_v2_test`, implement PostgreSQL check constraints, and build the database client.
* **Existing Files to Inspect or Extend:** `packages/database/prisma/schema.prisma`, `packages/database/test/test-helper.js`.
* **Expected Files, Models, APIs & UI Areas:**
  - Modify: `packages/database/prisma/schema.prisma` (add models: `GradingScale`, `GradeBoundary`, `AcademicGradingConfig`, `AssessmentType`, `AssessmentComponent`, `AssessmentScore`, `SubjectResult`, `GradebookSubmission`, `ScoreAuditLog`, `WorkflowAuditLog`; add enums: `WorkflowStatus`, `ScoreProvenance`, `BoundaryIntervalType`).
  - Create: `packages/database/prisma/migrations/20261025120000_add_gradebook_and_academic_results/migration.sql` with custom PostgreSQL check constraints (`CHECK NOT (is_absent AND is_exempt)`, range checks, weight checks).
  - Create: `packages/database/test/gradebook.integrity.test.js`.
* **Database Migration & Rollback Considerations:**
  - Migration applied exclusively to `schoolos_v2_test` via `prisma migrate deploy`.
  - Rollback: `prisma migrate resolve --rolled-back` or drop migration and revert `schema.prisma`.
* **Authorization & Tenant-Isolation Requirements:** All models enforce `tenantId` and `schoolId` composite foreign keys matching v2 conventions (`@@unique([tenantId, schoolId, id])`).
* **Automated Test Cases & Expected Behavior (`packages/database/test/gradebook.integrity.test.js`):**
  - Positive tests: Create valid grading scale, boundaries, components summing to 100%, subject result, scores, audit logs.
  - Negative relational tests:
    - Cross-tenant composite FK violation rejected by database engine.
    - Cross-school subject result linking rejected by composite foreign key.
  - Negative constraint tests:
    - Attempting to insert a score with both `isAbsent = true` and `isExempt = true` rejected by PostgreSQL `CHECK NOT (is_absent AND is_exempt)`.
    - Negative marks (`score < 0.00`) or exceeding max marks (`score > maxScore`) rejected by check constraint.
    - Duplicate score row for same `(subjectResultId, assessmentComponentId)` rejected by unique constraint.
    - Duplicate submission row for same `(schoolId, academicYearId, termId, classId, classArmId, subjectId)` rejected by unique constraint.
    - Deletion of `AcademicYear`, `Class`, or `Subject` with existing `SubjectResult` rejected by `onDelete: Restrict`.
* **Manual Acceptance Criteria:** Review Prisma schema diff and generated SQL migration file to verify zero regressions on existing 28 models.
* **Definition of Done:** `pnpm --filter @schoolos/database build` succeeds; `gradebook.integrity.test.js` passes all positive and negative assertions against `schoolos_v2_test`.
* **Documentation Updates:** Record migration timestamp and table count in implementation ledger.
* **Git Checkpoint Requirements:** `feat(database): add gradebook and academic results schema and migration`
* **Next-Stage Prerequisite:** Stage 2 database build and integrity suite passing cleanly.

---

### Stage 3: Gradebook Configuration & Validation — FINAL ACCEPTANCE GATE VERIFIED (25 October 2026)
* **Status:** ACCEPTED & LOCKED (25 October 2026).
* **Objective & Explicit Scope:** Implement configuration modules in `apps/api` for grading scales, boundaries, assessment types catalog, and assessment components with strict mathematical validation (descending order, half-open intervals, gap/overlap detection, 100% component weight validation $\pm 0.01$), concurrency-safe parent row locking, arm-override resolution without double-counting, active configuration locking, and administrative frontend UI.
* **Implemented Files & Components:**
  - Backend API:
    - `apps/api/src/modules/gradebook-config/dto/grading-scale.dto.ts`
    - `apps/api/src/modules/gradebook-config/dto/assessment-type.dto.ts`
    - `apps/api/src/modules/gradebook-config/dto/assessment-component.dto.ts`
    - `apps/api/src/modules/gradebook-config/repositories/gradebook-config.repository.ts`
    - `apps/api/src/modules/gradebook-config/services/grading-scale-validation.service.ts`
    - `apps/api/src/modules/gradebook-config/services/gradebook-auth.service.ts`
    - `apps/api/src/modules/gradebook-config/services/grading-scale.service.ts`
    - `apps/api/src/modules/gradebook-config/services/assessment-type.service.ts`
    - `apps/api/src/modules/gradebook-config/services/assessment-component.service.ts`
    - `apps/api/src/modules/gradebook-config/controllers/gradebook-config.controller.ts`
    - `apps/api/src/modules/gradebook-config/gradebook-config.module.ts`
    - Modified: `apps/api/src/app.module.ts` (registered `GradebookConfigModule`)
    - Modified: `apps/api/package.json` (added script `test:gradebook-config`)
  - Frontend Web UI:
    - `apps/web/src/app/dashboard/gradebook-config/page.tsx` (Scales & Boundaries, Assessment Types, and Component Weighting tabs with live partition bar, live weight progress, arm override badges, and modal forms)
    - Modified: `apps/web/src/app/dashboard/page.tsx` (quick access banner `id="nav-gradebook-config-btn"`)
    - Modified: `apps/web/package.json` (added script `test:gradebook-config`)
  - Automated Tests:
    - `apps/api/test/grading-scale-validation.unit.test.js` (12 / 12 passed)
    - `apps/api/test/gradebook-config.e2e.test.js` (39 / 39 passed against `schoolos_v2_test` on dedicated port 3016)
    - `apps/web/test/gradebook-config.frontend.test.mjs` (4 / 4 passed)
* **Stage 3 Final Acceptance Gate Audit & Hardening:**
  - **Decimal Tolerance & Decimal Arithmetic:** Eradicated the binary floating-point epsilon hack (`0.0101`). Implemented exact `Prisma.Decimal` arithmetic at the backend (`TARGET_WEIGHT = new Prisma.Decimal("100.00")`, `MAX_WEIGHT_DIFF = new Prisma.Decimal("0.01")`) and integer basis points calculation at the frontend (`Math.abs(Math.round(total * 100) - 10000) <= 1`). Tested and verified exact tolerance boundary matrix: 99.98% (409 Conflict), 99.99% (200 OK), 100.00% (200 OK), 100.01% (200 OK), 100.02% (409 Conflict).
  - **Component-Weight Concurrency & Write Protocol:** All operations capable of altering weight configuration (`batchSaveComponents`, `createComponent`, `updateComponent`, `deleteComponent`) execute within interactive database transactions (`this.repo.executeInTransaction`), acquire PostgreSQL parent class row locks (`SELECT id FROM classes WHERE id = $1 FOR UPDATE`), enforce active submission and score locking, and validate aggregate cohort weight sum (`validateCohortWeightSumTx`).
  - **Configuration Locking vs. Score Creation:** Proved through deterministic overlapping transactions that configuration mutations serialize on the parent class row mutex, coordinating safely with Stage 4 score creation protocols to prevent concurrent score insertion while configuration updates are in flight.
  - **Active Submission & Reference Locking:** Active locking verified across all submission lifecycle states including `DRAFT`, `SUBMITTED`, `APPROVED`, and `PUBLISHED` (HTTP 409 `CONFIGURATION_LOCKED_ACTIVE_SUBMISSIONS`). Referenced scales cannot be deleted when bound to academic configurations (HTTP 409 `CONFIGURATION_LOCKED_ACTIVE_RESULTS`), and referenced assessment types cannot be deleted when bound to components (HTTP 409 `CONFIGURATION_LOCKED_ACTIVE_COMPONENTS`).
  - **Authorization & Multi-Tenant Isolation:** Server-side `GradebookAuthService` validates admin identity, school membership, and academic scope compatibility. Cross-school entity mismatch rejected with HTTP 400 (`ACADEMIC_SCOPE_MISMATCH`). Cross-tenant unauthenticated/unauthorized access rejected with HTTP 401/403. Teacher access without administrative authority rejected with HTTP 403.
  - **Environment Safety & Test Data Residue Audit:** Forensically confirmed test-user password update command failed with `MODULE_NOT_FOUND` before modifying any row; `admin@schoolos.test` password hash remains untouched. Tests use direct HMAC JWT token synthesis, leaving zero persistent credential changes. Cleanup logic in `finally` and clean-slate isolation at test startup guarantee zero fixture leakage.
* **Automated Test Results Summary:**
  - Total Stage 3 tests: **55 / 55 PASSED (100%)**.
  - TypeScript compilation: `pnpm --filter @schoolos/api build` cleanly exited with 0 (`tsc`).
  - Next.js Turbopack build: `pnpm --filter @schoolos/web build` cleanly generated static route `/dashboard/gradebook-config` with 0 errors.
* **Stage Boundary:** Stage 3 is accepted, locked, and closed. Stage 4 (Teacher Score Entry & Concurrency Controls) implementation remains strictly blocked pending explicit owner review and authorization.

---

### Stage 4: Teacher Score Entry & Concurrency Controls — COMPLETED, HARDENED & VERIFIED (25 October 2026)
* **Status:** COMPLETED, HARDENED & VERIFIED (25 October 2026) — Baseline Commit [`3b177fa`](file:///c:/Users/gbemi/OneDrive/Desktop/schoolOS-v2); Concurrency Correction Checkpoint pending commit.
* **Objective & Explicit Scope:** Implement teacher score entry backend service and frontend interactive score matrix in `apps/web` with two-dimensional composite key mapping (`scores[studentId][assessmentComponentId]`), debounced autosave (800ms), and version-based optimistic concurrency (`expectedVersion`).
* **Strict Scope Boundaries:**
  - **In Scope (Stage 4):** Raw score entry, component-level persistence (`AssessmentScore`), range validation (`0 <= score <= maxScore`), absence/exemption flags (`!(isAbsent && isExempt)`), incomplete result flags, primary teacher submission gate, append-only score audit logs (`ScoreAuditLog`), and strict in-transaction re-verification under parent class row mutex locks.
  - **Explicit Exclusions:** Stage 4 strictly records raw marks and does NOT perform total score aggregation, grade classification, pass/fail evaluation, or ranking calculation (all assigned to Stage 5).
* **Bounded Concurrency Correction (TOCTOU Race Resolution):**
  - **Identified Defect:** An audit identified a Time-of-Check to Time-of-Use race in `saveDraft` where gradebook submission status was checked before transaction acquisition. If a save request was queued while an administrative or primary teacher submission completed, the late save could overwrite scores on a submitted gradebook.
  - **Locking & Transaction Protocol:**
    - Within the interactive database transaction (`this.repo.executeInTransaction`), immediately acquire parent class row mutex: `SELECT id FROM classes WHERE id = $1 FOR UPDATE`.
    - Under the lock, re-read authoritative `GradebookSubmission` status:
      - Arm-specific save (`classArmId != null`): Verifies neither arm submission nor parent class-wide submission is in `SUBMITTED`, `APPROVED`, or `PUBLISHED` status.
      - Class-wide save (`classArmId == null`): Verifies class-wide submission status AND verifies that no student in the batch belongs to an arm whose individual gradebook has been submitted/locked.
      - Component applicability: Re-verifies under the lock that all component IDs remain active and matching scope (`COMPONENT_SCOPE_MISMATCH`).
      - Optimistic concurrency: Enforces `expectedVersion` matches current `SubjectResult.version`.
    - In `submitGradebook`, under the class row mutex, re-verifies that `existingSubm.status === 'DRAFT'` and that parent class-wide submission is not already submitted.
    - All competing write paths (`batchSaveComponents`, `saveDraft`, `submitGradebook`) share the identical locking primitive and lock acquisition order, eliminating deadlocks.
* **Automated Test Results (97 / 97 Tests Passing):**
  - Teacher Gradebook API E2E Suite (`apps/api/test/teacher-gradebook.e2e.test.js`): **22 / 22 PASSED (100%)** against `schoolos_v2_test` on dedicated port 3016.
    - Tests 1–17: Authorization, validation, versioning, audit logging, and primary submission gate.
    - Test 18: Deterministic Save-After-Submit Race (late save rejected with HTTP 409 `GRADEBOOK_LOCKED`; DB score unaltered).
    - Test 19: Concurrent Stale-Version Conflict (competing writes serialize safely; version increments exactly once).
    - Test 20: Atomic Rollback (batch save with invalid score leaves zero partial writes, zero version increments, zero audit logs).
    - Test 21: Submission Scope Isolation (Arm A locked; Arm B draft editable; class-wide submission locks all arms).
    - Test 22: Active Configuration Locking (component mutation rejected with HTTP 409 while active scores/submission exist).
  - Teacher Gradebook Frontend Suite (`apps/web/test/teacher-gradebook.frontend.test.mjs`): **6 / 6 PASSED (100%)**.
  - Gradebook Config E2E Suite (`apps/api/test/gradebook-config.e2e.test.js`): **39 / 39 PASSED (100%)**.
  - Grading Scale & Decimal Tolerance Unit Suite (`apps/api/test/grading-scale-validation.unit.test.js`): **12 / 12 PASSED (100%)**.
  - Gradebook Config Frontend Suite (`apps/web/test/gradebook-config.frontend.test.mjs`): **4 / 4 PASSED (100%)**.
  - Database Gradebook Storage Integrity Suite (`packages/database/test/gradebook.integrity.test.js`): **14 / 14 PASSED (100%)** against `schoolos_v2_test`.
* **Production Monorepo Builds:**
  - `@schoolos/api`: Passed (`tsc` clean, 0 errors).
  - `@schoolos/web`: Passed (`next build` with Turbopack, 13 static pages, 0 errors).
* **Next-Stage Prerequisite:** Stage 4 concurrency correction verified. Stage 5 remains strictly blocked pending explicit owner authorization.

---

### Stage 5: Calculation Engine & Audit Trail
* **Objective & Explicit Scope:** Implement pure, floating-point safe calculation engine using `Decimal.js` in `apps/api`. Compute weighted subject totals, handle absence (score = 0.00) vs exemption (weight renormalization), assign grade boundaries, and persist immutable `ScoreAuditLog` records.
* **Existing Files to Inspect or Extend:** `apps/api/src/modules/academics/`.
* **Expected Files, Models, APIs & UI Areas:**
  - Create: `apps/api/src/modules/academics/results-engine/` (`results-engine.service.ts`, `score-audit.service.ts`).
  - Create: `apps/api/test/results-engine.spec.ts`.
* **Database Migration & Rollback Considerations:** Pure service implementation; zero schema alterations. Rollback: revert service code.
* **Authorization & Tenant-Isolation Requirements:** Internal calculation engine invoked within authenticated, tenant-scoped request contexts.
* **Automated Test Cases & Expected Behavior (`apps/api/test/results-engine.spec.ts`):**
  - Decimal arithmetic precision: Asserts half-up rounding to 2 decimal places (`Decimal.ROUND_HALF_UP`).
  - Absence semantics: Component marked absent contributes 0.00; total score reflects 0; badge is `ABS`.
  - Exemption renormalization: Component marked exempt excluded from denominator; remaining components renormalized to 100%.
  - All-exempt edge case: When all components are exempt, assigns `totalScore = null`, `letterGrade = 'EXM'`, `remark = 'Fully Exempt'`.
  - Completeness separation: Absent component does not mark student complete if other components are unrecorded (`isIncomplete = true`).
  - Audit log persistence: Every score, absent, or exempt change creates an immutable `ScoreAuditLog` record with actor, old value, new value, and reason.
* **Manual Acceptance Criteria:** Mark a student absent for CA1; verify total score computes with 0.00 for CA1, badge renders `ABS`, and audit log captures `previousIsAbsent: false, newIsAbsent: true`.
* **Definition of Done:** Unit test suite passes 100%; audit trail immutability verified.
* **Documentation Updates:** Record mathematical formulas and edge case resolutions.
* **Git Checkpoint Requirements:** `feat(api): implement calculation engine and immutable score audit trail`
* **Next-Stage Prerequisite:** Stage 5 complete; calculations and audit logs verified.

---

### Stage 6: Workflow Governance (Submission, Review & Publication)
* **Objective & Explicit Scope:** Implement state machine (`DRAFT` $\rightarrow$ `SUBMITTED` $\rightarrow$ `APPROVED` $\rightarrow$ `PUBLISHED`, with `REJECTED` and `REOPEN` transitions), enforce Primary Teacher submission gate, execute transitions inside interactive transactions with row-level mutex locks (`SELECT ... FOR UPDATE`), compute competition rankings ($1, 2, 2, 4$), and build Admin review UI.
* **Existing Files to Inspect or Extend:** `apps/api/src/modules/academics/`, `apps/web/src/app/(dashboard)/dashboard/`.
* **Expected Files, Models, APIs & UI Areas:**
  - Create: `apps/api/src/modules/academics/gradebook-workflow/` (`gradebook-workflow.controller.ts`, `gradebook-workflow.service.ts`, `ranking.service.ts`, `dto/workflow-action.dto.ts`).
  - Create: `apps/web/src/app/(dashboard)/dashboard/gradebook-workflow/` (review and publication dashboard).
  - Create: `apps/api/test/gradebook-workflow.e2e.test.js`.
* **Database Migration & Rollback Considerations:** Pure application code; zero schema changes. Rollback: revert workflow code.
* **Authorization & Tenant-Isolation Requirements:**
  - Submit: Only Primary Teacher (`role = 'PRIMARY'`). Assistant and Co-teacher rejected (HTTP 403).
  - Approve/Reject/Publish/Reopen: Admin role required (`academics:publish_results`). Non-admin rejected (HTTP 403).
  - Rejection and Reopen require non-empty reason string (HTTP 400 if missing).
* **Automated Test Cases & Expected Behavior (`apps/api/test/gradebook-workflow.e2e.test.js`):**
  - Role gating negative tests:
    - Assistant teacher attempting submit rejected with HTTP 403.
    - Co-teacher attempting submit rejected with HTTP 403.
    - Teacher attempting approve/publish rejected with HTTP 403.
    - Rejection without reason rejected with HTTP 400 (`REJECTION_REASON_REQUIRED`).
    - Reopen without reason rejected with HTTP 400 (`REOPEN_REASON_REQUIRED`).
  - Incomplete submission negative test:
    - Gradebook containing incomplete student marks rejected from submission with HTTP 422 (`INCOMPLETE_MARKS_DETECTED`).
  - Concurrency & mutex tests:
    - Concurrent approval and rejection requests handled via `FOR UPDATE` lock; second request fails gracefully with HTTP 409 (`INVALID_STATUS_TRANSITION`).
  - Ranking calculation tests:
    - Competition ranking assigns $1, 2, 2, 4$ on tied scores.
    - Arm ranking confined to arm enrollments; Class ranking covers school-wide class arms.
    - Incomplete students receive `null` ranks.
* **Manual Acceptance Criteria:** Submit as primary teacher, verify sheet locks; log in as assistant, verify submit button disabled; log in as admin, reject with reason; re-approve and publish; verify rankings generated.
* **Definition of Done:** Workflow E2E suite passes; Admin review UI functional.
* **Documentation Updates:** Record state machine transition table and audit events.
* **Git Checkpoint Requirements:** `feat(academics): implement gradebook workflow governance and publication engine`
* **Next-Stage Prerequisite:** Stage 6 complete; published results available for delivery.

---

### Stage 7: Stakeholder Results & Printable Report Card
* **Objective & Explicit Scope:** Implement Student Portal results view (`/dashboard/results`), Parent Portal child results view (`/dashboard/parent/results`), and print-ready terminal report card (`/dashboard/results/print/[studentId]`) using print-specific CSS (`@media print`). Enforce hardcoded `status: 'PUBLISHED'` queries, student photograph display with initials avatar fallback, school branding with typographic/seal fallbacks, individualized student comments (subject remarks from \`SubjectResult.remark\`, class teacher holistic term comments, principal endorsements), and strict attendance fallback.
* **Existing Files to Inspect or Extend:** `apps/api/src/modules/portal/`, `apps/web/src/app/(dashboard)/dashboard/`.
* **Expected Files, Models, APIs & UI Areas:**
  - Create: `apps/api/src/modules/portal/results/` (`portal-results.controller.ts`, `portal-results.service.ts`).
  - Create: `apps/web/src/app/(dashboard)/dashboard/results/page.tsx` (Student results).
  - Create: `apps/web/src/app/(dashboard)/dashboard/parent/results/page.tsx` (Parent child results).
  - Create: `apps/web/src/app/(dashboard)/dashboard/results/print/[studentId]/page.tsx` (Printable report card).
  - Create: `apps/web/src/components/report-card/` (`ReportCardHeader.tsx`, `ReportCardGrid.tsx`, `ReportCardLegend.tsx`, `ReportCardComments.tsx`).
  - Create: `apps/api/test/portal-results.e2e.test.js`.
* **Database Migration & Rollback Considerations:** Pure frontend and API addition; zero schema alterations. Rollback: revert portal pages and endpoints.
* **Authorization & Tenant-Isolation Requirements:**
  - Student: Query restricted to authenticated student's own enrollment. Attempting to view another student's results rejected (HTTP 403).
  - Guardian: Query restricted to children linked via active `StudentGuardian` record. Unlinked child rejected (HTTP 403).
  - Results query hardcodes `where: { status: 'PUBLISHED' }`. Draft, submitted, or reopened results return 404 or empty list.
* **Report-Card Specific Governance & Fallback Invariants:**
  - **Student Photograph:** Renders \`Student.photoUrl\` when available and school photo toggle is enabled. If null or disabled, renders a clean 35mm $\times$ 45mm initials silhouette fallback.
  - **School Branding:** Displays school logo and brand colors. If absent, gracefully falls back to official \`School.name\` in an elegant typographic banner with a standardized academic seal SVG. Print styles enforce high-contrast monochrome printing on white paper.
  - **Individualized Comments:** Subject teacher remarks displayed from \`SubjectResult.remark\`. Class teacher and principal comments rendered with staff attribution; editable only during \`DRAFT\` and locked upon publication. Zero AI-generated comments.
  - **Attendance Fallback:** Strictly conditional. Renders attendance only when authoritative data exists; otherwise renders `"Attendance: Not recorded / N/A"`.
* **Automated Test Cases & Expected Behavior (`apps/api/test/portal-results.e2e.test.js` & `report-card.spec.tsx`):**
  - Negative authorization & leakage tests:
    - Student querying another student's ID rejected (HTTP 403).
    - Guardian querying unlinked child ID rejected (HTTP 403).
    - Student querying results while gradebook is `DRAFT` or `SUBMITTED` returns zero results.
    - Admin reopens gradebook; student immediately queries results and verifies zero results returned.
  - Report card layout and fallback tests:
    - Renders passport photo when \`photoUrl\` exists; renders initials avatar fallback when \`photoUrl\` is null.
    - Respects school toggle hiding photo when disabled.
    - Falls back to official \`School.name\` banner and seal when logo is absent.
    - Print view contains `@media print` rules hiding navigation/sidebars and enforcing monochrome high contrast.
    - Renders subject remarks from \`SubjectResult.remark\` and authorized class-teacher comments.
    - Attendance section renders "Attendance: Not recorded / N/A" when no authoritative source exists.
* **Manual Acceptance Criteria:** Student logs in, views published results, clicks "Print Report Card", verifies clean A4 print preview with student photo/avatar, school branding/seal, subject grades, individualized remarks, teacher comments, and attendance fallback.
* **Definition of Done:** Portal API E2E tests pass; Next.js web build succeeds cleanly across dynamic routes.
* **Documentation Updates:** Record report card layout spec, branding fallbacks, and print stylesheet rules.
* **Git Checkpoint Requirements:** `feat(web): implement student parent result views and print ready report card`
* **Next-Stage Prerequisite:** Stage 7 complete; results presentation verified.

---

### Stage 8: Automated Regression, Security & Integrity Test Suite
* **Objective & Explicit Scope:** Run the complete automated test battery across all monorepo packages against `schoolos_v2_test`. Verify zero regressions on locked Steps 3, 4, 5A, 5B, 5C, 5D.1, 5D.2, 5D.3, and Multi-Campus Scope integrity. Validate type checking and production builds.
* **Existing Files to Inspect or Extend:** Full test suite across packages.
* **Expected Files, Models, APIs & UI Areas:** Test runner execution logs.
* **Database Migration & Rollback Considerations:** No schema changes.
* **Authorization & Tenant-Isolation Requirements:** Comprehensive cross-tenant and security assertion across the entire platform.
* **Automated Test Cases & Expected Behavior:**
  - Database Integrity Suites: All database integrity tests pass against `schoolos_v2_test`.
  - API E2E Suites: All auth, academic, student, staff, curriculum, assignment, teacher self-service, gradebook, workflow, and portal suites pass.
  - Frontend Unit Suites: All component and page unit tests pass.
  - Production Builds: `pnpm --filter @schoolos/database build`, `pnpm --filter @schoolos/api build`, and `pnpm --filter @schoolos/web build` all exit with code 0.
* **Manual Acceptance Criteria:** Review test execution log verifying 100% pass rate and zero test skips or disabled assertions.
* **Definition of Done:** Full battery passes cleanly with zero regressions.
* **Documentation Updates:** Record test execution logs and verification summary.
* **Git Checkpoint Requirements:** `test(academics): complete comprehensive gradebook automated test battery`
* **Next-Stage Prerequisite:** Stage 8 complete; all automated tests green before manual browser acceptance.

---

### Stage 9: Owner Manual Browser Acceptance & UI Review
* **Objective & Explicit Scope:** Conduct interactive manual verification of the complete 11-point browser acceptance checklist with the owner in a real browser session:
  1. Grade configuration setup (WAEC scale, boundaries, components).
  2. Teacher scope discovery via Teacher Self-Service.
  3. Score entry and debounced autosave.
  4. Score reload verification (no cross-component duplication).
  5. Assistant teacher restriction check (submit disabled).
  6. Primary teacher submission.
  7. Student invisibility verification (draft/submitted results hidden).
  8. Admin review, approval, and publication.
  9. Student and parent result visibility.
  10. Printable report card layout and attendance fallback verification.
  11. Authorized reopening with reason and immediate result retraction.
* **Existing Files to Inspect or Extend:** Web frontend on port 3002, API backend on port 3005.
* **Expected Files, Models, APIs & UI Areas:** None (browser testing of existing implementation).
* **Database Migration & Rollback Considerations:** No schema changes.
* **Authorization & Tenant-Isolation Requirements:** Verified in real browser sessions using test accounts (`school.admin@schoolos.test`, `tosinjaiyeoba@yahoo.com`, student/guardian accounts).
* **Automated Verification:** Browser subagent execution recording captured as WebP video artifact.
* **Manual Acceptance Criteria:** Owner signs off on all 11 workflow checkpoints.
* **Definition of Done:** All 11 browser acceptance criteria accepted by owner.
* **Documentation Updates:** Record manual acceptance sign-off in execution plan.
* **Git Checkpoint Requirements:** `docs(acceptance): record successful step 5e manual browser acceptance`
* **Next-Stage Prerequisite:** Stage 9 signed off by owner.

---

### Stage 10: Documentation, Git Checkpoint & Deployment Readiness
* **Objective & Explicit Scope:** Update `CURRENT_MASTER_EXECUTION_PLAN.md` to lock Step 5E as complete. Verify zero dead code or credential leakage in Next.js production client bundles (`.next/static/**`). Verify Vercel deployment compatibility. Create a clean, dedicated milestone commit on `main`.
* **Existing Files to Inspect or Extend:** `CURRENT_MASTER_EXECUTION_PLAN.md`, `packages/database/`, `apps/api/`, `apps/web/`.
* **Expected Files, Models, APIs & UI Areas:** Update canonical documentation.
* **Database Migration & Rollback Considerations:** Standard Git rollback if deployment anomalies occur.
* **Authorization & Tenant-Isolation Requirements:** N/A (documentation and build audit).
* **Automated Verification:**
  - `git status` shows clean working tree after commit.
  - `pnpm --filter @schoolos/web build` completes cleanly.
  - Client bundle audit confirms zero leakage of dev credentials or server secrets in `.next/static/**`.
* **Manual Acceptance Criteria:** Owner reviews commit diff and confirms Step 5E is locked.
* **Definition of Done:** Clean commit created on `main`; milestone locked.
* **Documentation Updates:** Lock Step 5E in `CURRENT_MASTER_EXECUTION_PLAN.md`.
* **Git Checkpoint Requirements:** `chore(release): lock step 5e gradebook and academic results milestone`
* **Next-Stage Prerequisite:** Implementation locked; readiness for Step 5F CBT.

---

## 5. Formal Readiness Declaration & Authorization Gate

This staged plan establishes a controlled, verified path for Step 5E implementation.

**Implementation remains strictly blocked.** No implementation code will be written, no schema will be modified, no migration will be generated, and no database will be mutated until the owner provides explicit authorization to proceed with **Stage 1 (Migration-History Remediation)**.

---

## 6. Phase 2, Step 3.7 — Owner-Led Browser Acceptance Record (1 December 2026)

- **Status:** **PASSED / OWNER-ACCEPTED**
- **Target Environment:** `schoolos_v2_staging` — **SchoolOS Access Test Academy (`SOAT`)** (`2026/2027 Academic Session • First Term • Senior Secondary 1 • Gold • ENG-SS1`)
- **Verified End-to-End Workflow:**
  1. **Gradebook Configuration (`/dashboard/gradebook-config`):** Created `Standard Secondary Scale` (`SOAT_5TIER`, `[0, 100]` default), Assessment Types (`CA`, `EXAM`, `CBT-EXAM`), 100% Cohort Weighting Matrix (`20%` / `50%` / `30%`), and Term Grading Policy binding; confirmed persistence across browser refresh.
  2. **Teacher Score Entry & Submission (`/portal/teacher/gradebook`):** Verified assigned teaching staff score entry, automatic total/grade computation, draft persistence, and submission (`SUBMITTED & LOCKED`).
  3. **Administrator Review, Approval & Publication (`/dashboard/gradebook-workflow`):** Inspected full cohort score matrix and audit log, approved submission, and published/sealed results with arm/class ranks.
  4. **Guardian & Student Portal Results (`/portal/guardian/results`, `/portal/student`, `/portal/student/results`):** Confirmed published scores, grades, remarks, and ranks appear accurately with strict ward/student isolation.
  5. **Official Student Academic Performance Report (`/dashboard/report-cards`):** Verified for `SOAT/2026/0001` (`PUBLISHED` status, component scores, total `81.0`, grade `A`, position `1`, teacher attribution, and Grading Scale Reference).
- **Checkpoint:** `main` @ `5dc788604809dd0ff07d0a32a9b11d767d1cfdf0` | Push Status: **Not verified** *(no Git operations performed)* | Next Roadmap Position: **CBT End-to-End Browser Acceptance** (`/dashboard/cbt/settings`).
