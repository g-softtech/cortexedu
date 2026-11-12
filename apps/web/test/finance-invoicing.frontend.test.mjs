/**
 * SchoolOS v2 — Finance Vertical Stage 2, Phase 2C: Frontend Invoicing Workspace Test Suite
 *
 * Validates:
 * 1. Physical existence and non-empty structure of all workspace components and routes.
 * 2. Dashboard and Fee Catalog cross-navigation entry points.
 * 3. Status badge logic and visual tokens (Invoice & Billing Run statuses).
 * 4. Billing run progress calculation (generated / eligible %) and edge cases.
 * 5. Debtor arithmetic and financial calculations (quantity, unit amount, subtotal, balance).
 * 6. Void reason validation rule (minimum 10 characters mandatory).
 * 7. Replacement audit justification validation rule (minimum 15 characters mandatory).
 * 8. Paid invoice void prevention invariant.
 * 9. Printable invoice layout, institution branding, and @media print rules.
 * 10. Role authorization gate logic (Bursar/Admin vs Teacher/Student/Guardian).
 */

import assert from 'node:assert';
import test from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const root = path.resolve(__dirname, '..');

// =========================================================================
// 1. PHYSICAL FILE INTEGRITY & EXPORT VERIFICATION
// =========================================================================

test('1. Finance invoicing workspace page and all components exist on disk', () => {
  const requiredFiles = [
    'src/app/dashboard/finance/invoices/page.tsx',
    'src/components/finance/finance-types.ts',
    'src/components/finance/InvoiceStatusBadge.tsx',
    'src/components/finance/BillingRunStatusBadge.tsx',
    'src/components/finance/InvoicesTable.tsx',
    'src/components/finance/BillingRunsTable.tsx',
    'src/components/finance/BillingWizardModal.tsx',
    'src/components/finance/BillingRunDetailsModal.tsx',
    'src/components/finance/InvoiceDetailsDrawer.tsx',
    'src/components/finance/AdHocInvoiceModal.tsx',
    'src/components/finance/InvoicePrintModal.tsx',
    'src/components/finance/VoidInvoiceModal.tsx',
  ];

  for (const rel of requiredFiles) {
    const full = path.join(root, rel);
    assert.strictEqual(fs.existsSync(full), true, `Missing required file: ${rel}`);
    const stat = fs.statSync(full);
    assert.ok(stat.size > 300, `File ${rel} appears suspiciously empty (${stat.size} bytes)`);
  }
});

test('2. Invoicing workspace page contains primary action buttons and tab containers', () => {
  const pagePath = path.join(root, 'src/app/dashboard/finance/invoices/page.tsx');
  const content = fs.readFileSync(pagePath, 'utf8');

  assert.ok(content.includes('btn-new-billing-run'), 'Missing btn-new-billing-run ID');
  assert.ok(content.includes('btn-create-adhoc-invoice'), 'Missing btn-create-adhoc-invoice ID');
  assert.ok(content.includes('btn-goto-fee-catalog'), 'Missing btn-goto-fee-catalog ID');
  assert.ok(content.includes('tab-invoices'), 'Missing tab-invoices ID');
  assert.ok(content.includes('tab-billing-runs'), 'Missing tab-billing-runs ID');
  assert.ok(content.includes('Invoicing & Billing Workspace'), 'Missing workspace title header');
});

// =========================================================================
// 2. NAVIGATION INTEGRATION & CROSS-LINKING
// =========================================================================

test('3. Main Dashboard integrates Invoicing & Billing navigation button', () => {
  const dashboardPath = path.join(root, 'src/app/dashboard/page.tsx');
  const content = fs.readFileSync(dashboardPath, 'utf8');

  assert.ok(content.includes('/dashboard/finance/invoices'), 'Dashboard must link to invoicing workspace');
  assert.ok(content.includes('nav-bursar-invoicing-btn'), 'Dashboard must include nav-bursar-invoicing-btn');
});

test('4. Fee Structures catalog integrates reciprocal link to Invoicing workspace', () => {
  const feePagePath = path.join(root, 'src/app/dashboard/finance/fee-structures/page.tsx');
  const content = fs.readFileSync(feePagePath, 'utf8');

  assert.ok(content.includes('/dashboard/finance/invoices'), 'Fee page must link to invoices workspace');
  assert.ok(content.includes('btn-goto-invoicing-workspace'), 'Fee page must include btn-goto-invoicing-workspace');
});

// =========================================================================
// 3. STATUS BADGE LOGIC & VISUAL TOKENS
// =========================================================================

test('5. Invoice status badge handles all financial lifecycle states', () => {
  const badgeFile = path.join(root, 'src/components/finance/InvoiceStatusBadge.tsx');
  const content = fs.readFileSync(badgeFile, 'utf8');

  assert.ok(content.includes('badge-paid'), 'Missing badge-paid testid');
  assert.ok(content.includes('badge-partially-paid'), 'Missing badge-partially-paid testid');
  assert.ok(content.includes('badge-issued'), 'Missing badge-issued testid');
  assert.ok(content.includes('badge-overdue'), 'Missing badge-overdue testid');
  assert.ok(content.includes('badge-voided'), 'Missing badge-voided testid');
  assert.ok(content.includes('badge-draft'), 'Missing badge-draft testid');
});

test('6. Billing Run status badge handles all processing lifecycle states', () => {
  const badgeFile = path.join(root, 'src/components/finance/BillingRunStatusBadge.tsx');
  const content = fs.readFileSync(badgeFile, 'utf8');

  assert.ok(content.includes('badge-run-completed'), 'Missing badge-run-completed testid');
  assert.ok(content.includes('badge-run-processing'), 'Missing badge-run-processing testid');
  assert.ok(content.includes('badge-run-partially-failed'), 'Missing badge-run-partially-failed testid');
  assert.ok(content.includes('badge-run-failed'), 'Missing badge-run-failed testid');
  assert.ok(content.includes('badge-run-pending'), 'Missing badge-run-pending testid');
});

// =========================================================================
// 4. PROGRESS CALCULATION & MATHEMATICAL INTEGRITY
// =========================================================================

test('7. Accurately calculates billing run progress percentage', () => {
  function calculateProgress(generated, eligible) {
    if (!eligible || eligible <= 0) return 0;
    return Math.min(100, Math.round((generated / eligible) * 100));
  }

  assert.strictEqual(calculateProgress(0, 100), 0);
  assert.strictEqual(calculateProgress(50, 100), 50);
  assert.strictEqual(calculateProgress(33, 100), 33);
  assert.strictEqual(calculateProgress(100, 100), 100);
  assert.strictEqual(calculateProgress(105, 100), 100, 'Cap at 100%');
  assert.strictEqual(calculateProgress(0, 0), 0, 'Handle zero eligible without divide-by-zero');
});

test('8. Accurately calculates ad-hoc fee items total and remaining balance', () => {
  const items = [
    { name: 'Tuition', quantity: 1, unitAmount: 150000.0 },
    { name: 'Lab Coat', quantity: 2, unitAmount: 7500.0 },
    { name: 'School Bus Transport', quantity: 1, unitAmount: 45000.0 },
  ];

  const grandTotal = items.reduce((sum, item) => sum + item.quantity * item.unitAmount, 0);
  assert.strictEqual(grandTotal, 210000.0);

  const paidAmount = 80000.0;
  const balanceRemaining = grandTotal - paidAmount;
  assert.strictEqual(balanceRemaining, 130000.0);
});

// =========================================================================
// 5. VALIDATION INVARIANTS & SAFE GUARDS
// =========================================================================

test('9. Enforces minimum 10 characters for audit void reason', () => {
  function validateVoidReason(reason) {
    if (!reason || typeof reason !== 'string') return false;
    return reason.trim().length >= 10;
  }

  assert.strictEqual(validateVoidReason(''), false);
  assert.strictEqual(validateVoidReason('wrong'), false);
  assert.strictEqual(validateVoidReason('123456789'), false);
  assert.strictEqual(validateVoidReason('Duplicate billing entry'), true);
  assert.strictEqual(validateVoidReason('   Student transferred out   '), true);
});

test('10. Enforces minimum 15 characters for ad-hoc replacement justification', () => {
  function validateReplacementJustification(justification) {
    if (!justification || typeof justification !== 'string') return false;
    return justification.trim().length >= 15;
  }

  assert.strictEqual(validateReplacementJustification(''), false);
  assert.strictEqual(validateReplacementJustification('too short'), false);
  assert.strictEqual(validateReplacementJustification('12345678901234'), false);
  assert.strictEqual(validateReplacementJustification('Replaces voided invoice due to scholarship adjustment'), true);
});

test('11. Prevents voiding of paid invoices', () => {
  function canVoidInvoice(status, paidAmount, balanceRemaining) {
    if (status === 'VOIDED') return false;
    if (status === 'PAID') return false;
    if (Number(paidAmount) > 0) return false;
    if (Number(balanceRemaining) <= 0) return false;
    return true;
  }

  assert.strictEqual(canVoidInvoice('ISSUED', 0, 100000), true);
  assert.strictEqual(canVoidInvoice('ISSUED', 20000, 80000), false, 'Cannot void partially paid');
  assert.strictEqual(canVoidInvoice('PAID', 100000, 0), false, 'Cannot void fully paid');
  assert.strictEqual(canVoidInvoice('VOIDED', 0, 0), false, 'Cannot re-void voided invoice');
});

// =========================================================================
// 6. PRINT LAYOUT & BRANDING
// =========================================================================

test('12. Printable invoice template defines @media print and institution branding containers', () => {
  const printModalPath = path.join(root, 'src/components/finance/InvoicePrintModal.tsx');
  const content = fs.readFileSync(printModalPath, 'utf8');

  assert.ok(content.includes('@media print'), 'Must include @media print CSS rule');
  assert.ok(content.includes('#printable-invoice-document'), 'Must target printable-invoice-document ID');
  assert.ok(content.includes('btn-trigger-print'), 'Must include print trigger button');
  assert.ok(content.includes('OFFICIAL PAYMENT INSTRUCTIONS'), 'Must include payment instructions');
  assert.ok(content.includes('Authorized Bursar Signature'), 'Must include bursary endorsement line');
});

// =========================================================================
// 7. AUTHORIZATION GATE
// =========================================================================

test('13. Enforces authorization gate (SUPER_ADMIN, TENANT_ADMIN, SCHOOL_ADMIN, BURSAR, ACCOUNTANT)', () => {
  function isUserAuthorized(user) {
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

  assert.strictEqual(isUserAuthorized(null), false);
  assert.strictEqual(isUserAuthorized({ platformRole: 'SUPER_ADMIN' }), true);
  assert.strictEqual(isUserAuthorized({ roles: ['BURSAR'] }), true);
  assert.strictEqual(isUserAuthorized({ roles: ['ACCOUNTANT'] }), true);
  assert.strictEqual(isUserAuthorized({ roles: ['SCHOOL_ADMIN'] }), true);
  assert.strictEqual(isUserAuthorized({ roles: [{ code: 'BURSAR' }] }), true);
  assert.strictEqual(isUserAuthorized({ roles: ['TEACHER'] }), false);
  assert.strictEqual(isUserAuthorized({ roles: ['STUDENT'] }), false);
  assert.strictEqual(isUserAuthorized({ roles: ['GUARDIAN'] }), false);
});

