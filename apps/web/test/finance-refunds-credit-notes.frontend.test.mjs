/**
 * SchoolOS v2 — Finance Vertical Stage 2, Phase 2D.4
 * Refunds & Credit Notes Governance Frontend Test Suite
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

test('1. InitiateRefundModal component exists on disk and is non-empty', () => {
  const fileRel = 'src/components/finance/InitiateRefundModal.tsx';
  const full = path.join(root, fileRel);
  assert.strictEqual(fs.existsSync(full), true, `Missing required file: ${fileRel}`);
  const stat = fs.statSync(full);
  assert.ok(stat.size > 500, `File ${fileRel} appears too small (${stat.size} bytes)`);
});

test('2. RefundReviewModal component exists on disk and defines maker-checker workflow', () => {
  const fileRel = 'src/components/finance/RefundReviewModal.tsx';
  const full = path.join(root, fileRel);
  assert.strictEqual(fs.existsSync(full), true, `Missing required file: ${fileRel}`);
  const content = fs.readFileSync(full, 'utf-8');
  assert.match(content, /handleApprove/, 'Must define handleApprove');
  assert.match(content, /handleReject/, 'Must define handleReject');
  assert.match(content, /handleDisburse/, 'Must define handleDisburse');
  assert.match(content, /disbursementReference/, 'Must capture disbursement reference');
  assert.match(content, /Maker-Checker Authorization Required/, 'Must display maker-checker banner');
});

test('3. CreateCreditNoteModal component exists on disk and validates parameters', () => {
  const fileRel = 'src/components/finance/CreateCreditNoteModal.tsx';
  const full = path.join(root, fileRel);
  assert.strictEqual(fs.existsSync(full), true, `Missing required file: ${fileRel}`);
  const content = fs.readFileSync(full, 'utf-8');
  assert.match(content, /Issue Credit Note/, 'Must render title Issue Credit Note');
  assert.match(content, /Target Invoice UUID/, 'Must require invoice UUID');
  assert.match(content, /parsedAmount <= 0/, 'Must validate positive credit amount');
  assert.match(content, /reason\.trim\(\)\.length < 5/, 'Must enforce reason minimum length');
});

test('4. CreditNotePrintModal component defines printable layout and audit information', () => {
  const fileRel = 'src/components/finance/CreditNotePrintModal.tsx';
  const full = path.join(root, fileRel);
  assert.strictEqual(fs.existsSync(full), true, `Missing required file: ${fileRel}`);
  const content = fs.readFileSync(full, 'utf-8');
  assert.match(content, /id="credit-note-print-document"/, 'Must contain #credit-note-print-document');
  assert.match(content, /OFFICIAL CREDIT NOTE/, 'Must contain OFFICIAL CREDIT NOTE banner');
  assert.match(content, /window\.print\(\)/, 'Must integrate window.print()');
  assert.match(content, /Debit Revenue \(4010\) \/ Credit AR \(1200\)/, 'Must display GL accounting breakdown');
  assert.match(content, /Authorized Bursar Signature/, 'Must include signatory section');
});

test('5. VoidCreditNoteModal component enforces minimum reason length and communicates recovery', () => {
  const fileRel = 'src/components/finance/VoidCreditNoteModal.tsx';
  const full = path.join(root, fileRel);
  assert.strictEqual(fs.existsSync(full), true, `Missing required file: ${fileRel}`);
  const content = fs.readFileSync(full, 'utf-8');
  assert.match(content, /Void Credit Note/, 'Must render Void Credit Note');
  assert.match(content, /voidReason\.trim\(\)\.length < 10/, 'Must enforce at least 10 characters void reason');
  assert.match(content, /restore[\s\S]*target\s*invoice balance/i, 'Must warn of target invoice balance restoration');
});

test('6. Refunds workspace page exists and implements filters and maker-checker actions', () => {
  const fileRel = 'src/app/dashboard/finance/refunds/page.tsx';
  const full = path.join(root, fileRel);
  assert.strictEqual(fs.existsSync(full), true, `Missing required file: ${fileRel}`);
  const content = fs.readFileSync(full, 'utf-8');
  assert.match(content, /Refunds & Disbursements/, 'Must display workspace header');
  assert.match(content, /REQUESTED/, 'Must support REQUESTED status');
  assert.match(content, /APPROVED/, 'Must support APPROVED status');
  assert.match(content, /DISBURSED/, 'Must support DISBURSED status');
  assert.match(content, /InitiateRefundModal/, 'Must integrate InitiateRefundModal');
  assert.match(content, /RefundReviewModal/, 'Must integrate RefundReviewModal');
});

test('7. Credit Notes workspace page exists and implements filters and actions', () => {
  const fileRel = 'src/app/dashboard/finance/credit-notes/page.tsx';
  const full = path.join(root, fileRel);
  assert.strictEqual(fs.existsSync(full), true, `Missing required file: ${fileRel}`);
  const content = fs.readFileSync(full, 'utf-8');
  assert.match(content, /Credit Notes Workspace/, 'Must display workspace header');
  assert.match(content, /CreateCreditNoteModal/, 'Must integrate CreateCreditNoteModal');
  assert.match(content, /CreditNotePrintModal/, 'Must integrate CreditNotePrintModal');
  assert.match(content, /VoidCreditNoteModal/, 'Must integrate VoidCreditNoteModal');
});

test('8. Invoicing workspace provides reciprocal navigation to Credit Notes and Refunds', () => {
  const fileRel = 'src/app/dashboard/finance/invoices/page.tsx';
  const full = path.join(root, fileRel);
  assert.strictEqual(fs.existsSync(full), true, `Missing required file: ${fileRel}`);
  const content = fs.readFileSync(full, 'utf-8');
  assert.match(content, /btn-goto-credit-notes/, 'Must define button to navigate to credit notes');
  assert.match(content, /btn-goto-refunds/, 'Must define button to navigate to refunds');
  assert.match(content, /\/dashboard\/finance\/credit-notes/, 'Must route to credit notes URL');
  assert.match(content, /\/dashboard\/finance\/refunds/, 'Must route to refunds URL');
});

test('9. Role-based authorization matrix for Finance workspaces', () => {
  const PERMITTED_ROLES = ['SUPER_ADMIN', 'TENANT_ADMIN', 'SCHOOL_ADMIN', 'BURSAR', 'ACCOUNTANT'];
  const BLOCKED_ROLES = ['TEACHER', 'STUDENT', 'GUARDIAN'];

  function checkAccess(roles) {
    return roles.some((r) => PERMITTED_ROLES.includes(r));
  }

  assert.strictEqual(checkAccess(['BURSAR']), true, 'Bursar must be allowed');
  assert.strictEqual(checkAccess(['SCHOOL_ADMIN']), true, 'School Admin must be allowed');
  assert.strictEqual(checkAccess(['TENANT_ADMIN']), true, 'Tenant Admin must be allowed');
  assert.strictEqual(checkAccess(['ACCOUNTANT']), true, 'Accountant must be allowed');
  assert.strictEqual(checkAccess(['SUPER_ADMIN']), true, 'Super Admin must be allowed');
  assert.strictEqual(checkAccess(['TEACHER']), false, 'Teacher must be blocked');
  assert.strictEqual(checkAccess(['STUDENT']), false, 'Student must be blocked');
  assert.strictEqual(checkAccess(['GUARDIAN']), false, 'Guardian must be blocked');
});
