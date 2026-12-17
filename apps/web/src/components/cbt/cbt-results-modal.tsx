'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { apiFetch } from '@/lib/api-client';
import {
  BarChart3,
  Users,
  CheckCircle2,
  XCircle,
  Clock,
  Search,
  Eye,
  ArrowLeft,
  Loader2,
  X,
  AlertCircle,
  Award,
  ShieldCheck,
} from 'lucide-react';

interface CandidateResultRow {
  studentId: string;
  studentNumber: string;
  studentName: string;
  classId: string | null;
  className: string | null;
  classArmId: string | null;
  classArmName: string | null;
  campusId: string | null;
  campusName: string | null;
  attemptId: string | null;
  attemptStatus: string;
  score: number | null;
  maxMarks: number;
  percentage: number | null;
  isPassed: boolean | null;
  startedAt: string | null;
  submittedAt: string | null;
  gradebookSyncStatus:
    | 'SYNCHRONIZED'
    | 'MANUAL_OVERRIDE'
    | 'PENDING'
    | 'FAILED'
    | 'EXCLUDED'
    | 'NOT_LINKED';
  syncMessage: string | null;
}

interface ExamResultsPayload {
  exam: {
    id: string;
    title: string;
    status: string;
    totalMarks: number;
    passMarks: number | null;
    durationMinutes: number;
    subjectName: string | null;
    subjectCode: string | null;
    className: string | null;
    classArmName: string | null;
    academicYearName: string | null;
    termName: string | null;
    assessmentComponentId: string | null;
    assessmentComponentTitle: string | null;
  };
  summary: {
    totalEligible: number;
    attemptedCount: number;
    submittedCount: number;
    inProgressCount: number;
    notStartedCount: number;
    passedCount: number;
    averageScore: number | null;
    highestScore: number | null;
    lowestScore: number | null;
    passRate: number | null;
  };
  gradebookSync: {
    status: string;
    lockedStatus: string | null;
    explanation: string;
  };
  candidates: CandidateResultRow[];
}

interface AttemptInspectionPayload {
  attempt: {
    id: string;
    status: string;
    startedAt: string;
    submittedAt: string | null;
    totalScore: number | null;
    maxMarks: number;
    percentage: number | null;
    isPassed: boolean | null;
  };
  student: {
    id: string;
    firstName: string;
    lastName: string;
    studentNumber: string;
  };
  exam: {
    id: string;
    title: string;
    subjectName: string | null;
    className: string | null;
    classArmName: string | null;
  };
  questions: Array<{
    questionId: string;
    number: number;
    questionType: string;
    questionText: string;
    explanation: string | null;
    points: number;
    awardedScore: number | null;
    isCorrect: boolean | null;
    selectedOptionIds: string[];
    options: Array<{
      id: string;
      content: string;
      isCorrect: boolean;
      isSelected: boolean;
    }>;
  }>;
}

interface CBTResultsModalProps {
  examId: string;
  schoolId: string;
  onClose: () => void;
}

export function CBTResultsModal({ examId, schoolId, onClose }: CBTResultsModalProps) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<ExamResultsPayload | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [syncFilter, setSyncFilter] = useState<string>('ALL');
  const [armFilter, setArmFilter] = useState<string>('ALL');
  const [campusFilter, setCampusFilter] = useState<string>('ALL');

  const [inspectingAttemptId, setInspectingAttemptId] = useState<string | null>(null);
  const [loadingAttempt, setLoadingAttempt] = useState(false);
  const [attemptData, setAttemptData] = useState<AttemptInspectionPayload | null>(null);
  const [attemptError, setAttemptError] = useState<string | null>(null);

  const loadResults = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<ExamResultsPayload>(
        `api/v1/cbt/exams/${examId}/results?schoolId=${schoolId}`
      );
      if (res.success && res.data) {
        setData(res.data);
      } else {
        setError(res.message || 'Failed to load CBT examination results.');
      }
    } catch (err: any) {
      setError(err?.message || 'Error loading CBT examination results.');
    } finally {
      setLoading(false);
    }
  }, [examId, schoolId]);

  useEffect(() => {
    loadResults();
  }, [loadResults]);

  const handleInspectAttempt = async (attemptId: string) => {
    setInspectingAttemptId(attemptId);
    setLoadingAttempt(true);
    setAttemptError(null);
    setAttemptData(null);
    try {
      const res = await apiFetch<AttemptInspectionPayload>(
        `api/v1/cbt/exams/${examId}/attempts/${attemptId}?schoolId=${schoolId}`
      );
      if (res.success && res.data) {
        setAttemptData(res.data);
      } else {
        setAttemptError(res.message || 'Failed to load attempt details.');
      }
    } catch (err: any) {
      setAttemptError(err?.message || 'Error loading attempt details.');
    } finally {
      setLoadingAttempt(false);
    }
  };

  const uniqueArms = useMemo(() => {
    const names = new Set<string>();
    (data?.candidates || []).forEach((c) => {
      if (c.classArmName) names.add(c.classArmName);
    });
    return Array.from(names);
  }, [data]);

  const uniqueCampuses = useMemo(() => {
    const names = new Set<string>();
    (data?.candidates || []).forEach((c) => {
      if (c.campusName) names.add(c.campusName);
    });
    return Array.from(names);
  }, [data]);

  const filteredCandidates = useMemo(() => {
    return (data?.candidates || []).filter((c) => {
      if (statusFilter !== 'ALL' && c.attemptStatus !== statusFilter) return false;
      if (syncFilter !== 'ALL' && c.gradebookSyncStatus !== syncFilter) return false;
      if (armFilter !== 'ALL' && c.classArmName !== armFilter) return false;
      if (campusFilter !== 'ALL' && c.campusName !== campusFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchName = c.studentName.toLowerCase().includes(q);
        const matchNum = (c.studentNumber || '').toLowerCase().includes(q);
        if (!matchName && !matchNum) return false;
      }
      return true;
    });
  }, [data, statusFilter, syncFilter, armFilter, campusFilter, searchQuery]);

  const renderSyncBadge = (status: CandidateResultRow['gradebookSyncStatus']) => {
    switch (status) {
      case 'SYNCHRONIZED':
        return <span className="status-pill success">Synchronized</span>;
      case 'MANUAL_OVERRIDE':
        return <span className="status-pill warning">Manual Override</span>;
      case 'PENDING':
        return <span className="status-pill neutral">Pending Sync</span>;
      case 'FAILED':
        return <span className="status-pill danger">Sync Blocked</span>;
      case 'EXCLUDED':
        return <span className="status-pill neutral">Excluded</span>;
      default:
        return <span className="status-pill neutral">Not Linked</span>;
    }
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 65,
        background: 'rgba(2, 6, 23, 0.8)',
        backdropFilter: 'blur(6px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '1rem',
      }}
    >
      <div
        className="glass-panel"
        style={{
          maxWidth: '1040px',
          width: '100%',
          maxHeight: '90vh',
          display: 'flex',
          flexDirection: 'column',
          padding: '1.5rem',
          gap: '1rem',
          overflow: 'hidden',
        }}
      >
        {/* Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem' }}>
          <div>
            <h2 style={{ fontSize: '1.2rem', fontWeight: 700, margin: 0, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <BarChart3 size={19} className="text-gold" />
              <span>
                {inspectingAttemptId ? 'Individual Attempt Inspector (Read-Only)' : 'CBT Examination Results'}
              </span>
            </h2>
            {data?.exam && (
              <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', margin: '0.2rem 0 0 0' }}>
                {data.exam.title} &bull; {data.exam.subjectName || 'Subject'} &bull;{' '}
                {data.exam.className || 'Class'}
                {data.exam.classArmName ? ` (${data.exam.classArmName})` : ''} &bull; Max Marks: {data.exam.totalMarks}
              </p>
            )}
          </div>
          <button
            onClick={onClose}
            style={{ background: 'transparent', border: 'none', color: 'var(--text-secondary)', cursor: 'pointer' }}
          >
            <X size={20} />
          </button>
        </div>

        {/* Body */}
        {loading ? (
          <div style={{ padding: '3rem', textAlign: 'center', color: 'var(--text-secondary)' }}>
            <Loader2 size={24} className="animate-spin" style={{ margin: '0 auto 0.5rem' }} />
            <span>Loading CBT results...</span>
          </div>
        ) : error ? (
          <div
            style={{
              padding: '0.85rem 1rem',
              borderRadius: '8px',
              background: 'rgba(239, 68, 68, 0.1)',
              border: '1px solid rgba(239, 68, 68, 0.3)',
              color: '#F87171',
              fontSize: '0.85rem',
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
            }}
          >
            <AlertCircle size={16} />
            <span>{error}</span>
          </div>
        ) : inspectingAttemptId ? (
          /* INDIVIDUAL ATTEMPT INSPECTOR */
          <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <div>
              <button
                type="button"
                onClick={() => {
                  setInspectingAttemptId(null);
                  setAttemptData(null);
                }}
                className="btn-secondary"
                style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', padding: '0.4rem 0.8rem', fontSize: '0.8rem' }}
              >
                <ArrowLeft size={14} />
                <span>Back to Candidate Results</span>
              </button>
            </div>

            {loadingAttempt ? (
              <div style={{ padding: '2.5rem', textAlign: 'center', color: 'var(--text-secondary)' }}>
                <Loader2 size={22} className="animate-spin" style={{ margin: '0 auto 0.5rem' }} />
                <span>Loading recorded attempt &amp; responses...</span>
              </div>
            ) : attemptError ? (
              <div style={{ color: '#F87171', fontSize: '0.85rem' }}>{attemptError}</div>
            ) : attemptData ? (
              <>
                <div
                  style={{
                    padding: '1rem',
                    borderRadius: '10px',
                    background: 'rgba(255, 255, 255, 0.03)',
                    border: '1px solid var(--border-subtle)',
                    display: 'flex',
                    flexWrap: 'wrap',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: '1rem',
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 700, fontSize: '1.05rem' }}>
                      {attemptData.student.firstName} {attemptData.student.lastName}
                    </div>
                    <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                      {attemptData.student.studentNumber} &bull; Status: {attemptData.attempt.status}
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: '1.25rem', alignItems: 'center' }}>
                    <div>
                      <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)' }}>SCORE</div>
                      <div style={{ fontWeight: 800, fontSize: '1.15rem' }}>
                        {attemptData.attempt.totalScore ?? '—'} / {attemptData.attempt.maxMarks}
                      </div>
                    </div>
                    <div>
                      <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)' }}>PERCENTAGE</div>
                      <div style={{ fontWeight: 800, fontSize: '1.15rem', color: 'var(--gold-glow)' }}>
                        {attemptData.attempt.percentage != null ? `${attemptData.attempt.percentage}%` : '—'}
                      </div>
                    </div>
                    {attemptData.attempt.isPassed != null && (
                      <span className={`status-pill ${attemptData.attempt.isPassed ? 'success' : 'danger'}`}>
                        {attemptData.attempt.isPassed ? 'Passed' : 'Not Passed'}
                      </span>
                    )}
                  </div>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                  {attemptData.questions.map((q) => (
                    <div
                      key={q.questionId}
                      style={{
                        padding: '1rem',
                        borderRadius: '10px',
                        background: 'rgba(15, 23, 42, 0.55)',
                        border: '1px solid var(--border-subtle)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '0.55rem',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.5rem' }}>
                        <div style={{ fontWeight: 600, fontSize: '0.9rem' }}>
                          Q{q.number}. {q.questionText}
                        </div>
                        <span
                          className={`status-pill ${
                            q.isCorrect === true ? 'success' : q.isCorrect === false ? 'danger' : 'neutral'
                          }`}
                          style={{ fontSize: '0.72rem', flexShrink: 0 }}
                        >
                          {q.awardedScore ?? 0} / {q.points} pts
                        </span>
                      </div>

                      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                        {q.options.map((opt) => (
                          <div
                            key={opt.id}
                            style={{
                              padding: '0.45rem 0.7rem',
                              borderRadius: '6px',
                              fontSize: '0.82rem',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              background: opt.isSelected
                                ? opt.isCorrect
                                  ? 'rgba(16, 185, 129, 0.14)'
                                  : 'rgba(239, 68, 68, 0.14)'
                                : opt.isCorrect
                                ? 'rgba(16, 185, 129, 0.06)'
                                : 'rgba(255, 255, 255, 0.02)',
                              border: opt.isSelected
                                ? opt.isCorrect
                                  ? '1px solid rgba(16, 185, 129, 0.4)'
                                  : '1px solid rgba(239, 68, 68, 0.4)'
                                : '1px solid rgba(255, 255, 255, 0.06)',
                            }}
                          >
                            <span>{opt.content}</span>
                            <span style={{ fontSize: '0.72rem', fontWeight: 700 }}>
                              {opt.isSelected && opt.isCorrect && 'Selected (Correct)'}
                              {opt.isSelected && !opt.isCorrect && 'Selected (Incorrect)'}
                              {!opt.isSelected && opt.isCorrect && 'Correct Answer'}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </>
            ) : null}
          </div>
        ) : data ? (
          /* EXAM RESULTS SUMMARY & CANDIDATE TABLE */
          <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            {/* Summary Metrics */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '0.75rem' }}>
              <div style={{ padding: '0.85rem 1rem', borderRadius: '10px', background: 'rgba(255,255,255,0.03)', border: '1px solid var(--border-subtle)' }}>
                <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                  <Users size={13} /> SUBMITTED / ELIGIBLE
                </div>
                <div style={{ fontSize: '1.3rem', fontWeight: 800, marginTop: '0.2rem' }}>
                  {data.summary.submittedCount} / {data.summary.totalEligible}
                </div>
              </div>
              <div style={{ padding: '0.85rem 1rem', borderRadius: '10px', background: 'rgba(255,255,255,0.03)', border: '1px solid var(--border-subtle)' }}>
                <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                  <Award size={13} /> AVERAGE SCORE
                </div>
                <div style={{ fontSize: '1.3rem', fontWeight: 800, marginTop: '0.2rem', color: 'var(--gold-glow)' }}>
                  {data.summary.averageScore !== null ? `${data.summary.averageScore} / ${data.exam.totalMarks}` : '—'}
                </div>
              </div>
              <div style={{ padding: '0.85rem 1rem', borderRadius: '10px', background: 'rgba(255,255,255,0.03)', border: '1px solid var(--border-subtle)' }}>
                <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                  <CheckCircle2 size={13} /> PASS RATE
                </div>
                <div style={{ fontSize: '1.3rem', fontWeight: 800, marginTop: '0.2rem', color: '#10B981' }}>
                  {data.summary.passRate !== null ? `${data.summary.passRate}%` : '—'}
                </div>
              </div>
              <div style={{ padding: '0.85rem 1rem', borderRadius: '10px', background: 'rgba(255,255,255,0.03)', border: '1px solid var(--border-subtle)' }}>
                <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                  <Clock size={13} /> NOT STARTED
                </div>
                <div style={{ fontSize: '1.3rem', fontWeight: 800, marginTop: '0.2rem' }}>
                  {data.summary.notStartedCount}
                </div>
              </div>
            </div>

            {/* Gradebook Sync Notice */}
            <div
              style={{
                padding: '0.75rem 1rem',
                borderRadius: '8px',
                background: data.gradebookSync.lockedStatus
                  ? 'rgba(245, 158, 11, 0.1)'
                  : 'rgba(13, 148, 136, 0.1)',
                border: data.gradebookSync.lockedStatus
                  ? '1px solid rgba(245, 158, 11, 0.35)'
                  : '1px solid rgba(13, 148, 136, 0.3)',
                fontSize: '0.82rem',
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
              }}
            >
              <ShieldCheck size={16} style={{ flexShrink: 0 }} />
              <span>
                <strong>Gradebook Sync ({data.gradebookSync.status}):</strong> {data.gradebookSync.explanation}
              </span>
            </div>

            {/* Search & Filters */}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.6rem', alignItems: 'center' }}>
              <div style={{ position: 'relative', flex: 1, minWidth: '200px' }}>
                <Search size={14} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-secondary)' }} />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search student name or admission no..."
                  className="form-input"
                  style={{ paddingLeft: '2rem', fontSize: '0.82rem' }}
                />
              </div>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="form-input"
                style={{ width: 'auto', fontSize: '0.82rem' }}
              >
                <option value="ALL">All Attempt Statuses</option>
                <option value="SUBMITTED">Submitted</option>
                <option value="TIMED_OUT">Timed Out</option>
                <option value="IN_PROGRESS">In Progress</option>
                <option value="NOT_STARTED">Not Started</option>
                <option value="CANCELLED">Cancelled</option>
              </select>
              <select
                value={syncFilter}
                onChange={(e) => setSyncFilter(e.target.value)}
                className="form-input"
                style={{ width: 'auto', fontSize: '0.82rem' }}
              >
                <option value="ALL">All Sync Statuses</option>
                <option value="SYNCHRONIZED">Synchronized</option>
                <option value="PENDING">Pending Sync</option>
                <option value="FAILED">Sync Blocked</option>
                <option value="MANUAL_OVERRIDE">Manual Override</option>
                <option value="EXCLUDED">Excluded</option>
              </select>
              {uniqueArms.length > 1 && (
                <select
                  value={armFilter}
                  onChange={(e) => setArmFilter(e.target.value)}
                  className="form-input"
                  style={{ width: 'auto', fontSize: '0.82rem' }}
                >
                  <option value="ALL">All Arms</option>
                  {uniqueArms.map((arm) => (
                    <option key={arm} value={arm}>{arm}</option>
                  ))}
                </select>
              )}
              {uniqueCampuses.length > 1 && (
                <select
                  value={campusFilter}
                  onChange={(e) => setCampusFilter(e.target.value)}
                  className="form-input"
                  style={{ width: 'auto', fontSize: '0.82rem' }}
                >
                  <option value="ALL">All Campuses</option>
                  {uniqueCampuses.map((camp) => (
                    <option key={camp} value={camp}>{camp}</option>
                  ))}
                </select>
              )}
            </div>

            {/* Candidate Results Table */}
            <div className="portal-table-container">
              <table className="portal-table">
                <thead>
                  <tr>
                    <th>Student</th>
                    <th>Cohort</th>
                    <th>Attempt</th>
                    <th>Score</th>
                    <th>Percentage</th>
                    <th>Gradebook Sync</th>
                    <th>Inspect</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredCandidates.map((row) => (
                    <tr key={row.studentId}>
                      <td>
                        <div style={{ fontWeight: 700 }}>{row.studentName}</div>
                        <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>{row.studentNumber}</div>
                      </td>
                      <td style={{ fontSize: '0.8rem' }}>
                        {row.className || '—'}
                        {row.classArmName ? ` (${row.classArmName})` : ''}
                        {row.campusName ? <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)' }}>{row.campusName}</div> : null}
                      </td>
                      <td>
                        <span
                          className={`status-pill ${
                            row.attemptStatus === 'SUBMITTED' || row.attemptStatus === 'TIMED_OUT'
                              ? 'success'
                              : row.attemptStatus === 'CANCELLED'
                              ? 'danger'
                              : 'neutral'
                          }`}
                        >
                          {row.attemptStatus}
                        </span>
                      </td>
                      <td style={{ fontWeight: 700 }}>
                        {row.score !== null ? `${row.score} / ${row.maxMarks}` : '—'}
                      </td>
                      <td style={{ fontWeight: 700, color: 'var(--gold-glow)' }}>
                        {row.percentage !== null ? `${row.percentage}%` : '—'}
                      </td>
                      <td title={row.syncMessage || ''}>
                        {renderSyncBadge(row.gradebookSyncStatus)}
                      </td>
                      <td>
                        {row.attemptId ? (
                          <button
                            type="button"
                            onClick={() => handleInspectAttempt(row.attemptId!)}
                            className="btn-secondary"
                            style={{ padding: '0.3rem 0.65rem', fontSize: '0.76rem', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}
                          >
                            <Eye size={13} />
                            <span>Inspect</span>
                          </button>
                        ) : (
                          <span style={{ color: 'var(--text-secondary)', fontSize: '0.78rem' }}>—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                  {filteredCandidates.length === 0 && (
                    <tr>
                      <td colSpan={7} style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-secondary)' }}>
                        No candidates match the selected filters.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
