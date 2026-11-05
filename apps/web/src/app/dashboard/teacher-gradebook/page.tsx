'use client';

import React, { useState, useEffect, useMemo, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuth, WorkspaceItem, TenantWorkspace } from '@/context/auth-context';
import { apiFetch } from '@/lib/api-client';
import { GradebookScoreMatrix } from '@/components/gradebook/GradebookScoreMatrix';
import {
  BookOpen,
  Calendar,
  Layers,
  GraduationCap,
  Users,
  AlertCircle,
  ShieldAlert,
  Loader2,
  RefreshCw,
  ChevronRight,
  Filter,
  CheckCircle2,
  Lock,
} from 'lucide-react';

interface AcademicTermItem {
  id: string;
  name: string;
  isCurrent: boolean;
}

interface AcademicYearItem {
  id: string;
  name: string;
  isCurrent: boolean;
  terms: AcademicTermItem[];
}

interface ClassArmItem {
  id: string;
  name: string;
  code: string;
}

interface ClassItem {
  id: string;
  name: string;
  code: string;
  arms: ClassArmItem[];
}

interface SubjectItem {
  id: string;
  name: string;
  code: string;
}

interface AssignmentSummary {
  academicYearId: string;
  classId: string;
  classArmId: string | null;
  subjectId: string;
  role: string;
}

interface ContextOptionsData {
  isAdmin: boolean;
  academicYears: AcademicYearItem[];
  classes: ClassItem[];
  subjects: SubjectItem[];
  assignments?: AssignmentSummary[];
}

function TeacherGradebookContent() {
  const { user, activeWorkspace, workspaces, isLoading: authLoading, isAuthenticated } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();

  // Route auth check
  useEffect(() => {
    if (!authLoading && !isAuthenticated) {
      router.push('/login');
    }
  }, [authLoading, isAuthenticated, router]);

  // Discover available schools for current user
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

  // Discover school ID
  const defaultSchoolId = useMemo(() => {
    return (
      searchParams.get('schoolId') ||
      activeWorkspace?.schoolId ||
      user?.schoolId ||
      availableSchools[0]?.id ||
      ''
    );
  }, [searchParams, activeWorkspace, user, availableSchools]);

  const [selectedSchoolId, setSelectedSchoolId] = useState<string>(defaultSchoolId);
  const [contextData, setContextData] = useState<ContextOptionsData | null>(null);
  const [loadingOptions, setLoadingOptions] = useState<boolean>(true);
  const [optionsError, setOptionsError] = useState<string | null>(null);

  // Selected Academic Context
  const [selectedYearId, setSelectedYearId] = useState<string>('');
  const [selectedTermId, setSelectedTermId] = useState<string>('');
  const [selectedClassId, setSelectedClassId] = useState<string>('');
  const [selectedArmId, setSelectedArmId] = useState<string>(''); // '' = none or class-wide
  const [selectedSubjectId, setSelectedSubjectId] = useState<string>('');

  // Sync selectedSchoolId with defaultSchoolId if initially blank
  useEffect(() => {
    if (!selectedSchoolId && defaultSchoolId) {
      setSelectedSchoolId(defaultSchoolId);
    }
  }, [selectedSchoolId, defaultSchoolId]);

  // Fetch Context Options from Server
  const fetchContextOptions = async (schoolId: string) => {
    if (!schoolId) return;
    setLoadingOptions(true);
    setOptionsError(null);
    try {
      const res = await apiFetch(`/api/v1/academics/teacher-gradebook/context-options?schoolId=${schoolId}`);
      if (res.success && res.data) {
        const data: ContextOptionsData = res.data;
        setContextData(data);

        // Pre-select current academic year and term
        const currentYear = data.academicYears.find((y) => y.isCurrent) || data.academicYears[0];
        if (currentYear) {
          setSelectedYearId(currentYear.id);
          const currentTerm = currentYear.terms.find((t) => t.isCurrent) || currentYear.terms[0];
          if (currentTerm) {
            setSelectedTermId(currentTerm.id);
          }
        }
      } else {
        setOptionsError(res.message || 'Failed to load gradebook context options');
      }
    } catch (err: any) {
      setOptionsError(err.message || 'Error communicating with server');
    } finally {
      setLoadingOptions(false);
    }
  };

  useEffect(() => {
    if (selectedSchoolId) {
      fetchContextOptions(selectedSchoolId);
    }
  }, [selectedSchoolId]);

  // Selected Year Object
  const selectedYear = useMemo(() => {
    return contextData?.academicYears.find((y) => y.id === selectedYearId) || null;
  }, [contextData, selectedYearId]);

  // Terms for selected year
  const availableTerms = useMemo(() => {
    return selectedYear?.terms || [];
  }, [selectedYear]);

  // Update selectedTermId if current term not in available terms
  useEffect(() => {
    if (availableTerms.length > 0) {
      const stillValid = availableTerms.some((t) => t.id === selectedTermId);
      if (!stillValid) {
        const cur = availableTerms.find((t) => t.isCurrent) || availableTerms[0];
        setSelectedTermId(cur.id);
      }
    } else {
      setSelectedTermId('');
    }
  }, [availableTerms, selectedTermId]);

  // Filtered Classes
  const availableClasses = useMemo(() => {
    if (!contextData) return [];
    if (contextData.isAdmin) {
      return contextData.classes;
    }
    // For teachers: classes assigned in the selected year
    const allowedClassIds = new Set(
      (contextData.assignments || [])
        .filter((a) => !selectedYearId || a.academicYearId === selectedYearId)
        .map((a) => a.classId)
    );
    return contextData.classes.filter((c) => allowedClassIds.has(c.id));
  }, [contextData, selectedYearId]);

  // Selected Class Object
  const selectedClass = useMemo(() => {
    return availableClasses.find((c) => c.id === selectedClassId) || null;
  }, [availableClasses, selectedClassId]);

  // Reset class selection if selectedClassId is no longer valid
  useEffect(() => {
    if (selectedClassId && !availableClasses.some((c) => c.id === selectedClassId)) {
      setSelectedClassId('');
      setSelectedArmId('');
      setSelectedSubjectId('');
    }
  }, [availableClasses, selectedClassId]);

  // Available Arms for the selected class
  const classHasArms = Boolean(selectedClass && selectedClass.arms && selectedClass.arms.length > 0);

  const availableArms = useMemo(() => {
    if (!selectedClass || !classHasArms) return [];
    if (contextData?.isAdmin) {
      return selectedClass.arms;
    }
    // For teachers: arms assigned for this class and year
    const matchingAssignments = (contextData?.assignments || []).filter(
      (a) =>
        (!selectedYearId || a.academicYearId === selectedYearId) &&
        a.classId === selectedClass.id
    );
    const hasClassWide = matchingAssignments.some((a) => a.classArmId === null);
    if (hasClassWide) {
      return selectedClass.arms;
    }
    const allowedArmIds = new Set(matchingAssignments.map((a) => a.classArmId).filter(Boolean));
    return selectedClass.arms.filter((arm) => allowedArmIds.has(arm.id));
  }, [selectedClass, classHasArms, contextData, selectedYearId]);

  // Available Subjects
  const availableSubjects = useMemo(() => {
    if (!contextData) return [];
    if (contextData.isAdmin) {
      return contextData.subjects;
    }
    // For teachers: subjects assigned for this year, class, and arm
    const matching = (contextData.assignments || []).filter((a) => {
      const yearMatch = !selectedYearId || a.academicYearId === selectedYearId;
      const classMatch = !selectedClassId || a.classId === selectedClassId;
      const armMatch =
        !classHasArms ||
        !selectedArmId ||
        a.classArmId === null ||
        a.classArmId === selectedArmId;
      return yearMatch && classMatch && armMatch;
    });
    const allowedSubjectIds = new Set(matching.map((a) => a.subjectId));
    return contextData.subjects.filter((s) => allowedSubjectIds.has(s.id));
  }, [contextData, selectedYearId, selectedClassId, selectedArmId, classHasArms]);

  // Reset subject if no longer valid
  useEffect(() => {
    if (selectedSubjectId && !availableSubjects.some((s) => s.id === selectedSubjectId)) {
      setSelectedSubjectId('');
    }
  }, [availableSubjects, selectedSubjectId]);

  // Selected Subject Object
  const selectedSubject = useMemo(() => {
    return availableSubjects.find((s) => s.id === selectedSubjectId) || null;
  }, [availableSubjects, selectedSubjectId]);

  // Selected Arm Object
  const selectedArm = useMemo(() => {
    return availableArms.find((a) => a.id === selectedArmId) || null;
  }, [availableArms, selectedArmId]);

  // Validation: are all required selectors chosen?
  const isContextComplete = Boolean(
    selectedSchoolId &&
      selectedYearId &&
      selectedTermId &&
      selectedClassId &&
      selectedSubjectId &&
      (!classHasArms || selectedArmId !== '')
  );

  return (
    <div style={{ padding: '1.5rem', maxWidth: '1440px', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      {/* HEADER & BREADCRUMB */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.85rem', color: '#94A3B8', marginBottom: '0.35rem' }}>
            <span style={{ cursor: 'pointer', transition: 'color 0.15s ease' }} onClick={() => router.push('/dashboard')}>
              Dashboard
            </span>
            <ChevronRight size={14} />
            <span style={{ color: 'var(--teal-primary, #14B8A6)', fontWeight: 600 }}>
              Teacher Gradebook Portal
            </span>
          </div>
          <h1 style={{ fontSize: '1.65rem', fontWeight: 800, color: 'var(--text-primary, #F8FAFC)', display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            Academic Score Entry Gradebook
            <span
              style={{
                fontSize: '0.75rem',
                fontWeight: 700,
                padding: '3px 8px',
                borderRadius: '6px',
                background: contextData?.isAdmin ? 'rgba(217, 119, 6, 0.2)' : 'rgba(20, 184, 166, 0.2)',
                color: contextData?.isAdmin ? '#FBBF24' : '#2DD4BF',
                border: contextData?.isAdmin ? '1px solid rgba(217, 119, 6, 0.4)' : '1px solid rgba(20, 184, 166, 0.4)',
              }}
            >
              {contextData?.isAdmin ? 'Administrator Mode' : 'Teacher Mode'}
            </span>
          </h1>
          <p style={{ color: '#94A3B8', fontSize: '0.9rem', marginTop: '0.2rem' }}>
            {contextData?.isAdmin
              ? 'Institutional score entry, supervision, and paper examination management across active cohorts.'
              : 'Direct score recording, paper examination entry, and draft gradebook submission for your assigned cohorts.'}
          </p>
        </div>

        {/* REFRESH / ACTION BUTTONS */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <button
            type="button"
            id="btn-refresh-gradebook-options"
            onClick={() => fetchContextOptions(selectedSchoolId)}
            className="btn-secondary"
            disabled={loadingOptions}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.4rem',
              padding: '0.5rem 0.85rem',
              fontSize: '0.82rem',
              borderRadius: '8px',
            }}
            title="Reload Academic Context Options"
          >
            <RefreshCw size={15} className={loadingOptions ? 'animate-spin' : ''} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* SELECTORS CARD (FILTER BAR) */}
      <div
        id="gradebook-context-filter-bar"
        className="glass-panel"
        style={{
          padding: '1.25rem 1.5rem',
          borderRadius: '12px',
          background: 'rgba(15, 23, 42, 0.65)',
          border: '1px solid rgba(255, 255, 255, 0.1)',
          display: 'flex',
          flexDirection: 'column',
          gap: '1rem',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: '#F1F5F9', fontWeight: 700, fontSize: '0.95rem' }}>
          <Filter size={18} color="var(--gold-primary, #F59E0B)" />
          <span>Academic Context & Cohort Selection</span>
        </div>

        {/* SELECTORS GRID */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
            gap: '1rem',
          }}
        >
          {/* 1. School Selector (if multi-school) */}
          {availableSchools.length > 1 && (
            <div>
              <label
                htmlFor="select-gradebook-school"
                style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: '#94A3B8', marginBottom: '0.35rem' }}
              >
                School / Institution
              </label>
              <select
                id="select-gradebook-school"
                value={selectedSchoolId}
                onChange={(e) => {
                  setSelectedSchoolId(e.target.value);
                  setSelectedClassId('');
                  setSelectedArmId('');
                  setSelectedSubjectId('');
                }}
                style={{
                  width: '100%',
                  padding: '0.55rem 0.75rem',
                  borderRadius: '8px',
                  backgroundColor: '#1E293B',
                  color: '#F8FAFC',
                  border: '1px solid rgba(255, 255, 255, 0.15)',
                  fontSize: '0.85rem',
                  outline: 'none',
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

          {/* 2. Academic Year Selector */}
          <div>
            <label
              htmlFor="select-gradebook-year"
              style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: '#94A3B8', marginBottom: '0.35rem' }}
            >
              Academic Year
            </label>
            <select
              id="select-gradebook-year"
              value={selectedYearId}
              disabled={loadingOptions || !contextData || contextData.academicYears.length === 0}
              onChange={(e) => setSelectedYearId(e.target.value)}
              style={{
                width: '100%',
                padding: '0.55rem 0.75rem',
                borderRadius: '8px',
                backgroundColor: '#1E293B',
                color: '#F8FAFC',
                border: '1px solid rgba(255, 255, 255, 0.15)',
                fontSize: '0.85rem',
                outline: 'none',
              }}
            >
              {contextData?.academicYears.map((y) => (
                <option key={y.id} value={y.id}>
                  {y.name} {y.isCurrent ? '• Current' : ''}
                </option>
              ))}
            </select>
          </div>

          {/* 3. Term Selector */}
          <div>
            <label
              htmlFor="select-gradebook-term"
              style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: '#94A3B8', marginBottom: '0.35rem' }}
            >
              Academic Term
            </label>
            <select
              id="select-gradebook-term"
              value={selectedTermId}
              disabled={loadingOptions || availableTerms.length === 0}
              onChange={(e) => setSelectedTermId(e.target.value)}
              style={{
                width: '100%',
                padding: '0.55rem 0.75rem',
                borderRadius: '8px',
                backgroundColor: '#1E293B',
                color: '#F8FAFC',
                border: '1px solid rgba(255, 255, 255, 0.15)',
                fontSize: '0.85rem',
                outline: 'none',
              }}
            >
              {availableTerms.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} {t.isCurrent ? '• Active' : ''}
                </option>
              ))}
            </select>
          </div>

          {/* 4. Class Selector */}
          <div>
            <label
              htmlFor="select-gradebook-class"
              style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: '#94A3B8', marginBottom: '0.35rem' }}
            >
              Class Cohort
            </label>
            <select
              id="select-gradebook-class"
              value={selectedClassId}
              disabled={loadingOptions || availableClasses.length === 0}
              onChange={(e) => {
                setSelectedClassId(e.target.value);
                setSelectedArmId('');
              }}
              style={{
                width: '100%',
                padding: '0.55rem 0.75rem',
                borderRadius: '8px',
                backgroundColor: '#1E293B',
                color: '#F8FAFC',
                border: '1px solid rgba(255, 255, 255, 0.15)',
                fontSize: '0.85rem',
                outline: 'none',
              }}
            >
              <option value="">-- Choose Class --</option>
              {availableClasses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.code})
                </option>
              ))}
            </select>
          </div>

          {/* 5. Class Arm Selector (Conditional) */}
          {classHasArms && (
            <div>
              <label
                htmlFor="select-gradebook-arm"
                style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: '#94A3B8', marginBottom: '0.35rem' }}
              >
                Class Arm
              </label>
              <select
                id="select-gradebook-arm"
                value={selectedArmId}
                disabled={loadingOptions || !selectedClassId || availableArms.length === 0}
                onChange={(e) => setSelectedArmId(e.target.value)}
                style={{
                  width: '100%',
                  padding: '0.55rem 0.75rem',
                  borderRadius: '8px',
                  backgroundColor: '#1E293B',
                  color: '#F8FAFC',
                  border: '1px solid rgba(255, 255, 255, 0.15)',
                  fontSize: '0.85rem',
                  outline: 'none',
                }}
              >
                <option value="">-- Choose Arm --</option>
                {availableArms.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({a.code})
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* 6. Subject Selector */}
          <div>
            <label
              htmlFor="select-gradebook-subject"
              style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: '#94A3B8', marginBottom: '0.35rem' }}
            >
              Subject
            </label>
            <select
              id="select-gradebook-subject"
              value={selectedSubjectId}
              disabled={loadingOptions || !selectedClassId || availableSubjects.length === 0}
              onChange={(e) => setSelectedSubjectId(e.target.value)}
              style={{
                width: '100%',
                padding: '0.55rem 0.75rem',
                borderRadius: '8px',
                backgroundColor: '#1E293B',
                color: '#F8FAFC',
                border: '1px solid rgba(255, 255, 255, 0.15)',
                fontSize: '0.85rem',
                outline: 'none',
              }}
            >
              <option value="">-- Choose Subject --</option>
              {availableSubjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.code})
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* BODY VIEW CONTAINER */}
      {loadingOptions ? (
        <div
          id="gradebook-portal-loading"
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '5rem 2rem',
            color: '#94A3B8',
            gap: '1rem',
          }}
        >
          <Loader2 size={36} className="animate-spin" color="var(--teal-primary, #14B8A6)" />
          <p style={{ fontSize: '0.95rem', fontWeight: 600 }}>Loading academic context and permissions...</p>
        </div>
      ) : optionsError ? (
        <div
          id="gradebook-portal-error"
          style={{
            padding: '2rem',
            borderRadius: '12px',
            backgroundColor: 'rgba(239, 68, 68, 0.1)',
            border: '1px solid rgba(239, 68, 68, 0.3)',
            display: 'flex',
            alignItems: 'center',
            gap: '1rem',
            color: '#FCA5A5',
          }}
        >
          <AlertCircle size={32} color="#EF4444" style={{ flexShrink: 0 }} />
          <div>
            <h3 style={{ fontSize: '1.05rem', fontWeight: 700, color: '#F87171' }}>
              Failed to load gradebook context
            </h3>
            <p style={{ fontSize: '0.85rem', color: '#CBD5E1', marginTop: '0.25rem' }}>
              {optionsError}
            </p>
          </div>
        </div>
      ) : !contextData?.isAdmin && contextData?.classes.length === 0 ? (
        /* Teacher without assignments state */
        <div
          id="gradebook-portal-no-assignments"
          className="glass-panel"
          style={{
            padding: '4rem 2rem',
            textAlign: 'center',
            borderRadius: '12px',
            backgroundColor: 'rgba(15, 23, 42, 0.65)',
            border: '1px solid rgba(255, 255, 255, 0.1)',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: '1.25rem',
          }}
        >
          <div
            style={{
              width: '64px',
              height: '64px',
              borderRadius: '16px',
              backgroundColor: 'rgba(245, 158, 11, 0.15)',
              border: '1px solid rgba(245, 158, 11, 0.35)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#FBBF24',
            }}
          >
            <ShieldAlert size={32} />
          </div>
          <div>
            <h3 style={{ fontSize: '1.2rem', fontWeight: 700, color: '#F8FAFC' }}>
              No Active Teaching Assignments Found
            </h3>
            <p style={{ color: '#94A3B8', fontSize: '0.9rem', maxWidth: '520px', margin: '0.5rem auto 0' }}>
              You do not currently hold active pedagogical assignments for this school. Please contact your
              school administrator to assign you to class cohorts and subjects.
            </p>
          </div>
          <button
            type="button"
            onClick={() => router.push('/dashboard/teacher-assignments')}
            className="btn-primary"
            style={{ padding: '0.65rem 1.25rem', fontSize: '0.85rem' }}
          >
            View Teaching Assignments
          </button>
        </div>
      ) : !isContextComplete ? (
        /* Prompt user to complete selector choices */
        <div
          id="gradebook-portal-unselected"
          className="glass-panel"
          style={{
            padding: '4rem 2rem',
            textAlign: 'center',
            borderRadius: '12px',
            backgroundColor: 'rgba(15, 23, 42, 0.45)',
            border: '1px dashed rgba(255, 255, 255, 0.15)',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: '1rem',
          }}
        >
          <div
            style={{
              width: '56px',
              height: '56px',
              borderRadius: '14px',
              backgroundColor: 'rgba(20, 184, 166, 0.15)',
              border: '1px solid rgba(20, 184, 166, 0.35)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#2DD4BF',
            }}
          >
            <BookOpen size={28} />
          </div>
          <div>
            <h3 style={{ fontSize: '1.15rem', fontWeight: 700, color: '#F8FAFC' }}>
              Select an Academic Cohort to Load Gradebook
            </h3>
            <p style={{ color: '#94A3B8', fontSize: '0.88rem', maxWidth: '480px', margin: '0.4rem auto 0' }}>
              Choose a Class Cohort{classHasArms ? ', Class Arm,' : ''} and Subject from the selectors above
              to inspect assessment components, enter paper examination marks, and record student scores.
            </p>
          </div>
        </div>
      ) : (
        /* ACTIVE MATRIX STATE: EMBED AUTHORITATIVE GRADEBOOK SCORE MATRIX */
        <div id="gradebook-portal-active-matrix" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          <GradebookScoreMatrix
            schoolId={selectedSchoolId}
            academicYearId={selectedYearId}
            termId={selectedTermId}
            classId={selectedClassId}
            classArmId={selectedArmId || null}
            subjectId={selectedSubjectId}
            className={selectedClass?.name}
            classArmName={selectedArm?.name}
            subjectName={selectedSubject?.name}
            subjectCode={selectedSubject?.code}
            academicYearName={selectedYear?.name}
            termName={availableTerms.find((t) => t.id === selectedTermId)?.name}
          />
        </div>
      )}
    </div>
  );
}

export default function TeacherGradebookPage() {
  return (
    <Suspense fallback={<div style={{ padding: '3rem', textAlign: 'center', color: '#94A3B8' }}>Loading Gradebook Portal...</div>}>
      <TeacherGradebookContent />
    </Suspense>
  );
}
