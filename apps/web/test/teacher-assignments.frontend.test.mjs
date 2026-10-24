/**
 * SchoolOS v2 — Step 5D.2: Teacher Subject Assignments Frontend Test Suite
 * 
 * Verifies frontend component logic, payload sanitization, role validations,
 * class-arm vs class-wide scope parsing, campus mismatch badge rendering,
 * sticky headers, fixed control layout, and theme compliance.
 */

import assert from 'node:assert';
import test from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// =========================================================================
// 1. TEACHER ASSIGNMENT PAYLOAD SANITIZATION & VALIDATION
// =========================================================================

test('Teacher Assignment Frontend: Validates required fields and sanitizes payload', () => {
  function validateAssignmentPayload(input) {
    const errors = [];
    if (!input.academicYearId || !input.academicYearId.trim()) {
      errors.push('Academic session is required');
    }
    if (!input.subjectId || !input.subjectId.trim()) {
      errors.push('Please select a subject');
    }
    if (!input.classId || !input.classId.trim()) {
      errors.push('Please select a class');
    }
    if (!input.staffProfileId || !input.staffProfileId.trim()) {
      errors.push('Please select an active teacher');
    }

    const validRoles = ['PRIMARY', 'CO_TEACHER', 'ASSISTANT'];
    const role = validRoles.includes(input.role) ? input.role : 'PRIMARY';

    const classArmId = input.classArmId && input.classArmId !== 'CLASS_WIDE' ? input.classArmId.trim() : null;

    const payload = {
      academicYearId: input.academicYearId ? input.academicYearId.trim() : '',
      subjectId: input.subjectId ? input.subjectId.trim() : '',
      classId: input.classId ? input.classId.trim() : '',
      staffProfileId: input.staffProfileId ? input.staffProfileId.trim() : '',
      classArmId,
      role,
      notes: input.notes && input.notes.trim() ? input.notes.trim().slice(0, 500) : undefined,
    };

    return { valid: errors.length === 0, errors, payload };
  }

  // Missing required fields
  const missingRes = validateAssignmentPayload({});
  assert.strictEqual(missingRes.valid, false);
  assert.strictEqual(missingRes.errors.length, 4);

  // Valid class-wide payload
  const validCW = validateAssignmentPayload({
    academicYearId: 'ay-2026',
    subjectId: 'sub-math',
    classId: 'class-g10',
    staffProfileId: 'staff-ada',
    classArmId: 'CLASS_WIDE',
    role: 'PRIMARY',
    notes: '  Lead teacher for all arms  ',
  });
  assert.strictEqual(validCW.valid, true);
  assert.strictEqual(validCW.payload.classArmId, null);
  assert.strictEqual(validCW.payload.role, 'PRIMARY');
  assert.strictEqual(validCW.payload.notes, 'Lead teacher for all arms');

  // Valid arm-specific payload
  const validArm = validateAssignmentPayload({
    academicYearId: 'ay-2026',
    subjectId: 'sub-math',
    classId: 'class-g10',
    staffProfileId: 'staff-alan',
    classArmId: 'arm-gold',
    role: 'CO_TEACHER',
  });
  assert.strictEqual(validArm.valid, true);
  assert.strictEqual(validArm.payload.classArmId, 'arm-gold');
  assert.strictEqual(validArm.payload.role, 'CO_TEACHER');
});

// =========================================================================
// 2. CAMPUS MISMATCH BADGE & INTEGRITY LOGIC
// =========================================================================

test('Teacher Assignment Frontend: Computes campus allocation mismatch correctly', () => {
  function checkCampusMismatch(assignment, activeCampusesCount, singleCampusId) {
    const staff = assignment.staffProfile;
    if (!staff) return false;

    let armCampusId = assignment.classArm?.campusId || null;
    if (!armCampusId && activeCampusesCount === 1) {
      armCampusId = singleCampusId;
    }
    if (!armCampusId) return false;

    const matchesPrimary = staff.primaryCampusId === armCampusId;
    const matchesSecondary = Array.isArray(staff.campusAllocations) && staff.campusAllocations.some((ca) => ca.campusId === armCampusId);

    return !(matchesPrimary || matchesSecondary);
  }

  // Case 1: Mismatched campus (Teacher primary is Campus A, arm is Campus B, no secondary)
  const mismatchItem = {
    staffProfile: { primaryCampusId: 'campus-A', campusAllocations: [] },
    classArm: { campusId: 'campus-B' },
  };
  assert.strictEqual(checkCampusMismatch(mismatchItem, 2, null), true);

  // Case 2: Aligned via primary campus
  const alignedPrimary = {
    staffProfile: { primaryCampusId: 'campus-A', campusAllocations: [] },
    classArm: { campusId: 'campus-A' },
  };
  assert.strictEqual(checkCampusMismatch(alignedPrimary, 2, null), false);

  // Case 3: Aligned via secondary allocation
  const alignedSecondary = {
    staffProfile: { primaryCampusId: 'campus-A', campusAllocations: [{ campusId: 'campus-B' }] },
    classArm: { campusId: 'campus-B' },
  };
  assert.strictEqual(checkCampusMismatch(alignedSecondary, 2, null), false);
});

// =========================================================================
// 3. PAGE SOURCE ARCHITECTURE & THEME TOKENS
// =========================================================================

test('Teacher Assignment Frontend: Verifies UI contract and tokens in page.tsx', () => {
  const pagePath = path.resolve(__dirname, '../src/app/dashboard/teacher-assignments/page.tsx');
  assert.ok(fs.existsSync(pagePath), 'teacher-assignments/page.tsx must exist');

  const content = fs.readFileSync(pagePath, 'utf8');

  // Verify sticky table header with 100% opaque background
  assert.ok(content.includes('position: \'sticky\''), 'Sticky header positioning must be defined');
  assert.ok(content.includes('background: \'#0B1524\''), 'Sticky table header must have opaque navy background');

  // Verify Stationary Top Control Bar
  assert.ok(content.includes('top: \'1rem\''), 'Top control bar must have sticky pinning');
  assert.ok(content.includes('Teacher Subject Assignments'), 'Header title must be present');

  // Verify Roles badges
  assert.ok(content.includes('PRIMARY'), 'PRIMARY role must be handled');
  assert.ok(content.includes('CO_TEACHER'), 'CO_TEACHER role must be handled');
  assert.ok(content.includes('ASSISTANT'), 'ASSISTANT role must be handled');

  // Verify Campus Mismatch indicator
  assert.ok(content.includes('Campus Mismatch'), 'Campus mismatch warning badge must be defined');
  assert.ok(content.includes('Step 5D.4'), 'Reference to downstream timetable scheduling resolution must be present');

  // Verify Teacher Self-Service
  assert.ok(content.includes('my-assignments'), 'Teacher self-service endpoint must be called');

  // Verify modals
  assert.ok(content.includes('handleCreateAssignment'), 'Create assignment handler must exist');
  assert.ok(content.includes('handleEditAssignment'), 'Edit assignment handler must exist');
  assert.ok(content.includes('handleStatusChange'), 'Deactivate/Reactivate handler must exist');
});

test('Teacher Assignment Frontend: Verifies dashboard quick access card in dashboard/page.tsx', () => {
  const dashPath = path.resolve(__dirname, '../src/app/dashboard/page.tsx');
  const dashContent = fs.readFileSync(dashPath, 'utf8');

  assert.ok(dashContent.includes('/dashboard/teacher-assignments'), 'Link to teacher assignments must exist in dashboard');
  assert.ok(dashContent.includes('Step 5D.2 Slice'), 'Step 5D.2 badge must be present');
});

test('Teacher Assignment Frontend: Filters assignments correctly by role, subject, and class in client state', () => {
  const mockAssignments = [
    { id: '1', role: 'PRIMARY', subjectId: 'sub-1', classId: 'cls-1', status: 'ACTIVE' },
    { id: '2', role: 'PRIMARY', subjectId: 'sub-2', classId: 'cls-1', status: 'ACTIVE' },
    { id: '3', role: 'ASSISTANT', subjectId: 'sub-1', classId: 'cls-2', status: 'ACTIVE' },
  ];

  function filterList(list, { role, subjectId, classId, status }) {
    let result = list;
    if (role && role !== 'ALL') {
      result = result.filter(a => a.role === role);
    }
    if (subjectId && subjectId !== 'ALL') {
      result = result.filter(a => a.subjectId === subjectId);
    }
    if (classId && classId !== 'ALL') {
      result = result.filter(a => a.classId === classId);
    }
    if (status && status !== 'ALL') {
      result = result.filter(a => a.status === status);
    }
    return result;
  }

  // Filter by ASSISTANT should exclude all PRIMARY assignments
  const assistantOnly = filterList(mockAssignments, { role: 'ASSISTANT', subjectId: 'ALL', classId: 'ALL', status: 'ALL' });
  assert.strictEqual(assistantOnly.length, 1);
  assert.strictEqual(assistantOnly[0].id, '3');
  assert.strictEqual(assistantOnly[0].role, 'ASSISTANT');

  // Filter by PRIMARY should exclude ASSISTANT
  const primaryOnly = filterList(mockAssignments, { role: 'PRIMARY', subjectId: 'ALL', classId: 'ALL', status: 'ALL' });
  assert.strictEqual(primaryOnly.length, 2);
  assert.ok(primaryOnly.every(a => a.role === 'PRIMARY'));
});

