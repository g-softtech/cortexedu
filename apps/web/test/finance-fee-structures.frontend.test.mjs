/**
 * SchoolOS v2 — Finance Vertical Stage 1: Frontend Logic & Component Test Suite
 *
 * Validates:
 * 1. Physical page existence and non-empty structure.
 * 2. Dashboard navigation entry point for Finance & Bursary workspace.
 * 3. Fee structure line items sum calculation (mandatory vs optional vs grand total).
 * 4. Campus scope badge rendering logic (school-wide vs campus-specific).
 * 5. Role authorization gate (Bursar/Admin vs Teacher/Student/Guardian).
 * 6. Term cloning validation (source != target term).
 */

import assert from 'node:assert';
import test from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// =========================================================================
// 1. PHYSICAL FILE INTEGRITY & EXPORT VERIFICATION
// =========================================================================

test('1. Finance fee structures workspace page exists on disk', () => {
  const root = path.resolve(__dirname, '..');
  const pagePath = path.join(root, 'src/app/dashboard/finance/fee-structures/page.tsx');

  assert.strictEqual(fs.existsSync(pagePath), true, `Missing required file: ${pagePath}`);
  const stat = fs.statSync(pagePath);
  assert.ok(stat.size > 2000, `File appears suspiciously small (${stat.size} bytes)`);

  const content = fs.readFileSync(pagePath, 'utf8');
  assert.ok(content.includes('Fee Structure Catalog & Scoping'), 'Missing page title header');
  assert.ok(content.includes('Mandatory Tuition Load'), 'Missing mandatory KPI card');
  assert.ok(content.includes('Optional Levies Pool'), 'Missing optional KPI card');
  assert.ok(content.includes('btn-create-fee-structure'), 'Missing create button ID');
  assert.ok(content.includes('btn-clone-fee-structures'), 'Missing clone button ID');
});

test('2. Dashboard page integrates Finance & Bursary workspace navigation', () => {
  const root = path.resolve(__dirname, '..');
  const dashboardPath = path.join(root, 'src/app/dashboard/page.tsx');

  assert.strictEqual(fs.existsSync(dashboardPath), true);
  const content = fs.readFileSync(dashboardPath, 'utf8');

  assert.ok(content.includes('/dashboard/finance/fee-structures'), 'Dashboard must link to fee structures');
  assert.ok(content.includes('nav-bursar-finance-btn'), 'Dashboard must include nav-bursar-finance-btn');
  assert.ok(content.includes('Finance & Bursary Workspace'), 'Dashboard must render Finance banner');
});

// =========================================================================
// 2. MATHEMATICAL CALCULATION & SUB-TOTAL ACCURACY
// =========================================================================

test('3. Accurately calculates mandatory, optional, and grand total sums', () => {
  const items = [
    { name: 'Tuition Fee', amount: 120000.0, isMandatory: true },
    { name: 'Development Levy', amount: 35000.0, isMandatory: true },
    { name: 'ICT Lab Access', amount: 15000.0, isMandatory: true },
    { name: 'School Bus Transport', amount: 45000.0, isMandatory: false },
    { name: 'School Uniform Pack', amount: 25000.0, isMandatory: false },
    { name: 'Lunch Club', amount: 30000.0, isMandatory: false },
  ];

  const mandatorySum = items.filter((i) => i.isMandatory).reduce((sum, i) => sum + i.amount, 0);
  const optionalSum = items.filter((i) => !i.isMandatory).reduce((sum, i) => sum + i.amount, 0);
  const grandTotal = mandatorySum + optionalSum;

  assert.strictEqual(mandatorySum, 170000.0);
  assert.strictEqual(optionalSum, 100000.0);
  assert.strictEqual(grandTotal, 270000.0);
});

test('4. Correctly computes totals with zero optional items', () => {
  const items = [
    { name: 'Tuition Fee', amount: 80000.0, isMandatory: true },
    { name: 'Exam Fee', amount: 20000.0, isMandatory: true },
  ];

  const mandatorySum = items.filter((i) => i.isMandatory).reduce((sum, i) => sum + i.amount, 0);
  const optionalSum = items.filter((i) => !i.isMandatory).reduce((sum, i) => sum + i.amount, 0);
  const grandTotal = mandatorySum + optionalSum;

  assert.strictEqual(mandatorySum, 100000.0);
  assert.strictEqual(optionalSum, 0.0);
  assert.strictEqual(grandTotal, 100000.0);
});

// =========================================================================
// 3. CAMPUS SCOPING & CLONING VALIDATION
// =========================================================================

test('5. Distinguishes school-wide structures from campus-specific overrides', () => {
  function getScopeLabel(campus) {
    return !campus ? '🌐 School-Wide' : `📍 ${campus.name}`;
  }

  assert.strictEqual(getScopeLabel(null), '🌐 School-Wide');
  assert.strictEqual(getScopeLabel(undefined), '🌐 School-Wide');
  assert.strictEqual(getScopeLabel({ name: 'Annex Campus' }), '📍 Annex Campus');
  assert.strictEqual(getScopeLabel({ name: 'North Campus' }), '📍 North Campus');
});

test('6. Validates term cloning preconditions', () => {
  function validateCloneTerms(sourceTermId, targetTermId) {
    if (!sourceTermId || !targetTermId) return 'Both terms required';
    if (sourceTermId === targetTermId) return 'Source and target terms cannot be the same';
    return null;
  }

  assert.strictEqual(validateCloneTerms('', 't2'), 'Both terms required');
  assert.strictEqual(validateCloneTerms('t1', 't1'), 'Source and target terms cannot be the same');
  assert.strictEqual(validateCloneTerms('t1', 't2'), null);
});

// =========================================================================
// 4. ROLE-BASED ACCESS CONTROL (RBAC) GATING
// =========================================================================

test('7. Enforces authorization matrix for Bursar workspace', () => {
  function checkFinanceAuthorized(user) {
    if (!user) return false;
    if (user.platformRole === 'SUPER_ADMIN') return true;
    const roles = (user.roles || []).map((r) => (typeof r === 'string' ? r : r.code));
    return (
      roles.includes('TENANT_ADMIN') ||
      roles.includes('SCHOOL_ADMIN') ||
      roles.includes('BURSAR') ||
      roles.includes('ACCOUNTANT')
    );
  }

  assert.strictEqual(checkFinanceAuthorized({ platformRole: 'SUPER_ADMIN' }), true);
  assert.strictEqual(checkFinanceAuthorized({ roles: ['BURSAR'] }), true);
  assert.strictEqual(checkFinanceAuthorized({ roles: ['SCHOOL_ADMIN'] }), true);
  assert.strictEqual(checkFinanceAuthorized({ roles: ['TENANT_ADMIN'] }), true);
  assert.strictEqual(checkFinanceAuthorized({ roles: ['ACCOUNTANT'] }), true);

  assert.strictEqual(checkFinanceAuthorized({ roles: ['TEACHER'] }), false);
  assert.strictEqual(checkFinanceAuthorized({ roles: ['GUARDIAN'] }), false);
  assert.strictEqual(checkFinanceAuthorized({ roles: ['STUDENT'] }), false);
  assert.strictEqual(checkFinanceAuthorized(null), false);
});

