'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { apiFetch } from '@/lib/api-client';
import {
  KeyRound,
  UserCheck,
  Copy,
  Check,
  RefreshCw,
  Ban,
  Loader2,
  X,
  AlertCircle,
  ShieldCheck,
} from 'lucide-react';

interface CandidateRow {
  studentId: string;
  studentName: string;
  studentNumber: string;
  credential: {
    id: string;
    accessUsername: string;
    issuedAt: string;
    expiresAt: string;
    revokedAt: string | null;
    lockedUntil: string | null;
    lastLoginAt: string | null;
    isActive: boolean;
  } | null;
  verification: {
    id: string;
    status: 'VERIFIED_FOR_SITTING' | 'CONSUMED_BY_ATTEMPT';
    verifiedAt: string;
    expiresAt?: string;
    attemptId?: string | null;
  } | null;
  attempt: {
    id: string;
    status: string;
    startedAt: string;
    submittedAt: string | null;
  } | null;
}

interface IssuedCredentialPlaintext {
  studentId: string;
  studentName: string;
  studentNumber: string;
  accessUsername: string;
  pin: string;
  expiresAt: string;
}

interface ExamCredentialsModalProps {
  examId: string;
  examTitle: string;
  schoolId: string;
  onClose: () => void;
}

export function ExamCredentialsModal({
  examId,
  examTitle,
  schoolId,
  onClose,
}: ExamCredentialsModalProps) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [candidates, setCandidates] = useState<CandidateRow[]>([]);
  const [effectiveRequireVerification, setEffectiveRequireVerification] = useState(false);
  const [accessPath, setAccessPath] = useState(`/cbt/access?examId=${examId}`);
  const [copiedUrl, setCopiedUrl] = useState(false);

  const [issuing, setIssuing] = useState(false);
  const [newlyIssued, setNewlyIssued] = useState<IssuedCredentialPlaintext[] | null>(null);
  const [busyStudentId, setBusyStudentId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{
        accessUrl: string;
        effectiveRequireVerification: boolean;
        candidates: CandidateRow[];
      }>(`api/v1/cbt/exams/${examId}/credentials?schoolId=${schoolId}`);
      if (res.success && res.data) {
        setAccessPath(res.data.accessUrl || `/cbt/access?examId=${examId}`);
        setEffectiveRequireVerification(Boolean(res.data.effectiveRequireVerification));
        setCandidates(res.data.candidates || []);
      } else {
        setError(res.message || 'Failed to load candidate credentials.');
      }
    } catch (err: any) {
      setError(err?.message || 'Error loading candidate credentials.');
    } finally {
      setLoading(false);
    }
  }, [examId, schoolId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const fullAccessUrl =
    typeof window !== 'undefined' ? `${window.location.origin}${accessPath}` : accessPath;

  const handleCopyUrl = () => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(fullAccessUrl);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2000);
    }
  };

  const handleIssueCredentials = async (studentIds?: string[]) => {
    setIssuing(true);
    setError(null);
    try {
      const res = await apiFetch<{ credentials: IssuedCredentialPlaintext[] }>(
        `api/v1/cbt/exams/${examId}/credentials/issue`,
        {
          method: 'POST',
          body: JSON.stringify({
            schoolId,
            ...(studentIds ? { studentIds } : {}),
          }),
        }
      );
      if (res.success && res.data?.credentials) {
        setNewlyIssued(res.data.credentials);
        await loadData();
      } else {
        setError(res.message || 'Failed to issue credentials.');
      }
    } catch (err: any) {
      setError(err?.message || 'Error issuing credentials.');
    } finally {
      setIssuing(false);
    }
  };

  const handleRevoke = async (credentialId: string, studentId: string) => {
    setBusyStudentId(studentId);
    setError(null);
    try {
      await apiFetch(`api/v1/cbt/exams/${examId}/credentials/${credentialId}/revoke`, {
        method: 'POST',
        body: JSON.stringify({ schoolId, reason: 'Revoked via CBT studio' }),
      });
      await loadData();
    } catch (err: any) {
      setError(err?.message || 'Failed to revoke credential.');
    } finally {
      setBusyStudentId(null);
    }
  };

  const handleVerifyCandidate = async (studentId: string) => {
    setBusyStudentId(studentId);
    setError(null);
    try {
      await apiFetch(`api/v1/cbt/exams/${examId}/verify-candidate`, {
        method: 'POST',
        body: JSON.stringify({ schoolId, studentId }),
      });
      await loadData();
    } catch (err: any) {
      setError(err?.message || 'Failed to verify candidate.');
    } finally {
      setBusyStudentId(null);
    }
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 60,
        background: 'rgba(2, 6, 23, 0.78)',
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
          maxWidth: '860px',
          width: '100%',
          maxHeight: '88vh',
          display: 'flex',
          flexDirection: 'column',
          padding: '1.5rem',
          gap: '1rem',
          overflow: 'hidden',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem' }}>
          <div>
            <h2 style={{ fontSize: '1.2rem', fontWeight: 700, margin: 0, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <KeyRound size={18} className="text-gold" />
              <span>Candidate Access &amp; Invigilation</span>
            </h2>
            <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', margin: '0.2rem 0 0 0' }}>
              {examTitle}
            </p>
          </div>
          <button
            onClick={onClose}
            style={{ background: 'transparent', border: 'none', color: 'var(--text-secondary)', cursor: 'pointer' }}
          >
            <X size={20} />
          </button>
        </div>

        {/* Dedicated Browser Access URL + Invigilator Policy Badge */}
        <div
          style={{
            padding: '0.85rem 1rem',
            borderRadius: '10px',
            background: 'rgba(255, 255, 255, 0.03)',
            border: '1px solid var(--border-subtle)',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.75rem',
          }}
        >
          <div style={{ flex: 1, minWidth: '240px' }}>
            <div style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-secondary)', textTransform: 'uppercase' }}>
              Dedicated Candidate Exam URL
            </div>
            <div style={{ fontSize: '0.85rem', fontFamily: 'monospace', color: 'var(--gold-glow)', wordBreak: 'break-all' }}>
              {fullAccessUrl}
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <span className={`status-pill ${effectiveRequireVerification ? 'warning' : 'neutral'}`} style={{ fontSize: '0.72rem' }}>
              <ShieldCheck size={13} />
              {effectiveRequireVerification ? 'Invigilator Check-In Required' : 'Credentials Only'}
            </span>
            <button
              type="button"
              onClick={handleCopyUrl}
              className="btn-secondary"
              style={{ padding: '0.45rem 0.85rem', fontSize: '0.8rem', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}
            >
              {copiedUrl ? <Check size={14} /> : <Copy size={14} />}
              <span>{copiedUrl ? 'Copied' : 'Copy Link'}</span>
            </button>
            <button
              type="button"
              onClick={() => handleIssueCredentials()}
              disabled={issuing}
              className="btn-primary"
              style={{ padding: '0.45rem 0.9rem', fontSize: '0.8rem', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}
            >
              {issuing ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}
              <span>Issue / Rotate All PINs</span>
            </button>
          </div>
        </div>

        {error && (
          <div
            style={{
              padding: '0.75rem 1rem',
              borderRadius: '8px',
              background: 'rgba(239, 68, 68, 0.1)',
              border: '1px solid rgba(239, 68, 68, 0.3)',
              color: '#F87171',
              fontSize: '0.83rem',
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
            }}
          >
            <AlertCircle size={15} />
            <span>{error}</span>
          </div>
        )}

        {/* One-time Plaintext PIN Distribution Slip */}
        {newlyIssued && newlyIssued.length > 0 && (
          <div
            style={{
              padding: '0.9rem 1rem',
              borderRadius: '10px',
              background: 'rgba(16, 185, 129, 0.1)',
              border: '1px solid rgba(16, 185, 129, 0.35)',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.5rem',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <strong style={{ fontSize: '0.85rem', color: '#34D399' }}>
                One-Time Exam Credentials Issued (Copy now — PINs are hashed and cannot be viewed again)
              </strong>
              <button
                type="button"
                onClick={() => setNewlyIssued(null)}
                style={{ background: 'transparent', border: 'none', color: '#34D399', cursor: 'pointer', fontSize: '0.78rem' }}
              >
                Dismiss
              </button>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(230px, 1fr))', gap: '0.5rem' }}>
              {newlyIssued.map((item) => (
                <div
                  key={item.studentId}
                  style={{
                    padding: '0.6rem 0.75rem',
                    borderRadius: '8px',
                    background: 'rgba(15, 23, 42, 0.7)',
                    fontSize: '0.78rem',
                  }}
                >
                  <div style={{ fontWeight: 700 }}>{item.studentName}</div>
                  <div>Username: <code>{item.accessUsername}</code></div>
                  <div>PIN: <code style={{ color: '#34D399', fontWeight: 800 }}>{item.pin}</code></div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Candidate Roster Table */}
        <div style={{ flex: 1, overflowY: 'auto' }}>
          {loading ? (
            <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-secondary)' }}>
              <Loader2 size={22} className="animate-spin" style={{ margin: '0 auto 0.5rem' }} />
              <span>Loading eligible candidates...</span>
            </div>
          ) : candidates.length === 0 ? (
            <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-secondary)', fontSize: '0.875rem' }}>
              No active enrolled students found for this examination&apos;s cohort.
            </div>
          ) : (
            <div className="portal-table-container">
              <table className="portal-table">
                <thead>
                  <tr>
                    <th>Student</th>
                    <th>Exam Username</th>
                    <th>Credential</th>
                    <th>Invigilation</th>
                    <th>Attempt</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {candidates.map((row) => {
                    const isBusy = busyStudentId === row.studentId;
                    return (
                      <tr key={row.studentId}>
                        <td>
                          <div style={{ fontWeight: 700 }}>{row.studentName}</div>
                          <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>{row.studentNumber}</div>
                        </td>
                        <td>
                          <code>{row.credential?.accessUsername || '—'}</code>
                        </td>
                        <td>
                          {row.credential ? (
                            row.credential.isActive ? (
                              <span className="status-pill success">Active</span>
                            ) : (
                              <span className="status-pill danger">
                                {row.credential.revokedAt ? 'Revoked' : 'Expired'}
                              </span>
                            )
                          ) : (
                            <span className="status-pill neutral">Not Issued</span>
                          )}
                        </td>
                        <td>
                          {row.verification ? (
                            <span className="status-pill success">
                              {row.verification.status === 'CONSUMED_BY_ATTEMPT'
                                ? 'Bound to Sitting'
                                : 'Verified'}
                            </span>
                          ) : (
                            <span className="status-pill neutral">Pending</span>
                          )}
                        </td>
                        <td>
                          <span style={{ fontSize: '0.78rem' }}>{row.attempt?.status || '—'}</span>
                        </td>
                        <td>
                          <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                            <button
                              type="button"
                              disabled={issuing || isBusy}
                              onClick={() => handleIssueCredentials([row.studentId])}
                              className="btn-secondary"
                              style={{ padding: '0.3rem 0.55rem', fontSize: '0.74rem' }}
                            >
                              {row.credential ? 'Rotate' : 'Issue'}
                            </button>
                            {row.credential?.isActive && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleRevoke(row.credential!.id, row.studentId)}
                                className="btn-secondary"
                                style={{ padding: '0.3rem 0.55rem', fontSize: '0.74rem', color: '#F87171' }}
                              >
                                <Ban size={12} /> Revoke
                              </button>
                            )}
                            {(!row.verification || row.verification.status !== 'VERIFIED_FOR_SITTING') && !row.attempt && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleVerifyCandidate(row.studentId)}
                                className="btn-primary"
                                style={{ padding: '0.3rem 0.55rem', fontSize: '0.74rem' }}
                              >
                                <UserCheck size={12} /> Verify
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
