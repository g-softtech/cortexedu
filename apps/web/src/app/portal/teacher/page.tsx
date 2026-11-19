'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import Link from 'next/link';
import { usePortal } from '@/context/portal-context';
import { apiFetch } from '@/lib/api-client';
import {
  Users,
  CalendarCheck2,
  FileSpreadsheet,
  GraduationCap,
  BookOpen,
  Laptop,
  CheckCircle2,
  Clock,
  AlertCircle,
  RefreshCw,
  Building,
  Calendar,
  Sparkles,
  ArrowRight,
  ShieldCheck,
  Search,
  Award,
  FileText,
} from 'lucide-react';

interface AssignedSubject {
  assignmentId: string;
  subjectId: string;
  subjectName: string;
  subjectCode: string;
  role: 'PRIMARY' | 'CO_TEACHER' | 'ASSISTANT' | string;
  gradebookStatus: 'APPROVED' | 'SUBMITTED' | 'DRAFT' | 'UNSTARTED';
}

interface AssignedCohort {
  cohortKey: string;
  classId: string;
  className: string;
  classCode: string;
  classArmId: string | null;
  classArmName: string | null;
  classArmCode: string | null;
  campusName: string | null;
  enrolledStudents: number;
  todayAttendance: {
    isRecorded: boolean;
    isFinalized: boolean;
    status: 'FINALIZED' | 'DRAFT' | 'UNRECORDED';
  };
  subjects: AssignedSubject[];
}

interface TeacherDashboardData {
  teacher: {
    id: string;
    staffNumber: string;
    firstName: string;
    lastName: string;
    middleName?: string | null;
    email?: string | null;
    phone?: string | null;
    designation?: string | null;
    status: string;
    primaryCampus?: {
      id: string;
      name: string;
      code: string;
    } | null;
  };
  school: {
    id: string;
    name: string;
    code: string;
  };
  academicSession: {
    academicYear?: {
      id: string;
      name: string;
      code: string;
    } | null;
    term?: {
      id: string;
      name: string;
      code: string;
    } | null;
  };
  metrics: {
    assignedCohortsCount: number;
    enrolledStudentsCount: number;
    rollCallStatus: {
      status: 'COMPLETED' | 'PARTIAL' | 'PENDING' | 'NO_COHORTS';
      totalCohorts: number;
      recordedCount: number;
      finalizedCount: number;
      pendingCount: number;
      date: string;
    };
    gradebookWorkload: {
      totalWorkload: number;
      draftCount: number;
      submittedCount: number;
      approvedCount: number;
      unstartedCount: number;
    };
  };
  assignedCohorts: AssignedCohort[];
}

export default function TeacherDashboardPage() {
  const { activeContext, activeRole } = usePortal();
  const [data, setData] = useState<TeacherDashboardData | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState<string>('');

  const activeSchoolId = activeContext?.activeSchool?.id;

  const fetchDashboard = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const url = activeSchoolId
        ? `api/v1/portal/teacher/dashboard?schoolId=${activeSchoolId}`
        : 'api/v1/portal/teacher/dashboard';
      const res = await apiFetch<TeacherDashboardData>(url);

      if (res.success && res.data) {
        setData(res.data);
      } else {
        setError(res.message || 'Failed to retrieve teacher dashboard data');
      }
    } catch (err: any) {
      setError(err.message || 'Error connecting to teacher portal services');
    } finally {
      setIsLoading(false);
    }
  }, [activeSchoolId]);

  useEffect(() => {
    fetchDashboard();
  }, [fetchDashboard]);

  // Filter cohorts by search query
  const filteredCohorts = useMemo(() => {
    if (!data?.assignedCohorts) return [];
    if (!searchQuery.trim()) return data.assignedCohorts;

    const q = searchQuery.toLowerCase();
    return data.assignedCohorts.filter(
      (c) =>
        c.className.toLowerCase().includes(q) ||
        (c.classArmName && c.classArmName.toLowerCase().includes(q)) ||
        c.subjects.some(
          (s) =>
            s.subjectName.toLowerCase().includes(q) ||
            s.subjectCode.toLowerCase().includes(q)
        )
    );
  }, [data?.assignedCohorts, searchQuery]);

  // Loading skeleton
  if (isLoading) {
    return (
      <div className="portal-page-container" id="teacher-dashboard-loading">
        <div className="portal-header-section">
          <div className="header-skeleton-title skeleton-box" style={{ width: '280px', height: '32px' }} />
          <div className="header-skeleton-sub skeleton-box" style={{ width: '180px', height: '20px', marginTop: '8px' }} />
        </div>

        <div className="portal-metrics-grid" style={{ marginTop: '1.5rem' }}>
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="metric-card skeleton-box" style={{ height: '140px' }} />
          ))}
        </div>

        <div className="portal-content-section" style={{ marginTop: '2rem' }}>
          <div className="skeleton-box" style={{ height: '260px', borderRadius: '12px' }} />
        </div>
      </div>
    );
  }

  // Error state
  if (error || !data) {
    return (
      <div className="portal-page-container" id="teacher-dashboard-error">
        <div className="portal-error-card">
          <AlertCircle size={40} className="text-danger" />
          <h2 className="error-title">Unable to Load Teacher Dashboard</h2>
          <p className="error-description">
            {error || 'An unexpected error occurred while loading your teacher portal information.'}
          </p>
          <button
            onClick={fetchDashboard}
            className="btn btn-secondary retry-btn"
            id="btn-retry-dashboard"
          >
            <RefreshCw size={16} />
            <span>Try Again</span>
          </button>
        </div>
      </div>
    );
  }

  const { teacher, school, academicSession, metrics, assignedCohorts } = data;

  return (
    <div className="portal-page-container" id="teacher-dashboard-page">
      {/* 1. Header Profile & Session Overview */}
      <div className="portal-header-section" id="teacher-profile-summary">
        <div className="header-titles">
          <div className="portal-eyebrow">
            <span className="eyebrow-badge">
              <BookOpen size={12} className="text-gold" />
              Teacher Workspace
            </span>
            {school && (
              <span className="school-pill hide-mobile">
                <Building size={12} />
                {school.name}
              </span>
            )}
            {academicSession?.academicYear && (
              <span className="session-pill hide-mobile">
                <Calendar size={12} />
                {academicSession.academicYear.name}
                {academicSession.term ? ` • ${academicSession.term.name}` : ''}
              </span>
            )}
          </div>
          <h1 className="portal-page-title">
            Welcome back, {teacher.firstName} {teacher.lastName}
          </h1>
          <p className="portal-page-subtitle">
            Staff ID: <strong className="text-gold">{teacher.staffNumber}</strong> • {teacher.designation || 'Academic Staff'}
            {teacher.primaryCampus && ` • ${teacher.primaryCampus.name}`}
          </p>
        </div>

        <div className="header-actions">
          <button
            onClick={fetchDashboard}
            className="portal-refresh-btn"
            title="Refresh dashboard metrics"
            id="btn-refresh-teacher-dashboard"
          >
            <RefreshCw size={16} />
            <span className="hide-mobile">Refresh</span>
          </button>
        </div>
      </div>

      {/* 2. Four Authoritative Operational KPI Cards */}
      <div className="portal-metrics-grid" style={{ marginTop: '1.5rem' }}>
        {/* KPI Card 1: Assigned Class Cohorts */}
        <div className="metric-card gold" id="kpi-assigned-cohorts">
          <div className="metric-card-header">
            <span className="metric-label">Assigned Cohorts</span>
            <div className="metric-icon-box">
              <Users size={20} className="text-gold" />
            </div>
          </div>
          <div className="metric-card-body">
            <span className="metric-value">{metrics.assignedCohortsCount}</span>
            <span className="metric-subtext">
              Distinct class arms under instructional assignment
            </span>
          </div>
        </div>

        {/* KPI Card 2: Today's Roll-Call Status */}
        <div
          className={`metric-card ${
            metrics.rollCallStatus.status === 'COMPLETED'
              ? 'emerald'
              : metrics.rollCallStatus.status === 'PARTIAL'
              ? 'gold'
              : 'teal'
          }`}
          id="kpi-roll-call"
        >
          <div className="metric-card-header">
            <span className="metric-label">Today's Roll Call</span>
            <div className="metric-icon-box">
              <CalendarCheck2
                size={20}
                className={
                  metrics.rollCallStatus.status === 'COMPLETED'
                    ? 'text-emerald'
                    : 'text-gold'
                }
              />
            </div>
          </div>
          <div className="metric-card-body">
            <span className="metric-value">
              {metrics.rollCallStatus.status === 'COMPLETED'
                ? 'Finalized'
                : metrics.rollCallStatus.status === 'PARTIAL'
                ? `${metrics.rollCallStatus.finalizedCount}/${metrics.rollCallStatus.totalCohorts}`
                : metrics.rollCallStatus.status === 'NO_COHORTS'
                ? '0 Cohorts'
                : 'Pending'}
            </span>
            <span className="metric-subtext">
              {metrics.rollCallStatus.status === 'NO_COHORTS'
                ? 'No active cohort registers scheduled'
                : `${metrics.rollCallStatus.finalizedCount} of ${metrics.rollCallStatus.totalCohorts} registers finalized today`}
            </span>
          </div>
        </div>

        {/* KPI Card 3: Gradebook Submission Workload */}
        <div className="metric-card teal" id="kpi-gradebook-workload">
          <div className="metric-card-header">
            <span className="metric-label">Gradebook Workload</span>
            <div className="metric-icon-box">
              <FileSpreadsheet size={20} className="text-teal" />
            </div>
          </div>
          <div className="metric-card-body">
            <span className="metric-value">
              {metrics.gradebookWorkload.approvedCount}/
              {metrics.gradebookWorkload.totalWorkload}
            </span>
            <span className="metric-subtext">
              {metrics.gradebookWorkload.totalWorkload === 0
                ? 'No gradebook allocations active'
                : `${metrics.gradebookWorkload.approvedCount} approved • ${metrics.gradebookWorkload.submittedCount} submitted • ${metrics.gradebookWorkload.draftCount} draft`}
            </span>
          </div>
        </div>

        {/* KPI Card 4: Enrolled Students Under Instruction */}
        <div className="metric-card gold" id="kpi-enrolled-students">
          <div className="metric-card-header">
            <span className="metric-label">Students Under Instruction</span>
            <div className="metric-icon-box">
              <GraduationCap size={20} className="text-gold" />
            </div>
          </div>
          <div className="metric-card-body">
            <span className="metric-value">{metrics.enrolledStudentsCount}</span>
            <span className="metric-subtext">
              Distinct active enrolled students across your cohorts
            </span>
          </div>
        </div>
      </div>

      {/* 3. Quick Actions */}
      <div className="portal-section-card" style={{ marginTop: '1.75rem' }} id="teacher-quick-actions">
        <div className="section-header">
          <div>
            <h2 className="section-title">Academic & Classroom Workspaces</h2>
            <p className="section-subtitle">
              Quick navigation to teaching workspaces — daily attendance, gradebook matrix, and student rosters
            </p>
          </div>
        </div>

        <div className="quick-actions-grid">
          <Link
            href={`/portal/teacher/attendance${data?.metrics?.rollCallStatus?.date ? `?date=${data.metrics.rollCallStatus.date}` : ''}`}
            className="quick-action-card"
            id="quick-action-attendance"
          >
            <div className="action-icon-box gold">
              <CalendarCheck2 size={20} />
            </div>
            <div className="action-details">
              <h3 className="action-title">Daily Roll Call</h3>
              <p className="action-desc">
                Mark student roll call, save drafts, and finalize class registers
              </p>
            </div>
            <ArrowRight size={16} className="action-arrow" />
          </Link>

          <Link
            href="/portal/teacher/gradebook"
            className="quick-action-card"
            id="quick-action-gradebook"
          >
            <div className="action-icon-box teal">
              <FileSpreadsheet size={20} />
            </div>
            <div className="action-details">
              <h3 className="action-title">Continuous Assessment</h3>
              <p className="action-desc">
                Enter component scores, save drafts, and submit authoritative gradebooks
              </p>
            </div>
            <ArrowRight size={16} className="action-arrow" />
          </Link>

          <Link
            href="/portal/teacher/remarks"
            className="quick-action-card"
            id="quick-action-remarks"
          >
            <div className="action-icon-box gold">
              <FileText size={20} />
            </div>
            <div className="action-details">
              <h3 className="action-title">Report Card Remarks</h3>
              <p className="action-desc">
                Evaluate student performance, generate AI/grading drafts, and submit remarks
              </p>
            </div>
            <ArrowRight size={16} className="action-arrow" />
          </Link>

          <Link
            href="/portal/teacher/cbt"
            className="quick-action-card"
            id="quick-action-cbt"
          >
            <div className="action-icon-box teal">
              <Laptop size={20} />
            </div>
            <div className="action-details">
              <h3 className="action-title">CBT Assessment Studio</h3>
              <p className="action-desc">
                Author online assessments, sync question banks, and dispatch for approval
              </p>
            </div>
            <ArrowRight size={16} className="action-arrow" />
          </Link>

          <Link
            href="/portal/teacher/classes"
            className="quick-action-card"
            id="quick-action-cohorts"
          >
            <div className="action-icon-box gold">
              <Users size={20} />
            </div>
            <div className="action-details">
              <h3 className="action-title">Classes & Cohorts</h3>
              <p className="action-desc">
                Explore assigned class arms and authoritative active student rosters
              </p>
            </div>
            <ArrowRight size={16} className="action-arrow" />
          </Link>
        </div>
      </div>

      {/* 4. Assigned Class Cohorts & Subjects Overview */}
      <div className="portal-section-card" style={{ marginTop: '1.75rem' }} id="assigned-cohorts-section">
        <div className="section-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
          <div>
            <h2 className="section-title">Teaching Assignments & Cohort Allocations</h2>
            <p className="section-subtitle">
              Overview of class arms, enrolled pupil counts, and subject instructional roles
            </p>
          </div>

          {assignedCohorts.length > 0 && (
            <div className="search-input-wrapper" style={{ position: 'relative', minWidth: '220px' }}>
              <Search size={14} style={{ position: 'absolute', left: '10px', top: '10px', color: 'var(--text-secondary)' }} />
              <input
                type="text"
                placeholder="Filter cohorts or subjects..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="portal-input"
                style={{ paddingLeft: '32px', fontSize: '0.85rem' }}
                id="input-filter-cohorts"
              />
            </div>
          )}
        </div>

        {/* Empty Assignment State */}
        {assignedCohorts.length === 0 ? (
          <div className="empty-state-card" id="empty-assignment-card" style={{ textAlign: 'center', padding: '3rem 1.5rem' }}>
            <div className="empty-state-icon" style={{ display: 'inline-flex', padding: '1rem', borderRadius: '50%', background: 'rgba(245, 158, 11, 0.1)', color: 'var(--gold-glow)', marginBottom: '1rem' }}>
              <BookOpen size={36} />
            </div>
            <h3 style={{ fontSize: '1.15rem', fontWeight: 700, marginBottom: '0.5rem' }}>
              No Active Teaching Cohorts Assigned
            </h3>
            <p style={{ maxWidth: '480px', margin: '0 auto 1.5rem', color: 'var(--text-secondary)', fontSize: '0.875rem', lineHeight: 1.5 }}>
              You do not currently have any active subject or class arm teaching allocations in this school. When the administration assigns your instructional timetable, your cohorts will appear here automatically.
            </p>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', padding: '0.5rem 1rem', borderRadius: '8px', background: 'rgba(255, 255, 255, 0.04)', border: '1px solid var(--border-subtle)', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
              <ShieldCheck size={14} className="text-emerald" />
              <span>Identity Verified: Staff ID {teacher.staffNumber}</span>
            </div>
          </div>
        ) : filteredCohorts.length === 0 ? (
          <div className="empty-state-card" style={{ textAlign: 'center', padding: '2rem 1rem' }}>
            <p style={{ color: 'var(--text-secondary)' }}>No cohorts match your search query "{searchQuery}".</p>
          </div>
        ) : (
          <div className="cohorts-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))', gap: '1rem', marginTop: '1rem' }}>
            {filteredCohorts.map((cohort) => {
              const cardId = `cohort-card-${cohort.classId}-${cohort.classArmId || 'all'}`;
              return (
                <div
                  key={cohort.cohortKey}
                  className="cohort-card"
                  id={cardId}
                  style={{
                    background: 'var(--bg-card)',
                    border: '1px solid var(--border-subtle)',
                    borderRadius: '12px',
                    padding: '1.25rem',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    gap: '1rem',
                  }}
                >
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '0.5rem' }}>
                      <div>
                        <h3 style={{ fontSize: '1.05rem', fontWeight: 700, margin: 0 }}>
                          {cohort.className}
                          {cohort.classArmName && (
                            <span style={{ color: 'var(--gold-glow)', marginLeft: '0.35rem' }}>
                              ({cohort.classArmName})
                            </span>
                          )}
                        </h3>
                        <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                          {cohort.campusName || 'Main Campus'} • {cohort.enrolledStudents} Enrolled Students
                        </span>
                      </div>

                      {/* Today's roll call status badge */}
                      <span
                        className={`status-pill ${
                          cohort.todayAttendance.isFinalized
                            ? 'success'
                            : cohort.todayAttendance.isRecorded
                            ? 'warning'
                            : ''
                        }`}
                        style={{ fontSize: '0.7rem' }}
                      >
                        {cohort.todayAttendance.isFinalized ? (
                          <>
                            <CheckCircle2 size={12} />
                            Finalized
                          </>
                        ) : cohort.todayAttendance.isRecorded ? (
                          <>
                            <Clock size={12} />
                            Draft Saved
                          </>
                        ) : (
                          'Roll Call Due'
                        )}
                      </span>
                    </div>

                    {/* Subjects taught in this cohort */}
                    <div style={{ marginTop: '0.75rem', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                      {cohort.subjects.map((subj) => (
                        <div
                          key={subj.assignmentId}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            padding: '0.5rem 0.75rem',
                            borderRadius: '8px',
                            background: 'rgba(255, 255, 255, 0.02)',
                            border: '1px solid var(--border-subtle)',
                            fontSize: '0.8rem',
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                            <Award size={14} className="text-gold" />
                            <div>
                              <strong style={{ display: 'block' }}>{subj.subjectName}</strong>
                              <span style={{ fontSize: '0.7rem', color: 'var(--text-secondary)' }}>
                                {subj.subjectCode} • {subj.role === 'PRIMARY' ? 'Primary Teacher' : subj.role}
                              </span>
                            </div>
                          </div>

                          <span
                            className={`status-pill ${
                              subj.gradebookStatus === 'APPROVED'
                                ? 'success'
                                : subj.gradebookStatus === 'SUBMITTED'
                                ? 'warning'
                                : subj.gradebookStatus === 'DRAFT'
                                ? 'gold'
                                : ''
                            }`}
                            style={{ fontSize: '0.68rem', padding: '0.15rem 0.5rem' }}
                          >
                            {subj.gradebookStatus === 'APPROVED'
                              ? 'Approved'
                              : subj.gradebookStatus === 'SUBMITTED'
                              ? 'Submitted'
                              : subj.gradebookStatus === 'DRAFT'
                              ? 'Draft'
                              : 'Gradebook Open'}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderTop: '1px solid var(--border-subtle)', paddingTop: '0.75rem', fontSize: '0.75rem' }}>
                    <span style={{ color: 'var(--text-secondary)' }}>
                      {cohort.subjects.length} {cohort.subjects.length === 1 ? 'Subject' : 'Subjects'} Assigned
                    </span>
                    <Link
                      href="/portal/teacher/gradebook"
                      style={{ color: 'var(--gold-glow)', textDecoration: 'none', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}
                    >
                      <span>Open Gradebook</span>
                      <ArrowRight size={12} />
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
