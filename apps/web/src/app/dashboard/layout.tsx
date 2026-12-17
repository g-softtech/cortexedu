'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, usePathname } from 'next/navigation';
import { useAuth } from '@/context/auth-context';
import { DashboardProvider, useDashboard } from '@/context/dashboard-context';
import { DashboardHeader } from '@/components/dashboard/dashboard-header';
import { DashboardSidebar } from '@/components/dashboard/dashboard-sidebar';
import { ActiveSupportSession, SupportAccessBanner, SupportWorkspaceContext } from '@/components/support-access-banner';
import { isPlatformWorkspaceActive, isPlatformAllowedRoute } from '@/lib/workspace-mode';
import '@/styles/dashboard.css';

function DashboardLayoutContent({ children }: { children: React.ReactNode }) {
  const { user, activeWorkspace, isLoading } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const {
    selectedCampus,
    setSelectedCampus,
    isSidebarCollapsed,
    toggleSidebar,
    isMobileMenuOpen,
    toggleMobileMenu,
    closeMobileMenu,
  } = useDashboard();

  // Guard: Portal-only accounts must never access the executive dashboard
  const isTeacherOnly = Boolean(
    user &&
    (user.portalType === 'TEACHER' || user.roles?.includes('TEACHER')) &&
    !user.roles?.includes('SUPER_ADMIN') &&
    !user.roles?.includes('TENANT_ADMIN') &&
    !user.roles?.includes('SCHOOL_ADMIN') &&
    user.platformRole !== 'SUPER_ADMIN'
  );

  const isGuardianOnly = Boolean(
    user &&
    (user.portalType === 'GUARDIAN' || user.roles?.includes('GUARDIAN')) &&
    !user.roles?.includes('SUPER_ADMIN') &&
    !user.roles?.includes('TENANT_ADMIN') &&
    !user.roles?.includes('SCHOOL_ADMIN') &&
    user.platformRole !== 'SUPER_ADMIN'
  );

  const isStudentOnly = Boolean(
    user &&
    (user.portalType === 'STUDENT' || user.roles?.includes('STUDENT')) &&
    !user.roles?.includes('SUPER_ADMIN') &&
    !user.roles?.includes('TENANT_ADMIN') &&
    !user.roles?.includes('SCHOOL_ADMIN') &&
    user.platformRole !== 'SUPER_ADMIN'
  );

  useEffect(() => {
    if (!isLoading) {
      if (isTeacherOnly) {
        router.replace('/portal/teacher');
      } else if (isGuardianOnly) {
        router.replace('/portal/guardian');
      } else if (isStudentOnly) {
        router.replace('/portal/student');
      }
    }
  }, [isLoading, isTeacherOnly, isGuardianOnly, isStudentOnly, router]);

  if (isTeacherOnly) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#0F172A', color: '#94A3B8' }}>
        <p>Redirecting to Teacher Portal...</p>
      </div>
    );
  }

  if (isGuardianOnly) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#0F172A', color: '#94A3B8' }}>
        <p>Redirecting to Guardian Portal...</p>
      </div>
    );
  }

  if (isStudentOnly) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#0F172A', color: '#94A3B8' }}>
        <p>Redirecting to Student Portal...</p>
      </div>
    );
  }

  const [activeSupportSession, setActiveSupportSession] = useState<ActiveSupportSession | null>(null);
  const inPlatformMode = isPlatformWorkspaceActive(user, activeWorkspace);
  const blockedSchoolRoute =
    !isLoading &&
    inPlatformMode &&
    !activeSupportSession &&
    pathname !== '/dashboard' &&
    !isPlatformAllowedRoute(pathname);

  return (
    <div className={`dash-shell${activeSupportSession ? ' support-readonly-mode' : ''}`}>
      <DashboardHeader
        isSidebarCollapsed={isSidebarCollapsed}
        onToggleSidebar={toggleSidebar}
        isMobileMenuOpen={isMobileMenuOpen}
        onToggleMobileMenu={toggleMobileMenu}
        selectedCampus={selectedCampus}
        onSelectCampus={setSelectedCampus}
      />
      <div className="dash-body">
        <DashboardSidebar
          isCollapsed={isSidebarCollapsed}
          isMobileOpen={isMobileMenuOpen}
          onCloseMobile={closeMobileMenu}
        />
        <main className="dash-content">
          <SupportAccessBanner
            isSuperAdmin={user?.platformRole === 'SUPER_ADMIN'}
            pathname={pathname}
            onNavigate={(path) => router.push(path)}
            onSessionChange={setActiveSupportSession}
          />
          {blockedSchoolRoute ? (
            <div
              data-testid="platform-school-route-guard"
              className="dash-card"
              style={{
                maxWidth: '640px',
                margin: '2rem auto',
                padding: '2rem',
                border: '1px solid rgba(210, 173, 54, 0.35)',
                background: 'rgba(210, 173, 54, 0.06)',
              }}
            >
              <h2 style={{ fontSize: '1.15rem', fontWeight: 800, color: 'var(--dash-text)', marginBottom: '0.5rem' }}>
                School Workspace Context Required
              </h2>
              <p style={{ fontSize: '0.88rem', color: 'var(--dash-text-muted)', lineHeight: 1.55, marginBottom: '1.25rem' }}>
                You are currently operating in the <strong>SchoolOS Platform Administration</strong> workspace (<code>platform-root</code>).
                School-scoped modules (<code>{pathname}</code>) are disabled until an explicit school workspace context is selected.
              </p>
              <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
                <Link href="/dashboard/platform" className="btn-primary" style={{ width: 'auto', padding: '0.5rem 1rem', textDecoration: 'none' }}>
                  Return to Platform Overview
                </Link>
                <Link href="/dashboard/platform/schools" className="btn-secondary" style={{ width: 'auto', padding: '0.5rem 1rem', textDecoration: 'none' }}>
                  Platform Schools
                </Link>
                <Link href="/dashboard/finance/platform-billing" className="btn-secondary" style={{ width: 'auto', padding: '0.5rem 1rem', textDecoration: 'none' }}>
                  Platform Billing
                </Link>
              </div>
            </div>
          ) : (
            <SupportWorkspaceContext.Provider value={activeSupportSession}>
              {children}
            </SupportWorkspaceContext.Provider>
          )}
        </main>
      </div>
    </div>
  );
}

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <DashboardProvider>
      <DashboardLayoutContent>
        {children}
      </DashboardLayoutContent>
    </DashboardProvider>
  );
}
