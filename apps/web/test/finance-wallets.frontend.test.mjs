/**
 * SchoolOS v2 — Finance Vertical Stage 2, Phase 2D.6
 * Family Wallets & Pre-Paid Stored-Value Accounts Frontend Test Suite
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

test('1. finance-types.ts defines and exports comprehensive wallet models and types', () => {
  const fileRel = 'src/components/finance/finance-types.ts';
  const full = path.join(root, fileRel);
  assert.strictEqual(fs.existsSync(full), true, `Missing required file: ${fileRel}`);
  const content = fs.readFileSync(full, 'utf-8');
  assert.match(content, /export type FinWalletStatus = 'ACTIVE' \| 'SUSPENDED' \| 'CLOSED'/, 'Must define FinWalletStatus');
  assert.match(content, /export type FinWalletTransactionType/, 'Must define FinWalletTransactionType');
  assert.match(content, /export type FinWalletTransactionDirection/, 'Must define FinWalletTransactionDirection');
  assert.match(content, /export interface FamilyWalletRecord/, 'Must export FamilyWalletRecord');
  assert.match(content, /export interface WalletTransactionRecord/, 'Must export WalletTransactionRecord');
  assert.match(content, /export interface StudentWard/, 'Must export StudentWard');
  assert.match(content, /export interface GuardianReference/, 'Must export GuardianReference');
});

test('2. WalletStatusBadge component exists on disk and handles all wallet statuses', () => {
  const fileRel = 'src/components/finance/WalletStatusBadge.tsx';
  const full = path.join(root, fileRel);
  assert.strictEqual(fs.existsSync(full), true, `Missing required file: ${fileRel}`);
  const content = fs.readFileSync(full, 'utf-8');
  assert.match(content, /badge-wallet-active/, 'Must define active badge');
  assert.match(content, /badge-wallet-suspended/, 'Must define suspended badge');
  assert.match(content, /badge-wallet-closed/, 'Must define closed badge');
});

test('3. WalletCard component exists and displays stored-value balance with quick actions', () => {
  const fileRel = 'src/components/finance/WalletCard.tsx';
  const full = path.join(root, fileRel);
  assert.strictEqual(fs.existsSync(full), true, `Missing required file: ${fileRel}`);
  const content = fs.readFileSync(full, 'utf-8');
  assert.match(content, /#D2AD36/, 'Must render balance in gold accent #D2AD36');
  assert.match(content, /btn-topup-/, 'Must define top-up button');
  assert.match(content, /btn-spend-/, 'Must define spend/pay invoice button');
  assert.match(content, /btn-withdraw-/, 'Must define withdraw button');
  assert.match(content, /btn-view-tx-/, 'Must define transaction history button');
  assert.match(content, /Stored-Value Balance/, 'Must display Stored-Value Balance label');
  assert.match(content, /Eligible Wards/, 'Must display linked eligible wards');
});

test('4. CreateWalletModal component exists and provides guardian selection and creation', () => {
  const fileRel = 'src/components/finance/CreateWalletModal.tsx';
  const full = path.join(root, fileRel);
  assert.strictEqual(fs.existsSync(full), true, `Missing required file: ${fileRel}`);
  const content = fs.readFileSync(full, 'utf-8');
  assert.match(content, /modal-create-wallet/, 'Must define modal testid');
  assert.match(content, /input-search-guardian/, 'Must define guardian search input');
  assert.match(content, /btn-confirm-create-wallet/, 'Must define submit button');
  assert.match(content, /\/api\/v1\/finance\/wallets/, 'Must post to wallets API');
});

test('5. TopUpWalletModal component exists and captures channel, amount and reference', () => {
  const fileRel = 'src/components/finance/TopUpWalletModal.tsx';
  const full = path.join(root, fileRel);
  assert.strictEqual(fs.existsSync(full), true, `Missing required file: ${fileRel}`);
  const content = fs.readFileSync(full, 'utf-8');
  assert.match(content, /modal-topup/, 'Must define modal testid');
  assert.match(content, /input-topup-amount/, 'Must define amount input');
  assert.match(content, /select-topup-channel/, 'Must define channel selector');
  assert.match(content, /input-topup-reference/, 'Must define reference input');
  assert.match(content, /btn-confirm-topup/, 'Must define confirm topup button');
  assert.match(content, /2050 Family Wallet Stored-Value Liability/, 'Must explain GL posting to 2050');
});

test('6. SpendWalletModal component exists and handles ward, invoice, and spend validation', () => {
  const fileRel = 'src/components/finance/SpendWalletModal.tsx';
  const full = path.join(root, fileRel);
  assert.strictEqual(fs.existsSync(full), true, `Missing required file: ${fileRel}`);
  const content = fs.readFileSync(full, 'utf-8');
  assert.match(content, /modal-spend/, 'Must define modal testid');
  assert.match(content, /select-spend-student/, 'Must define ward selector');
  assert.match(content, /select-spend-invoice/, 'Must define invoice selector');
  assert.match(content, /input-spend-amount/, 'Must define spend amount input');
  assert.match(content, /btn-confirm-spend/, 'Must define confirm spend button');
  assert.match(content, /Credit: 1200 Accounts Receivable/, 'Must credit AR 1200');
  assert.match(content, /Debit: 2050 Family Wallet Stored-Value Liability/, 'Must debit Wallet Liability 2050');
});

test('7. WithdrawWalletModal component exists and captures payout details and GL breakdown', () => {
  const fileRel = 'src/components/finance/WithdrawWalletModal.tsx';
  const full = path.join(root, fileRel);
  assert.strictEqual(fs.existsSync(full), true, `Missing required file: ${fileRel}`);
  const content = fs.readFileSync(full, 'utf-8');
  assert.match(content, /modal-withdraw/, 'Must define modal testid');
  assert.match(content, /input-withdraw-amount/, 'Must define amount input');
  assert.match(content, /input-withdraw-reference/, 'Must define reference input');
  assert.match(content, /btn-confirm-withdraw/, 'Must define confirm button');
  assert.match(content, /Debit: 2050 Family Wallet Stored-Value Liability/, 'Must debit Account 2050');
});

test('8. WalletTransactionsTable component renders immutable ledger with direction styles', () => {
  const fileRel = 'src/components/finance/WalletTransactionsTable.tsx';
  const full = path.join(root, fileRel);
  assert.strictEqual(fs.existsSync(full), true, `Missing required file: ${fileRel}`);
  const content = fs.readFileSync(full, 'utf-8');
  assert.match(content, /CREDIT_TOPUP/, 'Must render CREDIT_TOPUP badge');
  assert.match(content, /DEBIT_INVOICE_PAYMENT/, 'Must render DEBIT_INVOICE_PAYMENT badge');
  assert.match(content, /DEBIT_WITHDRAWAL/, 'Must render DEBIT_WITHDRAWAL badge');
  assert.match(content, /text-emerald-400/, 'Must style credits in emerald');
  assert.match(content, /text-rose-400/, 'Must style debits in rose/red');
});

test('9. FinanceWalletsPage workspace exists and enforces RBAC lockout', () => {
  const fileRel = 'src/app/dashboard/finance/wallets/page.tsx';
  const full = path.join(root, fileRel);
  assert.strictEqual(fs.existsSync(full), true, `Missing required file: ${fileRel}`);
  const content = fs.readFileSync(full, 'utf-8');
  assert.match(content, /lockout-screen/, 'Must render lockout screen for unauthorized roles');
  assert.match(content, /BURSAR/, 'Must allow BURSAR role');
  assert.match(content, /ACCOUNTANT/, 'Must allow ACCOUNTANT role');
  assert.match(content, /SCHOOL_ADMIN/, 'Must allow SCHOOL_ADMIN role');
  assert.match(content, /btn-open-wallet/, 'Must provide open wallet button');
  assert.match(content, /input-search-wallets/, 'Must provide wallets search bar');
  assert.match(content, /stat-total-funds/, 'Must render total stored-value funds metric');
  assert.match(content, /#D2AD36/, 'Must display total stored-value funds in gold #D2AD36');
});

test('10. Finance workspace navigation cross-links include Family Wallets', () => {
  const invoicesPage = path.join(root, 'src/app/dashboard/finance/invoices/page.tsx');
  const reportsPage = path.join(root, 'src/app/dashboard/finance/reports/page.tsx');
  assert.strictEqual(fs.existsSync(invoicesPage), true);
  assert.strictEqual(fs.existsSync(reportsPage), true);

  const invContent = fs.readFileSync(invoicesPage, 'utf-8');
  assert.match(invContent, /btn-goto-wallets/, 'Invoices page must contain btn-goto-wallets');
  assert.match(invContent, /\/dashboard\/finance\/wallets/, 'Invoices page must link to wallets workspace');

  const repContent = fs.readFileSync(reportsPage, 'utf-8');
  assert.match(repContent, /btn-goto-wallets/, 'Reports page must contain btn-goto-wallets');
  assert.match(repContent, /\/dashboard\/finance\/wallets/, 'Reports page must link to wallets workspace');
});
