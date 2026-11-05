# SchoolOS v2 — Priority 3A Stage 1 Design & Implementation Specification: Dedicated Gradebook Portal

## 1. Context & Architectural Objectives

In accordance with owner authorization for **Priority 3A Stage 1**, this specification establishes the design, access control boundaries, component classification logic, and verification criteria for the dedicated Gradebook portal route:

`/dashboard/teacher-gradebook`

### Key Design Mandates
1. **Reuse Existing Score Infrastructure:** Do not duplicate or create a second score matrix or calculation engine. The portal serves as a top-level academic context selector that embeds and drives the existing authoritative `GradebookScoreMatrix`.
2. **Strict Multi-Role Access Control:**
   - **Teachers:** Restricted to their active school, active academic assignments, assigned subjects, and applicable class/arm allocations. The backend remains strictly authoritative (`authorizeTeacherAccess` in `TeacherGradebookService`).
   - **Administrators (`SUPER_ADMIN`, `TENANT_ADMIN`, `SCHOOL_ADMIN`):** Direct access to inspect and record scores for any active class, arm, and subject in their authorized school without requiring a `TeacherSubjectAssignment` record.
   - **Principals:** Users holding only the `PRINCIPAL` role are strictly denied administrative authority over Gradebooks and remain subject to teacher assignment restrictions.
   - **Cross-School Isolation:** Zero cross-school or cross-tenant data leakage.
3. **Authoritative Component Identification:**
   - **CBT-Linked:** Identified authoritatively when an `AssessmentComponent` has a non-null relation to `CBTExam` (`cbtExam !== null`). Delivery mode: `CBT`.
   - **Manual Assessments:** All non-CBT components (`cbtExam === null`) where scores are entered manually by teachers or administrators. Delivery mode: `MANUAL`.
   - **Text-Matching Elimination & Unresolved Gap:** Heuristic keyword matching (`EXAM`, `FINAL`, `CA`) was strictly eliminated as unauthoritative. Because the current schema lacks an explicit attribute or enum distinguishing "Paper Examinations" from other manually entered continuous assessments (tests, quizzes, projects, midterms), the system strictly avoids guessing. The sub-classification of manual assessments is recorded as an unresolved future requirement for a separately authorized phase.
   - **Zero Schema Migrations:** All classifications are derived from existing relations. Zero database migrations are introduced.

---

## 2. Interface Design & Route Architecture

### A. Route: `/dashboard/teacher-gradebook`
A dedicated workspace featuring:
1. **Academic Context Filter Bar:**
   - **School Context:** Fixed to active authorized school.
   - **Academic Year Selector:** Defaults to active/current academic year.
   - **Term Selector:** Filters terms belonging to the selected academic year; defaults to current term.
   - **Class Selector:**
     - For Teachers: Filtered strictly to classes where the teacher holds an active assignment.
     - For Admins: Lists all active classes in the school.
   - **Class Arm Selector (Conditional):**
     - Automatically adapts based on whether the selected class has arms.
     - If the class has arms: lists applicable arms (or class-wide if authorized).
     - If the class has NO arms: arm selector is cleanly hidden or displays `No Arms (Class-Wide)`.
   - **Subject Selector:**
     - For Teachers: Filtered strictly to subjects assigned to the teacher for the selected class/arm.
     - For Admins: Lists active subjects for the selected class/cohort.
2. **State Machine & View Container:**
   - **Unselected State:** Informative guidance prompt directing the user to select an academic context.
   - **Loading State:** Non-blocking spinner with brand teal accent.
   - **Empty State:** Distinct alerts if teacher has no assignments in the school or if no students are enrolled in the cohort.
   - **Unauthorized State:** Clear error banner if a user attempts to access an unauthorized cohort.
   - **Active Matrix State:** Embeds `GradebookScoreMatrix` with passed props `(schoolId, academicYearId, termId, classId, classArmId, subjectId)`.
3. **Styling & Theme:**
   - Full dark and light mode compliance using SchoolOS design tokens (`--bg-primary`, `--navy-surface`, `--gold-primary`, `--teal-primary`).
   - Responsive layout adapting gracefully from desktop wide screens to mobile viewports.

---

## 3. Backend API Enhancements

### A. Context Options Endpoint
To avoid client-side guessing and eliminate multi-step waterfall fetching, provide a dedicated, securely scoped context discovery endpoint:

`GET /api/v1/academics/teacher-gradebook/context-options?schoolId=:schoolId&academicYearId=:academicYearId`

**Authorization:**
- Authenticates caller via `JwtAuthGuard`.
- Resolves tenant and school membership.
- For Administrators (`SUPER_ADMIN`, `TENANT_ADMIN`, `SCHOOL_ADMIN`):
  - Returns all active academic years, terms, classes with their arms, and subjects in the school.
- For Teachers (non-administrators):
  - Queries active `TeacherSubjectAssignment` records for the user in the school.
  - Returns only academic years, terms, classes, arms, and subjects where the teacher has active assignments.
- For Principal-only callers:
  - Restricted to teacher assignments; denied administrative school-wide discovery.

### B. Component Delivery Mode Reflection
In `TeacherGradebookRepository.getApplicableComponents`:
- Include `cbtExam: { select: { id: true, title: true, status: true } }`.
- Decorate components with `cbtExam` and authoritative `deliveryMode`:
  - `CBT` if `cbtExam !== null`
  - `MANUAL` if `cbtExam === null` (all non-CBT assessments with manual score entry).
- Zero text heuristics or string guesses. Badges in `GradebookScoreMatrix`: `CBT Exam` for CBT-linked components and `Manual Entry` for manual components.

---

## 4. Verification & Acceptance Criteria

### Test Card Matrix

| Card ID | Actor | Scenario | Expected Result |
| :--- | :--- | :--- | :--- |
| **TC-P3A1-01** | Teacher | Authorized teacher navigates to `/dashboard/teacher-gradebook`. | Context selectors populate only assigned academic years, classes, arms, and subjects. Selecting cohort renders `GradebookScoreMatrix`. |
| **TC-P3A1-02** | Teacher | Component delivery mode inspection. | Non-CBT components return `deliveryMode: 'MANUAL'` with `cbtExam: null`. CBT component returns `deliveryMode: 'CBT'` with valid `cbtExam` object. |
| **TC-P3A1-03** | Teacher | Teacher attempts to request an unauthorized cohort via query parameters or direct API request. | Backend rejects request with HTTP 403 `TEACHER_NOT_ASSIGNED`. Frontend displays unauthorized state. |
| **TC-P3A1-04** | School Admin | School Admin navigates to `/dashboard/teacher-gradebook` without holding any teacher assignment. | Admin directly accesses and selects any active class, arm, and subject in their authorized school. |
| **TC-P3A1-05** | School Admin | School Admin attempts to access a different school's Gradebook. | Backend rejects with HTTP 403 / 404. Cross-school access strictly prevented. |
| **TC-P3A1-06** | Principal | Principal-only user (without `SCHOOL_ADMIN` or assignment) attempts to access Gradebook portal. | Denied administrative authority; cannot view or mutate cohort scores without assignment. |
| **TC-P3A1-07** | Either | Class without arms selected. | Arm selector hides or defaults to class-wide; matrix loads all class students cleanly. |
| **TC-P3A1-08** | Either | Class with multiple arms selected. | Arm selector displays arms (e.g. Gold Arm, Silver Arm); selecting an arm scopes student roster strictly to that arm. |

---

## 5. Verification Evidence & Acceptance Summary

### A. Automated Integration & Security E2E Battery
- **Test Suite:** `apps/api/test/priority-3a-stage1.e2e.test.js`
- **Execution Target:** Isolated disposable clone `schoolos_v2_disposable_p3a1`
- **Outcome:** **8 / 8 PASS (100%)**
  - `TC-P3A1-01` (Teacher Context Discovery): Scoped strictly to SS1 Gold Math (**PASS**)
  - `TC-P3A1-02` (Component Delivery Mode): Authoritatively distinguished CBT vs MANUAL without text heuristics (**PASS**)
  - `TC-P3A1-03` (Unauthorized Cohort Rejection): Teacher requesting Silver Arm rejected with HTTP 403 `TEACHER_NOT_ASSIGNED` (**PASS**)
  - `TC-P3A1-04` (Admin Direct Access): School Admin accesses cohort matrix directly without a teacher assignment (**PASS**)
  - `TC-P3A1-05` (Principal Boundary): Principal-only user denied administrative Gradebook authority (**PASS**)
  - `TC-P3A1-06` (Cross-School Boundary): Admin from School A2 attempting School A1 rejected with HTTP 403 (**PASS**)
  - `TC-P3A1-07` (Armless Class): JSS1 loads Isaac Newton and armless components cleanly (**PASS**)
  - `TC-P3A1-08` (Manual Score Entry & Results Engine): Manual score saved with `MANUAL` provenance and audit log verified (**PASS**)

### B. Genuine Chrome CDP Browser Acceptance Walkthrough
- **Test Suite:** `scripts/execute-p3a1-browser-acceptance.js`
- **Execution Mode:** Headless Chrome via DevTools Protocol (port 9333) against disposable database `schoolos_v2_disposable_p3a1_browser`
- **Outcome:** **4 / 4 PASS (100%)**
  - **Scenario 1 (School Admin Entry & Matrix Badges):**
    - Navigated from `/dashboard` via "Score Entry Gradebook" button to `/dashboard/teacher-gradebook`.
    - Full cascading selectors: selected 2026/2027 Academic Session, First Term, Senior Secondary 1, Gold Arm, Mathematics.
    - Matrix loaded with student Marie Curie.
    - Verified delivery mode badges in column headers: `[CBT Exam, Manual Entry]` (unsupported `Paper Exam` heuristic strictly absent).
    - Screenshot Artifact: `P3A_STAGE1_01_admin_portal_matrix.png`. (**PASS**)
  - **Scenario 2 (Class Without Arms Support):**
    - Selected Junior Secondary 1 (JSS1).
    - Verified Class Arm selector automatically omitted.
    - Selected English Language; matrix loaded with student Isaac Newton.
    - Screenshot Artifact: `P3A_STAGE1_02_admin_no_arms_matrix.png`. (**PASS**)
  - **Scenario 3 (Teacher Alpha Scoped Access):**
    - Authenticated as Teacher Alpha. Navigated to `/dashboard/teacher-gradebook`.
    - Selectors strictly restricted to assigned cohort: Class only SS1, Arm only Gold Arm, Subject only Mathematics.
    - Matrix loaded for assigned cohort.
    - Screenshot Artifact: `P3A_STAGE1_03_teacher_scoped_matrix.png`. (**PASS**)
  - **Scenario 4 (Principal Skinner Role Boundary Enforcement):**
    - Authenticated as Principal Skinner (Principal-only, no admin role, no teaching assignments).
    - Navigated to `/dashboard/teacher-gradebook`.
    - Boundary enforced: displayed warning banner "No Active Teaching Assignments Found" and blocked score entry.
    - Screenshot Artifact: `P3A_STAGE1_04_principal_denied_portal.png`. (**PASS**)

### C. Database Safety & Teardown
- Disposable databases `schoolos_v2_disposable_p3a1` and `schoolos_v2_disposable_p3a1_browser` completely dropped with zero residue.
- Protected database `schoolos_v2_dev` verified pristine at 21 tables.
- Protected database `schoolos_v2_test` verified pristine at 46 tables and 17 migration rows.
- Zero Prisma migrations executed.
- Background API daemon restored on port 3005 connected to `schoolos_v2_test`.

---

## 6. Scope Correction & Unresolved Classification Gap Analysis

1. **Delivery Mode Correction:**
   - Forensic analysis of `AssessmentType` and `AssessmentComponent` confirmed that the data model possesses only user-definable string codes/names (`code`, `name`) and an optional 1:1 relation to `CBTExam`.
   - The initial text-matching heuristic (`EXAM`, `FINAL`) was unauthoritative and has been fully removed.
   - The delivery mode is now authoritatively governed by the presence of a linked CBT exam:
     - `cbtExam !== null` $\implies$ `'CBT'`
     - `cbtExam === null` $\implies$ `'MANUAL'`
   - Table column header badges now render `'CBT Exam'` for CBT assessments and `'Manual Entry'` for manual assessments. The speculative `'Paper Exam'` badge is completely eliminated.
2. **Unresolved Data Model Gap:**
   - An explicit, schema-level distinction between *Paper Examination* and *Continuous Assessment* (e.g. assignments, quizzes, practicals, projects, term exams) does not exist in the current database schema without schema migrations.
   - Per explicit instruction, this classification gap is documented as an unresolved future requirement for a separately approved phase and was not guessed or improvised.


