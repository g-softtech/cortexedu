import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  PLATFORM_ROOT_WORKSPACE,
  isPlatformWorkspaceActive,
  resolveExplicitSchoolId,
  isPlatformAllowedRoute,
  reconcileOpenCategories,
  getDashboardHeaderContext,
  getDashboardSidebarModeSections,
} from '../src/lib/workspace-mode.ts';

const webRoot = path.resolve(import.meta.dirname, '..');
const readWeb = (rel) => fs.readFileSync(path.join(webRoot, rel), 'utf8');

const superAdminUser = {
  userId: 'usr-super',
  email: 'sadeawo85@gmail.com',
  firstName: 'Sade',
  lastName: 'Awodiya',
  platformRole: 'SUPER_ADMIN',
  portalType: 'SUPER_ADMIN',
  accessLevel: 'PLATFORM_SUPER_ADMIN',
  redirectUrl: '/dashboard/platform',
};

const gfaTenantWorkspaces = [
  {
    type: 'PLATFORM',
    id: 'platform-root',
    name: 'SchoolOS Platform Administration',
    role: 'SUPER_ADMIN',
    accessLevel: 'PLATFORM_SUPER_ADMIN',
  },
  {
    type: 'TENANT',
    tenantId: 'ten-gfa',
    tenantName: 'Greenfield Education Trust',
    slug: 'gfa-trust',
    isOrganizationWide: true,
    accessLevel: 'PLATFORM_SUPER_ADMIN',
    schools: [
      {
        schoolId: 'sch-gfa',
        schoolName: 'Greenfield Academy',
        schoolCode: 'GFA',
        accessType: 'ORGANIZATION_WIDE',
        campuses: [],
      },
    ],
  },
];

const schoolAdminUser = {
  userId: 'usr-soat-admin',
  email: 'admin@soat.test',
  firstName: 'Tolu',
  lastName: 'Admin',
  platformRole: 'USER',
  portalType: 'SCHOOL_ADMIN',
  accessLevel: 'SCHOOL_WIDE',
  tenantId: 'ten-soat',
  schoolId: 'sch-soat',
  schoolName: 'SOAT Academy',
  roles: ['SCHOOL_ADMIN'],
};

const bursarUser = {
  ...schoolAdminUser,
  userId: 'usr-bursar',
  portalType: 'SCHOOL_ADMIN',
  roles: ['BURSAR'],
};

test('1. Super Admin login initializes platform-root workspace and routes to /dashboard/platform', () => {
  const authCtxSrc = readWeb('src/context/auth-context.tsx');
  assert.ok(authCtxSrc.includes("selectWorkspace('platform-root')"), 'AuthProvider must select platform-root for SUPER_ADMIN');
  assert.ok(authCtxSrc.includes("removeItem('schoolos_active_workspace')"), 'logout must clear stored active workspace');

  assert.equal(isPlatformWorkspaceActive(superAdminUser, null), true);
  assert.equal(isPlatformWorkspaceActive(superAdminUser, PLATFORM_ROOT_WORKSPACE), true);

  const dashPageSrc = readWeb('src/app/dashboard/page.tsx');
  assert.ok(dashPageSrc.includes("router.replace('/dashboard/platform')"), '/dashboard must redirect unselected SUPER_ADMIN to /dashboard/platform');
});

test('2. Platform Overview landing page does not request or display GFA school metrics', () => {
  const platformOverviewSrc = readWeb('src/app/dashboard/platform/page.tsx');
  for (const endpoint of [
    'api/v1/platform/schools',
    'api/v1/platform/school-applications',
    'api/v1/finance/platform-billing/platform/overview',
    'api/v1/finance/commercial/policy',
    'api/v1/finance/commercial/policy/audits',
  ]) {
    assert.ok(platformOverviewSrc.includes(endpoint), `Platform Overview should query ${endpoint}`);
  }

  for (const forbidden of [
    'api/v1/students',
    'api/v1/staff',
    'api/v1/academics/',
    'api/v1/attendance',
    'api/v1/school-setup/progress',
    'school-billing',
    'Greenfield',
  ]) {
    assert.equal(platformOverviewSrc.includes(forbidden), false, `Platform Overview must not reference ${forbidden}`);
  }
});

test('3. Header removes Greenfield fallback, campus selector, and school term badge in Platform mode', () => {
  for (const ws of [null, PLATFORM_ROOT_WORKSPACE]) {
    const hdr = getDashboardHeaderContext(superAdminUser, ws);
    assert.equal(hdr.isPlatformMode, true);
    assert.equal(hdr.institutionLabel, 'SchoolOS Platform Administration');
    assert.equal(hdr.brandHref, '/dashboard/platform');
    assert.equal(hdr.showSchoolSelectors, false);
    assert.equal(hdr.showSchoolAlerts, false);
    assert.equal(hdr.settingsHref, '/dashboard/platform');
    assert.equal(hdr.institutionLabel.includes('Greenfield'), false);
  }

  const headerSrc = readWeb('src/components/dashboard/dashboard-header.tsx');
  assert.equal(headerSrc.includes('Greenfield Academy'), false, 'DashboardHeader must not hardcode Greenfield Academy');
  assert.ok(headerSrc.includes('{headerCtx.showSchoolSelectors &&'), 'Campus/session controls must be gated by showSchoolSelectors');
  assert.ok(headerSrc.includes('{headerCtx.showSchoolAlerts &&'), 'School alert bell must be gated by showSchoolAlerts');
});

test('4. Sidebar shows only Platform routes and excludes all School Admin routes in Platform mode', () => {
  const mode = getDashboardSidebarModeSections(superAdminUser, PLATFORM_ROOT_WORKSPACE);
  assert.equal(mode.isPlatformMode, true);
  assert.equal(mode.badgeLabel, 'Platform Mode');

  const hrefs = mode.sections.flatMap((s) => s.items.map((i) => i.href));
  assert.ok(hrefs.includes('/dashboard/platform'));
  assert.ok(hrefs.includes('/dashboard/platform/schools'));
  assert.ok(hrefs.includes('/dashboard/platform/applications'));
  assert.ok(hrefs.includes('/dashboard/finance/platform-billing'));
  assert.ok(hrefs.includes('/dashboard/platform#commercial-governance'));

  for (const schoolHref of [
    '/dashboard',
    '/dashboard/setup',
    '/dashboard/academics',
    '/dashboard/staff',
    '/dashboard/students',
    '/dashboard/attendance',
    '/dashboard/finance/school-billing',
    '/dashboard/finance/invoices',
    '/dashboard/settings',
  ]) {
    assert.equal(hrefs.includes(schoolHref), false, `Platform sidebar must exclude School Admin route ${schoolHref}`);
  }
});

test('5. Unselected Super Admin cannot load school-scoped routes via first-tenant fallback', () => {
  assert.equal(resolveExplicitSchoolId(superAdminUser, null, gfaTenantWorkspaces), null);
  assert.equal(resolveExplicitSchoolId(superAdminUser, PLATFORM_ROOT_WORKSPACE, gfaTenantWorkspaces), null);

  assert.equal(isPlatformAllowedRoute('/dashboard/platform'), true);
  assert.equal(isPlatformAllowedRoute('/dashboard/platform/schools'), true);
  assert.equal(isPlatformAllowedRoute('/dashboard/platform/applications'), true);
  assert.equal(isPlatformAllowedRoute('/dashboard/finance/platform-billing'), true);

  for (const blocked of [
    '/dashboard/students',
    '/dashboard/staff',
    '/dashboard/academics',
    '/dashboard/finance/school-billing',
    '/dashboard/finance/invoices',
    '/dashboard/settings',
    '/dashboard/setup',
  ]) {
    assert.equal(isPlatformAllowedRoute(blocked), false, `${blocked} must be blocked in Platform mode`);
  }

  const layoutSrc = readWeb('src/app/dashboard/layout.tsx');
  assert.ok(layoutSrc.includes('blockedSchoolRoute ?'), 'DashboardLayout must block school routes in Platform mode');
  const dashCtxSrc = readWeb('src/context/dashboard-context.tsx');
  assert.ok(dashCtxSrc.includes('resolveExplicitSchoolId('), 'DashboardContext must use resolveExplicitSchoolId');
  const pbPageSrc = readWeb('src/app/dashboard/finance/platform-billing/page.tsx');
  assert.ok(pbPageSrc.includes('resolveExplicitSchoolId('), 'PlatformBillingPortalPage must use resolveExplicitSchoolId without schools[0] fallback');
});

test('6. School Admin and Bursar retain current dashboard header, sidebar, and school context behavior', () => {
  assert.equal(isPlatformWorkspaceActive(schoolAdminUser, null), false);
  assert.equal(resolveExplicitSchoolId(schoolAdminUser, null, []), 'sch-soat');

  const hdr = getDashboardHeaderContext(schoolAdminUser, null);
  assert.equal(hdr.isPlatformMode, false);
  assert.equal(hdr.institutionLabel, 'SOAT Academy');
  assert.equal(hdr.showSchoolSelectors, true);
  assert.equal(hdr.showSchoolAlerts, true);
  assert.equal(hdr.settingsHref, '/dashboard/settings');

  const adminSidebar = getDashboardSidebarModeSections(schoolAdminUser, null);
  assert.equal(adminSidebar.isPlatformMode, false);
  assert.equal(adminSidebar.badgeLabel, 'All 23 Routes');
  const adminHrefs = adminSidebar.sections.flatMap((s) => s.items.map((i) => i.href));
  assert.ok(adminHrefs.includes('/dashboard/students'));
  assert.ok(adminHrefs.includes('/dashboard/finance/school-billing'));
  assert.equal(adminHrefs.includes('/dashboard/platform/schools'), false);

  const bursarSidebar = getDashboardSidebarModeSections(bursarUser, null);
  assert.deepEqual(
    bursarSidebar.sections.map((s) => s.title),
    ['Finance & Billing']
  );
});

test('7. Sidebar avoids infinite re-render loops and every Platform sidebar link targets a valid, allowlisted destination', () => {
  const sidebarSrc = readWeb('src/components/dashboard/dashboard-sidebar.tsx');
  assert.ok(sidebarSrc.includes('useMemo('), 'DashboardSidebar must memoize sidebarMode/navigationSections');
  assert.ok(sidebarSrc.includes('reconcileOpenCategories(prev, navigationSections, pathname)'), 'DashboardSidebar must use idempotent reconcileOpenCategories');
  assert.equal(sidebarSrc.includes('preventDefault'), false, 'DashboardSidebar must not call preventDefault on navigation links');

  const mode = getDashboardSidebarModeSections(superAdminUser, PLATFORM_ROOT_WORKSPACE);
  const items = mode.sections.flatMap((s) => s.items);

  // Verify idempotent state reconciliation returns exact prev reference (no infinite loop) across all platform routes
  const alreadyOpen = {
    'Platform Workspace': true,
    'Billing & Governance': true,
  };
  for (const route of [
    '/dashboard/platform',
    '/dashboard/platform/schools',
    '/dashboard/platform/applications',
    '/dashboard/finance/platform-billing',
  ]) {
    const next = reconcileOpenCategories(alreadyOpen, mode.sections, route);
    assert.strictEqual(next, alreadyOpen, `reconcileOpenCategories must return exact prev reference on ${route}`);
    assert.equal(isPlatformAllowedRoute(route), true, `Destination route ${route} must be allowlisted`);
  }

  // Verify collapsed active category expands cleanly once and then stabilizes
  const collapsed = { 'Platform Workspace': false, 'Billing & Governance': false };
  const expanded = reconcileOpenCategories(collapsed, mode.sections, '/dashboard/finance/platform-billing');
  assert.notStrictEqual(expanded, collapsed);
  assert.equal(expanded['Billing & Governance'], true);
  assert.strictEqual(reconcileOpenCategories(expanded, mode.sections, '/dashboard/finance/platform-billing'), expanded);

  // Verify all 5 intended links map to existing Next.js route pages / anchor
  const expectedDestinations = [
    ['Platform Overview', '/dashboard/platform', 'src/app/dashboard/platform/page.tsx'],
    ['Platform Schools', '/dashboard/platform/schools', 'src/app/dashboard/platform/schools/page.tsx'],
    ['School Applications', '/dashboard/platform/applications', 'src/app/dashboard/platform/applications/page.tsx'],
    ['Platform Billing', '/dashboard/finance/platform-billing', 'src/app/dashboard/finance/platform-billing/page.tsx'],
    ['Policy & Audits', '/dashboard/platform#commercial-governance', 'src/app/dashboard/platform/page.tsx'],
  ];

  assert.equal(items.length, expectedDestinations.length);
  for (const [label, href, pageFile] of expectedDestinations) {
    const found = items.find((i) => i.label === label && i.href === href);
    assert.ok(found, `Missing sidebar link ${label} -> ${href}`);
    assert.equal(fs.existsSync(path.join(webRoot, pageFile)), true, `Destination page missing: ${pageFile}`);
  }
  assert.ok(readWeb('src/app/dashboard/platform/page.tsx').includes('id="commercial-governance"'), 'Policy & Audits anchor missing on /dashboard/platform');
});
