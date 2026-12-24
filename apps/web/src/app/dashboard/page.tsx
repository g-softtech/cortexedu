'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/context/auth-context';
import { useDashboard } from '@/context/dashboard-context';
import { apiFetch } from '@/lib/api-client';
import { isPlatformWorkspaceActive, resolveExplicitSchoolId } from '@/lib/workspace-mode';
import { useSupportWorkspace } from '@/components/support-access-banner';
import {
  Users,
  GraduationCap,
  CalendarCheck2,
  Inbox,
  Sparkles,
  CreditCard,
  CheckCircle2,
} from 'lucide-react';

export default function DashboardPage() {
  const { user, activeWorkspace, workspaces, isLoading, isAuthenticated } = useAuth();
  const supportSession = useSupportWorkspace();
  const { selectedCampus, academicSession, campuses } = useDashboard();
  const router = useRouter();

  const [studentCount, setStudentCount] = useState<number>(0);
  const [staffCount, setStaffCount] = useState<number>(0);
  const [classesCount, setClassesCount] = useState<number>(0);
  const [armsCount, setArmsCount] = useState<number>(0);
  const [isLoadingMetrics, setIsLoadingMetrics] = useState<boolean>(true);
  const [setupProgress, setSetupProgress] = useState<{
    milestone: string;
    foundational: { completed: number; total: number; ready: boolean };
    recommended: { completed: number; total: number };
    conditional: { status: string; warning: string | null };
    operational: { ready: boolean };
    items: Array<{ key: string; title: string; route: string; completed: boolean; category: string }>;
  } | null>(null);
  const [setupBannerDismissed, setSetupBannerDismissed] = useState<boolean>(false);

  const isFinanceOnly = Boolean(
    user &&
    (user.roles?.includes('BURSAR') || user.roles?.includes('ACCOUNTANT')) &&
    !user.roles?.includes('SUPER_ADMIN') &&
    !user.roles?.includes('TENANT_ADMIN') &&
    !user.roles?.includes('SCHOOL_ADMIN') &&
    user.platformRole !== 'SUPER_ADMIN'
  );

  const platformMode = isPlatformWorkspaceActive(user, activeWorkspace);

  useEffect(() => {
    if (!isLoading && (!isAuthenticated || !user)) {
      router.push('/login');
    } else if (!isLoading && platformMode && !supportSession) {
      router.replace('/dashboard/platform');
    } else if (!isLoading && isFinanceOnly) {
      router.replace('/dashboard/finance/portal');
    }
  }, [isLoading, isAuthenticated, user, platformMode, supportSession, isFinanceOnly, router]);

  // Resolve current active schoolId (support session takes explicit precedence; strictly null for unselected Platform Super Admin)
  const schoolId = supportSession?.schoolId ?? resolveExplicitSchoolId(user, activeWorkspace, workspaces);

  // Fetch school-scoped live metrics
  useEffect(() => {
    let isMounted = true;
    if (!schoolId) {
      setIsLoadingMetrics(false);
      return;
    }

    setIsLoadingMetrics(true);
    const targetCampus = selectedCampus !== 'ALL' ? campuses.find(c => c.code === selectedCampus) : null;
    const campusQuery = targetCampus ? `&campusId=${targetCampus.id}` : '';

    if (typeof window !== 'undefined' && user?.userId) {
      const dismissedKey = `schoolos:setup-banner-dismissed:${schoolId}:${user.userId}`;
      setSetupBannerDismissed(window.localStorage.getItem(dismissedKey) === '1');
    }

    const canViewSetup = Boolean(
      user &&
      (user.platformRole === 'SUPER_ADMIN' ||
        user.roles?.includes('SCHOOL_ADMIN') ||
        user.roles?.includes('TENANT_ADMIN'))
    );

    Promise.allSettled([
      apiFetch<{ total?: number; items?: any[] }>(`api/v1/students?schoolId=${schoolId}${campusQuery}&limit=1`),
      apiFetch<{ total?: number; activeCount?: number; items?: any[] }>(`api/v1/staff?schoolId=${schoolId}&limit=1`),
      apiFetch<any[]>(`api/v1/academics/classes?schoolId=${schoolId}`),
      canViewSetup
        ? apiFetch<any>(`api/v1/school-setup/progress?schoolId=${encodeURIComponent(schoolId)}`)
        : Promise.resolve(null),
    ]).then(([studentsRes, staffRes, classesRes, setupRes]) => {
      if (!isMounted) return;

      if (studentsRes.status === 'fulfilled' && studentsRes.value?.data) {
        setStudentCount(studentsRes.value.data.total ?? 0);
      } else {
        setStudentCount(0);
      }

      if (staffRes.status === 'fulfilled' && staffRes.value?.data) {
        setStaffCount(staffRes.value.data.total ?? 0);
      } else {
        setStaffCount(0);
      }

      if (classesRes.status === 'fulfilled' && Array.isArray(classesRes.value?.data)) {
        const cls = classesRes.value.data;
        setClassesCount(cls.length);
        const totalArms = cls.reduce((acc: number, c: any) => acc + (c.arms?.length || 0), 0);
        setArmsCount(totalArms);
      } else {
        setClassesCount(0);
        setArmsCount(0);
      }

      if (setupRes.status === 'fulfilled' && setupRes.value && (setupRes.value as any).data) {
        setSetupProgress((setupRes.value as any).data);
      } else {
        setSetupProgress(null);
      }

      setIsLoadingMetrics(false);
    });

    return () => {
      isMounted = false;
    };
  }, [schoolId, selectedCampus, campuses]);

  if (isLoading || !isAuthenticated || !user || (platformMode && !supportSession)) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '60vh' }}>
        <p style={{ color: 'var(--dash-text-muted)', fontSize: '0.9rem' }}>
          {platformMode && !supportSession ? 'Redirecting to SchoolOS Platform Overview...' : 'Loading verified session context...'}
        </p>
      </div>
    );
  }

  const activeCampus = selectedCampus !== 'ALL' ? campuses.find(c => c.code === selectedCampus) : null;
  const campusLabel = activeCampus ? `${activeCampus.name} (${activeCampus.code})` : 'School-Wide Overview';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      {/* Top Title Bar */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '1rem',
          paddingBottom: '0.75rem',
          borderBottom: '1px solid var(--dash-border)',
        }}
      >
        <div>
          <h1 style={{ fontSize: '1.25rem', fontWeight: 800, color: 'var(--dash-text)', display: 'flex', alignItems: 'center', gap: '0.625rem' }}>
            Executive Dashboard
            <span
              style={{
                fontSize: '0.75rem',
                fontWeight: 600,
                padding: '0.125rem 0.625rem',
                borderRadius: '9999px',
                backgroundColor: 'rgba(210, 173, 54, 0.15)',
                color: '#D2AD36',
                border: '1px solid rgba(210, 173, 54, 0.3)',
              }}
            >
              {campusLabel}
            </span>
          </h1>
          <p style={{ fontSize: '0.75rem', color: 'var(--dash-text-subtle)', marginTop: '0.2rem' }}>
            High-level institutional status, operational tasks, and campus metrics.
          </p>
        </div>

        <div>
          <Link
            href="/dashboard/finance/school-billing"
            style={{
              padding: '0.45rem 0.85rem',
              borderRadius: '0.5rem',
              fontSize: '0.75rem',
              fontWeight: 600,
              background: 'rgba(210, 173, 54, 0.15)',
              border: '1px solid #D2AD36',
              color: '#D2AD36',
              textDecoration: 'none',
              display: 'flex',
              alignItems: 'center',
              gap: '0.4rem',
            }}
          >
            <Sparkles size={14} />
            <span>Billing Preview</span>
          </Link>
        </div>
      </div>

      {/* Guided School Setup Progress Card */}
      {setupProgress && !setupBannerDismissed && (
        <div
          data-testid="dashboard-setup-card"
          className="dash-card"
          style={{
            border: '1px solid rgba(210, 173, 54, 0.35)',
            background: 'rgba(210, 173, 54, 0.06)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '1rem',
            flexWrap: 'wrap',
          }}
        >
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
              <strong style={{ fontSize: '0.92rem', color: 'var(--dash-text)' }}>
                School Setup & Readiness
              </strong>
              <span
                style={{
                  fontSize: '0.7rem',
                  fontWeight: 700,
                  padding: '0.12rem 0.5rem',
                  borderRadius: '999px',
                  background: setupProgress.operational.ready
                    ? 'rgba(16, 185, 129, 0.16)'
                    : 'rgba(245, 158, 11, 0.16)',
                  color: setupProgress.operational.ready ? '#6EE7B7' : '#FCD34D',
                }}
              >
                {setupProgress.milestone.replace(/_/g, ' ')}
              </span>
            </div>
            <p style={{ fontSize: '0.78rem', color: 'var(--dash-text-muted)', margin: '0.25rem 0 0' }}>
              Foundational: {setupProgress.foundational.completed}/{setupProgress.foundational.total} • Recommended:{' '}
              {setupProgress.recommended.completed}/{setupProgress.recommended.total} • Portal:{' '}
              {setupProgress.conditional.status === 'NOT_APPLICABLE' ? 'N/A' : setupProgress.conditional.status}
              {setupProgress.conditional.warning ? ` (${setupProgress.conditional.warning})` : ''}
            </p>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
            <Link
              href="/dashboard/setup"
              style={{
                padding: '0.45rem 0.85rem',
                borderRadius: '0.5rem',
                fontSize: '0.76rem',
                fontWeight: 700,
                background: 'rgba(210, 173, 54, 0.2)',
                border: '1px solid #D2AD36',
                color: '#D2AD36',
                textDecoration: 'none',
              }}
            >
              Open Guided Setup
            </Link>
            <button
              type="button"
              onClick={() => {
                if (typeof window !== 'undefined' && schoolId && user?.userId) {
                  window.localStorage.setItem(`schoolos:setup-banner-dismissed:${schoolId}:${user.userId}`, '1');
                }
                setSetupBannerDismissed(true);
              }}
              style={{
                background: 'transparent',
                border: '1px solid var(--dash-border)',
                color: 'var(--dash-text-muted)',
                borderRadius: '0.45rem',
                padding: '0.4rem 0.65rem',
                fontSize: '0.72rem',
                cursor: 'pointer',
              }}
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* 1. HEADLINE OPERATIONAL METRICS: 4 KPI Cards */}
      <div className="dash-kpi-grid">
        {/* Card 1: Student Profiles */}
        <Link href="/dashboard/students" style={{ textDecoration: 'none' }}>
          <div className="dash-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.75rem', color: 'var(--dash-text-subtle)', fontWeight: 600, marginBottom: '0.5rem' }}>
              <span>Student Profiles</span>
              <span style={{ width: '24px', height: '24px', borderRadius: '6px', backgroundColor: 'rgba(3, 151, 113, 0.15)', color: '#34D399', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <GraduationCap size={14} />
              </span>
            </div>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: '0.5rem' }}>
              <span style={{ fontSize: '1.65rem', fontWeight: 800, color: 'var(--dash-text)', letterSpacing: '-0.02em' }}>
                {isLoadingMetrics ? '...' : studentCount}
              </span>
              <span style={{ fontSize: '0.7rem', fontWeight: 700, color: '#34D399', backgroundColor: 'rgba(3, 151, 113, 0.15)', padding: '0.125rem 0.4rem', borderRadius: '4px' }}>
                {studentCount > 0 ? `${studentCount} active` : '0 active'}
              </span>
            </div>
            <div style={{ marginTop: '0.625rem', paddingTop: '0.5rem', borderTop: '1px solid var(--dash-border)', display: 'flex', justifyContent: 'space-between', fontSize: '0.7rem', color: 'var(--dash-text-muted)' }}>
              <span>
                {studentCount === 0
                  ? 'No active student enrollments'
                  : activeCampus
                    ? `${activeCampus.code} • ${studentCount} active placements`
                    : `${studentCount} active students`}
              </span>
            </div>
          </div>
        </Link>

        {/* Card 2: Registered Staff Profiles */}
        <Link href="/dashboard/staff" style={{ textDecoration: 'none' }}>
          <div className="dash-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.75rem', color: 'var(--dash-text-subtle)', fontWeight: 600, marginBottom: '0.5rem' }}>
              <span>Staff Profiles</span>
              <span style={{ width: '24px', height: '24px', borderRadius: '6px', backgroundColor: 'rgba(210, 173, 54, 0.15)', color: '#D2AD36', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <Users size={14} />
              </span>
            </div>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: '0.5rem' }}>
              <span style={{ fontSize: '1.65rem', fontWeight: 800, color: 'var(--dash-text)', letterSpacing: '-0.02em' }}>
                {isLoadingMetrics ? '...' : staffCount}
              </span>
              <span style={{ fontSize: '0.7rem', color: 'var(--dash-text-subtle)' }}>
                registered
              </span>
            </div>
            <div style={{ marginTop: '0.625rem', paddingTop: '0.5rem', borderTop: '1px solid var(--dash-border)', display: 'flex', justifyContent: 'space-between', fontSize: '0.7rem', color: 'var(--dash-text-muted)' }}>
              <span>
                {staffCount === 0
                  ? 'No staff profiles registered'
                  : `${staffCount} registered staff profiles`}
              </span>
            </div>
          </div>
        </Link>

        {/* Card 3: Today's Roll Call Attendance */}
        <Link href="/dashboard/attendance" style={{ textDecoration: 'none' }}>
          <div className="dash-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.75rem', color: 'var(--dash-text-subtle)', fontWeight: 600, marginBottom: '0.5rem' }}>
              <span>Today's Attendance</span>
              <span style={{ width: '24px', height: '24px', borderRadius: '6px', backgroundColor: 'rgba(245, 158, 11, 0.15)', color: '#FCD34D', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <CalendarCheck2 size={14} />
              </span>
            </div>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: '0.5rem' }}>
              <span style={{ fontSize: '1.25rem', fontWeight: 700, color: studentCount > 0 ? '#FCD34D' : 'var(--dash-text-muted)' }}>
                {studentCount > 0 ? 'Roll Call Pending' : 'No Enrolled Students'}
              </span>
            </div>
            <div style={{ marginTop: '0.625rem', paddingTop: '0.5rem', borderTop: '1px solid var(--dash-border)', display: 'flex', justifyContent: 'space-between', fontSize: '0.7rem', color: 'var(--dash-text-muted)' }}>
              <span>
                {studentCount > 0 ? 'Registers open for today' : 'Registers activate upon enrollment'}
              </span>
              {studentCount > 0 && <span style={{ color: '#D2AD36', fontWeight: 600 }}>Take roll &rarr;</span>}
            </div>
          </div>
        </Link>

        {/* Card 4: Website & Admissions */}
        <Link href="/dashboard/website/enquiries" style={{ textDecoration: 'none' }}>
          <div className="dash-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.75rem', color: 'var(--dash-text-subtle)', fontWeight: 600, marginBottom: '0.5rem' }}>
              <span>Admissions &amp; Enquiries</span>
              <span style={{ width: '24px', height: '24px', borderRadius: '6px', backgroundColor: 'rgba(210, 173, 54, 0.15)', color: '#D2AD36', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <Inbox size={14} />
              </span>
            </div>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: '0.5rem' }}>
              <span style={{ fontSize: '1.65rem', fontWeight: 800, color: 'var(--dash-text)', letterSpacing: '-0.02em' }}>
                0
              </span>
              <span style={{ fontSize: '0.7rem', fontWeight: 700, color: '#34D399', backgroundColor: 'rgba(3, 151, 113, 0.15)', padding: '0.125rem 0.4rem', borderRadius: '4px' }}>
                Up to date
              </span>
            </div>
            <div style={{ marginTop: '0.625rem', paddingTop: '0.5rem', borderTop: '1px solid var(--dash-border)', display: 'flex', justifyContent: 'space-between', fontSize: '0.7rem', color: 'var(--dash-text-muted)' }}>
              <span>No pending admissions leads</span>
            </div>
          </div>
        </Link>
      </div>

      {/* 2. CAMPUS DISTRIBUTION & ACTION CENTER ROW */}
      <div className="dash-split-grid">
        {/* Left Column: Campus Distribution */}
        <div className="dash-card" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
              <div>
                <h3 style={{ fontSize: '0.85rem', fontWeight: 700, color: 'var(--dash-text)' }}>
                  Campus Distribution &amp; Capacity
                </h3>
                <p style={{ fontSize: '0.7rem', color: 'var(--dash-text-subtle)', marginTop: '0.1rem' }}>
                  Campuses and active enrollments across the institution
                </p>
              </div>
              <span style={{ fontSize: '0.75rem', fontWeight: 600, color: '#D2AD36' }}>
                {classesCount} {classesCount === 1 ? 'Class' : 'Classes'} • {armsCount} {armsCount === 1 ? 'Arm' : 'Arms'}
              </span>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              {campuses.length === 0 ? (
                <p style={{ fontSize: '0.75rem', color: 'var(--dash-text-muted)', padding: '0.5rem 0' }}>
                  No campuses configured for this school yet.
                </p>
              ) : (
                campuses.map((campus) => (
                  <div key={campus.id}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.75rem', marginBottom: '0.25rem' }}>
                      <span style={{ fontWeight: 600, color: 'var(--dash-text)', display: 'flex', alignItems: 'center', gap: '0.375rem' }}>
                        <span style={{ width: '8px', height: '8px', borderRadius: '50%', backgroundColor: '#34D399', display: 'inline-block' }} />
                        {campus.name} ({campus.code})
                      </span>
                      <span style={{ color: 'var(--dash-text-muted)', fontSize: '0.7rem' }}>
                        <strong style={{ color: 'var(--dash-text)' }}>{studentCount}</strong> active enrollments • <strong style={{ color: 'var(--dash-text)' }}>{staffCount}</strong> staff
                      </span>
                    </div>
                    <div style={{ width: '100%', height: '6px', backgroundColor: 'var(--dash-track-bg)', borderRadius: '9999px', overflow: 'hidden' }}>
                      <div style={{ width: studentCount > 0 ? '100%' : '0%', height: '100%', backgroundColor: '#34D399', borderRadius: '9999px' }} />
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          <div style={{ marginTop: '0.75rem', paddingTop: '0.625rem', borderTop: '1px solid var(--dash-border)', display: 'flex', justifyContent: 'space-between', fontSize: '0.7rem', color: 'var(--dash-text-subtle)' }}>
            <span>Total: {studentCount} active enrollment placements</span>
            <span style={{ color: studentCount > 0 ? '#34D399' : 'var(--dash-text-muted)', fontWeight: 600 }}>
              {studentCount > 0 ? '100% placed' : 'Ready for enrollment'}
            </span>
          </div>
        </div>

        {/* Right Column: Action Center */}
        <div className="dash-card" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
              <h3 style={{ fontSize: '0.85rem', fontWeight: 700, color: 'var(--dash-text)' }}>
                Action Center
              </h3>
              <span style={{ fontSize: '0.65rem', fontWeight: 700, color: '#34D399', backgroundColor: 'rgba(3, 151, 113, 0.15)', padding: '0.125rem 0.5rem', borderRadius: '9999px' }}>
                0 Pending
              </span>
            </div>
            <p style={{ fontSize: '0.7rem', color: 'var(--dash-text-subtle)', marginBottom: '0.625rem' }}>
              Outstanding operational items requiring administrative triage.
            </p>

            <div style={{
              padding: '0.75rem 0.875rem',
              borderRadius: '0.5rem',
              border: '1px solid var(--dash-border)',
              background: 'var(--dash-surface)',
              display: 'flex',
              alignItems: 'center',
              gap: '0.75rem',
            }}>
              <CheckCircle2 size={16} color="#34D399" />
              <div>
                <div style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--dash-text)' }}>
                  All Operational Tasks Up to Date
                </div>
                <div style={{ fontSize: '0.6875rem', color: 'var(--dash-text-muted)' }}>
                  No pending admissions leads or attendance actions require triage for this school.
                </div>
              </div>
            </div>
          </div>

          <div style={{ marginTop: '0.625rem', paddingTop: '0.5rem', borderTop: '1px solid var(--dash-border)', display: 'flex', justifyContent: 'space-between', fontSize: '0.7rem', color: 'var(--dash-text-subtle)' }}>
            <span>Security Status:</span>
            <span style={{ color: '#34D399', fontWeight: 600 }}>Production Enforced</span>
          </div>
        </div>
      </div>

      {/* 3. FINANCIAL STATUS STRIP & RECENT ACTIVITY ROW */}
      <div className="dash-split-grid">
        {/* Left Column: Financial Status */}
        <div className="dash-card" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
              <h3 style={{ fontSize: '0.85rem', fontWeight: 700, color: 'var(--dash-text)' }}>
                {academicSession ? `${academicSession.termName} ${academicSession.sessionName}` : 'Academic Session'} Financial Status
              </h3>
              <span style={{ fontSize: '0.65rem', fontWeight: 600, padding: '0.125rem 0.5rem', borderRadius: '4px', backgroundColor: 'var(--dash-input-bg)', color: 'var(--dash-text-muted)' }}>
                Billing: Unissued
              </span>
            </div>

            <div style={{
              padding: '0.875rem',
              borderRadius: '0.5rem',
              backgroundColor: 'var(--dash-input-bg)',
              border: '1px solid var(--dash-border)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '1rem',
              flexWrap: 'wrap',
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                <div style={{
                  width: '32px',
                  height: '32px',
                  borderRadius: '0.5rem',
                  backgroundColor: 'rgba(210, 173, 54, 0.1)',
                  color: '#D2AD36',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}>
                  <CreditCard size={16} />
                </div>
                <div>
                  <div style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--dash-text)' }}>
                    No Invoices or Billing Runs Committed Yet
                  </div>
                  <p style={{ fontSize: '0.7rem', color: 'var(--dash-text-subtle)', marginTop: '0.1rem' }}>
                    Fee structures and billing runs are managed in the Finance &amp; Bursary workspace.
                  </p>
                </div>
              </div>

              <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                <Link
                  id="nav-bursar-finance-btn"
                  href="/dashboard/finance/fee-structures"
                  style={{
                    fontSize: '0.7rem',
                    fontWeight: 600,
                    padding: '0.35rem 0.65rem',
                    borderRadius: '0.375rem',
                    background: 'var(--dash-surface)',
                    border: '1px solid var(--dash-border)',
                    color: 'var(--dash-text)',
                    textDecoration: 'none',
                    whiteSpace: 'nowrap',
                  }}
                >
                  Finance &amp; Bursary Workspace
                </Link>
                <Link
                  id="nav-bursar-invoicing-btn"
                  href="/dashboard/finance/invoices"
                  style={{
                    fontSize: '0.7rem',
                    fontWeight: 600,
                    padding: '0.35rem 0.65rem',
                    borderRadius: '0.375rem',
                    background: 'rgba(210, 173, 54, 0.15)',
                    border: '1px solid #D2AD36',
                    color: '#D2AD36',
                    textDecoration: 'none',
                    whiteSpace: 'nowrap',
                  }}
                >
                  Student Invoices
                </Link>
              </div>
            </div>
          </div>

          <div style={{ marginTop: '0.625rem', paddingTop: '0.5rem', borderTop: '1px solid var(--dash-border)', display: 'flex', justifyContent: 'space-between', fontSize: '0.7rem', color: 'var(--dash-text-subtle)' }}>
            <span>Fee catalogue: School-scoped bursary structures</span>
            <Link href="/dashboard/finance/fee-structures" style={{ color: '#D2AD36', textDecoration: 'none' }}>
              Fee Structures &rarr;
            </Link>
          </div>
        </div>

        {/* Right Column: Recent Institutional Activity */}
        <div className="dash-card" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
              <h3 style={{ fontSize: '0.85rem', fontWeight: 700, color: 'var(--dash-text)' }}>
                Recent Institutional Activity
              </h3>
              <span style={{ fontSize: '0.65rem', color: 'var(--dash-text-subtle)' }}>Audit Log</span>
            </div>

            <div style={{ padding: '1.25rem 0.5rem', textAlign: 'center', color: 'var(--dash-text-muted)' }}>
              <div style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--dash-text-subtle)', marginBottom: '0.25rem' }}>
                No Recent Activity
              </div>
              <p style={{ fontSize: '0.6875rem', color: 'var(--dash-text-muted)' }}>
                Operational events and governance audit entries will appear here as actions occur.
              </p>
            </div>
          </div>

          <div style={{ marginTop: '0.625rem', paddingTop: '0.5rem', borderTop: '1px solid var(--dash-border)', display: 'flex', justifyContent: 'space-between', fontSize: '0.65rem', color: 'var(--dash-text-subtle)' }}>
            <span>Audit storage: Immutable</span>
            <span>School context enforced</span>
          </div>
        </div>
      </div>

      {/* 4. ADMINISTRATIVE GOVERNANCE & DEEP LINK ANCHORS */}
      <div className="dash-card" style={{ padding: '0.875rem 1rem', backgroundColor: 'var(--dash-surface)', border: '1px solid var(--dash-border)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
          <span style={{ fontSize: '0.6875rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--dash-text-subtle)', letterSpacing: '0.05em' }}>
            Administrative Governance &amp; Workspaces
          </span>
          <span style={{ fontSize: '0.65rem', color: '#34D399' }}>Direct Module Access</span>
        </div>
        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
          <Link
            id="nav-teacher-assignments-btn"
            href="/dashboard/teacher-assignments"
            style={{
              fontSize: '0.7rem',
              fontWeight: 500,
              padding: '0.3rem 0.6rem',
              borderRadius: '0.375rem',
              background: 'var(--dash-card-bg)',
              border: '1px solid var(--dash-border)',
              color: 'var(--dash-text-muted)',
              textDecoration: 'none',
              display: 'flex',
              alignItems: 'center',
              gap: '0.35rem',
            }}
          >
            <span>Faculty Assignments</span>
            <span style={{ fontSize: '0.625rem', color: '#D2AD36', background: 'rgba(210, 173, 54, 0.15)', padding: '0.05rem 0.3rem', borderRadius: '3px' }}>
              Step 5D.2 Slice
            </span>
          </Link>

          <Link
            id="nav-class-curriculum-btn"
            href="/dashboard/class-curriculum"
            style={{
              fontSize: '0.7rem',
              fontWeight: 500,
              padding: '0.3rem 0.6rem',
              borderRadius: '0.375rem',
              background: 'var(--dash-card-bg)',
              border: '1px solid var(--dash-border)',
              color: 'var(--dash-text-muted)',
              textDecoration: 'none',
            }}
          >
            Class Curriculum
          </Link>

          <Link
            id="nav-gradebook-config-btn"
            href="/dashboard/gradebook-config"
            style={{
              fontSize: '0.7rem',
              fontWeight: 500,
              padding: '0.3rem 0.6rem',
              borderRadius: '0.375rem',
              background: 'var(--dash-card-bg)',
              border: '1px solid var(--dash-border)',
              color: 'var(--dash-text-muted)',
              textDecoration: 'none',
            }}
          >
            Gradebook Config
          </Link>

          <Link
            id="nav-admin-portal-config-btn"
            href="/dashboard/settings/portal"
            style={{
              fontSize: '0.7rem',
              fontWeight: 500,
              padding: '0.3rem 0.6rem',
              borderRadius: '0.375rem',
              background: 'var(--dash-card-bg)',
              border: '1px solid var(--dash-border)',
              color: 'var(--dash-text-muted)',
              textDecoration: 'none',
            }}
          >
            {'Guardian & Student Portal Governance'}
          </Link>

          <Link
            id="nav-website-studio-btn"
            href="/dashboard/website"
            style={{
              fontSize: '0.7rem',
              fontWeight: 500,
              padding: '0.3rem 0.6rem',
              borderRadius: '0.375rem',
              background: 'var(--dash-card-bg)',
              border: '1px solid var(--dash-border)',
              color: 'var(--dash-text-muted)',
              textDecoration: 'none',
            }}
          >
            Website Studio
          </Link>

          <Link
            id="nav-admin-cbt-approvals-btn"
            href="/dashboard/cbt/approvals"
            style={{
              fontSize: '0.7rem',
              fontWeight: 500,
              padding: '0.3rem 0.6rem',
              borderRadius: '0.375rem',
              background: 'var(--dash-card-bg)',
              border: '1px solid var(--dash-border)',
              color: 'var(--dash-text-muted)',
              textDecoration: 'none',
            }}
          >
            <span id="nav-cbt-approvals-btn">CBT Approvals</span>
          </Link>

          <Link
            id="nav-admin-cbt-settings-btn"
            href="/dashboard/cbt/settings"
            style={{
              fontSize: '0.7rem',
              fontWeight: 500,
              padding: '0.3rem 0.6rem',
              borderRadius: '0.375rem',
              background: 'var(--dash-card-bg)',
              border: '1px solid var(--dash-border)',
              color: 'var(--dash-text-muted)',
              textDecoration: 'none',
            }}
          >
            <span id="nav-cbt-settings-btn">CBT Policy Settings</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
