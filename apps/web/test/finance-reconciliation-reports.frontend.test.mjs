/**
 * SchoolOS v2 — Finance Vertical Stage 2, Phase 2D.5
 * Reconciliation & Audit Reports Frontend Test Suite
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

test('1. ReconcilePaymentModal component exists on disk and is non-empty', () => {
  const fileRel = 'src/components/finance/ReconcilePaymentModal.tsx';
  const full = path.join(root, fileRel);
  assert.strictEqual(fs.existsSync(full), true, `Missing required file: ${fileRel}`);
  const stat = fs.statSync(full);
  assert.ok(stat.size > 500, `File ${fileRel} appears too small (${stat.size} bytes)`);
});

test('2. ReconcilePaymentModal defines reconciliation actions, validation, and audit controls', () => {
  const fileRel = 'src/components/finance/ReconcilePaymentModal.tsx';
  const full = path.join(root, fileRel);
  const content = fs.readFileSync(full, 'utf-8');
  assert.match(content, /Bank Statement & Settlement Reconciliation/, 'Must render title');
  assert.match(content, /RECONCILE/, 'Must support RECONCILE action');
  assert.match(content, /FLAG_DISCREPANCY/, 'Must support FLAG_DISCREPANCY action');
  assert.match(content, /UNRECONCILE/, 'Must support UNRECONCILE reset action');
  assert.match(content, /statementRef/, 'Must capture statement reference');
  assert.match(content, /Please enter an explanation note for the discrepancy/, 'Must enforce mandatory notes on discrepancy');
});

test('3. Reports workspace page exists on disk and is non-empty', () => {
  const fileRel = 'src/app/dashboard/finance/reports/page.tsx';
  const full = path.join(root, fileRel);
  assert.strictEqual(fs.existsSync(full), true, `Missing required file: ${fileRel}`);
  const stat = fs.statSync(full);
  assert.ok(stat.size > 2000, `File ${fileRel} appears too small (${stat.size} bytes)`);
});

test('4. Reports workspace implements 4 primary interactive report tabs', () => {
  const fileRel = 'src/app/dashboard/finance/reports/page.tsx';
  const full = path.join(root, fileRel);
  const content = fs.readFileSync(full, 'utf-8');
  assert.match(content, /cashbook/, 'Must support cashbook tab');
  assert.match(content, /debtor-aging/, 'Must support debtor-aging tab');
  assert.match(content, /subledger-audit/, 'Must support subledger-audit tab');
  assert.match(content, /fee-realization/, 'Must support fee-realization tab');
  assert.match(content, /Cashbook & Settlement Reconciliation/, 'Must render Cashbook tab label');
  assert.match(content, /Debtor Aging Analysis/, 'Must render Debtor Aging tab label');
  assert.match(content, /GL Sub-ledger Integrity Audit/, 'Must render Subledger Audit tab label');
  assert.match(content, /Fee Collection Summary/, 'Must render Fee Collection tab label');
});

test('5. Reports workspace implements Daily Cashbook with multi-channel settlement', () => {
  const fileRel = 'src/app/dashboard/finance/reports/page.tsx';
  const full = path.join(root, fileRel);
  const content = fs.readFileSync(full, 'utf-8');
  assert.match(content, /Gross Collections/, 'Must display Gross Collections KPI');
  assert.match(content, /Net Cash in Till/, 'Must display Net Cash in Till KPI');
  assert.match(content, /Net Bank Inflow/, 'Must display Net Bank Inflow KPI');
  assert.match(content, /Reconciled Rate/, 'Must display Reconciled Rate KPI');
  assert.match(content, /BANK_TRANSFER/, 'Must support BANK_TRANSFER channel');
  assert.match(content, /CASH/, 'Must support CASH channel');
  assert.match(content, /POS/, 'Must support POS channel');
  assert.match(content, /ReconcilePaymentModal/, 'Must integrate ReconcilePaymentModal');
});

test('6. Reports workspace implements 4-bucket debtor aging and GL Account 1200 cross-reconciliation', () => {
  const fileRel = 'src/app/dashboard/finance/reports/page.tsx';
  const full = path.join(root, fileRel);
  const content = fs.readFileSync(full, 'utf-8');
  assert.match(content, /Current \(0–30 Days\)/, 'Must display Current 0-30 Days aging bucket');
  assert.match(content, /31–60 Days Overdue/, 'Must display 31-60 Days aging bucket');
  assert.match(content, /61–90 Days Overdue/, 'Must display 61-90 Days aging bucket');
  assert.match(content, /91\+ Days Overdue/, 'Must display 91+ Days aging bucket');
  assert.match(content, /GL Control Reconciliation:/, 'Must render GL Control reconciliation banner');
  assert.match(content, /subledgerTotalReceivables/, 'Must display subledger total receivables');
  assert.match(content, /glAccount1200Balance/, 'Must display GL Account 1200 balance');
  assert.match(content, /isMatched/, 'Must check isMatched condition');
});

test('7. Reports workspace implements 6-control Sub-ledger Integrity Audit Scorecard', () => {
  const fileRel = 'src/app/dashboard/finance/reports/page.tsx';
  const full = path.join(root, fileRel);
  const content = fs.readFileSync(full, 'utf-8');
  assert.match(content, /GL Sub-ledger Integrity Audit/, 'Must display Sub-ledger audit tab');
  assert.match(content, /ALL_CONTROLS_VERIFIED/, 'Must render ALL_CONTROLS_VERIFIED overall state');
  assert.match(content, /subledgerAuditData\.controls\.map/, 'Must iterate through controls');
  assert.match(content, /ctrl\.title/, 'Must display control title');
  assert.match(content, /ctrl\.description/, 'Must display control description');
  assert.match(content, /ctrl\.status/, 'Must display control status');
  assert.match(content, /ctrl\.id/, 'Must display control ID');
});

test('8. Reports workspace implements Fee Collection and Revenue Realization Summary', () => {
  const fileRel = 'src/app/dashboard/finance/reports/page.tsx';
  const full = path.join(root, fileRel);
  const content = fs.readFileSync(full, 'utf-8');
  assert.match(content, /Revenue Realization by Fee Category/, 'Must display Fee Realization title');
  assert.match(content, /Total Invoiced/, 'Must display Total Invoiced KPI');
  assert.match(content, /Total Collected/, 'Must display Total Collected KPI');
  assert.match(content, /Realization Rate/, 'Must display Realization Rate percentage');
  assert.match(content, /invoicedAmount/, 'Must display category invoiced amount');
  assert.match(content, /percentageOfTotalBilled/, 'Must display category share percentage');
});

test('9. Reports workspace enforces strict RBAC lockout for non-finance users', () => {
  const fileRel = 'src/app/dashboard/finance/reports/page.tsx';
  const full = path.join(root, fileRel);
  const content = fs.readFileSync(full, 'utf-8');
  assert.match(content, /Access Restricted/, 'Must display Access Restricted banner');
  assert.match(content, /You do not have authorization to view financial reconciliation and audit reports/, 'Must cite security boundary in lockout');
  assert.match(content, /TENANT_ADMIN/, 'Must permit TENANT_ADMIN');
  assert.match(content, /BURSAR/, 'Must permit BURSAR');
  assert.match(content, /ACCOUNTANT/, 'Must permit ACCOUNTANT');
});

test('10. Reports workspace implements both Light and Dark theme styling tokens', () => {
  const fileRel = 'src/app/dashboard/finance/reports/page.tsx';
  const full = path.join(root, fileRel);
  const content = fs.readFileSync(full, 'utf-8');
  assert.match(content, /dark:bg-slate-900/, 'Must define dark background');
  assert.match(content, /dark:border-slate-800/, 'Must define dark border tokens');
  assert.match(content, /dark:bg-emerald-950/, 'Must define dark matched status styling');
});
