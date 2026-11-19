'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { usePortal } from '@/context/portal-context';
import { apiFetch } from '@/lib/api-client';
import { isValidGregorianDate } from '@/lib/date-utils';
import {
  CalendarCheck2,
  ArrowLeft,
  Calendar,
  Users,
  CheckCircle2,
  Clock,
  AlertCircle,
  Lock,
  RefreshCw,
  Building,
  Save,
  Check,
  X,
  AlertTriangle,
  Award,
  ShieldAlert,
} from 'lucide-react';

interface AssignedCohort {
  cohortKey: string;
  classId: string;
  className: string;
  classCode: string;
  classArmId: string | null;
  classArmName: string | null;
  campusName: string | null;
  enrolledStudents: number;
  subjects: Array<{
    role: string;
    subjectName: string;
  }>;
}

interface StudentRosterItem {
  id: string; // studentId
  enrollmentId: string;
  studentNumber: string;
  firstName: string;
  lastName: string;
  middleName?: string | null;
  fullName: string;
}

interface AttendanceRecordItem {
  studentId: string;
  enrollmentId: string;
  status: 'PRESENT' | 'ABSENT' | 'LATE' | 'EXCUSED' | 'UNMARKED';
  excuseReason?: string;
}

interface AttendanceRegisterData {
  id: string;
  date: string;
  status: 'DRAFT' | 'FINALIZED' | 'REOPENED';
  isFinalized: boolean;
  academicYearId: string;
  termId: string;
  classId: string;
  classArmId: string | null;
  campusId: string | null;
  records?: Array<{
    id: string;
    studentId: string;
    status: 'PRESENT' | 'ABSENT' | 'LATE' | 'EXCUSED' | 'UNMARKED';
    excuseReason?: string | null;
  }>;
}

export default function TeacherAttendancePage() {
  const searchParams = useSearchParams();
  const { activeContext } = usePortal();

  const dateParam = searchParams.get('date');
  const isValidDateParam = dateParam ? isValidGregorianDate(dateParam) : false;

  const [cohorts, setCohorts] = useState<AssignedCohort[]>([]);
  const [selectedCohort, setSelectedCohort] = useState<AssignedCohort | null>(null);
  const [selectedDate, setSelectedDate] = useState<string>(() => {
    if (isValidDateParam && dateParam) {
      return dateParam;
    }
    return '';
  });

  const [students, setStudents] = useState<StudentRosterItem[]>([]);
  const [attendanceMap, setAttendanceMap] = useState<Record<string, AttendanceRecordItem>>({});
  const [currentRegister, setCurrentRegister] = useState<AttendanceRegisterData | null>(null);

  const [isLoadingCohorts, setIsLoadingCohorts] = useState<boolean>(true);
  const [isLoadingRegister, setIsLoadingRegister] = useState<boolean>(false);
  const [isSavingDraft, setIsSavingDraft] = useState<boolean>(false);
  const [isFinalizing, setIsFinalizing] = useState<boolean>(false);

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const activeSchoolId = activeContext?.activeSchool?.id;

  // Sync date when URL query param changes
  useEffect(() => {
    const urlDate = searchParams.get('date');
    if (urlDate && isValidGregorianDate(urlDate)) {
      setSelectedDate(urlDate);
    }
  }, [searchParams]);

  // 1. Fetch Teacher Cohorts
  const fetchCohorts = useCallback(async () => {
    setIsLoadingCohorts(true);
    setErrorMsg(null);
    try {
      const url = activeSchoolId
        ? `api/v1/portal/teacher/cohorts?schoolId=${activeSchoolId}`
        : 'api/v1/portal/teacher/cohorts';
      const res = await apiFetch<{ cohorts: AssignedCohort[]; operationalDate?: string }>(url);

      if (res.success && res.data) {
        const cohortData: any = (res.data as any)?.data || res.data;
        setCohorts(cohortData.cohorts || (Array.isArray(cohortData) ? cohortData : []));
        if (cohortData.operationalDate && isValidGregorianDate(cohortData.operationalDate)) {
          setSelectedDate((curr) => curr || cohortData.operationalDate);
        } else {
          setSelectedDate((curr) => {
            if (curr) return curr;
            const today = new Date();
            const year = today.getFullYear();
            const month = String(today.getMonth() + 1).padStart(2, '0');
            const day = String(today.getDate()).padStart(2, '0');
            return `${year}-${month}-${day}`;
          });
        }
      } else {
        setErrorMsg(res.message || 'Failed to retrieve assigned teaching cohorts');
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'Error communicating with attendance services');
    } finally {
      setIsLoadingCohorts(false);
    }
  }, [activeSchoolId]);

  useEffect(() => {
    fetchCohorts();
  }, [fetchCohorts]);

  // 2. Select initial cohort from URL param or default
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

  // Determine if caller has PRIMARY role in selected cohort
  const isPrimaryTeacher = useMemo(() => {
    if (!selectedCohort) return false;
    return selectedCohort.subjects.some((s) => s.role === 'PRIMARY');
  }, [selectedCohort]);

  // 3. Load Register and Eligible Students for Selected Cohort and Date
  const loadRegisterAndStudents = useCallback(async () => {
    if (!selectedCohort || !activeSchoolId || !selectedDate) return;

    setIsLoadingRegister(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      // A. Fetch roster students
      const armParam = selectedCohort.classArmId ? `&classArmId=${selectedCohort.classArmId}` : '';
      const rosterUrl = `api/v1/portal/teacher/cohorts/${selectedCohort.classId}/roster?schoolId=${activeSchoolId}${armParam}`;
      const rosterRes = await apiFetch<{ students: any[] }>(rosterUrl);

      const rosterData: any = (rosterRes.data as any)?.data || rosterRes.data;
      const rawStudents = rosterData?.students || (Array.isArray(rosterData) ? rosterData : []);
      const rosterList: StudentRosterItem[] = rawStudents.map((s: any) => ({
        id: s.studentId,
        enrollmentId: s.enrollmentId,
        studentNumber: s.studentNumber,
        firstName: s.firstName,
        lastName: s.lastName,
        middleName: s.middleName,
        fullName: s.fullName,
      }));
      setStudents(rosterList);

      // B. Fetch existing register for this cohort & date
      const regUrl = `api/v1/attendance/registers?schoolId=${activeSchoolId}&classId=${selectedCohort.classId}${armParam}&date=${selectedDate}`;
      const regRes = await apiFetch<{ data?: AttendanceRegisterData[]; registers?: AttendanceRegisterData[] }>(regUrl);

      const regPayload: any = (regRes.data as any)?.data || regRes.data;
      const registerList: AttendanceRegisterData[] = Array.isArray(regPayload)
        ? regPayload
        : (regPayload?.items || []);
      const existing = registerList.find(
        (r) =>
          r.classId === selectedCohort.classId &&
          (selectedCohort.classArmId ? r.classArmId === selectedCohort.classArmId : true) &&
          r.date.startsWith(selectedDate)
      );

      if (existing) {
        // Fetch full register with records
        const detailUrl = `api/v1/attendance/registers/${existing.id}?schoolId=${activeSchoolId}`;
        const detailRes = await apiFetch<AttendanceRegisterData>(detailUrl);
        const detailedRegister = detailRes.data || existing;
        setCurrentRegister(detailedRegister);

        // Populate map from existing records
        const newMap: Record<string, AttendanceRecordItem> = {};
        for (const st of rosterList) {
          const matchedRec = detailedRegister.records?.find((r) => r.studentId === st.id);
          newMap[st.id] = {
            studentId: st.id,
            enrollmentId: st.enrollmentId,
            status: matchedRec ? matchedRec.status : 'PRESENT',
            excuseReason: matchedRec?.excuseReason || '',
          };
        }
        setAttendanceMap(newMap);
      } else {
        setCurrentRegister(null);
        // Default all students to PRESENT
        const newMap: Record<string, AttendanceRecordItem> = {};
        for (const st of rosterList) {
          newMap[st.id] = {
            studentId: st.id,
            enrollmentId: st.enrollmentId,
            status: 'PRESENT',
            excuseReason: '',
          };
        }
        setAttendanceMap(newMap);
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'Error loading attendance register');
    } finally {
      setIsLoadingRegister(false);
    }
  }, [selectedCohort, selectedDate, activeSchoolId]);

  useEffect(() => {
    loadRegisterAndStudents();
  }, [loadRegisterAndStudents]);

  // Update a single student status
  const handleStatusChange = (studentId: string, status: AttendanceRecordItem['status']) => {
    if (currentRegister?.isFinalized) return;
    setAttendanceMap((prev) => ({
      ...prev,
      [studentId]: {
        ...prev[studentId],
        status,
        excuseReason: status === 'EXCUSED' ? prev[studentId]?.excuseReason || '' : '',
      },
    }));
  };

  // Update excuse reason
  const handleReasonChange = (studentId: string, reason: string) => {
    if (currentRegister?.isFinalized) return;
    setAttendanceMap((prev) => ({
      ...prev,
      [studentId]: {
        ...prev[studentId],
        excuseReason: reason,
      },
    }));
  };

  // Bulk set all students to a status
  const handleMarkAll = (status: AttendanceRecordItem['status']) => {
    if (currentRegister?.isFinalized) return;
    setAttendanceMap((prev) => {
      const next = { ...prev };
      for (const st of students) {
        next[st.id] = {
          ...next[st.id],
          status,
          excuseReason: status === 'EXCUSED' ? next[st.id]?.excuseReason || '' : '',
        };
      }
      return next;
    });
  };

  // 4. Save Draft
  const handleSaveDraft = async () => {
    if (!selectedCohort || !activeSchoolId) return;
    setErrorMsg(null);
    setSuccessMsg(null);

    // Validate excuse reasons
    for (const st of students) {
      const rec = attendanceMap[st.id];
      if (rec?.status === 'EXCUSED' && (!rec.excuseReason || rec.excuseReason.trim().length < 3)) {
        setErrorMsg(`Student "${st.fullName}" is marked EXCUSED but lacks a valid reason (minimum 3 characters required).`);
        return;
      }
    }

    setIsSavingDraft(true);
    try {
      // We need active year and term from dashboard or context
      const dashRes = await apiFetch<any>(`api/v1/portal/teacher/dashboard?schoolId=${activeSchoolId}`);
      const academicYearId = dashRes.data?.academicSession?.academicYear?.id;
      const termId = dashRes.data?.academicSession?.term?.id;

      if (!academicYearId || !termId) {
        throw new Error('Active academic year or term is not configured for this school.');
      }

      const recordsPayload = students.map((st) => {
        const item = attendanceMap[st.id];
        return {
          studentId: st.id,
          enrollmentId: st.enrollmentId,
          status: item?.status || 'PRESENT',
          excuseReason: item?.status === 'EXCUSED' ? item.excuseReason?.trim() : null,
        };
      });

      const payload = {
        schoolId: activeSchoolId,
        academicYearId,
        termId,
        classId: selectedCohort.classId,
        classArmId: selectedCohort.classArmId || null,
        date: selectedDate,
        records: recordsPayload,
      };

      const res = await apiFetch<any>('api/v1/attendance/registers/bulk', {
        method: 'POST',
        body: JSON.stringify(payload),
      });

      if (res.success) {
        setSuccessMsg('Attendance draft saved successfully.');
        await loadRegisterAndStudents();
      } else {
        setErrorMsg(res.message || 'Failed to save attendance register draft.');
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to save attendance register.');
    } finally {
      setIsSavingDraft(false);
    }
  };

  // 5. Finalize Register
  const handleFinalize = async () => {
    if (!isPrimaryTeacher) {
      setErrorMsg('Finalization is restricted to the designated Primary Teacher. Co-teachers and assistants may only record draft attendance.');
      return;
    }
    if (!selectedCohort || !activeSchoolId) return;

    setErrorMsg(null);
    setSuccessMsg(null);

    // Validate excuse reasons
    for (const st of students) {
      const rec = attendanceMap[st.id];
      if (rec?.status === 'EXCUSED' && (!rec.excuseReason || rec.excuseReason.trim().length < 3)) {
        setErrorMsg(`Student "${st.fullName}" is marked EXCUSED but lacks a valid reason (minimum 3 characters required).`);
        return;
      }
    }

    setIsFinalizing(true);
    try {
      // First save draft to make sure register exists and has latest records
      const dashRes = await apiFetch<any>(`api/v1/portal/teacher/dashboard?schoolId=${activeSchoolId}`);
      const academicYearId = dashRes.data?.academicSession?.academicYear?.id;
      const termId = dashRes.data?.academicSession?.term?.id;

      if (!academicYearId || !termId) {
        throw new Error('Active academic year or term is not configured for this school.');
      }

      const recordsPayload = students.map((st) => {
        const item = attendanceMap[st.id];
        return {
          studentId: st.id,
          enrollmentId: st.enrollmentId,
          status: item?.status || 'PRESENT',
          excuseReason: item?.status === 'EXCUSED' ? item.excuseReason?.trim() : null,
        };
      });

      const bulkRes = await apiFetch<any>('api/v1/attendance/registers/bulk', {
        method: 'POST',
        body: JSON.stringify({
          schoolId: activeSchoolId,
          academicYearId,
          termId,
          classId: selectedCohort.classId,
          classArmId: selectedCohort.classArmId || null,
          date: selectedDate,
          records: recordsPayload,
        }),
      });

      const registerId = bulkRes.data?.id || currentRegister?.id;
      if (!registerId) {
        throw new Error('Could not identify saved attendance register for finalization.');
      }

      // Call finalize endpoint
      const finRes = await apiFetch<any>(`api/v1/attendance/registers/${registerId}/finalize`, {
        method: 'PATCH',
        body: JSON.stringify({ schoolId: activeSchoolId }),
      });

      if (finRes.success) {
        setSuccessMsg('Attendance register finalized successfully and locked.');
        await loadRegisterAndStudents();
      } else {
        setErrorMsg(finRes.message || 'Failed to finalize attendance register.');
      }
    } catch (err: any) {
      if (err.data?.code === 'PRIMARY_TEACHER_REQUIRED' || err.message?.includes('PRIMARY_TEACHER_REQUIRED')) {
        setErrorMsg('Only the designated primary teacher or an administrator may finalize the attendance register.');
      } else {
        setErrorMsg(err.message || 'Error occurred while finalizing register.');
      }
    } finally {
      setIsFinalizing(false);
    }
  };

  const isFinalized = Boolean(currentRegister?.isFinalized || currentRegister?.status === 'FINALIZED');

  return (
    <div className="portal-page-container" id="teacher-attendance-page">
      {/* Header */}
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
            <h1 className="portal-page-title">Daily Attendance Register</h1>
            <p className="portal-page-subtitle">
              Mark student daily roll call, review presence, and finalize authoritative class registers
            </p>
          </div>
          <button
            onClick={loadRegisterAndStudents}
            disabled={isLoadingRegister}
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
            <RefreshCw size={14} className={isLoadingRegister ? 'spin' : ''} />
            <span>Reload</span>
          </button>
        </div>
      </div>

      {/* Selectors Bar */}
      <div
        className="portal-section-card"
        style={{
          padding: '1.25rem',
          marginBottom: '1.5rem',
          display: 'flex',
          flexWrap: 'wrap',
          gap: '1.25rem',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
        {/* Cohort Selector */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flex: '1 1 280px' }}>
          <Users size={18} style={{ color: 'var(--gold-glow)' }} />
          <div style={{ width: '100%' }}>
            <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '0.25rem', textTransform: 'uppercase' }}>
              Teaching Cohort
            </label>
            <select
              value={selectedCohort?.cohortKey || ''}
              onChange={(e) => {
                const found = cohorts.find((c) => c.cohortKey === e.target.value);
                if (found) setSelectedCohort(found);
              }}
              disabled={isLoadingCohorts || isSavingDraft || isFinalizing}
              style={{
                width: '100%',
                padding: '0.5rem 0.75rem',
                borderRadius: '8px',
                background: 'rgba(255, 255, 255, 0.05)',
                border: '1px solid var(--border-subtle)',
                color: 'var(--text-primary)',
                fontSize: '0.875rem',
                fontWeight: 600,
              }}
            >
              {cohorts.map((c) => (
                <option key={c.cohortKey} value={c.cohortKey} style={{ background: '#0A192E', color: '#fff' }}>
                  {c.className} {c.classArmName ? `— ${c.classArmName}` : ''} ({c.enrolledStudents} students)
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Date Selector */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flex: '0 1 220px' }}>
          <Calendar size={18} style={{ color: 'var(--teal-primary)' }} />
          <div style={{ width: '100%' }}>
            <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '0.25rem', textTransform: 'uppercase' }}>
              Attendance Date
            </label>
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              disabled={isSavingDraft || isFinalizing}
              style={{
                width: '100%',
                padding: '0.5rem 0.75rem',
                borderRadius: '8px',
                background: 'rgba(255, 255, 255, 0.05)',
                border: '1px solid var(--border-subtle)',
                color: 'var(--text-primary)',
                fontSize: '0.875rem',
                fontWeight: 600,
              }}
            />
          </div>
        </div>

        {/* Register Status Pill */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Status:</span>
          {isFinalized ? (
            <span className="status-pill success" style={{ padding: '0.35rem 0.75rem' }}>
              <Lock size={12} />
              FINALIZED (LOCKED)
            </span>
          ) : currentRegister ? (
            <span className="status-pill warning" style={{ padding: '0.35rem 0.75rem' }}>
              <Clock size={12} />
              DRAFT SAVED
            </span>
          ) : (
            <span className="status-pill neutral" style={{ padding: '0.35rem 0.75rem' }}>
              <CalendarCheck2 size={12} />
              UNRECORDED
            </span>
          )}
        </div>
      </div>

      {/* Role Banner / Warning */}
      {!isPrimaryTeacher && (
        <div
          style={{
            padding: '0.85rem 1.25rem',
            borderRadius: '10px',
            background: 'rgba(20, 184, 166, 0.1)',
            border: '1px solid rgba(20, 184, 166, 0.25)',
            marginBottom: '1.25rem',
            display: 'flex',
            alignItems: 'center',
            gap: '0.75rem',
            fontSize: '0.85rem',
            color: 'var(--teal-primary)',
          }}
        >
          <Award size={18} />
          <div>
            <strong>Co-Teacher / Assistant Access:</strong> You are authorized to mark and save draft roll call. Only the designated Primary Teacher or an administrator may finalize this register.
          </div>
        </div>
      )}

      {/* Finalized Locked Banner */}
      {isFinalized && (
        <div
          style={{
            padding: '1rem 1.25rem',
            borderRadius: '10px',
            background: 'rgba(3, 151, 113, 0.12)',
            border: '1px solid rgba(3, 151, 113, 0.3)',
            marginBottom: '1.25rem',
            display: 'flex',
            alignItems: 'center',
            gap: '0.75rem',
            fontSize: '0.875rem',
            color: 'var(--success)',
          }}
        >
          <Lock size={20} />
          <div>
            <strong>Attendance Register Finalized:</strong> Records for this date ({selectedDate}) have been locked and submitted for administrative and guardian reporting. Reopening requires school administrator approval.
          </div>
        </div>
      )}

      {/* Success / Error Alerts */}
      {successMsg && (
        <div
          style={{
            padding: '0.85rem 1.25rem',
            borderRadius: '8px',
            background: 'rgba(3, 151, 113, 0.1)',
            border: '1px solid rgba(3, 151, 113, 0.3)',
            color: 'var(--success)',
            marginBottom: '1rem',
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
            fontSize: '0.85rem',
          }}
        >
          <CheckCircle2 size={16} />
          <span>{successMsg}</span>
        </div>
      )}

      {errorMsg && (
        <div
          style={{
            padding: '0.85rem 1.25rem',
            borderRadius: '8px',
            background: 'rgba(239, 68, 68, 0.1)',
            border: '1px solid rgba(239, 68, 68, 0.3)',
            color: 'var(--danger-text)',
            marginBottom: '1rem',
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
            fontSize: '0.85rem',
          }}
        >
          <AlertCircle size={16} />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Roster & Attendance Table */}
      <div className="portal-section-card" style={{ padding: '1.25rem' }}>
        {/* Table Controls */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: '1rem',
            flexWrap: 'wrap',
            gap: '0.75rem',
          }}
        >
          <div style={{ fontSize: '0.95rem', fontWeight: 700 }}>
            Student Roster ({students.length})
          </div>

          {!isFinalized && (
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={() => handleMarkAll('PRESENT')}
                className="btn btn-secondary"
                style={{
                  fontSize: '0.775rem',
                  padding: '0.4rem 0.75rem',
                  borderRadius: '6px',
                  background: 'rgba(3, 151, 113, 0.15)',
                  color: 'var(--teal-primary)',
                  border: '1px solid rgba(3, 151, 113, 0.3)',
                  cursor: 'pointer',
                }}
              >
                Mark All Present
              </button>
              <button
                type="button"
                onClick={() => handleMarkAll('ABSENT')}
                className="btn btn-secondary"
                style={{
                  fontSize: '0.775rem',
                  padding: '0.4rem 0.75rem',
                  borderRadius: '6px',
                  background: 'rgba(239, 68, 68, 0.15)',
                  color: 'var(--danger-text)',
                  border: '1px solid rgba(239, 68, 68, 0.3)',
                  cursor: 'pointer',
                }}
              >
                Mark All Absent
              </button>
            </div>
          )}
        </div>

        {isLoadingRegister ? (
          <div style={{ padding: '3.5rem 1rem', textAlign: 'center', color: 'var(--text-secondary)' }}>
            <RefreshCw size={24} className="spin" style={{ margin: '0 auto 0.75rem' }} />
            <p>Loading attendance records...</p>
          </div>
        ) : students.length === 0 ? (
          <div style={{ padding: '3rem 1rem', textAlign: 'center', color: 'var(--text-secondary)' }}>
            <Users size={32} style={{ opacity: 0.3, margin: '0 auto 0.5rem' }} />
            <p>No active enrolled students found in this cohort.</p>
          </div>
        ) : (
          <div className="portal-table-container">
            <table className="portal-table">
              <thead>
                <tr>
                  <th style={{ width: '40px' }}>#</th>
                  <th>Student Info</th>
                  <th style={{ textAlign: 'center' }}>Roll Call Status</th>
                  <th>Remarks / Excuse Reason</th>
                </tr>
              </thead>
              <tbody>
                {students.map((st, idx) => {
                  const record = attendanceMap[st.id] || { status: 'PRESENT' };
                  const isExcused = record.status === 'EXCUSED';

                  return (
                    <tr key={st.id}>
                      <td style={{ color: 'var(--text-secondary)', fontSize: '0.8rem' }}>{idx + 1}</td>
                      <td>
                        <div style={{ fontWeight: 600 }}>{st.fullName}</div>
                        <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', fontFamily: 'monospace' }}>
                          {st.studentNumber}
                        </div>
                      </td>
                      <td>
                        <div
                          style={{
                            display: 'inline-flex',
                            gap: '0.35rem',
                            justifyContent: 'center',
                            width: '100%',
                            flexWrap: 'wrap',
                          }}
                        >
                          {(['PRESENT', 'ABSENT', 'LATE', 'EXCUSED'] as const).map((statusVal) => {
                            const isCurrent = record.status === statusVal;
                            let activeStyle: React.CSSProperties = {};

                            if (isCurrent) {
                              if (statusVal === 'PRESENT') {
                                activeStyle = { background: '#039771', color: '#fff', borderColor: '#039771', fontWeight: 700 };
                              } else if (statusVal === 'ABSENT') {
                                activeStyle = { background: '#EF4444', color: '#fff', borderColor: '#EF4444', fontWeight: 700 };
                              } else if (statusVal === 'LATE') {
                                activeStyle = { background: '#F59E0B', color: '#0A192E', borderColor: '#F59E0B', fontWeight: 700 };
                              } else if (statusVal === 'EXCUSED') {
                                activeStyle = { background: '#3B82F6', color: '#fff', borderColor: '#3B82F6', fontWeight: 700 };
                              }
                            } else {
                              activeStyle = {
                                background: 'rgba(255, 255, 255, 0.04)',
                                color: 'var(--text-secondary)',
                                borderColor: 'var(--border-subtle)',
                              };
                            }

                            return (
                              <button
                                key={statusVal}
                                type="button"
                                disabled={isFinalized}
                                onClick={() => handleStatusChange(st.id, statusVal)}
                                style={{
                                  padding: '0.35rem 0.65rem',
                                  borderRadius: '6px',
                                  fontSize: '0.75rem',
                                  cursor: isFinalized ? 'not-allowed' : 'pointer',
                                  border: '1px solid',
                                  minHeight: '44px',
                                  minWidth: '70px',
                                  transition: 'all 0.15s ease',
                                  ...activeStyle,
                                }}
                              >
                                {statusVal}
                              </button>
                            );
                          })}
                        </div>
                      </td>
                      <td>
                        {isExcused ? (
                          <input
                            type="text"
                            placeholder="Reason for excuse (min 3 chars)..."
                            value={record.excuseReason || ''}
                            disabled={isFinalized}
                            onChange={(e) => handleReasonChange(st.id, e.target.value)}
                            style={{
                              width: '100%',
                              padding: '0.4rem 0.6rem',
                              borderRadius: '6px',
                              background: 'rgba(255, 255, 255, 0.05)',
                              border: !record.excuseReason || record.excuseReason.length < 3 ? '1px solid var(--danger)' : '1px solid var(--border-subtle)',
                              color: 'var(--text-primary)',
                              fontSize: '0.8rem',
                            }}
                          />
                        ) : (
                          <span style={{ color: 'var(--text-secondary)', fontSize: '0.75rem', fontStyle: 'italic' }}>
                            —
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Action Buttons Bar */}
        <div
          style={{
            marginTop: '1.5rem',
            paddingTop: '1rem',
            borderTop: '1px solid var(--border-subtle)',
            display: 'flex',
            justifyContent: 'flex-end',
            gap: '1rem',
            flexWrap: 'wrap',
          }}
        >
          <button
            type="button"
            disabled={isFinalized || isSavingDraft || isFinalizing || students.length === 0}
            onClick={handleSaveDraft}
            className="btn btn-secondary"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.5rem',
              padding: '0.65rem 1.25rem',
              borderRadius: '8px',
              fontSize: '0.875rem',
              fontWeight: 600,
              cursor: isFinalized ? 'not-allowed' : 'pointer',
              background: 'rgba(255, 255, 255, 0.08)',
              border: '1px solid var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
          >
            <Save size={16} />
            <span>{isSavingDraft ? 'Saving Draft...' : 'Save Draft'}</span>
          </button>

          <button
            type="button"
            disabled={isFinalized || isFinalizing || isSavingDraft || students.length === 0 || !isPrimaryTeacher}
            onClick={handleFinalize}
            className="btn btn-primary"
            title={!isPrimaryTeacher ? 'Only the Primary Teacher may finalize registers' : ''}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.5rem',
              padding: '0.65rem 1.25rem',
              borderRadius: '8px',
              fontSize: '0.875rem',
              fontWeight: 700,
              cursor: isFinalized || !isPrimaryTeacher ? 'not-allowed' : 'pointer',
              background: isFinalized || !isPrimaryTeacher ? 'rgba(255, 255, 255, 0.1)' : 'var(--gold-glow)',
              color: isFinalized || !isPrimaryTeacher ? 'var(--text-secondary)' : '#0A192E',
              border: 'none',
              opacity: !isPrimaryTeacher ? 0.6 : 1,
            }}
          >
            <Lock size={16} />
            <span>
              {!isPrimaryTeacher
                ? 'Finalize Register (Primary Only)'
                : isFinalizing
                ? 'Finalizing...'
                : 'Finalize Register'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}