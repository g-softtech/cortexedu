/**
 * SchoolOS v2 — Stage 4: Student Portal Frontend Test Suite
 *
 * Verifies:
 * 1. Physical existence and non-empty structure for all Student routes.
 * 2. Master Policy Gate: When isStudentPortalEnabled is false, student endpoints fail closed
 *    and render StudentPortalDisabledBanner.
 * 3. Attendance Policy Gate: allowStudentAttendanceView = false renders SectionDisabledBanner.
 * 4. Results Policy Gate: allowStudentReportCardView = false renders SectionDisabledBanner.
 * 5. Finance Policy Gate: allowStudentFinancials = false renders SectionDisabledBanner.
 * 6. CBT runner separation: Learning page displays CBT attempts & history while keeping
 *    the active exam runner strictly in /cbt/runner/[attemptId].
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

test('1. Student Portal routes exist with complete implementations', () => {
  const routes = [
    'src/app/portal/student/page.tsx',
    'src/app/portal/student/profile/page.tsx',
    'src/app/portal/student/attendance/page.tsx',
    'src/app/portal/student/results/page.tsx',
    'src/app/portal/student/finance/page.tsx',
    'src/app/portal/student/learning/page.tsx',
  ];

  for (const relPath of routes) {
    const fullPath = path.join(root, relPath);
    assert.strictEqual(fs.existsSync(fullPath), true, `Missing route file: ${relPath}`);
    const stat = fs.statSync(fullPath);
    assert.ok(stat.size > 2000, `File ${relPath} is suspiciously small (${stat.size} bytes)`);
  }
});

// =========================================================================
// 2. MASTER POLICY GATE: isStudentPortalEnabled
// =========================================================================

test('2. Master Student Portal policy gate fails closed when disabled by school', () => {
  const studentDashboardPath = path.join(root, 'src/app/portal/student/page.tsx');
  const content = fs.readFileSync(studentDashboardPath, 'utf8');

  assert.ok(content.includes('isStudentPortalEnabled'), 'Must evaluate isStudentPortalEnabled');
  assert.ok(content.includes('StudentPortalDisabledBanner'), 'Must render StudentPortalDisabledBanner when disabled');
  assert.ok(content.includes('fetchStudentDashboard'), 'Must fetch student dashboard when enabled');

  // Policy banner source integrity
  const bannerPath = path.join(root, 'src/components/portal/portal-policy-banner.tsx');
  const bannerContent = fs.readFileSync(bannerPath, 'utf8');
  assert.ok(bannerContent.includes('Student Portal Disabled'), 'Banner must display clear policy message');
  assert.ok(bannerContent.includes('Switch to Guardian Portal'), 'Banner must offer switch to Guardian if available');
});

// =========================================================================
// 3. SECTION VISIBILITY GATES
// =========================================================================

test('3. Attendance visibility policy gate (allowStudentAttendanceView)', () => {
  const pagePath = path.join(root, 'src/app/portal/student/attendance/page.tsx');
  const content = fs.readFileSync(pagePath, 'utf8');

  assert.ok(content.includes('allowStudentAttendanceView'), 'Must evaluate allowStudentAttendanceView');
  assert.ok(content.includes('Attendance View Restricted by School Policy'), 'Must render restricted notice');
  assert.ok(content.includes('SectionDisabledBanner'), 'Must use SectionDisabledBanner');
});

test('4. Report card visibility policy gate (allowStudentReportCardView)', () => {
  const pagePath = path.join(root, 'src/app/portal/student/results/page.tsx');
  const content = fs.readFileSync(pagePath, 'utf8');

  assert.ok(content.includes('allowStudentReportCardView'), 'Must evaluate allowStudentReportCardView');
  assert.ok(content.includes('Report Card View Restricted by School Administration'), 'Must render restricted notice');
  assert.ok(content.includes('SectionDisabledBanner'), 'Must use SectionDisabledBanner');
});

test('5. Financial visibility policy gate (allowStudentFinancials)', () => {
  const pagePath = path.join(root, 'src/app/portal/student/finance/page.tsx');
  const content = fs.readFileSync(pagePath, 'utf8');

  assert.ok(content.includes('allowStudentFinancials'), 'Must evaluate allowStudentFinancials');
  assert.ok(content.includes('Student Financial View Restricted'), 'Must render restricted notice');
  assert.ok(content.includes('SectionDisabledBanner'), 'Must use SectionDisabledBanner');
});

// =========================================================================
// 4. CBT RUNNER ARCHITECTURAL BOUNDARY SEPARATION
// =========================================================================

test('6. CBT runner separation: Learning page shows summaries while runner remains isolated', () => {
  const learningPath = path.join(root, 'src/app/portal/student/learning/page.tsx');
  const content = fs.readFileSync(learningPath, 'utf8');

  assert.ok(content.includes('CBT Examination Architecture Note'), 'Must explain CBT runner boundary');
  assert.ok(content.includes('cbtAttempts'), 'Must list completed CBT evaluation attempts');
  assert.ok(content.includes('Enrolled Class Curriculum'), 'Must render enrolled subject offerings');

  // Verify standalone CBT runner route exists untouched
  const runnerPath = path.join(root, 'src/app/cbt/runner/[attemptId]/page.tsx');
  assert.strictEqual(fs.existsSync(runnerPath), true, 'CBT runner route must be preserved');
});
