import type { ActiveWorkspace, TenantWorkspace, UserContext, WorkspaceItem } from '@/context/auth-context';

export type SidebarIconKey =
  | 'LayoutDashboard'
  | 'Building2'
  | 'FileCheck2'
  | 'CreditCard'
  | 'ShieldCheck'
  | 'BookOpen'
  | 'Calendar'
  | 'Users'
  | 'GraduationCap'
  | 'CalendarCheck2'
  | 'FileSpreadsheet'
  | 'Settings'
  | 'Award'
  | 'FileText'
  | 'Wallet'
  | 'Receipt'
  | 'FileMinus'
  | 'RefreshCw'
  | 'ShoppingBag'
  | 'Globe'
  | 'Inbox'
  | 'FolderTree'
  | 'Laptop'
  | 'CheckCircle2'
  | 'Sparkles'
  | 'Layers';

export interface SidebarNavItem {
  label: string;
  href: string;
  iconKey: SidebarIconKey;
  badge?: string;
  badgeType?: 'gold' | 'amber' | 'default';
}

export interface SidebarNavSection {
  title: string;
  items: SidebarNavItem[];
}

export const PLATFORM_ROOT_WORKSPACE: ActiveWorkspace = {
  type: 'PLATFORM',
  id: 'platform-root',
  name: 'SchoolOS Platform Administration',
  accessLevel: 'PLATFORM_SUPER_ADMIN',
  role: 'SUPER_ADMIN',
};

export function isPlatformAdminRole(platformRole?: string | null): boolean {
  return platformRole === 'SUPER_ADMIN' || platformRole === 'PLATFORM_OPERATOR';
}

export function hasExplicitSchoolWorkspace(activeWorkspace?: ActiveWorkspace | null): boolean {
  return Boolean(
    activeWorkspace &&
      activeWorkspace.type === 'TENANT' &&
      typeof activeWorkspace.schoolId === 'string' &&
      activeWorkspace.schoolId.trim().length > 0
  );
}

/**
 * Returns true when an authenticated Platform Super Admin or Platform Operator
 * is in Platform Governance mode (default state: no explicit school workspace selected).
 */
export function isPlatformWorkspaceActive(
  user?: UserContext | null,
  activeWorkspace?: ActiveWorkspace | null
): boolean {
  if (!user || !isPlatformAdminRole(user.platformRole)) {
    return false;
  }
  return !hasExplicitSchoolWorkspace(activeWorkspace);
}

/**
 * Resolves schoolId cleanly.
 * CRITICAL INVARIANT: Platform Super Admin / Operator never falls back silently
 * to `workspaces[0]` / first tenant school (e.g. Greenfield Academy).
 */
export function resolveExplicitSchoolId(
  user?: UserContext | null,
  activeWorkspace?: ActiveWorkspace | null,
  workspaces?: WorkspaceItem[]
): string | null {
  if (user && isPlatformAdminRole(user.platformRole)) {
    return hasExplicitSchoolWorkspace(activeWorkspace) ? activeWorkspace!.schoolId! : null;
  }

  if (activeWorkspace?.schoolId) {
    return activeWorkspace.schoolId;
  }
  if (user?.schoolId) {
    return user.schoolId;
  }
  if (workspaces) {
    for (const ws of workspaces) {
      if (ws.type === 'TENANT') {
        const tw = ws as TenantWorkspace;
        if (tw.schools && tw.schools.length > 0) {
          return tw.schools[0].schoolId;
        }
      }
    }
  }
  return null;
}

const PLATFORM_ALLOWED_PREFIXES = [
  '/dashboard/platform',
  '/dashboard/finance/platform-billing',
];

export function isPlatformAllowedRoute(pathname?: string | null): boolean {
  if (!pathname) return false;
  return PLATFORM_ALLOWED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
}

/**
 * Ensures any sidebar category containing the active route is expanded,
 * returning the exact previous object reference when no change is required
 * so React useEffect state updates remain strictly idempotent.
 */
export function reconcileOpenCategories(
  prev: Record<string, boolean>,
  sections: SidebarNavSection[],
  pathname?: string | null
): Record<string, boolean> {
  if (!pathname) return prev;
  let changed = false;
  let next = prev;

  for (const section of sections) {
    const hasActive = section.items.some(
      (item) =>
        pathname === item.href ||
        (item.href !== '/dashboard' && !item.href.includes('#') && pathname.startsWith(item.href))
    );
    if (hasActive && prev[section.title] !== true) {
      if (!changed) {
        next = { ...prev };
        changed = true;
      }
      next[section.title] = true;
    }
  }

  return changed ? next : prev;
}

export function getDashboardHeaderContext(
  user?: UserContext | null,
  activeWorkspace?: ActiveWorkspace | null
) {
  const platformMode = isPlatformWorkspaceActive(user, activeWorkspace);
  const fullName = user?.firstName
    ? `${user.firstName} ${user.lastName || ''}`.trim()
    : platformMode
    ? 'Platform Administrator'
    : 'School Administrator';
  const initials = user?.firstName
    ? `${user.firstName[0]}${user.lastName ? user.lastName[0] : ''}`.toUpperCase()
    : platformMode
    ? 'PA'
    : 'SA';

  if (platformMode) {
    return {
      isPlatformMode: true,
      brandHref: '/dashboard/platform',
      institutionLabel: activeWorkspace?.name || 'SchoolOS Platform Administration',
      adminName: fullName,
      adminRole: user?.platformRole || 'SUPER_ADMIN',
      adminEmail: user?.email || '',
      initials,
      showSchoolSelectors: false,
      showSchoolAlerts: false,
      settingsHref: '/dashboard/platform',
      settingsLabel: 'Platform Overview',
    };
  }

  return {
    isPlatformMode: false,
    brandHref: '/dashboard',
    institutionLabel: activeWorkspace?.schoolName || user?.schoolName || 'School Workspace',
    adminName: fullName,
    adminRole: user?.roles?.[0] || user?.platformRole || 'SCHOOL_ADMIN',
    adminEmail: user?.email || '',
    initials,
    showSchoolSelectors: true,
    showSchoolAlerts: true,
    settingsHref: '/dashboard/settings',
    settingsLabel: 'School Settings',
  };
}

export function getDashboardSidebarModeSections(
  user?: UserContext | null,
  activeWorkspace?: ActiveWorkspace | null
): { isPlatformMode: boolean; badgeLabel: string; sections: SidebarNavSection[] } {
  const platformMode = isPlatformWorkspaceActive(user, activeWorkspace);

  if (platformMode) {
    const isSuperAdmin = user?.platformRole === 'SUPER_ADMIN';
    const sections: SidebarNavSection[] = [
      {
        title: 'Platform Workspace',
        items: [
          {
            label: 'Platform Overview',
            href: '/dashboard/platform',
            iconKey: 'LayoutDashboard',
          },
          ...(isSuperAdmin
            ? [
                {
                  label: 'Platform Schools',
                  href: '/dashboard/platform/schools',
                  iconKey: 'Building2' as SidebarIconKey,
                },
                {
                  label: 'School Applications',
                  href: '/dashboard/platform/applications',
                  iconKey: 'FileCheck2' as SidebarIconKey,
                },
              ]
            : []),
        ],
      },
      {
        title: 'Billing & Governance',
        items: [
          {
            label: 'Platform Billing',
            href: '/dashboard/finance/platform-billing',
            iconKey: 'CreditCard',
          },
          {
            label: 'Policy & Audits',
            href: '/dashboard/platform#commercial-governance',
            iconKey: 'ShieldCheck',
          },
        ],
      },
    ];

    return {
      isPlatformMode: true,
      badgeLabel: 'Platform Mode',
      sections,
    };
  }

  const isFinanceOnly = Boolean(
    user &&
      (user.roles?.includes('BURSAR') || user.roles?.includes('ACCOUNTANT')) &&
      !user.roles?.includes('SUPER_ADMIN') &&
      !user.roles?.includes('TENANT_ADMIN') &&
      !user.roles?.includes('SCHOOL_ADMIN') &&
      user.platformRole !== 'SUPER_ADMIN'
  );

  const schoolSections: SidebarNavSection[] = [
    {
      title: 'Overview',
      items: [
        { label: 'Executive Dashboard', href: '/dashboard', iconKey: 'LayoutDashboard' },
        { label: 'Setup & Readiness', href: '/dashboard/setup', iconKey: 'CheckCircle2' },
      ],
    },
    {
      title: 'Academics',
      items: [
        { label: 'Campuses & Arms', href: '/dashboard/academics', iconKey: 'Building2' },
        { label: 'Subjects & Syllabi', href: '/dashboard/subjects', iconKey: 'BookOpen' },
        { label: 'Class Curriculum', href: '/dashboard/class-curriculum', iconKey: 'Layers' },
        { label: 'Departments', href: '/dashboard/departments', iconKey: 'FolderTree' },
        { label: 'Timetables & Venues', href: '/dashboard/timetable', iconKey: 'Calendar' },
      ],
    },
    {
      title: 'People & Attendance',
      items: [
        { label: 'Staff & Faculty', href: '/dashboard/staff', iconKey: 'Users' },
        { label: 'Faculty Assignments', href: '/dashboard/teacher-assignments', iconKey: 'Award' },
        { label: 'Student Directory', href: '/dashboard/students', iconKey: 'GraduationCap' },
        { label: 'Daily Attendance', href: '/dashboard/attendance', iconKey: 'CalendarCheck2' },
      ],
    },
    {
      title: 'Teaching & Grading',
      items: [
        { label: 'Teacher Gradebook', href: '/dashboard/teacher-gradebook', iconKey: 'FileSpreadsheet' },
        { label: 'Gradebook Config', href: '/dashboard/gradebook-config', iconKey: 'Settings' },
        { label: 'Gradebook Workflow', href: '/dashboard/gradebook-workflow', iconKey: 'CheckCircle2' },
        { label: 'Report Cards', href: '/dashboard/report-cards', iconKey: 'FileText' },
        { label: 'CBT & Examinations', href: '/dashboard/cbt/exams', iconKey: 'Laptop' },
        { label: 'Homework & Tasks', href: '/dashboard/homework', iconKey: 'BookOpen' },
      ],
    },
    {
      title: 'Finance & Billing',
      items: [
        { label: 'Fee Structures', href: '/dashboard/finance/fee-structures', iconKey: 'CreditCard' },
        { label: 'Cohort Billing Runs', href: '/dashboard/finance/school-billing', iconKey: 'Sparkles' },
        { label: 'Student Invoices', href: '/dashboard/finance/invoices', iconKey: 'Receipt' },
        { label: 'Receipts & Payments', href: '/dashboard/finance/receipts', iconKey: 'FileText' },
        { label: 'Credit Notes', href: '/dashboard/finance/credit-notes', iconKey: 'FileMinus' },
        { label: 'Refunds & Adjustments', href: '/dashboard/finance/refunds', iconKey: 'RefreshCw' },
        { label: 'Wallets & Balances', href: '/dashboard/finance/wallets', iconKey: 'Wallet' },
        { label: 'Financial Reports', href: '/dashboard/finance/reports', iconKey: 'FileSpreadsheet' },
      ],
    },
    {
      title: 'Admissions & Website',
      items: [
        { label: 'Student Admissions', href: '/dashboard/admissions', iconKey: 'GraduationCap' },
        {
          label: 'Admissions Enquiries',
          href: '/dashboard/website/enquiries',
          iconKey: 'Inbox',
          badge: '8 New',
          badgeType: 'gold',
        },
        { label: 'Website Studio', href: '/dashboard/website', iconKey: 'Globe' },
      ],
    },
    {
      title: 'School Operations',
      items: [
        { label: 'Store Products', href: '/dashboard/marketplace/products', iconKey: 'ShoppingBag' },
        { label: 'Store Orders', href: '/dashboard/marketplace/orders', iconKey: 'Receipt' },
        { label: 'School Settings', href: '/dashboard/settings', iconKey: 'Settings' },
      ],
    },
  ];

  const filteredSections = isFinanceOnly
    ? schoolSections.filter((s) => s.title === 'Finance & Billing')
    : schoolSections;

  return {
    isPlatformMode: false,
    badgeLabel: 'All 23 Routes',
    sections: filteredSections,
  };
}
