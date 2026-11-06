'use client';

import React, { useState, useEffect } from 'react';
import { apiFetch } from '@/lib/api-client';
import {
  X,
  History,
  Clock,
  User,
  Shield,
  AlertCircle,
  CheckCircle2,
  Lock,
  ArrowRight,
  FileEdit,
  Save,
} from 'lucide-react';
import { AssessmentComponentHeader, CellScoreState } from './GradebookScoreMatrix';

export interface ScoreAuditRecord {
  id: string;
  assessmentComponentId: string;
  componentTitle: string;
  componentType: string;
  maxScore: number;
  previousScore: number | null;
  newScore: number | null;
  previousIsAbsent: boolean;
  newIsAbsent: boolean;
  previousIsExempt: boolean;
  newIsExempt: boolean;
  reason: string | null;
  actorUserId: string;
  actorRole: string;
  actorName: string;
  createdAt: string;
}

interface GradebookScoreAuditModalProps {
  isOpen: boolean;
  onClose: () => void;
  schoolId: string;
  academicYearId: string;
  termId: string;
  classId: string;
  classArmId?: string | null;
  subjectId: string;
  student: {
    studentId?: string;
    id?: string;
    studentNumber?: string;
    firstName: string;
    lastName: string;
    expectedVersion?: number;
  } | null;
  component: AssessmentComponentHeader | null;
  cell: CellScoreState | null;
  submissionStatus: 'DRAFT' | 'SUBMITTED' | 'APPROVED' | 'REJECTED' | 'PUBLISHED';
  isAdmin: boolean;
  canEdit: boolean;
  onScoreUpdated?: (updatedData: {
    studentId: string;
    assessmentComponentId: string;
    score: number | null;
    isAbsent: boolean;
    isExempt: boolean;
    expectedVersion: number;
    totalScore?: number | null;
    letterGrade?: string | null;
    remark?: string | null;
  }) => void;
}

export function GradebookScoreAuditModal({
  isOpen,
  onClose,
  schoolId,
  academicYearId,
  termId,
  classId,
  classArmId,
  subjectId,
  student,
  component,
  cell,
  submissionStatus,
  isAdmin,
  canEdit,
  onScoreUpdated,
}: GradebookScoreAuditModalProps) {
  const [history, setHistory] = useState<ScoreAuditRecord[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [successBanner, setSuccessBanner] = useState<string | null>(null);

  // Draft remark state
  const [remarkScore, setRemarkScore] = useState<string>('');
  const [remarkAbsent, setRemarkAbsent] = useState<boolean>(false);
  const [remarkExempt, setRemarkExempt] = useState<boolean>(false);
  const [remarkReason, setRemarkReason] = useState<string>('');
  const [isSubmittingRemark, setIsSubmittingRemark] = useState<boolean>(false);

  // Admin historical correction state
  const [correctionScore, setCorrectionScore] = useState<string>('');
  const [correctionAbsent, setCorrectionAbsent] = useState<boolean>(false);
  const [correctionExempt, setCorrectionExempt] = useState<boolean>(false);
  const [correctionReason, setCorrectionReason] = useState<string>('');
  const [isSubmittingCorrection, setIsSubmittingCorrection] = useState<boolean>(false);

  const studentId = student?.studentId || student?.id;
  const isLocked = submissionStatus !== 'DRAFT' && submissionStatus !== 'REJECTED';

  const fetchAuditHistory = async () => {
    if (!studentId || !component) return;
    setIsLoading(true);
    setErrorBanner(null);
    try {
      const q = new URLSearchParams({
        schoolId,
        studentId,
        academicYearId,
        termId,
        classId,
        subjectId,
        assessmentComponentId: component.id,
      });
      if (classArmId) {
        q.set('classArmId', classArmId);
      }
      const res = await apiFetch(`/api/v1/academics/teacher-gradebook/score-audit-history?${q.toString()}`);
      if (res.data) {
        setHistory(res.data);
      }
    } catch (err: any) {
      setErrorBanner(err.message || 'Failed to load audit history.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen && studentId && component) {
      setSuccessBanner(null);
      setErrorBanner(null);
      fetchAuditHistory();

      // Initialize form values from current cell
      const currentScoreVal = cell?.score !== null && cell?.score !== undefined ? String(cell.score) : '';
      setRemarkScore(currentScoreVal);
      setRemarkAbsent(Boolean(cell?.isAbsent));
      setRemarkExempt(Boolean(cell?.isExempt));
      setRemarkReason('');

      setCorrectionScore(currentScoreVal);
      setCorrectionAbsent(Boolean(cell?.isAbsent));
      setCorrectionExempt(Boolean(cell?.isExempt));
      setCorrectionReason('');
    }
  }, [isOpen, studentId, component?.id, cell?.score, cell?.isAbsent, cell?.isExempt]);

  if (!isOpen || !student || !component) return null;

  const handleSaveDraftRemark = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!studentId || !component) return;

    setErrorBanner(null);
    setSuccessBanner(null);

    let parsedScore: number | null = null;
    if (remarkScore.trim() !== '' && !remarkAbsent && !remarkExempt) {
      const num = Number(remarkScore);
      if (isNaN(num) || num < 0 || num > component.maxScore) {
        setErrorBanner(`Score must be a number between 0 and ${component.maxScore}.`);
        return;
      }
      parsedScore = num;
    }

    if (remarkAbsent && remarkExempt) {
      setErrorBanner('Student cannot be marked as both absent and exempt.');
      return;
    }

    setIsSubmittingRemark(true);
    try {
      const payload = {
        schoolId,
        academicYearId,
        termId,
        classId,
        ...(classArmId ? { classArmId } : {}),
        subjectId,
        scores: [
          {
            studentId,
            assessmentComponentId: component.id,
            score: remarkAbsent || remarkExempt ? null : parsedScore,
            isAbsent: remarkAbsent,
            isExempt: remarkExempt,
            expectedVersion: student.expectedVersion || 1,
            reason: remarkReason.trim() || undefined,
          },
        ],
      };

      const res = await apiFetch('/api/v1/academics/teacher-gradebook/save-draft', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      if (res.data) {
        setSuccessBanner('Score and remark saved successfully.');
        setRemarkReason('');
        await fetchAuditHistory();
        if (onScoreUpdated) {
          const newExpVer = res.data.updatedVersions?.[studentId] || (student.expectedVersion || 1) + 1;
          onScoreUpdated({
            studentId,
            assessmentComponentId: component.id,
            score: remarkAbsent || remarkExempt ? null : parsedScore,
            isAbsent: remarkAbsent,
            isExempt: remarkExempt,
            expectedVersion: newExpVer,
          });
        }
      }
    } catch (err: any) {
      setErrorBanner(err.message || 'Failed to save remark.');
    } finally {
      setIsSubmittingRemark(false);
    }
  };

  const handleApplyHistoricalCorrection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!studentId || !component) return;

    setErrorBanner(null);
    setSuccessBanner(null);

    if (!correctionReason || correctionReason.trim().length < 5) {
      setErrorBanner('A detailed correction reason (at least 5 characters) is mandatory.');
      return;
    }

    let parsedScore: number | null = null;
    if (correctionScore.trim() !== '' && !correctionAbsent && !correctionExempt) {
      const num = Number(correctionScore);
      if (isNaN(num) || num < 0 || num > component.maxScore) {
        setErrorBanner(`Correction score must be between 0 and ${component.maxScore}.`);
        return;
      }
      parsedScore = num;
    }

    if (correctionAbsent && correctionExempt) {
      setErrorBanner('Student cannot be marked as both absent and exempt.');
      return;
    }

    setIsSubmittingCorrection(true);
    try {
      const payload = {
        schoolId,
        studentId,
        assessmentComponentId: component.id,
        academicYearId,
        termId,
        classId,
        ...(classArmId ? { classArmId } : {}),
        subjectId,
        newScore: correctionAbsent || correctionExempt ? null : parsedScore,
        isAbsent: correctionAbsent,
        isExempt: correctionExempt,
        correctionReason: correctionReason.trim(),
        expectedVersion: student.expectedVersion || 1,
      };

      const res = await apiFetch('/api/v1/academics/teacher-gradebook/historical-correction', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      if (res.data) {
        setSuccessBanner('Historical correction applied and recorded in immutable audit logs.');
        setCorrectionReason('');
        await fetchAuditHistory();
        if (onScoreUpdated) {
          onScoreUpdated({
            studentId,
            assessmentComponentId: component.id,
            score: res.data.score,
            isAbsent: res.data.isAbsent,
            isExempt: res.data.isExempt,
            expectedVersion: res.data.expectedVersion,
            totalScore: res.data.totalScore,
            letterGrade: res.data.letterGrade,
            remark: res.data.remark,
          });
        }
      }
    } catch (err: any) {
      setErrorBanner(err.message || 'Failed to apply historical correction.');
    } finally {
      setIsSubmittingCorrection(false);
    }
  };

  return (
    <div
      id="gradebook-audit-modal-backdrop"
      style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: 'rgba(0, 0, 0, 0.75)',
        backdropFilter: 'blur(4px)',
        zIndex: 9999,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '1rem',
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        id="gradebook-audit-modal"
        style={{
          width: '100%',
          maxWidth: '720px',
          maxHeight: '90vh',
          backgroundColor: '#0F172A',
          border: '1px solid rgba(255, 255, 255, 0.15)',
          borderRadius: '12px',
          boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.5)',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          color: '#F8FAFC',
        }}
      >
        {/* MODAL HEADER */}
        <div
          style={{
            padding: '1.25rem 1.5rem',
            borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            backgroundColor: 'rgba(30, 41, 59, 0.6)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <div
              style={{
                width: '36px',
                height: '36px',
                borderRadius: '8px',
                backgroundColor: 'rgba(20, 184, 166, 0.15)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#2DD4BF',
              }}
            >
              <History size={20} />
            </div>
            <div>
              <h3
                id="audit-modal-title"
                style={{
                  fontSize: '1.15rem',
                  fontWeight: 700,
                  margin: 0,
                  color: '#FFFFFF',
                }}
              >
                Score History & Remarking
              </h3>
              <p
                style={{
                  fontSize: '0.8rem',
                  color: '#94A3B8',
                  margin: '2px 0 0 0',
                }}
              >
                Student: <strong>{student.firstName} {student.lastName}</strong>
                {student.studentNumber ? ` (${student.studentNumber})` : ''} — Component: <strong>{component.title}</strong> (Max: {component.maxScore})
              </p>
            </div>
          </div>
          <button
            type="button"
            id="btn-close-audit-modal"
            onClick={onClose}
            style={{
              background: 'none',
              border: 'none',
              color: '#94A3B8',
              cursor: 'pointer',
              padding: '6px',
              borderRadius: '6px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <X size={20} />
          </button>
        </div>

        {/* FEEDBACK BANNERS */}
        {errorBanner && (
          <div
            id="audit-modal-error-banner"
            style={{
              padding: '0.75rem 1.5rem',
              backgroundColor: 'rgba(239, 68, 68, 0.15)',
              borderBottom: '1px solid rgba(239, 68, 68, 0.3)',
              color: '#FCA5A5',
              fontSize: '0.85rem',
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
            }}
          >
            <AlertCircle size={16} />
            <span>{errorBanner}</span>
          </div>
        )}

        {successBanner && (
          <div
            id="audit-modal-success-banner"
            style={{
              padding: '0.75rem 1.5rem',
              backgroundColor: 'rgba(16, 185, 129, 0.15)',
              borderBottom: '1px solid rgba(16, 185, 129, 0.3)',
              color: '#6EE7B7',
              fontSize: '0.85rem',
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
            }}
          >
            <CheckCircle2 size={16} />
            <span>{successBanner}</span>
          </div>
        )}

        {/* MODAL BODY */}
        <div
          style={{
            padding: '1.25rem 1.5rem',
            overflowY: 'auto',
            flex: 1,
            display: 'flex',
            flexDirection: 'column',
            gap: '1.25rem',
          }}
        >
          {/* SECTION 1: AUDIT TIMELINE */}
          <div>
            <h4
              style={{
                fontSize: '0.9rem',
                fontWeight: 600,
                color: '#CBD5E1',
                marginBottom: '0.75rem',
                display: 'flex',
                alignItems: 'center',
                gap: '0.4rem',
              }}
            >
              <Clock size={16} />
              Chronological Audit Trail ({history.length} events)
            </h4>

            {isLoading ? (
              <div style={{ textAlign: 'center', padding: '1.5rem', color: '#64748B' }}>
                Loading audit trail...
              </div>
            ) : history.length === 0 ? (
              <div
                style={{
                  padding: '1.25rem',
                  backgroundColor: 'rgba(255, 255, 255, 0.02)',
                  border: '1px dashed rgba(255, 255, 255, 0.1)',
                  borderRadius: '8px',
                  textAlign: 'center',
                  color: '#64748B',
                  fontSize: '0.85rem',
                }}
              >
                No historical modifications recorded for this component.
              </div>
            ) : (
              <div
                id="audit-history-list"
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.6rem',
                  maxHeight: '220px',
                  overflowY: 'auto',
                  paddingRight: '4px',
                }}
              >
                {history.map((item, idx) => (
                  <div
                    key={item.id}
                    className="audit-history-item"
                    style={{
                      padding: '0.75rem 1rem',
                      backgroundColor: 'rgba(30, 41, 59, 0.5)',
                      border: '1px solid rgba(255, 255, 255, 0.08)',
                      borderRadius: '8px',
                      fontSize: '0.82rem',
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        marginBottom: '0.4rem',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                        <span
                          style={{
                            padding: '1px 6px',
                            borderRadius: '4px',
                            fontSize: '0.68rem',
                            fontWeight: 700,
                            backgroundColor:
                              item.actorRole.includes('ADMIN') || item.actorRole.includes('SUPER')
                                ? 'rgba(59, 130, 246, 0.2)'
                                : 'rgba(20, 184, 166, 0.2)',
                            color:
                              item.actorRole.includes('ADMIN') || item.actorRole.includes('SUPER')
                                ? '#93C5FD'
                                : '#5EEAD4',
                            border: '1px solid rgba(255, 255, 255, 0.1)',
                          }}
                        >
                          {item.actorRole}
                        </span>
                        <strong style={{ color: '#E2E8F0' }}>{item.actorName}</strong>
                      </div>
                      <span style={{ fontSize: '0.75rem', color: '#64748B' }}>
                        {new Date(item.createdAt).toLocaleString()}
                      </span>
                    </div>

                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.5rem',
                        marginBottom: '0.35rem',
                        color: '#CBD5E1',
                      }}
                    >
                      <span>
                        Previous:{' '}
                        <strong>
                          {item.previousIsAbsent
                            ? 'ABS'
                            : item.previousIsExempt
                            ? 'EXM'
                            : item.previousScore !== null
                            ? item.previousScore
                            : 'None'}
                        </strong>
                      </span>
                      <ArrowRight size={14} style={{ color: '#64748B' }} />
                      <span style={{ color: '#2DD4BF' }}>
                        New:{' '}
                        <strong>
                          {item.newIsAbsent
                            ? 'ABS'
                            : item.newIsExempt
                            ? 'EXM'
                            : item.newScore !== null
                            ? item.newScore
                            : 'None'}
                        </strong>
                      </span>
                    </div>

                    {item.reason && (
                      <div
                        style={{
                          fontSize: '0.78rem',
                          color: '#94A3B8',
                          backgroundColor: 'rgba(15, 23, 42, 0.6)',
                          padding: '0.4rem 0.6rem',
                          borderRadius: '4px',
                          borderLeft: '2px solid #14B8A6',
                        }}
                      >
                        <em>Justification:</em> {item.reason}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* SECTION 2: EDITING / CORRECTION SECTION */}
          {canEdit && !isLocked ? (
            /* TEACHER DRAFT REMARKING FORM */
            <form
              onSubmit={handleSaveDraftRemark}
              style={{
                padding: '1rem',
                backgroundColor: 'rgba(30, 41, 59, 0.4)',
                border: '1px solid rgba(255, 255, 255, 0.08)',
                borderRadius: '8px',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.85rem',
              }}
            >
              <h4
                style={{
                  fontSize: '0.9rem',
                  fontWeight: 600,
                  color: '#CBD5E1',
                  margin: 0,
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.4rem',
                }}
              >
                <FileEdit size={16} />
                Draft Score Entry & Remarking
              </h4>

              <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                  <label htmlFor="input-remark-score" style={{ fontSize: '0.82rem', color: '#94A3B8' }}>
                    Score:
                  </label>
                  <input
                    type="number"
                    id="input-remark-score"
                    min={0}
                    max={component.maxScore}
                    step="0.01"
                    disabled={remarkAbsent || remarkExempt}
                    value={remarkScore}
                    onChange={(e) => setRemarkScore(e.target.value)}
                    style={{
                      width: '80px',
                      padding: '0.4rem 0.6rem',
                      borderRadius: '6px',
                      backgroundColor: 'rgba(15, 23, 42, 0.8)',
                      border: '1px solid rgba(255, 255, 255, 0.15)',
                      color: '#FFFFFF',
                      textAlign: 'center',
                    }}
                  />
                  <span style={{ fontSize: '0.78rem', color: '#64748B' }}>/ {component.maxScore}</span>
                </div>

                <label style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.82rem', color: '#94A3B8', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    id="chk-remark-abs"
                    checked={remarkAbsent}
                    onChange={(e) => {
                      setRemarkAbsent(e.target.checked);
                      if (e.target.checked) setRemarkExempt(false);
                    }}
                  />
                  Absent (ABS)
                </label>

                <label style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.82rem', color: '#94A3B8', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    id="chk-remark-exm"
                    checked={remarkExempt}
                    onChange={(e) => {
                      setRemarkExempt(e.target.checked);
                      if (e.target.checked) setRemarkAbsent(false);
                    }}
                  />
                  Exempt (EXM)
                </label>
              </div>

              <div>
                <label htmlFor="input-remark-reason" style={{ display: 'block', fontSize: '0.82rem', color: '#94A3B8', marginBottom: '0.3rem' }}>
                  Documented Reason / Remark (Optional for draft, recorded in audit trail):
                </label>
                <input
                  type="text"
                  id="input-remark-reason"
                  placeholder="e.g., Remarking following student script verification"
                  value={remarkReason}
                  onChange={(e) => setRemarkReason(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '0.5rem 0.75rem',
                    borderRadius: '6px',
                    backgroundColor: 'rgba(15, 23, 42, 0.8)',
                    border: '1px solid rgba(255, 255, 255, 0.15)',
                    color: '#FFFFFF',
                    fontSize: '0.85rem',
                  }}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <button
                  type="submit"
                  id="btn-submit-remark"
                  disabled={isSubmittingRemark}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.4rem',
                    padding: '0.5rem 1rem',
                    borderRadius: '6px',
                    backgroundColor: '#0D9488',
                    color: '#FFFFFF',
                    fontWeight: 600,
                    fontSize: '0.85rem',
                    border: 'none',
                    cursor: isSubmittingRemark ? 'not-allowed' : 'pointer',
                  }}
                >
                  <Save size={15} />
                  {isSubmittingRemark ? 'Saving...' : 'Save Score & Remark'}
                </button>
              </div>
            </form>
          ) : isLocked && isAdmin ? (
            /* ADMINISTRATIVE HISTORICAL CORRECTION SECTION */
            <form
              id="historical-correction-section"
              onSubmit={handleApplyHistoricalCorrection}
              style={{
                padding: '1rem',
                backgroundColor: 'rgba(239, 68, 68, 0.06)',
                border: '1px solid rgba(239, 68, 68, 0.25)',
                borderRadius: '8px',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.85rem',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <h4
                  style={{
                    fontSize: '0.9rem',
                    fontWeight: 600,
                    color: '#FCA5A5',
                    margin: 0,
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.4rem',
                  }}
                >
                  <Shield size={16} />
                  Administrative Historical Correction
                </h4>
                <span
                  style={{
                    fontSize: '0.72rem',
                    padding: '2px 8px',
                    borderRadius: '4px',
                    backgroundColor: 'rgba(239, 68, 68, 0.2)',
                    color: '#F87171',
                    fontWeight: 700,
                  }}
                >
                  STATUS: {submissionStatus}
                </span>
              </div>

              <p style={{ fontSize: '0.78rem', color: '#94A3B8', margin: 0 }}>
                This gradebook is sealed. Historical corrections require documented administrative justification and are permanently recorded in the immutable audit log.
              </p>

              <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                  <label htmlFor="input-correction-score" style={{ fontSize: '0.82rem', color: '#CBD5E1' }}>
                    Corrected Score:
                  </label>
                  <input
                    type="number"
                    id="input-correction-score"
                    min={0}
                    max={component.maxScore}
                    step="0.01"
                    disabled={correctionAbsent || correctionExempt}
                    value={correctionScore}
                    onChange={(e) => setCorrectionScore(e.target.value)}
                    style={{
                      width: '80px',
                      padding: '0.4rem 0.6rem',
                      borderRadius: '6px',
                      backgroundColor: 'rgba(15, 23, 42, 0.8)',
                      border: '1px solid rgba(255, 255, 255, 0.15)',
                      color: '#FFFFFF',
                      textAlign: 'center',
                    }}
                  />
                  <span style={{ fontSize: '0.78rem', color: '#64748B' }}>/ {component.maxScore}</span>
                </div>

                <label style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.82rem', color: '#CBD5E1', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    id="chk-correction-abs"
                    checked={correctionAbsent}
                    onChange={(e) => {
                      setCorrectionAbsent(e.target.checked);
                      if (e.target.checked) setCorrectionExempt(false);
                    }}
                  />
                  Absent (ABS)
                </label>

                <label style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.82rem', color: '#CBD5E1', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    id="chk-correction-exm"
                    checked={correctionExempt}
                    onChange={(e) => {
                      setCorrectionExempt(e.target.checked);
                      if (e.target.checked) setCorrectionAbsent(false);
                    }}
                  />
                  Exempt (EXM)
                </label>
              </div>

              <div>
                <label htmlFor="input-correction-reason" style={{ display: 'block', fontSize: '0.82rem', color: '#FCA5A5', marginBottom: '0.3rem', fontWeight: 600 }}>
                  Mandatory Correction Reason (min 5 characters):
                </label>
                <input
                  type="text"
                  id="input-correction-reason"
                  placeholder="e.g., Post-appeal examination score rectification authorized by Principal"
                  value={correctionReason}
                  onChange={(e) => setCorrectionReason(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '0.5rem 0.75rem',
                    borderRadius: '6px',
                    backgroundColor: 'rgba(15, 23, 42, 0.8)',
                    border: '1px solid rgba(239, 68, 68, 0.4)',
                    color: '#FFFFFF',
                    fontSize: '0.85rem',
                  }}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <button
                  type="submit"
                  id="btn-apply-correction"
                  disabled={isSubmittingCorrection || correctionReason.trim().length < 5}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.4rem',
                    padding: '0.5rem 1rem',
                    borderRadius: '6px',
                    backgroundColor: correctionReason.trim().length >= 5 ? '#DC2626' : '#64748B',
                    color: '#FFFFFF',
                    fontWeight: 600,
                    fontSize: '0.85rem',
                    border: 'none',
                    cursor: correctionReason.trim().length >= 5 && !isSubmittingCorrection ? 'pointer' : 'not-allowed',
                  }}
                >
                  <Shield size={15} />
                  {isSubmittingCorrection ? 'Applying...' : 'Apply Historical Correction'}
                </button>
              </div>
            </form>
          ) : (
            /* LOCKED NOTICE FOR TEACHERS */
            <div
              style={{
                padding: '1rem',
                backgroundColor: 'rgba(30, 41, 59, 0.3)',
                border: '1px solid rgba(255, 255, 255, 0.08)',
                borderRadius: '8px',
                display: 'flex',
                alignItems: 'center',
                gap: '0.75rem',
                color: '#94A3B8',
                fontSize: '0.85rem',
              }}
            >
              <Lock size={18} style={{ color: '#F59E0B' }} />
              <div>
                Gradebook is currently in <strong>{submissionStatus}</strong> status. Further score adjustments require administrative reopening or authorized historical correction by school leadership.
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
