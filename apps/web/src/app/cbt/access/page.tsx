'use client';

import React, { Suspense, useState, useEffect, useCallback } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { apiFetch } from '@/lib/api-client';
import {
  Shield,
  Lock,
  KeyRound,
  Clock,
  BookOpen,
  AlertCircle,
  Loader2,
  CheckCircle2,
  ArrowRight,
  UserCheck,
} from 'lucide-react';

interface PublicExamAccessInfo {
  examId: string;
  title: string;
  instructions: string | null;
  schoolId: string;
  schoolName: string;
  subjectName: string | null;
  className: string | null;
  classArmName: string | null;
  durationMinutes: number;
  totalMarks: number;
  startDateTime: string;
  endDateTime: string;
  isWindowOpen: boolean;
  requireInvigilatorVerification: boolean;
}

function CBTAccessContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialExamId = searchParams?.get('examId') || '';

  const [examIdInput, setExamIdInput] = useState(initialExamId);
  const [examInfo, setExamInfo] = useState<PublicExamAccessInfo | null>(null);
  const [loadingExam, setLoadingExam] = useState(false);
  const [examError, setExamError] = useState<string | null>(null);

  const [accessUsername, setAccessUsername] = useState('');
  const [pin, setPin] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);

  const loadExamInfo = useCallback(async (targetExamId: string) => {
    const trimmed = targetExamId.trim();
    if (!trimmed) return;
    setLoadingExam(true);
    setExamError(null);
    setExamInfo(null);
    try {
      const res = await apiFetch<PublicExamAccessInfo>(`api/v1/cbt/access/exams/${trimmed}`);
      if (res.success && res.data) {
        setExamInfo(res.data);
      } else {
        setExamError(res.message || 'Examination not found or not open for sitting.');
      }
    } catch (err: any) {
      setExamError(err?.message || 'Unable to load examination details.');
    } finally {
      setLoadingExam(false);
    }
  }, []);

  useEffect(() => {
    if (initialExamId) {
      setExamIdInput(initialExamId);
      loadExamInfo(initialExamId);
    }
  }, [initialExamId, loadExamInfo]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetExamId = (examInfo?.examId || examIdInput).trim();
    if (!targetExamId) {
      setLoginError('Please enter or load a valid Examination ID.');
      return;
    }
    if (!accessUsername.trim() || !pin.trim()) {
      setLoginError('Both Examination Username and Exam PIN are required.');
      return;
    }

    setSubmitting(true);
    setLoginError(null);
    try {
      const res = await apiFetch<{
        candidateToken: string;
        examId: string;
        schoolId: string;
        attemptId: string;
      }>('api/v1/cbt/access/login', {
        method: 'POST',
        body: JSON.stringify({
          examId: targetExamId,
          schoolId: examInfo?.schoolId,
          accessUsername: accessUsername.trim(),
          pin: pin.trim(),
        }),
      });

      if (res.success && res.data?.candidateToken && res.data?.attemptId) {
        // Store candidate session strictly in sessionStorage, isolated from Portal localStorage auth
        sessionStorage.setItem('cbt_candidate_token', res.data.candidateToken);
        sessionStorage.setItem('cbt_candidate_school_id', res.data.schoolId);
        sessionStorage.setItem('cbt_candidate_exam_id', res.data.examId);
        router.push(`/cbt/runner/${res.data.attemptId}`);
      } else {
        setLoginError(res.message || 'Authentication failed.');
      }
    } catch (err: any) {
      setLoginError(err?.message || 'Invalid examination credentials or access denied.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      style={{
        minHeight: '100vh',
        background: 'var(--bg-app)',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '2rem 1rem',
      }}
    >
      <div
        className="glass-panel"
        style={{
          maxWidth: '520px',
          width: '100%',
          padding: '2rem',
          display: 'flex',
          flexDirection: 'column',
          gap: '1.25rem',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <div
            style={{
              width: '44px',
              height: '44px',
              borderRadius: '10px',
              background: 'rgba(16, 185, 129, 0.14)',
              border: '1px solid rgba(16, 185, 129, 0.35)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#10B981',
            }}
          >
            <Shield size={22} />
          </div>
          <div>
            <h1 style={{ fontSize: '1.35rem', fontWeight: 800, margin: 0 }}>
              SchoolOS <span className="gold-gradient-text">CBT Examination Access</span>
            </h1>
            <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', margin: '0.15rem 0 0 0' }}>
              Standalone candidate check-in using school-issued examination credentials
            </p>
          </div>
        </div>

        {/* Exam Lookup (if examId not in URL or user wants to switch) */}
        {!initialExamId && (
          <div style={{ display: 'flex', gap: '0.5rem' }}>
            <input
              type="text"
              value={examIdInput}
              onChange={(e) => setExamIdInput(e.target.value)}
              placeholder="Paste Examination ID..."
              className="form-input"
              style={{ flex: 1 }}
            />
            <button
              type="button"
              onClick={() => loadExamInfo(examIdInput)}
              disabled={loadingExam || !examIdInput.trim()}
              className="btn-secondary"
              style={{ padding: '0.55rem 1rem' }}
            >
              {loadingExam ? <Loader2 size={15} className="animate-spin" /> : 'Load'}
            </button>
          </div>
        )}

        {loadingExam && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
            <Loader2 size={16} className="animate-spin" />
            <span>Loading examination details...</span>
          </div>
        )}

        {examError && (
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
            <AlertCircle size={16} style={{ flexShrink: 0 }} />
            <span>{examError}</span>
          </div>
        )}

        {examInfo && (
          <div
            style={{
              padding: '1rem',
              borderRadius: '10px',
              background: 'rgba(255, 255, 255, 0.03)',
              border: '1px solid var(--border-subtle)',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.5rem',
            }}
          >
            <div style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--gold-glow)', textTransform: 'uppercase' }}>
              {examInfo.schoolName}
            </div>
            <div style={{ fontSize: '1.05rem', fontWeight: 700, color: 'var(--text-primary)' }}>
              {examInfo.title}
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
              {examInfo.subjectName && (
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
                  <BookOpen size={13} /> {examInfo.subjectName}
                </span>
              )}
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
                <Clock size={13} /> {examInfo.durationMinutes} mins &bull; {examInfo.totalMarks} marks
              </span>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', marginTop: '0.25rem' }}>
              <span className={`status-pill ${examInfo.isWindowOpen ? 'success' : 'warning'}`} style={{ fontSize: '0.72rem' }}>
                {examInfo.isWindowOpen ? (
                  <>
                    <CheckCircle2 size={12} /> Window Open
                  </>
                ) : (
                  <>Window: {new Date(examInfo.startDateTime).toLocaleString()}</>
                )}
              </span>
              {examInfo.requireInvigilatorVerification && (
                <span className="status-pill neutral" style={{ fontSize: '0.72rem' }}>
                  <UserCheck size={12} /> Invigilator Verification Required
                </span>
              )}
            </div>
          </div>
        )}

        <form onSubmit={handleLogin} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          <div>
            <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '0.35rem' }}>
              Examination Username *
            </label>
            <div style={{ position: 'relative' }}>
              <input
                type="text"
                value={accessUsername}
                onChange={(e) => setAccessUsername(e.target.value)}
                placeholder="e.g. SOAT/2026/0001"
                className="form-input"
                autoComplete="off"
                required
              />
            </div>
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '0.35rem' }}>
              Examination PIN / Password *
            </label>
            <div style={{ position: 'relative' }}>
              <input
                type="password"
                value={pin}
                onChange={(e) => setPin(e.target.value)}
                placeholder="Enter school-issued exam PIN"
                className="form-input"
                autoComplete="new-password"
                required
              />
            </div>
          </div>

          {loginError && (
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
              <Lock size={15} style={{ flexShrink: 0 }} />
              <span>{loginError}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="btn-primary"
            style={{
              width: '100%',
              padding: '0.75rem 1rem',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '0.5rem',
              fontWeight: 700,
            }}
          >
            {submitting ? <Loader2 size={16} className="animate-spin" /> : <KeyRound size={16} />}
            <span>{submitting ? 'Verifying & Starting Exam...' : 'Start CBT Examination'}</span>
            {!submitting && <ArrowRight size={16} />}
          </button>
        </form>

        <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)', textAlign: 'center', borderTop: '1px solid var(--border-subtle)', paddingTop: '0.75rem' }}>
          Use the dedicated examination credentials issued for this sitting. Student Portal passwords do not grant CBT sitting access.
        </div>
      </div>
    </div>
  );
}

export default function CBTAccessPage() {
  return (
    <Suspense
      fallback={
        <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <Loader2 size={24} className="animate-spin" />
        </div>
      }
    >
      <CBTAccessContent />
    </Suspense>
  );
}
