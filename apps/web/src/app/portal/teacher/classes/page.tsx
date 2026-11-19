'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { usePortal } from '@/context/portal-context';
import { apiFetch } from '@/lib/api-client';
import {
  Users,
  CalendarCheck2,
  FileSpreadsheet,
  GraduationCap,
  ArrowLeft,
  Search,
  RefreshCw,
  Building,
  Calendar,
  ShieldCheck,
  CheckCircle2,
  AlertCircle,
  BookOpen,
  ChevronRight,
  UserCheck,
  Award,
} from 'lucide-react';

interface AssignedSubject {
  assignmentId: string;
  subjectId: string;
  subjectName: string;
  subjectCode: string;
  role: 'PRIMARY' | 'CO_TEACHER' | 'ASSISTANT' | string;
  gradebookStatus?: string;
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
  todayAttendance?: {
    isRecorded: boolean;
    isFinalized: boolean;
    status: 'FINALIZED' | 'DRAFT' | 'UNRECORDED';
  };
  subjects: AssignedSubject[];
}

interface CohortStudent {
  enrollmentId: string;
  studentId: string;
  studentNumber: string;
  firstName: string;
  lastName: string;
  middleName?: string | null;
  fullName: string;
  gender: string;
  status: string;
  admissionDate: string;
}

interface CohortRosterData {
  cohort: {
    classId: string;
    className: string;
    classCode: string;
    classArmId: string | null;
    classArmName: string | null;
    campusName: string | null;
    myRole: 'PRIMARY' | 'CO_TEACHER' | 'ASSISTANT' | string;
    assignedSubjects: Array<{
      id: string;
      name: string;
      code: string;
      role: string;
    }>;
    enrolledStudentsCount: number;
  };
  students: CohortStudent[];
}

export default function TeacherClassesPage() {
  const searchParams = useSearchParams();
  const { activeContext } = usePortal();

  const [cohorts, setCohorts] = useState<AssignedCohort[]>([]);
  const [operationalDate, setOperationalDate] = useState<string>('');
  const [selectedCohort, setSelectedCohort] = useState<AssignedCohort | null>(null);
  const [rosterData, setRosterData] = useState<CohortRosterData | null>(null);
  const [isLoadingCohorts, setIsLoadingCohorts] = useState<boolean>(true);
  const [isLoadingRoster, setIsLoadingRoster] = useState<boolean>(false);
  const [cohortError, setCohortError] = useState<string | null>(null);
  const [rosterError, setRosterError] = useState<string | null>(null);

  const [cohortSearch, setCohortSearch] = useState<string>('');
  const [studentSearch, setStudentSearch] = useState<string>('');

  const activeSchoolId = activeContext?.activeSchool?.id;

  // 1. Fetch Teacher Cohorts
  const fetchCohorts = useCallback(async () => {
    setIsLoadingCohorts(true);
    setCohortError(null);
    try {
      const url = activeSchoolId
        ? `api/v1/portal/teacher/cohorts?schoolId=${activeSchoolId}`
        : 'api/v1/portal/teacher/cohorts';
      const res = await apiFetch<{ cohorts: AssignedCohort[] }>(url);

      if (res.success && res.data) {
        const cohortData: any = (res.data as any)?.data || res.data;
        setCohorts(cohortData.cohorts || (Array.isArray(cohortData) ? cohortData : []));
        if (cohortData.operationalDate) {
          setOperationalDate(cohortData.operationalDate);
        }
      } else {
        setCohortError(res.message || 'Failed to retrieve assigned teaching cohorts');
      }
    } catch (err: any) {
      setCohortError(err.message || 'Error communicating with cohort services');
    } finally {
      setIsLoadingCohorts(false);
    }
  }, [activeSchoolId]);

  useEffect(() => {
    fetchCohorts();
  }, [fetchCohorts]);

  // 2. Auto-select cohort from URL query param if provided, else select first cohort
  useEffect(() => {
    if (cohorts.length === 0) return;

    const classIdParam = searchParams.get('classId');
    const classArmIdParam = searchParams.get('classArmId');

    if (classIdParam) {
      const match = cohorts.find(
        (c) =>
          c.classId === classIdParam &&
          (classArmIdParam ? c.classArmId === classArmIdParam : true)
      );
      if (match) {
        setSelectedCohort(match);
        return;
      }
    }

    if (!selectedCohort) {
      setSelectedCohort(cohorts[0]);
    }
  }, [cohorts, searchParams, selectedCohort]);

  // 3. Fetch Roster when selected cohort changes
  const fetchRoster = useCallback(async (cohort: AssignedCohort) => {
    setIsLoadingRoster(true);
    setRosterError(null);
    setRosterData(null);
    try {
      const armParam = cohort.classArmId ? `&classArmId=${cohort.classArmId}` : '';
      const schoolParam = activeSchoolId ? `&schoolId=${activeSchoolId}` : '';
      const url = `api/v1/portal/teacher/cohorts/${cohort.classId}/roster?${armParam}${schoolParam}`;
      const res = await apiFetch<CohortRosterData>(url);

      if (res.success && res.data) {
        const rosterPayload = (res.data as any)?.data || res.data;
        setRosterData(rosterPayload);
      } else {
        setRosterError(res.message || 'Failed to load authoritative roster for cohort');
      }
    } catch (err: any) {
      setRosterError(err.message || 'Error communicating with student roster services');
    } finally {
      setIsLoadingRoster(false);
    }
  }, [activeSchoolId]);

  useEffect(() => {
    if (selectedCohort) {
      fetchRoster(selectedCohort);
    }
  }, [selectedCohort, fetchRoster]);

  // Filter cohorts
  const filteredCohorts = useMemo(() => {
    if (!cohortSearch.trim()) return cohorts;
    const q = cohortSearch.toLowerCase();
    return cohorts.filter(
      (c) =>
        c.className.toLowerCase().includes(q) ||
        (c.classArmName && c.classArmName.toLowerCase().includes(q)) ||
        c.subjects.some((s) => s.subjectName.toLowerCase().includes(q) || s.subjectCode.toLowerCase().includes(q))
    );
  }, [cohorts, cohortSearch]);

  // Filter students in selected roster
  const filteredStudents = useMemo(() => {
    if (!rosterData?.students) return [];
    if (!studentSearch.trim()) return rosterData.students;
    const q = studentSearch.toLowerCase();
    return rosterData.students.filter(
      (s) =>
        s.fullName.toLowerCase().includes(q) ||
        s.studentNumber.toLowerCase().includes(q) ||
        s.gender.toLowerCase().startsWith(q)
    );
  }, [rosterData?.students, studentSearch]);

  // Metric sums
  const totalEnrolledStudents = useMemo(() => {
    return cohorts.reduce((sum, c) => sum + (c.enrolledStudents || 0), 0);
  }, [cohorts]);

  return (
    <div className="portal-page-container" id="teacher-classes-page">
      {/* Page Header */}
      <div className="portal-header-section" style={{ marginBottom: '1.5rem' }}>
        <Link
          href="/portal/teacher"
          className="back-link"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.5rem',
            color: 'var(--gold-glow)',
            textDecoration: 'none',
            fontSize: '0.875rem',
            marginBottom: '0.75rem',
          }}
        >
          <ArrowLeft size={16} />
          <span>Back to Teacher Dashboard</span>
        </Link>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '1rem' }}>
          <div>
            <h1 className="portal-page-title">Assigned Classes & Student Rosters</h1>
            <p className="portal-page-subtitle">
              Authoritative class arms, teaching subjects, and active student enrollment rosters
            </p>
          </div>
          <button
            onClick={fetchCohorts}
            disabled={isLoadingCohorts}
            className="btn btn-secondary"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.5rem',
              padding: '0.5rem 1rem',
              borderRadius: '8px',
              fontSize: '0.825rem',
              cursor: 'pointer',
            }}
          >
            <RefreshCw size={14} className={isLoadingCohorts ? 'spin' : ''} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="metrics-grid" style={{ marginBottom: '2rem' }}>
        <div className="metric-card gold">
          <div className="metric-card-header">
            <span className="metric-label">Assigned Cohorts</span>
            <div className="metric-icon-box">
              <Users size={20} style={{ color: 'var(--gold-glow)' }} />
            </div>
          </div>
          <div className="metric-card-body">
            <div className="metric-value">{cohorts.length}</div>
            <div className="metric-subtext">Active class arm allocations</div>
          </div>
        </div>

        <div className="metric-card teal">
          <div className="metric-card-header">
            <span className="metric-label">Total Students</span>
            <div className="metric-icon-box">
              <GraduationCap size={20} style={{ color: 'var(--teal-primary)' }} />
            </div>
          </div>
          <div className="metric-card-body">
            <div className="metric-value">{totalEnrolledStudents}</div>
            <div className="metric-subtext">Active enrolled under instruction</div>
          </div>
        </div>

        <div className="metric-card emerald">
          <div className="metric-card-header">
            <span className="metric-label">Current Academic Session</span>
            <div className="metric-icon-box">
              <Calendar size={20} style={{ color: 'var(--success)' }} />
            </div>
          </div>
          <div className="metric-card-body">
            <div className="metric-value" style={{ fontSize: '1.25rem' }}>
              {activeContext?.activeSchool?.name || 'SchoolOS Campus'}
            </div>
            <div className="metric-subtext">
              <ShieldCheck size={14} style={{ color: 'var(--success)' }} />
              <span>Authoritative Role Scoping</span>
            </div>
          </div>
        </div>
      </div>

      {cohortError && (
        <div
          className="portal-section-card"
          style={{
            marginBottom: '1.5rem',
            borderLeft: '4px solid var(--danger)',
            background: 'rgba(239, 68, 68, 0.08)',
            padding: '1rem 1.25rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', color: 'var(--danger-text)' }}>
            <AlertCircle size={20} />
            <div>
              <strong>Error Loading Cohorts:</strong> {cohortError}
            </div>
          </div>
        </div>
      )}

      {/* Main Two-Column Layout on Desktop */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '1.5rem', alignItems: 'start' }}>
        {/* Column 1: Cohorts List */}
        <div className="portal-section-card" style={{ padding: '1.25rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', flexWrap: 'wrap', gap: '0.5rem' }}>
            <h2 style={{ fontSize: '1.1rem', fontWeight: 700, margin: 0, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <Users size={18} style={{ color: 'var(--gold-glow)' }} />
              <span>Teaching Cohorts ({cohorts.length})</span>
            </h2>
            <div style={{ position: 'relative', width: '100%', maxWidth: '200px' }}>
              <Search size={14} style={{ position: 'absolute', left: '0.65rem', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-secondary)' }} />
              <input
                type="text"
                placeholder="Search cohorts..."
                value={cohortSearch}
                onChange={(e) => setCohortSearch(e.target.value)}
                style={{
                  width: '100%',
                  padding: '0.4rem 0.5rem 0.4rem 2rem',
                  borderRadius: '6px',
                  background: 'rgba(255, 255, 255, 0.05)',
                  border: '1px solid var(--border-subtle)',
                  color: 'var(--text-primary)',
                  fontSize: '0.8rem',
                }}
              />
            </div>
          </div>

          {isLoadingCohorts ? (
            <div style={{ padding: '3rem 1rem', textAlign: 'center', color: 'var(--text-secondary)' }}>
              <RefreshCw size={24} className="spin" style={{ margin: '0 auto 0.75rem' }} />
              <p>Loading assigned cohorts...</p>
            </div>
          ) : cohorts.length === 0 ? (
            <div style={{ padding: '3rem 1rem', textAlign: 'center', color: 'var(--text-secondary)' }}>
              <Users size={36} style={{ opacity: 0.4, margin: '0 auto 0.75rem' }} />
              <p>No active cohort assignments found for your staff profile.</p>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              {filteredCohorts.map((cohort) => {
                const isSelected = selectedCohort?.cohortKey === cohort.cohortKey;
                const isPrimary = cohort.subjects.some((s) => s.role === 'PRIMARY');
                const isCoTeacher = cohort.subjects.some((s) => s.role === 'CO_TEACHER');
                const roleBadgeText = isPrimary ? 'Primary Teacher' : isCoTeacher ? 'Co-Teacher' : 'Assistant';

                return (
                  <div
                    key={cohort.cohortKey}
                    onClick={() => setSelectedCohort(cohort)}
                    style={{
                      padding: '1rem',
                      borderRadius: '10px',
                      background: isSelected ? 'rgba(245, 158, 11, 0.12)' : 'var(--bg-card)',
                      border: isSelected ? '1px solid var(--gold-glow)' : '1px solid var(--border-subtle)',
                      cursor: 'pointer',
                      transition: 'all 0.2s ease',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '0.5rem' }}>
                      <div>
                        <div style={{ fontSize: '1rem', fontWeight: 700, color: isSelected ? 'var(--gold-glow)' : 'var(--text-primary)' }}>
                          {cohort.className} {cohort.classArmName ? `— ${cohort.classArmName}` : ''}
                        </div>
                        <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: '0.35rem', marginTop: '0.2rem' }}>
                          <Building size={12} />
                          <span>{cohort.campusName || 'Main Campus'}</span>
                        </div>
                      </div>
                      <span
                        className={`status-pill ${isPrimary ? 'warning' : 'neutral'}`}
                        style={{ fontSize: '0.7rem', padding: '0.2rem 0.5rem' }}
                      >
                        <Award size={10} />
                        {roleBadgeText}
                      </span>
                    </div>

                    {/* Subjects taught */}
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem', margin: '0.5rem 0' }}>
                      {cohort.subjects.map((subj) => (
                        <span
                          key={subj.assignmentId}
                          style={{
                            fontSize: '0.725rem',
                            padding: '0.2rem 0.5rem',
                            borderRadius: '4px',
                            background: 'rgba(255, 255, 255, 0.06)',
                            color: 'var(--text-primary)',
                            border: '1px solid var(--border-subtle)',
                          }}
                        >
                          <BookOpen size={10} style={{ display: 'inline', marginRight: '4px' }} />
                          {subj.subjectName}
                        </span>
                      ))}
                    </div>

                    {/* Footer Row */}
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '0.65rem', paddingTop: '0.5rem', borderTop: '1px solid var(--border-subtle)', fontSize: '0.775rem' }}>
                      <span style={{ color: 'var(--text-secondary)' }}>
                        <strong>{cohort.enrolledStudents}</strong> Enrolled Students
                      </span>
                      <span style={{ color: 'var(--gold-glow)', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: '0.2rem' }}>
                        <span>Explore Roster</span>
                        <ChevronRight size={14} />
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Column 2: Selected Cohort Roster & Action Hub */}
        <div className="portal-section-card" style={{ padding: '1.25rem' }}>
          {selectedCohort ? (
            <div>
              {/* Roster Header */}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '1rem', marginBottom: '1.25rem', paddingBottom: '1rem', borderBottom: '1px solid var(--border-subtle)' }}>
                <div>
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.35rem' }}>
                    <span className="status-pill warning" style={{ fontSize: '0.75rem' }}>
                      Selected Cohort
                    </span>
                    <span className="status-pill neutral" style={{ fontSize: '0.75rem' }}>
                      {rosterData?.cohort.myRole === 'PRIMARY' ? 'Primary Teacher Access' : 'Co-Teacher Access'}
                    </span>
                  </div>
                  <h2 style={{ fontSize: '1.35rem', fontWeight: 800, margin: '0 0 0.25rem 0' }}>
                    {selectedCohort.className} {selectedCohort.classArmName ? `— ${selectedCohort.classArmName}` : ''}
                  </h2>
                  <p style={{ color: 'var(--text-secondary)', fontSize: '0.825rem', margin: 0 }}>
                    {selectedCohort.campusName || 'Main Campus'} • {rosterData?.students.length || selectedCohort.enrolledStudents} Active Students
                  </p>
                </div>

                {/* Quick Link Buttons to Attendance and Gradebook */}
                <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                  <Link
                    href={`/portal/teacher/attendance?classId=${selectedCohort.classId}${selectedCohort.classArmId ? `&classArmId=${selectedCohort.classArmId}` : ''}${operationalDate ? `&date=${operationalDate}` : ''}`}
                    className="btn btn-secondary"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.4rem',
                      padding: '0.5rem 0.85rem',
                      borderRadius: '8px',
                      fontSize: '0.8rem',
                      textDecoration: 'none',
                      background: 'rgba(3, 151, 113, 0.15)',
                      color: 'var(--teal-primary)',
                      border: '1px solid rgba(3, 151, 113, 0.3)',
                    }}
                  >
                    <CalendarCheck2 size={14} />
                    <span>Take Attendance</span>
                  </Link>

                  <Link
                    href={`/portal/teacher/gradebook?classId=${selectedCohort.classId}${selectedCohort.classArmId ? `&classArmId=${selectedCohort.classArmId}` : ''}`}
                    className="btn btn-secondary"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.4rem',
                      padding: '0.5rem 0.85rem',
                      borderRadius: '8px',
                      fontSize: '0.8rem',
                      textDecoration: 'none',
                      background: 'rgba(245, 158, 11, 0.15)',
                      color: 'var(--gold-glow)',
                      border: '1px solid rgba(245, 158, 11, 0.3)',
                    }}
                  >
                    <FileSpreadsheet size={14} />
                    <span>Enter Scores</span>
                  </Link>
                </div>
              </div>

              {/* Roster Search Bar */}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', flexWrap: 'wrap', gap: '0.75rem' }}>
                <div style={{ fontSize: '0.9rem', fontWeight: 600 }}>
                  Active Student Enrollment ({filteredStudents.length})
                </div>
                <div style={{ position: 'relative', width: '100%', maxWidth: '240px' }}>
                  <Search size={14} style={{ position: 'absolute', left: '0.75rem', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-secondary)' }} />
                  <input
                    type="text"
                    placeholder="Search students by name..."
                    value={studentSearch}
                    onChange={(e) => setStudentSearch(e.target.value)}
                    style={{
                      width: '100%',
                      padding: '0.45rem 0.65rem 0.45rem 2.2rem',
                      borderRadius: '8px',
                      background: 'rgba(255, 255, 255, 0.05)',
                      border: '1px solid var(--border-subtle)',
                      color: 'var(--text-primary)',
                      fontSize: '0.825rem',
                    }}
                  />
                </div>
              </div>

              {rosterError && (
                <div
                  style={{
                    padding: '1rem',
                    borderRadius: '8px',
                    background: 'rgba(239, 68, 68, 0.1)',
                    border: '1px solid rgba(239, 68, 68, 0.3)',
                    color: 'var(--danger-text)',
                    fontSize: '0.85rem',
                    marginBottom: '1rem',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.5rem',
                  }}
                >
                  <AlertCircle size={16} />
                  <span>{rosterError}</span>
                </div>
              )}

              {/* Roster Table / Card View */}
              {isLoadingRoster ? (
                <div style={{ padding: '3.5rem 1rem', textAlign: 'center', color: 'var(--text-secondary)' }}>
                  <RefreshCw size={24} className="spin" style={{ margin: '0 auto 0.75rem' }} />
                  <p>Loading student enrollment roster...</p>
                </div>
              ) : filteredStudents.length === 0 ? (
                <div style={{ padding: '3rem 1rem', textAlign: 'center', color: 'var(--text-secondary)' }}>
                  <Users size={32} style={{ opacity: 0.3, margin: '0 auto 0.5rem' }} />
                  <p>No students match your filter criteria.</p>
                </div>
              ) : (
                <div className="portal-table-container">
                  <table className="portal-table">
                    <thead>
                      <tr>
                        <th style={{ width: '40px' }}>#</th>
                        <th>Student Number</th>
                        <th>Full Name</th>
                        <th>Gender</th>
                        <th>Status</th>
                        <th>Enrolled Date</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredStudents.map((st, idx) => (
                        <tr key={st.enrollmentId || st.studentId}>
                          <td style={{ color: 'var(--text-secondary)', fontSize: '0.8rem' }}>{idx + 1}</td>
                          <td style={{ fontFamily: 'monospace', fontWeight: 600, color: 'var(--gold-glow)' }}>
                            {st.studentNumber}
                          </td>
                          <td style={{ fontWeight: 600 }}>{st.fullName}</td>
                          <td style={{ textTransform: 'capitalize', color: 'var(--text-secondary)' }}>
                            {st.gender ? st.gender.toLowerCase() : '—'}
                          </td>
                          <td>
                            <span className="status-pill success" style={{ fontSize: '0.7rem', padding: '0.15rem 0.5rem' }}>
                              <CheckCircle2 size={10} />
                              Active
                            </span>
                          </td>
                          <td style={{ color: 'var(--text-secondary)', fontSize: '0.8rem' }}>
                            {st.admissionDate ? new Date(st.admissionDate).toLocaleDateString() : 'Active Term'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          ) : (
            <div style={{ padding: '4rem 1rem', textAlign: 'center', color: 'var(--text-secondary)' }}>
              <Users size={40} style={{ opacity: 0.3, margin: '0 auto 1rem' }} />
              <p>Select a cohort on the left to view its authoritative student roster.</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}