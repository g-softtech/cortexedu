'use client';

import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useAuth } from '@/context/auth-context';
import { apiFetch } from '@/lib/api-client';
import {
  Clock,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  Flag,
  ChevronLeft,
  ChevronRight,
  Send,
  RotateCcw,
  Shield,
  HelpCircle,
  Check,
  Loader2,
  Award,
  ArrowLeft,
  LogOut,
  Maximize2,
  X
} from 'lucide-react';

export type CBTQuestionType = 'SINGLE_CHOICE' | 'MULTIPLE_CHOICE' | 'TRUE_FALSE';
export type CBTAttemptStatus = 'IN_PROGRESS' | 'SUBMITTED' | 'TIMED_OUT' | 'CANCELLED';

export interface OptionPresentation {
  id: string;
  content: string;
}

export interface QuestionPresentation {
  id: string;
  questionType: CBTQuestionType;
  questionText: string;
  points: number;
  options: OptionPresentation[];
}

export interface SavedAnswerItem {
  questionId: string;
  answerPayload: any;
  version: number;
}

export interface AttemptSessionData {
  attemptId: string;
  examId: string;
  examTitle: string;
  instructions: string | null;
  status: CBTAttemptStatus;
  startedAt: string;
  deadline: string;
  remainingSeconds: number;
  durationMinutes: number;
  totalMarks: number;
  allowReview: boolean;
  questions: QuestionPresentation[];
  savedAnswers: SavedAnswerItem[];
}

export interface AttemptResultData {
  attemptId: string;
  examTitle: string;
  status: CBTAttemptStatus;
  startedAt?: string;
  submittedAt?: string | null;
  totalMarks?: number;
  passMarks?: number | null;
  totalScore?: number;
  percentage?: number;
  isPassed?: boolean;
  message?: string;
}

type QuestionSaveStatus = 'saved' | 'saving' | 'conflict' | 'error';

export default function CBTStudentRunnerPage() {
  const params = useParams();
  const router = useRouter();
  const attemptId = params?.attemptId as string;
  const { user, activeWorkspace, isAuthenticated, isLoading: authLoading } = useAuth();

  const [candidateSession, setCandidateSession] = useState<{
    token: string | null;
    schoolId: string | null;
    examId: string | null;
  }>({ token: null, schoolId: null, examId: null });

  useEffect(() => {
    if (typeof window !== 'undefined') {
      setCandidateSession({
        token: sessionStorage.getItem('cbt_candidate_token'),
        schoolId: sessionStorage.getItem('cbt_candidate_school_id'),
        examId: sessionStorage.getItem('cbt_candidate_exam_id'),
      });
    }
  }, []);

  const currentSchoolId = useMemo(() => {
    return candidateSession.schoolId || activeWorkspace?.schoolId || user?.schoolId || null;
  }, [candidateSession.schoolId, activeWorkspace, user]);

  const runnerApiFetch = useCallback(
    <T,>(endpoint: string, options: RequestInit = {}) => {
      const headers: Record<string, string> = {
        ...((options.headers as Record<string, string> | undefined) || {}),
      };
      if (candidateSession.token) {
        headers.Authorization = `Bearer ${candidateSession.token}`;
      }
      return apiFetch<T>(endpoint, {
        ...options,
        headers,
      });
    },
    [candidateSession.token]
  );

  // Session & UI States
  const [session, setSession] = useState<AttemptSessionData | null>(null);
  const [loadingSession, setLoadingSession] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Active question index
  const [currentIndex, setCurrentIndex] = useState(0);

  // Candidate Answers: questionId -> answerPayload
  // e.g. { selectedOptionId: string } or { selectedOptionIds: string[] }
  const [answers, setAnswers] = useState<Record<string, any>>({});
  
  // Versions per question (CAS)
  const versionsRef = useRef<Record<string, number>>({});
  
  // In-flight saving status & pending retry buffer per question
  const [saveStatuses, setSaveStatuses] = useState<Record<string, QuestionSaveStatus>>({});
  const inFlightRef = useRef<Record<string, boolean>>({});
  const pendingBufferRef = useRef<Record<string, any>>({});

  // Flagged for review
  const [flaggedQuestions, setFlaggedQuestions] = useState<Record<string, boolean>>({});

  // Countdown Timer
  const [remainingSeconds, setRemainingSeconds] = useState<number>(0);
  const isExpiredRef = useRef(false);

  // Submit Modal & Final Result
  const [isSubmitModalOpen, setIsSubmitModalOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [result, setResult] = useState<AttemptResultData | null>(null);

  // Sidebar Palette open on mobile
  const [paletteOpen, setPaletteOpen] = useState(false);

  // =========================================================================
  // 1. INITIALIZE & LOAD SESSION
  // =========================================================================
  const fetchSession = useCallback(async () => {
    if (!attemptId || !currentSchoolId) return;

    try {
      setLoadingSession(true);
      setLoadError(null);

      const res = await runnerApiFetch<AttemptSessionData>(
        `api/v1/cbt/student/attempts/${attemptId}?schoolId=${currentSchoolId}`
      );

      if (res.success && res.data) {
        const data = res.data;
        setSession(data);

        // If already finalized, load result view directly
        if (data.status === 'SUBMITTED' || data.status === 'TIMED_OUT' || data.status === 'CANCELLED') {
          fetchResult();
          return;
        }

        // Initialize saved answers and versions
        const initialAnswers: Record<string, any> = {};
        const initialVersions: Record<string, number> = {};
        const initialStatuses: Record<string, QuestionSaveStatus> = {};

        (data.savedAnswers || []).forEach((sa) => {
          if (sa.questionId) {
            initialVersions[sa.questionId] = sa.version ?? 1;
            if (sa.answerPayload) {
              initialAnswers[sa.questionId] = sa.answerPayload;
              initialStatuses[sa.questionId] = 'saved';
            }
          }
        });

        setAnswers(initialAnswers);
        versionsRef.current = initialVersions;
        setSaveStatuses(initialStatuses);

        // Authoritative countdown setup
        const deadlineMs = new Date(data.deadline).getTime();
        const nowMs = Date.now();
        const initialRemaining = Math.max(0, Math.floor((deadlineMs - nowMs) / 1000));
        setRemainingSeconds(initialRemaining);

        if (initialRemaining <= 0) {
          isExpiredRef.current = true;
          handleAutoSubmitOnTimeout();
        }
      } else {
        setLoadError(res.message || 'Unable to load examination session.');
      }
    } catch (err: any) {
      console.error('Failed to load CBT attempt session:', err);
      const msg = err.response?.message || err.message || 'Error loading examination attempt.';
      setLoadError(msg);
    } finally {
      setLoadingSession(false);
    }
  }, [attemptId, currentSchoolId]);

  const fetchResult = useCallback(async () => {
    if (!attemptId || !currentSchoolId) return;
    try {
      const res = await runnerApiFetch<AttemptResultData>(
        `api/v1/cbt/student/attempts/${attemptId}/result?schoolId=${currentSchoolId}`
      );
      if (res.success && res.data) {
        setResult(res.data);
      }
    } catch (err: any) {
      console.error('Failed to fetch result:', err);
      setResult({
        attemptId,
        examTitle: session?.examTitle || 'CBT Examination',
        status: 'SUBMITTED',
        message: 'Your examination was submitted successfully.',
      });
    }
  }, [attemptId, currentSchoolId, session?.examTitle, runnerApiFetch]);

  useEffect(() => {
    if ((candidateSession.token || (!authLoading && isAuthenticated)) && currentSchoolId) {
      fetchSession();
    }
  }, [candidateSession.token, authLoading, isAuthenticated, currentSchoolId, fetchSession]);

  // =========================================================================
  // 2. SERVER-AUTHORITATIVE COUNTDOWN TIMER
  // =========================================================================
  useEffect(() => {
    if (!session || result || isExpiredRef.current) return;
    if (session.status !== 'IN_PROGRESS') return;

    const interval = setInterval(() => {
      setRemainingSeconds((prev) => {
        if (prev <= 1) {
          clearInterval(interval);
          isExpiredRef.current = true;
          handleAutoSubmitOnTimeout();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(interval);
  }, [session, result]);

  const handleAutoSubmitOnTimeout = async () => {
    if (isSubmitting || result) return;
    try {
      setIsSubmitting(true);
      await runnerApiFetch(`api/v1/cbt/student/attempts/${attemptId}/submit`, {
        method: 'POST',
        body: JSON.stringify({ schoolId: currentSchoolId }),
      });
      await fetchResult();
    } catch (err) {
      await fetchResult();
    } finally {
      setIsSubmitting(false);
    }
  };

  // =========================================================================
  // 3. CONCURRENCY-SAFE AUTOSAVE ENGINE (CAS + QUEUE)
  // =========================================================================
  const persistAnswerToServer = async (questionId: string, payload: any) => {
    if (!currentSchoolId || isExpiredRef.current || result) return;

    inFlightRef.current[questionId] = true;
    setSaveStatuses((prev) => ({ ...prev, [questionId]: 'saving' }));

    const expectedVersion = versionsRef.current[questionId] !== undefined ? versionsRef.current[questionId] : 1;

    try {
      const res = await runnerApiFetch<{ success: boolean; questionId: string; newVersion: number }>(
        `api/v1/cbt/student/attempts/${attemptId}/save-answer`,
        {
          method: 'POST',
          body: JSON.stringify({
            schoolId: currentSchoolId,
            questionId,
            answerPayload: payload,
            expectedVersion,
          }),
        }
      );

      if (res.success && res.data) {
        versionsRef.current[questionId] = res.data.newVersion;

        // Check if user changed the answer while this save was in flight
        const buffered = pendingBufferRef.current[questionId];
        if (buffered !== undefined) {
          delete pendingBufferRef.current[questionId];
          inFlightRef.current[questionId] = false;
          // Trigger next save with confirmed new version
          persistAnswerToServer(questionId, buffered);
        } else {
          inFlightRef.current[questionId] = false;
          setSaveStatuses((prev) => ({ ...prev, [questionId]: 'saved' }));
        }
      }
    } catch (err: any) {
      inFlightRef.current[questionId] = false;

      // Handle Terminal Expiry
      if (err.statusCode === 403 && err.response?.code === 'EXAM_DEADLINE_EXPIRED') {
        isExpiredRef.current = true;
        setSaveStatuses((prev) => ({ ...prev, [questionId]: 'error' }));
        fetchResult();
        return;
      }

      // Handle Attempt already finalized
      if (err.statusCode === 409 && (err.response?.code === 'ATTEMPT_ALREADY_FINALIZED' || err.response?.code === 'ATTEMPT_NOT_IN_PROGRESS')) {
        fetchResult();
        return;
      }

      // Handle Optimistic Concurrency Conflict (CAS Version Mismatch)
      if (err.statusCode === 409 && err.response?.code === 'VERSION_CONFLICT') {
        const serverVersion = err.response.currentVersion ?? (expectedVersion + 1);
        versionsRef.current[questionId] = serverVersion;

        const payloadToSave = pendingBufferRef.current[questionId] !== undefined
          ? pendingBufferRef.current[questionId]
          : payload;
        delete pendingBufferRef.current[questionId];
        inFlightRef.current[questionId] = false;
        // Resend with updated server version immediately
        persistAnswerToServer(questionId, payloadToSave);
        return;
      }

      // Recoverable Network or Server Error: Mark error and schedule safe retry
      console.warn(`Autosave failed for question ${questionId}. Scheduling retry...`, err);
      setSaveStatuses((prev) => ({ ...prev, [questionId]: 'error' }));

      // Keep in pending buffer for automatic retry
      pendingBufferRef.current[questionId] = payload;
      setTimeout(() => {
        if (pendingBufferRef.current[questionId] !== undefined && !inFlightRef.current[questionId]) {
          const retryPayload = pendingBufferRef.current[questionId];
          delete pendingBufferRef.current[questionId];
          persistAnswerToServer(questionId, retryPayload);
        }
      }, 3500);
    }
  };

  const handleSelectOption = (questionId: string, qType: CBTQuestionType, optionId: string) => {
    if (isExpiredRef.current || result || isSubmitting) return;

    let nextPayload: any;

    if (qType === 'SINGLE_CHOICE' || qType === 'TRUE_FALSE') {
      nextPayload = { selectedOptionId: optionId };
    } else if (qType === 'MULTIPLE_CHOICE') {
      const currentSelected: string[] = answers[questionId]?.selectedOptionIds || [];
      const exists = currentSelected.includes(optionId);
      const updated = exists
        ? currentSelected.filter((id) => id !== optionId)
        : [...currentSelected, optionId];
      nextPayload = { selectedOptionIds: updated };
    }

    // 1. Optimistic immediate UI update
    setAnswers((prev) => ({ ...prev, [questionId]: nextPayload }));

    // 2. Queue Concurrency-safe Autosave
    if (inFlightRef.current[questionId]) {
      pendingBufferRef.current[questionId] = nextPayload;
      setSaveStatuses((prev) => ({ ...prev, [questionId]: 'saving' }));
    } else {
      persistAnswerToServer(questionId, nextPayload);
    }
  };

  const toggleFlagQuestion = (questionId: string) => {
    setFlaggedQuestions((prev) => ({ ...prev, [questionId]: !prev[questionId] }));
  };

  // =========================================================================
  // 4. SUBMISSION FLOW
  // =========================================================================
  const handleFinalSubmit = async () => {
    if (isSubmitting || !currentSchoolId) return;

    try {
      setIsSubmitting(true);
      setSubmitError(null);

      const res = await runnerApiFetch<any>(
        `api/v1/cbt/student/attempts/${attemptId}/submit`,
        {
          method: 'POST',
          body: JSON.stringify({ schoolId: currentSchoolId }),
        }
      );

      if (res.success) {
        setIsSubmitModalOpen(false);
        await fetchResult();
      } else {
        setSubmitError(res.message || 'Failed to submit examination.');
      }
    } catch (err: any) {
      console.error('Final submit failed:', err);
      const msg = err.response?.message || err.message || 'Submission error. Please retry.';
      setSubmitError(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  // Format Time Helper
  const formattedCountdown = useMemo(() => {
    const hours = Math.floor(remainingSeconds / 3600);
    const minutes = Math.floor((remainingSeconds % 3600) / 60);
    const seconds = remainingSeconds % 60;

    const pad = (n: number) => n.toString().padStart(2, '0');
    if (hours > 0) {
      return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
    }
    return `${pad(minutes)}:${pad(seconds)}`;
  }, [remainingSeconds]);

  // Questions and Answer Progress Calculation
  const questions = session?.questions || [];
  const currentQuestion = questions[currentIndex] || null;

  const answeredCount = useMemo(() => {
    return questions.filter((q) => {
      const ans = answers[q.id];
      if (!ans) return false;
      if (q.questionType === 'SINGLE_CHOICE' || q.questionType === 'TRUE_FALSE') {
        return !!ans.selectedOptionId;
      }
      if (q.questionType === 'MULTIPLE_CHOICE') {
        return Array.isArray(ans.selectedOptionIds) && ans.selectedOptionIds.length > 0;
      }
      return false;
    }).length;
  }, [questions, answers]);

  const unansweredCount = questions.length - answeredCount;
  const flaggedCount = Object.values(flaggedQuestions).filter(Boolean).length;

  // =========================================================================
  // 5. RENDER RESULT / FINALIZED STATE
  // =========================================================================
  if (result) {
    const isPassed = result.isPassed ?? false;
    return (
      <div style={{ minHeight: '100vh', background: 'var(--bg-app)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '2rem 1rem' }}>
        <div className="glass-panel" style={{ maxWidth: '600px', width: '100%', padding: '2.5rem 2rem', textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '1.5rem', animation: 'fadeIn 0.3s ease-out' }}>
          
          <div style={{
            width: '72px',
            height: '72px',
            borderRadius: '50%',
            background: isPassed ? 'rgba(16, 185, 129, 0.15)' : 'rgba(217, 119, 6, 0.15)',
            border: `2px solid ${isPassed ? '#10B981' : 'var(--gold-primary)'}`,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: isPassed ? '#10B981' : 'var(--gold-primary)',
          }}>
            {isPassed ? <CheckCircle2 size={38} /> : <Award size={38} />}
          </div>

          <div>
            <h1 style={{ fontSize: '1.75rem', fontWeight: 800, marginBottom: '0.5rem' }}>
              Examination <span className="gold-gradient-text">Completed</span>
            </h1>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.95rem' }}>
              {result.examTitle}
            </p>
            <div style={{ marginTop: '0.5rem' }}>
              <span style={{
                fontSize: '0.75rem',
                fontWeight: 700,
                padding: '4px 10px',
                borderRadius: '12px',
                background: result.status === 'TIMED_OUT' ? 'rgba(239, 68, 68, 0.2)' : 'rgba(16, 185, 129, 0.2)',
                color: result.status === 'TIMED_OUT' ? '#F87171' : '#34D399',
                textTransform: 'uppercase',
                letterSpacing: '0.05em'
              }}>
                Status: {result.status}
              </span>
            </div>
          </div>

          {/* Conditional Result Score Card: Only shown if backend authorizes immediate scoring */}
          {result.totalScore !== undefined && result.totalMarks !== undefined ? (
            <div style={{
              width: '100%',
              background: 'rgba(15, 23, 42, 0.6)',
              borderRadius: '12px',
              border: '1px solid var(--border-subtle)',
              padding: '1.5rem',
              display: 'flex',
              flexDirection: 'column',
              gap: '1rem',
            }}>
              <div style={{ display: 'flex', justifyContent: 'space-around', alignItems: 'center' }}>
                <div>
                  <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 600 }}>Score</div>
                  <div style={{ fontSize: '1.8rem', fontWeight: 800, color: 'var(--text-primary)' }}>
                    {result.totalScore.toFixed(2)} <span style={{ fontSize: '1rem', color: 'var(--text-muted)' }}>/ {result.totalMarks}</span>
                  </div>
                </div>

                <div style={{ width: '1px', height: '40px', background: 'var(--border-subtle)' }} />

                <div>
                  <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 600 }}>Percentage</div>
                  <div style={{ fontSize: '1.8rem', fontWeight: 800, color: isPassed ? '#10B981' : '#F59E0B' }}>
                    {result.percentage !== undefined ? `${result.percentage.toFixed(2)}%` : '—'}
                  </div>
                </div>
              </div>

              {result.passMarks !== null && result.passMarks !== undefined && (
                <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', borderTop: '1px solid var(--border-subtle)', paddingTop: '0.75rem' }}>
                  Pass Mark Requirement: <strong>{result.passMarks.toFixed(2)} marks</strong>
                </div>
              )}
            </div>
          ) : (
            /* Privacy Guard Active: Scores withheld by instructor */
            <div style={{
              width: '100%',
              background: 'rgba(217, 119, 6, 0.08)',
              borderRadius: '12px',
              border: '1px solid rgba(217, 119, 6, 0.3)',
              padding: '1.25rem',
              display: 'flex',
              alignItems: 'center',
              gap: '0.75rem',
              textAlign: 'left'
            }}>
              <Shield size={24} color="#F59E0B" style={{ flexShrink: 0 }} />
              <div>
                <div style={{ fontWeight: 700, fontSize: '0.9rem', color: '#FDE68A' }}>Submission Confirmed</div>
                <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: '2px' }}>
                  {result.message || 'Your examination has been securely finalized. Official scores will be released by your instructor.'}
                </div>
              </div>
            </div>
          )}

          <div style={{ display: 'flex', gap: '1rem', width: '100%', marginTop: '0.5rem' }}>
            <button
              onClick={() => {
                if (candidateSession.token) {
                  const targetExam = candidateSession.examId || session?.examId || '';
                  sessionStorage.removeItem('cbt_candidate_token');
                  sessionStorage.removeItem('cbt_candidate_school_id');
                  sessionStorage.removeItem('cbt_candidate_exam_id');
                  router.push(targetExam ? `/cbt/access?examId=${targetExam}` : '/cbt/access');
                } else {
                  router.push('/dashboard');
                }
              }}
              className="btn-primary"
              style={{ flex: 1, padding: '0.75rem', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem' }}
            >
              <ArrowLeft size={16} />
              <span>{candidateSession.token ? 'Exit Examination' : 'Back to Dashboard'}</span>
            </button>
          </div>

        </div>
      </div>
    );
  }

  // =========================================================================
  // 6. RENDER LOADING OR INITIAL ERROR
  // =========================================================================
  if (loadingSession || authLoading) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', background: 'var(--bg-app)', gap: '1rem' }}>
        <Loader2 className="animate-spin" size={40} color="var(--gold-primary)" />
        <p style={{ color: 'var(--text-secondary)', fontSize: '0.95rem', fontWeight: 600 }}>
          Loading authorized examination session...
        </p>
      </div>
    );
  }

  if (loadError || !session) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', background: 'var(--bg-app)', padding: '1rem' }}>
        <div className="glass-panel" style={{ maxWidth: '500px', width: '100%', padding: '2rem', textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '1rem' }}>
          <AlertCircle size={44} color="#EF4444" />
          <h2 style={{ fontSize: '1.25rem', fontWeight: 800 }}>Unable to Open Exam</h2>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
            {loadError || 'The requested CBT session could not be resolved or is not accessible.'}
          </p>
          <button
            onClick={() => router.push('/dashboard')}
            className="btn-secondary"
            style={{ marginTop: '0.5rem', padding: '0.65rem 1.25rem' }}
          >
            Return to Dashboard
          </button>
        </div>
      </div>
    );
  }

  const isCurrentFlagged = currentQuestion ? !!flaggedQuestions[currentQuestion.id] : false;
  const currentSaveStatus = currentQuestion ? saveStatuses[currentQuestion.id] || 'saved' : 'saved';
  const isTimeCritical = remainingSeconds <= 300; // <= 5 minutes
  const isTimeEmergency = remainingSeconds <= 60; // <= 1 minute

  // =========================================================================
  // 7. ACTIVE TEST RUNNER CANVAS
  // =========================================================================
  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', background: 'var(--bg-app)' }}>
      
      {/* Top Authoritative Header Bar */}
      <header style={{
        background: 'rgba(10, 25, 46, 0.95)',
        backdropFilter: 'blur(12px)',
        borderBottom: '1px solid var(--border-card)',
        padding: '0.75rem 1.5rem',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        position: 'sticky',
        top: 0,
        zIndex: 50,
        gap: '1rem',
      }}>
        {/* Exam Title & Subject Info */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <div style={{
            width: '36px',
            height: '36px',
            borderRadius: '8px',
            background: 'rgba(217, 119, 6, 0.2)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: '#FDE68A',
          }}>
            <Shield size={20} />
          </div>
          <div>
            <h1 style={{ fontSize: '1.05rem', fontWeight: 800, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: '300px' }}>
              {session.examTitle}
            </h1>
            <p style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
              Question {currentIndex + 1} of {questions.length} • {session.totalMarks} Total Marks
            </p>
          </div>
        </div>

        {/* Center: Monotonic Countdown Timer */}
        <div style={{
          display: 'flex',
          alignItems: 'center',
          gap: '0.5rem',
          padding: '0.45rem 1rem',
          borderRadius: '10px',
          background: isTimeEmergency
            ? 'rgba(239, 68, 68, 0.25)'
            : isTimeCritical
            ? 'rgba(245, 158, 11, 0.2)'
            : 'rgba(15, 23, 42, 0.7)',
          border: `1px solid ${isTimeEmergency ? '#EF4444' : isTimeCritical ? '#F59E0B' : 'var(--border-subtle)'}`,
          animation: isTimeEmergency ? 'pulse 1s infinite' : 'none',
        }}>
          <Clock size={18} color={isTimeEmergency ? '#EF4444' : isTimeCritical ? '#F59E0B' : '#14B8A6'} />
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
            <span style={{
              fontSize: '1.15rem',
              fontWeight: 800,
              fontFamily: 'monospace',
              color: isTimeEmergency ? '#FCA5A5' : isTimeCritical ? '#FDE68A' : 'var(--text-primary)',
              letterSpacing: '0.05em',
            }}>
              {formattedCountdown}
            </span>
            <span style={{ fontSize: '0.65rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
              Authoritative Timer
            </span>
          </div>
        </div>

        {/* Right Action: Save Status Indicator & Finish Button */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
          {/* Real-time Save Status Pill */}
          <div style={{ display: 'none', md: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.8rem' } as any}>
            {currentSaveStatus === 'saving' && (
              <span style={{ color: '#F59E0B', display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                <Loader2 size={14} className="animate-spin" />
                <span>Saving...</span>
              </span>
            )}
            {currentSaveStatus === 'saved' && (
              <span style={{ color: '#10B981', display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                <Check size={14} />
                <span>Saved</span>
              </span>
            )}
            {currentSaveStatus === 'conflict' && (
              <span style={{ color: '#38BDF8', display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                <RotateCcw size={14} />
                <span>Reconciled</span>
              </span>
            )}
            {currentSaveStatus === 'error' && (
              <span style={{ color: '#EF4444', display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                <AlertTriangle size={14} />
                <span>Network retry</span>
              </span>
            )}
          </div>

          <button
            onClick={() => setIsSubmitModalOpen(true)}
            className="btn-primary"
            style={{ padding: '0.5rem 1rem', fontSize: '0.85rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}
          >
            <Send size={15} />
            <span>Submit Exam</span>
          </button>
        </div>
      </header>

      {/* Main Workspace Body */}
      <div style={{ flex: 1, display: 'flex', overflow: 'hidden' }}>
        
        {/* Left / Center: Question Canvas */}
        <main style={{ flex: 1, padding: '2rem 1.5rem', overflowY: 'auto', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
          {currentQuestion ? (
            <div style={{ maxWidth: '820px', width: '100%', display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
              
              {/* Question Header Card */}
              <div className="glass-panel" style={{ padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                    <span style={{
                      background: 'rgba(217, 119, 6, 0.2)',
                      color: '#FDE68A',
                      border: '1px solid rgba(217, 119, 6, 0.4)',
                      padding: '3px 10px',
                      borderRadius: '6px',
                      fontSize: '0.8rem',
                      fontWeight: 700,
                    }}>
                      Question {currentIndex + 1}
                    </span>

                    <span style={{ color: 'var(--text-muted)', fontSize: '0.8rem' }}>
                      • {Number(currentQuestion.points).toFixed(2)} Marks
                    </span>

                    <span style={{
                      fontSize: '0.7rem',
                      padding: '2px 8px',
                      borderRadius: '10px',
                      background: 'rgba(15, 23, 42, 0.6)',
                      color: 'var(--text-secondary)',
                      textTransform: 'uppercase',
                    }}>
                      {currentQuestion.questionType.replace('_', ' ')}
                    </span>
                  </div>

                  {/* Flag Toggle Button */}
                  <button
                    onClick={() => toggleFlagQuestion(currentQuestion.id)}
                    style={{
                      background: isCurrentFlagged ? 'rgba(245, 158, 11, 0.2)' : 'transparent',
                      border: `1px solid ${isCurrentFlagged ? '#F59E0B' : 'var(--border-subtle)'}`,
                      color: isCurrentFlagged ? '#FDE68A' : 'var(--text-secondary)',
                      borderRadius: '8px',
                      padding: '0.35rem 0.75rem',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.4rem',
                      fontSize: '0.8rem',
                      cursor: 'pointer',
                      transition: 'all 0.2s',
                    }}
                  >
                    <Flag size={14} color={isCurrentFlagged ? '#F59E0B' : 'currentColor'} />
                    <span>{isCurrentFlagged ? 'Flagged' : 'Flag for review'}</span>
                  </button>
                </div>

                {/* Question Stem Text */}
                <div style={{
                  fontSize: '1.15rem',
                  fontWeight: 600,
                  lineHeight: 1.6,
                  color: 'var(--text-primary)',
                  whiteSpace: 'pre-wrap',
                }}>
                  {currentQuestion.questionText}
                </div>

                {/* Multiple Choice Notice */}
                {currentQuestion.questionType === 'MULTIPLE_CHOICE' && (
                  <div style={{ fontSize: '0.8rem', color: '#14B8A6', display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                    <HelpCircle size={14} />
                    <span>Select all options that apply to this question.</span>
                  </div>
                )}
              </div>

              {/* Options Rendering */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                {currentQuestion.options.map((opt, optIdx) => {
                  const qAns = answers[currentQuestion.id];
                  let isSelected = false;

                  if (currentQuestion.questionType === 'SINGLE_CHOICE' || currentQuestion.questionType === 'TRUE_FALSE') {
                    isSelected = qAns?.selectedOptionId === opt.id;
                  } else if (currentQuestion.questionType === 'MULTIPLE_CHOICE') {
                    isSelected = Array.isArray(qAns?.selectedOptionIds) && qAns.selectedOptionIds.includes(opt.id);
                  }

                  const letterBadge = String.fromCharCode(65 + optIdx); // A, B, C, D

                  return (
                    <div
                      key={opt.id}
                      onClick={() => handleSelectOption(currentQuestion.id, currentQuestion.questionType, opt.id)}
                      style={{
                        padding: '1rem 1.25rem',
                        borderRadius: '12px',
                        background: isSelected ? 'rgba(217, 119, 6, 0.14)' : 'var(--bg-card)',
                        border: `1.5px solid ${isSelected ? 'var(--gold-primary)' : 'var(--border-subtle)'}`,
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '1rem',
                        transition: 'all 0.18s ease-in-out',
                        boxShadow: isSelected ? '0 0 15px rgba(217, 119, 6, 0.15)' : 'none',
                      }}
                    >
                      {/* Selection Box / Radio Indicator */}
                      <div style={{
                        width: '28px',
                        height: '28px',
                        borderRadius: currentQuestion.questionType === 'MULTIPLE_CHOICE' ? '6px' : '50%',
                        border: `2px solid ${isSelected ? 'var(--gold-primary)' : 'var(--border-subtle)'}`,
                        background: isSelected ? 'var(--gold-primary)' : 'transparent',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        color: isSelected ? '#070B14' : 'var(--text-secondary)',
                        fontWeight: 700,
                        fontSize: '0.8rem',
                        flexShrink: 0,
                        transition: 'all 0.15s ease',
                      }}>
                        {isSelected ? <Check size={16} strokeWidth={3} /> : letterBadge}
                      </div>

                      {/* Option Content Text */}
                      <div style={{
                        fontSize: '1rem',
                        color: isSelected ? 'var(--text-primary)' : 'var(--text-secondary)',
                        fontWeight: isSelected ? 600 : 400,
                        lineHeight: 1.4,
                      }}>
                        {opt.content}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Bottom Canvas Navigation Bar */}
              <div style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginTop: '1rem',
                paddingTop: '1rem',
                borderTop: '1px solid var(--border-subtle)',
              }}>
                <button
                  disabled={currentIndex === 0}
                  onClick={() => setCurrentIndex((prev) => Math.max(0, prev - 1))}
                  className="btn-secondary"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.4rem',
                    padding: '0.65rem 1.25rem',
                    opacity: currentIndex === 0 ? 0.4 : 1,
                    cursor: currentIndex === 0 ? 'not-allowed' : 'pointer',
                  }}
                >
                  <ChevronLeft size={16} />
                  <span>Previous</span>
                </button>

                <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                  Question {currentIndex + 1} of {questions.length}
                </div>

                {currentIndex < questions.length - 1 ? (
                  <button
                    onClick={() => setCurrentIndex((prev) => Math.min(questions.length - 1, prev + 1))}
                    className="btn-primary"
                    style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', padding: '0.65rem 1.25rem' }}
                  >
                    <span>Next</span>
                    <ChevronRight size={16} />
                  </button>
                ) : (
                  <button
                    onClick={() => setIsSubmitModalOpen(true)}
                    className="btn-primary"
                    style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', padding: '0.65rem 1.25rem' }}
                  >
                    <span>Review & Submit</span>
                    <Send size={15} />
                  </button>
                )}
              </div>

            </div>
          ) : (
            <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted)' }}>
              No question selected.
            </div>
          )}
        </main>

        {/* Right Sticky Question Palette (Navigation Grid) */}
        <aside style={{
          width: '320px',
          borderLeft: '1px solid var(--border-card)',
          background: 'rgba(10, 25, 46, 0.75)',
          backdropFilter: 'blur(16px)',
          padding: '1.5rem',
          display: 'flex',
          flexDirection: 'column',
          gap: '1.25rem',
          overflowY: 'auto',
        }}>
          <div>
            <h2 style={{ fontSize: '1.05rem', fontWeight: 800, marginBottom: '0.25rem' }}>
              Question Palette
            </h2>
            <p style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
              Click any question number to jump directly
            </p>
          </div>

          {/* Progress Counters Badge Grid */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.6rem' }}>
            <div style={{
              background: 'rgba(16, 185, 129, 0.1)',
              border: '1px solid rgba(16, 185, 129, 0.3)',
              borderRadius: '8px',
              padding: '0.6rem',
              display: 'flex',
              flexDirection: 'column',
            }}>
              <span style={{ fontSize: '1.2rem', fontWeight: 800, color: '#10B981' }}>{answeredCount}</span>
              <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)', textTransform: 'uppercase' }}>Answered</span>
            </div>

            <div style={{
              background: 'rgba(239, 68, 68, 0.1)',
              border: '1px solid rgba(239, 68, 68, 0.3)',
              borderRadius: '8px',
              padding: '0.6rem',
              display: 'flex',
              flexDirection: 'column',
            }}>
              <span style={{ fontSize: '1.2rem', fontWeight: 800, color: '#EF4444' }}>{unansweredCount}</span>
              <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)', textTransform: 'uppercase' }}>Unanswered</span>
            </div>
          </div>

          {flaggedCount > 0 && (
            <div style={{
              background: 'rgba(245, 158, 11, 0.1)',
              border: '1px solid rgba(245, 158, 11, 0.3)',
              borderRadius: '8px',
              padding: '0.4rem 0.6rem',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              fontSize: '0.75rem',
              color: '#FDE68A',
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                <Flag size={14} color="#F59E0B" />
                <span>Flagged for Review</span>
              </div>
              <strong>{flaggedCount}</strong>
            </div>
          )}

          {/* Palette Number Buttons Grid */}
          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(5, 1fr)',
            gap: '0.5rem',
            paddingTop: '0.5rem',
            borderTop: '1px solid var(--border-subtle)',
          }}>
            {questions.map((q, idx) => {
              const isCurrent = idx === currentIndex;
              const isFlagged = !!flaggedQuestions[q.id];
              const qAns = answers[q.id];
              
              let isAnswered = false;
              if (qAns) {
                if (q.questionType === 'SINGLE_CHOICE' || q.questionType === 'TRUE_FALSE') {
                  isAnswered = !!qAns.selectedOptionId;
                } else if (q.questionType === 'MULTIPLE_CHOICE') {
                  isAnswered = Array.isArray(qAns.selectedOptionIds) && qAns.selectedOptionIds.length > 0;
                }
              }

              let bg = 'rgba(15, 23, 42, 0.6)';
              let border = '1px solid var(--border-subtle)';
              let color = 'var(--text-secondary)';

              if (isAnswered) {
                bg = 'rgba(16, 185, 129, 0.25)';
                border = '1px solid #10B981';
                color = '#6EE7B7';
              }

              if (isCurrent) {
                border = '2px solid var(--gold-primary)';
                color = '#FDE68A';
              }

              return (
                <button
                  key={q.id}
                  onClick={() => setCurrentIndex(idx)}
                  style={{
                    height: '42px',
                    borderRadius: '8px',
                    background: bg,
                    border,
                    color,
                    fontWeight: 700,
                    fontSize: '0.85rem',
                    cursor: 'pointer',
                    position: 'relative',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    transition: 'all 0.15s ease',
                  }}
                >
                  {idx + 1}
                  {isFlagged && (
                    <div style={{
                      position: 'absolute',
                      top: '2px',
                      right: '2px',
                      width: '6px',
                      height: '6px',
                      borderRadius: '50%',
                      background: '#F59E0B',
                    }} />
                  )}
                </button>
              );
            })}
          </div>

          {/* Quick Legend */}
          <div style={{ marginTop: 'auto', paddingTop: '1rem', borderTop: '1px solid var(--border-subtle)', display: 'flex', flexDirection: 'column', gap: '0.4rem', fontSize: '0.75rem', color: 'var(--text-muted)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <div style={{ width: '12px', height: '12px', borderRadius: '3px', background: 'rgba(16, 185, 129, 0.3)', border: '1px solid #10B981' }} />
              <span>Answered</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <div style={{ width: '12px', height: '12px', borderRadius: '3px', background: 'rgba(15, 23, 42, 0.6)', border: '1px solid var(--border-subtle)' }} />
              <span>Unanswered</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <div style={{ width: '12px', height: '12px', borderRadius: '3px', border: '2px solid var(--gold-primary)' }} />
              <span>Current Question</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <div style={{ width: '6px', height: '6px', borderRadius: '50%', background: '#F59E0B' }} />
              <span>Flagged for Review</span>
            </div>
          </div>
        </aside>
      </div>

      {/* ===================================================================== */}
      {/* 8. REVIEW & FINAL SUBMIT CONFIRMATION MODAL */}
      {/* ===================================================================== */}
      {isSubmitModalOpen && (
        <div style={{
          position: 'fixed',
          inset: 0,
          background: 'rgba(0, 0, 0, 0.8)',
          backdropFilter: 'blur(8px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 100,
          padding: '1rem',
        }}>
          <div className="glass-panel" style={{
            maxWidth: '520px',
            width: '100%',
            padding: '2rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '1.25rem',
            animation: 'scaleIn 0.2s ease-out',
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h2 style={{ fontSize: '1.25rem', fontWeight: 800, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <Send size={20} color="var(--gold-primary)" />
                <span>Submit Examination</span>
              </h2>
              <button
                onClick={() => setIsSubmitModalOpen(false)}
                disabled={isSubmitting}
                style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}
              >
                <X size={18} />
              </button>
            </div>

            <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', lineHeight: 1.5 }}>
              Are you sure you want to finalize and submit your examination? Once submitted, your answers cannot be modified.
            </p>

            {/* Submission Status Summary Box */}
            <div style={{
              background: 'rgba(15, 23, 42, 0.7)',
              borderRadius: '10px',
              border: '1px solid var(--border-subtle)',
              padding: '1rem',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.6rem',
            }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem' }}>
                <span style={{ color: 'var(--text-muted)' }}>Total Questions:</span>
                <strong>{questions.length}</strong>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem' }}>
                <span style={{ color: '#10B981' }}>Answered:</span>
                <strong style={{ color: '#10B981' }}>{answeredCount}</strong>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem' }}>
                <span style={{ color: unansweredCount > 0 ? '#EF4444' : 'var(--text-muted)' }}>Unanswered:</span>
                <strong style={{ color: unansweredCount > 0 ? '#EF4444' : 'var(--text-muted)' }}>{unansweredCount}</strong>
              </div>
              {flaggedCount > 0 && (
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem' }}>
                  <span style={{ color: '#F59E0B' }}>Flagged for Review:</span>
                  <strong style={{ color: '#F59E0B' }}>{flaggedCount}</strong>
                </div>
              )}
            </div>

            {unansweredCount > 0 && (
              <div style={{
                background: 'rgba(239, 68, 68, 0.12)',
                border: '1px solid #EF4444',
                color: '#FCA5A5',
                padding: '0.75rem',
                borderRadius: '8px',
                fontSize: '0.85rem',
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
              }}>
                <AlertTriangle size={18} style={{ flexShrink: 0 }} />
                <span>You have <strong>{unansweredCount} unanswered</strong> question(s). Unanswered questions will receive 0 marks.</span>
              </div>
            )}

            {submitError && (
              <div style={{
                background: 'var(--danger-bg)',
                border: '1px solid var(--danger)',
                color: 'var(--danger-text)',
                padding: '0.75rem',
                borderRadius: '8px',
                fontSize: '0.85rem',
              }}>
                {submitError}
              </div>
            )}

            <div style={{ display: 'flex', gap: '0.75rem', marginTop: '0.5rem' }}>
              <button
                disabled={isSubmitting}
                onClick={() => setIsSubmitModalOpen(false)}
                className="btn-secondary"
                style={{ flex: 1, padding: '0.65rem' }}
              >
                Return to Exam
              </button>
              <button
                disabled={isSubmitting}
                onClick={handleFinalSubmit}
                className="btn-primary"
                style={{ flex: 1, padding: '0.65rem', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem' }}
              >
                {isSubmitting ? (
                  <>
                    <Loader2 size={16} className="animate-spin" />
                    <span>Finalizing...</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 size={16} />
                    <span>Confirm & Submit</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
