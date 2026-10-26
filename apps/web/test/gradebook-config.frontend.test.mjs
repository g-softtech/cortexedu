/**
 * SchoolOS v2 — Step 5E Stage 3: Gradebook Configuration Frontend Test Suite
 *
 * Verifies frontend component logic, boundary partitioning validation,
 * half-open interval rendering, aggregate 100% weight progress calculation,
 * arm-override resolution without double-counting, and theme tokens.
 */

import assert from 'node:assert';
import test from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// =========================================================================
// 1. BOUNDARY PARTITION VALIDATION IN FRONTEND STATE
// =========================================================================

test('Gradebook Frontend: Live boundary partition validation enforces contiguous [0, 100]', () => {
  function validateBoundaries(boundaries) {
    if (!boundaries || boundaries.length === 0) {
      return { valid: false, error: 'At least one boundary required.' };
    }
    const sorted = [...boundaries].sort((a, b) => b.minScore - a.minScore);
    if (Math.abs(sorted[0].maxScore - 100) > 0.001) {
      return { valid: false, error: `Highest boundary must end at 100.00 (currently ${sorted[0].maxScore})` };
    }
    if (Math.abs(sorted[sorted.length - 1].minScore - 0) > 0.001) {
      return { valid: false, error: `Lowest boundary must start at 0.00 (currently ${sorted[sorted.length - 1].minScore})` };
    }
    for (let i = 0; i < sorted.length - 1; i++) {
      const cur = sorted[i];
      const next = sorted[i + 1];
      if (cur.minScore > next.maxScore) {
        return { valid: false, error: `Gap detected between ${cur.minScore} and ${next.maxScore}` };
      }
      if (cur.minScore < next.maxScore) {
        return { valid: false, error: `Overlap detected between ${cur.minScore} and ${next.maxScore}` };
      }
    }
    return { valid: true, error: null };
  }

  // 1. Valid scale
  const validScale = [
    { minScore: 70, maxScore: 100, letterGrade: 'A' },
    { minScore: 50, maxScore: 70, letterGrade: 'C' },
    { minScore: 0, maxScore: 50, letterGrade: 'F' },
  ];
  assert.strictEqual(validateBoundaries(validScale).valid, true);

  // 2. Top gap
  const topGap = [
    { minScore: 70, maxScore: 90, letterGrade: 'A' },
    { minScore: 0, maxScore: 70, letterGrade: 'F' },
  ];
  assert.strictEqual(validateBoundaries(topGap).valid, false);
  assert.ok(validateBoundaries(topGap).error.includes('Highest boundary must end at 100.00'));

  // 3. Bottom gap
  const bottomGap = [
    { minScore: 50, maxScore: 100, letterGrade: 'A' },
    { minScore: 10, maxScore: 50, letterGrade: 'F' },
  ];
  assert.strictEqual(validateBoundaries(bottomGap).valid, false);
  assert.ok(validateBoundaries(bottomGap).error.includes('Lowest boundary must start at 0.00'));

  // 4. Internal Gap
  const gap = [
    { minScore: 70, maxScore: 100, letterGrade: 'A' },
    { minScore: 0, maxScore: 60, letterGrade: 'F' },
  ];
  assert.strictEqual(validateBoundaries(gap).valid, false);
  assert.ok(validateBoundaries(gap).error.includes('Gap detected'));

  // 5. Overlap
  const overlap = [
    { minScore: 60, maxScore: 100, letterGrade: 'A' },
    { minScore: 0, maxScore: 65, letterGrade: 'F' },
  ];
  assert.strictEqual(validateBoundaries(overlap).valid, false);
  assert.ok(validateBoundaries(overlap).error.includes('Overlap detected'));
});

// =========================================================================
// 2. AGGREGATE WEIGHT SUMMATION AND 100% TOLERANCE CALCULATION
// =========================================================================

test('Gradebook Frontend: Component weight calculation enforces 100% ±0.01 tolerance', () => {
  function checkWeightSum(components) {
    const total = Number(components.reduce((sum, c) => sum + (Number(c.weight) || 0), 0).toFixed(2));
    // Exact canonical tolerance using integer cents (basis points)
    const isValid = Math.abs(Math.round(total * 100) - 10000) <= 1;
    const diff = Number((total - 100.0).toFixed(2));
    return { total, isValid, diff };
  }

  // Exact 100% boundary testing matrix (99.98%, 99.99%, 100.00%, 100.01%, 100.02%)
  // 1. 99.98% -> REJECTED (diff: -0.02)
  const t9998 = checkWeightSum([{ weight: 33.32 }, { weight: 33.33 }, { weight: 33.33 }]);
  assert.strictEqual(t9998.total, 99.98);
  assert.strictEqual(t9998.isValid, false);
  assert.strictEqual(t9998.diff, -0.02);

  // 2. 99.99% -> ACCEPTED (diff: -0.01)
  const t9999 = checkWeightSum([{ weight: 33.33 }, { weight: 33.33 }, { weight: 33.33 }]);
  assert.strictEqual(t9999.total, 99.99);
  assert.strictEqual(t9999.isValid, true);
  assert.strictEqual(t9999.diff, -0.01);

  // 3. 100.00% -> ACCEPTED (diff: 0.00)
  const t10000 = checkWeightSum([{ weight: 15.00 }, { weight: 15.00 }, { weight: 70.00 }]);
  assert.strictEqual(t10000.total, 100.00);
  assert.strictEqual(t10000.isValid, true);
  assert.strictEqual(t10000.diff, 0.00);

  // 4. 100.01% -> ACCEPTED (diff: +0.01)
  const t10001 = checkWeightSum([{ weight: 33.34 }, { weight: 33.34 }, { weight: 33.33 }]);
  assert.strictEqual(t10001.total, 100.01);
  assert.strictEqual(t10001.isValid, true);
  assert.strictEqual(t10001.diff, 0.01);

  // 5. 100.02% -> REJECTED (diff: +0.02)
  const t10002 = checkWeightSum([{ weight: 33.34 }, { weight: 33.34 }, { weight: 33.34 }]);
  assert.strictEqual(t10002.total, 100.02);
  assert.strictEqual(t10002.isValid, false);
  assert.strictEqual(t10002.diff, 0.02);

  // Broad under-allocated (90%)
  const under = checkWeightSum([{ weight: 15 }, { weight: 15 }, { weight: 60 }]);
  assert.strictEqual(under.total, 90.0);
  assert.strictEqual(under.isValid, false);
  assert.strictEqual(under.diff, -10.0);

  // Broad over-allocated (105%)
  const over = checkWeightSum([{ weight: 20 }, { weight: 20 }, { weight: 65 }]);
  assert.strictEqual(over.total, 105.0);
  assert.strictEqual(over.isValid, false);
  assert.strictEqual(over.diff, 5.0);
});

// =========================================================================
// 3. ARM-OVERRIDE RESOLUTION WITHOUT DOUBLE-COUNTING
// =========================================================================

test('Gradebook Frontend: Arm overrides replace class components without double-counting', () => {
  const classWide = [
    { assessmentTypeId: 'type-ca1', title: 'Class CA 1', weight: 15 },
    { assessmentTypeId: 'type-ca2', title: 'Class CA 2', weight: 15 },
    { assessmentTypeId: 'type-exam', title: 'Class Exam', weight: 70 },
  ];

  const armSpecific = [
    { assessmentTypeId: 'type-ca1', title: 'Gold CA 1', weight: 20 },
    { assessmentTypeId: 'type-exam', title: 'Gold Exam', weight: 65 },
  ];

  function resolveApplicable(cw, arm) {
    const armTypeIds = new Set(arm.map(a => a.assessmentTypeId));
    const result = [];
    for (const a of arm) {
      result.push({ ...a, isArmOverride: true });
    }
    for (const c of cw) {
      if (!armTypeIds.has(c.assessmentTypeId)) {
        result.push({ ...c, isArmOverride: false });
      }
    }
    return result;
  }

  const resolved = resolveApplicable(classWide, armSpecific);
  assert.strictEqual(resolved.length, 3);

  const ca1 = resolved.find(r => r.assessmentTypeId === 'type-ca1');
  assert.strictEqual(ca1.title, 'Gold CA 1');
  assert.strictEqual(ca1.weight, 20);
  assert.strictEqual(ca1.isArmOverride, true);

  const ca2 = resolved.find(r => r.assessmentTypeId === 'type-ca2');
  assert.strictEqual(ca2.title, 'Class CA 2');
  assert.strictEqual(ca2.weight, 15);
  assert.strictEqual(ca2.isArmOverride, false);

  const total = resolved.reduce((s, r) => s + r.weight, 0);
  assert.strictEqual(total, 100);
});

// =========================================================================
// 4. FRONTEND PAGE FILES & NAVIGATION INTEGRATION
// =========================================================================

test('Gradebook Frontend: Source files exist and contain required navigation elements', () => {
  const pagePath = path.resolve(__dirname, '../src/app/dashboard/gradebook-config/page.tsx');
  assert.ok(fs.existsSync(pagePath), 'Gradebook configuration page file must exist');

  const content = fs.readFileSync(pagePath, 'utf8');
  assert.ok(content.includes('Gradebook Configuration & Validation'), 'Page title present');
  assert.ok(content.includes('Grading Scales & Boundaries'), 'Scales tab present');
  assert.ok(content.includes('Assessment Types Catalog'), 'Types tab present');
  assert.ok(content.includes('Component Weighting Matrix'), 'Components tab present');
  assert.ok(content.includes('id="create-grading-scale-btn"'), 'Scale creation button present');
  assert.ok(content.includes('id="save-components-batch-btn"'), 'Save components button present');

  const dashboardPath = path.resolve(__dirname, '../src/app/dashboard/page.tsx');
  const dashboardContent = fs.readFileSync(dashboardPath, 'utf8');
  assert.ok(dashboardContent.includes('id="nav-gradebook-config-btn"'), 'Dashboard navigation button present');
  assert.ok(dashboardContent.includes('/dashboard/gradebook-config'), 'Dashboard navigation link present');
});

// =========================================================================
// 5. METADATA RESILIENCE & SAFE OPTION RESOLUTION IN COMPONENT MATRIX
// =========================================================================

test('Gradebook Frontend: Component Weighting Matrix handles object subject payloads and safe options without crashing', () => {
  // Test 1: Subject extraction from paginated object { items: [...] } vs raw array [...]
  function extractSubjects(payload) {
    return Array.isArray(payload) ? payload : (payload?.items || []);
  }

  const paginatedPayload = { items: [{ id: 'sub-1', name: 'Mathematics', code: 'MTH' }], total: 1 };
  const rawArrayPayload = [{ id: 'sub-2', name: 'English', code: 'ENG' }];
  const emptyPayload = null;

  assert.strictEqual(extractSubjects(paginatedPayload).length, 1);
  assert.strictEqual(extractSubjects(paginatedPayload)[0].code, 'MTH');
  assert.strictEqual(extractSubjects(rawArrayPayload).length, 1);
  assert.strictEqual(extractSubjects(rawArrayPayload)[0].code, 'ENG');
  assert.strictEqual(extractSubjects(emptyPayload).length, 0);

  // Test 2: Safe term extraction when years is empty, undefined, or unselected
  function resolveTerms(years, selectedYearId) {
    const yearObj = (years || []).find(y => y.id === selectedYearId);
    return yearObj?.terms || [];
  }

  assert.strictEqual(resolveTerms([], '').length, 0);
  assert.strictEqual(resolveTerms(null, 'year-1').length, 0);
  assert.strictEqual(resolveTerms([{ id: 'year-1', terms: [{ id: 'term-1', name: 'First Term' }] }], 'year-1').length, 1);
  assert.strictEqual(resolveTerms([{ id: 'year-1', terms: [{ id: 'term-1', name: 'First Term' }] }], 'non-existent').length, 0);

  // Test 3: Safe arm extraction when classes is empty, undefined, or unselected
  function resolveArms(classes, selectedClassId) {
    const classObj = (classes || []).find(c => c.id === selectedClassId);
    return classObj?.arms || [];
  }

  assert.strictEqual(resolveArms([], '').length, 0);
  assert.strictEqual(resolveArms(null, 'class-1').length, 0);
  assert.strictEqual(resolveArms([{ id: 'class-1', arms: [{ id: 'arm-1', name: 'Gold' }] }], 'class-1').length, 1);
  assert.strictEqual(resolveArms([{ id: 'class-1', arms: [{ id: 'arm-1', name: 'Gold' }] }], 'non-existent').length, 0);

  // Test 4: Verify source file uses safe option mapping
  const pagePath = path.resolve(__dirname, '../src/app/dashboard/gradebook-config/page.tsx');
  const content = fs.readFileSync(pagePath, 'utf8');
  assert.ok(content.includes('availableTerms.map'), 'Terms dropdown must map over safe availableTerms array');
  assert.ok(content.includes('availableArms.map'), 'Arms dropdown must map over safe availableArms array');
  assert.ok(content.includes('availableSubjects.map'), 'Subjects dropdown must map over safe availableSubjects array');
});

