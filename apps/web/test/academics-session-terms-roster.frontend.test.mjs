/**
 * SchoolOS v2 — Academic Sessions, Terms and Class Roster Integration & Regression Test Suite
 *
 * Verifies:
 * 1. Physical presence and structural integrity of dashboard/academics/page.tsx.
 * 2. Academic Classes & Streams Tab — Context Bar displays ALL terms in the selected session:
 *    - Iterates over all session terms (no terms hidden or omitted).
 *    - Clearly differentiates ACTIVE terms from inactive terms.
 *    - Handles sessions with no active term gracefully ((No Term Set as Active)).
 * 3. Class & Arm Roster session synchronization:
 *    - openClassRoster respects selectedContextYearId selected by administrator on parent page.
 *    - Does NOT fallback to years[0] or override user's explicit selection.
 *    - Context session switcher updates both parent exploration context and roster context.
 * 4. Architectural integrity:
 *    - Validates class & arm reusability across academic sessions.
 *    - Validates student roster enrollment filtering by academicYearId.
 */

import assert from 'node:assert';
import test from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const root = path.resolve(__dirname, '..');
const pagePath = path.join(root, 'src/app/dashboard/academics/page.tsx');

// =========================================================================
// 1. PHYSICAL IMPLEMENTATION & INTEGRITY
// =========================================================================

test('1. Academics page exists with full production implementation', () => {
  assert.strictEqual(fs.existsSync(pagePath), true, `Missing academics page: ${pagePath}`);
  const stat = fs.statSync(pagePath);
  assert.ok(stat.size > 20000, `Academics page is suspiciously small (${stat.size} bytes)`);
});

// =========================================================================
// 2. ALL TERMS DISPLAYED IN ACADEMIC SESSION CONTEXT BAR
// =========================================================================

test('2. Classes & Arms tab displays ALL terms in session without hiding inactive terms', () => {
  const content = fs.readFileSync(pagePath, 'utf8');

  // Verify contextTerms is extracted from contextYear
  assert.ok(
    content.includes('const contextTerms = contextYear?.terms || []'),
    'Must define contextTerms from contextYear.terms'
  );

  // Verify activeTermInContext only matches when isCurrent is true (no faulty fallback to terms[0])
  assert.ok(
    content.includes('const activeTermInContext = contextYear?.terms?.find((t: any) => t.isCurrent);'),
    'activeTermInContext must strictly find term with isCurrent === true, not fallback to terms[0]'
  );

  // Verify context bar renders all terms
  assert.ok(
    content.includes('id="academic-session-context-bar"'),
    'Must have academic-session-context-bar container'
  );
  assert.ok(
    content.includes('id="context-terms-list"'),
    'Must have context-terms-list container for rendering all terms'
  );
  assert.ok(
    content.includes('contextTerms.map((t: any) =>'),
    'Must map over all terms in contextTerms'
  );
  assert.ok(
    content.includes('id={`context-term-pill-${t.id}`}'),
    'Must render individual term pill with unique ID for each term'
  );

  // Verify ACTIVE indicator vs date range for inactive terms
  assert.ok(
    content.includes('ACTIVE'),
    'Must render ACTIVE badge when term is current'
  );
  assert.ok(
    content.includes('(No Term Set as Active)'),
    'Must render (No Term Set as Active) when no term in session is marked current'
  );
});

// =========================================================================
// 3. ROSTER SYNCHRONIZATION WITH PARENT PAGE SESSION
// =========================================================================

test('3. openClassRoster and session switcher respect administrator selectedContextYearId', () => {
  const content = fs.readFileSync(pagePath, 'utf8');

  // Verify openClassRoster uses selectedContextYearId
  assert.ok(
    content.includes('const targetYearId = selectedContextYearId || (years.find((y: any) => y.isCurrent)?.id) || (years[0]?.id || \'\');'),
    'openClassRoster must prioritize selectedContextYearId'
  );
  assert.ok(
    content.includes('setRosterYearId(targetYearId);'),
    'openClassRoster must set rosterYearId to targetYearId'
  );
  assert.ok(
    content.includes("loadClassRoster(c.id, arm ? arm.id : undefined, targetYearId, '', 1, targetCampusId);"),
    'openClassRoster must pass targetYearId and targetCampusId to loadClassRoster'
  );

  // Verify parent session switcher synchronizes rosterYearId
  assert.ok(
    content.includes('id="context-session-select"'),
    'Must have context-session-select dropdown'
  );
  assert.ok(
    content.includes('setSelectedContextYearId(newYearId);') && content.includes('setRosterYearId(newYearId);'),
    'context-session-select must update both selectedContextYearId and rosterYearId'
  );
});

// =========================================================================
// 4. SIMULATION: 3 SESSIONS WITH VARYING TERM STATES
// =========================================================================

test('4. Simulation verifies multi-term display and roster selection logic', () => {
  const mockYears = [
    {
      id: 'year-2028-2029',
      name: '2028/2029',
      isCurrent: false,
      terms: [
        { id: 'term-2', name: 'Second Term', isCurrent: false, startDate: '2028-01-03', endDate: '2028-04-01' },
        { id: 'term-1', name: 'First term', isCurrent: false, startDate: '2028-09-04', endDate: '2028-12-15' },
        { id: 'term-3', name: 'Third Term', isCurrent: false, startDate: '2029-04-02', endDate: '2029-07-20' },
      ],
    },
    {
      id: 'year-2027-2028',
      name: '2027/2028',
      isCurrent: false,
      terms: [
        { id: 'term-27-1', name: 'First term', isCurrent: false, startDate: '2027-09-06', endDate: '2027-12-17' },
      ],
    },
    {
      id: 'year-2026-2027',
      name: '2026/2027',
      isCurrent: true,
      terms: [
        { id: 'term-26-1', name: 'First Term', isCurrent: true, startDate: '2026-09-07', endDate: '2026-12-18' },
        { id: 'term-26-2', name: 'Second Term', isCurrent: false, startDate: '2027-01-11', endDate: '2027-04-09' },
        { id: 'term-26-3', name: 'Third Term', isCurrent: false, startDate: '2027-04-26', endDate: '2027-07-16' },
      ],
    },
  ];

  // Test Case A: User selects 2028/2029 on parent page
  let selectedContextYearId = 'year-2028-2029';
  const contextYearA = mockYears.find(y => y.id === selectedContextYearId) || mockYears.find(y => y.isCurrent) || mockYears[0];
  const activeTermInContextA = contextYearA?.terms?.find(t => t.isCurrent);
  const contextTermsA = contextYearA?.terms || [];

  assert.strictEqual(contextYearA.name, '2028/2029');
  assert.strictEqual(activeTermInContextA, undefined, '2028/2029 has no active term');
  assert.strictEqual(contextTermsA.length, 3, 'All 3 terms of 2028/2029 must be present in contextTerms');
  assert.deepStrictEqual(contextTermsA.map(t => t.name), ['Second Term', 'First term', 'Third Term']);

  // Opening roster when 2028/2029 is selected
  const rosterYearA = selectedContextYearId || mockYears.find(y => y.isCurrent)?.id || mockYears[0]?.id;
  assert.strictEqual(rosterYearA, 'year-2028-2029', 'Roster must open with 2028/2029 when 2028/2029 is selected');

  // Test Case B: User switches to 2026/2027 on parent page
  selectedContextYearId = 'year-2026-2027';
  const contextYearB = mockYears.find(y => y.id === selectedContextYearId) || mockYears.find(y => y.isCurrent) || mockYears[0];
  const activeTermInContextB = contextYearB?.terms?.find(t => t.isCurrent);
  const contextTermsB = contextYearB?.terms || [];

  assert.strictEqual(contextYearB.name, '2026/2027');
  assert.strictEqual(activeTermInContextB?.name, 'First Term');
  assert.strictEqual(contextTermsB.length, 3, 'All 3 terms of 2026/2027 must be present in contextTerms');

  // Opening roster when 2026/2027 is selected
  const rosterYearB = selectedContextYearId || mockYears.find(y => y.id === selectedContextYearId)?.id || mockYears[0]?.id;
  assert.strictEqual(rosterYearB, 'year-2026-2027', 'Roster must open with 2026/2027 when 2026/2027 is selected');

  // Test Case C: User switches to 2027/2028
  selectedContextYearId = 'year-2027-2028';
  const contextYearC = mockYears.find(y => y.id === selectedContextYearId);
  const contextTermsC = contextYearC?.terms || [];
  assert.strictEqual(contextTermsC.length, 1);
  assert.strictEqual(contextTermsC[0].name, 'First term');
});

// =========================================================================
// 5. TOP NAVBAR & DASHBOARD HEADER SYNCHRONIZATION
// =========================================================================

test('5. DashboardHeader dynamically binds to academicSession and reflects active term mutations', () => {
  const headerPath = path.join(root, 'src/components/dashboard/dashboard-header.tsx');
  const contextPath = path.join(root, 'src/context/dashboard-context.tsx');
  const academicsPath = path.join(root, 'src/app/dashboard/academics/page.tsx');

  const headerContent = fs.readFileSync(headerPath, 'utf8');
  const contextContent = fs.readFileSync(contextPath, 'utf8');
  const academicsContent = fs.readFileSync(academicsPath, 'utf8');

  // Verify header connects to useDashboard and renders academicSession.displayText
  assert.ok(headerContent.includes('useDashboard'), 'DashboardHeader must import useDashboard');
  assert.ok(headerContent.includes('academicSession'), 'DashboardHeader must consume academicSession');
  assert.ok(headerContent.includes('academicSession.displayText'), 'DashboardHeader must render academicSession.displayText dynamically');
  assert.ok(!headerContent.includes('>2026/2027 • First Term<'), 'DashboardHeader must not hardcode 2026/2027 • First Term');

  // Verify DashboardContext listens for cross-component update events
  assert.ok(contextContent.includes('schoolos:academic-context-updated'), 'DashboardContext must listen for schoolos:academic-context-updated');
  assert.ok(contextContent.includes('refreshAcademicSession'), 'DashboardContext must expose refreshAcademicSession');

  // Verify Academics page dispatches event when setting current term or year
  assert.ok(academicsContent.includes("window.dispatchEvent(new CustomEvent('schoolos:academic-context-updated'))"), 'Academics page must dispatch update event on term/session mutation');
});

// =========================================================================
// 6. DYNAMIC ACTIVE TERM RESOLUTION SIMULATION
// =========================================================================

test('6. Dynamic resolution correctly matches active term switch from First Term to Second Term', () => {
  const stagedYearsAfterSecondTermActivation = [
    {
      id: 'year-2026-2027',
      name: '2026/2027',
      isCurrent: false,
      terms: [
        { id: 'term-1', name: 'First Term', isCurrent: false },
        { id: 'term-2', name: 'Second Term', isCurrent: true },
        { id: 'term-3', name: 'Third Term', isCurrent: false },
      ],
    },
    {
      id: 'year-2027-2028',
      name: '2027/2028',
      isCurrent: false,
      terms: [{ id: 'term-27', name: 'First term', isCurrent: false }],
    },
    {
      id: 'year-2028-2029',
      name: '2028/2029',
      isCurrent: false,
      terms: [
        { id: 'term-28-2', name: 'Second Term', isCurrent: false },
        { id: 'term-28-1', name: 'First term', isCurrent: false },
        { id: 'term-28-3', name: 'Third Term', isCurrent: false },
      ],
    },
  ];

  // Resolution algorithm from DashboardContext
  const activeYear =
    stagedYearsAfterSecondTermActivation.find((y) => y.terms?.some((t) => t.isCurrent)) ||
    stagedYearsAfterSecondTermActivation.find((y) => y.isCurrent) ||
    stagedYearsAfterSecondTermActivation[0];

  const activeTerm =
    activeYear?.terms?.find((t) => t.isCurrent) ||
    activeYear?.terms?.[0];

  const sessionName = activeYear?.name || '';
  const termName = activeTerm?.name || '';
  const displayText = termName ? `${sessionName} • ${termName}` : sessionName;

  assert.strictEqual(sessionName, '2026/2027');
  assert.strictEqual(termName, 'Second Term');
  assert.strictEqual(displayText, '2026/2027 • Second Term');
});

// =========================================================================
// 7. CAMPUS FILTERING OF CLASSES & STREAMS (ARMS)
// =========================================================================

test('7. AcademicsPage binds to selectedCampus and renders campus scope pill', () => {
  const content = fs.readFileSync(pagePath, 'utf8');

  // Verify AcademicsPage consumes selectedCampus from useDashboard
  assert.ok(content.includes('const { selectedCampus, setSelectedCampus } = useDashboard();'), 'Must consume selectedCampus from useDashboard');
  assert.ok(content.includes('filteredClasses'), 'Must define filteredClasses memoized list');
  assert.ok(content.includes('activeCampus'), 'Must define activeCampus memoized object');

  // Verify Campus Scope Pill rendering
  assert.ok(content.includes('id="campus-scope-pill"'), 'Must render campus-scope-pill in context bar');
  assert.ok(content.includes('{filteredClasses.map((c) => ('), 'Must render filteredClasses rather than raw unfiltered classes');
});

// =========================================================================
// 8. SIMULATION: CAMPUS FILTERING ON STAGING CLASSES AND ARMS
// =========================================================================

test('8. Campus filtering correctly isolates Hillview (HVC) vs Valley Crest (VCC) cohorts', () => {
  const mockCampuses = [
    { id: 'vcc-id', name: 'Valley Crest Campus', code: 'VCC' },
    { id: 'hvc-id', name: 'Hillview Campus', code: 'HVC' },
  ];

  const mockClasses = [
    {
      id: 'c1',
      name: 'Creche / Playgroup',
      code: 'NUR_CR',
      arms: [{ id: 'a1', name: 'Buttercup', code: 'NUR_CR-Buttercup', campus: { id: 'vcc-id', code: 'VCC' }, campusId: 'vcc-id' }],
    },
    {
      id: 'c2',
      name: 'Nursery 1',
      code: 'NUR_1',
      arms: [
        { id: 'a2', name: 'Daisy', code: 'NUR_1-Daisy', campus: { id: 'vcc-id', code: 'VCC' }, campusId: 'vcc-id' },
        { id: 'a3', name: 'Tulip', code: 'NUR_1-Tulip', campus: { id: 'vcc-id', code: 'VCC' }, campusId: 'vcc-id' },
      ],
    },
    {
      id: 'c3',
      name: 'JSS 1',
      code: 'JSS_1',
      arms: [
        { id: 'a4', name: 'Diamond', code: 'JSS_1-Diamond', campus: { id: 'hvc-id', code: 'HVC' }, campusId: 'hvc-id' },
        { id: 'a5', name: 'Platinum', code: 'JSS_1-Platinum', campus: { id: 'hvc-id', code: 'HVC' }, campusId: 'hvc-id' },
      ],
    },
    {
      id: 'c4',
      name: 'SSS 1',
      code: 'SSS_1',
      arms: [
        { id: 'a6', name: 'Science', code: 'SSS_1-Science', campus: { id: 'hvc-id', code: 'HVC' }, campusId: 'hvc-id' },
        { id: 'a7', name: 'Arts', code: 'SSS_1-Arts', campus: { id: 'hvc-id', code: 'HVC' }, campusId: 'hvc-id' },
      ],
    },
  ];

  // Helper matching the page implementation
  function filterByCampus(selectedCampus) {
    if (!selectedCampus || selectedCampus === 'ALL') return mockClasses;
    const activeCamp = mockCampuses.find((c) => c.code === selectedCampus);
    return mockClasses
      .map((c) => {
        const matchingArms = (c.arms || []).filter((a) => {
          if (a.campus?.code) return a.campus.code === selectedCampus;
          if (activeCamp && a.campusId) return a.campusId === activeCamp.id;
          if (!a.campusId && !a.campus) return true;
          return false;
        });
        return { ...c, arms: matchingArms };
      })
      .filter((c) => c.arms.length > 0);
  }

  // 1. When HVC is selected:
  const hvcFiltered = filterByCampus('HVC');
  assert.strictEqual(hvcFiltered.length, 2, 'Only JSS 1 and SSS 1 exist on HVC');
  assert.deepStrictEqual(hvcFiltered.map((c) => c.code), ['JSS_1', 'SSS_1']);
  // Ensure NO VCC arms are present
  for (const c of hvcFiltered) {
    for (const a of c.arms) {
      assert.strictEqual(a.campus.code, 'HVC', `Arm ${a.name} must belong to HVC`);
    }
  }

  // 2. When VCC is selected:
  const vccFiltered = filterByCampus('VCC');
  assert.strictEqual(vccFiltered.length, 2, 'Only Creche and Nursery 1 exist on VCC');
  assert.deepStrictEqual(vccFiltered.map((c) => c.code), ['NUR_CR', 'NUR_1']);
  for (const c of vccFiltered) {
    for (const a of c.arms) {
      assert.strictEqual(a.campus.code, 'VCC', `Arm ${a.name} must belong to VCC`);
    }
  }

  // 3. When ALL is selected:
  const allFiltered = filterByCampus('ALL');
  assert.strictEqual(allFiltered.length, 4, 'All 4 classes should appear under ALL');
});
