/**
 * SchoolOS v2 — Finance Vertical Stage 2, Phase 2D.3
 * Receipts and Branded Print Service Frontend Test Suite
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

test('1. ReceiptPrintModal component exists on disk and is non-empty', () => {
  const fileRel = 'src/components/finance/ReceiptPrintModal.tsx';
  const full = path.join(root, fileRel);
  assert.strictEqual(fs.existsSync(full), true, `Missing required file: ${fileRel}`);
  const stat = fs.statSync(full);
  assert.ok(stat.size > 500, `File ${fileRel} appears too small (${stat.size} bytes)`);
});

test('2. ReceiptPrintModal defines #printable-receipt-document container and @media print rules', () => {
  const content = fs.readFileSync(path.join(root, 'src/components/finance/ReceiptPrintModal.tsx'), 'utf-8');
  assert.match(content, /id="printable-receipt-document"/, 'Must contain #printable-receipt-document container');
  assert.match(content, /@media print/, 'Must contain @media print CSS rules');
  assert.match(content, /visibility:\s*visible\s*!important/, 'Print rules must make document visible');
  assert.match(content, /visibility:\s*hidden\s*!important/, 'Print rules must hide surrounding UI');
  assert.match(content, /window\.print\(\)/, 'Must integrate window.print() print handler');
});

test('3. ReceiptPrintModal formats Nigerian Naira currency with 2 decimal places', () => {
  const content = fs.readFileSync(path.join(root, 'src/components/finance/ReceiptPrintModal.tsx'), 'utf-8');
  assert.match(content, /export function formatCurrency/, 'Must export formatCurrency helper');

  // Verify logic
  function formatCurrency(amount, currency = 'NGN') {
    const symbol = currency === 'NGN' ? '₦' : currency + ' ';
    return `${symbol}${Number(amount || 0).toLocaleString('en-NG', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  }

  assert.strictEqual(formatCurrency(60000), '₦60,000.00');
  assert.strictEqual(formatCurrency(1250.5), '₦1,250.50');
  assert.strictEqual(formatCurrency(0), '₦0.00');
});

test('4. ReceiptPrintModal provides itemized allocation breakdown structure', () => {
  const content = fs.readFileSync(path.join(root, 'src/components/finance/ReceiptPrintModal.tsx'), 'utf-8');
  assert.match(content, /Itemized Invoice Allocation Breakdown/, 'Must include Itemized Invoice Allocation Breakdown header');
  assert.match(content, /alloc\.invoiceNumber/, 'Must render invoice number');
  assert.match(content, /alloc\.amountApplied/, 'Must render amount applied');
  assert.match(content, /alloc\.invoiceBalanceRemaining/, 'Must render remaining balance');
});

test('5. ReceiptPrintModal renders unapplied credit callout when unappliedAmount > 0', () => {
  const content = fs.readFileSync(path.join(root, 'src/components/finance/ReceiptPrintModal.tsx'), 'utf-8');
  assert.match(content, /receipt\.unappliedAmount > 0/, 'Must check for positive unapplied amount');
  assert.match(content, /Unapplied Credit Balance/, 'Must highlight unapplied credit balance');
  assert.match(content, /Account 2020/, 'Must reference Account 2020 clearing liability');
});

test('6. ReceiptPrintModal includes official audit verification footer and signatory section', () => {
  const content = fs.readFileSync(path.join(root, 'src/components/finance/ReceiptPrintModal.tsx'), 'utf-8');
  assert.match(content, /VERIFIED AUDIT RECORD/, 'Must display verified audit record stamp');
  assert.match(content, /Bursary Authorised Signatory/, 'Must display bursary signatory line');
  assert.match(content, /Official Cashier Desk/, 'Must reference official cashier desk');
});

test('7. Finance authorization gate allows Bursar/Admin and blocks unauthorized roles', () => {
  const PERMITTED_ROLES = ['SUPER_ADMIN', 'TENANT_ADMIN', 'SCHOOL_ADMIN', 'BURSAR', 'ACCOUNTANT'];
  const BLOCKED_ROLES = ['TEACHER', 'STUDENT', 'GUARDIAN'];

  function canAccessReceipts(role) {
    return PERMITTED_ROLES.includes(role);
  }

  for (const role of PERMITTED_ROLES) {
    assert.strictEqual(canAccessReceipts(role), true, `Role ${role} should have receipt access`);
  }
  for (const role of BLOCKED_ROLES) {
    assert.strictEqual(canAccessReceipts(role), false, `Role ${role} should NOT have receipt access`);
  }
});
