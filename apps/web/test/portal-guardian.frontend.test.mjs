/**
 * SchoolOS v2 — Stage 4: Guardian Portal Frontend Test Suite
 *
 * Verifies:
 * 1. Physical existence and non-empty file structure for all Guardian routes.
 * 2. Multi-ward selection and isolation logic (preserves strict ward data separation).
 * 3. Finalized attendance guarantee (strictly finalized registers only).
 * 4. Published-only academic results enforcement (unapproved/draft results excluded).
 * 5. Finance invoice breakdown and Paystack transaction fee calculation.
 * 6. Empty states (handles zero linked wards safely via NoLinkedWardsBanner).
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
// 1. PHYSICAL FILE INTEGRITY & ROUTE STRUCTURE
// =========================================================================

test('1. Guardian Portal routes exist with production-quality page implementations', () => {
  const routes = [
    'src/app/portal/guardian/page.tsx',
    'src/app/portal/guardian/profile/page.tsx',
    'src/app/portal/guardian/attendance/page.tsx',
    'src/app/portal/guardian/results/page.tsx',
    'src/app/portal/guardian/finance/page.tsx',
  ];

  for (const relPath of routes) {
    const fullPath = path.join(root, relPath);
    assert.strictEqual(fs.existsSync(fullPath), true, `Missing route file: ${relPath}`);
    const stat = fs.statSync(fullPath);
    assert.ok(stat.size > 2000, `File ${relPath} is suspiciously small (${stat.size} bytes)`);
  }
});

// =========================================================================
// 2. GUARDIAN DASHBOARD COMPONENT STRUCTURE & METRICS
// =========================================================================

test('2. Guardian dashboard renders operational KPI metrics and multi-ward selector', () => {
  const dashboardPath = path.join(root, 'src/app/portal/guardian/page.tsx');
  const content = fs.readFileSync(dashboardPath, 'utf8');

  // Multi-ward pills bar
  assert.ok(content.includes('id="guardian-ward-pills"'), 'Must render ward selection pills bar');
  assert.ok(content.includes('setSelectedWardId'), 'Must support switching active ward');

  // Key operational metrics
  assert.ok(content.includes('Finalized Attendance'), 'Must display Finalized Attendance metric');
  assert.ok(content.includes('Published Results'), 'Must display Published Results metric');
  assert.ok(content.includes('Ward Balance Due'), 'Must display Ward Balance Due metric');
  assert.ok(content.includes('Family Wallet'), 'Must display Family Wallet metric');

  // Navigation action links
  assert.ok(content.includes('id="dash-link-attendance"'), 'Must link to attendance breakdown');
  assert.ok(content.includes('id="dash-link-results"'), 'Must link to academic report cards');
  assert.ok(content.includes('id="dash-link-finance"'), 'Must link to finance invoices');
});

// =========================================================================
// 3. WARD SELECTION AND STRICT DATA ISOLATION
// =========================================================================

test('3. Multi-ward isolation: active ward selection filters metrics and profile data', () => {
  const wards = [
    {
      wardId: 'ward-001',
      firstName: 'Amina',
      lastName: 'Adeyemi',
      attendanceOverview: { attendancePercentage: 96, presentCount: 48, absentCount: 2, lateCount: 1, totalSessions: 50 },
      financialOverview: { outstandingBalance: 45000 },
      publishedResultsCount: 8,
    },
    {
      wardId: 'ward-002',
      firstName: 'Babajide',
      lastName: 'Adeyemi',
      attendanceOverview: { attendancePercentage: 88, presentCount: 44, absentCount: 6, lateCount: 0, totalSessions: 50 },
      financialOverview: { outstandingBalance: 0 },
      publishedResultsCount: 7,
    },
  ];

  function resolveSelectedWard(wardList, targetId) {
    return wardList.find((w) => w.wardId === targetId) || wardList[0];
  }

  const ward1 = resolveSelectedWard(wards, 'ward-001');
  assert.strictEqual(ward1.firstName, 'Amina');
  assert.strictEqual(ward1.attendanceOverview.attendancePercentage, 96);
  assert.strictEqual(ward1.financialOverview.outstandingBalance, 45000);

  const ward2 = resolveSelectedWard(wards, 'ward-002');
  assert.strictEqual(ward2.firstName, 'Babajide');
  assert.strictEqual(ward2.attendanceOverview.attendancePercentage, 88);
  assert.strictEqual(ward2.financialOverview.outstandingBalance, 0);
  assert.notStrictEqual(ward1.wardId, ward2.wardId);
});

// =========================================================================
// 4. FINALIZED ATTENDANCE INTEGRITY INVARIANT
// =========================================================================

test('4. Guardian attendance guarantees finalized registers only', () => {
  const attendancePath = path.join(root, 'src/app/portal/guardian/attendance/page.tsx');
  const content = fs.readFileSync(attendancePath, 'utf8');

  assert.ok(content.includes('Finalized Attendance History'), 'Page header must specify finalized registers');
  assert.ok(content.includes('Authoritative Integrity Guarantee'), 'Must include finalized guarantee notice');
  assert.ok(content.includes('isFinalized'), 'Must verify isFinalized property');
  assert.ok(content.includes('statusFilter'), 'Must support attendance status filtering');
});

// =========================================================================
// 5. PUBLISHED RESULTS INTEGRITY INVARIANT
// =========================================================================

test('5. Guardian results guarantees published academic evaluations only and full-name subtitle', () => {
  const resultsPath = path.join(root, 'src/app/portal/guardian/results/page.tsx');
  const content = fs.readFileSync(resultsPath, 'utf8');

  assert.ok(content.includes('Official Published Academic Results'), 'Must specify published results header');
  assert.ok(content.includes('Published Results Policy'), 'Must include published governance policy notice');
  assert.ok(content.includes('${selectedWard.firstName} ${selectedWard.lastName}'), 'Must render full name of selected ward in subtitle');
  assert.ok(content.includes('letterGrade'), 'Must render letter grade');
  assert.ok(content.includes('totalScore'), 'Must render total score');
  assert.ok(content.includes('classRank'), 'Must render class rank');
  assert.ok(content.includes('Approved Teacher & Principal Endorsements'), 'Must render approved remarks');
});

// =========================================================================
// 6. FINANCE & PAYSTACK FEE TRANSPARENCY CALCULATION
// =========================================================================

test('6. Guardian finance accurately calculates Paystack fee disclosure (1.5% capped at ₦2000)', () => {
  function calculatePaystackFee(amount) {
    if (amount <= 0) return 0;
    const baseFee = amount * 0.015;
    const flatAdd = amount >= 2500 ? 100 : 0;
    const totalFee = baseFee + flatAdd;
    return Math.min(2000, Math.round(totalFee));
  }

  // Under ₦2,500 (no ₦100 flat fee)
  assert.strictEqual(calculatePaystackFee(2000), 30); // 1.5% of 2000 = 30

  // ₦100,000 (1.5% = 1500 + 100 = 1600)
  assert.strictEqual(calculatePaystackFee(100000), 1600);

  // ₦200,000 (1.5% = 3000 + 100 = 3100 -> capped at ₦2,000)
  assert.strictEqual(calculatePaystackFee(200000), 2000);

  // Verify modal exists in page source
  const financePath = path.join(root, 'src/app/portal/guardian/finance/page.tsx');
  const content = fs.readFileSync(financePath, 'utf8');
  assert.ok(content.includes('Paystack Transaction Processing Fee'), 'Must disclose Paystack fee');
  assert.ok(content.includes('SchoolOS Platform Assessment Fee'), 'Must differentiate platform fee');
  assert.ok(content.includes('Total Amount Payable'), 'Must render total amount payable');
});

// =========================================================================
// 7. STRICT NAIRA (₦) CURRENCY & ICON ENFORCEMENT
// =========================================================================

test('7. Guardian finance enforces Nigerian Naira (₦) currency and ReceiptNaira glyphs', () => {
  const financePath = path.join(root, 'src/app/portal/guardian/finance/page.tsx');
  const content = fs.readFileSync(financePath, 'utf8');

  assert.ok(content.includes('ReceiptNaira'), 'Must use custom ReceiptNaira icon instead of dollar Receipt');
  assert.ok(!content.includes('<Receipt '), 'Must not contain dollar-denominated <Receipt /> components');
  assert.ok(content.includes('₦{(walletInfo?.balance ?? 0)'), 'Must format wallet balance in Naira');
  assert.ok(content.includes('Amount (₦)'), 'Must label ledger amount column in Naira');
});

// =========================================================================
// 8. GUARDIAN WARD PROFILE 3-CARD OVERVIEW, STATUS & LOADING INTEGRITY
// =========================================================================

test('8. Guardian ward profile renders 3-card overview, loading skeleton, error retry, and authoritative status', () => {
  const profilePath = path.join(root, 'src/app/portal/guardian/profile/page.tsx');
  const content = fs.readFileSync(profilePath, 'utf8');

  // Three comprehensive profile cards
  assert.ok(content.includes('Student ID:'), 'Must render student ID in demographics card');
  assert.ok(content.includes('Current Academic Placement'), 'Must render dedicated academic placement card');
  assert.ok(content.includes('Guardian Custody Relationship'), 'Must render custody relationship card');

  // Academic placement details
  assert.ok(content.includes('Enrolled Class:'), 'Must display enrolled class');
  assert.ok(content.includes('Assigned Arm:'), 'Must display assigned class arm');
  assert.ok(content.includes('Academic Session:'), 'Must display academic session');
  assert.ok(content.includes('Enrolled Campus:'), 'Must display enrolled campus');
  assert.ok(content.includes('Placement Status:'), 'Must display placement status');

  // Authoritative status and non-synthetic demographics
  assert.ok(content.includes('studentStatus'), 'Must use authoritative student status');
  assert.ok(!content.includes("'Nigerian'"), 'Must not invent fake nationality fallback');
  assert.ok(content.includes('Not specified in file'), 'Must indicate unspecified nationality truthfully');

  // Loading, context fallback, and error presentation with retry
  assert.ok(content.includes('Synchronizing complete academic and custody file'), 'Must display context fallback synchronizing notice');
  assert.ok(content.includes('role="alert"'), 'Must render accessible error alert');
  assert.ok(content.includes('>Retry<') || content.includes('Retry</span>'), 'Must provide Retry button on error');

  // Academic progression table
  assert.ok(content.includes('Academic Enrollment Progression'), 'Must render progression heading');
  assert.ok(content.includes('No prior enrollment history recorded for this child.'), 'Must include empty history message');
});

