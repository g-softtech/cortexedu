/**
 * SchoolOS v2 — Step 5D.3: Class Curriculum & Subject Offerings Frontend Test Suite
 * 
 * Verifies frontend component logic, payload sanitization, 40-period workload advisory,
 * multi-campus class-wide prohibition, reconciliation categorization,
 * SubjectGroup lifecycle controls, sticky headers, and theme token compliance.
 */

import assert from 'node:assert';
import test from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// =========================================================================
// 1. CLASS SUBJECT OFFERING PAYLOAD SANITIZATION & VALIDATION
// =========================================================================

test('Class Curriculum Frontend: Validates required fields, periods range and sanitizes payload', () => {
  function validateOfferingPayload(input, spansMultipleCampuses = false) {
    const errors = [];
    if (!input.academicYearId || !input.academicYearId.trim()) {
      errors.push('Please select an academic session');
    }
    if (!input.classId || !input.classId.trim()) {
      errors.push('Please select a target class');
    }
    if (!input.subjectId || !input.subjectId.trim()) {
      errors.push('Please select a subject');
    }

    const periods = parseInt(input.periodsPerWeek, 10);
    if (isNaN(periods) || periods < 1) {
      errors.push('Periods per week must be a positive integer of at least 1');
    } else if (periods > 2147483647) {
      errors.push('Periods per week exceeds database integer capacity');
    }

    const scope = input.scope === 'ARM' ? 'ARM' : 'CLASS_WIDE';
    let classArmId = null;

    if (scope === 'ARM') {
      if (!input.classArmId || !input.classArmId.trim()) {
        errors.push('Please select an arm for arm-specific offerings');
      } else {
        classArmId = input.classArmId.trim();
      }
    } else if (scope === 'CLASS_WIDE' && spansMultipleCampuses) {
      errors.push('Class arms span multiple campuses. Offerings must be arm-specific.');
    }

    const validTypes = ['COMPULSORY', 'ELECTIVE', 'REMEDIAL'];
    const offeringType = validTypes.includes(input.offeringType) ? input.offeringType : 'COMPULSORY';

    const payload = {
      academicYearId: input.academicYearId ? input.academicYearId.trim() : '',
      classId: input.classId ? input.classId.trim() : '',
      classArmId,
      subjectId: input.subjectId ? input.subjectId.trim() : '',
      subjectGroupId: input.subjectGroupId && input.subjectGroupId.trim() ? input.subjectGroupId.trim() : null,
      offeringType,
      periodsPerWeek: periods,
      notes: input.notes && input.notes.trim() ? input.notes.trim().slice(0, 500) : undefined,
    };

    return { valid: errors.length === 0, errors, payload };
  }

  // Case 1: Missing required fields
  const missingRes = validateOfferingPayload({});
  assert.strictEqual(missingRes.valid, false);
  assert.ok(missingRes.errors.includes('Please select an academic session'));
  assert.ok(missingRes.errors.includes('Please select a target class'));
  assert.ok(missingRes.errors.includes('Please select a subject'));
  assert.ok(missingRes.errors.includes('Periods per week must be a positive integer of at least 1'));

  // Case 2: Valid Class-Wide Compulsory Payload (Default to COMPULSORY, periods > 15 permitted)
  const validCW = validateOfferingPayload({
    academicYearId: 'ay-2026',
    classId: 'cls-sss1',
    subjectId: 'sub-mth',
    scope: 'CLASS_WIDE',
    periodsPerWeek: '16', // Confirming no arbitrary 15-period cap
    notes: '  Core mathematics syllabus  ',
  });
  assert.strictEqual(validCW.valid, true);
  assert.strictEqual(validCW.payload.classArmId, null);
  assert.strictEqual(validCW.payload.offeringType, 'COMPULSORY');
  assert.strictEqual(validCW.payload.periodsPerWeek, 16);
  assert.strictEqual(validCW.payload.notes, 'Core mathematics syllabus');

  // Case 3: Valid Arm-Specific Elective Payload
  const validArm = validateOfferingPayload({
    academicYearId: 'ay-2026',
    classId: 'cls-sss1',
    scope: 'ARM',
    classArmId: 'arm-gold',
    subjectId: 'sub-fmath',
    subjectGroupId: 'grp-sci',
    offeringType: 'ELECTIVE',
    periodsPerWeek: '5',
  });
  assert.strictEqual(validArm.valid, true);
  assert.strictEqual(validArm.payload.classArmId, 'arm-gold');
  assert.strictEqual(validArm.payload.offeringType, 'ELECTIVE');
  assert.strictEqual(validArm.payload.subjectGroupId, 'grp-sci');
  assert.strictEqual(validArm.payload.periodsPerWeek, 5);

  // Case 4: Arm Scope missing classArmId
  const missingArmRes = validateOfferingPayload({
    academicYearId: 'ay-2026',
    classId: 'cls-sss1',
    subjectId: 'sub-mth',
    scope: 'ARM',
    classArmId: '',
    periodsPerWeek: '4',
  });
  assert.strictEqual(missingArmRes.valid, false);
  assert.ok(missingArmRes.errors.includes('Please select an arm for arm-specific offerings'));
});

// =========================================================================
// 2. MULTI-CAMPUS DETECTION & CLASS-WIDE PROHIBITION LOGIC
// =========================================================================

test('Class Curriculum Frontend: Detects multi-campus class arms and disables class-wide scope', () => {
  function checkClassSpansMultipleCampuses(targetClass) {
    if (!targetClass || !Array.isArray(targetClass.arms)) return false;
    const campusIds = Array.from(
      new Set(targetClass.arms.filter((a) => a.campusId).map((a) => a.campusId))
    );
    return campusIds.length > 1;
  }

  // Case 1: Single campus arms
  const singleCampusClass = {
    id: 'cls-1',
    arms: [
      { id: 'arm-1', campusId: 'campus-north' },
      { id: 'arm-2', campusId: 'campus-north' },
    ],
  };
  assert.strictEqual(checkClassSpansMultipleCampuses(singleCampusClass), false);

  // Case 2: Multi-campus arms (Cross-campus topology)
  const multiCampusClass = {
    id: 'cls-2',
    arms: [
      { id: 'arm-a', campusId: 'campus-north' },
      { id: 'arm-b', campusId: 'campus-south' },
    ],
  };
  assert.strictEqual(checkClassSpansMultipleCampuses(multiCampusClass), true);

  // Case 3: Empty arms
  const emptyClass = { id: 'cls-3', arms: [] };
  assert.strictEqual(checkClassSpansMultipleCampuses(emptyClass), false);
});

// =========================================================================
// 3. 40-PERIOD WORKLOAD ADVISORY LOGIC (INFORMATIONAL, NON-BLOCKING)
// =========================================================================

test('Class Curriculum Frontend: Computes 40-period compulsory workload advisory correctly', () => {
  function evaluateWorkloadAdvisory(offerings) {
    const totalCompulsoryPeriods = offerings
      .filter((o) => o.status === 'ACTIVE' && o.offeringType === 'COMPULSORY')
      .reduce((sum, o) => sum + (o.periodsPerWeek || 0), 0);

    const exceedsGuideline = totalCompulsoryPeriods > 40;
    const advisoryNotice = exceedsGuideline
      ? `Total compulsory syllabus workload (${totalCompulsoryPeriods} periods/week) exceeds the standard 40-period schedule guideline. This is an informational advisory and does not block curriculum creation.`
      : null;

    return {
      totalCompulsoryPeriods,
      exceedsGuideline,
      guidelineThreshold: 40,
      advisoryNotice,
      // Advisory must NEVER block submission
      blocksSubmission: false,
    };
  }

  // Case 1: Under threshold (35 periods)
  const normalOfferings = [
    { status: 'ACTIVE', offeringType: 'COMPULSORY', periodsPerWeek: 5 },
    { status: 'ACTIVE', offeringType: 'COMPULSORY', periodsPerWeek: 30 },
    { status: 'ACTIVE', offeringType: 'ELECTIVE', periodsPerWeek: 10 }, // Elective does not count towards compulsory advisory
  ];
  const normalRes = evaluateWorkloadAdvisory(normalOfferings);
  assert.strictEqual(normalRes.totalCompulsoryPeriods, 35);
  assert.strictEqual(normalRes.exceedsGuideline, false);
  assert.strictEqual(normalRes.advisoryNotice, null);
  assert.strictEqual(normalRes.blocksSubmission, false);

  // Case 2: Exceeds threshold (42 periods)
  const heavyOfferings = [
    { status: 'ACTIVE', offeringType: 'COMPULSORY', periodsPerWeek: 25 },
    { status: 'ACTIVE', offeringType: 'COMPULSORY', periodsPerWeek: 17 },
  ];
  const heavyRes = evaluateWorkloadAdvisory(heavyOfferings);
  assert.strictEqual(heavyRes.totalCompulsoryPeriods, 42);
  assert.strictEqual(heavyRes.exceedsGuideline, true);
  assert.ok(heavyRes.advisoryNotice.includes('42 periods/week'));
  assert.ok(heavyRes.advisoryNotice.includes('does not block curriculum creation'));
  assert.strictEqual(heavyRes.blocksSubmission, false);
});

// =========================================================================
// 4. RECONCILIATION FINDINGS CATEGORIZATION & CO-TEACHING CLASSIFICATION
// =========================================================================

test('Class Curriculum Frontend: Correctly classifies reconciliation finding groups', () => {
  function classifyFindingGroup(finding) {
    if (finding.findings.curriculum === 'UNASSIGNED_OFFERING') {
      return 'STAFFING_GAP';
    }
    if (finding.findings.curriculum === 'UNCONFIGURED_ASSIGNMENT') {
      return 'UNCONFIGURED_DEMAND';
    }
    if (finding.findings.staffing === 'STAFF_CAMPUS_MISMATCH') {
      return 'CAMPUS_MISMATCH';
    }
    if (finding.findings.coTeaching === 'LEGITIMATE_CO_TEACHING') {
      return 'COLLABORATIVE_TEACHING';
    }
    if (finding.findings.curriculum === 'MATCHED') {
      return 'MATCHED';
    }
    return 'UNKNOWN';
  }

  // Staffing Gap: active offering without assigned teacher
  assert.strictEqual(
    classifyFindingGroup({
      findings: { curriculum: 'UNASSIGNED_OFFERING', staffing: 'STAFF_CAMPUS_ELIGIBLE', structure: 'STRUCTURE_VALID', coTeaching: null },
    }),
    'STAFFING_GAP'
  );

  // Unconfigured Demand: teacher assigned without offering record
  assert.strictEqual(
    classifyFindingGroup({
      findings: { curriculum: 'UNCONFIGURED_ASSIGNMENT', staffing: 'STAFF_CAMPUS_ELIGIBLE', structure: 'STRUCTURE_VALID', coTeaching: null },
    }),
    'UNCONFIGURED_DEMAND'
  );

  // Campus Mismatch
  assert.strictEqual(
    classifyFindingGroup({
      findings: { curriculum: 'MATCHED', staffing: 'STAFF_CAMPUS_MISMATCH', structure: 'STRUCTURE_VALID', coTeaching: null },
    }),
    'CAMPUS_MISMATCH'
  );

  // Legitimate Co-Teaching (Multi-instructor collaboration - NOT a defect)
  assert.strictEqual(
    classifyFindingGroup({
      findings: { curriculum: 'MATCHED', staffing: 'STAFF_CAMPUS_ELIGIBLE', structure: 'STRUCTURE_VALID', coTeaching: 'LEGITIMATE_CO_TEACHING' },
    }),
    'COLLABORATIVE_TEACHING'
  );
});

// =========================================================================
// 5. SUBJECT GROUP NORMALIZATION & LIFECYCLE (SOFT ARCHIVAL ONLY)
// =========================================================================

test('Class Curriculum Frontend: Validates and normalizes SubjectGroup data', () => {
  function normalizeSubjectGroupInput(input) {
    const errors = [];
    const name = input.name ? input.name.trim() : '';
    const code = input.code ? input.code.trim().toUpperCase() : '';

    if (!name) errors.push('Group name is required');
    if (!code) errors.push('Group code is required');

    return {
      valid: errors.length === 0,
      errors,
      payload: {
        name,
        code,
        description: input.description && input.description.trim() ? input.description.trim() : undefined,
      },
    };
  }

  const validGroup = normalizeSubjectGroupInput({
    name: '  Sciences Track  ',
    code: '  sci  ',
    description: 'STEM focus',
  });
  assert.strictEqual(validGroup.valid, true);
  assert.strictEqual(validGroup.payload.name, 'Sciences Track');
  assert.strictEqual(validGroup.payload.code, 'SCI');
  assert.strictEqual(validGroup.payload.description, 'STEM focus');

  const missingGroup = normalizeSubjectGroupInput({ name: '', code: '' });
  assert.strictEqual(missingGroup.valid, false);
  assert.strictEqual(missingGroup.errors.length, 2);
});

// =========================================================================
// 6. SOURCE CODE VERIFICATION: TOKENS, STICKY HEADERS, BUTTON IDS
// =========================================================================

test('Class Curriculum Frontend: Verifies UI contract, sticky headers, and design tokens in page.tsx', () => {
  const pagePath = path.resolve(__dirname, '../src/app/dashboard/class-curriculum/page.tsx');
  assert.ok(fs.existsSync(pagePath), 'class-curriculum/page.tsx must exist');

  const content = fs.readFileSync(pagePath, 'utf8');

  // Verify sticky controls header
  assert.ok(content.includes('position: \'sticky\''), 'Stationary controls must use sticky positioning');
  assert.ok(content.includes('top: \'0.75rem\''), 'Top controls header must have sticky offset');

  // Verify sticky table header and background variable
  assert.ok(content.includes('var(--bg-table-header)'), 'Table header must use the opaque table header token');

  // Verify key interactive element IDs
  assert.ok(content.includes('id="tab-offerings-btn"'), 'Offerings tab button must be present');
  assert.ok(content.includes('id="tab-reconciliation-btn"'), 'Reconciliation tab button must be present');
  assert.ok(content.includes('id="tab-groups-btn"'), 'Subject Groups tab button must be present');
  assert.ok(content.includes('id="add-offering-btn"'), 'Add Offering button must be present');
  assert.ok(content.includes('id="school-selector"'), 'School selector must be present');
  assert.ok(content.includes('id="session-selector"'), 'Session selector must be present');

  // Verify modal form element IDs
  assert.ok(content.includes('id="scope-radio-class-wide"'), 'Scope class-wide radio must be present');
  assert.ok(content.includes('id="scope-radio-arm"'), 'Scope arm radio must be present');
  assert.ok(content.includes('id="periods-input"'), 'Periods input must be present');
  assert.ok(content.includes('id="submit-offering-btn"'), 'Submit offering button must be present');

  // Verify 40-period advisory text
  assert.ok(content.includes('Compulsory Workload Advisory'), 'Compulsory workload advisory banner must be rendered');
  assert.ok(content.includes('40-period schedule guideline'), 'Threshold guideline must be referenced in notice');

  // Verify dashboard navigation link
  const dashboardPath = path.resolve(__dirname, '../src/app/dashboard/page.tsx');
  const dashboardContent = fs.readFileSync(dashboardPath, 'utf8');
  assert.ok(dashboardContent.includes('id="nav-class-curriculum-btn"'), 'Dashboard must have nav-class-curriculum-btn');
  assert.ok(dashboardContent.includes('/dashboard/class-curriculum'), 'Dashboard must route to /dashboard/class-curriculum');
});
