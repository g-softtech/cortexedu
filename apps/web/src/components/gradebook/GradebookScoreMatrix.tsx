'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { apiFetch } from '@/lib/api-client';
import { GradebookAutosavePill, AutosaveStatus } from './GradebookAutosavePill';
import { GradebookConcurrencyModal } from './GradebookConcurrencyModal';
import {
  BookOpen,
  Users,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  Lock,
  Send,
  RefreshCw,
  X,
  ChevronLeft,
  ShieldAlert,
  Info
} from 'lucide-react';

export interface AssessmentComponentHeader {
  id: string;
  name: string;
  code: string;
  maxScore: number;
  weight: number;
  assessmentType?: {
    id: string;
    name: string;
    code: string;
  };
}

export interface CellScoreState {
  score: number | string | null;
  isAbsent: boolean;
  isExempt: boolean;
  version: number;
  isDirty?: boolean;
  error?: string | null;
}

export interface StudentRow {
  id: string;
  firstName: string;
  lastName: string;
  admissionNumber: string;
  scores: Record<string, {
    score: number | null;
    isAbsent: boolean;
    isExempt: boolean;
    version: number;
  }>;
}

export interface GradebookMatrixData {
  academicYear: { id: string; name: string };
  term: { id: string; name: string };
  class: { id: string; name: string };
  classArm?: { id: string; name: string } | null;
  subject: { id: string; name: string; code: string };
  components: AssessmentComponentHeader[];
  students: StudentRow[];
  submission: {
    status: 'DRAFT' | 'SUBMITTED';
    submittedAt?: string | null;
    canSubmit: boolean;
    assignmentRole: 'PRIMARY' | 'CO_TEACHER' | 'ASSISTANT' | null;
    isPrimaryTeacher: boolean;
  };
  totalStudents: number;
}

interface GradebookScoreMatrixProps {
  schoolId: string;
  academicYearId: string;
  termId: string;
  classId: string;
  classArmId?: string | null;
  subjectId: string;
  onClose?: () => void;
}

export function GradebookScoreMatrix({
  schoolId,
  academicYearId,
  termId,
  classId,
  classArmId,
  subjectId,
  onClose,
}: GradebookScoreMatrixProps) {
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [matrixData, setMatrixData] = useState<GradebookMatrixData | null>(null);

  // Score cells matrix: map of `${studentId}:${componentId}` -> CellScoreState
  const [cellMap, setCellMap] = useState<Record<string, CellScoreState>>({});

  // Autosave state
  const [autosaveStatus, setAutosaveStatus] = useState<AutosaveStatus>('SAVED');
  const [autosaveError, setAutosaveError] = useState<string | null>(null);
  const [showConcurrencyModal, setShowConcurrencyModal] = useState<boolean>(false);

  // Submit modal / status
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitSuccess, setSubmitSuccess] = useState<boolean>(false);

  // Debounce ref
  const dirtyKeysRef = useRef<Set<string>>(new Set());
  const debounceTimerRef = useRef<NodeJS.Timeout | null>(null);

  // Fetch Matrix
  const fetchMatrix = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const q = new URLSearchParams({
        schoolId,
        academicYearId,
        termId,
        classId,
        subjectId,
      });
      if (classArmId) q.append('classArmId', classArmId);

      const res = await apiFetch(`/api/v1/academics/teacher-gradebook/matrix?${q.toString()}`);
      if (res.success && res.data) {
        const data: GradebookMatrixData = res.data;
        setMatrixData(data);

        // Build cellMap from server data
        const initialCells: Record<string, CellScoreState> = {};
        for (const student of data.students) {
          for (const comp of data.components) {
            const key = `${student.id}:${comp.id}`;
            const serverScore = student.scores[comp.id];
            if (serverScore) {
              initialCells[key] = {
                score: serverScore.score !== null ? serverScore.score : '',
                isAbsent: serverScore.isAbsent,
                isExempt: serverScore.isExempt,
                version: serverScore.version,
                isDirty: false,
                error: null,
              };
            } else {
              initialCells[key] = {
                score: '',
                isAbsent: false,
                isExempt: false,
                version: 0,
                isDirty: false,
                error: null,
              };
            }
          }
        }
        setCellMap(initialCells);
        dirtyKeysRef.current.clear();
        setAutosaveStatus('SAVED');
        setShowConcurrencyModal(false);
      } else {
        setError(res.message || 'Failed to load gradebook matrix');
      }
    } catch (err: any) {
      setError(err.message || 'Error communicating with server');
    } finally {
      setLoading(false);
    }
  }, [schoolId, academicYearId, termId, classId, classArmId, subjectId]);

  useEffect(() => {
    fetchMatrix();
  }, [fetchMatrix]);

  // Execute Autosave
  const triggerAutosave = useCallback(async () => {
    if (!matrixData || dirtyKeysRef.current.size === 0) {
      return;
    }

    if (matrixData.submission?.status === 'SUBMITTED') {
      return; // Locked
    }

    // Check for any client-side validation errors in dirty cells
    const dirtyKeys = Array.from(dirtyKeysRef.current);
    const payloadScores: Array<{
      studentId: string;
      assessmentComponentId: string;
      score: number | null;
      isAbsent: boolean;
      isExempt: boolean;
      expectedVersion?: number;
    }> = [];

    for (const key of dirtyKeys) {
      const cell = cellMap[key];
      if (!cell) continue;

      if (cell.error) {
        setAutosaveStatus('ERROR');
        setAutosaveError(cell.error);
        return; // Halt autosave until validation fixed
      }

      const [studentId, componentId] = key.split(':');
      const numScore = cell.score !== '' && cell.score !== null ? Number(cell.score) : null;

      payloadScores.push({
        studentId,
        assessmentComponentId: componentId,
        score: numScore,
        isAbsent: cell.isAbsent,
        isExempt: cell.isExempt,
        expectedVersion: cell.version > 0 ? cell.version : undefined,
      });
    }

    if (payloadScores.length === 0) return;

    setAutosaveStatus('SAVING');
    setAutosaveError(null);

    try {
      const res = await apiFetch('/api/v1/academics/teacher-gradebook/save-draft', {
        method: 'POST',
        body: JSON.stringify({
          schoolId,
          academicYearId,
          termId,
          classId,
          classArmId: classArmId || undefined,
          subjectId,
          scores: payloadScores,
          clientTimestamp: new Date().toISOString(),
        }),
      });

      if (res.success && res.data) {
        // Update versions and clear dirty flags
        const savedScores: Array<{ studentId: string; assessmentComponentId: string; version: number }> = res.data.scores;
        setCellMap((prev) => {
          const updated = { ...prev };
          for (const s of savedScores) {
            const key = `${s.studentId}:${s.assessmentComponentId}`;
            if (updated[key]) {
              updated[key] = {
                ...updated[key],
                version: s.version,
                isDirty: false,
              };
            }
          }
          return updated;
        });

        for (const s of savedScores) {
          dirtyKeysRef.current.delete(`${s.studentId}:${s.assessmentComponentId}`);
        }

        setAutosaveStatus('SAVED');
      } else {
        setAutosaveStatus('ERROR');
        setAutosaveError(res.message || 'Failed to save draft');
      }
    } catch (err: any) {
      if (err.statusCode === 409) {
        // Concurrency conflict
        setAutosaveStatus('CONFLICT');
        setAutosaveError('Stale version conflict: Another session modified this gradebook');
        setShowConcurrencyModal(true);
      } else {
        setAutosaveStatus('ERROR');
        setAutosaveError(err.message || 'Autosave failed');
      }
    }
  }, [matrixData, cellMap, schoolId, academicYearId, termId, classId, classArmId, subjectId]);

  // Schedule debounced autosave (800ms)
  const scheduleAutosave = useCallback(() => {
    setAutosaveStatus('UNSAVED');
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }
    debounceTimerRef.current = setTimeout(() => {
      triggerAutosave();
    }, 800);
  }, [triggerAutosave]);

  // Cleanup timer on unmount
  useEffect(() => {
    return () => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
    };
  }, []);

  // Handle Score Input Change
  const handleScoreChange = (studentId: string, component: AssessmentComponentHeader, val: string) => {
    if (matrixData?.submission?.status === 'SUBMITTED') return;

    const key = `${studentId}:${component.id}`;
    let errorMsg: string | null = null;

    if (val !== '') {
      const num = Number(val);
      if (isNaN(num)) {
        errorMsg = 'Must be a valid number';
      } else if (num < 0) {
        errorMsg = 'Score cannot be negative';
      } else if (num > component.maxScore) {
        errorMsg = `Score cannot exceed max (${component.maxScore})`;
      }
    }

    setCellMap((prev) => ({
      ...prev,
      [key]: {
        ...prev[key],
        score: val,
        isAbsent: false,
        isExempt: false,
        isDirty: true,
        error: errorMsg,
      },
    }));

    dirtyKeysRef.current.add(key);
    scheduleAutosave();
  };

  // Handle Absent Toggle
  const handleToggleAbsent = (studentId: string, componentId: string) => {
    if (matrixData?.submission?.status === 'SUBMITTED') return;

    const key = `${studentId}:${componentId}`;
    setCellMap((prev) => {
      const current = prev[key] || { score: '', isAbsent: false, isExempt: false, version: 0 };
      const nextAbsent = !current.isAbsent;
      return {
        ...prev,
        [key]: {
          ...current,
          isAbsent: nextAbsent,
          isExempt: false, // Mutually exclusive
          score: nextAbsent ? '' : current.score,
          isDirty: true,
          error: null,
        },
      };
    });

    dirtyKeysRef.current.add(key);
    scheduleAutosave();
  };

  // Handle Exempt Toggle
  const handleToggleExempt = (studentId: string, componentId: string) => {
    if (matrixData?.submission?.status === 'SUBMITTED') return;

    const key = `${studentId}:${componentId}`;
    setCellMap((prev) => {
      const current = prev[key] || { score: '', isAbsent: false, isExempt: false, version: 0 };
      const nextExempt = !current.isExempt;
      return {
        ...prev,
        [key]: {
          ...current,
          isExempt: nextExempt,
          isAbsent: false, // Mutually exclusive
          score: nextExempt ? '' : current.score,
          isDirty: true,
          error: null,
        },
      };
    });

    dirtyKeysRef.current.add(key);
    scheduleAutosave();
  };

  // Calculate Completeness
  const checkCompleteness = () => {
    if (!matrixData) return { isComplete: false, missingCount: 0 };
    let missingCount = 0;
    for (const student of matrixData.students) {
      for (const comp of matrixData.components) {
        const key = `${student.id}:${comp.id}`;
        const cell = cellMap[key];
        const isRecorded = cell && ((cell.score !== '' && cell.score !== null) || cell.isAbsent || cell.isExempt);
        if (!isRecorded) {
          missingCount++;
        }
      }
    }
    return { isComplete: missingCount === 0, missingCount };
  };

  // Handle Submit Gradebook
  const handleSubmitGradebook = async () => {
    if (!matrixData) return;
    setSubmitError(null);

    // Completeness check
    const { isComplete, missingCount } = checkCompleteness();
    if (!isComplete) {
      setSubmitError(`Cannot submit incomplete gradebook. There are ${missingCount} unrecorded component scores. Every student must have a score, or be marked Absent / Exempt.`);
      return;
    }

    if (dirtyKeysRef.current.size > 0) {
      setSubmitError('Please wait for current changes to autosave before submitting.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiFetch('/api/v1/academics/teacher-gradebook/submit', {
        method: 'POST',
        body: JSON.stringify({
          schoolId,
          academicYearId,
          termId,
          classId,
          classArmId: classArmId || undefined,
          subjectId,
        }),
      });

      if (res.success && res.data) {
        setSubmitSuccess(true);
        // Refresh to lock view
        await fetchMatrix();
      } else {
        setSubmitError(res.message || 'Failed to submit gradebook');
      }
    } catch (err: any) {
      setSubmitError(err.message || 'Submission error');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div
        id="gradebook-score-matrix-loading"
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '4rem 2rem',
          color: '#94A3B8',
          gap: '1rem',
        }}
      >
        <RefreshCw size={32} className="animate-spin" color="var(--teal-primary, #14B8A6)" />
        <p style={{ fontSize: '0.95rem', fontWeight: 600 }}>Loading gradebook score matrix...</p>
      </div>
    );
  }

  if (error || !matrixData) {
    return (
      <div
        id="gradebook-score-matrix-error"
        style={{
          padding: '2rem',
          borderRadius: '12px',
          backgroundColor: 'rgba(239, 68, 68, 0.1)',
          border: '1px solid rgba(239, 68, 68, 0.3)',
          color: '#FCA5A5',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: '1rem',
        }}
      >
        <AlertTriangle size={36} color="#EF4444" />
        <h3 style={{ margin: 0, fontSize: '1.1rem', color: '#F87171' }}>Unable to Open Gradebook</h3>
        <p style={{ margin: 0, fontSize: '0.875rem', textAlign: 'center', maxWidth: '480px' }}>{error}</p>
        <button
          onClick={fetchMatrix}
          style={{
            padding: '0.5rem 1rem',
            borderRadius: '6px',
            backgroundColor: '#2563EB',
            color: '#FFFFFF',
            border: 'none',
            fontSize: '0.85rem',
            fontWeight: 600,
            cursor: 'pointer',
          }}
        >
          Try Again
        </button>
      </div>
    );
  }

  const isLocked = matrixData.submission?.status === 'SUBMITTED';
  const isPrimary = matrixData.submission?.isPrimaryTeacher;
  const canSubmit = matrixData.submission?.canSubmit && !isLocked;
  const { isComplete, missingCount } = checkCompleteness();

  return (
    <div
      id="gradebook-score-matrix"
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: '1.25rem',
        backgroundColor: '#0F172A',
        borderRadius: '12px',
        border: '1px solid rgba(255, 255, 255, 0.08)',
        padding: '1.5rem',
        boxShadow: '0 8px 30px rgba(0, 0, 0, 0.3)',
      }}
    >
      {/* HEADER / TOOLBAR */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '1rem',
          borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
          paddingBottom: '1.25rem',
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '0.35rem' }}>
            <h2 style={{ margin: 0, fontSize: '1.35rem', fontWeight: 800, color: '#F8FAFC' }}>
              {matrixData.subject.name}
            </h2>
            <span
              style={{
                fontSize: '0.8rem',
                fontWeight: 700,
                padding: '2px 8px',
                borderRadius: '6px',
                backgroundColor: 'rgba(20, 184, 166, 0.15)',
                color: '#5EEAD4',
                border: '1px solid rgba(20, 184, 166, 0.3)',
              }}
            >
              {matrixData.subject.code}
            </span>
            {isLocked ? (
              <span
                id="gradebook-status-badge-submitted"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.35rem',
                  fontSize: '0.75rem',
                  fontWeight: 700,
                  padding: '3px 9px',
                  borderRadius: '20px',
                  backgroundColor: 'rgba(16, 185, 129, 0.2)',
                  color: '#6EE7B7',
                  border: '1px solid #10B981',
                }}
              >
                <Lock size={12} />
                SUBMITTED & LOCKED
              </span>
            ) : (
              <span
                id="gradebook-status-badge-draft"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.35rem',
                  fontSize: '0.75rem',
                  fontWeight: 700,
                  padding: '3px 9px',
                  borderRadius: '20px',
                  backgroundColor: 'rgba(245, 158, 11, 0.15)',
                  color: '#FDE68A',
                  border: '1px solid rgba(245, 158, 11, 0.4)',
                }}
              >
                DRAFT / EDITABLE
              </span>
            )}
          </div>
          <p style={{ margin: 0, fontSize: '0.85rem', color: '#94A3B8' }}>
            {matrixData.class.name} {matrixData.classArm ? `• Arm: ${matrixData.classArm.name}` : '• Class-Wide'} |{' '}
            {matrixData.academicYear.name} • {matrixData.term.name} | Total Students: {matrixData.totalStudents}
          </p>
        </div>

        {/* RIGHT CONTROLS: AUTOSAVE PILL + SUBMIT BUTTON */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem', flexWrap: 'wrap' }}>
          {!isLocked && (
            <GradebookAutosavePill
              status={autosaveStatus}
              errorMessage={autosaveError}
              onRetry={triggerAutosave}
            />
          )}

          {!isLocked && (
            <button
              type="button"
              id="btn-submit-gradebook"
              disabled={!canSubmit || submitting}
              onClick={handleSubmitGradebook}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.5rem',
                padding: '0.45rem 1.1rem',
                borderRadius: '8px',
                backgroundColor: canSubmit ? '#10B981' : '#334155',
                color: canSubmit ? '#FFFFFF' : '#94A3B8',
                border: 'none',
                fontSize: '0.85rem',
                fontWeight: 700,
                cursor: canSubmit ? 'pointer' : 'not-allowed',
                boxShadow: canSubmit ? '0 2px 8px rgba(16, 185, 129, 0.3)' : 'none',
                transition: 'all 0.15s ease',
              }}
              title={
                !isPrimary
                  ? 'Only the primary teacher can officially submit the gradebook'
                  : !isComplete
                  ? `Gradebook is incomplete (${missingCount} scores unentered)`
                  : 'Submit gradebook for official grading calculation'
              }
            >
              {submitting ? (
                <>
                  <RefreshCw size={14} className="animate-spin" />
                  <span>Submitting...</span>
                </>
              ) : (
                <>
                  <Send size={14} />
                  <span>Submit Gradebook</span>
                </>
              )}
            </button>
          )}

          {onClose && (
            <button
              type="button"
              id="btn-close-gradebook-matrix"
              onClick={onClose}
              style={{
                background: 'rgba(255, 255, 255, 0.05)',
                border: '1px solid rgba(255, 255, 255, 0.1)',
                color: '#CBD5E1',
                padding: '0.45rem',
                borderRadius: '8px',
                cursor: 'pointer',
              }}
              title="Close Gradebook"
            >
              <X size={18} />
            </button>
          )}
        </div>
      </div>

      {/* NOTICES: INCOMPLETE / CO-TEACHER RESTRICTION / ERROR */}
      {submitError && (
        <div
          id="gradebook-submit-error-banner"
          style={{
            padding: '0.75rem 1rem',
            borderRadius: '8px',
            backgroundColor: 'rgba(239, 68, 68, 0.15)',
            border: '1px solid rgba(239, 68, 68, 0.3)',
            color: '#FCA5A5',
            fontSize: '0.85rem',
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
          }}
        >
          <AlertCircle size={16} color="#EF4444" style={{ flexShrink: 0 }} />
          <span>{submitError}</span>
        </div>
      )}

      {!isLocked && !isPrimary && (
        <div
          id="co-teacher-readonly-notice"
          style={{
            padding: '0.65rem 1rem',
            borderRadius: '8px',
            backgroundColor: 'rgba(59, 130, 246, 0.1)',
            border: '1px solid rgba(59, 130, 246, 0.25)',
            color: '#93C5FD',
            fontSize: '0.8rem',
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
          }}
        >
          <Info size={15} color="#3B82F6" style={{ flexShrink: 0 }} />
          <span>
            <strong>Co-Teacher / Assistant Mode:</strong> You are authorized to enter and save score drafts. Only the Primary Teacher can officially submit the completed gradebook.
          </span>
        </div>
      )}

      {isLocked && (
        <div
          id="gradebook-locked-banner"
          style={{
            padding: '0.65rem 1rem',
            borderRadius: '8px',
            backgroundColor: 'rgba(16, 185, 129, 0.1)',
            border: '1px solid rgba(16, 185, 129, 0.25)',
            color: '#A7F3D0',
            fontSize: '0.8rem',
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
          }}
        >
          <Lock size={15} color="#10B981" style={{ flexShrink: 0 }} />
          <span>
            This gradebook was officially submitted by the Primary Teacher. Scores are locked to preserve grading reproducibility and audit integrity.
          </span>
        </div>
      )}

      {/* MATRIX TABLE WRAPPER (RESPONSIVE HORIZONTAL SCROLL) */}
      <div
        style={{
          position: 'relative',
          overflowX: 'auto',
          borderRadius: '8px',
          border: '1px solid rgba(255, 255, 255, 0.08)',
          backgroundColor: '#1E293B',
          maxWidth: '100%',
        }}
      >
        <table
          id="gradebook-matrix-table"
          style={{
            width: '100%',
            borderCollapse: 'separate',
            borderSpacing: 0,
            fontSize: '0.85rem',
            textAlign: 'left',
          }}
        >
          <thead>
            {/* COMPONENT HEADERS */}
            <tr style={{ backgroundColor: '#1E293B' }}>
              {/* STICKY STUDENT HEADER */}
              <th
                style={{
                  position: 'sticky',
                  left: 0,
                  zIndex: 20,
                  backgroundColor: '#1E293B',
                  padding: '1rem',
                  minWidth: '220px',
                  maxWidth: '260px',
                  borderBottom: '2px solid rgba(255, 255, 255, 0.1)',
                  borderRight: '2px solid rgba(255, 255, 255, 0.1)',
                  boxShadow: '2px 0 6px rgba(0, 0, 0, 0.25)',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: '#F1F5F9' }}>
                  <Users size={16} color="var(--teal-primary, #14B8A6)" />
                  <span style={{ fontWeight: 700 }}>Student</span>
                </div>
                <div style={{ fontSize: '0.72rem', color: '#64748B', marginTop: '2px' }}>
                  Admission No. • Name
                </div>
              </th>

              {/* DYNAMIC ASSESSMENT COMPONENTS */}
              {matrixData.components.map((comp) => (
                <th
                  key={comp.id}
                  style={{
                    padding: '0.85rem 1rem',
                    minWidth: '180px',
                    borderBottom: '2px solid rgba(255, 255, 255, 0.1)',
                    borderRight: '1px solid rgba(255, 255, 255, 0.06)',
                    textAlign: 'center',
                  }}
                >
                  <div style={{ fontWeight: 700, color: '#F8FAFC', fontSize: '0.85rem' }}>
                    {comp.name}
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.4rem', marginTop: '3px' }}>
                    <span
                      style={{
                        fontSize: '0.7rem',
                        fontWeight: 600,
                        padding: '1px 5px',
                        borderRadius: '4px',
                        backgroundColor: 'rgba(255, 255, 255, 0.06)',
                        color: '#94A3B8',
                      }}
                    >
                      {comp.code}
                    </span>
                    <span
                      style={{
                        fontSize: '0.72rem',
                        fontWeight: 700,
                        color: '#34D399',
                      }}
                    >
                      Max: {comp.maxScore}
                    </span>
                    <span
                      style={{
                        fontSize: '0.72rem',
                        fontWeight: 600,
                        color: '#60A5FA',
                      }}
                    >
                      ({comp.weight}%)
                    </span>
                  </div>
                </th>
              ))}
            </tr>
          </thead>

          <tbody>
            {matrixData.students.length === 0 ? (
              <tr>
                <td
                  colSpan={matrixData.components.length + 1}
                  style={{
                    padding: '3rem',
                    textAlign: 'center',
                    color: '#64748B',
                  }}
                >
                  No students are enrolled in this class cohort.
                </td>
              </tr>
            ) : (
              matrixData.students.map((student, idx) => {
                return (
                  <tr
                    key={student.id}
                    style={{
                      backgroundColor: idx % 2 === 0 ? 'rgba(15, 23, 42, 0.4)' : 'rgba(30, 41, 59, 0.4)',
                      transition: 'background 0.15s ease',
                    }}
                  >
                    {/* STICKY STUDENT CELL */}
                    <td
                      style={{
                        position: 'sticky',
                        left: 0,
                        zIndex: 10,
                        backgroundColor: idx % 2 === 0 ? '#131D31' : '#172237',
                        padding: '0.85rem 1rem',
                        borderBottom: '1px solid rgba(255, 255, 255, 0.05)',
                        borderRight: '2px solid rgba(255, 255, 255, 0.1)',
                        boxShadow: '2px 0 6px rgba(0, 0, 0, 0.25)',
                      }}
                    >
                      <div style={{ fontWeight: 700, color: '#F1F5F9' }}>
                        {student.lastName}, {student.firstName}
                      </div>
                      <div style={{ fontSize: '0.72rem', color: '#94A3B8', marginTop: '2px' }}>
                        {student.admissionNumber}
                      </div>
                    </td>

                    {/* COMPONENT SCORE CELLS */}
                    {matrixData.components.map((comp) => {
                      const key = `${student.id}:${comp.id}`;
                      const cell = cellMap[key] || {
                        score: '',
                        isAbsent: false,
                        isExempt: false,
                        version: 0,
                        isDirty: false,
                        error: null,
                      };

                      const hasError = Boolean(cell.error);

                      return (
                        <td
                          key={comp.id}
                          style={{
                            padding: '0.6rem 0.85rem',
                            borderBottom: '1px solid rgba(255, 255, 255, 0.05)',
                            borderRight: '1px solid rgba(255, 255, 255, 0.06)',
                            textAlign: 'center',
                            verticalAlign: 'middle',
                          }}
                        >
                          <div
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              gap: '0.4rem',
                            }}
                          >
                            {/* NUMERIC SCORE INPUT */}
                            <input
                              type="number"
                              id={`cell-score-${student.id}-${comp.id}`}
                              min={0}
                              max={comp.maxScore}
                              step="0.01"
                              disabled={isLocked || cell.isAbsent || cell.isExempt}
                              value={cell.score !== null ? cell.score : ''}
                              onChange={(e) => handleScoreChange(student.id, comp, e.target.value)}
                              placeholder={cell.isAbsent ? 'ABS' : cell.isExempt ? 'EXM' : '—'}
                              style={{
                                width: '70px',
                                textAlign: 'center',
                                padding: '0.4rem 0.3rem',
                                borderRadius: '6px',
                                fontSize: '0.9rem',
                                fontWeight: 700,
                                backgroundColor: cell.isAbsent || cell.isExempt
                                  ? 'rgba(15, 23, 42, 0.7)'
                                  : isLocked
                                  ? 'rgba(30, 41, 59, 0.5)'
                                  : 'rgba(15, 23, 42, 0.9)',
                                color: cell.isAbsent
                                  ? '#F87171'
                                  : cell.isExempt
                                  ? '#C084FC'
                                  : hasError
                                  ? '#EF4444'
                                  : '#FFFFFF',
                                border: hasError
                                  ? '2px solid #EF4444'
                                  : cell.isDirty
                                  ? '1px solid #F59E0B'
                                  : '1px solid rgba(255, 255, 255, 0.15)',
                                outline: 'none',
                                cursor: isLocked || cell.isAbsent || cell.isExempt ? 'not-allowed' : 'text',
                                transition: 'all 0.15s ease',
                              }}
                              title={cell.error || `Max: ${comp.maxScore}`}
                            />

                            {/* ABSENT TOGGLE BUTTON */}
                            <button
                              type="button"
                              id={`btn-abs-${student.id}-${comp.id}`}
                              disabled={isLocked}
                              onClick={() => handleToggleAbsent(student.id, comp.id)}
                              style={{
                                padding: '0.35rem 0.45rem',
                                borderRadius: '4px',
                                fontSize: '0.68rem',
                                fontWeight: 700,
                                backgroundColor: cell.isAbsent
                                  ? 'rgba(239, 68, 68, 0.3)'
                                  : 'rgba(255, 255, 255, 0.05)',
                                color: cell.isAbsent ? '#FCA5A5' : '#64748B',
                                border: cell.isAbsent ? '1px solid #EF4444' : '1px solid rgba(255, 255, 255, 0.1)',
                                cursor: isLocked ? 'not-allowed' : 'pointer',
                                transition: 'all 0.15s ease',
                              }}
                              title="Mark Absent"
                            >
                              ABS
                            </button>

                            {/* EXEMPT TOGGLE BUTTON */}
                            <button
                              type="button"
                              id={`btn-exm-${student.id}-${comp.id}`}
                              disabled={isLocked}
                              onClick={() => handleToggleExempt(student.id, comp.id)}
                              style={{
                                padding: '0.35rem 0.45rem',
                                borderRadius: '4px',
                                fontSize: '0.68rem',
                                fontWeight: 700,
                                backgroundColor: cell.isExempt
                                  ? 'rgba(168, 85, 247, 0.3)'
                                  : 'rgba(255, 255, 255, 0.05)',
                                color: cell.isExempt ? '#D8B4FE' : '#64748B',
                                border: cell.isExempt ? '1px solid #A855F7' : '1px solid rgba(255, 255, 255, 0.1)',
                                cursor: isLocked ? 'not-allowed' : 'pointer',
                                transition: 'all 0.15s ease',
                              }}
                              title="Mark Exempt"
                            >
                              EXM
                            </button>
                          </div>

                          {/* INLINE CELL ERROR */}
                          {hasError && (
                            <div
                              style={{
                                fontSize: '0.65rem',
                                color: '#EF4444',
                                marginTop: '3px',
                                fontWeight: 600,
                              }}
                            >
                              {cell.error}
                            </div>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* CONCURRENCY MODAL */}
      <GradebookConcurrencyModal
        isOpen={showConcurrencyModal}
        onReload={fetchMatrix}
        onClose={() => setShowConcurrencyModal(false)}
      />
    </div>
  );
}
