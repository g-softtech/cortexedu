'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { apiFetch } from '@/lib/api-client';
import { GradebookAutosavePill, AutosaveStatus } from './GradebookAutosavePill';
import { GradebookConcurrencyModal } from './GradebookConcurrencyModal';
import { GradebookBulkScoreModal } from './GradebookBulkScoreModal';
import { GradebookScoreAuditModal } from './GradebookScoreAuditModal';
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
  Info,
  FileSpreadsheet,
  History,
} from 'lucide-react';

export interface AssessmentComponentHeader {
  id: string;
  name?: string;
  title?: string;
  code?: string;
  assessmentTypeName?: string;
  assessmentTypeCode?: string;
  category?: string | null;
  categoryDisplayName?: string;
  deliveryMethod?: 'CBT' | 'MANUAL';
  deliveryMode?: 'CBT' | 'MANUAL';
  maxScore: number;
  weight: number;
  sequenceOrder?: number;
  classArmId?: string | null;
  isArmOverride?: boolean;
  cbtExam?: { id: string; title: string; status: string } | null;
  assessmentType?: {
    id: string;
    name: string;
    code: string;
    category?: string | null;
  };
}

export interface CellScoreState {
  score: number | string | null;
  isAbsent: boolean;
  isExempt: boolean;
  version: number;
  provenance?: 'MANUAL' | 'CBT' | 'CBT_MANUAL_OVERRIDE';
  isDirty?: boolean;
  error?: string | null;
}

export interface StudentRow {
  id?: string;
  studentId?: string;
  enrollmentId?: string;
  studentNumber?: string;
  admissionNumber?: string;
  subjectGroup?: { id: string; name: string; code: string } | null;
  firstName: string;
  lastName: string;
  middleName?: string | null;
  photoUrl?: string | null;
  subjectResultId?: string | null;
  expectedVersion?: number;
  totalScore?: number | null;
  letterGrade?: string | null;
  remark?: string | null;
  isIncomplete?: boolean;
  isAllExempt?: boolean;
  scores: Record<string, {
    id?: string;
    score: number | null;
    maxScore?: number;
    weight?: number;
    isAbsent: boolean;
    isExempt: boolean;
    provenance?: 'MANUAL' | 'CBT' | 'CBT_MANUAL_OVERRIDE';
    version: number;
  }>;
}

export interface GradebookMatrixData {
  academicYear?: { id: string; name: string };
  term?: { id: string; name: string };
  class?: { id: string; name: string };
  classArm?: { id: string; name: string } | null;
  subject?: { id: string; name: string; code?: string };
  components: AssessmentComponentHeader[];
  students: StudentRow[];
  submission: {
    id?: string | null;
    status: 'DRAFT' | 'SUBMITTED' | 'APPROVED' | 'REJECTED' | 'PUBLISHED';
    version?: number;
    submittedAt?: string | null;
    rejectionReason?: string | null;
    canSubmit: boolean;
    assignmentRole: 'PRIMARY' | 'CO_TEACHER' | 'ASSISTANT' | null;
    isPrimaryTeacher: boolean;
  };
  permissions?: {
    role: string;
    isPrimaryTeacher: boolean;
    canEdit: boolean;
    canSubmit: boolean;
  };
  totalStudents?: number;
}

interface GradebookScoreMatrixProps {
  schoolId: string;
  academicYearId: string;
  termId: string;
  classId: string;
  classArmId?: string | null;
  subjectId: string;
  subjectName?: string;
  subjectCode?: string;
  className?: string;
  classArmName?: string;
  academicYearName?: string;
  termName?: string;
  onClose?: () => void;
}

export function GradebookScoreMatrix({
  schoolId,
  academicYearId,
  termId,
  classId,
  classArmId,
  subjectId,
  subjectName,
  subjectCode,
  className,
  classArmName,
  academicYearName,
  termName,
  onClose,
}: GradebookScoreMatrixProps) {
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [matrixData, setMatrixData] = useState<GradebookMatrixData | null>(null);

  // Score cells matrix: map of `${studentId}:${componentId}` -> CellScoreState
  const [cellMap, setCellMap] = useState<Record<string, CellScoreState>>({});
  const cellMapRef = useRef<Record<string, CellScoreState>>(cellMap);
  cellMapRef.current = cellMap;
  const matrixDataRef = useRef<GradebookMatrixData | null>(matrixData);
  matrixDataRef.current = matrixData;

  // Autosave state
  const [autosaveStatus, setAutosaveStatus] = useState<AutosaveStatus>('SAVED');
  const [autosaveError, setAutosaveError] = useState<string | null>(null);
  const [showConcurrencyModal, setShowConcurrencyModal] = useState<boolean>(false);

  // Submit modal / status
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitSuccess, setSubmitSuccess] = useState<boolean>(false);

  // Bulk Entry modal state
  const [isBulkModalOpen, setIsBulkModalOpen] = useState<boolean>(false);
  const [bulkSelectedComponent, setBulkSelectedComponent] = useState<AssessmentComponentHeader | null>(null);
  const [bulkInitialText, setBulkInitialText] = useState<string>('');
  const [bulkStartIndex, setBulkStartIndex] = useState<number>(0);
  const [bulkNotice, setBulkNotice] = useState<{
    text: string;
    isSaving: boolean;
    isSuccess: boolean;
    isError: boolean;
  } | null>(null);

  // Score Audit & Remark Modal State
  const [isAuditModalOpen, setIsAuditModalOpen] = useState<boolean>(false);
  const [auditTargetStudent, setAuditTargetStudent] = useState<StudentRow | null>(null);
  const [auditTargetComponent, setAuditTargetComponent] = useState<AssessmentComponentHeader | null>(null);
  const [auditTargetCell, setAuditTargetCell] = useState<CellScoreState | null>(null);

  // Debounce and Autosave Queue Refs
  const dirtyKeysRef = useRef<Set<string>>(new Set());
  const debounceTimerRef = useRef<NodeJS.Timeout | null>(null);
  const isSavingRef = useRef<boolean>(false);
  const saveQueuedRef = useRef<boolean>(false);
  const bulkOperationRef = useRef<{ count: number } | null>(null);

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
        for (const student of data.students || []) {
          const sId = student.id || student.studentId;
          for (const comp of data.components || []) {
            const key = `${sId}:${comp.id}`;
            const serverScore = student.scores ? student.scores[comp.id] : undefined;
            if (serverScore) {
              initialCells[key] = {
                score: serverScore.score !== null && serverScore.score !== undefined ? serverScore.score : '',
                isAbsent: Boolean(serverScore.isAbsent),
                isExempt: Boolean(serverScore.isExempt),
                version: serverScore.version || 1,
                provenance: serverScore.provenance,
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
    if (isSavingRef.current) {
      saveQueuedRef.current = true;
      return;
    }

    const currentMatrix = matrixDataRef.current;
    if (!currentMatrix || dirtyKeysRef.current.size === 0) {
      return;
    }

    if (currentMatrix.submission?.status === 'SUBMITTED') {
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

    const currentCells = cellMapRef.current;
    for (const key of dirtyKeys) {
      const cell = currentCells[key];
      if (!cell) continue;

      if (cell.error) {
        setAutosaveStatus('ERROR');
        setAutosaveError(cell.error);
        if (bulkOperationRef.current) {
          bulkOperationRef.current = null;
          setBulkNotice({
            text: `Validation error prevented save: ${cell.error}`,
            isSaving: false,
            isSuccess: false,
            isError: true,
          });
        }
        return; // Halt autosave until validation fixed
      }

      const [studentId, componentId] = key.split(':');
      const numScore = cell.score !== '' && cell.score !== null ? Number(cell.score) : null;
      const studentObj = currentMatrix.students.find((st) => (st.id || st.studentId) === studentId);
      const studentExpectedVersion = studentObj?.expectedVersion || 1;

      payloadScores.push({
        studentId,
        assessmentComponentId: componentId,
        score: numScore,
        isAbsent: cell.isAbsent,
        isExempt: cell.isExempt,
        expectedVersion: studentExpectedVersion,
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
        }),
      });

      if (res.success && res.data) {
        // Update versions and clear dirty flags
        const savedScores: Array<{
          studentId: string;
          assessmentComponentId: string;
          version: number;
          provenance?: 'MANUAL' | 'CBT' | 'CBT_MANUAL_OVERRIDE';
        }> = res.data.scores;
        setCellMap((prev) => {
          const updated = { ...prev };
          for (const s of savedScores) {
            const key = `${s.studentId}:${s.assessmentComponentId}`;
            if (updated[key]) {
              updated[key] = {
                ...updated[key],
                version: s.version,
                ...(s.provenance ? { provenance: s.provenance } : {}),
                isDirty: false,
              };
            }
          }
          return updated;
        });

        for (const s of savedScores) {
          dirtyKeysRef.current.delete(`${s.studentId}:${s.assessmentComponentId}`);
        }

        if (res.data.updatedVersions || res.data.calculations) {
          setMatrixData((prev) => {
            if (!prev) return prev;
            const updatedMatrix = {
              ...prev,
              students: prev.students.map((st) => {
                const sId = st.id || st.studentId;
                const newVer = sId && res.data.updatedVersions ? res.data.updatedVersions[sId] : undefined;
                const calc = sId && res.data.calculations ? res.data.calculations[sId] : undefined;
                if (newVer !== undefined || calc) {
                  return {
                    ...st,
                    ...(newVer !== undefined ? { expectedVersion: newVer } : {}),
                    ...(calc ? {
                      totalScore: calc.totalScore,
                      letterGrade: calc.letterGrade,
                      remark: calc.remark,
                      isIncomplete: calc.isIncomplete,
                    } : {}),
                  };
                }
                return st;
              }),
            };
            matrixDataRef.current = updatedMatrix;
            return updatedMatrix;
          });
        }

        setAutosaveStatus('SAVED');

        // Transition bulk notice to confirmed backend persistence
        if (bulkOperationRef.current) {
          const bulkCount = bulkOperationRef.current.count;
          bulkOperationRef.current = null;
          setBulkNotice({
            text: `Bulk score entry applied for ${bulkCount} students. All changes saved to server.`,
            isSaving: false,
            isSuccess: true,
            isError: false,
          });
          setTimeout(() => {
            setBulkNotice((prev) => (prev?.isSuccess ? null : prev));
          }, 4500);
        }
      } else {
        setAutosaveStatus('ERROR');
        setAutosaveError(res.message || 'Failed to save draft');
        if (bulkOperationRef.current) {
          bulkOperationRef.current = null;
          setBulkNotice({
            text: `Bulk score entry could not be saved: ${res.message || 'Server rejected changes'}`,
            isSaving: false,
            isSuccess: false,
            isError: true,
          });
        }
      }
    } catch (err: any) {
      if (err.statusCode === 409) {
        // Concurrency conflict
        setAutosaveStatus('CONFLICT');
        setAutosaveError('Stale version conflict: Another session modified this gradebook');
        setShowConcurrencyModal(true);
        if (bulkOperationRef.current) {
          bulkOperationRef.current = null;
          setBulkNotice({
            text: 'Bulk save conflict: Another session modified this gradebook. Reload required.',
            isSaving: false,
            isSuccess: false,
            isError: true,
          });
        }
      } else {
        setAutosaveStatus('ERROR');
        setAutosaveError(err.message || 'Autosave failed');
        if (bulkOperationRef.current) {
          bulkOperationRef.current = null;
          setBulkNotice({
            text: `Bulk save failed: ${err.message || 'Network error'}`,
            isSaving: false,
            isSuccess: false,
            isError: true,
          });
        }
      }
    } finally {
      isSavingRef.current = false;
      if (saveQueuedRef.current && dirtyKeysRef.current.size > 0) {
        saveQueuedRef.current = false;
        triggerAutosave();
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

    setCellMap((prev) => {
      const current = prev[key];
      const targetProv =
        current?.provenance === 'CBT'
          ? 'CBT_MANUAL_OVERRIDE'
          : current?.provenance;

      return {
        ...prev,
        [key]: {
          ...current,
          score: val,
          isAbsent: false,
          isExempt: false,
          provenance: targetProv,
          isDirty: true,
          error: errorMsg,
        },
      };
    });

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
      const targetProv =
        current.provenance === 'CBT'
          ? 'CBT_MANUAL_OVERRIDE'
          : current.provenance;

      return {
        ...prev,
        [key]: {
          ...current,
          isAbsent: nextAbsent,
          isExempt: false, // Mutually exclusive
          score: nextAbsent ? '' : current.score,
          provenance: targetProv,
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
      const targetProv =
        current.provenance === 'CBT'
          ? 'CBT_MANUAL_OVERRIDE'
          : current.provenance;

      return {
        ...prev,
        [key]: {
          ...current,
          isExempt: nextExempt,
          isAbsent: false, // Mutually exclusive
          score: nextExempt ? '' : current.score,
          provenance: targetProv,
          isDirty: true,
          error: null,
        },
      };
    });

    dirtyKeysRef.current.add(key);
    scheduleAutosave();
  };

  // Keyboard Navigation: Enter and ArrowDown advance to next student in same column; ArrowUp returns to previous student.
  const handleScoreKeyDown = (
    e: React.KeyboardEvent<HTMLInputElement>,
    studentIndex: number,
    componentId: string
  ) => {
    if (!matrixData?.students || matrixData.students.length === 0) return;

    if (e.key === 'Enter' || e.key === 'ArrowDown') {
      e.preventDefault();
      // Boundary check: if already at the last student, stay on the last student
      if (studentIndex < matrixData.students.length - 1) {
        const nextStudent = matrixData.students[studentIndex + 1];
        const nextId = nextStudent.id || nextStudent.studentId;
        const targetInput = document.getElementById(`cell-score-${nextId}-${componentId}`) as HTMLInputElement | null;
        if (targetInput) {
          targetInput.focus();
          targetInput.select?.();
        }
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      // Boundary check: if at the first student, stay on the first student
      if (studentIndex > 0) {
        const prevStudent = matrixData.students[studentIndex - 1];
        const prevId = prevStudent.id || prevStudent.studentId;
        const targetInput = document.getElementById(`cell-score-${prevId}-${componentId}`) as HTMLInputElement | null;
        if (targetInput) {
          targetInput.focus();
          targetInput.select?.();
        }
      }
    }
  };

  // Safe Multi-Row Clipboard Paste Handler
  const handleScorePaste = (
    e: React.ClipboardEvent<HTMLInputElement>,
    studentIndex: number,
    component: AssessmentComponentHeader
  ) => {
    const pasteText = e.clipboardData.getData('text');
    if (pasteText.includes('\n') || pasteText.includes('\r') || pasteText.includes('\t')) {
      e.preventDefault();
      setBulkSelectedComponent(component);
      setBulkStartIndex(studentIndex);
      setBulkInitialText(pasteText);
      setIsBulkModalOpen(true);
    }
  };

  // Handle Applying Bulk Scores from Modal
  const handleApplyBulkScores = (
    updates: Array<{
      studentId: string;
      componentId: string;
      score: number | null;
      isAbsent: boolean;
      isExempt: boolean;
    }>
  ) => {
    const currentStatus = matrixData?.submission?.status;
    if (currentStatus === 'SUBMITTED' || currentStatus === 'APPROVED' || currentStatus === 'PUBLISHED') return;
    if (!updates || updates.length === 0) return;

    setCellMap((prev) => {
      const updated = { ...prev };
      for (const u of updates) {
        const key = `${u.studentId}:${u.componentId}`;
        const current = prev[key] || { score: '', isAbsent: false, isExempt: false, version: 0 };
        const targetProv =
          current.provenance === 'CBT'
            ? 'CBT_MANUAL_OVERRIDE'
            : current.provenance;

        updated[key] = {
          ...current,
          score: u.score !== null ? u.score : '',
          isAbsent: u.isAbsent,
          isExempt: u.isExempt,
          provenance: targetProv,
          isDirty: true,
          error: null,
        };
        dirtyKeysRef.current.add(key);
      }
      cellMapRef.current = updated;
      return updated;
    });

    bulkOperationRef.current = { count: updates.length };
    setBulkNotice({
      text: `Bulk score entry applied for ${updates.length} students. Autosaving to server...`,
      isSaving: true,
      isSuccess: false,
      isError: false,
    });
    scheduleAutosave();
  };

  // Score Audit & Historical Correction Handlers
  const handleOpenAuditModal = (student: StudentRow, comp: AssessmentComponentHeader, cell: CellScoreState) => {
    setAuditTargetStudent(student);
    setAuditTargetComponent(comp);
    setAuditTargetCell(cell);
    setIsAuditModalOpen(true);
  };

  const handleCloseAuditModal = () => {
    setIsAuditModalOpen(false);
    setAuditTargetStudent(null);
    setAuditTargetComponent(null);
    setAuditTargetCell(null);
  };

  const handleAuditScoreUpdated = (updatedData: {
    studentId: string;
    assessmentComponentId: string;
    score: number | null;
    isAbsent: boolean;
    isExempt: boolean;
    expectedVersion: number;
    totalScore?: number | null;
    letterGrade?: string | null;
    remark?: string | null;
  }) => {
    const key = `${updatedData.studentId}:${updatedData.assessmentComponentId}`;
    setCellMap((prev) => {
      const oldCell = prev[key];
      return {
        ...prev,
        [key]: {
          score: updatedData.score,
          isAbsent: updatedData.isAbsent,
          isExempt: updatedData.isExempt,
          version: (oldCell?.version || 1) + 1,
          provenance: oldCell?.provenance === 'CBT' || oldCell?.provenance === 'CBT_MANUAL_OVERRIDE'
            ? 'CBT_MANUAL_OVERRIDE'
            : (oldCell?.provenance || 'MANUAL'),
          isDirty: false,
          error: null,
        },
      };
    });

    dirtyKeysRef.current.delete(key);

    setMatrixData((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        students: prev.students.map((st) => {
          const sId = st.studentId || st.id;
          if (sId === updatedData.studentId) {
            return {
              ...st,
              expectedVersion: updatedData.expectedVersion,
              totalScore: updatedData.totalScore !== undefined ? updatedData.totalScore : st.totalScore,
              letterGrade: updatedData.letterGrade !== undefined ? updatedData.letterGrade : st.letterGrade,
              remark: updatedData.remark !== undefined ? updatedData.remark : st.remark,
            };
          }
          return st;
        }),
      };
    });
  };

  // Calculate Completeness
  const checkCompleteness = () => {
    if (!matrixData) return { isComplete: false, missingCount: 0 };
    let missingCount = 0;
    for (const student of matrixData.students || []) {
      const sId = student.id || student.studentId;
      for (const comp of matrixData.components || []) {
        const key = `${sId}:${comp.id}`;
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

  const status = matrixData.submission?.status || 'DRAFT';
  const isLocked = status === 'SUBMITTED' || status === 'APPROVED' || status === 'PUBLISHED';
  const isRejected = status === 'REJECTED';
  const isPublished = status === 'PUBLISHED';
  const isApproved = status === 'APPROVED';
  const isSubmitted = status === 'SUBMITTED';
  const isPrimary = matrixData.submission?.isPrimaryTeacher;
  const userRole = matrixData.permissions?.role || matrixData.submission?.assignmentRole || '';
  const isAdmin = userRole.includes('ADMIN') || userRole.includes('SUPER');
  const canEdit = Boolean(matrixData.permissions?.canEdit ?? !isLocked);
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
              {matrixData.subject?.name || subjectName || 'Score Entry Gradebook'}
            </h2>
            {(matrixData.subject?.code || subjectCode) && (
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
                {matrixData.subject?.code || subjectCode}
              </span>
            )}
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
            {matrixData.class?.name || className || 'Class'}{' '}
            {matrixData.classArm?.name || classArmName ? `• Arm: ${matrixData.classArm?.name || classArmName}` : '• Class-Wide'} |{' '}
            {matrixData.academicYear?.name || academicYearName || ''}{' '}
            {matrixData.term?.name || termName ? `• ${matrixData.term?.name || termName}` : ''} | Total Students:{' '}
            {matrixData.totalStudents ?? matrixData.students?.length ?? 0}
          </p>
        </div>

        {/* RIGHT CONTROLS: AUTOSAVE PILL + BULK ENTRY + SUBMIT BUTTON */}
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
              id="btn-bulk-score-entry"
              onClick={() => {
                setBulkSelectedComponent(matrixData.components[0] || null);
                setBulkStartIndex(0);
                setBulkInitialText('');
                setIsBulkModalOpen(true);
              }}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.45rem',
                padding: '0.45rem 0.95rem',
                borderRadius: '8px',
                backgroundColor: 'rgba(20, 184, 166, 0.15)',
                color: '#5EEAD4',
                border: '1px solid rgba(20, 184, 166, 0.35)',
                fontSize: '0.85rem',
                fontWeight: 700,
                cursor: 'pointer',
                transition: 'all 0.15s ease',
              }}
              title="Open Bulk Score Entry modal (supports paste from Excel/Sheets)"
            >
              <FileSpreadsheet size={15} />
              <span>Bulk Entry</span>
            </button>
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

      {/* NOTICES: INCOMPLETE / CO-TEACHER RESTRICTION / BULK APPLIED / ERROR */}
      {bulkNotice && (
        <div
          id="gradebook-bulk-applied-banner"
          data-status={bulkNotice.isSuccess ? 'saved' : bulkNotice.isError ? 'error' : 'saving'}
          style={{
            padding: '0.75rem 1rem',
            borderRadius: '8px',
            backgroundColor: bulkNotice.isError
              ? 'rgba(239, 68, 68, 0.15)'
              : bulkNotice.isSuccess
              ? 'rgba(16, 185, 129, 0.15)'
              : 'rgba(20, 184, 166, 0.15)',
            border: bulkNotice.isError
              ? '1px solid rgba(239, 68, 68, 0.35)'
              : bulkNotice.isSuccess
              ? '1px solid rgba(16, 185, 129, 0.35)'
              : '1px solid rgba(20, 184, 166, 0.35)',
            color: bulkNotice.isError
              ? '#FCA5A5'
              : bulkNotice.isSuccess
              ? '#6EE7B7'
              : '#5EEAD4',
            fontSize: '0.85rem',
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
          }}
        >
          {bulkNotice.isError ? (
            <AlertCircle size={16} color="#EF4444" style={{ flexShrink: 0 }} />
          ) : bulkNotice.isSuccess ? (
            <CheckCircle2 size={16} color="#10B981" style={{ flexShrink: 0 }} />
          ) : (
            <RefreshCw size={16} color="#14B8A6" className="animate-spin" style={{ flexShrink: 0 }} />
          )}
          <span>{bulkNotice.text}</span>
        </div>
      )}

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

      {isRejected && (
        <div
          id="gradebook-rejected-banner"
          style={{
            padding: '0.75rem 1rem',
            borderRadius: '8px',
            backgroundColor: 'rgba(239, 68, 68, 0.12)',
            border: '1px solid rgba(239, 68, 68, 0.3)',
            color: '#FCA5A5',
            fontSize: '0.85rem',
            display: 'flex',
            alignItems: 'center',
            gap: '0.6rem',
          }}
        >
          <AlertTriangle size={18} color="#EF4444" style={{ flexShrink: 0 }} />
          <div>
            <strong>Revision Required:</strong> This gradebook was returned for correction by administration.
            {matrixData.submission?.rejectionReason && (
              <div style={{ marginTop: '3px', color: '#FEE2E2', fontSize: '0.8rem' }}>
                <em>Reason: "{matrixData.submission.rejectionReason}"</em>
              </div>
            )}
            <div style={{ marginTop: '2px', fontSize: '0.75rem', color: '#CBD5E1' }}>
              Scores are unlocked for editing. Once corrected, click Submit Gradebook to resubmit.
            </div>
          </div>
        </div>
      )}

      {isPublished && (
        <div
          id="gradebook-published-banner"
          style={{
            padding: '0.65rem 1rem',
            borderRadius: '8px',
            backgroundColor: 'rgba(16, 185, 129, 0.12)',
            border: '1px solid rgba(16, 185, 129, 0.3)',
            color: '#A7F3D0',
            fontSize: '0.85rem',
            display: 'flex',
            alignItems: 'center',
            gap: '0.6rem',
          }}
        >
          <Lock size={18} color="#10B981" style={{ flexShrink: 0 }} />
          <span>
            <strong>Results Officially Published:</strong> Gradebook scores, calculated totals, and student rankings are sealed and published. Routine edits are prohibited.
          </span>
        </div>
      )}

      {isSubmitted && (
        <div
          id="gradebook-locked-banner"
          style={{
            padding: '0.65rem 1rem',
            borderRadius: '8px',
            backgroundColor: 'rgba(59, 130, 246, 0.12)',
            border: '1px solid rgba(59, 130, 246, 0.3)',
            color: '#93C5FD',
            fontSize: '0.85rem',
            display: 'flex',
            alignItems: 'center',
            gap: '0.6rem',
          }}
        >
          <Lock size={18} color="#3B82F6" style={{ flexShrink: 0 }} />
          <span>
            This gradebook was officially submitted by the Primary Teacher. Scores are locked pending administrative review and approval.
          </span>
        </div>
      )}

      {isApproved && (
        <div
          id="gradebook-approved-banner"
          style={{
            padding: '0.65rem 1rem',
            borderRadius: '8px',
            backgroundColor: 'rgba(16, 185, 129, 0.12)',
            border: '1px solid rgba(16, 185, 129, 0.3)',
            color: '#A7F3D0',
            fontSize: '0.85rem',
            display: 'flex',
            alignItems: 'center',
            gap: '0.6rem',
          }}
        >
          <CheckCircle2 size={18} color="#10B981" style={{ flexShrink: 0 }} />
          <span>
            Gradebook approved by administration. Pending official results publication.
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
              {matrixData.components.map((comp) => {
                const compTitle = comp.title || comp.name || comp.assessmentTypeName || 'Component';
                const compCode = comp.code || comp.assessmentTypeCode || '';
                return (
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
                      {compTitle}
                    </div>
                    {/* Independent Assessment Dimensions: 1. Category, 2. Delivery Method */}
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '3px', marginTop: '3px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
                        {/* Dimension A: Category Badge */}
                        <span
                          id={`badge-category-${comp.id}`}
                          title={`Assessment Category: ${comp.categoryDisplayName || (comp.category === 'CONTINUOUS_ASSESSMENT' ? 'Continuous Assessment' : comp.category === 'PAPER_EXAMINATION' ? 'Paper Examination' : comp.category || comp.assessmentType?.category || 'Unclassified')}`}
                          style={{
                            fontSize: '0.62rem',
                            fontWeight: 700,
                            padding: '1px 6px',
                            borderRadius: '4px',
                            backgroundColor: (comp.category === 'PAPER_EXAMINATION' || comp.assessmentType?.category === 'PAPER_EXAMINATION')
                              ? 'rgba(239, 68, 68, 0.18)'
                              : (comp.category === 'CONTINUOUS_ASSESSMENT' || comp.assessmentType?.category === 'CONTINUOUS_ASSESSMENT')
                              ? 'rgba(16, 185, 129, 0.18)'
                              : (comp.category || comp.assessmentType?.category)
                              ? 'rgba(168, 85, 247, 0.18)'
                              : 'rgba(100, 116, 139, 0.18)',
                            color: (comp.category === 'PAPER_EXAMINATION' || comp.assessmentType?.category === 'PAPER_EXAMINATION')
                              ? '#F87171'
                              : (comp.category === 'CONTINUOUS_ASSESSMENT' || comp.assessmentType?.category === 'CONTINUOUS_ASSESSMENT')
                              ? '#34D399'
                              : (comp.category || comp.assessmentType?.category)
                              ? '#C084FC'
                              : '#94A3B8',
                            border: `1px solid ${
                              (comp.category === 'PAPER_EXAMINATION' || comp.assessmentType?.category === 'PAPER_EXAMINATION')
                                ? 'rgba(248, 113, 113, 0.35)'
                                : (comp.category === 'CONTINUOUS_ASSESSMENT' || comp.assessmentType?.category === 'CONTINUOUS_ASSESSMENT')
                                ? 'rgba(52, 211, 153, 0.35)'
                                : (comp.category || comp.assessmentType?.category)
                                ? 'rgba(192, 132, 252, 0.35)'
                                : 'rgba(148, 163, 184, 0.35)'
                            }`,
                            letterSpacing: '0.02em',
                          }}
                        >
                          {comp.categoryDisplayName || (
                            comp.category === 'CONTINUOUS_ASSESSMENT' || comp.assessmentType?.category === 'CONTINUOUS_ASSESSMENT'
                              ? 'Continuous Assessment'
                              : comp.category === 'PAPER_EXAMINATION' || comp.assessmentType?.category === 'PAPER_EXAMINATION'
                              ? 'Paper Examination'
                              : comp.category || comp.assessmentType?.category || 'Unclassified'
                          )}
                        </span>

                        {/* Dimension B: Delivery Method Badge */}
                        {comp.deliveryMode === 'CBT' || comp.deliveryMethod === 'CBT' || comp.cbtExam ? (
                          <span
                            id={`badge-delivery-cbt-${comp.id}`}
                            title="Delivery Method: Computer-Based Testing (CBT Examination)"
                            style={{
                              fontSize: '0.62rem',
                              fontWeight: 700,
                              padding: '1px 6px',
                              borderRadius: '4px',
                              backgroundColor: 'rgba(20, 184, 166, 0.18)',
                              color: '#2DD4BF',
                              border: '1px solid rgba(45, 212, 191, 0.35)',
                              letterSpacing: '0.02em',
                            }}
                          >
                            CBT
                          </span>
                        ) : (
                          <span
                            id={`badge-delivery-manual-${comp.id}`}
                            title="Delivery Method: Manual Score Entry"
                            style={{
                              fontSize: '0.62rem',
                              fontWeight: 700,
                              padding: '1px 6px',
                              borderRadius: '4px',
                              backgroundColor: 'rgba(148, 163, 184, 0.18)',
                              color: '#94A3B8',
                              border: '1px solid rgba(148, 163, 184, 0.35)',
                              letterSpacing: '0.02em',
                            }}
                          >
                            Manual
                          </span>
                        )}
                      </div>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.4rem', marginTop: '3px' }}>
                      {compCode && (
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
                          {compCode}
                        </span>
                      )}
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

                    {!isLocked && (
                      <div style={{ marginTop: '5px' }}>
                        <button
                          type="button"
                          id={`btn-bulk-entry-${comp.id}`}
                          onClick={() => {
                            setBulkSelectedComponent(comp);
                            setBulkStartIndex(0);
                            setBulkInitialText('');
                            setIsBulkModalOpen(true);
                          }}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '3px',
                            fontSize: '0.65rem',
                            fontWeight: 700,
                            padding: '2px 7px',
                            borderRadius: '4px',
                            backgroundColor: 'rgba(20, 184, 166, 0.1)',
                            color: '#5EEAD4',
                            border: '1px solid rgba(20, 184, 166, 0.25)',
                            cursor: 'pointer',
                            transition: 'all 0.15s ease',
                          }}
                          title={`Bulk score entry for ${compTitle}`}
                        >
                          <FileSpreadsheet size={10} />
                          <span>Bulk</span>
                        </button>
                      </div>
                    )}
                  </th>
                );
              })}

              {/* SUMMARY COLUMNS */}
              <th
                style={{
                  padding: '0.85rem 1rem',
                  minWidth: '100px',
                  borderBottom: '2px solid rgba(255, 255, 255, 0.1)',
                  borderRight: '1px solid rgba(255, 255, 255, 0.06)',
                  textAlign: 'center',
                  backgroundColor: '#1E293B',
                }}
              >
                <div style={{ fontWeight: 700, color: '#D2AD36', fontSize: '0.85rem' }}>
                  Total (100%)
                </div>
                <div style={{ fontSize: '0.72rem', color: '#94A3B8', marginTop: '3px' }}>
                  Weighted
                </div>
              </th>

              <th
                style={{
                  padding: '0.85rem 0.75rem',
                  minWidth: '80px',
                  borderBottom: '2px solid rgba(255, 255, 255, 0.1)',
                  borderRight: '1px solid rgba(255, 255, 255, 0.06)',
                  textAlign: 'center',
                  backgroundColor: '#1E293B',
                }}
              >
                <div style={{ fontWeight: 700, color: '#D2AD36', fontSize: '0.85rem' }}>
                  Grade
                </div>
                <div style={{ fontSize: '0.72rem', color: '#94A3B8', marginTop: '3px' }}>
                  Scale
                </div>
              </th>

              <th
                style={{
                  padding: '0.85rem 1rem',
                  minWidth: '120px',
                  borderBottom: '2px solid rgba(255, 255, 255, 0.1)',
                  borderRight: '1px solid rgba(255, 255, 255, 0.06)',
                  textAlign: 'center',
                  backgroundColor: '#1E293B',
                }}
              >
                <div style={{ fontWeight: 700, color: '#D2AD36', fontSize: '0.85rem' }}>
                  Remark
                </div>
                <div style={{ fontSize: '0.72rem', color: '#94A3B8', marginTop: '3px' }}>
                  Evaluation
                </div>
              </th>

              <th
                style={{
                  padding: '0.85rem 0.75rem',
                  minWidth: '100px',
                  borderBottom: '2px solid rgba(255, 255, 255, 0.1)',
                  textAlign: 'center',
                  backgroundColor: '#1E293B',
                }}
              >
                <div style={{ fontWeight: 700, color: '#D2AD36', fontSize: '0.85rem' }}>
                  Status
                </div>
                <div style={{ fontSize: '0.72rem', color: '#94A3B8', marginTop: '3px' }}>
                  Completeness
                </div>
              </th>
            </tr>
          </thead>

          <tbody>
            {matrixData.students.length === 0 ? (
              <tr>
                <td
                  colSpan={matrixData.components.length + 5}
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
                const sId = student.id || student.studentId || '';
                const sNumber = student.studentNumber || student.admissionNumber || '';

                const isRowComplete = matrixData.components.every((comp) => {
                  const cell = cellMap[`${sId}:${comp.id}`];
                  return cell && ((cell.score !== '' && cell.score !== null) || cell.isAbsent || cell.isExempt);
                });

                // Compute live weighted total if not yet returned by backend
                let displayTotal = student.totalScore;
                if ((displayTotal === null || displayTotal === undefined) && isRowComplete) {
                  let rawWeightedSum = 0;
                  let activeWeightSum = 0;
                  for (const comp of matrixData.components) {
                    const cell = cellMap[`${sId}:${comp.id}`];
                    if (!cell || cell.isExempt) continue;
                    activeWeightSum += comp.weight;
                    if (!cell.isAbsent && cell.score !== null && cell.score !== '') {
                      rawWeightedSum += (Number(cell.score) / comp.maxScore) * comp.weight;
                    }
                  }
                  if (activeWeightSum > 0) {
                    displayTotal = (rawWeightedSum / activeWeightSum) * 100;
                  }
                }

                const isDisplayIncomplete = isRowComplete ? false : (student.isIncomplete ?? true);
                return (
                  <tr
                    key={sId}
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
                        {sNumber}
                      </div>
                      <div style={{ marginTop: '3px' }}>
                        <span
                          style={{
                            display: 'inline-block',
                            fontSize: '0.65rem',
                            padding: '0.1rem 0.4rem',
                            borderRadius: '4px',
                            background: 'rgba(148, 163, 184, 0.14)',
                            color: '#CBD5E1',
                          }}
                        >
                          {student.subjectGroup?.name || 'General Curriculum'}
                        </span>
                      </div>
                    </td>

                    {/* COMPONENT SCORE CELLS */}
                    {matrixData.components.map((comp) => {
                      const key = `${sId}:${comp.id}`;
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
                              id={`cell-score-${sId}-${comp.id}`}
                              className="score-matrix-input"
                              min={0}
                              max={comp.maxScore}
                              step="0.01"
                              disabled={isLocked || cell.isAbsent || cell.isExempt}
                              value={cell.score !== null ? cell.score : ''}
                              onChange={(e) => handleScoreChange(sId, comp, e.target.value)}
                              onKeyDown={(e) => handleScoreKeyDown(e, idx, comp.id)}
                              onPaste={(e) => handleScorePaste(e, idx, comp)}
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
                              id={`btn-abs-${sId}-${comp.id}`}
                              disabled={isLocked}
                              onClick={() => handleToggleAbsent(sId, comp.id)}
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
                              id={`btn-exm-${sId}-${comp.id}`}
                              disabled={isLocked}
                              onClick={() => handleToggleExempt(sId, comp.id)}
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

                            {/* SCORE AUDIT / REMARK BUTTON */}
                            <button
                              type="button"
                              id={`btn-audit-${sId}-${comp.id}`}
                              onClick={() => handleOpenAuditModal(student, comp, cell)}
                              style={{
                                padding: '0.35rem 0.45rem',
                                borderRadius: '4px',
                                fontSize: '0.68rem',
                                fontWeight: 700,
                                backgroundColor: 'rgba(255, 255, 255, 0.05)',
                                color: '#94A3B8',
                                border: '1px solid rgba(255, 255, 255, 0.1)',
                                cursor: 'pointer',
                                transition: 'all 0.15s ease',
                                display: 'inline-flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                              }}
                              title="Score History & Remark"
                            >
                              <History size={12} />
                            </button>
                          </div>

                          {/* CBT PROVENANCE BADGE */}
                          {cell.provenance === 'CBT' && (
                            <div style={{ marginTop: '3px' }}>
                              <span
                                id={`cell-prov-${sId}-${comp.id}`}
                                title="Score imported from CBT Examination"
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '2px',
                                  fontSize: '0.62rem',
                                  fontWeight: 700,
                                  letterSpacing: '0.02em',
                                  padding: '1px 5px',
                                  borderRadius: '4px',
                                  backgroundColor: 'rgba(20, 184, 166, 0.15)',
                                  color: '#2DD4BF',
                                  border: '1px solid rgba(45, 212, 191, 0.3)',
                                  lineHeight: '1.2',
                                }}
                              >
                                CBT
                              </span>
                            </div>
                          )}
                          {cell.provenance === 'CBT_MANUAL_OVERRIDE' && (
                            <div style={{ marginTop: '3px' }}>
                              <span
                                id={`cell-prov-${sId}-${comp.id}`}
                                title="Teacher manual override of CBT score (preserved during sync)"
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '2px',
                                  fontSize: '0.62rem',
                                  fontWeight: 700,
                                  letterSpacing: '0.02em',
                                  padding: '1px 5px',
                                  borderRadius: '4px',
                                  backgroundColor: 'rgba(245, 158, 11, 0.15)',
                                  color: '#FBBF24',
                                  border: '1px solid rgba(251, 191, 36, 0.35)',
                                  lineHeight: '1.2',
                                }}
                              >
                                CBT (Edited)
                              </span>
                            </div>
                          )}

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

                    {/* TOTAL SCORE CELL */}
                    <td
                      style={{
                        padding: '0.75rem 0.5rem',
                        textAlign: 'center',
                        borderRight: '1px solid rgba(255, 255, 255, 0.06)',
                        fontWeight: 700,
                        fontSize: '0.95rem',
                        color: displayTotal !== null && displayTotal !== undefined
                          ? '#F8FAFC'
                          : '#94A3B8',
                        backgroundColor: 'rgba(30, 41, 59, 0.25)',
                      }}
                    >
                      {displayTotal !== null && displayTotal !== undefined
                        ? displayTotal.toFixed(2)
                        : student.isAllExempt
                        ? 'EXM'
                        : '—'}
                    </td>

                    {/* GRADE CELL */}
                    <td
                      style={{
                        padding: '0.75rem 0.5rem',
                        textAlign: 'center',
                        borderRight: '1px solid rgba(255, 255, 255, 0.06)',
                        backgroundColor: 'rgba(30, 41, 59, 0.25)',
                      }}
                    >
                      {student.letterGrade ? (
                        <span
                          style={{
                            display: 'inline-block',
                            padding: '2px 8px',
                            borderRadius: '4px',
                            fontSize: '0.8rem',
                            fontWeight: 800,
                            backgroundColor: student.letterGrade.startsWith('A')
                              ? 'rgba(52, 211, 153, 0.2)'
                              : student.letterGrade.startsWith('B')
                              ? 'rgba(96, 165, 250, 0.2)'
                              : student.letterGrade.startsWith('C')
                              ? 'rgba(251, 191, 36, 0.2)'
                              : student.letterGrade === 'EXM'
                              ? 'rgba(192, 132, 252, 0.2)'
                              : 'rgba(248, 113, 113, 0.2)',
                            color: student.letterGrade.startsWith('A')
                              ? '#34D399'
                              : student.letterGrade.startsWith('B')
                              ? '#60A5FA'
                              : student.letterGrade.startsWith('C')
                              ? '#FBBF24'
                              : student.letterGrade === 'EXM'
                              ? '#C084FC'
                              : '#F87171',
                          }}
                        >
                          {student.letterGrade}
                        </span>
                      ) : (
                        <span style={{ color: '#64748B' }}>—</span>
                      )}
                    </td>

                    {/* REMARK CELL */}
                    <td
                      style={{
                        padding: '0.75rem 0.5rem',
                        textAlign: 'center',
                        fontSize: '0.8rem',
                        color: '#CBD5E1',
                        borderRight: '1px solid rgba(255, 255, 255, 0.06)',
                        backgroundColor: 'rgba(30, 41, 59, 0.25)',
                      }}
                    >
                      {student.remark || '—'}
                    </td>

                    {/* STATUS CELL */}
                    <td
                      style={{
                        padding: '0.75rem 0.5rem',
                        textAlign: 'center',
                        backgroundColor: 'rgba(30, 41, 59, 0.25)',
                      }}
                    >
                      {isDisplayIncomplete ? (
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                            fontSize: '0.72rem',
                            fontWeight: 600,
                            padding: '2px 6px',
                            borderRadius: '4px',
                            backgroundColor: 'rgba(245, 158, 11, 0.15)',
                            color: '#FBBF24',
                          }}
                        >
                          <AlertCircle size={12} />
                          Incomplete
                        </span>
                      ) : (
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                            fontSize: '0.72rem',
                            fontWeight: 600,
                            padding: '2px 6px',
                            borderRadius: '4px',
                            backgroundColor: 'rgba(16, 185, 129, 0.15)',
                            color: '#34D399',
                          }}
                        >
                          <CheckCircle2 size={12} />
                          Complete
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* PROVENANCE AND STATUS LEGEND */}
      <div
        id="gradebook-matrix-legend"
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          gap: '1rem',
          padding: '0.65rem 1rem',
          borderRadius: '8px',
          backgroundColor: 'rgba(30, 41, 59, 0.6)',
          border: '1px solid rgba(255, 255, 255, 0.06)',
          fontSize: '0.75rem',
          color: '#94A3B8',
          marginTop: '0.5rem',
        }}
      >
        <span style={{ fontWeight: 600, color: '#E2E8F0' }}>Legend:</span>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
          <span
            style={{
              padding: '1px 5px',
              borderRadius: '4px',
              backgroundColor: 'rgba(20, 184, 166, 0.15)',
              color: '#2DD4BF',
              border: '1px solid rgba(45, 212, 191, 0.3)',
              fontSize: '0.65rem',
              fontWeight: 700,
            }}
          >
            CBT
          </span>
          <span>Computer-Based Test Score</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
          <span
            style={{
              padding: '1px 5px',
              borderRadius: '4px',
              backgroundColor: 'rgba(245, 158, 11, 0.15)',
              color: '#FBBF24',
              border: '1px solid rgba(251, 191, 36, 0.35)',
              fontSize: '0.65rem',
              fontWeight: 700,
            }}
          >
            CBT (Edited)
          </span>
          <span>Manual Teacher Override (Protected)</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
          <span
            style={{
              padding: '1px 5px',
              borderRadius: '4px',
              backgroundColor: 'rgba(239, 68, 68, 0.2)',
              color: '#FCA5A5',
              border: '1px solid #EF4444',
              fontSize: '0.65rem',
              fontWeight: 700,
            }}
          >
            ABS
          </span>
          <span>Absent</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
          <span
            style={{
              padding: '1px 5px',
              borderRadius: '4px',
              backgroundColor: 'rgba(168, 85, 247, 0.2)',
              color: '#D8B4FE',
              border: '1px solid #A855F7',
              fontSize: '0.65rem',
              fontWeight: 700,
            }}
          >
            EXM
          </span>
          <span>Exempt</span>
        </div>
      </div>

      {/* CONCURRENCY MODAL */}
      <GradebookConcurrencyModal
        isOpen={showConcurrencyModal}
        onReload={fetchMatrix}
        onClose={() => setShowConcurrencyModal(false)}
      />

      {/* BULK SCORE ENTRY MODAL */}
      <GradebookBulkScoreModal
        isOpen={isBulkModalOpen}
        onClose={() => setIsBulkModalOpen(false)}
        component={bulkSelectedComponent}
        components={matrixData.components}
        onSelectComponent={(comp) => setBulkSelectedComponent(comp)}
        students={matrixData.students}
        cellMap={cellMap}
        onApplyBulkScores={handleApplyBulkScores}
        initialText={bulkInitialText}
        startIndex={bulkStartIndex}
      />

      {/* SCORE AUDIT & REMARK MODAL */}
      <GradebookScoreAuditModal
        isOpen={isAuditModalOpen}
        onClose={handleCloseAuditModal}
        schoolId={schoolId}
        academicYearId={academicYearId}
        termId={termId}
        classId={classId}
        classArmId={classArmId}
        subjectId={subjectId}
        student={auditTargetStudent}
        component={auditTargetComponent}
        cell={auditTargetCell}
        submissionStatus={status as any}
        isAdmin={isAdmin}
        canEdit={canEdit}
        onScoreUpdated={handleAuditScoreUpdated}
      />

      {/* KEYBOARD FOCUS INDICATOR STYLES */}
      <style>{`
        .score-matrix-input:focus {
          outline: none !important;
          border-color: #14B8A6 !important;
          box-shadow: 0 0 0 2px rgba(20, 184, 166, 0.5), 0 0 10px rgba(20, 184, 166, 0.3) !important;
          background-color: #0F172A !important;
        }
      `}</style>
    </div>
  );
}
