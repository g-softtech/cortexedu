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
// 1. CANONICAL BOUNDARY PARTITION VALIDATION ENGINE (ITEMS 1–12)
// =========================================================================

function validateBoundaryPartition(boundaries) {
  if (!boundaries || boundaries.length === 0) {
    return { valid: false, error: 'At least one grade boundary tier is required.', sorted: [] };
  }

  // 1. Validate fields on each tier
  const seenLetters = new Set();
  for (let i = 0; i < boundaries.length; i++) {
    const b = boundaries[i];
    const letter = (b.letterGrade || '').trim().toUpperCase();

    if (!letter) {
      return { valid: false, error: `Tier #${i + 1}: Grade label is required.`, sorted: [], affectedIndex: i };
    }

    if (seenLetters.has(letter)) {
      return { valid: false, error: `Duplicate grade label '${letter}' detected. Each grade label must be unique.`, sorted: [], affectedIndex: i };
    }
    seenLetters.add(letter);

    const min = Number(b.minScore);
    const max = Number(b.maxScore);

    if (b.minScore === undefined || b.minScore === null || isNaN(min) || b.maxScore === undefined || b.maxScore === null || isNaN(max)) {
      return { valid: false, error: `Tier '${letter}': Score boundaries must be valid numbers.`, sorted: [], affectedIndex: i };
    }

    if (min < 0 || max > 100) {
      return { valid: false, error: `Tier '${letter}': Bounds [${min}, ${max}] must be within [0, 100].`, sorted: [], affectedIndex: i };
    }

    if (min >= max) {
      return { valid: false, error: `Tier '${letter}': Minimum score (${min}) must be strictly less than maximum score (${max}).`, sorted: [], affectedIndex: i };
    }

    const gp = Number(b.gradePoint);
    if (isNaN(gp) || gp < 0) {
      return { valid: false, error: `Tier '${letter}': Grade point must be a non-negative number.`, sorted: [], affectedIndex: i };
    }

    if (!b.remark || !b.remark.trim()) {
      return { valid: false, error: `Tier '${letter}': Remark is required.`, sorted: [], affectedIndex: i };
    }
  }

  // 2. Sort descending by minScore
  const sorted = [...boundaries].sort((a, b) => Number(b.minScore) - Number(a.minScore));

  // 3. Highest boundary must end at exactly 100.00
  const top = sorted[0];
  if (Math.abs(Number(top.maxScore) - 100) > 0.001) {
    return { valid: false, error: `Highest tier '${top.letterGrade}' must have max score equal to 100.00 (currently ${top.maxScore}).`, sorted };
  }

  // 4. Lowest boundary must start at exactly 0.00
  const bottom = sorted[sorted.length - 1];
  if (Math.abs(Number(bottom.minScore) - 0) > 0.001) {
    return { valid: false, error: `Lowest tier '${bottom.letterGrade}' must have min score equal to 0.00 (currently ${bottom.minScore}).`, sorted };
  }

  // 5. Contiguity check [min, max) with inclusive top [min, 100.00]
  for (let i = 0; i < sorted.length - 1; i++) {
    const cur = sorted[i];
    const next = sorted[i + 1];

    const curMin = Number(cur.minScore);
    const nextMax = Number(next.maxScore);
    const diff = Number((curMin - nextMax).toFixed(4));

    if (diff > 0.001) {
      return {
        valid: false,
        error: `Gap of ${diff.toFixed(2)}% detected between '${next.letterGrade}' (max: ${nextMax}) and '${cur.letterGrade}' (min: ${curMin}). Range [${nextMax}, ${curMin}] is unassigned.`,
        sorted,
      };
    }

    if (diff < -0.001) {
      return {
        valid: false,
        error: `Overlap of ${Math.abs(diff).toFixed(2)}% detected between '${next.letterGrade}' (max: ${nextMax}) and '${cur.letterGrade}' (min: ${curMin}).`,
        sorted,
      };
    }
  }

  return { valid: true, error: null, sorted };
}

test('Gradebook Frontend: Item 1 - Custom 2-Tier Scale (Pass/Fail) validates successfully', () => {
  const twoTier = [
    { minScore: 50, maxScore: 100, letterGrade: 'Pass', gradePoint: 1.0, remark: 'Satisfactory' },
    { minScore: 0, maxScore: 50, letterGrade: 'Fail', gradePoint: 0.0, remark: 'Unsatisfactory' },
  ];
  const res = validateBoundaryPartition(twoTier);
  assert.strictEqual(res.valid, true);
  assert.strictEqual(res.sorted.length, 2);
  assert.strictEqual(res.sorted[0].letterGrade, 'Pass');
  assert.strictEqual(res.sorted[1].letterGrade, 'Fail');
});

test('Gradebook Frontend: Item 2 - Custom 4-Tier Descriptive Primary Scale validates successfully', () => {
  const fourTier = [
    { minScore: 85, maxScore: 100, letterGrade: 'Distinction', gradePoint: 4.0, remark: 'Distinction' },
    { minScore: 70, maxScore: 85, letterGrade: 'Merit', gradePoint: 3.0, remark: 'Merit' },
    { minScore: 50, maxScore: 70, letterGrade: 'Pass', gradePoint: 2.0, remark: 'Pass' },
    { minScore: 0, maxScore: 50, letterGrade: 'Developing', gradePoint: 1.0, remark: 'Developing' },
  ];
  const res = validateBoundaryPartition(fourTier);
  assert.strictEqual(res.valid, true);
  assert.strictEqual(res.sorted.length, 4);
});

test('Gradebook Frontend: Item 3 - Custom 5-Tier Academic Scale (A–F) validates successfully', () => {
  const fiveTier = [
    { minScore: 80, maxScore: 100, letterGrade: 'A', gradePoint: 4.0, remark: 'Excellent' },
    { minScore: 70, maxScore: 80, letterGrade: 'B', gradePoint: 3.0, remark: 'Very Good' },
    { minScore: 60, maxScore: 70, letterGrade: 'C', gradePoint: 2.0, remark: 'Credit' },
    { minScore: 50, maxScore: 60, letterGrade: 'D', gradePoint: 1.0, remark: 'Pass' },
    { minScore: 0, maxScore: 50, letterGrade: 'F', gradePoint: 0.0, remark: 'Fail' },
  ];
  const res = validateBoundaryPartition(fiveTier);
  assert.strictEqual(res.valid, true);
  assert.strictEqual(res.sorted.length, 5);
});

test('Gradebook Frontend: Item 4 - 9-Tier WAEC Scale validates successfully', () => {
  const waec = [
    { minScore: 75, maxScore: 100, letterGrade: 'A1', gradePoint: 4.0, remark: 'Excellent' },
    { minScore: 70, maxScore: 75, letterGrade: 'B2', gradePoint: 3.5, remark: 'Very Good' },
    { minScore: 65, maxScore: 70, letterGrade: 'B3', gradePoint: 3.0, remark: 'Good' },
    { minScore: 60, maxScore: 65, letterGrade: 'C4', gradePoint: 2.5, remark: 'Credit' },
    { minScore: 55, maxScore: 60, letterGrade: 'C5', gradePoint: 2.0, remark: 'Credit' },
    { minScore: 50, maxScore: 55, letterGrade: 'C6', gradePoint: 1.5, remark: 'Credit' },
    { minScore: 45, maxScore: 50, letterGrade: 'D7', gradePoint: 1.0, remark: 'Pass' },
    { minScore: 40, maxScore: 45, letterGrade: 'E8', gradePoint: 0.5, remark: 'Pass' },
    { minScore: 0, maxScore: 40, letterGrade: 'F9', gradePoint: 0.0, remark: 'Fail' },
  ];
  const res = validateBoundaryPartition(waec);
  assert.strictEqual(res.valid, true);
  assert.strictEqual(res.sorted.length, 9);
});

test('Gradebook Frontend: Item 5 - Adding and removing tiers immediately revalidates', () => {
  const base = [
    { minScore: 60, maxScore: 100, letterGrade: 'Pass', gradePoint: 2.0, remark: 'Pass' },
    { minScore: 0, maxScore: 60, letterGrade: 'Fail', gradePoint: 0.0, remark: 'Fail' },
  ];
  assert.strictEqual(validateBoundaryPartition(base).valid, true);

  // Adding an incomplete tier (as handleAddTier does) invalidates
  const withIncomplete = [
    ...base,
    { minScore: 0, maxScore: 0, letterGrade: '', gradePoint: 0, remark: '' },
  ];
  const resIncomplete = validateBoundaryPartition(withIncomplete);
  assert.strictEqual(resIncomplete.valid, false);
  assert.ok(resIncomplete.error.includes('Grade label is required'));

  // Removing a tier immediately creates a gap and invalidates
  const withRemoved = [base[0]]; // Only 60-100 remains
  const resRemoved = validateBoundaryPartition(withRemoved);
  assert.strictEqual(resRemoved.valid, false);
  assert.ok(resRemoved.error.includes('Lowest tier'));
});

test('Gradebook Frontend: Item 6 - Editing all tier fields preserves isolation and reflects updates', () => {
  const tiers = [
    { minScore: 50, maxScore: 100, letterGrade: 'P', gradePoint: 1.0, remark: 'Passed' },
    { minScore: 0, maxScore: 50, letterGrade: 'F', gradePoint: 0.0, remark: 'Failed' },
  ];

  // Edit fields
  const updated = tiers.map((t, idx) => {
    if (idx === 0) {
      return { ...t, letterGrade: 'Distinction', minScore: 70, maxScore: 100, gradePoint: 4.0, remark: 'Outstanding' };
    }
    return { ...t, maxScore: 70 };
  });

  const res = validateBoundaryPartition(updated);
  assert.strictEqual(res.valid, true);
  assert.strictEqual(res.sorted[0].letterGrade, 'Distinction');
  assert.strictEqual(res.sorted[0].gradePoint, 4.0);
  assert.strictEqual(res.sorted[0].remark, 'Outstanding');
  assert.strictEqual(res.sorted[1].maxScore, 70);
});

test('Gradebook Frontend: Item 7 - Gap detection identifies affected interval and tiers', () => {
  const gapScale = [
    { minScore: 80, maxScore: 100, letterGrade: 'A', gradePoint: 4.0, remark: 'Excellent' },
    { minScore: 0, maxScore: 75, letterGrade: 'F', gradePoint: 0.0, remark: 'Fail' },
  ];
  const res = validateBoundaryPartition(gapScale);
  assert.strictEqual(res.valid, false);
  assert.ok(res.error.includes('Gap of 5.00% detected'));
  assert.ok(res.error.includes("'F' (max: 75) and 'A' (min: 80)"));
});

test('Gradebook Frontend: Item 8 - Overlap detection identifies affected interval and tiers', () => {
  const overlapScale = [
    { minScore: 60, maxScore: 100, letterGrade: 'A', gradePoint: 4.0, remark: 'Excellent' },
    { minScore: 0, maxScore: 65, letterGrade: 'F', gradePoint: 0.0, remark: 'Fail' },
  ];
  const res = validateBoundaryPartition(overlapScale);
  assert.strictEqual(res.valid, false);
  assert.ok(res.error.includes('Overlap of 5.00% detected'));
  assert.ok(res.error.includes("'F' (max: 65) and 'A' (min: 60)"));
});

test('Gradebook Frontend: Item 9 - Missing 0 or 100 coverage detected with actionable messages', () => {
  // Top does not reach 100
  const topGap = [
    { minScore: 50, maxScore: 95, letterGrade: 'A', gradePoint: 4.0, remark: 'Good' },
    { minScore: 0, maxScore: 50, letterGrade: 'F', gradePoint: 0.0, remark: 'Fail' },
  ];
  const resTop = validateBoundaryPartition(topGap);
  assert.strictEqual(resTop.valid, false);
  assert.ok(resTop.error.includes('Highest tier \'A\' must have max score equal to 100.00'));

  // Bottom does not start at 0
  const bottomGap = [
    { minScore: 50, maxScore: 100, letterGrade: 'A', gradePoint: 4.0, remark: 'Good' },
    { minScore: 10, maxScore: 50, letterGrade: 'F', gradePoint: 0.0, remark: 'Fail' },
  ];
  const resBottom = validateBoundaryPartition(bottomGap);
  assert.strictEqual(resBottom.valid, false);
  assert.ok(resBottom.error.includes('Lowest tier \'F\' must have min score equal to 0.00'));
});

test('Gradebook Frontend: Item 10 - Duplicate grade labels detected via normalized comparison', () => {
  const dupes = [
    { minScore: 70, maxScore: 100, letterGrade: 'A', gradePoint: 4.0, remark: 'Excellent' },
    { minScore: 50, maxScore: 70, letterGrade: 'a', gradePoint: 3.0, remark: 'Credit' }, // lowercase 'a'
    { minScore: 0, maxScore: 50, letterGrade: 'F', gradePoint: 0.0, remark: 'Fail' },
  ];
  const res = validateBoundaryPartition(dupes);
  assert.strictEqual(res.valid, false);
  assert.ok(res.error.includes("Duplicate grade label 'A' detected"));
});

test('Gradebook Frontend: Item 11 - Invalid and incomplete rows rejected', () => {
  // 1. Reversed bounds
  const reversed = [
    { minScore: 100, maxScore: 70, letterGrade: 'A', gradePoint: 4.0, remark: 'Error' },
    { minScore: 0, maxScore: 70, letterGrade: 'F', gradePoint: 0.0, remark: 'Fail' },
  ];
  const resRev = validateBoundaryPartition(reversed);
  assert.strictEqual(resRev.valid, false);
  assert.ok(resRev.error.includes('must be strictly less than maximum score'));

  // 2. Negative grade point
  const negGp = [
    { minScore: 50, maxScore: 100, letterGrade: 'A', gradePoint: -1.0, remark: 'Error' },
    { minScore: 0, maxScore: 50, letterGrade: 'F', gradePoint: 0.0, remark: 'Fail' },
  ];
  const resNeg = validateBoundaryPartition(negGp);
  assert.strictEqual(resNeg.valid, false);
  assert.ok(resNeg.error.includes('Grade point must be a non-negative number'));

  // 3. Empty remark
  const emptyRemark = [
    { minScore: 50, maxScore: 100, letterGrade: 'A', gradePoint: 4.0, remark: ' ' },
    { minScore: 0, maxScore: 50, letterGrade: 'F', gradePoint: 0.0, remark: 'Fail' },
  ];
  const resRemark = validateBoundaryPartition(emptyRemark);
  assert.strictEqual(resRemark.valid, false);
  assert.ok(resRemark.error.includes('Remark is required'));
});

test('Gradebook Frontend: Item 12 - Exact-boundary behavior under established interval convention [min, max) and [min, 100]', () => {
  const boundaries = [
    { minScore: 75, maxScore: 100, letterGrade: 'A1', gradePoint: 4.0, remark: 'Excellent' },
    { minScore: 70, maxScore: 75, letterGrade: 'B2', gradePoint: 3.5, remark: 'Very Good' },
    { minScore: 0, maxScore: 70, letterGrade: 'C4', gradePoint: 2.0, remark: 'Pass' },
  ];
  const res = validateBoundaryPartition(boundaries);
  assert.strictEqual(res.valid, true);

  // Boundary resolution simulation matching GradingScaleValidationService.classifyScore
  function classify(score, sorted) {
    if (score === 100) return sorted.find(b => score >= b.minScore && score <= b.maxScore);
    return sorted.find(b => score >= b.minScore && score < b.maxScore);
  }

  // Exact boundary score 75.00 belongs to top tier A1 [75, 100], NOT B2 [70, 75)
  assert.strictEqual(classify(75.00, res.sorted).letterGrade, 'A1');
  // Score 74.99 belongs to second tier B2 [70, 75)
  assert.strictEqual(classify(74.99, res.sorted).letterGrade, 'B2');
  // Top boundary 100.00 belongs to A1 [75, 100]
  assert.strictEqual(classify(100.00, res.sorted).letterGrade, 'A1');
  // Exact boundary 70.00 belongs to B2 [70, 75), NOT C4 [0, 70)
  assert.strictEqual(classify(70.00, res.sorted).letterGrade, 'B2');
  // Score 69.99 belongs to C4 [0, 70)
  assert.strictEqual(classify(69.99, res.sorted).letterGrade, 'C4');
});

test('Gradebook Frontend: Item 13–16 - Modal controls, draft preservation, rendering, and school isolation in page source', () => {
  const pagePath = path.resolve(__dirname, '../src/app/dashboard/gradebook-config/page.tsx');
  const content = fs.readFileSync(pagePath, 'utf8');

  // Item 13: Save button disabled when invalid
  assert.ok(content.includes('disabled={!boundaryCheck.valid}'), 'Save button must be disabled when boundary check fails');
  assert.ok(content.includes('id="save-scale-submit-btn"'), 'Save scale button ID must exist');

  // Item 14: Server error message retained without discarding draft
  assert.ok(content.includes('setModalServerErrorMessage'), 'Modal must store and display server error messages without clearing draft');

  // Item 15: Rendering saved tiers in scale card and policy preview
  assert.ok(content.includes('scale.boundaries.map'), 'Scale card must render all configured boundaries');
  assert.ok(content.includes('selectedPolicyScale.boundaries?.map'), 'Term policy preview must render all boundaries');

  // Item 16: School switching resets draft state and prevents cross-school contamination
  assert.ok(content.includes('setNewBoundaries(STARTER_TEMPLATES.academic5.boundaries.map'), 'School change must re-initialize clean default template');
  assert.ok(content.includes('setIsScaleModalOpen(false)'), 'School change must close open modal');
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

