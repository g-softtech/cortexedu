import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const webRoot = path.resolve(import.meta.dirname, '..');

test('SupportAccessBanner normalizes raw session object and provides Enter/Return/End controls', () => {
  const src = fs.readFileSync(path.join(webRoot, 'src/components/support-access-banner.tsx'), 'utf8');
  assert.ok(src.includes('normalizeSupportSessionResponse'));
  assert.ok(src.includes('schoolNameSnapshot'));
  assert.ok(src.includes('tenantNameSnapshot'));
  assert.ok(src.includes('School identity unavailable'));
  assert.ok(src.includes('handleEnterWorkspace'));
  assert.ok(src.includes("typeof res.id === 'string' && typeof res.schoolId === 'string'"));
  assert.ok(src.includes("typeof res.data.id === 'string' && typeof res.data.schoolId === 'string'"));
  assert.ok(src.includes('/api/v1/platform/support-access/current'));
  assert.ok(src.includes('/api/v1/platform/support-access/end'));
  assert.ok(src.includes('Enter School Workspace'));
  assert.ok(src.includes('Return to Platform'));
  assert.ok(src.includes('SupportWorkspaceContext'));
  assert.ok(src.includes('isSupportSessionValid'));
  assert.ok(src.includes("session.status !== 'ACTIVE' || session.accessMode !== 'READ_ONLY'"));
  assert.ok(src.includes('End Support Session'));
  assert.ok(src.includes('schoolos:support-access-updated'));
});

test('DashboardLayout provides SupportWorkspaceContext and unblocks school routes only when activeSupportSession is present', () => {
  const src = fs.readFileSync(path.join(webRoot, 'src/app/dashboard/layout.tsx'), 'utf8');
  assert.ok(src.includes('SupportWorkspaceContext.Provider'));
  assert.ok(src.includes('activeSupportSession'));
  assert.ok(src.includes('!activeSupportSession'));
  assert.ok(src.includes('onSessionChange={setActiveSupportSession}'));
});

test('DashboardPage consumes useSupportWorkspace for schoolId without falling back to default school', () => {
  const src = fs.readFileSync(path.join(webRoot, 'src/app/dashboard/page.tsx'), 'utf8');
  assert.ok(src.includes('useSupportWorkspace'));
  assert.ok(src.includes('supportSession?.schoolId ?? resolveExplicitSchoolId'));
  assert.ok(src.includes('!isLoading && platformMode && !supportSession'));
  assert.ok(src.includes('(platformMode && !supportSession)'));
});

test('AuthContext supports temporary supportWorkspaceOverride without mutating platform-root', () => {
  const src = fs.readFileSync(path.join(webRoot, 'src/context/auth-context.tsx'), 'utf8');
  assert.ok(src.includes('setSupportWorkspaceOverride'));
  assert.ok(src.includes('effectiveActiveWorkspace'));
  assert.ok(src.includes("user?.platformRole === 'SUPER_ADMIN' && supportWorkspaceOverride"));
});

test('DashboardLayout applies support-readonly-mode class when activeSupportSession is present', () => {
  const layoutSrc = fs.readFileSync(path.join(webRoot, 'src/app/dashboard/layout.tsx'), 'utf8');
  const cssSrc = fs.readFileSync(path.join(webRoot, 'src/styles/globals.css'), 'utf8');
  assert.ok(layoutSrc.includes('support-readonly-mode'));
  assert.ok(cssSrc.includes('.support-readonly-mode .dash-content'));
});

test('AuthContext exposes isReadOnlySupportMode and canMutateSchoolData', () => {
  const src = fs.readFileSync(path.join(webRoot, 'src/context/auth-context.tsx'), 'utf8');
  assert.ok(src.includes('isReadOnlySupportMode'));
  assert.ok(src.includes('canMutateSchoolData'));
});

test('StaffPage hides Register New Staff when canMutateSchoolData is false', () => {
  const src = fs.readFileSync(path.join(webRoot, 'src/app/dashboard/staff/page.tsx'), 'utf8');
  assert.ok(src.includes('canMutateSchoolData'));
});

test('StudentsPage hides Register Student and New Guardian when isReadOnlySupportMode is true', () => {
  const src = fs.readFileSync(path.join(webRoot, 'src/app/dashboard/students/page.tsx'), 'utf8');
  assert.ok(src.includes('isReadOnlySupportMode'));
  assert.ok(src.includes('!isReadOnlySupportMode && (activeTab === \'students\''));
});

test('ReadOnlyGuard hides children when isReadOnlySupportMode is true', () => {
  const src = fs.readFileSync(path.join(webRoot, 'src/components/read-only-guard.tsx'), 'utf8');
  assert.ok(src.includes('isReadOnlySupportMode'));
  assert.ok(src.includes('if (isReadOnlySupportMode)'));
});

test('Finance invoices and Gradebook workflow use ReadOnlyGuard for payment and approval actions', () => {
  const invSrc = fs.readFileSync(path.join(webRoot, 'src/app/dashboard/finance/invoices/page.tsx'), 'utf8');
  const gbSrc = fs.readFileSync(path.join(webRoot, 'src/app/dashboard/gradebook-workflow/page.tsx'), 'utf8');
  assert.ok(invSrc.includes('ReadOnlyGuard'));
  assert.ok(gbSrc.includes('ReadOnlyGuard'));
});

test('CBT approvals page uses ReadOnlyGuard for exam approval actions', () => {
  const cbtSrc = fs.readFileSync(path.join(webRoot, 'src/app/dashboard/cbt/approvals/page.tsx'), 'utf8');
  assert.ok(cbtSrc.includes('ReadOnlyGuard'));
});

test('Homework approvals and Finance refunds use ReadOnlyGuard for approve and initiate-refund actions', () => {
  const hwSrc = fs.readFileSync(path.join(webRoot, 'src/app/dashboard/homework/approvals/page.tsx'), 'utf8');
  const refSrc = fs.readFileSync(path.join(webRoot, 'src/app/dashboard/finance/refunds/page.tsx'), 'utf8');
  assert.ok(hwSrc.includes('ReadOnlyGuard'));
  assert.ok(refSrc.includes('ReadOnlyGuard'));
});

test('Academics and Settings pages use ReadOnlyGuard for create and save actions', () => {
  const acdSrc = fs.readFileSync(path.join(webRoot, 'src/app/dashboard/academics/page.tsx'), 'utf8');
  const setSrc = fs.readFileSync(path.join(webRoot, 'src/app/dashboard/settings/page.tsx'), 'utf8');
  assert.ok(acdSrc.includes('ReadOnlyGuard'));
  assert.ok(setSrc.includes('ReadOnlyGuard'));
});

test('Marketplace page uses ReadOnlyGuard for Add New Product action', () => {
  const mktSrc = fs.readFileSync(path.join(webRoot, 'src/app/dashboard/marketplace/page.tsx'), 'utf8');
  assert.ok(mktSrc.includes('ReadOnlyGuard'));
});

test('Attendance, Timetable, and Website pages enforce read-only support mode', () => {
  const attSrc = fs.readFileSync(path.join(webRoot, 'src/app/dashboard/attendance/page.tsx'), 'utf8');
  const ttSrc = fs.readFileSync(path.join(webRoot, 'src/components/timetable/ScheduleLifecycleManager.tsx'), 'utf8');
  const webSrc = fs.readFileSync(path.join(webRoot, 'src/app/dashboard/website/page.tsx'), 'utf8');
  assert.ok(attSrc.includes('isReadOnlySupportMode'));
  assert.ok(ttSrc.includes('ReadOnlyGuard'));
  assert.ok(webSrc.includes('ReadOnlyGuard'));
});

test('DashboardSidebar renders school navigation when isReadOnlySupportMode is active outside /dashboard/platform', () => {
  const sbSrc = fs.readFileSync(path.join(webRoot, 'src/components/dashboard/dashboard-sidebar.tsx'), 'utf8');
  assert.ok(sbSrc.includes('isReadOnlySupportMode'));
  assert.ok(sbSrc.includes("isReadOnlySupportMode && !pathname.startsWith('/dashboard/platform')"));
  assert.ok(sbSrc.includes('getDashboardSidebarModeSections'));
});

test('ReportCardsPage hides Evaluate & Generate Comments and locks school selector in Support Access Mode', () => {
  const rcSrc = fs.readFileSync(path.join(webRoot, 'src/app/dashboard/report-cards/page.tsx'), 'utf8');
  assert.ok(rcSrc.includes('isReadOnlySupportMode'));
  assert.ok(rcSrc.includes('ReadOnlyGuard'));
  assert.ok(rcSrc.includes('disabled={isReadOnlySupportMode}'));
  assert.ok(rcSrc.includes('availableSchools.filter((s) => s.id === activeWorkspace?.schoolId)'));
});

test('DashboardHomeworkPage exists at /dashboard/homework and re-exports approvals read-only view', () => {
  const hwIndexSrc = fs.readFileSync(path.join(webRoot, 'src/app/dashboard/homework/page.tsx'), 'utf8');
  assert.ok(hwIndexSrc.includes("./approvals/page"));
});

test('PlatformSchoolsPage normalizes start response and closes modal', () => {
  const src = fs.readFileSync(path.join(webRoot, 'src/app/dashboard/platform/schools/page.tsx'), 'utf8');
  assert.ok(src.includes('normalizeSupportSessionResponse'));
  assert.ok(src.includes('/api/v1/platform/support-access/start'));
  assert.ok(src.includes('setSupportTarget(null)'));
  assert.ok(src.includes('schoolos:support-access-updated'));
});
