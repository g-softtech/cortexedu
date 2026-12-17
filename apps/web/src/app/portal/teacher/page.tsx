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
  ChevronRight,
  AlertTriangle,
  Check,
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

interface TeacherTimetableEntry {
  id: string;
  dayOfWeek: number;
  startMinute: number;
  endMinute: number;
  classId: string | null;
  className: string | null;
  classArmId: string | null;
  classArmName: string | null;
  subjectId: string | null;
  subjectName: string | null;
  subjectCode: string | null;
  venueName: string | null;
  periodName: string | null;
  activityName: string | null;
}

function formatMinute(minute: number): string {
  const hours = Math.floor(minute / 60);
  const mins = minute % 60;
  const period = hours >= 12 ? 'PM' : 'AM';
  const displayHours = hours % 12 === 0 ? 12 : hours % 12;
  return `${displayHours}:${mins.toString().padStart(2, '0')} ${period}`;
}

export default function TeacherDashboardPage() {
  const { activeContext } = usePortal();
  const [data, setData] = useState<TeacherDashboardData | null>(null);
  const [todayEntries, setTodayEntries] = useState<TeacherTimetableEntry[]>([]);
  const [isTimetablePublished, setIsTimetablePublished] = useState<boolean>(false);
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
      const ttUrl = activeSchoolId
        ? `api/v1/portal/teacher/timetable?schoolId=${activeSchoolId}`
        : 'api/v1/portal/teacher/timetable';

      const [res, ttRes] = await Promise.all([
        apiFetch<TeacherDashboardData>(url),
        apiFetch<{ isPublished: boolean; entries: TeacherTimetableEntry[] }>(ttUrl).catch(() => null),
      ]);

      if (res.success && res.data) {
        setData(res.data);
      } else {
        setError(res.message || 'Failed to retrieve teacher dashboard data');
      }

      if (ttRes && ttRes.success && ttRes.data) {
        setIsTimetablePublished(Boolean(ttRes.data.isPublished));
        const jsDay = new Date().getDay();
        const isoDay = jsDay === 0 ? 7 : jsDay;
        const filtered = (ttRes.data.entries || [])
          .filter((e) => e.dayOfWeek === isoDay)
          .sort((a, b) => a.startMinute - b.startMinute);
        setTodayEntries(filtered);
      } else {
        setTodayEntries([]);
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

  // Format dynamic date
  const todayFormatted = useMemo(() => {
    return new Date().toLocaleDateString('en-GB', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
  }, []);

  const todayWeekday = useMemo(() => {
    return new Date().toLocaleDateString('en-GB', { weekday: 'long' });
  }, []);

  // Loading skeleton
  if (isLoading) {
    return (
      <div className="portal-page-container" id="teacher-dashboard-loading">
        <div className="welcome-hero skeleton-box" style={{ height: '170px' }} />
        <div className="kpi-grid">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="kpi-card skeleton-box" style={{ height: '106px' }} />
          ))}
        </div>
        <div className="workspace-cols">
          <div className="left-col">
            <div className="dash-card skeleton-box" style={{ height: '220px' }} />
            <div className="dash-card skeleton-box" style={{ height: '220px' }} />
          </div>
          <div className="right-col">
            <div className="dash-card skeleton-box" style={{ height: '140px' }} />
            <div className="dash-card skeleton-box" style={{ height: '280px' }} />
          </div>
        </div>
      </div>
    );
  }

  // Error state
  if (error || !data) {
    return (
      <div className="portal-page-container" id="teacher-dashboard-error">
        <div className="portal-error-card glass-panel" style={{ margin: '3rem auto' }}>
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
  const teacherInitials = `${teacher.firstName?.[0] || 'T'}${teacher.lastName?.[0] || 'F'}`;
  const pendingAttendanceCount = metrics.rollCallStatus.status === 'PENDING' ? 1 : 0;
  const pendingGradebookCount = metrics.gradebookWorkload.draftCount + metrics.gradebookWorkload.unstartedCount;
  const totalPendingWorkload = pendingAttendanceCount + pendingGradebookCount;

  const pendingActionLink = pendingAttendanceCount > 0 ? '/portal/teacher/attendance' : '/portal/teacher/gradebook';
  const pendingActionLabel = pendingAttendanceCount > 0 ? 'Finalize register →' : 'Enter gradebook marks →';
  const pendingActionDescription =
    pendingAttendanceCount > 0
      ? 'You have pending morning roll-call registers awaiting completion today.'
      : 'You have unsubmitted continuous assessment marks awaiting gradebook entry.';

  return (
    <div className="portal-page-container" id="teacher-dashboard-page">
      {/* 1. Institutional Welcome Hero Banner */}
      <section className="welcome-hero" id="teacher-welcome-banner">
        <div className="welcome-top">
          <div className="welcome-left">
            <div className="faculty-seal-large" aria-label="Faculty monogram seal">
              {teacherInitials}
            </div>
            <div className="welcome-heading-group">
              <div className="welcome-eyebrow">
                <BookOpen size={12} />
                <span>
                  {school ? `${school.name.toUpperCase()} FACULTY WORKSPACE` : 'FACULTY WORKSPACE'} • {todayFormatted.toUpperCase()}
                </span>
              </div>
              <h1 className="welcome-title">
                Welcome back, {teacher.firstName} {teacher.lastName}
              </h1>
              <div className="welcome-pills">
                <span className="chip chip-gold">
                  <Award size={11} />
                  {teacher.designation || 'Faculty Member'}
                </span>
                {teacher.primaryCampus && (
                  <span className="chip chip-teal">
                    <Building size={11} />
                    {teacher.primaryCampus.name} ({teacher.primaryCampus.code})
                  </span>
                )}
                <span className="chip chip-slate">
                  ID: {teacher.staffNumber}
                </span>
                {academicSession?.academicYear && (
                  <span className="chip chip-slate">
                    <Calendar size={11} />
                    {academicSession.academicYear.name}
                    {academicSession.term ? ` • ${academicSession.term.name}` : ''}
                  </span>
                )}
                <span className="chip chip-teal">
                  <ShieldCheck size={11} />
                  Campus Isolated
                </span>
              </div>
            </div>
          </div>

          <div className="welcome-actions">
            <Link
              href={`/portal/teacher/attendance${data.metrics.rollCallStatus.date ? `?date=${data.metrics.rollCallStatus.date}` : ''}`}
              className="btn-gold"
              id="hero-action-roll-call"
            >
              <CalendarCheck2 size={14} />
              <span>Daily Roll Call</span>
            </Link>
            <Link
              href="/portal/teacher/gradebook"
              className="btn-surface"
              id="hero-action-gradebook"
            >
              <FileSpreadsheet size={14} />
              <span>Continuous Assessment</span>
            </Link>
            <button
              onClick={fetchDashboard}
              className="btn-icon-subtle"
              title="Refresh dashboard metrics"
              id="btn-refresh-teacher-dashboard"
            >
              <RefreshCw size={14} />
            </button>
          </div>
        </div>
      </section>

      {/* 2. Four Operational KPI Cards */}
      <section className="kpi-grid" id="teacher-kpi-grid">
        {/* KPI 1: Assigned Class Cohorts */}
        <div className="kpi-card" id="kpi-assigned-cohorts">
          <div className="kpi-header">
            <span>Assigned Cohorts</span>
            <div className="kpi-icon-box gold">
              <Users size={16} />
            </div>
          </div>
          <div>
            <div className="kpi-value-row">
              <span className="kpi-value">{metrics.assignedCohortsCount}</span>
              <span className="kpi-unit">class arms</span>
            </div>
            <div className="kpi-subtext">
              {metrics.assignedCohortsCount === 0
                ? 'No active cohort registers scheduled'
                : 'Distinct class arms under instructional assignment'}
            </div>
          </div>
        </div>

        {/* KPI 2: Students Under Instruction */}
        <div className="kpi-card" id="kpi-enrolled-students">
          <div className="kpi-header">
            <span>Students Under Instruction</span>
            <div className="kpi-icon-box teal">
              <GraduationCap size={16} />
            </div>
          </div>
          <div>
            <div className="kpi-value-row">
              <span className="kpi-value">{metrics.enrolledStudentsCount}</span>
              <span className="kpi-unit">enrolled pupils</span>
            </div>
            <div className="kpi-subtext">
              Across assigned {teacher.primaryCampus?.name || 'Valley Crest'} cohorts
            </div>
          </div>
        </div>

        {/* KPI 3: Today's Roll-Call Attendance */}
        <div className="kpi-card" id="kpi-roll-call">
          <div className="kpi-header">
            <span>Today's Attendance</span>
            <div className="kpi-icon-box slate">
              <CalendarCheck2 size={16} />
            </div>
          </div>
          <div>
            <div className="kpi-value-row">
              <span className="kpi-value">
                {metrics.rollCallStatus.status === 'COMPLETED'
                  ? 'Finalized'
                  : metrics.rollCallStatus.status === 'PARTIAL'
                  ? `${metrics.rollCallStatus.finalizedCount}/${metrics.rollCallStatus.totalCohorts}`
                  : metrics.rollCallStatus.status === 'NO_COHORTS'
                  ? '0 Cohorts'
                  : 'Pending'}
              </span>
              {metrics.rollCallStatus.status === 'NO_COHORTS' && (
                <span className="chip chip-slate" style={{ fontSize: '10px', padding: '1px 6px' }}>
                  UNSCHEDULED
                </span>
              )}
            </div>
            <div className="kpi-subtext">
              {metrics.rollCallStatus.status === 'NO_COHORTS'
                ? 'No attendance registers due today'
                : `${metrics.rollCallStatus.finalizedCount} of ${metrics.rollCallStatus.totalCohorts} registers finalized today`}
            </div>
          </div>
        </div>

        {/* KPI 4: Continuous Assessment Gradebooks */}
        <div className="kpi-card" id="kpi-gradebook-workload">
          <div className="kpi-header">
            <span>Continuous Assessment</span>
            <div className="kpi-icon-box teal">
              <FileSpreadsheet size={16} />
            </div>
          </div>
          <div>
            <div className="kpi-value-row">
              <span className="kpi-value">
                {metrics.gradebookWorkload.approvedCount}/{metrics.gradebookWorkload.totalWorkload}
              </span>
              <span className="kpi-unit">approved</span>
            </div>
            <div className="kpi-subtext">
              {metrics.gradebookWorkload.totalWorkload === 0
                ? 'No gradebook allocations active'
                : `${metrics.gradebookWorkload.approvedCount} approved • ${metrics.gradebookWorkload.submittedCount} submitted • ${metrics.gradebookWorkload.draftCount} draft`}
            </div>
          </div>
        </div>
      </section>

      {/* 3. Two-Column Workspace Layout */}
      <div className="workspace-cols" id="teacher-workspace-columns">
        {/* Left Column: Today's Schedule & Cohort Allocations */}
        <div className="left-col">
          {/* Section: Today's Teaching Schedule */}
          <section className="dash-card" id="section-teaching-schedule">
            <div className="card-header-bar">
              <div className="card-header-title-group">
                <div className="card-header-icon gold">
                  <Clock size={16} />
                </div>
                <div>
                  <h2 className="card-header-heading">Today's Teaching Schedule</h2>
                  <p className="card-header-sub">
                    Periods, subjects, room allocations, and live roll-call triggers
                  </p>
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <span className="chip chip-slate">{todayWeekday}</span>
                <Link
                  href="/portal/teacher/timetable"
                  className="chip chip-teal"
                  style={{ textDecoration: 'none' }}
                >
                  Full Timetable &rarr;
                </Link>
              </div>
            </div>

            {todayEntries.length > 0 ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
                {todayEntries.map((entry) => (
                  <div
                    key={entry.id}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: '1rem',
                      padding: '0.85rem 1rem',
                      borderRadius: '10px',
                      background: 'rgba(15, 39, 68, 0.55)',
                      border: '1px solid rgba(148, 163, 184, 0.16)',
                      flexWrap: 'wrap',
                    }}
                  >
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                        <span style={{ fontWeight: 700, fontSize: '0.95rem', color: 'var(--text-primary)' }}>
                          {entry.subjectName || entry.activityName || entry.periodName || 'Teaching Period'}
                        </span>
                        <span className="chip chip-gold">
                          {entry.className}
                          {entry.classArmName ? ` (${entry.classArmName})` : ''}
                        </span>
                        {entry.activityName && (
                          <span className="chip chip-teal">{entry.activityName}</span>
                        )}
                      </div>
                      <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                        {entry.periodName || 'Period'}
                        {entry.venueName ? ` • ${entry.venueName}` : ''}
                      </div>
                    </div>
                    <div style={{ fontSize: '0.82rem', fontWeight: 600, color: '#5EEAD4', whiteSpace: 'nowrap' }}>
                      {formatMinute(entry.startMinute)} – {formatMinute(entry.endMinute)}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              /* Empty state when no timetable periods scheduled */
              <div className="empty-state-box" id="empty-schedule-box">
                <div className="empty-icon-circle gold">
                  <Calendar size={22} />
                </div>
                <h3 className="empty-title">No Teaching Periods Scheduled for Today</h3>
                <p className="empty-desc">
                  {isTimetablePublished
                    ? `No teaching periods are assigned to your profile for ${todayWeekday} in the published timetable.`
                    : `The ${teacher.primaryCampus?.name || 'campus'} master timetable has not allocated teaching periods to your profile for ${todayWeekday}. Scheduled periods and roll-call registers will appear here automatically once published.`}
                </p>
                <div className="empty-meta-row">
                  <span className="chip chip-teal">
                    <Check size={11} />
                    Timetable Engine Active: 40-Period Weekly Curriculum Grid
                  </span>
                </div>
              </div>
            )}
          </section>

          {/* Section: Assigned Class Cohorts */}
          <section className="dash-card" id="section-assigned-cohorts">
            <div className="card-header-bar">
              <div className="card-header-title-group">
                <div className="card-header-icon teal">
                  <BookOpen size={16} />
                </div>
                <div>
                  <h2 className="card-header-heading">Assigned Class Cohorts</h2>
                  <p className="card-header-sub">
                    Class arms, subject instructional responsibilities, and roll-call status
                  </p>
                </div>
              </div>

              {assignedCohorts.length > 0 && (
                <div style={{ position: 'relative', minWidth: '220px' }}>
                  <Search
                    size={14}
                    style={{
                      position: 'absolute',
                      left: '10px',
                      top: '50%',
                      transform: 'translateY(-50%)',
                      color: 'var(--text-secondary)',
                    }}
                  />
                  <input
                    type="text"
                    placeholder="Filter cohorts or subjects..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="portal-input"
                    style={{ paddingLeft: '32px', fontSize: '0.825rem', height: '34px' }}
                    id="input-filter-cohorts"
                  />
                </div>
              )}
            </div>

            {/* Cohorts empty state or list */}
            {assignedCohorts.length === 0 ? (
              <div className="empty-state-box" id="empty-cohorts-box">
                <div className="empty-icon-circle teal">
                  <BookOpen size={22} />
                </div>
                <h3 className="empty-title">No Active Teaching Cohorts Assigned</h3>
                <p className="empty-desc">
                  Your teacher account is active and verified for {teacher.primaryCampus?.name || 'Valley Crest Campus'}. Teaching cohorts, class arm registers, and student rosters will appear here once timetable schedules are published.
                </p>
                <div className="empty-meta-row">
                  <span className="chip chip-slate">
                    <ShieldCheck size={12} className="text-emerald" />
                    Identity Verified: Staff ID {teacher.staffNumber}
                  </span>
                  {teacher.primaryCampus && (
                    <span className="chip chip-teal">
                      Campus Boundary: {teacher.primaryCampus.code}
                    </span>
                  )}
                </div>
              </div>
            ) : filteredCohorts.length === 0 ? (
              <div className="empty-state-box">
                <p style={{ color: 'var(--text-secondary)' }}>
                  No cohorts match your search query "{searchQuery}".
                </p>
              </div>
            ) : (
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))',
                  gap: '1rem',
                }}
              >
                {filteredCohorts.map((cohort) => {
                  const cardId = `cohort-card-${cohort.classId}-${cohort.classArmId || 'all'}`;
                  return (
                    <div
                      key={cohort.cohortKey}
                      id={cardId}
                      style={{
                        background: '#0E2038',
                        border: '1px solid rgba(255, 255, 255, 0.08)',
                        borderRadius: '12px',
                        padding: '1.15rem',
                        display: 'flex',
                        flexDirection: 'column',
                        justifyContent: 'space-between',
                        gap: '0.85rem',
                      }}
                    >
                      <div>
                        <div
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'flex-start',
                            marginBottom: '0.5rem',
                          }}
                        >
                          <div>
                            <h3 style={{ fontSize: '0.95rem', fontWeight: 800, margin: 0, color: '#F8FAFC' }}>
                              {cohort.className}
                              {cohort.classArmName && (
                                <span style={{ color: '#D2AD36', marginLeft: '0.35rem' }}>
                                  ({cohort.classArmName})
                                </span>
                              )}
                            </h3>
                            <span style={{ fontSize: '0.725rem', color: '#64748B' }}>
                              {cohort.campusName || 'Main Campus'} • {cohort.enrolledStudents} Enrolled
                            </span>
                          </div>

                          <span
                            className={`chip ${
                              cohort.todayAttendance.isFinalized
                                ? 'chip-teal'
                                : cohort.todayAttendance.isRecorded
                                ? 'chip-amber'
                                : 'chip-slate'
                            }`}
                            style={{ fontSize: '10px' }}
                          >
                            {cohort.todayAttendance.isFinalized ? (
                              <>
                                <CheckCircle2 size={10} />
                                Finalized
                              </>
                            ) : cohort.todayAttendance.isRecorded ? (
                              <>
                                <Clock size={10} />
                                Draft Saved
                              </>
                            ) : (
                              'Roll Call Due'
                            )}
                          </span>
                        </div>

                        {/* Subjects taught */}
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem', marginTop: '0.5rem' }}>
                          {cohort.subjects.map((subj) => (
                            <div
                              key={subj.assignmentId}
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                padding: '0.45rem 0.65rem',
                                borderRadius: '8px',
                                background: 'rgba(255, 255, 255, 0.03)',
                                border: '1px solid rgba(255, 255, 255, 0.05)',
                                fontSize: '0.75rem',
                              }}
                            >
                              <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                                <Award size={13} style={{ color: '#D2AD36' }} />
                                <div>
                                  <strong style={{ color: '#F8FAFC' }}>{subj.subjectName}</strong>
                                  <span style={{ fontSize: '0.675rem', color: '#64748B', display: 'block' }}>
                                    {subj.subjectCode} • {subj.role === 'PRIMARY' ? 'Primary Teacher' : subj.role}
                                  </span>
                                </div>
                              </div>

                              <span
                                className={`chip ${
                                  subj.gradebookStatus === 'APPROVED'
                                    ? 'chip-teal'
                                    : subj.gradebookStatus === 'SUBMITTED'
                                    ? 'chip-amber'
                                    : 'chip-slate'
                                }`}
                                style={{ fontSize: '9.5px', padding: '1px 6px' }}
                              >
                                {subj.gradebookStatus}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>

                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          borderTop: '1px solid rgba(255, 255, 255, 0.06)',
                          paddingTop: '0.65rem',
                          fontSize: '0.725rem',
                        }}
                      >
                        <span style={{ color: '#64748B' }}>
                          {cohort.subjects.length} {cohort.subjects.length === 1 ? 'Subject' : 'Subjects'}
                        </span>
                        <Link
                          href="/portal/teacher/gradebook"
                          style={{
                            color: '#D2AD36',
                            fontWeight: 700,
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.25rem',
                          }}
                        >
                          <span>Gradebook</span>
                          <ArrowRight size={11} />
                        </Link>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        {/* Right Column: Priority Action Queue & Workspaces Quick Matrix */}
        <div className="right-col">
          {/* Priority Action Queue */}
          <section className="dash-card" id="section-action-queue">
            <div className="card-header-bar">
              <div className="card-header-title-group">
                <div className="card-header-icon" style={{ backgroundColor: 'rgba(225, 29, 72, 0.14)', color: '#E11D48' }}>
                  <AlertTriangle size={16} />
                </div>
                <div>
                  <h2 className="card-header-heading">Priority Action Queue</h2>
                  <p className="card-header-sub">Action items requiring instructional attention</p>
                </div>
              </div>
              <span className={`chip ${totalPendingWorkload > 0 ? 'chip-amber' : 'chip-teal'}`}>
                {totalPendingWorkload > 0 ? `${totalPendingWorkload} pending` : '0 pending'}
              </span>
            </div>

            {totalPendingWorkload === 0 ? (
              <div className="notice-card" id="notice-queue-clean">
                <div style={{ textAlign: 'center', padding: '0.75rem 0.25rem' }}>
                  <div
                    style={{
                      width: '36px',
                      height: '36px',
                      borderRadius: '50%',
                      background: 'rgba(3, 151, 113, 0.14)',
                      color: '#039771',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      marginBottom: '0.5rem',
                    }}
                  >
                    <CheckCircle2 size={18} />
                  </div>
                  <h4 style={{ fontSize: '0.85rem', fontWeight: 800, color: '#F8FAFC', marginBottom: '0.2rem' }}>
                    Instructional Duties Current
                  </h4>
                  <p style={{ fontSize: '0.725rem', color: '#94A3B8', lineHeight: 1.4 }}>
                    No overdue roll-call registers or pending assessment submissions.
                  </p>
                </div>
              </div>
            ) : (
              <div className="notice-card" id="notice-queue-pending">
                <div className="notice-header">
                  <span>Pending Instructional Tasks</span>
                  <span className="chip chip-amber">{totalPendingWorkload} Tasks</span>
                </div>
                <div className="notice-body">
                  {pendingActionDescription}
                </div>
                <div className="notice-footer">
                  <span>Action required</span>
                  <Link href={pendingActionLink} style={{ color: '#D2AD36', fontWeight: 700 }}>
                    {pendingActionLabel}
                  </Link>
                </div>
              </div>
            )}
          </section>

          {/* Instructional Workspaces */}
          <section className="dash-card" id="section-workspaces-matrix">
            <div className="card-header-bar">
              <div className="card-header-title-group">
                <div className="card-header-icon gold">
                  <Laptop size={16} />
                </div>
                <div>
                  <h2 className="card-header-heading">Instructional Workspaces</h2>
                  <p className="card-header-sub">Direct access to core teaching tools</p>
                </div>
              </div>
            </div>

            <div className="workspace-tile-list">
              <Link
                href={`/portal/teacher/attendance${data.metrics.rollCallStatus.date ? `?date=${data.metrics.rollCallStatus.date}` : ''}`}
                className="workspace-tile"
                id="tile-attendance"
              >
                <div className="tile-left">
                  <div className="tile-icon gold">
                    <CalendarCheck2 size={16} />
                  </div>
                  <div>
                    <h3 className="tile-title">Daily Roll Call</h3>
                    <p className="tile-desc">Class registers & morning attendance</p>
                  </div>
                </div>
                <ChevronRight size={14} style={{ color: '#64748B' }} />
              </Link>

              <Link href="/portal/teacher/gradebook" className="workspace-tile" id="tile-gradebook">
                <div className="tile-left">
                  <div className="tile-icon teal">
                    <FileSpreadsheet size={16} />
                  </div>
                  <div>
                    <h3 className="tile-title">Continuous Assessment</h3>
                    <p className="tile-desc">Component marks & gradebook drafts</p>
                  </div>
                </div>
                <ChevronRight size={14} style={{ color: '#64748B' }} />
              </Link>

              <Link href="/portal/teacher/cbt" className="workspace-tile" id="tile-cbt">
                <div className="tile-left">
                  <div className="tile-icon gold">
                    <Laptop size={16} />
                  </div>
                  <div>
                    <h3 className="tile-title">CBT Assessment Studio</h3>
                    <p className="tile-desc">Online tests & question bank authoring</p>
                  </div>
                </div>
                <ChevronRight size={14} style={{ color: '#64748B' }} />
              </Link>

              <Link href="/portal/teacher/remarks" className="workspace-tile" id="tile-remarks">
                <div className="tile-left">
                  <div className="tile-icon teal">
                    <FileText size={16} />
                  </div>
                  <div>
                    <h3 className="tile-title">Report Card Remarks</h3>
                    <p className="tile-desc">Evaluations & teacher remarks</p>
                  </div>
                </div>
                <ChevronRight size={14} style={{ color: '#64748B' }} />
              </Link>

              <Link href="/portal/teacher/classes" className="workspace-tile" id="tile-classes">
                <div className="tile-left">
                  <div className="tile-icon gold">
                    <Users size={16} />
                  </div>
                  <div>
                    <h3 className="tile-title">Classes & Cohorts</h3>
                    <p className="tile-desc">Active rosters & student profiles</p>
                  </div>
                </div>
                <ChevronRight size={14} style={{ color: '#64748B' }} />
              </Link>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
