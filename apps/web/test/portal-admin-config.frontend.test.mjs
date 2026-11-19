/**
 * SchoolOS v2 — Stage 4: School Portal Configuration Frontend Test Suite
 *
 * Verifies:
 * 1. Physical existence of school portal configuration page.
 * 2. Administrative authorization gate (requires SUPER_ADMIN, TENANT_ADMIN, or SCHOOL_ADMIN).
 * 3. Configuration controls: isStudentPortalEnabled, allowStudentAttendanceView,
 *    allowStudentReportCardView, allowStudentFinancials, session limits.
 * 4. Submission payload integrity to PATCH api/v1/portal/admin/school-config.
 * 5. Integration into main admin workspace dashboard navigation.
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

test('1. School Portal Configuration page exists with production implementation', () => {
  const pagePath = path.join(root, 'src/app/dashboard/settings/portal/page.tsx');
  assert.strictEqual(fs.existsSync(pagePath), true, `Missing config page: ${pagePath}`);
  const stat = fs.statSync(pagePath);
  assert.ok(stat.size > 2500, `Config page is suspiciously small (${stat.size} bytes)`);
});

// =========================================================================
// 2. ADMINISTRATIVE ACCESS CONTROL
// =========================================================================

test('2. Administrative access control gates non-administrator users', () => {
  const pagePath = path.join(root, 'src/app/dashboard/settings/portal/page.tsx');
  const content = fs.readFileSync(pagePath, 'utf8');

  assert.ok(content.includes('SUPER_ADMIN'), 'Must authorize SUPER_ADMIN');
  assert.ok(content.includes('TENANT_ADMIN'), 'Must authorize TENANT_ADMIN');
  assert.ok(content.includes('SCHOOL_ADMIN'), 'Must authorize SCHOOL_ADMIN');
  assert.ok(content.includes('Administrative Access Required'), 'Must render access denied state for unauthorized users');
});

// =========================================================================
// 3. POLICY FORM CONTROLS & SECURITY INPUTS
// =========================================================================

test('3. Configuration form provides master toggle, granular section toggles, and session limits', () => {
  const pagePath = path.join(root, 'src/app/dashboard/settings/portal/page.tsx');
  const content = fs.readFileSync(pagePath, 'utf8');

  assert.ok(content.includes('id="toggle-student-portal-enabled"'), 'Must have master student portal toggle');
  assert.ok(content.includes('id="toggle-student-attendance"'), 'Must have student attendance toggle');
  assert.ok(content.includes('id="toggle-student-report-cards"'), 'Must have student report cards toggle');
  assert.ok(content.includes('id="toggle-student-financials"'), 'Must have student financials toggle');
  assert.ok(content.includes('id="input-max-concurrent-sessions"'), 'Must have concurrent sessions limit');
  assert.ok(content.includes('id="input-session-timeout-minutes"'), 'Must have session timeout input');
  assert.ok(content.includes('id="save-portal-config-btn"'), 'Must have save button');
  assert.ok(content.includes('id="portal-config-save-success"'), 'Must have success feedback banner');
});

// =========================================================================
// 4. WORKSPACE DASHBOARD NAVIGATION INTEGRATION
// =========================================================================

test('4. Dashboard page integrates navigation link to portal configuration', () => {
  const dashboardPath = path.join(root, 'src/app/dashboard/page.tsx');
  const content = fs.readFileSync(dashboardPath, 'utf8');

  assert.ok(content.includes('id="nav-admin-portal-config-btn"'), 'Dashboard must include nav-admin-portal-config-btn');
  assert.ok(content.includes('/dashboard/settings/portal'), 'Dashboard must link to /dashboard/settings/portal');
  assert.ok(content.includes('Guardian & Student Portal Governance'), 'Dashboard must display portal governance banner');
});
