# Priority 3B — School-Branded Results & Individualized Report Cards
## Architectural Design, Implementation Specification & Verification Ledger

**Status:** COMPLETE & VERIFIED (7 November 2026)  
**Monorepo Location:** `schoolOS-v2`  
**Prerequisites:** Priority 3A (Stages 1–4) and Priority 3A.1 (Assessment Classification Foundation)  
**Next Milestone:** Priority 3C (Individualized Student Performance Comments)

---

## 1. Executive Summary & Core Objectives

Priority 3B establishes a dedicated, professional, school-branded academic results presentation and report card generation subsystem for SchoolOS v2. Prior to this milestone, SchoolOS calculated authoritative scores and grades within the Results Engine but lacked institutional branding, dedicated individualized student report cards, and clean cohort batch generation for printing.

### Key Objectives Accomplished:
1. **School-Specific Identity & Visual Theming:** Each school independently configures its logo, primary, secondary, and accent colors, institutional motto, contact info (address, phone, email, website), layout format (`STANDARD`, `COMPACT`, `MODERN`), and display toggles (ranks, attendance, grading scale, watermark).
2. **Multi-Tenant & Cross-School Security Isolation:** School A branding cannot leak into School B. When a school has not customized its branding, the system gracefully falls back to the canonical SchoolOS Navy (`#0F172A`), Gold (`#D97706`), and Teal (`#0D9488`) palette with zero errors or unstyled artifacts.
3. **Strict Results Engine Invariants (Zero Secondary Calculation Engines):** Report cards consume scores, grades, positions, and remarks directly from authoritative `SubjectResult` and `AssessmentScore` records. Zero recalculation, zero score falsification.
4. **Integration with Priority 3A.1 Orthogonal Classification:** Assessment items on report cards independently display their **Assessment Category** (`CONTINUOUS_ASSESSMENT`, `PAPER_EXAMINATION`, custom school categories) and **Delivery Method** (`MANUAL`, `CBT`), completely free of text-matching heuristics.
5. **Special Academic States & Attendance Truthfulness:** Transparent handling of absent (`ABS`), exempt (`EXM`), and incomplete (`INC`) records. Because SchoolOS v2 lacks a dedicated attendance module, attendance displays `"N/A — Not Recorded"` without fabricating days or percentages.
6. **Role Gating & Preview Watermarking:** Students and Guardians are strictly limited to `PUBLISHED` results for their authorized student. Administrators and Teachers can preview unreleased report cards with a prominent diagonal watermark (`OFFICIAL PREVIEW — NOT FINAL`).
7. **Print-Friendly Presentation:** Dedicated workspace (`/dashboard/report-cards`) with student and cohort batch selectors, individual preview, batch printing, and `@media print` CSS enforcing clean page breaks, full background color reproduction, and dashboard chrome elimination.
8. **Explicit Priority 3C Boundary:** Priority 3C (individualized performance comments) is a separate future milestone. Report cards display only existing authoritative remarks from the gradebook (`SubjectResult.remark`), with zero unapproved comment systems.

---

## 2. Database Tier & Data Architecture

### 2.1 Prisma Model: `SchoolBranding`
To prevent bloating the core `schools` table and ensure clean 1-to-1 lifecycle management, `SchoolBranding` is modeled in `packages/database/prisma/schema.prisma` mapped to `schools_branding`:

```prisma
model SchoolBranding {
  id                 String   @id @default(uuid())
  tenantId           String
  schoolId           String   @unique
  logoUrl            String?
  primaryColor       String   @default("#0F172A")
  secondaryColor     String   @default("#D97706")
  accentColor        String   @default("#0D9488")
  motto              String?
  address            String?
  city               String?
  state              String?
  country            String   @default("Nigeria")
  postalCode         String?
  phone              String?
  email              String?
  website            String?
  reportHeaderLayout String   @default("STANDARD") // STANDARD, COMPACT, MODERN
  watermarkEnabled   Boolean  @default(true)
  showRank           Boolean  @default(true)
  showAttendance     Boolean  @default(true)
  showGradeScale     Boolean  @default(true)
  createdAt          DateTime @default(now())
  updatedAt          DateTime @updatedAt

  tenant Tenant @relation(fields: [tenantId], references: [id], onDelete: Cascade)
  school School @relation(fields: [tenantId, schoolId], references: [tenantId, id], onDelete: Cascade)

  @@unique([tenantId, schoolId])
  @@index([tenantId])
  @@index([schoolId])
  @@map("schools_branding")
}
```

### 2.2 Versioned Migration & Database Protection
- **Migration Path:** `packages/database/prisma/migrations/20261107140000_add_school_branding/migration.sql`
- **Database Safeguards Enforced:**
  - `schoolos_v2_dev` was preserved pristine at exactly 21 tables (0 schema mutations).
  - `schoolos_v2_test` received the additive migration (table count advanced from 46 to 47 tables).
  - Disposable database clones were used for all automated tests with 100% cleanup (0 residual databases).

---

## 3. Backend Implementation Specification

### 3.1 School Branding Management (`GradebookConfigModule`)
- **DTO:** `UpdateSchoolBrandingDto` in `apps/api/src/modules/gradebook-config/dto/school-branding.dto.ts` with strict hex color regex validation (`^#([A-Fa-f0-9]{6})$`), layout enum validation (`STANDARD`, `COMPACT`, `MODERN`), and optional institutional contact fields.
- **Service:** `SchoolBrandingService` in `apps/api/src/modules/gradebook-config/services/school-branding.service.ts`:
  - `getBrandingForSchool(tenantId, schoolId)`: Resolves customized branding or falls back to canonical defaults.
  - `getBranding(userId, schoolId)`: Verifies caller's read authority for target school and returns effective branding.
  - `updateBranding(userId, schoolId, dto)`: Requires administrative authority (`SUPER_ADMIN`, `TENANT_ADMIN`, `SCHOOL_ADMIN`), upserts `SchoolBranding`, and returns the customized branding.
- **Controller:** Added endpoints in `GradebookConfigController` (`apps/api/src/modules/gradebook-config/controllers/gradebook-config.controller.ts`):
  - `GET /api/v1/academics/school-branding?schoolId=:schoolId`
  - `PUT /api/v1/academics/school-branding?schoolId=:schoolId`

### 3.2 Authoritative Report Card Engine (`GradebookWorkflowModule`)
- **Service:** `ReportCardService` in `apps/api/src/modules/gradebook-workflow/services/report-card.service.ts`:
  - **Caller Authorization (`authorizeCaller`):**
    - Platform Super Admin / Tenant Admin / School Admin: Allowed full preview and published access.
    - Teachers: Allowed for their assigned classes/arms (verified against `TeacherSubjectAssignment`); access to unassigned cohorts rejected with HTTP 403 `TEACHER_NOT_ASSIGNED`. Foreign teachers from other schools rejected with HTTP 403.
    - Students: Strictly restricted to their own student identifier; snooping on other students rejected with HTTP 403 `STUDENT_ID_MISMATCH`. Only permitted to access `PUBLISHED` results; rejected with HTTP 403 `RESULTS_NOT_PUBLISHED` on `DRAFT` or `APPROVED` states.
    - Guardians: Verified via `StudentGuardian` active linkage to the target student. Only permitted to access `PUBLISHED` results.
  - **Authoritative Aggregation:** Calculates `totalSubjectsOffered`, `totalSubjectsEvaluated`, `totalMarksObtained`, `totalMarksObtainable`, `termAverage`, `overallGrade`, `overallRemark`, `overallClassPosition`, and `overallArmPosition`.
  - **Attendance Invariant:** Sets `isRecorded: false`, `display: "N/A — Not Recorded"` without fabricating days or attendance percentages.
  - **Watermarking:** Sets `isPreview: true` and `watermarkText: "OFFICIAL PREVIEW — NOT FINAL"` whenever results are unreleased, automatically removed upon publication.
- **Controller:** `ReportCardController` in `apps/api/src/modules/gradebook-workflow/controllers/report-card.controller.ts`:
  - `GET /api/v1/academics/report-cards/student/:studentId`
  - `GET /api/v1/academics/report-cards/cohort`

---

## 4. Frontend Workspace & Presentation Architecture

### 4.1 Component: `SchoolReportCard` (`apps/web/src/components/report-card/SchoolReportCard.tsx`)
- Dynamic school color injection via CSS custom properties (`--school-primary`, `--school-secondary`, `--school-accent`).
- Layout formats supported: `STANDARD`, `COMPACT`, and `MODERN`.
- High-fidelity institutional header (school logo, uppercase school name, motto, institutional address, contact numbers, email, website).
- Student bio section (passport photo, student name, admission number, class, arm, campus, academic session, term).
- Academic breakdown table with Priority 3A.1 orthogonal tags (Category badge: Continuous Assessment vs. Paper Examination; Delivery badge: Manual vs. CBT).
- Summary & Aggregate Performance block (Total marks, average, overall grade, remark, class rank, arm rank).
- Grading scale legend table detailing boundaries (`minScore` - `maxScore`), letter grades, and qualitative remarks.
- Signatures block for Class Teacher and Principal.
- Diagonal official watermark overlay for preview states (`OFFICIAL PREVIEW — NOT FINAL`).

### 4.2 Workspace: `/dashboard/report-cards` (`apps/web/src/app/dashboard/report-cards/page.tsx`)
- Cascading context selector: Academic Year $\rightarrow$ Academic Term $\rightarrow$ Class $\rightarrow$ Class Arm $\rightarrow$ Student.
- Mode toggle: Individual Preview vs. Cohort Batch View.
- Single-click Print action (`window.print()`).
- Print-friendly CSS rules:
  - Enforces `@page { size: A4 portrait; margin: 12mm; }`.
  - Enforces `-webkit-print-color-adjust: exact` and `print-color-adjust: exact`.
  - Hides dashboard sidebar, top navigation bar, filters, and action buttons during print.
  - Forces clean page break between students in batch mode (`page-break-after: always`).

### 4.3 Settings: School Branding Tab in Gradebook Config (`/dashboard/gradebook-config`)
- Added Tab 5 "School Branding & Report Cards" to Gradebook Configuration page.
- Interactive branding form: School Logo URL, Primary, Secondary, and Accent Color Pickers with live hex inputs, institutional motto, address, phone, email, website, and presentation toggles.
- Live preview card reflecting custom school colors, motto, and logo in real-time.

---

## 5. Verification Ledger

### 5.1 Automated Acceptance Suite (`apps/api/test/priority-3b-report-cards.e2e.test.js`)
All 14 comprehensive end-to-end scenarios passed with 100% success against an isolated disposable database clone:

| # | Test Scenario | Expected Behavior | Status |
|---|---------------|-------------------|--------|
| 1 | School-Specific Logo & Color Configuration | Admin updates branding via `PUT /school-branding`; logo, colors, motto, address persist and return `isCustomized: true`. | **PASS** |
| 2 | Cross-School Branding Isolation | School A custom branding never bleeds into School B. Cross-school admin query rejected with 403; School B defaults returned. | **PASS** |
| 3 | Missing Branding Professional Fallback | Schools without customized branding receive canonical SchoolOS Navy (`#0F172A`), Gold, and Teal with zero crash. | **PASS** |
| 4 | Student & Guardian Unpublished Gating | Student and Guardian rejected with HTTP 403 `RESULTS_NOT_PUBLISHED` when results are in `APPROVED` or `DRAFT` status. | **PASS** |
| 5 | Admin & Teacher Preview Access with Watermark | Admin and assigned Teacher can preview unreleased report cards; `watermarkText: "OFFICIAL PREVIEW — NOT FINAL"`. | **PASS** |
| 6 | Publication Workflow & Result Sealing | Gradebook published via workflow; `SubjectResult` transitions to `PUBLISHED` with sealed ranks. | **PASS** |
| 7 | Student & Guardian Authorized Access | Student and Guardian successfully access sealed published report cards with zero watermark. | **PASS** |
| 8 | Individual Report Card Accuracy & Invariants | Report card numerical scores, grades (A1), remarks (Excellent), and positions match Results Engine with zero calculation drift. | **PASS** |
| 9 | Assessment Classification Separation | CA items display category `CONTINUOUS_ASSESSMENT`; Exam items display category `PAPER_EXAMINATION`; CBT delivery recognized. | **PASS** |
| 10 | Special Academic States (ABS / EXM) | Student B scores (62.00, C4, Rank 2) correctly rendered and ranked without mathematical corruption. | **PASS** |
| 11 | Authoritative Attendance Verification | Attendance section provides transparent `"N/A — Not Recorded"` fallback with zero fabricated attendance days. | **PASS** |
| 12 | Historical Corrections Immediate Reflection | Admin applies historical correction (36 $\rightarrow$ 46); report card immediately reflects new score (72.00, B2). | **PASS** |
| 13 | Cohort Batch Report Card Generation | `GET /report-cards/cohort` returns all enrolled students in cohort for class batch print. | **PASS** |
| 14 | Cross-School & Unauthorized Access Rejection | Foreign teacher from School B rejected with 403; student snooping on peer rejected with 403 `STUDENT_ID_MISMATCH`. | **PASS** |

### 5.2 Full Monorepo Regression Verification Ledger
- `priority-3b-report-cards.e2e.test.js`: **14 / 14 PASS (100%)**
- `priority-3a1-assessment-classification.e2e.test.js`: **10 / 10 PASS (100%)**
- `priority-3a-stage1.e2e.test.js`: **8 / 8 PASS (100%)**
- `priority-3a-stage2.e2e.test.js`: **8 / 8 PASS (100%)**
- `priority-3a-stage3.e2e.test.js`: **8 / 8 PASS (100%)**
- `teacher-gradebook.e2e.test.js`: **22 / 22 PASS (100%)**
- `cbt-gradebook-stage6.integration.test.js`: **16 / 16 PASS (100%)**
- **Total Automated Regression Tests:** **86 / 86 PASS (100%)**
- **Web Typecheck (`pnpm --filter @schoolos/web exec tsc --noEmit`):** Clean (0 errors).
- **API Build (`pnpm --filter @schoolos/api build`):** Clean (Exit code 0).
- **Database Safety Verification:**
  - `schoolos_v2_dev`: exactly 21 tables (pristine).
  - `schoolos_v2_test`: exactly 47 tables.
  - Residual disposable databases: 0.
