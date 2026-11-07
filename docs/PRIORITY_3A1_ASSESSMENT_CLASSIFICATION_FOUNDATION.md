# SchoolOS v2 — Priority 3A.1: Assessment Classification Foundation

**Status**: COMPLETED & SEALED  
**Date**: November 7, 2026  
**Scope**: Prerequisite Assessment Classification Foundation Prior to Priority 3B  
**Previous Checkpoint**: `9a438f7549a893bb1ae46166d525cdaaeccf99f6`  

---

## 1. Executive Summary & Objective

Priority 3A.1 establishes an authoritative, two-dimensional assessment classification foundation across SchoolOS v2. Prior to this milestone, the system identified assessments as CBT or Manual, but could not reliably distinguish Continuous Assessment (CA) from Paper Examinations without resorting to fragile text heuristics (e.g. matching "EXAM" or "FINAL" in titles).

This enhancement formalizes two completely independent, orthogonal dimensions:
1. **Assessment Category**: Continuous Assessment (`CONTINUOUS_ASSESSMENT`), Paper Examination (`PAPER_EXAMINATION`), or school-configured custom categories (e.g., `PRACTICAL`, `PROJECT`, `ORAL`).
2. **Delivery Method**: `MANUAL` (paper script / direct teacher score entry) vs. `CBT` (Computer-Based Testing Studio examination).

These dimensions are strictly separated: Continuous Assessment is never treated as synonymous with CBT, and Paper Examination is never treated as synonymous with Manual score entry.

---

## 2. Forensic Findings & Architectural Decision

### 2.1 Database Schema Inspection
Forensic inspection of the Prisma schema confirmed:
- `AssessmentType` (`acd_assessment_types`): Defines school-scoped assessment categories with `code`, `name`, `description`, `isSystem`, `isActive`, and unique index `[schoolId, code]`.
- `AssessmentComponent` (`acd_assessment_components`): Represents specific graded components (e.g., "CA 1", "Theory Exam") with `weight`, `maxScore`, and a mandatory foreign key `assessmentTypeId` referencing `AssessmentType`.
- `CBTExam` (`cbt_exams`): Optionally links to an `AssessmentComponent` via `assessmentComponentId` when an exam is administered via CBT Studio.

### 2.2 Non-Duplication Architecture
Rather than duplicating category strings on both `AssessmentType` and `AssessmentComponent` (which would introduce data drift and multi-table synchronization vulnerabilities):
- The `AssessmentType` model was extended with an additive, nullable `category String?` column and `@@index([category])`.
- `AssessmentComponent` authoritatively inherits its category through its mandatory link to `AssessmentType`.
- A component's `deliveryMethod` is authoritatively derived from the presence of an active `cbtExam` (`CBT` if linked, `MANUAL` if unlinked).
- For backward compatibility with legacy consumers, `deliveryMode` continues to be exposed as an alias of `deliveryMethod`.

```mermaid
erDiagram
    AssessmentType ||--o{ AssessmentComponent : defines
    AssessmentComponent ||--o| CBTExam : "optionally administered via"
    AssessmentComponent ||--o{ AssessmentScore : records
    AssessmentType {
        uuid id PK
        string code
        string name
        string category "Nullable: CONTINUOUS_ASSESSMENT | PAPER_EXAMINATION | Custom"
        uuid schoolId FK
    }
    AssessmentComponent {
        uuid id PK
        uuid assessmentTypeId FK
        decimal weight
        decimal maxScore
    }
    CBTExam {
        uuid id PK
        uuid assessmentComponentId FK
        string status
    }
```

---

## 3. Orthogonal Dimension Matrix

The system authoritatively supports all combinations across categories and delivery methods:

| Assessment Category | Delivery Method | Configuration & Ingestion Mechanics | Gradebook Representation |
|---|---|---|---|
| **Continuous Assessment (CA)** | **Manual** | Teacher enters paper quiz / assignment scores via matrix or bulk entry modal. Linked to CA type with no linked `CBTExam`. | Category Badge: `Continuous Assessment` (Green)<br>Delivery Badge: `Manual` (Slate) |
| **Continuous Assessment (CA)** | **CBT** | Administered via CBT Studio (e.g. Midterm CBT Quiz). Ingested automatically or synchronized via Stage 6 ingestion pipeline. | Category Badge: `Continuous Assessment` (Green)<br>Delivery Badge: `CBT` (Indigo) |
| **Paper Examination** | **Manual** | Traditional terminal paper examination scripts marked by teacher. Linked to Exam type with no linked `CBTExam`. | Category Badge: `Paper Examination` (Red)<br>Delivery Badge: `Manual` (Slate) |
| **Paper Examination** | **CBT** | Terminal examination administered via CBT Studio (e.g. Terminal CBT Exam). Linked to Exam type and linked to `CBTExam`. | Category Badge: `Paper Examination` (Red)<br>Delivery Badge: `CBT` (Indigo) |
| **Custom Category (e.g. Practical)** | **Manual / CBT** | School-configured custom assessment type (e.g. `PRACTICAL` for Physics lab). Administered manually or on CBT. | Category Badge: Custom Name (Purple)<br>Delivery Badge: `Manual` or `CBT` |
| **Unclassified (Historical)** | **Manual / CBT** | Pre-existing records where `category: null`. Preserved with zero text-matching guesswork. | Category Badge: `Unclassified` (Gray)<br>Delivery Badge: `Manual` or `CBT` |

---

## 4. Preservation of Historical Records & Administrative Tools

1. **Zero Silent Reclassification**: Pre-existing assessment types in the database retain `category: null`. The system displays them neutrally as `Unclassified` (`#badge-category-${id}`) without running regex or heuristic checks on `name` or `code`.
2. **Safe Administrative Classification**:
   - Added `PUT /api/v1/academics/assessment-types/:id` endpoint allowing school administrators to update or classify existing assessment types safely.
   - Added UI Edit Type modal in Gradebook Configuration (`#modal-edit-assessment-type`) enabling administrators to assign categories (`CONTINUOUS_ASSESSMENT`, `PAPER_EXAMINATION`, `PRACTICAL`, or custom categories) to unclassified historical types.
3. **Default Category Seeding**:
   - Added `POST /api/v1/academics/assessment-types/seed-defaults` endpoint to bootstrap standard `CA` (Continuous Assessment) and `EXAM` (Paper Examination) types for newly created or unseeded schools while preserving tenant boundaries.

---

## 5. Invariant & Results Engine Protections

- **Zero Calculation Drift**: The Results Engine (`ResultsEngineService`) computes student grades, letter grades, GPAs, and standard competition rankings ($1, 2, 2, 4$) strictly using component `weight` and `maxScore`. The addition of `category` does not alter any calculation formulas.
- **Tenant Isolation**: All operations strictly enforce `tenantId` and `schoolId` ownership. Cross-school or foreign tenant requests are rejected with `HTTP 403 Forbidden` or `HTTP 404 Not Found`.

---

## 6. Comprehensive Verification Ledger

### 6.1 Priority 3A.1 Acceptance Suite (10/10 PASS)
Executed via `apps/api/test/priority-3a1-assessment-classification.e2e.test.js` against an isolated disposable database clone:

| # | Test Scenario | Expected Behavior | Result |
|---|---|---|---|
| 1 | School-Specific Category Configuration & Defaults | CA and EXAM seeded; custom category `PRACTICAL` created. | PASS |
| 2 | Cross-School & Cross-Tenant Security Isolation | Foreign school rejected with HTTP 403. | PASS |
| 3 | Manual CA Component & Score Entry | CA — Manual represented with category badge and saved as `ScoreProvenance.MANUAL`. | PASS |
| 4 | Manual Paper Examination Component & Score Entry | Paper Examination — Manual represented with category badge and saved as `ScoreProvenance.MANUAL`. | PASS |
| 5 | CBT CA Classification & Ingestion | Component linked to CBT Exam cleanly transitions delivery method to `CBT` while retaining category `CONTINUOUS_ASSESSMENT`. | PASS |
| 6 | CBT Paper Examination (Terminal CBT Exam) | Terminal Exam on CBT independently represents category `PAPER_EXAMINATION` and delivery `CBT`. | PASS |
| 7 | Custom School Category Component | Custom category `PRACTICAL` preserved and displayed without enum restrictions. | PASS |
| 8 | Compatibility with Unclassified Historical Records | Historical record with `category: null` displays `Unclassified` with zero text-matching guesswork. | PASS |
| 9 | Administrative Safe Classification of Historical Records | Admin safely classifies historical record via PUT without data corruption. | PASS |
| 10 | Results Engine Calculation & Ranking Regression | Full end-to-end draft save, submit, approve, and publish workflow verified with exact grade and ranking invariants. | PASS |

### 6.2 Full Monorepo Regression Ledger (72/72 PASS)

```text
========================================================================================
TEST SUITE                                       PASS / TOTAL   RESULT    STATUS
========================================================================================
1. apps/api/test/priority-3a1-assessment-class.   10 / 10     100%     PASS (NEW)
2. apps/api/test/priority-3a-stage1.e2e.test.js      8 / 8       100%     PASS
3. apps/api/test/priority-3a-stage2.e2e.test.js      8 / 8       100%     PASS
4. apps/api/test/priority-3a-stage3.e2e.test.js      8 / 8       100%     PASS
5. apps/api/test/teacher-gradebook.e2e.test.js      22 / 22     100%     PASS
6. apps/api/test/cbt-gradebook-stage6.integration.js 16 / 16     100%     PASS
----------------------------------------------------------------------------------------
TOTAL REGRESSION LEDGER                             72 / 72     100%     PASS (ALL PASS)
========================================================================================
```

### 6.3 Static Typing & Build Verification
- **Web Typecheck** (`pnpm --filter @schoolos/web exec tsc --noEmit`): 0 errors, Exit code 0.
- **API Build** (`pnpm --filter @schoolos/api build`): 0 errors, Exit code 0.
- **Database Build** (`pnpm --filter @schoolos/database build`): 0 errors, Exit code 0.

### 6.4 Database Integrity & Protection
- `schoolos_v2_dev`: Pristine at 21 public tables. 0 migrations applied.
- `schoolos_v2_test`: 46 public tables. Versioned additive migration applied cleanly.
- Residual disposable databases: Exactly 0.

