'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { usePortal } from '@/context/portal-context';
import { apiFetch } from '@/lib/api-client';
import { StudentPortalDisabledBanner } from '@/components/portal/portal-policy-banner';
import {
  Laptop,
  BookOpen,
  CheckCircle2,
  XCircle,
  Clock,
  Award,
  RefreshCw,
  ExternalLink,
  ShieldCheck,
  Info,
} from 'lucide-react';

interface SubjectOffering {
  id: string;
  name: string;
  code: string;
  category: string;
  isElective: boolean;
}

interface CBTAttemptItem {
  id: string;
  examTitle: string;
  status: string;
  score: number | null;
  percentage: number | null;
  isPassed?: boolean | null;
  startedAt: string;
  submittedAt?: string | null;
}

interface StudentLearningResponse {
  studentId: string;
  enrollment?: {
    class: { id: string; name: string };
    classArm?: { id: string; name: string } | null;
    academicYear: { id: string; name: string };
  } | null;
  subjects: SubjectOffering[];
  cbtAttempts: CBTAttemptItem[];
}

export default function StudentLearningPage() {
  const { activeContext } = usePortal();

  const [learningData, setLearningData] = useState<StudentLearningResponse | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const portalConfig = activeContext?.portalConfig;
  const isStudentPortalEnabled = portalConfig?.isStudentPortalEnabled ?? false;

  const fetchLearning = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await apiFetch<StudentLearningResponse>('api/v1/portal/student/learning');
      if (res.success && res.data) {
        setLearningData(res.data);
      } else {
        setError(res.message || 'Failed to retrieve learning curriculum');
      }
    } catch (err: any) {
      setError(err.message || 'Error connecting to learning service');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isStudentPortalEnabled) {
      fetchLearning();
    } else {
      setIsLoading(false);
    }
  }, [isStudentPortalEnabled, fetchLearning]);

  if (!isStudentPortalEnabled && !isLoading) {
    return <StudentPortalDisabledBanner schoolName={activeContext?.activeSchool?.name} />;
  }

  const subjects = learningData?.subjects || [];
  const cbtAttempts = learningData?.cbtAttempts || [];

  return (
    <div className="student-learning-view">
      <div className="portal-page-header">
        <div className="portal-page-title-group">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.25rem' }}>
            <Link href="/portal/student" className="text-secondary" style={{ textDecoration: 'none', fontSize: '0.85rem' }}>
              &larr; Overview
            </Link>
          </div>
          <h1>Curriculum Subjects & CBT Assessments</h1>
          <p>Enrolled course offerings and Computer-Based Testing evaluation records</p>
        </div>

        <button
          onClick={fetchLearning}
          disabled={isLoading}
          className="btn-secondary"
          style={{ width: 'auto', padding: '0.5rem 1rem' }}
        >
          <RefreshCw size={15} className={isLoading ? 'animate-spin' : ''} />
          <span>Refresh</span>
        </button>
      </div>

      {/* Metrics */}
      <section className="metrics-grid" aria-label="Learning Metrics">
        <div className="metric-card teal glass-panel">
          <div className="metric-card-header">
            <span className="metric-label">Enrolled Subjects</span>
            <div className="metric-icon-box">
              <BookOpen size={18} className="text-teal" />
            </div>
          </div>
          <div className="metric-card-body">
            <div className="metric-value">{subjects.length}</div>
            <div className="metric-subtext">
              <span>Active course offerings</span>
            </div>
          </div>
        </div>

        <div className="metric-card gold glass-panel">
          <div className="metric-card-header">
            <span className="metric-label">CBT Tests Completed</span>
            <div className="metric-icon-box">
              <Laptop size={18} className="text-gold" />
            </div>
          </div>
          <div className="metric-card-body">
            <div className="metric-value">{cbtAttempts.length}</div>
            <div className="metric-subtext">
              <span>Evaluation sessions</span>
            </div>
          </div>
        </div>

        <div className="metric-card emerald glass-panel">
          <div className="metric-card-header">
            <span className="metric-label">CBT Exam Center</span>
            <div className="metric-icon-box">
              <ShieldCheck size={18} className="text-emerald" />
            </div>
          </div>
          <div className="metric-card-body">
            <div className="metric-value" style={{ fontSize: '1.4rem' }}>
              Runner Secure
            </div>
            <div className="metric-subtext">
              <span>Isolated testing environment</span>
            </div>
          </div>
        </div>
      </section>

      {/* CBT Runner Architecture Notice */}
      <div style={{
        padding: '1rem 1.25rem',
        borderRadius: '10px',
        background: 'rgba(20, 184, 166, 0.08)',
        border: '1px solid rgba(20, 184, 166, 0.25)',
        display: 'flex',
        alignItems: 'center',
        gap: '0.75rem',
        marginBottom: '2rem',
        fontSize: '0.85rem',
        lineHeight: 1.5,
      }}>
        <Info size={20} className="text-teal" style={{ flexShrink: 0 }} />
        <div>
          <strong>CBT Examination Architecture Note:</strong> Real-time examination sessions, countdown timers, and question banks operate under the dedicated, anti-tamper CBT Examination Runner. This portal presents official completed scores and historical performance breakdowns.
        </div>
      </div>

      {/* Enrolled Subjects List */}
      <section className="glass-panel" style={{ padding: '1.5rem', marginBottom: '2rem' }}>
        <h3 style={{ fontSize: '1.15rem', fontWeight: 700, marginBottom: '1.25rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <BookOpen size={18} className="text-teal" />
          <span>My Enrolled Class Curriculum ({subjects.length})</span>
        </h3>

        {subjects.length > 0 ? (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '1rem' }}>
            {subjects.map((subj) => (
              <div
                key={subj.id}
                style={{
                  padding: '1rem',
                  borderRadius: '10px',
                  background: 'rgba(255, 255, 255, 0.03)',
                  border: '1px solid var(--border-subtle)',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                }}
              >
                <div>
                  <h4 style={{ fontSize: '0.95rem', fontWeight: 700 }}>{subj.name}</h4>
                  <p style={{ color: 'var(--text-secondary)', fontSize: '0.775rem' }}>Code: {subj.code}</p>
                </div>
                <span className={`status-pill ${subj.isElective ? 'warning' : 'neutral'}`}>
                  {subj.isElective ? 'Elective' : 'Core'}
                </span>
              </div>
            ))}
          </div>
        ) : (
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
            No enrolled subjects configured for this class.
          </p>
        )}
      </section>

      {/* CBT Assessments History */}
      <section className="glass-panel" style={{ padding: '1.5rem' }}>
        <h3 style={{ fontSize: '1.15rem', fontWeight: 700, marginBottom: '1.25rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <Laptop size={18} className="text-gold" />
          <span>CBT Assessment Attempts & Test Scores ({cbtAttempts.length})</span>
        </h3>

        {cbtAttempts.length > 0 ? (
          <div className="portal-table-container">
            <table className="portal-table">
              <thead>
                <tr>
                  <th>Exam Title</th>
                  <th>Status</th>
                  <th>Score</th>
                  <th>Percentage</th>
                  <th>Evaluation</th>
                  <th>Attempt Date</th>
                </tr>
              </thead>
              <tbody>
                {cbtAttempts.map((attempt) => (
                  <tr key={attempt.id}>
                    <td style={{ fontWeight: 700 }}>{attempt.examTitle}</td>
                    <td>
                      <span className={`status-pill ${attempt.status === 'COMPLETED' || attempt.status === 'SUBMITTED' ? 'success' : 'warning'}`}>
                        {attempt.status}
                      </span>
                    </td>
                    <td style={{ fontWeight: 700 }}>
                      {attempt.score !== null ? attempt.score : '—'}
                    </td>
                    <td style={{ fontWeight: 700, color: 'var(--gold-glow)' }}>
                      {attempt.percentage !== null ? `${attempt.percentage}%` : '—'}
                    </td>
                    <td>
                      {attempt.isPassed !== null && attempt.isPassed !== undefined ? (
                        attempt.isPassed ? (
                          <span className="status-pill success">
                            <CheckCircle2 size={12} /> Passed
                          </span>
                        ) : (
                          <span className="status-pill danger">
                            <XCircle size={12} /> Not Passed
                          </span>
                        )
                      ) : (
                        <span className="status-pill neutral">Recorded</span>
                      )}
                    </td>
                    <td style={{ color: 'var(--text-secondary)' }}>
                      {new Date(attempt.startedAt).toLocaleDateString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div style={{ textAlign: 'center', padding: '3rem 1rem', color: 'var(--text-secondary)' }}>
            <Laptop size={36} className="text-muted" style={{ margin: '0 auto 0.75rem auto' }} />
            <p style={{ fontWeight: 600 }}>No CBT assessments attempted yet</p>
            <p style={{ fontSize: '0.825rem', marginTop: '0.25rem' }}>
              Completed online examination scores will automatically sync to your portal records.
            </p>
          </div>
        )}
      </section>
    </div>
  );
}
