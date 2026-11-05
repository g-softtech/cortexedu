# SchoolOS v2 — Priority 3A Stage 2 Design & Implementation Specification: Score Matrix Ergonomics, Bulk Entry & Keyboard Navigation

## 1. Context & Architectural Objectives

In accordance with owner authorization for **Priority 3A Stage 2** and its subsequent **Final Integrity Reconciliation**, this specification details the design, behavioral contracts, error-prevention mechanisms, keyboard ergonomics, concurrency controls, and comprehensive verification evidence for score matrix enhancements within:

`/dashboard/teacher-gradebook`

### Key Design Mandates
1. **Preserve Existing Score Infrastructure & Provenance:**
   - Reuse the authoritative score persistence pipeline, `ScoreAuditLog` records, `ResultsEngineService` recalculations, and concurrency mechanisms.
   - Maintain strict `MANUAL`, `CBT`, and `CBT_MANUAL_OVERRIDE` provenance transitions.
   - Zero modifications to protected databases (`schoolos_v2_dev` and `schoolos_v2_test`).
   - Zero schema migrations or alterations.
2. **Keyboard Navigation Ergonomics:**
   - Rapid score entry using `Enter` or `ArrowDown` to navigate down student rows within the same assessment component column.
   - `ArrowUp` navigates up student rows within the same column.
   - Strict boundary clamping: `ArrowUp` on row 0 stays on row 0; `Enter` / `ArrowDown` on the final row stays on the final row without jumping columns, blurring, or wrapping.
   - Standard browser accessibility preserved: `Tab` / `Shift+Tab` navigates across components/controls; non-score inputs remain unintercepted.
   - High-visibility focus indicators: brand teal focus ring (`#14B8A6`, `rgba(20, 184, 166, 0.5)`).
3. **Safe Bulk Score Entry & Overwrite Protection:**
   - Dedicated modal (`GradebookBulkScoreModal.tsx`) with component selector, start student selector, roster preview table, and paste area.
   - Real-time client-side bounds checking: `[0, maxScore]`, non-numeric rejection, negative value rejection, real-time error banner, and strictly disabled Apply button while errors exist.
   - Blank vs Zero distinction: blank lines (`""`) remain unentered / null; numeric zero (`0` / `0.00`) is recorded as a valid 0.
   - Preserves `ABS` (Absent) and `EXM` (Exempt) semantics and tokens.
   - Overwrite safety toggle (`#chk-bulk-overwrite`, default `false`): existing non-blank scores are marked `SKIPPED` and protected from accidental replacement until explicitly toggled on by the teacher.
   - Multi-row / tab-separated clipboard paste handler intercepts multi-line or tab paste into any matrix score cell and pre-populates the bulk modal.
4. **Backend Authority, Concurrency Safety & Autosave Mutex:**
   - Save draft endpoint verifies teacher authorization, class-row mutex locks, and optimistic concurrency versioning.
   - Concurrency mutex on autosave (`isSavingRef` and `saveQueuedRef`) strictly prevents overlapping requests.
   - Stale edit prevention: `matrixDataRef.current` is updated with backend-returned `updatedVersions` immediately upon draft save, ensuring queued saves never submit stale version numbers.
   - Confirmation banner reflects backend-confirmed persistence (`All changes saved to server`), not merely local optimistic state.
   - Failed or partially rejected saves are never displayed as successfully saved.
   - Stale edits return HTTP 409 `STALE_RECORD_CONFLICT`.
   - Submissions locked return HTTP 409 `GRADEBOOK_LOCKED`.
   - Idempotent re-saves produce zero duplicate `ScoreAuditLog` records.

---

## 2. Component Implementation Details

### A. Bulk Score Entry Modal (`apps/web/src/components/gradebook/GradebookBulkScoreModal.tsx`)
- **Component & Student Alignment:**
  - Component selector dropdown (`#select-bulk-component`) allows switching target assessment components within the modal.
  - Start student selector dropdown (`#select-bulk-start-student`) allows starting paste from any student in the alphabetical roster.
- **Overwrite Safety Toggle:**
  - Checkbox (`#chk-bulk-overwrite`, default unchecked `false`).
  - When unchecked, students who already have recorded scores are tagged with a warning badge `SKIPPED` and are omitted from applied updates.
  - When checked, existing scores transition to `VALID` (Will Overwrite) and can be updated in bulk.
- **Live Validation & Status Badges:**
  - Evaluates each row against target component `maxScore`, numeric syntax, and special tokens (`ABS`, `EXM`).
  - Live summary badges:
    - `#badge-bulk-valid-count`: Count of rows that will apply.
    - `#badge-bulk-skipped-count`: Count of protected rows skipped.
    - `#badge-bulk-blank-count`: Count of blank lines.
    - `#badge-bulk-error-count`: Count of validation errors.
  - Prominent red alert banner (`#bulk-error-banner`) detailing exact errors and row numbers.
  - `#btn-bulk-apply` is strictly disabled whenever `errorCount > 0` or `validCount === 0`.
- **Quick Fill Tools:**
  - Fill Blanks with Zero / ABS / EXM helper button.
  - Clear paste area button.

### B. Score Matrix Ergonomics (`apps/web/src/components/gradebook/GradebookScoreMatrix.tsx`)
- **Toolbar & Column Triggers:**
  - `#btn-bulk-score-entry` button in matrix toolbar.
  - Column header `#btn-bulk-entry-${comp.id}` icon button on each assessment component header to launch bulk entry directly targeted to that column.
- **Keyboard Navigation Handler (`handleScoreKeyDown`):**
  - Intercepts `Enter`, `ArrowDown`, and `ArrowUp` on `.score-matrix-input`.
  - Determines student index in the sorted roster and focuses the matching cell in the same column.
  - Clamps boundaries strictly: does not wrap or defocus.
- **Clipboard Paste Interception (`handleScorePaste`):**
  - Listens for `onPaste` on any score cell.
  - Detects newline (`\n`, `\r`) or tab (`\t`) characters.
  - Intercepts event, pre-fills the bulk entry modal with pasted text and target component/student index, and opens the modal.
- **Autosave Mutex & Backend-Confirmed Confirmation Banner:**
  - `isSavingRef` and `saveQueuedRef` serialize sequential autosaves, preventing competing in-flight requests and ensuring version bumps are received before queued saves execute.
  - Structured `bulkNotice` tracks `{ text, isSaving, isSuccess, isError }`.
  - When bulk entry is applied: displays `Bulk score entry applied for X students. Autosaving to server...` with spinning icon.
  - When backend responds HTTP 200: transitions to `Bulk score entry applied for X students. All changes saved to server.` with emerald checkmark.
  - If backend rejects: transitions to error alert detailing the failure message.
- **High-Visibility Focus Indicators:**
  - CSS rule `.score-matrix-input:focus` with teal focus ring (`border-color: #14B8A6`, `box-shadow: 0 0 0 2px rgba(20, 184, 166, 0.5)`).

### C. Autosave Pill Status Indicator (`apps/web/src/components/gradebook/GradebookAutosavePill.tsx`)
- Renders status (`SAVED`, `SAVING`, `UNSAVED`, `CONFLICT`, `ERROR`).
- Renders `#gradebook-autosave-pill` button with `data-status={status}` and nested `#autosave-pill-saved` element when status is `SAVED`.

---

## 3. Verification & Acceptance Evidence

### A. Automated E2E Test Suite (`apps/api/test/priority-3a-stage2.e2e.test.js`)
Executed against isolated disposable clone `schoolos_v2_disposable_p3a2`.

| Test ID | Test Scenario | Expected Behavior | Result |
| :--- | :--- | :--- | :--- |
| **TEST 1** | Multi-Student Bulk Score Entry | 4 student scores persisted with `MANUAL` provenance and audit logs. | **PASS** |
| **TEST 2** | Out-of-Bounds Rejection | Scores > maxScore or negative strictly rejected with `SCORE_OUT_OF_RANGE`. | **PASS** |
| **TEST 3** | Blank vs Zero Distinction | Numeric `0.00` preserved as valid score; blank line remains `null`. | **PASS** |
| **TEST 4** | ABS & EXM Semantics | `isAbsent: true` and `isExempt: true` recorded cleanly; conflicts rejected. | **PASS** |
| **TEST 5** | Optimistic Concurrency | Stale edit rejected with HTTP 409 `STALE_RECORD_CONFLICT`. | **PASS** |
| **TEST 6** | CBT Override Provenance | Modifying CBT score transitions to `CBT_MANUAL_OVERRIDE` with audit log. | **PASS** |
| **TEST 7** | Zero Duplicate Audit Logs | Idempotent re-save of unchanged scores creates zero duplicate audit logs. | **PASS** |
| **TEST 8** | Submission Lock Enforcement | Submitted gradebook rejects edits with HTTP 409 `GRADEBOOK_LOCKED`. | **PASS** |

**Summary:** 8/8 PASS (Exit Code 0). Disposable database dropped cleanly upon teardown with 0 residue.

### B. Browser Acceptance Walkthrough Suite (`scripts/execute-p3a2-browser-acceptance.js`)
Executed via Chrome DevTools Protocol against isolated disposable clone `schoolos_v2_disposable_p3a2_browser`.

| Scenario ID | Walkthrough Scenario | Key Checks | Result | Screenshot Artifact |
| :--- | :--- | :--- | :--- | :--- |
| **SCENARIO 1** | Matrix Navigation & Keyboard Ergonomics | Teacher Faraday logs in, navigates to SS1 Gold Physics matrix. Selects student cell, verifies high-visibility teal focus indicator. Presses `Enter` / `ArrowDown` down rows; presses `ArrowUp` up rows. Verifies top boundary (row 0) and bottom boundary (last row) clamping. | **PASS** | `P3A_STAGE2_01_keyboard_navigation.png` |
| **SCENARIO 2** | Safe Bulk Score Entry Modal & Live Validation | Opens Bulk Modal. Pastes multi-student scores with an invalid score (25.0 > max 20). Real-time validation flags invalid row (`Validation Errors: 1`). Error banner displays specific correction message. Apply button strictly disabled while error exists. Corrects score to 17.5. Overwrite toggle OFF: existing scores marked `SKIPPED` (2 skipped). | **PASS** | `P3A_STAGE2_02_bulk_modal_validation.png` |
| **SCENARIO 3** | Overwrite Toggle, Apply & Backend Confirmation | Enables overwrite toggle (`#chk-bulk-overwrite`). All 4 rows transition to `VALID` (Will Apply: 4). Clicks Apply. Modal closes, matrix cells populated with values (`19.5`, `17.5`, `ABS`, `EXM`). In-flight banner displays saving message. Autosave completes and autosave pill indicates SAVED. Banner transitions to `All changes saved to server` with `data-status="saved"`. Backend persistence verified. | **PASS** | `P3A_STAGE2_03_bulk_applied_matrix.png` |

**Summary:** 3/3 PASS (Exit Code 0). Disposable database dropped cleanly upon teardown with 0 residue. Persistent API daemon restored and healthy on port 3005.

### C. Regression Suites
- `apps/api/test/teacher-gradebook.e2e.test.js`: **22/22 PASS**
- `apps/api/test/cbt-gradebook-stage6.integration.test.js`: **16/16 PASS**
- `apps/api/test/priority-3a-stage1.e2e.test.js`: **8/8 PASS**
- Web Typecheck (`@schoolos/web tsc --noEmit`): **PASS (0 errors)**
- API Build (`@schoolos/api build`): **PASS (0 errors)**

---

## 4. Database Safety & Integrity Confirmation
- `schoolos_v2_test`: 46 public tables, 17 applied migrations (100% pristine).
- `schoolos_v2_dev`: 21 public tables (100% pristine).
- Zero residual disposable databases.
- Persistent API server daemon: Active and healthy on port 3005 connected to `schoolos_v2_test`.
- Web frontend server daemon: Active on port 3002.
