'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/context/auth-context';
import { apiFetch } from '@/lib/api-client';
import {
  Laptop,
  BookOpen,
  Clock,
  Award,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  Play,
  ArrowRight,
  Shield,
  Search,
  Filter,
  Loader2,
  Calendar,
  Sparkles,
  HelpCircle,
  FileText,
  Lock,
  Inbox,
  Settings,
} from 'lucide-react';

export interface PublishedExamItem {
  id: string;
  title: string;
  instructions: string | null;
  status: 'DRAFT' | 'PUBLISHED' | 'CLOSED';
  durationMinutes: number;
  totalMarks: number;
  passMarks: number | null;
  startDateTime: string;
  endDateTime: string;
  randomizeQuestions: boolean;
  randomizeOptions: boolean;
  allowReview: boolean;
  showScoreImmediate: boolean;
  subject?: {
    id: string;
    name: string;
    code: string;
  };
  _count?: {
    questions: number;
  };
}

export default function CBTHubPage() {
  const router = useRouter();
  const { user, activeWorkspace, isAuthenticated, isLoading: authLoading } = useAuth();

  const [exams, setExams] = useState<PublishedExamItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');

  // Selected exam for starting confirmation modal
  const [selectedExam, setSelectedExam] = useState<PublishedExamItem | null>(null);
  const [startingAttempt, setStartingAttempt] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);

  const currentSchoolId = useMemo(() => {
    return activeWorkspace?.schoolId || user?.schoolId || null;
  }, [activeWorkspace, user]);

  const userRoles = useMemo(() => {
    return (user?.roles || []).map((r: any) => (typeof r === 'string' ? r : r.code || r.role?.code));
  }, [user]);

  const isStaff = useMemo(() => {
    return (
      user?.platformRole === 'SUPER_ADMIN' ||
      userRoles.includes('SUPER_ADMIN') ||
      userRoles.includes('TENANT_ADMIN') ||
      userRoles.includes('SCHOOL_ADMIN') ||
      userRoles.includes('TEACHER') ||
      userRoles.includes('HOD')
    );
  }, [user, userRoles]);

  const isAdmin = useMemo(() => {
    return (
      user?.platformRole === 'SUPER_ADMIN' ||
      userRoles.includes('SUPER_ADMIN') ||
      userRoles.includes('TENANT_ADMIN') ||
      userRoles.includes('SCHOOL_ADMIN')
    );
  }, [user, userRoles]);

  const fetchPublishedExams = useCallback(async () => {
    if (!currentSchoolId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<PublishedExamItem[]>(
        `api/v1/cbt/exams?schoolId=${currentSchoolId}&status=PUBLISHED`
      );
      if (res.data) {
        setExams(res.data);
      }
    } catch (err: any) {
      setError(err?.message || 'Failed to load available examinations');
    } finally {
      setLoading(false);
    }
  }, [currentSchoolId]);

  useEffect(() => {
    if (!authLoading && isAuthenticated && currentSchoolId) {
      fetchPublishedExams();
    }
  }, [authLoading, isAuthenticated, currentSchoolId, fetchPublishedExams]);

  const handleStartExam = async (exam: PublishedExamItem) => {
    if (!currentSchoolId) return;
    setStartingAttempt(true);
    setStartError(null);

    try {
      const res = await apiFetch<any>('api/v1/cbt/student/attempts/start', {
        method: 'POST',
        body: JSON.stringify({
          schoolId: currentSchoolId,
          examId: exam.id,
        }),
      });

      if (res.success && res.data?.attemptId) {
        // Direct navigation to authorized candidate examination runner
        router.push(`/cbt/runner/${res.data.attemptId}`);
      } else {
        setStartError(res.message || 'Unable to start examination attempt.');
      }
    } catch (err: any) {
      console.error('Failed to start exam:', err);
      const msg = err.response?.message || err.message || 'Failed to start examination attempt.';
      setStartError(msg);
    } finally {
      setStartingAttempt(false);
    }
  };

  const filteredExams = useMemo(() => {
    return exams.filter((e) => {
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase();
      const matchTitle = e.title.toLowerCase().includes(q);
      const matchSubject = e.subject?.name?.toLowerCase().includes(q) || false;
      return matchTitle || matchSubject;
    });
  }, [exams, searchQuery]);

  useEffect(() => {
    if (!authLoading && (!isAuthenticated || !user)) {
      router.push('/login');
    }
  }, [authLoading, isAuthenticated, user, router]);

  if (authLoading || !isAuthenticated || !user) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <Loader2 className="animate-spin" size={32} color="#D2AD36" />
      </div>
    );
  }

  return (
    <main style={{ minHeight: '100vh', padding: '1.75rem', maxWidth: '1300px', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '1.75rem' }}>
      
      {/* Page Header */}
      <header style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: '1.25rem',
        borderBottom: '1px solid var(--border-subtle)',
        paddingBottom: '1.5rem',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
          <div style={{
            width: '48px',
            height: '48px',
            borderRadius: '12px',
            background: 'rgba(217, 119, 6, 0.18)',
            border: '1px solid var(--gold-primary)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: '#FDE68A',
          }}>
            <Laptop size={26} />
          </div>
          <div>
            <h1 style={{ fontSize: '1.65rem', fontWeight: 800, display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
              Computer-Based Testing (CBT) <span className="gold-gradient-text">Center</span>
            </h1>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
              High-integrity objective testing engine with live countdown, safe autosave, and verified auto-grading
            </p>
          </div>
        </div>

        {/* Staff Quick Action to Teacher Exam Studio */}
        {isStaff && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
            {isAdmin && (
              <>
                <button
                  id="open-approval-queue-btn"
                  data-testid="nav-approval-queue-btn"
                  onClick={() => router.push('/dashboard/cbt/approvals')}
                  className="btn-secondary"
                  style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', padding: '0.65rem 1rem', fontSize: '0.85rem' }}
                >
                  <Inbox size={15} color="#D2AD36" />
                  <span>Approval Queue</span>
                </button>
                <button
                  id="open-policy-settings-btn"
                  data-testid="nav-policy-settings-btn"
                  onClick={() => router.push('/dashboard/cbt/settings')}
                  className="btn-secondary"
                  style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', padding: '0.65rem 1rem', fontSize: '0.85rem' }}
                >
                  <Settings size={15} color="#D2AD36" />
                  <span>Policy Settings</span>
                </button>
              </>
            )}
            <button
              id="open-exam-studio-btn"
              onClick={() => router.push('/dashboard/cbt/exams')}
              className="btn-primary"
              style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '0.65rem 1.25rem' }}
            >
              <BookOpen size={16} />
              <span>Teacher Exam Studio</span>
              <ArrowRight size={16} />
            </button>
          </div>
        )}
      </header>

      {/* Staff Promotion Card if user is staff */}
      {isStaff && (
        <section className="glass-panel" style={{
          padding: '1.25rem 1.75rem',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '1rem',
          background: 'linear-gradient(135deg, rgba(210, 173, 54, 0.12) 0%, rgba(3, 151, 113, 0.12) 100%)',
          border: '1px solid rgba(210, 173, 54, 0.35)',
        }}>
          <div>
            <h3 style={{ fontSize: '1.05rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <Shield size={18} color="#D2AD36" />
              <span>Exam Authoring & Studio Administration</span>
            </h3>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', marginTop: '0.2rem' }}>
              Create draft tests, author Single Choice, Multiple Choice, and True/False questions, balance points, and lock answer keys.
            </p>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
            {isAdmin && (
              <>
                <button
                  onClick={() => router.push('/dashboard/cbt/approvals')}
                  className="btn-secondary"
                  style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', padding: '0.5rem 0.9rem', fontSize: '0.85rem' }}
                >
                  <Inbox size={14} />
                  <span>Approvals</span>
                </button>
                <button
                  onClick={() => router.push('/dashboard/cbt/settings')}
                  className="btn-secondary"
                  style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', padding: '0.5rem 0.9rem', fontSize: '0.85rem' }}
                >
                  <Settings size={14} />
                  <span>Policy</span>
                </button>
              </>
            )}
            <button
              onClick={() => router.push('/dashboard/cbt/exams')}
              className="btn-secondary"
              style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', padding: '0.5rem 1rem', fontSize: '0.85rem' }}
            >
              <span>Manage Examinations</span>
              <ArrowRight size={14} />
            </button>
          </div>
        </section>
      )}

      {/* Available Examinations Section */}
      <section style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
          <div>
            <h2 style={{ fontSize: '1.25rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <Award size={20} color="#D2AD36" />
              <span>Available Examinations</span>
              <span style={{ fontSize: '0.75rem', padding: '2px 8px', borderRadius: '12px', background: 'rgba(3, 151, 113, 0.2)', color: '#34D399', marginLeft: '0.35rem' }}>
                {filteredExams.length} Active
              </span>
            </h2>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
              Select a published examination below to begin or resume your test attempt
            </p>
          </div>

          {/* Search Box */}
          <div style={{ position: 'relative', width: '280px' }}>
            <Search size={16} color="var(--text-muted)" style={{ position: 'absolute', left: '0.75rem', top: '50%', transform: 'translateY(-50%)' }} />
            <input
              type="text"
              placeholder="Search active exams..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="form-control"
              style={{ width: '100%', paddingLeft: '2.25rem', fontSize: '0.85rem' }}
            />
          </div>
        </div>

        {/* Error Feedback */}
        {error && (
          <div style={{
            background: 'var(--danger-bg)',
            border: '1px solid var(--danger)',
            color: 'var(--danger-text)',
            padding: '0.75rem 1.25rem',
            borderRadius: '10px',
            display: 'flex',
            alignItems: 'center',
            gap: '0.6rem',
            fontSize: '0.9rem',
          }}>
            <AlertCircle size={18} />
            <span>{error}</span>
          </div>
        )}

        {/* Examinations Cards Grid */}
        {loading ? (
          <div style={{ padding: '4rem', textAlign: 'center', color: 'var(--text-secondary)' }}>
            <Loader2 className="animate-spin" size={32} style={{ margin: '0 auto 0.75rem', color: '#D2AD36' }} />
            <p style={{ fontSize: '0.9rem' }}>Loading active examinations...</p>
          </div>
        ) : filteredExams.length === 0 ? (
          <div className="glass-panel" style={{ padding: '3.5rem 1.5rem', textAlign: 'center', color: 'var(--text-muted)', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.75rem' }}>
            <HelpCircle size={44} color="#D2AD36" style={{ opacity: 0.5 }} />
            <h3 style={{ fontSize: '1.15rem', fontWeight: 700, color: 'var(--text-primary)' }}>No Published Examinations Available</h3>
            <p style={{ maxWidth: '440px', fontSize: '0.85rem' }}>
              There are currently no published examinations open for testing. Once staff publish and schedule a CBT exam, it will appear here.
            </p>
          </div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(360px, 1fr))', gap: '1.25rem' }}>
            {filteredExams.map((exam) => {
              const startDate = new Date(exam.startDateTime);
              const endDate = new Date(exam.endDateTime);
              const now = new Date();
              const isNotYetOpen = now < startDate;
              const isExpired = now > endDate;

              return (
                <div
                  key={exam.id}
                  className="glass-panel"
                  style={{
                    padding: '1.5rem',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    gap: '1.25rem',
                    borderRadius: '14px',
                    border: '1px solid var(--border-card)',
                    background: 'rgba(10, 25, 46, 0.7)',
                    transition: 'all 0.2s ease',
                  }}
                >
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.5rem' }}>
                      <span style={{
                        fontSize: '0.7rem',
                        fontWeight: 700,
                        padding: '3px 8px',
                        borderRadius: '4px',
                        background: 'rgba(3, 151, 113, 0.2)',
                        color: '#34D399',
                        textTransform: 'uppercase',
                        letterSpacing: '0.05em',
                      }}>
                        {exam.status}
                      </span>
                      {exam.subject && (
                        <span style={{ fontSize: '0.75rem', color: '#D2AD36', fontWeight: 600 }}>
                          {exam.subject.name}
                        </span>
                      )}
                    </div>

                    <h3 style={{ fontSize: '1.15rem', fontWeight: 700, color: 'var(--text-primary)', lineHeight: 1.35 }}>
                      {exam.title}
                    </h3>

                    {exam.instructions && (
                      <p style={{
                        color: 'var(--text-secondary)',
                        fontSize: '0.85rem',
                        display: '-webkit-box',
                        WebkitLineClamp: 2,
                        WebkitBoxOrient: 'vertical',
                        overflow: 'hidden',
                        lineHeight: 1.4,
                      }}>
                        {exam.instructions}
                      </p>
                    )}

                    {/* Metadata Grid */}
                    <div style={{
                      display: 'grid',
                      gridTemplateColumns: '1fr 1fr',
                      gap: '0.6rem',
                      background: 'rgba(15, 23, 42, 0.6)',
                      padding: '0.75rem 1rem',
                      borderRadius: '10px',
                      fontSize: '0.8rem',
                    }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', color: 'var(--text-secondary)' }}>
                        <Clock size={14} color="#D2AD36" />
                        <span><strong>{exam.durationMinutes}</strong> Mins</span>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', color: 'var(--text-secondary)' }}>
                        <Award size={14} color="#D2AD36" />
                        <span><strong>{Number(exam.totalMarks)}</strong> Marks</span>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', color: 'var(--text-secondary)' }}>
                        <FileText size={14} color="#039771" />
                        <span>Pass: <strong>{exam.passMarks !== null ? Number(exam.passMarks) : '50%'}</strong></span>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', color: 'var(--text-secondary)' }}>
                        <Calendar size={14} color="#039771" />
                        <span>Until {endDate.toLocaleDateString()}</span>
                      </div>
                    </div>
                  </div>

                  {/* Start Exam Button */}
                  <div>
                    {isNotYetOpen ? (
                      <button
                        disabled
                        className="btn-secondary"
                        style={{ width: '100%', padding: '0.65rem', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.4rem', opacity: 0.6, cursor: 'not-allowed' }}
                      >
                        <Lock size={15} />
                        <span>Opens {startDate.toLocaleDateString()} {startDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                      </button>
                    ) : isExpired ? (
                      <button
                        disabled
                        className="btn-secondary"
                        style={{ width: '100%', padding: '0.65rem', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.4rem', opacity: 0.6, cursor: 'not-allowed', color: 'var(--danger-text)' }}
                      >
                        <AlertCircle size={15} />
                        <span>Examination Window Ended</span>
                      </button>
                    ) : (
                      <button
                        id={`start-exam-btn-${exam.id}`}
                        onClick={() => setSelectedExam(exam)}
                        className="btn-primary"
                        style={{ width: '100%', padding: '0.7rem', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem' }}
                      >
                        <Play size={15} />
                        <span>Start Examination</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* START EXAMINATION CONFIRMATION MODAL */}
      {selectedExam && (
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
            maxWidth: '540px',
            width: '100%',
            padding: '2rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '1.25rem',
            animation: 'scaleIn 0.2s ease-out',
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
              <div style={{
                width: '44px',
                height: '44px',
                borderRadius: '10px',
                background: 'rgba(210, 173, 54, 0.2)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#D2AD36',
              }}>
                <Shield size={22} />
              </div>
              <div>
                <h2 style={{ fontSize: '1.25rem', fontWeight: 800 }}>Begin Examination</h2>
                <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
                  {selectedExam.title}
                </p>
              </div>
            </div>

            <div style={{
              background: 'rgba(15, 23, 42, 0.7)',
              borderRadius: '10px',
              border: '1px solid var(--border-subtle)',
              padding: '1rem',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.5rem',
              fontSize: '0.85rem',
              color: 'var(--text-secondary)',
            }}>
              <div>&bull; Duration: <strong>{selectedExam.durationMinutes} Minutes</strong> (server-authoritative timer).</div>
              <div>&bull; Total Marks: <strong>{Number(selectedExam.totalMarks)} Marks</strong>.</div>
              <div>&bull; <strong>Continuous Autosave:</strong> Your answer selections are saved immediately with version-aware concurrency.</div>
              <div>&bull; <strong>Strict Deadline:</strong> The exam will automatically finalize when the allocated duration expires.</div>
            </div>

            {startError && (
              <div style={{
                background: 'var(--danger-bg)',
                border: '1px solid var(--danger)',
                color: 'var(--danger-text)',
                padding: '0.75rem',
                borderRadius: '8px',
                fontSize: '0.85rem',
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
              }}>
                <AlertCircle size={16} />
                <span>{startError}</span>
              </div>
            )}

            <div style={{ display: 'flex', gap: '0.75rem', marginTop: '0.5rem' }}>
              <button
                disabled={startingAttempt}
                onClick={() => {
                  setSelectedExam(null);
                  setStartError(null);
                }}
                className="btn-secondary"
                style={{ flex: 1, padding: '0.65rem' }}
              >
                Cancel
              </button>
              <button
                id="confirm-start-exam-btn"
                disabled={startingAttempt}
                onClick={() => handleStartExam(selectedExam)}
                className="btn-primary"
                style={{ flex: 1, padding: '0.65rem', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem' }}
              >
                {startingAttempt ? (
                  <>
                    <Loader2 size={16} className="animate-spin" />
                    <span>Initializing Attempt...</span>
                  </>
                ) : (
                  <>
                    <Play size={16} />
                    <span>I Agree & Begin</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

    </main>
  );
}
