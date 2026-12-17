'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { usePortal } from '@/context/portal-context';
import { apiFetch } from '@/lib/api-client';
import { StudentPortalDisabledBanner } from '@/components/portal/portal-policy-banner';
import {
  GraduationCap,
  CalendarCheck2,
  FileSpreadsheet,
  CreditCard,
  Laptop,
  CheckCircle2,
  Clock,
  ArrowRight,
  BookOpen,
  RefreshCw,
  Sparkles,
  Lock,
  Award,
  Layers,
} from 'lucide-react';

interface StudentDashboardData {
  school: {
    id: string;
    name: string;
    code: string;
  };
  student: {
    id: string;
    studentNumber: string;
    firstName: string;
    lastName: string;
    middleName?: string | null;
    gender: string;
    campus?: { id: string; name: string; code: string } | null;
    enrollment?: {
      class: { id: string; name: string; code: string };
      classArm?: { id: string; name: string; code: string } | null;
      academicYear: { id: string; name: string };
    } | null;
  };
  activeTerm: {
    id: string;
    name: string;
    code: string;
    academicYear: { id: string; name: string; code: string };
  } | null;
  attendanceSummary?: {
    totalSessions: number;
    attendancePercentage: number | null;
  } | null;
  academicsSummary?: {
    publishedResultsCount: number;
  } | null;
  financialSummary?: {
    totalInvoiced: number;
    totalPaid: number;
    outstandingBalance: number;
  } | null;
}

export default function StudentDashboardPage() {
  const { activeContext } = usePortal();

  const [dashboardData, setDashboardData] = useState<StudentDashboardData | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const portalConfig = activeContext?.portalConfig;
  const isStudentPortalEnabled = portalConfig?.isStudentPortalEnabled ?? false;

  const fetchStudentDashboard = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await apiFetch<StudentDashboardData>('api/v1/portal/student/dashboard');
      if (res.success && res.data) {
        setDashboardData(res.data);
      } else {
        setError(res.message || 'Failed to retrieve student dashboard data');
      }
    } catch (err: any) {
      setError(err.message || 'Error connecting to student portal service');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isStudentPortalEnabled) {
      fetchStudentDashboard();
    } else {
      setIsLoading(false);
    }
  }, [isStudentPortalEnabled, fetchStudentDashboard]);

  // If Student Portal is disabled by school configuration, fail closed with the branded banner
  if (!isStudentPortalEnabled && !isLoading) {
    return <StudentPortalDisabledBanner schoolName={activeContext?.activeSchool?.name} />;
  }

  const student = dashboardData?.student || activeContext?.studentData;
  const activeTerm = dashboardData?.activeTerm || activeContext?.activeTerm;

  return (
    <div className="student-dashboard-view">
      {/* Header */}
      <div className="portal-page-header">
        <div className="portal-page-title-group">
          <h1>
            Welcome back, <span className="teal-gradient-text">{student?.firstName || 'Student'}</span>
          </h1>
          <p>
            {activeContext?.activeSchool?.name || 'SchoolOS'} &bull;{' '}
            {activeTerm
              ? `${typeof activeTerm.academicYear === 'string' ? activeTerm.academicYear : activeTerm.academicYear?.name || 'Active Session'} (${activeTerm.name})`
              : 'Active Term'}{' '}
            &bull;{' '}
            {student?.enrollment?.class?.name ? `${student.enrollment.class.name}${student.enrollment.classArm ? ` (${student.enrollment.classArm.name})` : ''}` : 'Enrolled Student'}
          </p>
        </div>

        <button
          onClick={fetchStudentDashboard}
          disabled={isLoading}
          className="btn-secondary"
          style={{ width: 'auto', padding: '0.5rem 1rem' }}
        >
          <RefreshCw size={15} className={isLoading ? 'animate-spin' : ''} />
          <span>Refresh</span>
        </button>
      </div>

      {/* Student Operational Metrics */}
      <section className="metrics-grid" aria-label="Student Operational Highlights">
        {/* Metric 1: Finalized Attendance (gated) */}
        {portalConfig?.allowStudentAttendanceView ? (
          <div className="metric-card teal glass-panel">
            <div className="metric-card-header">
              <span className="metric-label">My Attendance</span>
              <div className="metric-icon-box">
                <CalendarCheck2 size={18} className="text-teal" />
              </div>
            </div>
            <div className="metric-card-body">
              <div className="metric-value">
                {dashboardData?.attendanceSummary && dashboardData.attendanceSummary.totalSessions > 0 && dashboardData.attendanceSummary.attendancePercentage !== null && dashboardData.attendanceSummary.attendancePercentage !== undefined
                  ? `${dashboardData.attendanceSummary.attendancePercentage}%`
                  : 'N/A'}
              </div>
              <div className="metric-subtext">
                <span>
                  {dashboardData?.attendanceSummary?.totalSessions ?? 0} Recorded class roll-calls
                </span>
              </div>
            </div>
          </div>
        ) : (
          <div className="metric-card neutral glass-panel" style={{ opacity: 0.7 }}>
            <div className="metric-card-header">
              <span className="metric-label">My Attendance</span>
              <Lock size={16} className="text-muted" />
            </div>
            <div className="metric-card-body">
              <div className="metric-value" style={{ fontSize: '1.25rem', color: 'var(--text-muted)' }}>
                Restricted
              </div>
              <div className="metric-subtext">
                <span>Disabled by school policy</span>
              </div>
            </div>
          </div>
        )}

        {/* Metric 2: Published Results (gated) */}
        {portalConfig?.allowStudentReportCardView ? (
          <div className="metric-card gold glass-panel">
            <div className="metric-card-header">
              <span className="metric-label">Published Results</span>
              <div className="metric-icon-box">
                <FileSpreadsheet size={18} className="text-gold" />
              </div>
            </div>
            <div className="metric-card-body">
              <div className="metric-value">
                {dashboardData?.academicsSummary?.publishedResultsCount ?? 0}
              </div>
              <div className="metric-subtext">
                <span>Official released course evaluations</span>
              </div>
            </div>
          </div>
        ) : (
          <div className="metric-card neutral glass-panel" style={{ opacity: 0.7 }}>
            <div className="metric-card-header">
              <span className="metric-label">Published Results</span>
              <Lock size={16} className="text-muted" />
            </div>
            <div className="metric-card-body">
              <div className="metric-value" style={{ fontSize: '1.25rem', color: 'var(--text-muted)' }}>
                Restricted
              </div>
              <div className="metric-subtext">
                <span>Guardian access only</span>
              </div>
            </div>
          </div>
        )}

        {/* Metric 3: Learning Subjects / Curriculum */}
        <div className="metric-card emerald glass-panel">
          <div className="metric-card-header">
            <span className="metric-label">Learning & Exams</span>
            <div className="metric-icon-box">
              <Laptop size={18} className="text-emerald" />
            </div>
          </div>
          <div className="metric-card-body">
            <div className="metric-value">Active</div>
            <div className="metric-subtext">
              <span>Curriculum & CBT Exam Center</span>
            </div>
          </div>
        </div>

        {/* Metric 4: Financial Balance (gated) */}
        {portalConfig?.allowStudentFinancials ? (
          <div className="metric-card danger glass-panel">
            <div className="metric-card-header">
              <span className="metric-label">Fee Status</span>
              <div className="metric-icon-box">
                <CreditCard size={18} className="text-danger" />
              </div>
            </div>
            <div className="metric-card-body">
              <div className="metric-value">
                ₦{(dashboardData?.financialSummary?.outstandingBalance ?? 0).toLocaleString()}
              </div>
              <div className="metric-subtext">
                <span>Authorized student view</span>
              </div>
            </div>
          </div>
        ) : null}
      </section>

      {/* Quick Navigation Cards for Students */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '1.5rem', marginBottom: '2rem' }}>
        {/* Student Profile & Enrollment */}
        <div className="glass-panel" style={{ padding: '1.5rem' }}>
          <h3 style={{ fontSize: '1.1rem', fontWeight: 700, marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <GraduationCap size={18} className="text-teal" />
            <span>Academic Identity & Enrollment</span>
          </h3>

          <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', marginBottom: '1.25rem' }}>
            <div className="ward-avatar-small" style={{ width: '52px', height: '52px', fontSize: '1.25rem', background: 'linear-gradient(135deg, #0D9488 0%, #0A192E 100%)' }}>
              {student?.firstName ? student.firstName[0] : 'S'}
            </div>
            <div>
              <h4 style={{ fontSize: '1.1rem', fontWeight: 700 }}>
                {student?.firstName} {student?.middleName ? `${student.middleName} ` : ''}{student?.lastName}
              </h4>
              <p style={{ color: 'var(--text-secondary)', fontSize: '0.825rem' }}>
                Student ID: {student?.studentNumber || 'Assigned by Registrar'}
              </p>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem', fontSize: '0.85rem' }}>
            <div style={{ padding: '0.75rem', background: 'rgba(255, 255, 255, 0.03)', borderRadius: '8px' }}>
              <span style={{ color: 'var(--text-secondary)', fontSize: '0.75rem' }}>Class & Arm:</span>
              <p style={{ fontWeight: 600, marginTop: '2px' }}>
                {student?.enrollment?.class?.name || 'Class Unassigned'}
                {student?.enrollment?.classArm ? ` • ${student.enrollment.classArm.name}` : ''}
              </p>
            </div>

            <div style={{ padding: '0.75rem', background: 'rgba(255, 255, 255, 0.03)', borderRadius: '8px' }}>
              <span style={{ color: 'var(--text-secondary)', fontSize: '0.75rem' }}>Campus:</span>
              <p style={{ fontWeight: 600, marginTop: '2px' }}>
                {student?.campus?.name || 'Main Campus'}
              </p>
            </div>
          </div>
        </div>

        {/* Quick Operations */}
        <div className="glass-panel" style={{ padding: '1.5rem', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
          <div>
            <h3 style={{ fontSize: '1.1rem', fontWeight: 700, marginBottom: '0.5rem' }}>
              Student Self-Service Hub
            </h3>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', marginBottom: '1.25rem' }}>
              Access authorized course learning materials, CBT tests, and academic records.
            </p>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            <Link
              href="/portal/student/learning"
              id="student-link-learning"
              className="btn-secondary"
              style={{ justifyContent: 'space-between', textDecoration: 'none' }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <Laptop size={16} className="text-teal" />
                <span>My Subjects & CBT Exam History</span>
              </div>
              <ArrowRight size={14} />
            </Link>

            <Link
              href="/portal/student/timetable"
              id="student-link-timetable"
              className="btn-secondary"
              style={{ justifyContent: 'space-between', textDecoration: 'none' }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <Clock size={16} className="text-teal" />
                <span>My Class Timetable & Schedule</span>
              </div>
              <ArrowRight size={14} />
            </Link>

            {portalConfig?.allowStudentReportCardView && (
              <Link
                href="/portal/student/results"
                id="student-link-results"
                className="btn-secondary"
                style={{ justifyContent: 'space-between', textDecoration: 'none' }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <FileSpreadsheet size={16} className="text-gold" />
                  <span>My Published Report Card</span>
                </div>
                <ArrowRight size={14} />
              </Link>
            )}

            {portalConfig?.allowStudentAttendanceView && (
              <Link
                href="/portal/student/attendance"
                id="student-link-attendance"
                className="btn-secondary"
                style={{ justifyContent: 'space-between', textDecoration: 'none' }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <CalendarCheck2 size={16} className="text-emerald" />
                  <span>My Attendance Records</span>
                </div>
                <ArrowRight size={14} />
              </Link>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
