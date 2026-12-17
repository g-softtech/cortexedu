'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { usePortal } from '@/context/portal-context';
import { apiFetch } from '@/lib/api-client';
import {
  FileSpreadsheet,
  ArrowLeft,
  Users,
  BookOpen,
  Calendar,
  Lock,
  Save,
  Send,
  RefreshCw,
  AlertCircle,
  CheckCircle2,
  Clock,
  Award,
  AlertTriangle,
  Building,
} from 'lucide-react';

interface AssessmentComponent {
  id: string;
  name: string;
  code: string;
  weight: number;
  maxScore: number;
  sequenceOrder: number;
}

interface StudentScoreRow {
  studentId: string;
  studentNumber: string;
  fullName: string;
  components: Record<string, { score: number | null; isAbsent?: boolean; isExempt?: boolean }>;
  totalScore: number | null;
  letterGrade: string | null;
  remark: string | null;
  expectedVersion?: number;
}

interface GradebookMatrixData {
  academicYear: { id: string; name: string };
  term: { id: string; name: string };
  class: { id: string; name: string; code: string };
  classArm: { id: string; name: string; code: string } | null;
  subject: { id: string; name: string; code: string };
  status: 'UNSTARTED' | 'DRAFT' | 'SUBMITTED' | 'APPROVED' | 'PUBLISHED';
  isLocked: boolean;
  isPrimaryTeacher: boolean;
  components: AssessmentComponent[];
  rows: StudentScoreRow[];
}

interface ContextOptions {
  academicYears: Array<{
    id: string;
    name: string;
    isCurrent: boolean;
    terms: Array<{ id: string; name: string; isCurrent: boolean }>;
  }>;
  classes: Array<{
    id: string;
    name: string;
    code: string;
    arms: Array<{ id: string; name: string; code: string }>;
  }>;
  subjects: Array<{ id: string; name: string; code: string }>;
  assignments?: Array<{
    classId: string;
    classArmId: string | null;
    subjectId: string;
    role: string;
  }>;
}

export default function TeacherGradebookPage() {
  const searchParams = useSearchParams();
  const { activeContext } = usePortal();

  const [options, setOptions] = useState<ContextOptions | null>(null);
  const [selectedYearId, setSelectedYearId] = useState<string>('');
  const [selectedTermId, setSelectedTermId] = useState<string>('');
  const [selectedClassId, setSelectedClassId] = useState<string>('');
  const [selectedArmId, setSelectedArmId] = useState<string>('');
  const [selectedSubjectId, setSelectedSubjectId] = useState<string>('');

  const [matrixData, setMatrixData] = useState<GradebookMatrixData | null>(null);
  const [scoreInputs, setScoreInputs] = useState<Record<string, Record<string, string>>>({});
  const [validationErrors, setValidationErrors] = useState<Record<string, string>>({});

  const [isLoadingOptions, setIsLoadingOptions] = useState<boolean>(true);
  const [isLoadingMatrix, setIsLoadingMatrix] = useState<boolean>(false);
  const [isSavingDraft, setIsSavingDraft] = useState<boolean>(false);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const activeSchoolId = activeContext?.activeSchool?.id;

  // 1. Fetch Context Options (Years, Terms, Classes, Arms, Subjects)
  const fetchOptions = useCallback(async () => {
    if (!activeSchoolId) return;
    setIsLoadingOptions(true);
    setErrorMsg(null);
    try {
      const res = await apiFetch<ContextOptions>(
        `api/v1/academics/teacher-gradebook/context-options?schoolId=${activeSchoolId}`
      );
      if (res.success && res.data) {
        const optionsData: ContextOptions = (res.data as any)?.data || res.data;
        setOptions(optionsData);

        // Select current or first academic year
        const currentYear = optionsData.academicYears?.find((y) => y.isCurrent) || optionsData.academicYears?.[0];
        if (currentYear) {
          setSelectedYearId(currentYear.id);
          const currentTerm = currentYear.terms?.find((t) => t.isCurrent) || currentYear.terms?.[0];
          if (currentTerm) {
            setSelectedTermId(currentTerm.id);
          }
        }

        // Set class from URL param if available
        const urlClassId = searchParams.get('classId');
        const urlArmId = searchParams.get('classArmId');
        const urlSubjectId = searchParams.get('subjectId');

        if (urlClassId && optionsData.classes?.some((c) => c.id === urlClassId)) {
          setSelectedClassId(urlClassId);
          if (urlArmId) setSelectedArmId(urlArmId);
        } else if (optionsData.classes && optionsData.classes.length > 0) {
          setSelectedClassId(optionsData.classes[0].id);
          if (optionsData.classes[0].arms && optionsData.classes[0].arms.length > 0) {
            setSelectedArmId(optionsData.classes[0].arms[0].id);
          }
        }

        if (urlSubjectId && optionsData.subjects?.some((s) => s.id === urlSubjectId)) {
          setSelectedSubjectId(urlSubjectId);
        } else if (optionsData.subjects && optionsData.subjects.length > 0) {
          setSelectedSubjectId(optionsData.subjects[0].id);
        }
      } else {
        setErrorMsg(res.message || 'Failed to load gradebook context options.');
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'Error connecting to gradebook options service.');
    } finally {
      setIsLoadingOptions(false);
    }
  }, [activeSchoolId, searchParams]);

  useEffect(() => {
    fetchOptions();
  }, [fetchOptions]);

  // 2. Fetch Gradebook Matrix
  const fetchMatrix = useCallback(async () => {
    if (
      !activeSchoolId ||
      !selectedYearId ||
      !selectedTermId ||
      !selectedClassId ||
      !selectedSubjectId
    ) {
      return;
    }

    setIsLoadingMatrix(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    setValidationErrors({});

    try {
      const armQuery = selectedArmId ? `&classArmId=${selectedArmId}` : '';
      const url = `api/v1/academics/teacher-gradebook/matrix?schoolId=${activeSchoolId}&academicYearId=${selectedYearId}&termId=${selectedTermId}&classId=${selectedClassId}${armQuery}&subjectId=${selectedSubjectId}`;
      const res = await apiFetch<GradebookMatrixData>(url);

      if (res.success && res.data) {
        const matrixPayload: any = (res.data as any).data || res.data;
        const studentsList = matrixPayload.students || matrixPayload.rows || [];
        const submissionStatus = matrixPayload.submission?.status || matrixPayload.status || 'DRAFT';
        const isPrimary = matrixPayload.permissions?.isPrimaryTeacher ?? matrixPayload.isPrimaryTeacher ?? false;
        const isLockedStatus = Boolean(
          matrixPayload.isLocked ||
          submissionStatus === 'SUBMITTED' ||
          submissionStatus === 'APPROVED' ||
          submissionStatus === 'PUBLISHED'
        );

        const normalized: GradebookMatrixData = {
          ...matrixPayload,
          status: submissionStatus,
          isLocked: isLockedStatus,
          isPrimaryTeacher: isPrimary,
          rows: studentsList,
          components: matrixPayload.components || [],
        };

        setMatrixData(normalized);

        // Prepopulate score input state
        const initialInputs: Record<string, Record<string, string>> = {};
        for (const row of studentsList) {
          initialInputs[row.studentId] = {};
          for (const comp of matrixPayload.components || []) {
            const compScore = (row.scores || row.components)?.[comp.id]?.score;
            initialInputs[row.studentId][comp.id] = compScore !== null && compScore !== undefined ? String(compScore) : '';
          }
        }
        setScoreInputs(initialInputs);
      } else {
        setErrorMsg(res.message || 'Failed to load score matrix for selected subject.');
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'Error retrieving gradebook matrix.');
    } finally {
      setIsLoadingMatrix(false);
    }
  }, [activeSchoolId, selectedYearId, selectedTermId, selectedClassId, selectedArmId, selectedSubjectId]);

  useEffect(() => {
    fetchMatrix();
  }, [fetchMatrix]);

  // Handle Score Input Change with Local Validation
  const handleScoreChange = (studentId: string, componentId: string, val: string, maxScore: number) => {
    setScoreInputs((prev) => ({
      ...prev,
      [studentId]: {
        ...(prev[studentId] || {}),
        [componentId]: val,
      },
    }));

    const key = `${studentId}_${componentId}`;
    if (!val || val.trim() === '') {
      setValidationErrors((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
      return;
    }

    const num = Number(val);
    if (isNaN(num)) {
      setValidationErrors((prev) => ({ ...prev, [key]: 'Invalid number' }));
    } else if (num < 0) {
      setValidationErrors((prev) => ({ ...prev, [key]: 'Score cannot be negative' }));
    } else if (num > maxScore) {
      setValidationErrors((prev) => ({ ...prev, [key]: `Exceeds max score (${maxScore})` }));
    } else {
      setValidationErrors((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
    }
  };

  // Compute live row total
  const computeRowTotal = (studentId: string): number | null => {
    const studentScores = scoreInputs[studentId];
    if (!studentScores) return null;

    let hasAny = false;
    let sum = 0;
    for (const val of Object.values(studentScores)) {
      if (val !== '' && !isNaN(Number(val))) {
        hasAny = true;
        sum += Number(val);
      }
    }
    return hasAny ? Math.round(sum * 100) / 100 : null;
  };

  const isLocked = Boolean(
    matrixData?.isLocked ||
    matrixData?.status === 'SUBMITTED' ||
    matrixData?.status === 'APPROVED' ||
    matrixData?.status === 'PUBLISHED'
  );

  const hasValidationErrors = Object.keys(validationErrors).length > 0;

  // 3. Save Draft
  const handleSaveDraft = async (): Promise<boolean> => {
    if (!activeSchoolId || !matrixData) return false;
    if (hasValidationErrors) {
      setErrorMsg('Please correct the highlighted score errors before saving.');
      return false;
    }

    setIsSavingDraft(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      const scoresPayload: Array<{
        studentId: string;
        assessmentComponentId: string;
        score: number | null;
        isAbsent: boolean;
        isExempt: boolean;
        expectedVersion: number;
      }> = [];

      for (const row of matrixData.rows) {
        const studentInputs = scoreInputs[row.studentId] || {};

        for (const comp of matrixData.components) {
          const val = studentInputs[comp.id];
          const parsed = val !== undefined && val !== '' ? Number(val) : null;
          scoresPayload.push({
            studentId: row.studentId,
            assessmentComponentId: comp.id,
            score: parsed,
            isAbsent: false,
            isExempt: false,
            expectedVersion: row.expectedVersion ?? 1,
          });
        }
      }

      const payload = {
        schoolId: activeSchoolId,
        academicYearId: selectedYearId,
        termId: selectedTermId,
        classId: selectedClassId,
        classArmId: selectedArmId || null,
        subjectId: selectedSubjectId,
        scores: scoresPayload,
      };

      const res = await apiFetch<any>('api/v1/academics/teacher-gradebook/save-draft', {
        method: 'POST',
        body: JSON.stringify(payload),
      });

      if (res.success) {
        setSuccessMsg('Gradebook score draft saved successfully.');
        await fetchMatrix();
        return true;
      } else {
        setErrorMsg(res.message || 'Failed to save gradebook draft.');
        return false;
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'Error occurred while saving gradebook draft.');
      return false;
    } finally {
      setIsSavingDraft(false);
    }
  };

  // 4. Submit Gradebook
  const handleFinalSubmit = async () => {
    if (!activeSchoolId || !matrixData) return;
    if (!matrixData.isPrimaryTeacher) {
      setErrorMsg('Only the designated Primary Teacher may submit this gradebook. Co-teachers and assistants may only save drafts.');
      return;
    }
    if (hasValidationErrors) {
      setErrorMsg('Please correct all score errors before submitting.');
      return;
    }

    setIsSubmitting(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      // First save draft to persist latest inputs
      const savedOk = await handleSaveDraft();
      if (!savedOk) {
        return;
      }

      const payload = {
        schoolId: activeSchoolId,
        academicYearId: selectedYearId,
        termId: selectedTermId,
        classId: selectedClassId,
        classArmId: selectedArmId || null,
        subjectId: selectedSubjectId,
      };

      const res = await apiFetch<any>('api/v1/academics/teacher-gradebook/submit', {
        method: 'POST',
        body: JSON.stringify(payload),
      });

      if (res.success) {
        setSuccessMsg('Gradebook submitted successfully. Scores are now locked for academic review.');
        await fetchMatrix();
      } else {
        setErrorMsg(res.message || 'Failed to submit gradebook.');
      }
    } catch (err: any) {
      if (err.data?.code === 'PRIMARY_TEACHER_REQUIRED' || err.message?.includes('PRIMARY_TEACHER_REQUIRED')) {
        setErrorMsg('Only the designated Primary Teacher may submit the gradebook.');
      } else {
        setErrorMsg(err.message || 'Error submitting gradebook.');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  // Find selected class object
  const currentClassObj = options?.classes?.find((c) => c.id === selectedClassId);

  return (
    <div className="portal-page-container" id="teacher-gradebook-page">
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
            <h1 className="portal-page-title">Continuous Assessment & Gradebook Matrix</h1>
            <p className="portal-page-subtitle">
              Enter component scores, save drafts, and submit authoritative grades for academic approval
            </p>
          </div>
          <button
            onClick={fetchMatrix}
            disabled={isLoadingMatrix}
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
            <RefreshCw size={14} className={isLoadingMatrix ? 'spin' : ''} />
            <span>Reload Matrix</span>
          </button>
        </div>
      </div>

      {/* Selector Filters Bar */}
      <div
        className="portal-section-card"
        style={{
          padding: '1.25rem',
          marginBottom: '1.5rem',
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
          gap: '1rem',
          alignItems: 'center',
        }}
      >
        {/* Academic Session */}
        <div>
          <label style={{ display: 'block', fontSize: '0.725rem', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '0.25rem', textTransform: 'uppercase' }}>
            Academic Session
          </label>
          <select
            value={selectedYearId}
            onChange={(e) => setSelectedYearId(e.target.value)}
            disabled={isLoadingOptions || isLocked}
            style={{
              width: '100%',
              padding: '0.5rem 0.65rem',
              borderRadius: '8px',
              background: 'rgba(255, 255, 255, 0.05)',
              border: '1px solid var(--border-subtle)',
              color: 'var(--text-primary)',
              fontSize: '0.825rem',
            }}
          >
            {options?.academicYears?.map((y) => (
              <option key={y.id} value={y.id} style={{ background: '#0A192E', color: '#fff' }}>
                {y.name} {y.isCurrent ? '(Current)' : ''}
              </option>
            ))}
          </select>
        </div>

        {/* Term */}
        <div>
          <label style={{ display: 'block', fontSize: '0.725rem', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '0.25rem', textTransform: 'uppercase' }}>
            Term
          </label>
          <select
            value={selectedTermId}
            onChange={(e) => setSelectedTermId(e.target.value)}
            disabled={isLoadingOptions || isLocked}
            style={{
              width: '100%',
              padding: '0.5rem 0.65rem',
              borderRadius: '8px',
              background: 'rgba(255, 255, 255, 0.05)',
              border: '1px solid var(--border-subtle)',
              color: 'var(--text-primary)',
              fontSize: '0.825rem',
            }}
          >
            {options?.academicYears
              ?.find((y) => y.id === selectedYearId)
              ?.terms?.map((t) => (
                <option key={t.id} value={t.id} style={{ background: '#0A192E', color: '#fff' }}>
                  {t.name} {t.isCurrent ? '(Current)' : ''}
                </option>
              ))}
          </select>
        </div>

        {/* Class */}
        <div>
          <label style={{ display: 'block', fontSize: '0.725rem', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '0.25rem', textTransform: 'uppercase' }}>
            Class
          </label>
          <select
            value={selectedClassId}
            onChange={(e) => {
              setSelectedClassId(e.target.value);
              const found = options?.classes?.find((c) => c.id === e.target.value);
              if (found?.arms?.length) {
                setSelectedArmId(found.arms[0].id);
              } else {
                setSelectedArmId('');
              }
            }}
            disabled={isLoadingOptions || isLocked}
            style={{
              width: '100%',
              padding: '0.5rem 0.65rem',
              borderRadius: '8px',
              background: 'rgba(255, 255, 255, 0.05)',
              border: '1px solid var(--border-subtle)',
              color: 'var(--text-primary)',
              fontSize: '0.825rem',
            }}
          >
            {options?.classes?.map((c) => (
              <option key={c.id} value={c.id} style={{ background: '#0A192E', color: '#fff' }}>
                {c.name}
              </option>
            ))}
          </select>
        </div>

        {/* Class Arm */}
        <div>
          <label style={{ display: 'block', fontSize: '0.725rem', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '0.25rem', textTransform: 'uppercase' }}>
            Class Arm
          </label>
          <select
            value={selectedArmId}
            onChange={(e) => setSelectedArmId(e.target.value)}
            disabled={isLoadingOptions || isLocked || !currentClassObj?.arms?.length}
            style={{
              width: '100%',
              padding: '0.5rem 0.65rem',
              borderRadius: '8px',
              background: 'rgba(255, 255, 255, 0.05)',
              border: '1px solid var(--border-subtle)',
              color: 'var(--text-primary)',
              fontSize: '0.825rem',
            }}
          >
            {currentClassObj?.arms?.length ? (
              currentClassObj.arms.map((a) => (
                <option key={a.id} value={a.id} style={{ background: '#0A192E', color: '#fff' }}>
                  {a.name}
                </option>
              ))
            ) : (
              <option value="" style={{ background: '#0A192E', color: '#fff' }}>
                Class-wide (No Arms)
              </option>
            )}
          </select>
        </div>

        {/* Subject */}
        <div>
          <label style={{ display: 'block', fontSize: '0.725rem', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '0.25rem', textTransform: 'uppercase' }}>
            Assigned Subject
          </label>
          <select
            value={selectedSubjectId}
            onChange={(e) => setSelectedSubjectId(e.target.value)}
            disabled={isLoadingOptions || isLocked}
            style={{
              width: '100%',
              padding: '0.5rem 0.65rem',
              borderRadius: '8px',
              background: 'rgba(255, 255, 255, 0.05)',
              border: '1px solid var(--border-subtle)',
              color: 'var(--text-primary)',
              fontSize: '0.825rem',
              fontWeight: 600,
            }}
          >
            {options?.subjects?.map((s) => (
              <option key={s.id} value={s.id} style={{ background: '#0A192E', color: '#fff' }}>
                {s.name} ({s.code})
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Status Bar */}
      {matrixData && (
        <div
          style={{
            padding: '1rem 1.25rem',
            borderRadius: '10px',
            background: isLocked ? 'rgba(3, 151, 113, 0.12)' : 'rgba(245, 158, 11, 0.1)',
            border: isLocked ? '1px solid rgba(3, 151, 113, 0.3)' : '1px solid rgba(245, 158, 11, 0.25)',
            marginBottom: '1.25rem',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '0.75rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            {isLocked ? (
              <Lock size={20} style={{ color: 'var(--success)' }} />
            ) : (
              <FileSpreadsheet size={20} style={{ color: 'var(--gold-glow)' }} />
            )}
            <div>
              <div style={{ fontWeight: 700, fontSize: '0.95rem' }}>
                Submission Status: <span style={{ textTransform: 'uppercase' }}>{matrixData.status}</span>
              </div>
              <div style={{ fontSize: '0.775rem', color: 'var(--text-secondary)' }}>
                {isLocked
                  ? 'This gradebook has been submitted/approved and is locked against further edits.'
                  : 'Draft score entry in progress. Remember to save changes before leaving.'}
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <span
              className={`status-pill ${matrixData.isPrimaryTeacher ? 'warning' : 'neutral'}`}
              style={{ fontSize: '0.75rem', padding: '0.3rem 0.75rem' }}
            >
              <Award size={12} />
              {matrixData.isPrimaryTeacher ? 'Primary Teacher (Submission Entitled)' : 'Co-Teacher / Assistant (Draft Only)'}
            </span>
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

      {/* Score Matrix Table */}
      <div className="portal-section-card" style={{ padding: '1.25rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
          <div style={{ fontSize: '1rem', fontWeight: 700 }}>
            Student Score Matrix ({matrixData?.rows?.length || 0} Students)
          </div>
          {hasValidationErrors && (
            <span style={{ fontSize: '0.8rem', color: 'var(--danger)', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
              <AlertTriangle size={14} />
              <span>Some entered scores exceed component limits</span>
            </span>
          )}
        </div>

        {isLoadingMatrix ? (
          <div style={{ padding: '3.5rem 1rem', textAlign: 'center', color: 'var(--text-secondary)' }}>
            <RefreshCw size={24} className="spin" style={{ margin: '0 auto 0.75rem' }} />
            <p>Loading score entry matrix...</p>
          </div>
        ) : !matrixData || matrixData.rows.length === 0 ? (
          <div style={{ padding: '3rem 1rem', textAlign: 'center', color: 'var(--text-secondary)' }}>
            <Users size={32} style={{ opacity: 0.3, margin: '0 auto 0.5rem' }} />
            <p>No active enrolled students found for this cohort and subject.</p>
          </div>
        ) : !matrixData.components || matrixData.components.length === 0 ? (
          <div style={{ padding: '3rem 1.5rem', textAlign: 'center', color: 'var(--text-secondary)', background: 'rgba(255, 255, 255, 0.02)', borderRadius: '8px', border: '1px dashed var(--border-subtle)' }}>
            <BookOpen size={36} style={{ opacity: 0.5, margin: '0 auto 0.75rem', color: '#D2AD36' }} />
            <h3 style={{ fontSize: '1rem', fontWeight: 700, color: '#F8FAFC', marginBottom: '0.4rem' }}>
              No Assessment Components Configured
            </h3>
            <p style={{ maxWidth: '540px', margin: '0 auto', fontSize: '0.825rem', lineHeight: 1.5, color: '#94A3B8' }}>
              The school administration has not yet established assessment structure components (such as Continuous Assessment, Classwork, or Exams) for this academic term and subject. Score input fields will activate automatically once components are created in <strong>Gradebook Configuration</strong>.
            </p>
          </div>
        ) : (
          <div className="portal-table-container">
            <table className="portal-table">
              <thead>
                <tr>
                  <th style={{ width: '40px' }}>#</th>
                  <th>Student Info</th>
                  {matrixData.components.map((comp) => (
                    <th key={comp.id} style={{ textAlign: 'center', minWidth: '110px' }}>
                      <div>{comp.name}</div>
                      <div style={{ fontSize: '0.7rem', color: 'var(--gold-glow)', fontWeight: 600 }}>
                        (Max: {comp.maxScore})
                      </div>
                    </th>
                  ))}
                  <th style={{ textAlign: 'center', minWidth: '90px' }}>Total (100)</th>
                  <th style={{ textAlign: 'center', minWidth: '80px' }}>Grade</th>
                </tr>
              </thead>
              <tbody>
                {matrixData.rows.map((row, idx) => {
                  const studentInputs = scoreInputs[row.studentId] || {};
                  const liveTotal = computeRowTotal(row.studentId);

                  return (
                    <tr key={row.studentId}>
                      <td style={{ color: 'var(--text-secondary)', fontSize: '0.8rem' }}>{idx + 1}</td>
                      <td>
                        <div style={{ fontWeight: 600 }}>{row.fullName}</div>
                        <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', fontFamily: 'monospace' }}>
                          {row.studentNumber}
                        </div>
                      </td>

                      {/* Component Inputs */}
                      {matrixData.components.map((comp) => {
                        const val = studentInputs[comp.id] ?? '';
                        const errKey = `${row.studentId}_${comp.id}`;
                        const error = validationErrors[errKey];

                        return (
                          <td key={comp.id} style={{ textAlign: 'center' }}>
                            <div style={{ display: 'inline-block', position: 'relative' }}>
                              <input
                                type="number"
                                min={0}
                                max={comp.maxScore}
                                step="0.5"
                                value={val}
                                disabled={isLocked || isSavingDraft || isSubmitting}
                                onChange={(e) => handleScoreChange(row.studentId, comp.id, e.target.value, comp.maxScore)}
                                style={{
                                  width: '80px',
                                  textAlign: 'center',
                                  padding: '0.45rem',
                                  borderRadius: '6px',
                                  background: isLocked ? 'rgba(255, 255, 255, 0.02)' : 'rgba(255, 255, 255, 0.06)',
                                  border: error ? '1px solid var(--danger)' : '1px solid var(--border-subtle)',
                                  color: error ? 'var(--danger-text)' : 'var(--text-primary)',
                                  fontSize: '0.85rem',
                                  fontWeight: 600,
                                }}
                              />
                              {error && (
                                <div style={{ fontSize: '0.65rem', color: 'var(--danger)', marginTop: '2px', position: 'absolute', width: '100px', left: '-10px' }}>
                                  {error}
                                </div>
                              )}
                            </div>
                          </td>
                        );
                      })}

                      {/* Computed Total */}
                      <td style={{ textAlign: 'center', fontWeight: 700, fontSize: '0.95rem', color: 'var(--gold-glow)' }}>
                        {liveTotal !== null ? liveTotal : '—'}
                      </td>

                      {/* Grade Pill */}
                      <td style={{ textAlign: 'center' }}>
                        {row.letterGrade ? (
                          <span className="status-pill neutral" style={{ fontSize: '0.75rem' }}>
                            {row.letterGrade}
                          </span>
                        ) : (
                          <span style={{ color: 'var(--text-secondary)', fontSize: '0.8rem' }}>—</span>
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
            disabled={isLocked || isSavingDraft || isSubmitting || hasValidationErrors || !matrixData || matrixData.rows.length === 0}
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
              cursor: isLocked ? 'not-allowed' : 'pointer',
              background: 'rgba(255, 255, 255, 0.08)',
              border: '1px solid var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
          >
            <Save size={16} />
            <span>{isSavingDraft ? 'Saving Draft...' : 'Save Draft Scores'}</span>
          </button>

          <button
            type="button"
            disabled={
              isLocked ||
              isSubmitting ||
              isSavingDraft ||
              hasValidationErrors ||
              !matrixData?.isPrimaryTeacher ||
              !matrixData ||
              matrixData.rows.length === 0
            }
            onClick={handleFinalSubmit}
            className="btn btn-primary"
            title={!matrixData?.isPrimaryTeacher ? 'Only the designated Primary Teacher may submit this gradebook' : ''}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.5rem',
              padding: '0.65rem 1.25rem',
              borderRadius: '8px',
              fontSize: '0.875rem',
              fontWeight: 700,
              cursor: isLocked || !matrixData?.isPrimaryTeacher ? 'not-allowed' : 'pointer',
              background: isLocked || !matrixData?.isPrimaryTeacher ? 'rgba(255, 255, 255, 0.1)' : 'var(--gold-glow)',
              color: isLocked || !matrixData?.isPrimaryTeacher ? 'var(--text-secondary)' : '#0A192E',
              border: 'none',
              opacity: !matrixData?.isPrimaryTeacher ? 0.6 : 1,
            }}
          >
            <Send size={16} />
            <span>
              {!matrixData?.isPrimaryTeacher
                ? 'Submit Gradebook (Primary Only)'
                : isSubmitting
                ? 'Submitting...'
                : 'Submit Gradebook'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}