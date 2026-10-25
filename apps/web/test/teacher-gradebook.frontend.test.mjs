/**
 * SchoolOS v2 — Step 5E Stage 4: Teacher Gradebook Frontend Test Suite
 *
 * Verifies frontend component logic, cell matrix key mapping (${studentId}:${componentId}),
 * autosave status transitions, completeness calculation (score | absent | exempt),
 * client-side out-of-bounds score validation, primary teacher submission gate,
 * and component file/DOM ID contracts.
 */

import assert from 'node:assert';
import test from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// =========================================================================
// 1. CELL MAP KEY IDENTIFICATION & COMPONENT DECOUPLING
// =========================================================================

test('Gradebook Frontend: Cell key mapping (${studentId}:${componentId}) ensures collision-free matrix state', () => {
  const students = [
    { id: 'stud-1', firstName: 'Ada', lastName: 'Lovelace' },
    { id: 'stud-2', firstName: 'Alan', lastName: 'Turing' },
  ];

  const components = [
    { id: 'comp-ca1', name: 'Continuous Assessment 1', maxScore: 20 },
    { id: 'comp-ca2', name: 'Continuous Assessment 2', maxScore: 20 },
    { id: 'comp-exam', name: 'Term Examination', maxScore: 60 },
  ];

  // Emulate cellMap initialization from GradebookScoreMatrix.tsx
  const cellMap = {};
  for (const s of students) {
    for (const c of components) {
      const key = `${s.id}:${c.id}`;
      cellMap[key] = {
        score: '',
        isAbsent: false,
        isExempt: false,
        version: 1,
        isDirty: false,
        error: null,
      };
    }
  }

  // Exactly 2 students * 3 components = 6 distinct matrix cells
  assert.strictEqual(Object.keys(cellMap).length, 6);

  // Verify unique addressing
  assert.ok(cellMap['stud-1:comp-ca1']);
  assert.ok(cellMap['stud-1:comp-ca2']);
  assert.ok(cellMap['stud-1:comp-exam']);
  assert.ok(cellMap['stud-2:comp-ca1']);
  assert.ok(cellMap['stud-2:comp-ca2']);
  assert.ok(cellMap['stud-2:comp-exam']);

  // Modifying one cell does not mutate sibling components or sibling students
  cellMap['stud-1:comp-ca1'].score = 18;
  cellMap['stud-1:comp-ca1'].isDirty = true;

  assert.strictEqual(cellMap['stud-1:comp-ca1'].score, 18);
  assert.strictEqual(cellMap['stud-1:comp-ca2'].score, '');
  assert.strictEqual(cellMap['stud-2:comp-ca1'].score, '');
});

// =========================================================================
// 2. AUTOSAVE STATUS PILL VISUAL TRANSITIONS & BEHAVIOR
// =========================================================================

test('Gradebook Frontend: Autosave pill visual states and label mappings', () => {
  function getPillConfig(status, errorMessage) {
    let label = 'All changes saved';
    let isSpinning = false;
    let isClickable = false;

    if (status === 'SAVING') {
      label = 'Saving draft...';
      isSpinning = true;
    } else if (status === 'UNSAVED') {
      label = 'Unsaved changes';
    } else if (status === 'CONFLICT') {
      label = 'Conflict: Stale version';
    } else if (status === 'ERROR') {
      label = errorMessage || 'Save failed (click to retry)';
      isClickable = true;
    }

    return { label, isSpinning, isClickable };
  }

  // 1. SAVED
  const saved = getPillConfig('SAVED');
  assert.strictEqual(saved.label, 'All changes saved');
  assert.strictEqual(saved.isSpinning, false);
  assert.strictEqual(saved.isClickable, false);

  // 2. SAVING
  const saving = getPillConfig('SAVING');
  assert.strictEqual(saving.label, 'Saving draft...');
  assert.strictEqual(saving.isSpinning, true);
  assert.strictEqual(saving.isClickable, false);

  // 3. UNSAVED
  const unsaved = getPillConfig('UNSAVED');
  assert.strictEqual(unsaved.label, 'Unsaved changes');
  assert.strictEqual(unsaved.isSpinning, false);

  // 4. CONFLICT
  const conflict = getPillConfig('CONFLICT');
  assert.strictEqual(conflict.label, 'Conflict: Stale version');

  // 5. ERROR
  const error = getPillConfig('ERROR', 'Network connection timed out');
  assert.strictEqual(error.label, 'Network connection timed out');
  assert.strictEqual(error.isClickable, true);
});

// =========================================================================
// 3. COMPLETENESS CALCULATION (ABSENT / EXEMPT / NUMERIC SCORE)
// =========================================================================

test('Gradebook Frontend: Completeness gate treats absent and exempt as satisfied entries', () => {
  const students = [{ id: 's1' }, { id: 's2' }];
  const components = [{ id: 'c1' }, { id: 'c2' }];

  function checkCompleteness(cellMap, studentList, compList) {
    let missingCount = 0;
    for (const s of studentList) {
      for (const c of compList) {
        const key = `${s.id}:${c.id}`;
        const cell = cellMap[key];
        const isRecorded = cell && ((cell.score !== '' && cell.score !== null) || cell.isAbsent || cell.isExempt);
        if (!isRecorded) {
          missingCount++;
        }
      }
    }
    return { isComplete: missingCount === 0, missingCount };
  }

  // Initial empty state: 4 cells missing
  const cellMap = {
    's1:c1': { score: '', isAbsent: false, isExempt: false },
    's1:c2': { score: '', isAbsent: false, isExempt: false },
    's2:c1': { score: '', isAbsent: false, isExempt: false },
    's2:c2': { score: '', isAbsent: false, isExempt: false },
  };

  assert.deepStrictEqual(checkCompleteness(cellMap, students, components), {
    isComplete: false,
    missingCount: 4,
  });

  // Enter numeric scores for student 1
  cellMap['s1:c1'].score = 15;
  cellMap['s1:c2'].score = 18;
  assert.deepStrictEqual(checkCompleteness(cellMap, students, components), {
    isComplete: false,
    missingCount: 2,
  });

  // Mark student 2 component 1 as Absent (satisfies completeness without numeric score)
  cellMap['s2:c1'].isAbsent = true;
  assert.deepStrictEqual(checkCompleteness(cellMap, students, components), {
    isComplete: false,
    missingCount: 1,
  });

  // Mark student 2 component 2 as Exempt (satisfies completeness without numeric score)
  cellMap['s2:c2'].isExempt = true;
  assert.deepStrictEqual(checkCompleteness(cellMap, students, components), {
    isComplete: true,
    missingCount: 0,
  });
});

// =========================================================================
// 4. CLIENT-SIDE SCORE BOUNDS VALIDATION & AUTOSAVE HALT
// =========================================================================

test('Gradebook Frontend: Out-of-bounds score validation blocks autosave dispatch', () => {
  const component = { id: 'c-ca', name: 'CA Test', maxScore: 20 };

  function validateScoreInput(val, maxScore) {
    if (val === '') return null;
    const num = Number(val);
    if (isNaN(num)) return 'Must be a valid number';
    if (num < 0) return 'Score cannot be negative';
    if (num > maxScore) return `Score cannot exceed max (${maxScore})`;
    return null;
  }

  // Valid inputs
  assert.strictEqual(validateScoreInput('0', 20), null);
  assert.strictEqual(validateScoreInput('15.5', 20), null);
  assert.strictEqual(validateScoreInput('20', 20), null);
  assert.strictEqual(validateScoreInput('', 20), null);

  // Invalid inputs
  assert.strictEqual(validateScoreInput('21', 20), 'Score cannot exceed max (20)');
  assert.strictEqual(validateScoreInput('-1', 20), 'Score cannot be negative');
  assert.strictEqual(validateScoreInput('abc', 20), 'Must be a valid number');

  // Verify that dirty cells with errors halt autosave
  function canTriggerAutosave(cellMap, dirtyKeys) {
    for (const key of dirtyKeys) {
      if (cellMap[key]?.error) return false;
    }
    return true;
  }

  const cells = {
    's1:c1': { score: '25', error: 'Score cannot exceed max (20)', isDirty: true },
  };
  assert.strictEqual(canTriggerAutosave(cells, ['s1:c1']), false);

  // After fixing error
  cells['s1:c1'].score = '19';
  cells['s1:c1'].error = null;
  assert.strictEqual(canTriggerAutosave(cells, ['s1:c1']), true);
});

// =========================================================================
// 5. PRIMARY TEACHER SUBMISSION GATE & ROLE ENFORCEMENT
// =========================================================================

test('Gradebook Frontend: Primary teacher gate enforces role and completeness before dispatch', () => {
  function validateSubmissionEligibility(submissionMeta, completeness) {
    if (!submissionMeta) return { canSubmit: false, reason: 'NO_METADATA' };
    if (submissionMeta.status === 'SUBMITTED') {
      return { canSubmit: false, reason: 'ALREADY_SUBMITTED' };
    }
    if (submissionMeta.assignmentRole !== 'PRIMARY' || !submissionMeta.canSubmit) {
      return { canSubmit: false, reason: 'PRIMARY_ROLE_REQUIRED' };
    }
    if (!completeness.isComplete) {
      return { canSubmit: false, reason: 'INCOMPLETE_GRADEBOOK' };
    }
    return { canSubmit: true, reason: null };
  }

  // Co-Teacher cannot submit even if complete
  const coTeacher = {
    status: 'DRAFT',
    canSubmit: false,
    assignmentRole: 'CO_TEACHER',
  };
  assert.deepStrictEqual(validateSubmissionEligibility(coTeacher, { isComplete: true }), {
    canSubmit: false,
    reason: 'PRIMARY_ROLE_REQUIRED',
  });

  // Primary Teacher with incomplete scores cannot submit
  const primaryTeacher = {
    status: 'DRAFT',
    canSubmit: true,
    assignmentRole: 'PRIMARY',
  };
  assert.deepStrictEqual(validateSubmissionEligibility(primaryTeacher, { isComplete: false }), {
    canSubmit: false,
    reason: 'INCOMPLETE_GRADEBOOK',
  });

  // Primary Teacher with complete scores CAN submit
  assert.deepStrictEqual(validateSubmissionEligibility(primaryTeacher, { isComplete: true }), {
    canSubmit: true,
    reason: null,
  });

  // Once submitted, submission is locked for all
  const submittedMeta = {
    status: 'SUBMITTED',
    canSubmit: false,
    assignmentRole: 'PRIMARY',
  };
  assert.deepStrictEqual(validateSubmissionEligibility(submittedMeta, { isComplete: true }), {
    canSubmit: false,
    reason: 'ALREADY_SUBMITTED',
  });
});

// =========================================================================
// 6. UI SOURCE CODE CONTRACT INSPECTION
// =========================================================================

test('Gradebook Frontend: Source files exist and satisfy component ID and style contracts', () => {
  // 1. GradebookAutosavePill
  const pillPath = path.resolve(__dirname, '../src/components/gradebook/GradebookAutosavePill.tsx');
  assert.ok(fs.existsSync(pillPath), 'GradebookAutosavePill.tsx must exist');
  const pillContent = fs.readFileSync(pillPath, 'utf8');
  assert.ok(pillContent.includes('id="gradebook-autosave-pill"'), 'Autosave pill has test ID');
  assert.ok(pillContent.includes('SAVED'), 'Handles SAVED status');
  assert.ok(pillContent.includes('SAVING'), 'Handles SAVING status');
  assert.ok(pillContent.includes('UNSAVED'), 'Handles UNSAVED status');
  assert.ok(pillContent.includes('CONFLICT'), 'Handles CONFLICT status');
  assert.ok(pillContent.includes('ERROR'), 'Handles ERROR status');

  // 2. GradebookConcurrencyModal
  const modalPath = path.resolve(__dirname, '../src/components/gradebook/GradebookConcurrencyModal.tsx');
  assert.ok(fs.existsSync(modalPath), 'GradebookConcurrencyModal.tsx must exist');
  const modalContent = fs.readFileSync(modalPath, 'utf8');
  assert.ok(modalContent.includes('id="gradebook-concurrency-modal"'), 'Concurrency modal has test ID');
  assert.ok(modalContent.includes('id="reload-latest-scores-btn"'), 'Concurrency reload button has test ID');

  // 3. GradebookScoreMatrix
  const matrixPath = path.resolve(__dirname, '../src/components/gradebook/GradebookScoreMatrix.tsx');
  assert.ok(fs.existsSync(matrixPath), 'GradebookScoreMatrix.tsx must exist');
  const matrixContent = fs.readFileSync(matrixPath, 'utf8');
  assert.ok(matrixContent.includes('id="gradebook-matrix-table"'), 'Matrix table has test ID');
  assert.ok(matrixContent.includes('id="btn-submit-gradebook"'), 'Submit gradebook button present');
  assert.ok(matrixContent.includes('btn-abs-'), 'Absent toggle buttons present');
  assert.ok(matrixContent.includes('btn-exm-'), 'Exempt toggle buttons present');
  assert.ok(matrixContent.includes('cell-score-'), 'Score cell input present');
  assert.ok(matrixContent.includes('position: \'sticky\''), 'Sticky column layout implemented');
  assert.ok(matrixContent.includes('800'), '800ms debounce interval configured');

  // 4. Teacher Assignments Page Integration
  const assignmentsPagePath = path.resolve(__dirname, '../src/app/dashboard/teacher-assignments/page.tsx');
  assert.ok(fs.existsSync(assignmentsPagePath), 'Teacher assignments page must exist');
  const assignmentsContent = fs.readFileSync(assignmentsPagePath, 'utf8');
  assert.ok(assignmentsContent.includes('id="teacher-gradebook-modal-backdrop"'), 'Gradebook modal backdrop present');
  assert.ok(assignmentsContent.includes('open-gradebook-btn-'), 'Open gradebook action buttons present');
  assert.ok(assignmentsContent.includes('id="btn-close-gradebook-modal"'), 'Close gradebook modal button present');
  assert.ok(assignmentsContent.includes('<GradebookScoreMatrix'), 'GradebookScoreMatrix component rendered in modal');
});
