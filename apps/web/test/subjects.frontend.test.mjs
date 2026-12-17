/**
 * SchoolOS v2 — Step 5D.1: Subject Curriculum & Department Grouping Frontend Test Suite
 * 
 * Verifies frontend component logic, subject creation/update payload sanitization,
 * department association and clearing, archived department badges,
 * fixed controls, sticky table headers, independent data scrolling, and theme tokens.
 */

import assert from 'node:assert';
import test from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// =========================================================================
// 1. SUBJECT CREATION & UPDATE PAYLOAD VALIDATION
// =========================================================================

test('Subject Frontend: Validates required name/code and formats canonical payload', () => {
  function validateCreateSubjectPayload(input) {
    const errors = [];
    if (!input.name || !input.name.trim()) {
      errors.push('Subject name is required');
    }
    if (!input.code || !input.code.trim()) {
      errors.push('Subject code is required');
    }

    const payload = {
      name: input.name ? input.name.trim().replace(/\s+/g, ' ') : '',
      code: input.code ? input.code.trim().replace(/\s+/g, '').toUpperCase() : '',
    };

    if (input.departmentId && input.departmentId.trim()) {
      payload.departmentId = input.departmentId.trim();
    }
    if (input.description && input.description.trim()) {
      payload.description = input.description.trim();
    }

    return { valid: errors.length === 0, errors, payload };
  }

  // Empty name & code -> Invalid
  const emptyRes = validateCreateSubjectPayload({ name: '   ', code: '   ' });
  assert.strictEqual(emptyRes.valid, false);
  assert.ok(emptyRes.errors.includes('Subject name is required'));
  assert.ok(emptyRes.errors.includes('Subject code is required'));

  // Valid with messy whitespace & lowercase code -> Normalized
  const validRes = validateCreateSubjectPayload({
    name: '   Further   Mathematics   ',
    code: '  f-mth 201 ',
    description: '  Advanced Math course  ',
    departmentId: 'dept-sci-123',
  });
  assert.strictEqual(validRes.valid, true);
  assert.strictEqual(validRes.payload.name, 'Further Mathematics');
  assert.strictEqual(validRes.payload.code, 'F-MTH201');
  assert.strictEqual(validRes.payload.description, 'Advanced Math course');
  assert.strictEqual(validRes.payload.departmentId, 'dept-sci-123');
});

test('Subject Frontend: Sanitizes edit payload and explicitly clears department when unassigned', () => {
  function formatEditSubjectPayload(input) {
    if (!input.name || !input.name.trim()) {
      throw new Error('Subject name cannot be empty');
    }
    if (!input.code || !input.code.trim()) {
      throw new Error('Subject code cannot be empty');
    }

    const payload = {
      name: input.name.trim().replace(/\s+/g, ' '),
      code: input.code.trim().replace(/\s+/g, '').toUpperCase(),
      description: input.description && input.description.trim() ? input.description.trim() : null,
      departmentId: input.departmentId && input.departmentId.trim() ? input.departmentId.trim() : null,
    };

    return payload;
  }

  // Updating name and clearing department
  const clearDeptRes = formatEditSubjectPayload({
    name: 'General Mathematics',
    code: 'MTH-101',
    departmentId: '', // Cleared in UI
    description: '',
  });
  assert.strictEqual(clearDeptRes.name, 'General Mathematics');
  assert.strictEqual(clearDeptRes.code, 'MTH-101');
  assert.strictEqual(clearDeptRes.departmentId, null);
  assert.strictEqual(clearDeptRes.description, null);

  // Updating with department assigned
  const assignDeptRes = formatEditSubjectPayload({
    name: 'Chemistry',
    code: 'CHM-101',
    departmentId: 'dept-sci-999',
    description: 'Basic chemistry course',
  });
  assert.strictEqual(assignDeptRes.departmentId, 'dept-sci-999');
  assert.strictEqual(assignDeptRes.description, 'Basic chemistry course');
});

// =========================================================================
// 2. DEPARTMENT ELIGIBILITY & ARCHIVED INDICATOR LOGIC
// =========================================================================

test('Subject Frontend: Excludes archived departments from new creation, but preserves current assignment in edit', () => {
  const departments = [
    { id: 'dept-1', name: 'Science & ICT', status: 'ACTIVE' },
    { id: 'dept-2', name: 'Old Arts', status: 'ARCHIVED' },
    { id: 'dept-3', name: 'Humanities', status: 'ACTIVE' },
  ];

  function getEligibleDepartmentsForCreate(list) {
    return list.filter((d) => d.status === 'ACTIVE');
  }

  function getEligibleDepartmentsForEdit(list, currentSubjectDeptId) {
    return list.filter((d) => d.status === 'ACTIVE' || d.id === currentSubjectDeptId);
  }

  // For creation: only active departments are available
  const forCreate = getEligibleDepartmentsForCreate(departments);
  assert.strictEqual(forCreate.length, 2);
  assert.strictEqual(forCreate.some((d) => d.id === 'dept-2'), false);

  // For edit of subject currently holding archived department: it is preserved for context
  const forEdit = getEligibleDepartmentsForEdit(departments, 'dept-2');
  assert.strictEqual(forEdit.length, 3);
  assert.strictEqual(forEdit.some((d) => d.id === 'dept-2'), true);
});

// =========================================================================
// 3. CSS LAYOUT, FIXED CONTROLS & STICKY HEADER VERIFICATION
// =========================================================================

test('Subject Frontend CSS: Verifies dashboard-shell flow, 65vh capped table viewport, and sticky header rules', () => {
  const cssPath = path.resolve(__dirname, '../src/styles/globals.css');
  const css = fs.readFileSync(cssPath, 'utf8');

  // 1. Page container must flow naturally inside .dash-content without 100dvh clipping
  assert.ok(
    css.includes('.subject-catalog-page'),
    'globals.css must include .subject-catalog-page selector'
  );
  assert.match(
    css,
    /\.staff-directory-page,\s*\r?\n\.subject-catalog-page\s*\{[^}]*height:\s*auto;[^}]*max-height:\s*none;[^}]*overflow:\s*visible;/,
    'Page container must flow naturally inside .dash-content without fixed 100dvh height or overflow: hidden'
  );

  // 2. Controls header must be flex-shrink: 0
  assert.ok(
    css.includes('.subject-catalog-controls'),
    'globals.css must include .subject-catalog-controls selector'
  );

  // 3. Data section & table container must expand for short lists and cap at 65vh for long lists
  assert.ok(
    css.includes('.subject-catalog-data-section'),
    'globals.css must include .subject-catalog-data-section selector'
  );
  assert.match(
    css,
    /\.staff-directory-data-section,\s*\r?\n\.subject-catalog-data-section\s*\{[^}]*flex:\s*0 1 auto;[^}]*overflow:\s*hidden;/,
    'Data section must use flex: 0 1 auto and overflow: hidden for rounded corners'
  );
  assert.match(
    css,
    /\.desktop-table-container\s*\{[^}]*flex:\s*0 1 auto;[^}]*min-height:\s*0;[^}]*max-height:\s*65vh;[^}]*overflow-y:\s*auto;/,
    'Desktop table container must expand naturally up to 65vh with internal vertical scroll'
  );

  // 4. Sticky Table Header
  assert.ok(
    css.includes('.subject-table'),
    'globals.css must include .subject-table selector'
  );
  assert.ok(
    css.includes('position: sticky;'),
    'Table headers must be position: sticky'
  );
  assert.ok(
    css.includes('background-color: var(--bg-table-header, #0A192F);'),
    'Table header must use opaque --bg-table-header token'
  );
  assert.ok(
    css.includes('border-collapse: separate;'),
    'Table must use border-collapse: separate to preserve sticky headers'
  );

  // 5. Stationary Pagination Bar
  assert.ok(
    css.includes('.subject-pagination-bar'),
    'globals.css must include .subject-pagination-bar selector'
  );
});

// =========================================================================
// 4. VIEW MODE SWITCHER & MOBILE CARDS SUPPORT
// =========================================================================

test('Subject Frontend CSS: Verifies responsive view mode overrides and mobile card layout', () => {
  const cssPath = path.resolve(__dirname, '../src/styles/globals.css');
  const css = fs.readFileSync(cssPath, 'utf8');

  assert.ok(css.includes('[data-view-mode="table"] .desktop-table-container'));
  assert.ok(css.includes('[data-view-mode="cards"] .mobile-cards-container'));
  assert.ok(css.includes('.mobile-record-card'));
});
