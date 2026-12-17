'use client';

import React, { useState, useEffect, useMemo, useCallback, Suspense } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import {
  Calendar,
  Clock,
  Users,
  CheckCircle2,
  AlertCircle,
  FileText,
  BarChart2,
  History,
  Shield,
  Settings,
  ChevronLeft,
  ChevronRight,
  Filter,
} from 'lucide-react';
import { useAuth, WorkspaceItem, TenantWorkspace } from '@/context/auth-context';
import { apiFetch } from '@/lib/api-client';
import {
  AttendanceRollCallMatrix,
  StudentRowItem,
  AttendanceItemStatus,
} from '@/components/attendance/AttendanceRollCallMatrix';
import { AttendanceAnalyticsView } from '@/components/attendance/AttendanceAnalyticsView';
import { AttendanceHistoryView } from '@/components/attendance/AttendanceHistoryView';
import { AttendancePolicyModal } from '@/components/attendance/AttendancePolicyModal';
import { AttendanceAuditModal, AuditLogEntry } from '@/components/attendance/AttendanceAuditModal';
import { AttendanceSaveStatus } from '@/components/attendance/AttendanceAutosavePill';

interface YearOption {
  id: string;
  name: string;
  isCurrent: boolean;
  terms: Array<{ id: string; name: string; termNumber: number; isCurrent: boolean }>;
}

interface ClassArmOption {
  id: string;
  name: string;
  campusId?: string | null;
}

interface ClassOption {
  id: string;
  name: string;
  arms: ClassArmOption[];
}

function AttendanceWorkspaceContent() {
  const searchParams = useSearchParams();
  const querySchoolId = searchParams.get('schoolId') || '';
  const router = useRouter();
  const { user, activeWorkspace, workspaces, isLoading: authLoading, isAuthenticated, isReadOnlySupportMode } = useAuth();

  // Roles calculation
  const roles = useMemo(() => {
    const list = [...(user?.roles || [])];
    if (activeWorkspace?.roles) {
      for (const r of activeWorkspace.roles) {
        if (!list.includes(r)) list.push(r);
      }
    }
    return list;
  }, [user, activeWorkspace]);

  const isAdmin =
    user?.platformRole === 'SUPER_ADMIN' ||
    roles.includes('TENANT_ADMIN') ||
    roles.includes('SCHOOL_ADMIN');
  const isTeacher = !isAdmin && (user?.platformRole === 'TEACHER' || roles.includes('TEACHER'));
  const isGuardian = user?.platformRole === 'GUARDIAN' || roles.includes('GUARDIAN');
  const isStudent = user?.platformRole === 'STUDENT' || roles.includes('STUDENT');
  const isWardOrStudent = !isAdmin && !isTeacher && (isGuardian || isStudent);

  // Authentication check
  useEffect(() => {
    if (!authLoading && (!isAuthenticated || !user)) {
      router.push('/login');
    }
  }, [authLoading, isAuthenticated, user, router]);

  // Available Schools Discovery
  const availableSchools = useMemo(() => {
    const list: { id: string; name: string }[] = [];
    if (user?.schoolId) {
      list.push({
        id: user.schoolId,
        name: user.schoolName || 'School',
      });
    }
    if (activeWorkspace?.schoolId && !list.some((item) => item.id === activeWorkspace.schoolId)) {
      list.push({
        id: activeWorkspace.schoolId,
        name: activeWorkspace.schoolName || 'School',
      });
    }
    for (const ws of workspaces) {
      if (ws.type === 'TENANT') {
        const tw = ws as TenantWorkspace;
        for (const s of tw.schools || []) {
          if (!list.some((item) => item.id === s.schoolId)) {
            list.push({ id: s.schoolId, name: s.schoolName });
          }
        }
      }
    }
    return list;
  }, [user, activeWorkspace, workspaces]);

  const defaultSchoolId = useMemo(() => {
    return (
      querySchoolId ||
      activeWorkspace?.schoolId ||
      user?.schoolId ||
      availableSchools[0]?.id ||
      ''
    );
  }, [querySchoolId, activeWorkspace, user, availableSchools]);

  const [selectedSchoolId, setSelectedSchoolId] = useState<string>(defaultSchoolId);

  useEffect(() => {
    if (!selectedSchoolId && defaultSchoolId) {
      setSelectedSchoolId(defaultSchoolId);
    }
  }, [defaultSchoolId, selectedSchoolId]);

  // View state
  const [activeTab, setActiveTab] = useState<'matrix' | 'analytics' | 'history'>('matrix');

  useEffect(() => {
    if (isWardOrStudent && activeTab !== 'analytics') {
      setActiveTab('analytics');
    }
  }, [isWardOrStudent]);

  // Academic Context Selectors
  const [years, setYears] = useState<YearOption[]>([]);
  const [classes, setClasses] = useState<ClassOption[]>([]);
  const [selectedYearId, setSelectedYearId] = useState<string>('');
  const [selectedTermId, setSelectedTermId] = useState<string>('');
  const [selectedClassId, setSelectedClassId] = useState<string>('');
  const [selectedArmId, setSelectedArmId] = useState<string>('');
  const [selectedDate, setSelectedDate] = useState<string>(
    new Date().toISOString().substring(0, 10)
  );

  // Policy state
  const [schoolPolicy, setSchoolPolicy] = useState<
    'EXCLUDE_FROM_DENOMINATOR' | 'COUNT_AS_PRESENT' | 'COUNT_AS_ABSENT'
  >('EXCLUDE_FROM_DENOMINATOR');
  const [isPolicyModalOpen, setIsPolicyModalOpen] = useState(false);

  // Register data state
  const [students, setStudents] = useState<StudentRowItem[]>([]);
  const [registerId, setRegisterId] = useState<string | null>(null);
  const [registerStatus, setRegisterStatus] = useState<
    'DRAFT' | 'FINALIZED' | 'REOPENED' | 'NOT_CREATED'
  >('NOT_CREATED');
  const [saveStatus, setSaveStatus] = useState<AttendanceSaveStatus>('SAVED');
  const [saveError, setSaveError] = useState<string | null>(null);
  const [loadingRegister, setLoadingRegister] = useState(false);
  const [globalError, setGlobalError] = useState<string | null>(null);

  // Audit state
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [auditRegisterId, setAuditRegisterId] = useState<string | null>(null);
  const [isAuditModalOpen, setIsAuditModalOpen] = useState(false);

  // Fetch Academic Years, Classes, and Policy
  useEffect(() => {
    if (!selectedSchoolId) return;

    let isMounted = true;

    const fetchInitialData = async () => {
      try {
        const [yearsRes, classesRes, policyRes] = await Promise.all([
          apiFetch<YearOption[]>(`/api/v1/academics/years?schoolId=${selectedSchoolId}`),
          apiFetch<ClassOption[]>(`/api/v1/academics/classes?schoolId=${selectedSchoolId}&status=ACTIVE`),
          apiFetch<{ excusedPolicy: any }>(`/api/v1/attendance/policy?schoolId=${selectedSchoolId}`),
        ]);

        if (isMounted) {
          if (yearsRes.success && yearsRes.data) {
            setYears(yearsRes.data);
            const currentYear = yearsRes.data.find((y) => y.isCurrent) || yearsRes.data[0];
            if (currentYear) {
              setSelectedYearId(currentYear.id);
              const currentTerm =
                currentYear.terms?.find((t) => t.isCurrent) || currentYear.terms?.[0];
              if (currentTerm) setSelectedTermId(currentTerm.id);
            }
          }

          if (classesRes.success && classesRes.data) {
            setClasses(classesRes.data);
            if (classesRes.data.length > 0) {
              setSelectedClassId(classesRes.data[0].id);
              if (classesRes.data[0].arms && classesRes.data[0].arms.length > 0) {
                setSelectedArmId(classesRes.data[0].arms[0].id);
              } else {
                setSelectedArmId('');
              }
            }
          }

          if (policyRes.success && policyRes.data) {
            setSchoolPolicy(policyRes.data.excusedPolicy);
          }
        }
      } catch (err: any) {
        if (isMounted) {
          setGlobalError(err.message || 'Failed to load school context.');
        }
      }
    };

    fetchInitialData();

    return () => {
      isMounted = false;
    };
  }, [selectedSchoolId]);

  // Handle class selection change -> update arm selection automatically
  const handleClassChange = (newClassId: string) => {
    setSelectedClassId(newClassId);
    const cls = classes.find((c) => c.id === newClassId);
    if (cls && cls.arms && cls.arms.length > 0) {
      setSelectedArmId(cls.arms[0].id);
    } else {
      setSelectedArmId('');
    }
  };

  const selectedClass = useMemo(() => {
    return classes.find((c) => c.id === selectedClassId);
  }, [classes, selectedClassId]);

  const selectedArm = useMemo(() => {
    return selectedClass?.arms.find((a) => a.id === selectedArmId);
  }, [selectedClass, selectedArmId]);

  const classNameDisplay = useMemo(() => {
    if (!selectedClass) return 'Class';
    return selectedArm ? `${selectedClass.name} — ${selectedArm.name}` : selectedClass.name;
  }, [selectedClass, selectedArm]);

  // Quick Date Navigation
  const handleDateShift = (days: number) => {
    const current = new Date(selectedDate);
    current.setDate(current.getDate() + days);
    setSelectedDate(current.toISOString().substring(0, 10));
  };

  // Fetch register and eligible students for selected day / class / arm
  const loadRegisterAndStudents = useCallback(async () => {
    if (!selectedSchoolId || !selectedYearId || !selectedClassId || !selectedDate) return;

    // Architectural rule: If class has active arms, arm is required!
    if (selectedClass && selectedClass.arms && selectedClass.arms.length > 0 && !selectedArmId) {
      return;
    }

    setLoadingRegister(true);
    setSaveError(null);

    try {
      // 1. Fetch eligible students for this date
      const eligibleParams = new URLSearchParams({
        schoolId: selectedSchoolId,
        academicYearId: selectedYearId,
        classId: selectedClassId,
        date: selectedDate,
      });
      if (selectedArmId) eligibleParams.append('classArmId', selectedArmId);
      if (selectedArm?.campusId) eligibleParams.append('campusId', selectedArm.campusId);

      const eligibleRes = await apiFetch<any[]>(
        `/api/v1/attendance/eligible-students?${eligibleParams.toString()}`
      );
      if (!eligibleRes.success) {
        throw new Error(eligibleRes.message || 'Failed to resolve eligible students');
      }

      const eligibleList = eligibleRes.data || [];

      // 2. Fetch existing register for this day if one exists
      const regParams = new URLSearchParams({
        schoolId: selectedSchoolId,
        academicYearId: selectedYearId,
        classId: selectedClassId,
        date: selectedDate,
      });
      if (selectedArmId) regParams.append('classArmId', selectedArmId);
      if (selectedArm?.campusId) regParams.append('campusId', selectedArm.campusId);

      const regRes = await apiFetch<any[]>(`/api/v1/attendance/registers?${regParams.toString()}`);

      let foundRegister: any = null;
      const registerItems = Array.isArray(regRes.data) ? regRes.data : (regRes.data as any)?.items || [];
      if (regRes.success && registerItems.length > 0) {
        foundRegister = registerItems[0];
      }

      if (foundRegister) {
        setRegisterId(foundRegister.id);
        setRegisterStatus(foundRegister.status);
        if (foundRegister.termId && foundRegister.termId !== selectedTermId) {
          setSelectedTermId(foundRegister.termId);
        }

        // Fetch full register details with records & audit logs
        const detailRes = await apiFetch<any>(
          `/api/v1/attendance/registers/${foundRegister.id}?schoolId=${selectedSchoolId}`
        );

        const recordsMap = new Map<string, any>();
        if (detailRes.success && detailRes.data?.records) {
          for (const rec of detailRes.data.records) {
            recordsMap.set(rec.studentId, rec);
          }
        }

        if (detailRes.success && detailRes.data?.auditLogs) {
          setAuditLogs(detailRes.data.auditLogs);
        }

        // Merge eligible students with recorded statuses
        const studentRows: StudentRowItem[] = eligibleList.map((st: any) => {
          const rec = recordsMap.get(st.studentId);
          return {
            studentId: st.studentId,
            enrollmentId: st.enrollmentId,
            studentNumber: st.studentNumber || st.admissionNumber || '—',
            firstName: st.firstName,
            lastName: st.lastName,
            gender: st.gender,
            status: rec ? (rec.status as AttendanceItemStatus) : 'UNMARKED',
            excuseReason: rec?.excuseReason || null,
            notes: rec?.notes || null,
          };
        });

        setStudents(studentRows);
        setSaveStatus('SAVED');
      } else {
        // No register exists yet for today
        setRegisterId(null);
        setRegisterStatus('NOT_CREATED');
        setAuditLogs([]);

        const studentRows: StudentRowItem[] = eligibleList.map((st: any) => ({
          studentId: st.studentId,
          enrollmentId: st.enrollmentId,
          studentNumber: st.studentNumber || st.admissionNumber || '—',
          firstName: st.firstName,
          lastName: st.lastName,
          gender: st.gender,
          status: 'UNMARKED',
          excuseReason: null,
          notes: null,
        }));

        setStudents(studentRows);
        setSaveStatus('SAVED');
      }
    } catch (err: any) {
      setSaveError(err.message || 'Error loading attendance register.');
    } finally {
      setLoadingRegister(false);
    }
  }, [
    selectedSchoolId,
    selectedYearId,
    selectedTermId,
    selectedClassId,
    selectedArmId,
    selectedDate,
    selectedClass,
  ]);

  useEffect(() => {
    loadRegisterAndStudents();
  }, [loadRegisterAndStudents]);

  // Handler for student status toggle
  const handleStatusChange = (
    studentId: string,
    newStatus: AttendanceItemStatus,
    excuseReason?: string | null
  ) => {
    setStudents((prev) =>
      prev.map((s) => {
        if (s.studentId !== studentId) return s;
        return {
          ...s,
          status: newStatus,
          excuseReason: newStatus === 'EXCUSED' ? excuseReason ?? s.excuseReason : null,
        };
      })
    );
    setSaveStatus('UNSAVED');
  };

  // Handler for bulk marking
  const handleBulkMark = (status: AttendanceItemStatus) => {
    setStudents((prev) =>
      prev.map((s) => ({
        ...s,
        status,
        excuseReason: status === 'EXCUSED' ? s.excuseReason : null,
      }))
    );
    setSaveStatus('UNSAVED');
  };

  // Save draft register
  const handleSaveDraft = async () => {
    if (!selectedSchoolId || !selectedYearId || !selectedTermId || !selectedClassId) return;

    setSaveStatus('SAVING');
    setSaveError(null);

    try {
      const payload = {
        schoolId: selectedSchoolId,
        academicYearId: selectedYearId,
        termId: selectedTermId,
        classId: selectedClassId,
        classArmId: selectedArmId || undefined,
        campusId: selectedArm?.campusId || undefined,
        date: selectedDate,
        records: students.map((s) => ({
          studentId: s.studentId,
          enrollmentId: s.enrollmentId,
          status: s.status,
          excuseReason: s.status === 'EXCUSED' ? s.excuseReason : undefined,
          notes: s.notes || undefined,
        })),
      };

      const res = await apiFetch<any>('/api/v1/attendance/registers/bulk', {
        method: 'POST',
        body: JSON.stringify(payload),
      });

      if (!res.success) {
        throw new Error(res.message || 'Failed to save attendance draft');
      }

      setRegisterId(res.data.id);
      setRegisterStatus(res.data.status);
      setSaveStatus('SAVED');
      // Refresh audit logs
      if (res.data.auditLogs) {
        setAuditLogs(res.data.auditLogs);
      }
    } catch (err: any) {
      setSaveStatus('ERROR');
      setSaveError(err.message || 'Failed to save draft register');
    }
  };

  // Finalize register
  const handleFinalize = async () => {
    // Client-side guard: Prevent finalizing if any unmarked students remain
    const unmarkedCount = students.filter((s) => s.status === 'UNMARKED').length;
    if (unmarkedCount > 0) {
      setSaveError(`Cannot finalize register. ${unmarkedCount} student(s) remain UNMARKED.`);
      return;
    }

    setSaveStatus('SAVING');
    setSaveError(null);

    try {
      let activeRegId = registerId;

      // If register hasn't been created on the server yet, create as draft first
      if (!activeRegId) {
        const createRes = await apiFetch<any>('/api/v1/attendance/registers/bulk', {
          method: 'POST',
          body: JSON.stringify({
            schoolId: selectedSchoolId,
            academicYearId: selectedYearId,
            termId: selectedTermId,
            classId: selectedClassId,
            classArmId: selectedArmId || undefined,
        campusId: selectedArm?.campusId || undefined,
            date: selectedDate,
            records: students.map((s) => ({
              studentId: s.studentId,
              enrollmentId: s.enrollmentId,
              status: s.status,
              excuseReason: s.status === 'EXCUSED' ? s.excuseReason : undefined,
            })),
          }),
        });

        if (!createRes.success) {
          throw new Error(createRes.message || 'Failed to initialize register before finalization');
        }
        activeRegId = createRes.data.id;
        setRegisterId(activeRegId);
      } else if (saveStatus === 'UNSAVED') {
        // Save current changes first
        await handleSaveDraft();
      }

      // Finalize endpoint call
      const finRes = await apiFetch<any>(
        `/api/v1/attendance/registers/${activeRegId}/finalize?schoolId=${selectedSchoolId}`,
        {
          method: 'PATCH',
          body: JSON.stringify({ schoolId: selectedSchoolId }),
        }
      );

      if (!finRes.success) {
        throw new Error(finRes.message || 'Failed to finalize register');
      }

      setRegisterStatus('FINALIZED');
      setSaveStatus('SAVED');
      await loadRegisterAndStudents();
    } catch (err: any) {
      setSaveStatus('ERROR');
      setSaveError(err.message || 'Failed to finalize register');
    }
  };

  // Reopen register (Admin only)
  const handleReopen = async (reason: string) => {
    if (!registerId) return;

    setSaveStatus('SAVING');
    setSaveError(null);

    try {
      const res = await apiFetch<any>(
        `/api/v1/attendance/registers/${registerId}/reopen?schoolId=${selectedSchoolId}`,
        {
          method: 'POST',
          body: JSON.stringify({ schoolId: selectedSchoolId, reopenReason: reason, reason }),
        }
      );

      if (!res.success) {
        throw new Error(res.message || 'Failed to reopen register');
      }

      setRegisterStatus('REOPENED');
      setSaveStatus('SAVED');
      await loadRegisterAndStudents();
    } catch (err: any) {
      setSaveStatus('ERROR');
      setSaveError(err.message || 'Failed to reopen register');
    }
  };

  // Refresh audit logs
  const handleRefreshAuditLogs = async () => {
    if (!registerId) return;
    try {
      const res = await apiFetch<any>(
        `/api/v1/attendance/registers/${registerId}?schoolId=${selectedSchoolId}`
      );
      if (res.success && res.data?.auditLogs) {
        setAuditLogs(res.data.auditLogs);
      }
    } catch {
      // Ignore background audit refresh errors
    }
  };

  // Navigation from History to Roll Call
  const handleSelectHistoricalRegister = (reg: {
    id: string;
    date: string;
    classId: string;
    classArmId?: string | null;
  }) => {
    setSelectedDate(reg.date);
    setSelectedClassId(reg.classId);
    if (reg.classArmId) {
      setSelectedArmId(reg.classArmId);
    } else {
      setSelectedArmId('');
    }
    setActiveTab('matrix');
  };

  // Open audit modal for specific register from history
  const handleViewAuditFromHistory = async (targetRegisterId: string) => {
    setAuditRegisterId(targetRegisterId);
    try {
      const res = await apiFetch<any>(
        `/api/v1/attendance/registers/${targetRegisterId}?schoolId=${selectedSchoolId}`
      );
      if (res.success && res.data?.auditLogs) {
        setAuditLogs(res.data.auditLogs);
      }
      setIsAuditModalOpen(true);
    } catch (err: any) {
      alert('Failed to load audit logs for this register.');
    }
  };

  return (
    <div
      style={{
        padding: '24px 32px',
        backgroundColor: '#050D1A',
        minHeight: '100vh',
        color: '#F8FAFC',
      }}
    >
      {/* Top Header & Context Selectors */}
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: '16px',
          borderBottom: '1px solid #1E293B',
          paddingBottom: '20px',
          marginBottom: '24px',
        }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '16px',
          }}
        >
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Users style={{ color: '#38BDF8', width: '24px', height: '24px' }} />
              <h1 style={{ margin: 0, fontSize: '24px', fontWeight: 800 }}>
                Student Attendance Workspace
              </h1>
            </div>
            <p style={{ margin: '4px 0 0', fontSize: '13px', color: '#94A3B8' }}>
              Daily roll-call matrix, excused-absence governance, and term attendance analytics.
            </p>
          </div>

          {/* Quick Actions (Policy Settings for Admin) */}
          {isAdmin && (
            <button
              onClick={() => setIsPolicyModalOpen(true)}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                padding: '8px 16px',
                backgroundColor: '#1E293B',
                border: '1px solid #334155',
                borderRadius: '8px',
                color: '#F8FAFC',
                fontSize: '13px',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              <Settings size={16} style={{ color: '#F59E0B' }} />
              <span>Policy: {schoolPolicy}</span>
            </button>
          )}
        </div>

        {/* Global Selectors Bar */}
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: '16px',
            alignItems: 'center',
            backgroundColor: '#0A192F',
            padding: '16px 20px',
            borderRadius: '10px',
            border: '1px solid #1E293B',
          }}
        >
          {/* School Selector (if multi-school) */}
          {availableSchools.length > 1 && (
            <div>
              <label style={{ fontSize: '11px', color: '#94A3B8', display: 'block', marginBottom: '4px' }}>
                School
              </label>
              <select
                value={selectedSchoolId}
                onChange={(e) => setSelectedSchoolId(e.target.value)}
                style={{
                  padding: '8px 12px',
                  backgroundColor: '#0F172A',
                  border: '1px solid #334155',
                  borderRadius: '6px',
                  color: '#F8FAFC',
                  fontSize: '13px',
                }}
              >
                {availableSchools.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Academic Year Selector */}
          <div>
            <label style={{ fontSize: '11px', color: '#94A3B8', display: 'block', marginBottom: '4px' }}>
              Academic Year
            </label>
            <select
              value={selectedYearId}
              onChange={(e) => {
                setSelectedYearId(e.target.value);
                const y = years.find((yr) => yr.id === e.target.value);
                if (y && y.terms && y.terms.length > 0) {
                  const curr = y.terms.find((t) => t.isCurrent) || y.terms[0];
                  setSelectedTermId(curr.id);
                }
              }}
              style={{
                padding: '8px 12px',
                backgroundColor: '#0F172A',
                border: '1px solid #334155',
                borderRadius: '6px',
                color: '#F8FAFC',
                fontSize: '13px',
              }}
            >
              {years.map((y) => (
                <option key={y.id} value={y.id}>
                  {y.name} {y.isCurrent ? '(Current)' : ''}
                </option>
              ))}
            </select>
          </div>

          {/* Term Selector */}
          <div>
            <label style={{ fontSize: '11px', color: '#94A3B8', display: 'block', marginBottom: '4px' }}>
              Term
            </label>
            <select
              value={selectedTermId}
              onChange={(e) => setSelectedTermId(e.target.value)}
              style={{
                padding: '8px 12px',
                backgroundColor: '#0F172A',
                border: '1px solid #334155',
                borderRadius: '6px',
                color: '#F8FAFC',
                fontSize: '13px',
              }}
            >
              {(years.find((y) => y.id === selectedYearId)?.terms || []).map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </div>

          {/* Class Selector */}
          <div>
            <label style={{ fontSize: '11px', color: '#94A3B8', display: 'block', marginBottom: '4px' }}>
              Class
            </label>
            <select
              value={selectedClassId}
              onChange={(e) => handleClassChange(e.target.value)}
              style={{
                padding: '8px 12px',
                backgroundColor: '#0F172A',
                border: '1px solid #334155',
                borderRadius: '6px',
                color: '#F8FAFC',
                fontSize: '13px',
              }}
            >
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          {/* Class Arm Selector (Mandatory if class has active arms) */}
          {selectedClass && selectedClass.arms && selectedClass.arms.length > 0 && (
            <div>
              <label style={{ fontSize: '11px', color: '#94A3B8', display: 'block', marginBottom: '4px' }}>
                Class Arm <span style={{ color: '#F87171' }}>*</span>
              </label>
              <select
                value={selectedArmId}
                onChange={(e) => setSelectedArmId(e.target.value)}
                style={{
                  padding: '8px 12px',
                  backgroundColor: '#0F172A',
                  border: '1px solid #334155',
                  borderRadius: '6px',
                  color: '#F8FAFC',
                  fontSize: '13px',
                }}
              >
                {selectedClass.arms.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Date Picker & Quick Shift Buttons */}
          <div>
            <label style={{ fontSize: '11px', color: '#94A3B8', display: 'block', marginBottom: '4px' }}>
              Roll-Call Date
            </label>
            <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
              <button
                onClick={() => handleDateShift(-1)}
                title="Previous day"
                style={{
                  padding: '8px 10px',
                  backgroundColor: '#0F172A',
                  border: '1px solid #334155',
                  borderRadius: '6px',
                  color: '#94A3B8',
                  cursor: 'pointer',
                }}
              >
                <ChevronLeft size={16} />
              </button>
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                style={{
                  padding: '8px 12px',
                  backgroundColor: '#0F172A',
                  border: '1px solid #334155',
                  borderRadius: '6px',
                  color: '#F8FAFC',
                  fontSize: '13px',
                }}
              />
              <button
                onClick={() => handleDateShift(1)}
                title="Next day"
                style={{
                  padding: '8px 10px',
                  backgroundColor: '#0F172A',
                  border: '1px solid #334155',
                  borderRadius: '6px',
                  color: '#94A3B8',
                  cursor: 'pointer',
                }}
              >
                <ChevronRight size={16} />
              </button>
              <button
                onClick={() => setSelectedDate(new Date().toISOString().substring(0, 10))}
                style={{
                  padding: '8px 12px',
                  backgroundColor: '#1E293B',
                  border: '1px solid #334155',
                  borderRadius: '6px',
                  color: '#38BDF8',
                  fontSize: '12px',
                  fontWeight: 600,
                  cursor: 'pointer',
                  marginLeft: '4px',
                }}
              >
                Today
              </button>
            </div>
          </div>
        </div>

        {/* Global Error Banner if any */}
        {globalError && (
          <div
            style={{
              padding: '12px 16px',
              backgroundColor: 'rgba(239, 68, 68, 0.15)',
              border: '1px solid #EF4444',
              borderRadius: '8px',
              color: '#FCA5A5',
              fontSize: '13px',
            }}
          >
            {globalError}
          </div>
        )}
      </div>

      {/* Workspace Tabs Navigation */}
      <div
        style={{
          display: 'flex',
          gap: '12px',
          borderBottom: '1px solid #1E293B',
          marginBottom: '24px',
        }}
      >
        <button
          onClick={() => setActiveTab('matrix')}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            padding: '12px 20px',
            fontSize: '14px',
            fontWeight: 700,
            background: 'none',
            border: 'none',
            borderBottom: activeTab === 'matrix' ? '2px solid #38BDF8' : '2px solid transparent',
            color: activeTab === 'matrix' ? '#38BDF8' : '#94A3B8',
            cursor: 'pointer',
          }}
        >
          <Calendar size={18} />
          <span>Roll-Call Matrix</span>
        </button>

        <button
          onClick={() => setActiveTab('analytics')}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            padding: '12px 20px',
            fontSize: '14px',
            fontWeight: 700,
            background: 'none',
            border: 'none',
            borderBottom: activeTab === 'analytics' ? '2px solid #38BDF8' : '2px solid transparent',
            color: activeTab === 'analytics' ? '#38BDF8' : '#94A3B8',
            cursor: 'pointer',
          }}
        >
          <BarChart2 size={18} />
          <span>Attendance Analytics</span>
        </button>

        {!isWardOrStudent && (
        <button
          onClick={() => setActiveTab('history')}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            padding: '12px 20px',
            fontSize: '14px',
            fontWeight: 700,
            background: 'none',
            border: 'none',
            borderBottom: activeTab === 'history' ? '2px solid #38BDF8' : '2px solid transparent',
            color: activeTab === 'history' ? '#38BDF8' : '#94A3B8',
            cursor: 'pointer',
          }}
        >
          <History size={18} />
          <span>Register History</span>
        </button>
        )}
      </div>

      {/* Main Tab Views */}
      <div>
        {/* TAB 1: ROLL-CALL MATRIX */}
        {activeTab === 'matrix' && (
          <>
            {loadingRegister ? (
              <div style={{ textAlign: 'center', padding: '60px', color: '#94A3B8' }}>
                Loading roll-call register...
              </div>
            ) : isWardOrStudent ? (
              <div
                style={{
                  backgroundColor: '#1E293B',
                  borderRadius: '8px',
                  padding: '32px',
                  textAlign: 'center',
                  border: '1px solid #334155',
                }}
              >
                <Shield size={40} style={{ color: '#F59E0B', margin: '0 auto 12px' }} />
                <h3 style={{ margin: 0, fontSize: '18px', fontWeight: 700 }}>
                  Attendance Roll-Call Restricted
                </h3>
                <p style={{ margin: '8px 0 16px', color: '#94A3B8', fontSize: '13px' }}>
                  Students and guardians cannot take or submit attendance registers. Switch to the
                  Attendance Analytics tab to view your recorded attendance rate.
                </p>
                <button
                  onClick={() => setActiveTab('analytics')}
                  style={{
                    padding: '8px 16px',
                    backgroundColor: '#0284C7',
                    border: 'none',
                    borderRadius: '6px',
                    color: '#F8FAFC',
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  View My Attendance Analytics
                </button>
              </div>
            ) : (
              <AttendanceRollCallMatrix
                students={students}
                registerId={registerId}
                registerStatus={registerStatus}
                registerDate={selectedDate}
                classNameStr={classNameDisplay}
                saveStatus={saveStatus}
                saveError={saveError}
                isAdmin={isAdmin && !isReadOnlySupportMode}
                isTeacher={isTeacher && !isReadOnlySupportMode}
                auditLogs={auditLogs}
                onStatusChange={handleStatusChange}
                onBulkMark={handleBulkMark}
                onSaveDraft={handleSaveDraft}
                onFinalize={handleFinalize}
                onReopen={handleReopen}
                onRefreshAuditLogs={handleRefreshAuditLogs}
              />
            )}
          </>
        )}

        {/* TAB 2: ATTENDANCE ANALYTICS */}
        {activeTab === 'analytics' && (
          <AttendanceAnalyticsView
            schoolId={selectedSchoolId}
            academicYearId={selectedYearId}
            termId={selectedTermId}
            classId={selectedClassId}
            classArmId={selectedArmId || undefined}
            userRole={
              isAdmin
                ? 'SCHOOL_ADMIN'
                : isTeacher
                ? 'TEACHER'
                : isGuardian
                ? 'GUARDIAN'
                : 'STUDENT'
            }
            onOpenPolicyModal={() => setIsPolicyModalOpen(true)}
          />
        )}

        {/* TAB 3: REGISTER HISTORY */}
        {activeTab === 'history' && !isWardOrStudent && (
          <AttendanceHistoryView
            schoolId={selectedSchoolId}
            academicYearId={selectedYearId}
            termId={selectedTermId}
            classId={selectedClassId}
            classArmId={selectedArmId || undefined}
            onSelectRegister={handleSelectHistoricalRegister}
            onViewAudit={handleViewAuditFromHistory}
          />
        )}
      </div>

      {/* Policy Change Modal */}
      {isAdmin && (
        <AttendancePolicyModal
          isOpen={isPolicyModalOpen}
          schoolId={selectedSchoolId}
          currentPolicy={schoolPolicy}
          onClose={() => setIsPolicyModalOpen(false)}
          onPolicyUpdated={(newPolicy) => setSchoolPolicy(newPolicy)}
        />
      )}

      {/* Standalone Audit Modal for History tab */}
      {isAuditModalOpen && (
        <AttendanceAuditModal
          isOpen={isAuditModalOpen}
          registerDate={selectedDate}
          classNameStr={classNameDisplay}
          logs={auditLogs}
          onClose={() => {
            setIsAuditModalOpen(false);
            setAuditRegisterId(null);
          }}
        />
      )}
    </div>
  );
}

export default function AttendancePage() {
  return (
    <Suspense
      fallback={
        <div style={{ padding: '60px', textAlign: 'center', color: '#94A3B8' }}>
          Loading Attendance Workspace...
        </div>
      }
    >
      <AttendanceWorkspaceContent />
    </Suspense>
  );
}

