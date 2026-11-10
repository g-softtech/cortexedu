'use client';

import React, { useState, useEffect } from 'react';
import { apiFetch } from '@/lib/api-client';
import type { ExcusedAbsencePolicy, AttendanceItemStatus } from './AttendanceRollCallMatrix';

export interface AttendanceAnalyticsViewProps {
  schoolId: string;
  academicYearId: string;
  termId: string;
  classId: string;
  classArmId?: string;
  userRole: 'SUPER_ADMIN' | 'TENANT_ADMIN' | 'SCHOOL_ADMIN' | 'TEACHER' | 'STUDENT' | 'GUARDIAN';
  onOpenPolicyModal?: () => void;
}

interface StudentHistoryRecord {
  registerId: string;
  date: string;
  status: AttendanceItemStatus;
  excuseReason?: string | null;
  takenAt?: string;
  finalizedAt?: string;
}

interface StudentHistoryDetail {
  studentId: string;
  studentNumber: string;
  firstName: string;
  lastName: string;
  className?: string;
  armName?: string;
  summary: {
    attendanceRate: number | null;
    attendanceRateDisplay: string;
    rawCounts: {
      totalEligibleRegisters: number;
      totalEvaluatedSessions: number;
      present: number;
      late: number;
      absent: number;
      excused: number;
    };
    calculationBasis: {
      policy: ExcusedAbsencePolicy;
      formulaUsed: string;
      numerator: number;
      denominator: number;
    };
  };
  sessions: StudentHistoryRecord[];
}

export function AttendanceAnalyticsView({
  schoolId,
  academicYearId,
  termId,
  classId,
  classArmId,
  userRole,
  onOpenPolicyModal,
}: AttendanceAnalyticsViewProps) {
  const [activeTab, setActiveTab] = useState<'cohort' | 'school'>('cohort');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Cohort state
  const [cohortData, setCohortData] = useState<any>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [sortBy, setSortBy] = useState<'name' | 'rate' | 'absent'>('name');

  // School-wide summary state (Admin only)
  const [schoolData, setSchoolData] = useState<any>(null);
  const [schoolLoading, setSchoolLoading] = useState(false);

  // Student history drawer / modal state
  const [selectedStudentId, setSelectedStudentId] = useState<string | null>(null);
  const [studentDetail, setStudentDetail] = useState<StudentHistoryDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const isAdmin = ['SUPER_ADMIN', 'TENANT_ADMIN', 'SCHOOL_ADMIN'].includes(userRole);
  const isWardOrStudent = ['GUARDIAN', 'STUDENT'].includes(userRole);

  // Ward / Personal state for Guardian & Student
  const [wardList, setWardList] = useState<any[]>([]);
  const [selectedWardId, setSelectedWardId] = useState<string>('');
  const [wardSummary, setWardSummary] = useState<any>(null);
  const [wardSessions, setWardSessions] = useState<any[]>([]);
  const [wardLoading, setWardLoading] = useState(false);

  // Fetch linked students if Guardian or Student
  useEffect(() => {
    if (!isWardOrStudent || !schoolId) return;

    let isMounted = true;
    setWardLoading(true);

    apiFetch<any[]>(`/api/v1/academics/report-cards/my-students?schoolId=${schoolId}`)
      .then((res) => {
        if (!isMounted) return;
        if (res.success && res.data && res.data.length > 0) {
          setWardList(res.data);
          setSelectedWardId(res.data[0].id);
        } else {
          setWardList([]);
          setError('No linked student profiles found for this account.');
          setWardLoading(false);
        }
      })
      .catch((err) => {
        if (isMounted) {
          setError(err.message || 'Failed to resolve linked student profile.');
          setWardLoading(false);
        }
      });

    return () => {
      isMounted = false;
    };
  }, [isWardOrStudent, schoolId]);

  // Fetch summary and records for selected ward
  useEffect(() => {
    if (!isWardOrStudent || !selectedWardId || !schoolId || !academicYearId || !termId) return;

    let isMounted = true;
    setWardLoading(true);
    setError(null);

    const summaryParams = new URLSearchParams({
      schoolId,
      academicYearId,
      termId,
    });

    const historyParams = new URLSearchParams({
      schoolId,
      academicYearId,
      termId,
    });

    Promise.all([
      apiFetch<any>(`/api/v1/attendance/summary/student/${selectedWardId}?${summaryParams.toString()}`),
      apiFetch<any>(`/api/v1/attendance/students/${selectedWardId}?${historyParams.toString()}`),
    ])
      .then(([summaryRes, historyRes]) => {
        if (!isMounted) return;
        if (summaryRes.success) {
          setWardSummary(summaryRes.data);
        }
        if (historyRes.success) {
          const records = historyRes.data?.records || [];
          setWardSessions(
            records.map((r: any) => ({
              id: r.id,
              date: r.date,
              status: r.status,
              excuseReason: r.excuseReason,
              notes: r.notes,
              sessionTime: r.sessionTime,
              classArm: r.register?.classArm?.name,
              className: r.register?.class?.name,
            }))
          );
        }
        setWardLoading(false);
      })
      .catch((err) => {
        if (isMounted) {
          setError(err.message || 'Failed to load ward attendance record.');
          setWardLoading(false);
        }
      });

    return () => {
      isMounted = false;
    };
  }, [isWardOrStudent, selectedWardId, schoolId, academicYearId, termId]);

  // Fetch cohort summary (Staff/Admin only)
  useEffect(() => {
    if (isWardOrStudent) return;
    if (!schoolId || !academicYearId || !termId || !classId) return;

    let isMounted = true;
    setLoading(true);
    setError(null);

    const params = new URLSearchParams({
      schoolId,
      academicYearId,
      termId,
      classId,
    });
    if (classArmId) {
      params.append('classArmId', classArmId);
    }

    apiFetch<any>(`/api/v1/attendance/summary/cohort?${params.toString()}`)
      .then((res) => {
        if (!res.success) {
          throw new Error(res.message || 'Failed to fetch cohort analytics');
        }
        if (isMounted) {
          setCohortData(res.data);
          setLoading(false);
        }
      })
      .catch((err: any) => {
        if (isMounted) {
          setError(err.message || 'Error loading attendance analytics');
          setLoading(false);
        }
      });

    return () => {
      isMounted = false;
    };
  }, [schoolId, academicYearId, termId, classId, classArmId]);

  // Fetch school-wide summary when switching to school tab (admins only)
  useEffect(() => {
    if (activeTab !== 'school' || !isAdmin || !schoolId || !academicYearId || !termId) return;

    let isMounted = true;
    setSchoolLoading(true);

    const params = new URLSearchParams({
      schoolId,
      academicYearId,
      termId,
    });

    apiFetch<any>(`/api/v1/attendance/summary/school?${params.toString()}`)
      .then((res) => {
        if (!res.success) {
          throw new Error(res.message || 'Failed to fetch school summary');
        }
        if (isMounted) {
          setSchoolData(res.data);
          setSchoolLoading(false);
        }
      })
      .catch((err: any) => {
        if (isMounted) {
          setError(err.message || 'Error loading school attendance summary');
          setSchoolLoading(false);
        }
      });

    return () => {
      isMounted = false;
    };
  }, [activeTab, isAdmin, schoolId, academicYearId, termId]);

  // Fetch student detailed history when selected
  useEffect(() => {
    if (!selectedStudentId || !schoolId || !academicYearId || !termId) {
      setStudentDetail(null);
      return;
    }

    let isMounted = true;
    setDetailLoading(true);

    const params = new URLSearchParams({
      schoolId,
      academicYearId,
      termId,
    });

    apiFetch<StudentHistoryDetail>(`/api/v1/attendance/students/${selectedStudentId}?${params.toString()}`)
      .then((res) => {
        if (!res.success) {
          throw new Error(res.message || 'Failed to fetch student history');
        }
        if (isMounted) {
          setStudentDetail(res.data || null);
          setDetailLoading(false);
        }
      })
      .catch((err: any) => {
        if (isMounted) {
          setDetailLoading(false);
        }
      });

    return () => {
      isMounted = false;
    };
  }, [selectedStudentId, schoolId, academicYearId, termId]);

  const policyDescription = (policy: ExcusedAbsencePolicy) => {
    switch (policy) {
      case 'EXCLUDE_FROM_DENOMINATOR':
        return 'Excused absences are excluded from total evaluated sessions (Present / (Total − Excused)).';
      case 'COUNT_AS_PRESENT':
        return 'Excused absences are credited towards attendance ((Present + Excused) / Total).';
      case 'COUNT_AS_ABSENT':
        return 'Excused absences are penalized as absences (Present / Total).';
      default:
        return 'Standard policy calculation.';
    }
  };

  const filteredStudents = (cohortData?.studentBreakdown || []).filter((s: any) => {
    const q = searchTerm.toLowerCase();
    const fullName = `${s.firstName} ${s.lastName}`.toLowerCase();
    const num = (s.studentNumber || '').toLowerCase();
    return fullName.includes(q) || num.includes(q);
  });

  const sortedStudents = [...filteredStudents].sort((a: any, b: any) => {
    if (sortBy === 'rate') {
      const rateA = a.attendanceRate ?? -1;
      const rateB = b.attendanceRate ?? -1;
      return rateB - rateA;
    }
    if (sortBy === 'absent') {
      return (b.rawCounts?.absent || 0) - (a.rawCounts?.absent || 0);
    }
    return `${a.lastName} ${a.firstName}`.localeCompare(`${b.lastName} ${b.firstName}`);
  });

  const getRateBadge = (rate: number | null) => {
    if (rate === null) {
      return (
        <span
          style={{
            padding: '4px 8px',
            fontSize: '11px',
            fontWeight: 700,
            borderRadius: '4px',
            backgroundColor: '#374151',
            color: '#9CA3AF',
          }}
        >
          N/A — Not Recorded
        </span>
      );
    }
    if (rate >= 90) {
      return (
        <span
          style={{
            padding: '4px 10px',
            fontSize: '12px',
            fontWeight: 800,
            borderRadius: '6px',
            backgroundColor: 'rgba(16, 185, 129, 0.2)',
            color: '#34D399',
            border: '1px solid rgba(16, 185, 129, 0.4)',
          }}
        >
          {rate.toFixed(1)}%
        </span>
      );
    }
    if (rate >= 75) {
      return (
        <span
          style={{
            padding: '4px 10px',
            fontSize: '12px',
            fontWeight: 800,
            borderRadius: '6px',
            backgroundColor: 'rgba(245, 158, 11, 0.2)',
            color: '#FBBF24',
            border: '1px solid rgba(245, 158, 11, 0.4)',
          }}
        >
          {rate.toFixed(1)}%
        </span>
      );
    }
    return (
      <span
        style={{
          padding: '4px 10px',
          fontSize: '12px',
          fontWeight: 800,
          borderRadius: '6px',
          backgroundColor: 'rgba(239, 68, 68, 0.2)',
          color: '#F87171',
          border: '1px solid rgba(239, 68, 68, 0.4)',
        }}
      >
        {rate.toFixed(1)}%
      </span>
    );
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {/* Top Header / View Switcher */}
      {isWardOrStudent ? (
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            borderBottom: '1px solid #233554',
            paddingBottom: '12px',
          }}
        >
          <div style={{ fontSize: '16px', fontWeight: 700, color: '#F8FAFC' }}>
            {userRole === 'GUARDIAN' ? 'Ward Attendance Record' : 'My Attendance Record'}
          </div>
          {wardSummary?.policyApplied && (
            <div
              style={{
                fontSize: '12px',
                color: '#94A3B8',
                backgroundColor: '#1E293B',
                padding: '6px 12px',
                borderRadius: '6px',
                border: '1px solid #334155',
              }}
            >
              Active Policy: <strong style={{ color: '#F1F5F9' }}>{wardSummary.policyApplied}</strong>
            </div>
          )}
        </div>
      ) : (
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            borderBottom: '1px solid #233554',
            paddingBottom: '12px',
          }}
        >
          <div style={{ display: 'flex', gap: '8px' }}>
            <button
              onClick={() => setActiveTab('cohort')}
              style={{
                padding: '8px 16px',
                fontSize: '13px',
                fontWeight: 700,
                borderRadius: '6px',
                border: activeTab === 'cohort' ? '1px solid #3B82F6' : '1px solid #374151',
                backgroundColor: activeTab === 'cohort' ? 'rgba(59, 130, 246, 0.2)' : 'transparent',
                color: activeTab === 'cohort' ? '#60A5FA' : '#9CA3AF',
                cursor: 'pointer',
              }}
            >
              Class / Cohort Analytics
            </button>
            {isAdmin && (
              <button
                onClick={() => setActiveTab('school')}
                style={{
                  padding: '8px 16px',
                  fontSize: '13px',
                  fontWeight: 700,
                  borderRadius: '6px',
                  border: activeTab === 'school' ? '1px solid #3B82F6' : '1px solid #374151',
                  backgroundColor: activeTab === 'school' ? 'rgba(59, 130, 246, 0.2)' : 'transparent',
                  color: activeTab === 'school' ? '#60A5FA' : '#9CA3AF',
                  cursor: 'pointer',
                }}
              >
                School-Wide Overview
              </button>
            )}
          </div>

          {/* Policy Info Card / Action */}
          {cohortData?.policy && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
              <div
                style={{
                  fontSize: '12px',
                  color: '#94A3B8',
                  backgroundColor: '#1E293B',
                  padding: '6px 12px',
                  borderRadius: '6px',
                  border: '1px solid #334155',
                }}
              >
                Active Policy: <strong style={{ color: '#F1F5F9' }}>{cohortData.policy}</strong>
              </div>
              {isAdmin && onOpenPolicyModal && (
                <button
                  onClick={onOpenPolicyModal}
                  style={{
                    padding: '6px 12px',
                    fontSize: '12px',
                    fontWeight: 600,
                    borderRadius: '6px',
                    border: '1px solid #475569',
                    backgroundColor: '#334155',
                    color: '#F8FAFC',
                    cursor: 'pointer',
                  }}
                >
                  Change Policy
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {!isWardOrStudent && loading && (
        <div style={{ padding: '40px', textAlign: 'center', color: '#94A3B8' }}>
          Loading attendance metrics...
        </div>
      )}

      {error && (
        <div
          style={{
            padding: '16px',
            backgroundColor: 'rgba(239, 68, 68, 0.1)',
            border: '1px solid #EF4444',
            borderRadius: '8px',
            color: '#FCA5A5',
          }}
        >
          {error}
        </div>
      )}

      {/* WARD / PERSONAL VIEW FOR GUARDIAN & STUDENT */}
      {isWardOrStudent && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          {/* Ward selector if multiple wards */}
          {wardList.length > 1 && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
              <span style={{ fontSize: '13px', color: '#94A3B8' }}>Select Ward:</span>
              <select
                value={selectedWardId}
                onChange={(e) => setSelectedWardId(e.target.value)}
                style={{
                  padding: '8px 12px',
                  backgroundColor: '#0F172A',
                  border: '1px solid #334155',
                  borderRadius: '6px',
                  color: '#F8FAFC',
                  fontSize: '13px',
                }}
              >
                {wardList.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.firstName} {w.lastName} ({w.studentNumber})
                  </option>
                ))}
              </select>
            </div>
          )}

          {wardLoading && (
            <div style={{ padding: '40px', textAlign: 'center', color: '#94A3B8' }}>
              Loading attendance record...
            </div>
          )}

          {!wardLoading && wardSummary && (
            <>
              {/* Student Header Card */}
              {(() => {
                const currentWard = wardList.find((w) => w.id === selectedWardId) || wardList[0];
                return currentWard ? (
                  <div
                    style={{
                      padding: '16px 20px',
                      backgroundColor: '#1E293B',
                      borderRadius: '8px',
                      border: '1px solid #334155',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                    }}
                  >
                    <div>
                      <h3 style={{ margin: 0, fontSize: '18px', fontWeight: 700, color: '#F8FAFC' }}>
                        {currentWard.firstName} {currentWard.lastName}
                      </h3>
                      <div style={{ fontSize: '13px', color: '#94A3B8', marginTop: '4px' }}>
                        Student ID: <strong>{currentWard.studentNumber}</strong> &bull; Class:{' '}
                        <strong>
                          {currentWard.className || 'Senior Secondary 1'}
                          {currentWard.classArmName ? ` — ${currentWard.classArmName}` : ''}
                        </strong>
                      </div>
                    </div>
                    <div>
                      {getRateBadge(wardSummary.attendancePercentage)}
                    </div>
                  </div>
                ) : null;
              })()}

              {/* KPI Metric Cards */}
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
                  gap: '16px',
                }}
              >
                {/* Attendance Rate */}
                <div
                  style={{
                    backgroundColor: '#1E293B',
                    borderRadius: '8px',
                    border: '1px solid #334155',
                    padding: '16px',
                  }}
                >
                  <div style={{ fontSize: '11px', color: '#94A3B8', textTransform: 'uppercase', fontWeight: 700 }}>
                    Attendance Rate
                  </div>
                  <div style={{ fontSize: '28px', fontWeight: 800, marginTop: '8px', color: '#34D399' }}>
                    {wardSummary.attendancePercentage !== null
                      ? `${wardSummary.attendancePercentage.toFixed(1)}%`
                      : 'N/A'}
                  </div>
                  <div style={{ fontSize: '12px', color: '#64748B', marginTop: '4px' }}>
                    {wardSummary.display || `${wardSummary.daysPresent || 0} / ${wardSummary.totalEvaluatedSessions || 0} Sessions`}
                  </div>
                </div>

                {/* Total Evaluated Sessions */}
                <div
                  style={{
                    backgroundColor: '#1E293B',
                    borderRadius: '8px',
                    border: '1px solid #334155',
                    padding: '16px',
                  }}
                >
                  <div style={{ fontSize: '11px', color: '#94A3B8', textTransform: 'uppercase', fontWeight: 700 }}>
                    Evaluated Sessions
                  </div>
                  <div style={{ fontSize: '28px', fontWeight: 800, marginTop: '8px', color: '#F8FAFC' }}>
                    {wardSummary.totalEvaluatedSessions || 0}
                  </div>
                  <div style={{ fontSize: '12px', color: '#64748B', marginTop: '4px' }}>
                    {wardSummary.totalRecordedDays || 0} total recorded days
                  </div>
                </div>

                {/* Present & Late */}
                <div
                  style={{
                    backgroundColor: '#1E293B',
                    borderRadius: '8px',
                    border: '1px solid #334155',
                    padding: '16px',
                  }}
                >
                  <div style={{ fontSize: '11px', color: '#94A3B8', textTransform: 'uppercase', fontWeight: 700 }}>
                    Attended Sessions
                  </div>
                  <div style={{ fontSize: '28px', fontWeight: 800, marginTop: '8px', color: '#38BDF8' }}>
                    {(wardSummary.daysPresent || 0) + (wardSummary.daysLate || 0)}
                  </div>
                  <div style={{ fontSize: '12px', color: '#64748B', marginTop: '4px' }}>
                    {wardSummary.daysPresent || 0} Present &bull; {wardSummary.daysLate || 0} Late
                  </div>
                </div>

                {/* Absences & Excuses */}
                <div
                  style={{
                    backgroundColor: '#1E293B',
                    borderRadius: '8px',
                    border: '1px solid #334155',
                    padding: '16px',
                  }}
                >
                  <div style={{ fontSize: '11px', color: '#94A3B8', textTransform: 'uppercase', fontWeight: 700 }}>
                    Absences & Excuses
                  </div>
                  <div style={{ fontSize: '28px', fontWeight: 800, marginTop: '8px', color: '#F87171' }}>
                    {wardSummary.daysAbsent || 0}
                  </div>
                  <div style={{ fontSize: '12px', color: '#64748B', marginTop: '4px' }}>
                    {wardSummary.daysAbsent || 0} Unexcused &bull; {wardSummary.daysExcused || 0} Excused
                  </div>
                </div>
              </div>

              {/* Policy Explanation Banner */}
              <div
                style={{
                  padding: '12px 16px',
                  backgroundColor: '#0F172A',
                  border: '1px solid #1E293B',
                  borderRadius: '6px',
                  fontSize: '12px',
                  color: '#94A3B8',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                }}
              >
                <span style={{ color: '#38BDF8', fontWeight: 700 }}>Calculation Basis:</span>
                <span>{wardSummary.calculationBasis || policyDescription(wardSummary.policyApplied)}</span>
              </div>

              {/* Session History Table */}
              <div
                style={{
                  border: '1px solid #233554',
                  borderRadius: '8px',
                  overflow: 'hidden',
                  backgroundColor: '#0A192F',
                }}
              >
                <div
                  style={{
                    padding: '12px 16px',
                    borderBottom: '1px solid #1E293B',
                    fontWeight: 700,
                    fontSize: '14px',
                    color: '#F8FAFC',
                  }}
                >
                  Session Attendance History
                </div>
                <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
                  <thead>
                    <tr style={{ borderBottom: '1px solid #1E293B', color: '#94A3B8', fontSize: '11px', textTransform: 'uppercase' }}>
                      <th style={{ padding: '12px 16px' }}>Date</th>
                      <th style={{ padding: '12px 16px' }}>Class / Arm</th>
                      <th style={{ padding: '12px 16px' }}>Status</th>
                      <th style={{ padding: '12px 16px' }}>Excuse / Notes</th>
                    </tr>
                  </thead>
                  <tbody>
                    {wardSessions.length === 0 ? (
                      <tr>
                        <td colSpan={4} style={{ padding: '32px', textAlign: 'center', color: '#64748B' }}>
                          No attendance sessions recorded yet for this term.
                        </td>
                      </tr>
                    ) : (
                      wardSessions.map((session) => {
                        const statusColors: Record<string, { bg: string; text: string; border: string }> = {
                          PRESENT: { bg: 'rgba(16, 185, 129, 0.15)', text: '#34D399', border: 'rgba(16, 185, 129, 0.4)' },
                          LATE: { bg: 'rgba(245, 158, 11, 0.15)', text: '#FBBF24', border: 'rgba(245, 158, 11, 0.4)' },
                          ABSENT: { bg: 'rgba(239, 68, 68, 0.15)', text: '#F87171', border: 'rgba(239, 68, 68, 0.4)' },
                          EXCUSED: { bg: 'rgba(56, 189, 248, 0.15)', text: '#38BDF8', border: 'rgba(56, 189, 248, 0.4)' },
                        };
                        const c = statusColors[session.status] || { bg: '#334155', text: '#94A3B8', border: '#475569' };
                        return (
                          <tr key={session.id} style={{ borderBottom: '1px solid #1E293B', fontSize: '13px' }}>
                            <td style={{ padding: '12px 16px', color: '#F8FAFC', fontWeight: 600 }}>
                              {new Date(session.date).toLocaleDateString(undefined, {
                                weekday: 'short',
                                year: 'numeric',
                                month: 'short',
                                day: 'numeric',
                              })}
                            </td>
                            <td style={{ padding: '12px 16px', color: '#94A3B8' }}>
                              {session.className || 'Senior Secondary 1'}
                              {session.classArm ? ` — ${session.classArm}` : ''}
                            </td>
                            <td style={{ padding: '12px 16px' }}>
                              <span
                                style={{
                                  padding: '4px 8px',
                                  borderRadius: '4px',
                                  fontSize: '11px',
                                  fontWeight: 700,
                                  backgroundColor: c.bg,
                                  color: c.text,
                                  border: `1px solid ${c.border}`,
                                }}
                              >
                                {session.status}
                              </span>
                            </td>
                            <td style={{ padding: '12px 16px', color: '#94A3B8' }}>
                              {session.excuseReason || session.notes || '—'}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}

      {/* COHORT TAB CONTENT */}
      {!isWardOrStudent && !loading && !error && activeTab === 'cohort' && cohortData && (
        <>
          {/* Cohort Overview KPI Cards */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
              gap: '16px',
            }}
          >
            {/* Overall Cohort Rate */}
            <div
              style={{
                backgroundColor: '#1E293B',
                borderRadius: '8px',
                border: '1px solid #334155',
                padding: '16px',
              }}
            >
              <div style={{ fontSize: '11px', color: '#94A3B8', textTransform: 'uppercase', fontWeight: 700 }}>
                Cohort Attendance Rate
              </div>
              <div style={{ fontSize: '28px', fontWeight: 800, marginTop: '8px', color: '#F8FAFC' }}>
                {cohortData.cohortSummary?.cohortAttendanceRate !== null
                  ? `${cohortData.cohortSummary.cohortAttendanceRate.toFixed(1)}%`
                  : 'N/A'}
              </div>
              <div style={{ fontSize: '12px', color: '#64748B', marginTop: '4px' }}>
                {cohortData.cohortSummary?.totalFinalizedRegisters || 0} finalized sessions
              </div>
            </div>

            {/* Total Students */}
            <div
              style={{
                backgroundColor: '#1E293B',
                borderRadius: '8px',
                border: '1px solid #334155',
                padding: '16px',
              }}
            >
              <div style={{ fontSize: '11px', color: '#94A3B8', textTransform: 'uppercase', fontWeight: 700 }}>
                Eligible Students
              </div>
              <div style={{ fontSize: '28px', fontWeight: 800, marginTop: '8px', color: '#F8FAFC' }}>
                {cohortData.cohortSummary?.totalEligibleStudents || 0}
              </div>
              <div style={{ fontSize: '12px', color: '#64748B', marginTop: '4px' }}>
                Active enrollments in cohort
              </div>
            </div>

            {/* Present & Late Totals */}
            <div
              style={{
                backgroundColor: '#1E293B',
                borderRadius: '8px',
                border: '1px solid #334155',
                padding: '16px',
              }}
            >
              <div style={{ fontSize: '11px', color: '#94A3B8', textTransform: 'uppercase', fontWeight: 700 }}>
                Attended Sessions
              </div>
              <div style={{ fontSize: '28px', fontWeight: 800, marginTop: '8px', color: '#34D399' }}>
                {(cohortData.cohortSummary?.rawCounts?.present || 0) +
                  (cohortData.cohortSummary?.rawCounts?.late || 0)}
              </div>
              <div style={{ fontSize: '12px', color: '#64748B', marginTop: '4px' }}>
                {cohortData.cohortSummary?.rawCounts?.present || 0} Present +{' '}
                {cohortData.cohortSummary?.rawCounts?.late || 0} Late
              </div>
            </div>

            {/* Absent & Excused Totals */}
            <div
              style={{
                backgroundColor: '#1E293B',
                borderRadius: '8px',
                border: '1px solid #334155',
                padding: '16px',
              }}
            >
              <div style={{ fontSize: '11px', color: '#94A3B8', textTransform: 'uppercase', fontWeight: 700 }}>
                Absences & Excuses
              </div>
              <div style={{ fontSize: '28px', fontWeight: 800, marginTop: '8px', color: '#F87171' }}>
                {cohortData.cohortSummary?.rawCounts?.absent || 0}
              </div>
              <div style={{ fontSize: '12px', color: '#64748B', marginTop: '4px' }}>
                {cohortData.cohortSummary?.rawCounts?.absent || 0} Unexcused +{' '}
                {cohortData.cohortSummary?.rawCounts?.excused || 0} Excused
              </div>
            </div>
          </div>

          {/* Policy Explanation Banner */}
          <div
            style={{
              padding: '12px 16px',
              backgroundColor: '#0F172A',
              border: '1px solid #1E293B',
              borderRadius: '6px',
              fontSize: '12px',
              color: '#94A3B8',
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
            }}
          >
            <span style={{ color: '#38BDF8', fontWeight: 700 }}>Calculation Basis:</span>
            <span>{policyDescription(cohortData.policy)}</span>
          </div>

          {/* Student Breakdown Table Controls */}
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: '12px',
              flexWrap: 'wrap',
            }}
          >
            <input
              type="text"
              placeholder="Search by student name or ID..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              style={{
                padding: '8px 12px',
                backgroundColor: '#0F172A',
                border: '1px solid #334155',
                borderRadius: '6px',
                color: '#F8FAFC',
                fontSize: '13px',
                minWidth: '260px',
              }}
            />

            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span style={{ fontSize: '12px', color: '#94A3B8' }}>Sort by:</span>
              <select
                value={sortBy}
                onChange={(e: any) => setSortBy(e.target.value)}
                style={{
                  padding: '6px 12px',
                  backgroundColor: '#0F172A',
                  border: '1px solid #334155',
                  borderRadius: '6px',
                  color: '#F8FAFC',
                  fontSize: '13px',
                }}
              >
                <option value="name">Student Name (A-Z)</option>
                <option value="rate">Attendance Rate (High to Low)</option>
                <option value="absent">Absences (High to Low)</option>
              </select>
            </div>
          </div>

          {/* Student Breakdown Table */}
          <div
            style={{
              border: '1px solid #233554',
              borderRadius: '8px',
              overflow: 'hidden',
              backgroundColor: '#0A192F',
            }}
          >
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
              <thead>
                <tr style={{ backgroundColor: '#1E293B', borderBottom: '1px solid #334155' }}>
                  <th style={{ padding: '12px 16px', fontSize: '12px', color: '#94A3B8', fontWeight: 700 }}>
                    STUDENT
                  </th>
                  <th style={{ padding: '12px 16px', fontSize: '12px', color: '#94A3B8', fontWeight: 700 }}>
                    RATE
                  </th>
                  <th style={{ padding: '12px 16px', fontSize: '12px', color: '#94A3B8', fontWeight: 700 }}>
                    PRESENT
                  </th>
                  <th style={{ padding: '12px 16px', fontSize: '12px', color: '#94A3B8', fontWeight: 700 }}>
                    LATE
                  </th>
                  <th style={{ padding: '12px 16px', fontSize: '12px', color: '#94A3B8', fontWeight: 700 }}>
                    ABSENT
                  </th>
                  <th style={{ padding: '12px 16px', fontSize: '12px', color: '#94A3B8', fontWeight: 700 }}>
                    EXCUSED
                  </th>
                  <th style={{ padding: '12px 16px', fontSize: '12px', color: '#94A3B8', fontWeight: 700 }}>
                    EVALUATED
                  </th>
                  <th style={{ padding: '12px 16px', fontSize: '12px', color: '#94A3B8', fontWeight: 700 }}>
                    ACTIONS
                  </th>
                </tr>
              </thead>
              <tbody>
                {sortedStudents.length === 0 ? (
                  <tr>
                    <td colSpan={8} style={{ padding: '32px', textAlign: 'center', color: '#64748B' }}>
                      No students found matching your criteria.
                    </td>
                  </tr>
                ) : (
                  sortedStudents.map((st: any) => (
                    <tr
                      key={st.studentId}
                      style={{
                        borderBottom: '1px solid #1E293B',
                        transition: 'background-color 0.15s ease',
                      }}
                    >
                      <td style={{ padding: '12px 16px' }}>
                        <div style={{ fontWeight: 600, color: '#F8FAFC' }}>
                          {st.lastName}, {st.firstName}
                        </div>
                        <div style={{ fontSize: '11px', color: '#64748B' }}>
                          {st.studentNumber || 'No ID'} &bull; {st.gender || 'N/A'}
                        </div>
                      </td>
                      <td style={{ padding: '12px 16px' }}>{getRateBadge(st.attendanceRate)}</td>
                      <td style={{ padding: '12px 16px', color: '#34D399', fontWeight: 600 }}>
                        {st.rawCounts?.present || 0}
                      </td>
                      <td style={{ padding: '12px 16px', color: '#FBBF24', fontWeight: 600 }}>
                        {st.rawCounts?.late || 0}
                      </td>
                      <td style={{ padding: '12px 16px', color: '#F87171', fontWeight: 600 }}>
                        {st.rawCounts?.absent || 0}
                      </td>
                      <td style={{ padding: '12px 16px', color: '#60A5FA', fontWeight: 600 }}>
                        {st.rawCounts?.excused || 0}
                      </td>
                      <td style={{ padding: '12px 16px', color: '#94A3B8', fontSize: '13px' }}>
                        {st.rawCounts?.totalEvaluatedSessions || 0} /{' '}
                        {st.rawCounts?.totalEligibleRegisters || 0}
                      </td>
                      <td style={{ padding: '12px 16px' }}>
                        <button
                          onClick={() => setSelectedStudentId(st.studentId)}
                          style={{
                            padding: '4px 10px',
                            fontSize: '11px',
                            fontWeight: 600,
                            borderRadius: '4px',
                            border: '1px solid #3B82F6',
                            backgroundColor: 'rgba(59, 130, 246, 0.15)',
                            color: '#60A5FA',
                            cursor: 'pointer',
                          }}
                        >
                          View History
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </>
      )}

      {/* SCHOOL TAB CONTENT (Admin Only) */}
      {!isWardOrStudent && !loading && !error && activeTab === 'school' && isAdmin && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          {schoolLoading ? (
            <div style={{ padding: '40px', textAlign: 'center', color: '#94A3B8' }}>
              Loading school-wide attendance summary...
            </div>
          ) : schoolData ? (
            <>
              {/* School KPI Summary */}
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                  gap: '16px',
                }}
              >
                <div
                  style={{
                    backgroundColor: '#1E293B',
                    borderRadius: '8px',
                    border: '1px solid #334155',
                    padding: '16px',
                  }}
                >
                  <div style={{ fontSize: '11px', color: '#94A3B8', textTransform: 'uppercase', fontWeight: 700 }}>
                    School Attendance Rate
                  </div>
                  <div style={{ fontSize: '32px', fontWeight: 800, marginTop: '8px', color: '#38BDF8' }}>
                    {schoolData.schoolAttendanceRate !== null
                      ? `${schoolData.schoolAttendanceRate.toFixed(1)}%`
                      : 'N/A'}
                  </div>
                  <div style={{ fontSize: '12px', color: '#64748B', marginTop: '4px' }}>
                    Term aggregate across all classes
                  </div>
                </div>

                <div
                  style={{
                    backgroundColor: '#1E293B',
                    borderRadius: '8px',
                    border: '1px solid #334155',
                    padding: '16px',
                  }}
                >
                  <div style={{ fontSize: '11px', color: '#94A3B8', textTransform: 'uppercase', fontWeight: 700 }}>
                    Total Finalized Registers
                  </div>
                  <div style={{ fontSize: '32px', fontWeight: 800, marginTop: '8px', color: '#F8FAFC' }}>
                    {schoolData.totalFinalizedRegisters || 0}
                  </div>
                  <div style={{ fontSize: '12px', color: '#64748B', marginTop: '4px' }}>
                    Finalized roll-calls recorded
                  </div>
                </div>

                <div
                  style={{
                    backgroundColor: '#1E293B',
                    borderRadius: '8px',
                    border: '1px solid #334155',
                    padding: '16px',
                  }}
                >
                  <div style={{ fontSize: '11px', color: '#94A3B8', textTransform: 'uppercase', fontWeight: 700 }}>
                    Total Enrolled Students
                  </div>
                  <div style={{ fontSize: '32px', fontWeight: 800, marginTop: '8px', color: '#F8FAFC' }}>
                    {schoolData.totalEnrolledStudents || 0}
                  </div>
                  <div style={{ fontSize: '12px', color: '#64748B', marginTop: '4px' }}>
                    Active students evaluated
                  </div>
                </div>
              </div>

              {/* Class by Class Breakdown */}
              <div
                style={{
                  border: '1px solid #233554',
                  borderRadius: '8px',
                  overflow: 'hidden',
                  backgroundColor: '#0A192F',
                }}
              >
                <div
                  style={{
                    padding: '14px 16px',
                    backgroundColor: '#1E293B',
                    borderBottom: '1px solid #334155',
                    fontWeight: 700,
                    color: '#F8FAFC',
                    fontSize: '14px',
                  }}
                >
                  Class / Arm Attendance Comparison
                </div>
                <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
                  <thead>
                    <tr style={{ backgroundColor: '#0F172A', borderBottom: '1px solid #1E293B' }}>
                      <th style={{ padding: '12px 16px', fontSize: '12px', color: '#94A3B8', fontWeight: 700 }}>
                        CLASS & ARM
                      </th>
                      <th style={{ padding: '12px 16px', fontSize: '12px', color: '#94A3B8', fontWeight: 700 }}>
                        ENROLLED STUDENTS
                      </th>
                      <th style={{ padding: '12px 16px', fontSize: '12px', color: '#94A3B8', fontWeight: 700 }}>
                        FINALIZED REGISTERS
                      </th>
                      <th style={{ padding: '12px 16px', fontSize: '12px', color: '#94A3B8', fontWeight: 700 }}>
                        ATTENDANCE RATE
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {(schoolData.classSummaries || []).length === 0 ? (
                      <tr>
                        <td colSpan={4} style={{ padding: '32px', textAlign: 'center', color: '#64748B' }}>
                          No class summaries available.
                        </td>
                      </tr>
                    ) : (
                      schoolData.classSummaries.map((cls: any, idx: number) => (
                        <tr
                          key={`${cls.classId}-${cls.classArmId || 'none'}-${idx}`}
                          style={{
                            borderBottom: '1px solid #1E293B',
                          }}
                        >
                          <td style={{ padding: '12px 16px', fontWeight: 600, color: '#F8FAFC' }}>
                            {cls.className} {cls.armName ? `— ${cls.armName}` : ''}
                          </td>
                          <td style={{ padding: '12px 16px', color: '#94A3B8' }}>
                            {cls.totalEligibleStudents}
                          </td>
                          <td style={{ padding: '12px 16px', color: '#94A3B8' }}>
                            {cls.totalFinalizedRegisters}
                          </td>
                          <td style={{ padding: '12px 16px' }}>{getRateBadge(cls.attendanceRate)}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </>
          ) : (
            <div style={{ padding: '40px', textAlign: 'center', color: '#94A3B8' }}>
              No school summary data returned.
            </div>
          )}
        </div>
      )}

      {/* STUDENT HISTORY MODAL / DRAWER */}
      {selectedStudentId && (
        <div
          role="dialog"
          aria-modal="true"
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 1000,
            backgroundColor: 'rgba(0, 0, 0, 0.75)',
            backdropFilter: 'blur(4px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '20px',
          }}
          onClick={() => setSelectedStudentId(null)}
        >
          <div
            style={{
              backgroundColor: '#0A192F',
              borderRadius: '12px',
              border: '1px solid #233554',
              width: '100%',
              maxWidth: '680px',
              maxHeight: '90vh',
              overflowY: 'auto',
              boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.5), 0 8px 10px -6px rgba(0, 0, 0, 0.5)',
              display: 'flex',
              flexDirection: 'column',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div
              style={{
                padding: '20px 24px',
                borderBottom: '1px solid #233554',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
              }}
            >
              <div>
                <h3 style={{ margin: 0, fontSize: '18px', fontWeight: 700, color: '#F8FAFC' }}>
                  Student Attendance History
                </h3>
                {studentDetail && (
                  <p style={{ margin: '4px 0 0', fontSize: '13px', color: '#94A3B8' }}>
                    {studentDetail.lastName}, {studentDetail.firstName} ({studentDetail.studentNumber || 'No ID'})
                  </p>
                )}
              </div>
              <button
                onClick={() => setSelectedStudentId(null)}
                style={{
                  background: 'none',
                  border: 'none',
                  color: '#94A3B8',
                  fontSize: '20px',
                  cursor: 'pointer',
                  padding: '4px',
                }}
              >
                &times;
              </button>
            </div>

            {/* Content */}
            <div style={{ padding: '24px', display: 'flex', flexDirection: 'column', gap: '20px' }}>
              {detailLoading ? (
                <div style={{ textAlign: 'center', padding: '32px', color: '#94A3B8' }}>
                  Loading student history...
                </div>
              ) : studentDetail ? (
                <>
                  {/* Summary Badges */}
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(4, 1fr)',
                      gap: '12px',
                      backgroundColor: '#1E293B',
                      padding: '16px',
                      borderRadius: '8px',
                      border: '1px solid #334155',
                    }}
                  >
                    <div>
                      <div style={{ fontSize: '11px', color: '#94A3B8' }}>ATTENDANCE RATE</div>
                      <div style={{ fontSize: '20px', fontWeight: 800, marginTop: '4px', color: '#38BDF8' }}>
                        {studentDetail.summary?.attendanceRate !== null
                          ? `${studentDetail.summary.attendanceRate.toFixed(1)}%`
                          : 'N/A'}
                      </div>
                    </div>
                    <div>
                      <div style={{ fontSize: '11px', color: '#94A3B8' }}>PRESENT / LATE</div>
                      <div style={{ fontSize: '20px', fontWeight: 800, marginTop: '4px', color: '#34D399' }}>
                        {(studentDetail.summary?.rawCounts?.present || 0) +
                          (studentDetail.summary?.rawCounts?.late || 0)}
                      </div>
                    </div>
                    <div>
                      <div style={{ fontSize: '11px', color: '#94A3B8' }}>ABSENT</div>
                      <div style={{ fontSize: '20px', fontWeight: 800, marginTop: '4px', color: '#F87171' }}>
                        {studentDetail.summary?.rawCounts?.absent || 0}
                      </div>
                    </div>
                    <div>
                      <div style={{ fontSize: '11px', color: '#94A3B8' }}>EXCUSED</div>
                      <div style={{ fontSize: '20px', fontWeight: 800, marginTop: '4px', color: '#60A5FA' }}>
                        {studentDetail.summary?.rawCounts?.excused || 0}
                      </div>
                    </div>
                  </div>

                  {/* Formula explanation */}
                  {studentDetail.summary?.calculationBasis && (
                    <div
                      style={{
                        padding: '10px 14px',
                        backgroundColor: '#0F172A',
                        borderRadius: '6px',
                        fontSize: '12px',
                        color: '#94A3B8',
                        border: '1px solid #1E293B',
                      }}
                    >
                      <strong>Formula:</strong> {studentDetail.summary.calculationBasis.formulaUsed}
                    </div>
                  )}

                  {/* Sessions List */}
                  <div>
                    <h4 style={{ margin: '0 0 12px', fontSize: '14px', fontWeight: 700, color: '#F8FAFC' }}>
                      Session Breakdown ({studentDetail.sessions?.length || 0})
                    </h4>
                    {(!studentDetail.sessions || studentDetail.sessions.length === 0) ? (
                      <div style={{ textAlign: 'center', padding: '24px', color: '#64748B' }}>
                        No finalized attendance sessions recorded yet.
                      </div>
                    ) : (
                      <div
                        style={{
                          border: '1px solid #233554',
                          borderRadius: '8px',
                          overflow: 'hidden',
                        }}
                      >
                        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
                          <thead>
                            <tr style={{ backgroundColor: '#1E293B', borderBottom: '1px solid #334155' }}>
                              <th style={{ padding: '10px 14px', color: '#94A3B8', textAlign: 'left' }}>
                                DATE
                              </th>
                              <th style={{ padding: '10px 14px', color: '#94A3B8', textAlign: 'left' }}>
                                STATUS
                              </th>
                              <th style={{ padding: '10px 14px', color: '#94A3B8', textAlign: 'left' }}>
                                REASON / NOTES
                              </th>
                            </tr>
                          </thead>
                          <tbody>
                            {studentDetail.sessions.map((sess: any) => (
                              <tr
                                key={sess.registerId}
                                style={{
                                  borderBottom: '1px solid #1E293B',
                                }}
                              >
                                <td style={{ padding: '10px 14px', color: '#F8FAFC', fontWeight: 600 }}>
                                  {sess.date}
                                </td>
                                <td style={{ padding: '10px 14px' }}>
                                  <span
                                    style={{
                                      padding: '2px 8px',
                                      fontSize: '11px',
                                      fontWeight: 700,
                                      borderRadius: '4px',
                                      backgroundColor:
                                        sess.status === 'PRESENT'
                                          ? 'rgba(16, 185, 129, 0.2)'
                                          : sess.status === 'LATE'
                                            ? 'rgba(245, 158, 11, 0.2)'
                                            : sess.status === 'ABSENT'
                                              ? 'rgba(239, 68, 68, 0.2)'
                                              : 'rgba(59, 130, 246, 0.2)',
                                      color:
                                        sess.status === 'PRESENT'
                                          ? '#34D399'
                                          : sess.status === 'LATE'
                                            ? '#FBBF24'
                                            : sess.status === 'ABSENT'
                                              ? '#F87171'
                                              : '#60A5FA',
                                    }}
                                  >
                                    {sess.status}
                                  </span>
                                </td>
                                <td style={{ padding: '10px 14px', color: '#94A3B8', fontSize: '12px' }}>
                                  {sess.excuseReason || '—'}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </>
              ) : (
                <div style={{ textAlign: 'center', padding: '32px', color: '#EF4444' }}>
                  Unable to load student history.
                </div>
              )}
            </div>

            {/* Footer */}
            <div
              style={{
                padding: '16px 24px',
                borderTop: '1px solid #233554',
                display: 'flex',
                justifyContent: 'flex-end',
              }}
            >
              <button
                onClick={() => setSelectedStudentId(null)}
                style={{
                  padding: '8px 16px',
                  backgroundColor: '#1E293B',
                  border: '1px solid #475569',
                  borderRadius: '6px',
                  color: '#F8FAFC',
                  fontSize: '13px',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}