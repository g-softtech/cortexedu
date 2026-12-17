import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const webRoot = path.resolve(import.meta.dirname, '..');

test('Settings page removes hardcoded Greenfield defaults and uses neutral empty initial state', () => {
  const settingsSrc = fs.readFileSync(path.join(webRoot, 'src/app/dashboard/settings/page.tsx'), 'utf8');

  const forbidden = [
    'Greenfield Education Trust',
    'Greenfield Academy',
    'info@staging.greenfield.test',
    '12 Greenfield Way',
    'Valley Crest',
    "|| 'GFA'",
  ];

  for (const token of forbidden) {
    assert.equal(settingsSrc.includes(token), false, `settings/page.tsx must not hardcode '${token}'`);
  }

  assert.ok(settingsSrc.includes("useState('')"));
  assert.ok(settingsSrc.includes('api/v1/academics/school-branding'));
});

test('Guided Setup page, dashboard card, and sidebar link expose all 4 progress readouts', () => {
  const setupSrc = fs.readFileSync(path.join(webRoot, 'src/app/dashboard/setup/page.tsx'), 'utf8');
  const dashSrc = fs.readFileSync(path.join(webRoot, 'src/app/dashboard/page.tsx'), 'utf8');
  const sidebarSrc = fs.readFileSync(path.join(webRoot, 'src/components/dashboard/dashboard-sidebar.tsx'), 'utf8');

  for (const label of ['Foundational Setup', 'Recommended Setup', 'Conditional Setup', 'Operational Readiness']) {
    assert.ok(setupSrc.includes(label), `setup/page.tsx missing '${label}'`);
  }
  assert.ok(setupSrc.includes('api/v1/school-setup/progress'));
  assert.ok(dashSrc.includes('dashboard-setup-card'));
  assert.ok(dashSrc.includes('/dashboard/setup'));
  assert.ok(sidebarSrc.includes('/dashboard/setup'));
});

test('DashboardContext uses neutral No Session Configured state and resets on empty/error', () => {
  const ctxSrc = fs.readFileSync(path.join(webRoot, 'src/context/dashboard-context.tsx'), 'utf8');
  const academicsSrc = fs.readFileSync(path.join(webRoot, 'src/app/dashboard/academics/page.tsx'), 'utf8');

  assert.equal(ctxSrc.includes("'2026/2027'"), false, 'dashboard-context.tsx must not hardcode 2026/2027');
  assert.equal(ctxSrc.includes("'Second Term'"), false, 'dashboard-context.tsx must not hardcode Second Term');
  assert.ok(ctxSrc.includes("'No Session Configured'"));
  assert.ok(ctxSrc.includes('No Active Term'));
  assert.ok(ctxSrc.includes('setAcademicSession(UNCONFIGURED_ACADEMIC_SESSION)'));

  // Verify handleCreateTerm dispatches schoolos:academic-context-updated
  const createTermStart = academicsSrc.indexOf('const handleCreateTerm');
  const setCurrentTermStart = academicsSrc.indexOf('const handleSetCurrentTerm');
  assert.ok(createTermStart > -1 && setCurrentTermStart > createTermStart);
  const createTermBlock = academicsSrc.slice(createTermStart, setCurrentTermStart);
  assert.ok(
    createTermBlock.includes('schoolos:academic-context-updated'),
    'handleCreateTerm must dispatch schoolos:academic-context-updated'
  );
});
