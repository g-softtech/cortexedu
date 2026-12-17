'use client';

import React, { useState, useEffect, useCallback, useMemo, Suspense } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import { Printer, Download, Users, FileText, RefreshCw, AlertCircle, Sparkles } from 'lucide-react';
import { SchoolReportCard, StudentReportCardData } from '@/components/report-card/SchoolReportCard';
import { useAuth, WorkspaceItem, TenantWorkspace } from '@/context/auth-context';
import { ReadOnlyGuard } from '@/components/read-only-guard';
import { apiFetch } from '@/lib/api-client';

interface YearOption {
  id: string;
  name: string;
  isCurrent: boolean;
  terms: Array<{ id: string; name: string; termNumber: number; isCurrent: boolean }>;
}

interface ClassOption {
  id: string;
  name: string;
  arms: Array<{ id: string; name: string }>;
}

interface StudentOption {
  id: string;
  studentNumber: string;
  firstName: string;
  lastName: string;
}

function ReportCardsContent() {
  const searchParams = useSearchParams();
  const querySchoolId = searchParams.get('schoolId') || '';
  const router = useRouter();
  const { user, activeWorkspace, workspaces, isLoading: authLoading, isAuthenticated, isReadOnlySupportMode } = useAuth();

  const roles = useMemo(() => {
    const list = [...(user?.roles || [])];
    if (activeWorkspace?.roles) {
      for (const r of activeWorkspace.roles) {
        if (!list.includes(r)) list.push(r);
      }
    }
    return list;
  }, [user, activeWorkspace]);

  const isAdmin = user?.platformRole === 'SUPER_ADMIN' || roles.includes('TENANT_ADMIN') || roles.includes('SCHOOL_ADMIN');
  const isGuardian = user?.platformRole === 'GUARDIAN' || roles.includes('GUARDIAN');
  const isStudent = user?.platformRole === 'STUDENT' || roles.includes('STUDENT');
  const isWardOrStudent = !isAdmin && (isGuardian || isStudent);

  // Redirect unauthenticated visitors to login
  useEffect(() => {
    if (!authLoading && (!isAuthenticated || !user)) {
      router.push('/login');
    }
  }, [authLoading, isAuthenticated, user, router]);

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

  // Selector state
  const [years, setYears] = useState<YearOption[]>([]);
  const [classes, setClasses] = useState<ClassOption[]>([]);
  const [students, setStudents] = useState<StudentOption[]>([]);

  const [selectedYearId, setSelectedYearId] = useState<string>('');
  const [selectedTermId, setSelectedTermId] = useState<string>('');
  const [selectedClassId, setSelectedClassId] = useState<string>('');
  const [selectedArmId, setSelectedArmId] = useState<string>('');
  const [selectedStudentId, setSelectedStudentId] = useState<string>(isWardOrStudent ? '' : 'ALL');

  // Loading & Data state
  const [loadingSelectors, setLoadingSelectors] = useState<boolean>(false);
  const [loadingReport, setLoadingReport] = useState<boolean>(false);
  const [generatingComments, setGeneratingComments] = useState<boolean>(false);
  const [commentSuccessMsg, setCommentSuccessMsg] = useState<string | null>(null);
  const [reportCards, setReportCards] = useState<StudentReportCardData[]>([]);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // 2. Fetch Academic Years & Classes when School changes
  useEffect(() => {
    if (!selectedSchoolId) return;

    const fetchContext = async () => {
      setLoadingSelectors(true);
      try {
        const [yearsRes, classesRes] = await Promise.all([
          apiFetch(`/api/v1/academics/years?schoolId=${selectedSchoolId}`),
          apiFetch(`/api/v1/academics/classes?schoolId=${selectedSchoolId}`),
        ]);

        if (yearsRes.success && yearsRes.data) {
          setYears(yearsRes.data);
          const currentYear = yearsRes.data.find((y: any) => y.isCurrent) || yearsRes.data[0];
          if (currentYear) {
            setSelectedYearId(currentYear.id);
            const currentTerm = currentYear.terms?.find((t: any) => t.isCurrent) || currentYear.terms?.[0];
            if (currentTerm) setSelectedTermId(currentTerm.id);
          }
        }

        if (classesRes.success && classesRes.data) {
          setClasses(classesRes.data);
          if (classesRes.data.length > 0) {
            setSelectedClassId(classesRes.data[0].id);
          }
        }
      } catch (err: any) {
        setErrorMessage('Failed to load academic context selectors.');
      } finally {
        setLoadingSelectors(false);
      }
    };

    fetchContext();
  }, [selectedSchoolId]);

  // 3. Fetch Authorized Students
  useEffect(() => {
    if (!selectedSchoolId) return;

    if (isWardOrStudent) {
      // Guardian or Student: Fetch strictly their linked wards/profile
      const fetchMyStudents = async () => {
        try {
          const res = await apiFetch<any[]>(
            `/api/v1/academics/report-cards/my-students?schoolId=${selectedSchoolId}`
          );
          if (res.success && res.data && res.data.length > 0) {
            const wardList = res.data.map((w: any) => ({
              id: w.id,
              studentNumber: w.studentNumber,
              firstName: w.firstName,
              lastName: w.lastName,
              classId: w.classId,
              classArmId: w.classArmId,
              academicYearId: w.academicYearId,
            }));
            setStudents(wardList);
            setSelectedStudentId(wardList[0].id);
            if (wardList[0].classId) setSelectedClassId(wardList[0].classId);
            if (wardList[0].classArmId) setSelectedArmId(wardList[0].classArmId);
            if (wardList[0].academicYearId) setSelectedYearId(wardList[0].academicYearId);
          } else {
            setStudents([]);
            setErrorMessage('No linked student profiles found for this account.');
          }
        } catch (err: any) {
          setStudents([]);
          setErrorMessage(err.message || 'Failed to resolve student identity.');
        }
      };

      fetchMyStudents();
    } else {
      // Staff / Admin: Fetch enrolled students for selected Class / Arm
      if (!selectedYearId || !selectedClassId) return;

      const fetchStudents = async () => {
        try {
          const armParam = selectedArmId ? `&classArmId=${selectedArmId}` : '';
          const res = await apiFetch(
            `/api/v1/academics/classes/${selectedClassId}/roster?schoolId=${selectedSchoolId}&academicYearId=${selectedYearId}${armParam}&limit=100`
          );
          if (res.success && res.data) {
            const items = (res.data as any).items || (Array.isArray(res.data) ? res.data : []);
            const studentList: StudentOption[] = items.map((e: any) => ({
              id: e.student?.id || e.id,
              studentNumber: e.student?.studentNumber || e.studentNumber || '',
              firstName: e.student?.firstName || e.firstName || '',
              lastName: e.student?.lastName || e.lastName || '',
            }));
            setStudents(studentList);
            setSelectedStudentId('ALL');
          }
        } catch (err) {
          setStudents([]);
        }
      };

      fetchStudents();
    }
  }, [selectedSchoolId, selectedYearId, selectedClassId, selectedArmId, isWardOrStudent]);

  // 4. Fetch Report Card Data
  const fetchReportCards = useCallback(async () => {
    if (!selectedSchoolId || !selectedYearId || !selectedTermId || !selectedClassId) return;

    setLoadingReport(true);
    setErrorMessage(null);
    try {
      if (selectedStudentId !== 'ALL') {
        // Individual Report Card
        const res = await apiFetch(
          `/api/v1/academics/report-cards/student/${selectedStudentId}?schoolId=${selectedSchoolId}&academicYearId=${selectedYearId}&termId=${selectedTermId}`
        );
        if (res.success && res.data) {
          setReportCards([res.data]);
        } else {
          setErrorMessage(res.message || 'Failed to load student report card.');
          setReportCards([]);
        }
      } else {
        // Guardians and students are strictly unauthorized for cohort-wide batch requests
        if (isWardOrStudent) {
          setErrorMessage('Please select a student record to view.');
          setReportCards([]);
          return;
        }

        // Cohort Batch Report Cards
        const armParam = selectedArmId ? `&classArmId=${selectedArmId}` : '';
        const res = await apiFetch(
          `/api/v1/academics/report-cards/cohort?schoolId=${selectedSchoolId}&academicYearId=${selectedYearId}&termId=${selectedTermId}&classId=${selectedClassId}${armParam}`
        );
        if (res.success && res.data) {
          setReportCards(res.data);
          if (res.data.length === 0) {
            setErrorMessage('No active student report cards found for this cohort.');
          }
        } else {
          setErrorMessage(res.message || 'Failed to load cohort report cards.');
          setReportCards([]);
        }
      }
    } catch (err: any) {
      setErrorMessage(err.message || 'Error communicating with report cards service.');
      setReportCards([]);
    } finally {
      setLoadingReport(false);
    }
  }, [selectedSchoolId, selectedYearId, selectedTermId, selectedClassId, selectedArmId, selectedStudentId, isWardOrStudent]);

  useEffect(() => {
    if (selectedSchoolId && selectedYearId && selectedTermId && selectedClassId) {
      if (isWardOrStudent && (!selectedStudentId || selectedStudentId === 'ALL')) {
        return;
      }
      fetchReportCards();
    }
  }, [fetchReportCards, selectedSchoolId, selectedYearId, selectedTermId, selectedClassId, isWardOrStudent, selectedStudentId]);

  // Derived options for selectors
  const activeYearObj = years.find((y) => y.id === selectedYearId);
  const activeTerms = activeYearObj?.terms || [];
  const activeClassObj = classes.find((c) => c.id === selectedClassId);
  const activeArms = activeClassObj?.arms || [];

  const handlePrint = () => {
    window.print();
  };

  const handleGenerateComments = async () => {
    if (!selectedSchoolId || !selectedYearId || !selectedTermId || !selectedClassId) return;
    setGeneratingComments(true);
    setCommentSuccessMsg(null);
    setErrorMessage(null);
    try {
      const res = await apiFetch('/api/v1/academics/report-cards/comments/generate', {
        method: 'POST',
        body: JSON.stringify({
          schoolId: selectedSchoolId,
          academicYearId: selectedYearId,
          termId: selectedTermId,
          classId: selectedClassId,
          classArmId: selectedArmId || undefined,
          studentId: selectedStudentId !== 'ALL' ? selectedStudentId : undefined,
        }),
      });
      if (res.success) {
        setCommentSuccessMsg(res.message || 'Comments successfully evaluated and generated.');
        await fetchReportCards();
      } else {
        setErrorMessage(res.message || 'Failed to generate comments.');
      }
    } catch (err: any) {
      setErrorMessage(err.message || 'Error communicating with comments service.');
    } finally {
      setGeneratingComments(false);
    }
  };

  if (authLoading || !isAuthenticated || !user) {
    return (
      <main style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <p style={{ color: 'var(--text-secondary)' }}>Loading authenticated session...</p>
      </main>
    );
  }

  if (availableSchools.length === 0) {
    return (
      <main style={{ padding: '2rem', maxWidth: '1200px', margin: '0 auto' }}>
        <div style={{
          padding: '1.5rem',
          borderRadius: '0.75rem',
          backgroundColor: 'rgba(239, 68, 68, 0.1)',
          border: '1px solid rgba(239, 68, 68, 0.3)',
          color: '#EF4444',
          display: 'flex',
          alignItems: 'flex-start',
          gap: '0.75rem',
        }}>
          <AlertCircle size={22} style={{ marginTop: '0.1rem', flexShrink: 0 }} />
          <div>
            <h3 style={{ margin: '0 0 0.25rem 0', fontWeight: 700, fontSize: '1rem' }}>No Authorized School Context</h3>
            <p style={{ margin: 0, fontSize: '0.875rem', color: 'var(--text-secondary)' }}>
              No authorized school context was found in your session. Please ensure your account has been granted access to an active school or select an active workspace.
            </p>
          </div>
        </div>
      </main>
    );
  }

  return (
    <>
      {/* Print Specific CSS to ensure clean paginated print without web chrome */}
      <style jsx global>{`
        @media print {
          body {
            background-color: #ffffff !important;
            color: #000000 !important;
          }
          nav, header, aside, .no-print {
            display: none !important;
          }
          .report-card-sheet {
            box-shadow: none !important;
            border: none !important;
            padding: 1.5rem !important;
            max-width: 100% !important;
            margin: 0 !important;
            page-break-after: always !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          .report-card-container {
            padding: 0 !important;
            margin: 0 !important;
          }
        }
      `}</style>

      <div className="report-card-container" style={{ padding: '2rem', maxWidth: '1200px', margin: '0 auto' }}>
        {/* PAGE HEADER */}
        <div className="no-print" style={{ marginBottom: '1.5rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
            <div>
              <h1 style={{ fontSize: '1.75rem', fontWeight: 800, color: 'var(--text-primary)', margin: 0 }}>
                {isGuardian ? 'Ward Terminal Report Card' : isStudent ? 'My Terminal Report Card' : 'Academic Report Cards Portal'}
              </h1>
              <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', marginTop: '0.25rem' }}>
                {isWardOrStudent
                  ? 'Official school-branded academic terminal results and performance card.'
                  : 'Generate, preview, and print school-branded student academic results and terminal performance cards.'}
              </p>
            </div>

            <div style={{ display: 'flex', gap: '0.75rem' }}>
              <button
                id="btn-print-report-card"
                onClick={handlePrint}
                disabled={reportCards.length === 0}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.5rem',
                  padding: '0.6rem 1.25rem',
                  backgroundColor: reportCards.length > 0 ? '#0F172A' : '#94A3B8',
                  color: '#FFFFFF',
                  borderRadius: '0.5rem',
                  border: 'none',
                  fontWeight: 600,
                  fontSize: '0.875rem',
                  cursor: reportCards.length > 0 ? 'pointer' : 'not-allowed',
                }}
              >
                <Printer size={16} />
                <span>Print {isWardOrStudent ? 'Report Card' : selectedStudentId === 'ALL' ? 'Batch Cards' : 'Report Card'}</span>
              </button>

              <button
                id="btn-refresh-report-cards"
                onClick={fetchReportCards}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.5rem',
                  padding: '0.6rem 1rem',
                  backgroundColor: 'var(--bg-card)',
                  color: 'var(--text-primary)',
                  borderRadius: '0.5rem',
                  border: '1px solid var(--border-color)',
                  fontWeight: 600,
                  fontSize: '0.875rem',
                  cursor: 'pointer',
                }}
              >
                <RefreshCw size={16} className={loadingReport ? 'animate-spin' : ''} />
                <span>Refresh</span>
              </button>

              {!isWardOrStudent && !isReadOnlySupportMode && (
                <ReadOnlyGuard>
                <button
                  id="btn-generate-comments"
                  onClick={handleGenerateComments}
                  disabled={generatingComments || !selectedClassId}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.5rem',
                    padding: '0.6rem 1.1rem',
                    backgroundColor: '#039771',
                    color: '#FFFFFF',
                    borderRadius: '0.5rem',
                    border: 'none',
                    fontWeight: 600,
                    fontSize: '0.875rem',
                    cursor: generatingComments || !selectedClassId ? 'not-allowed' : 'pointer',
                  }}
                >
                  <Sparkles size={16} className={generatingComments ? 'animate-spin' : ''} />
                  <span>{generatingComments ? 'Evaluating...' : 'Evaluate & Generate Comments'}</span>
                </button>
                </ReadOnlyGuard>
              )}
            </div>
          </div>
        </div>

        {/* COMMENT SUCCESS BANNER */}
        {commentSuccessMsg && (
          <div
            className="no-print"
            style={{
              padding: '0.85rem 1.25rem',
              borderRadius: '0.5rem',
              backgroundColor: 'rgba(3, 151, 113, 0.1)',
              border: '1px solid rgba(3, 151, 113, 0.3)',
              color: '#039771',
              display: 'flex',
              alignItems: 'center',
              gap: '0.75rem',
              marginBottom: '1.5rem',
              fontSize: '0.875rem',
              fontWeight: 500,
            }}
          >
            <Sparkles size={18} />
            <span>{commentSuccessMsg}</span>
          </div>
        )}

        {/* SELECTORS STRIP */}
        <div
          className="no-print"
          style={{
            backgroundColor: 'var(--bg-card)',
            border: '1px solid var(--border-color)',
            borderRadius: '0.75rem',
            padding: '1.25rem',
            marginBottom: '2rem',
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
            gap: '1rem',
          }}
        >
          {/* School Selector (if multi-school) */}
          {availableSchools.length > 1 && (
            <div>
              <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '0.35rem' }}>
                SCHOOL
              </label>
              <select
                id="select-report-school"
                disabled={isReadOnlySupportMode}
                value={isReadOnlySupportMode ? (activeWorkspace?.schoolId || '') : selectedSchoolId}
                onChange={(e) => {
                  if (!isReadOnlySupportMode) setSelectedSchoolId(e.target.value);
                }}
                style={{
                  width: '100%',
                  padding: '0.5rem',
                  borderRadius: '0.375rem',
                  border: '1px solid var(--border-color)',
                  backgroundColor: 'var(--bg-input)',
                  color: 'var(--text-primary)',
                  fontSize: '0.85rem',
                }}
              >
                {(isReadOnlySupportMode
                  ? availableSchools.filter((s) => s.id === activeWorkspace?.schoolId)
                  : availableSchools
                ).map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
            </div>
          )}

          {/* Academic Year */}
          <div>
            <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '0.35rem' }}>
              ACADEMIC YEAR
            </label>
            <select
              id="select-report-year"
              value={selectedYearId}
              onChange={(e) => setSelectedYearId(e.target.value)}
              style={{
                width: '100%',
                padding: '0.5rem',
                borderRadius: '0.375rem',
                border: '1px solid var(--border-color)',
                backgroundColor: 'var(--bg-input)',
                color: 'var(--text-primary)',
                fontSize: '0.85rem',
              }}
            >
              {years.map((y) => (
                <option key={y.id} value={y.id}>{y.name} {y.isCurrent ? '(Current)' : ''}</option>
              ))}
            </select>
          </div>

          {/* Term */}
          <div>
            <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '0.35rem' }}>
              TERM
            </label>
            <select
              id="select-report-term"
              value={selectedTermId}
              onChange={(e) => setSelectedTermId(e.target.value)}
              style={{
                width: '100%',
                padding: '0.5rem',
                borderRadius: '0.375rem',
                border: '1px solid var(--border-color)',
                backgroundColor: 'var(--bg-input)',
                color: 'var(--text-primary)',
                fontSize: '0.85rem',
              }}
            >
              {activeTerms.map((t) => (
                <option key={t.id} value={t.id}>{t.name}</option>
              ))}
            </select>
          </div>

          {/* Class */}
          <div>
            <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '0.35rem' }}>
              CLASS
            </label>
            <select
              id="select-report-class"
              value={selectedClassId}
              onChange={(e) => {
                setSelectedClassId(e.target.value);
                setSelectedArmId('');
              }}
              style={{
                width: '100%',
                padding: '0.5rem',
                borderRadius: '0.375rem',
                border: '1px solid var(--border-color)',
                backgroundColor: 'var(--bg-input)',
                color: 'var(--text-primary)',
                fontSize: '0.85rem',
              }}
            >
              {classes.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>

          {/* Class Arm (Optional) */}
          {activeArms.length > 0 && (
            <div>
              <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '0.35rem' }}>
                CLASS ARM
              </label>
              <select
                id="select-report-arm"
                value={selectedArmId}
                onChange={(e) => setSelectedArmId(e.target.value)}
                style={{
                  width: '100%',
                  padding: '0.5rem',
                  borderRadius: '0.375rem',
                  border: '1px solid var(--border-color)',
                  backgroundColor: 'var(--bg-input)',
                  color: 'var(--text-primary)',
                  fontSize: '0.85rem',
                }}
              >
                <option value="">All Arms</option>
                {activeArms.map((a) => (
                  <option key={a.id} value={a.id}>{a.name}</option>
                ))}
              </select>
            </div>
          )}

          {/* Student Selector */}
          <div>
            <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '0.35rem' }}>
              STUDENT
            </label>
            <select
              id="select-report-student"
              value={selectedStudentId}
              onChange={(e) => setSelectedStudentId(e.target.value)}
              style={{
                width: '100%',
                padding: '0.5rem',
                borderRadius: '0.375rem',
                border: '1px solid var(--border-color)',
                backgroundColor: 'var(--bg-input)',
                color: 'var(--text-primary)',
                fontSize: '0.85rem',
              }}
            >
              {!isWardOrStudent && <option value="ALL">All Students ({students.length})</option>}
              {isWardOrStudent && students.length > 1 && (
                <option value="">Select a student ward...</option>
              )}
              {students.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.lastName}, {s.firstName} ({s.studentNumber})
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* ERROR NOTIFICATION */}
        {errorMessage && (
          <div
            className="no-print"
            style={{
              padding: '1rem',
              borderRadius: '0.5rem',
              backgroundColor: 'rgba(239, 68, 68, 0.1)',
              border: '1px solid rgba(239, 68, 68, 0.3)',
              color: '#EF4444',
              display: 'flex',
              alignItems: 'center',
              gap: '0.75rem',
              marginBottom: '1.5rem',
            }}
          >
            <AlertCircle size={20} />
            <span style={{ fontSize: '0.875rem' }}>{errorMessage}</span>
          </div>
        )}

        {/* LOADING INDICATOR */}
        {loadingReport && (
          <div
            style={{
              padding: '4rem',
              textAlign: 'center',
              backgroundColor: 'var(--bg-card)',
              borderRadius: '0.75rem',
              border: '1px solid var(--border-color)',
            }}
          >
            <RefreshCw size={36} className="animate-spin" style={{ margin: '0 auto 1rem auto', color: '#0F172A' }} />
            <h3 style={{ fontSize: '1.1rem', fontWeight: 700, margin: 0 }}>Compiling Official Report Cards...</h3>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', marginTop: '0.25rem' }}>
              Retrieving authoritative Results Engine calculations and school-specific branding.
            </p>
          </div>
        )}

        {/* REPORT CARDS PRESENTATION CANVAS */}
        {!loadingReport && reportCards.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '2.5rem' }}>
            {reportCards.map((rc) => (
              <SchoolReportCard key={rc.reportCardId} reportCard={rc} />
            ))}
          </div>
        )}

        {/* EMPTY STATE */}
        {!loadingReport && reportCards.length === 0 && !errorMessage && (
          <div
            style={{
              padding: '4rem',
              textAlign: 'center',
              backgroundColor: 'var(--bg-card)',
              borderRadius: '0.75rem',
              border: '1px dashed var(--border-color)',
            }}
          >
            <FileText size={48} style={{ margin: '0 auto 1rem auto', color: '#94A3B8' }} />
            <h3 style={{ fontSize: '1.15rem', fontWeight: 700, margin: 0 }}>Select Academic Scope</h3>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.875rem', maxWidth: '400px', margin: '0.5rem auto 0 auto' }}>
              Choose an Academic Year, Term, and Class to view published report cards.
            </p>
          </div>
        )}
      </div>
    </>
  );
}

export default function ReportCardsPage() {
  return (
    <Suspense
      fallback={
        <main style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <p style={{ color: 'var(--text-secondary)' }}>Loading Academic Report Cards Portal...</p>
        </main>
      }
    >
      <ReportCardsContent />
    </Suspense>
  );
}

