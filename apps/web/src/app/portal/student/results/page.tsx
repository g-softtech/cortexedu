'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { usePortal } from '@/context/portal-context';
import { apiFetch } from '@/lib/api-client';
import {
  StudentPortalDisabledBanner,
  SectionDisabledBanner,
} from '@/components/portal/portal-policy-banner';
import {
  FileSpreadsheet,
  Award,
  CheckCircle2,
  RefreshCw,
  TrendingUp,
  ShieldCheck,
  MessageSquare,
  Lock,
} from 'lucide-react';

interface SubjectResultItem {
  id: string;
  subject: { id: string; name: string; code: string };
  academicYear: { id: string; name: string };
  term: { id: string; name: string };
  totalScore: number | null;
  letterGrade: string;
  remark?: string | null;
  classRank?: number | null;
  armRank?: number | null;
}

interface ReportCardCommentItem {
  id: string;
  term: { id: string; name: string };
  academicYear: { id: string; name: string };
  commentText: string;
  academicSummary?: string | null;
  recommendation?: string | null;
}

interface StudentResultsResponse {
  studentId: string;
  results: SubjectResultItem[];
  comments: ReportCardCommentItem[];
}

export default function StudentResultsPage() {
  const { activeContext } = usePortal();

  const [resultsData, setResultsData] = useState<StudentResultsResponse | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const portalConfig = activeContext?.portalConfig;
  const isStudentPortalEnabled = portalConfig?.isStudentPortalEnabled ?? false;
  const allowResults = portalConfig?.allowStudentReportCardView ?? false;

  const fetchResults = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await apiFetch<StudentResultsResponse>('api/v1/portal/student/results');
      if (res.success && res.data) {
        setResultsData(res.data);
      } else {
        setError(res.message || 'Failed to retrieve academic results');
      }
    } catch (err: any) {
      setError(err.message || 'Error connecting to results service');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isStudentPortalEnabled && allowResults) {
      fetchResults();
    } else {
      setIsLoading(false);
    }
  }, [isStudentPortalEnabled, allowResults, fetchResults]);

  if (!isStudentPortalEnabled && !isLoading) {
    return <StudentPortalDisabledBanner schoolName={activeContext?.activeSchool?.name} />;
  }

  if (!allowResults && !isLoading) {
    return (
      <div className="student-results-view">
        <div className="portal-page-header">
          <div className="portal-page-title-group">
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.25rem' }}>
              <Link href="/portal/student" className="text-secondary" style={{ textDecoration: 'none', fontSize: '0.85rem' }}>
                &larr; Overview
              </Link>
            </div>
            <h1>My Academic Report Cards</h1>
          </div>
        </div>

        <SectionDisabledBanner
          sectionName="Report Cards & Academic Results"
          title="Report Card View Restricted by School Administration"
          description="Your school has restricted student self-service access to report cards. Authorized parents and guardians can view official published report cards via their Guardian Portal account."
          icon={<Lock size={32} className="text-amber" />}
        />
      </div>
    );
  }

  const results = resultsData?.results || [];
  const comments = resultsData?.comments || [];

  const averageScore = results.length > 0
    ? Math.round((results.reduce((acc, r) => acc + (r.totalScore || 0), 0) / results.length) * 10) / 10
    : null;

  return (
    <div className="student-results-view">
      <div className="portal-page-header">
        <div className="portal-page-title-group">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.25rem' }}>
            <Link href="/portal/student" className="text-secondary" style={{ textDecoration: 'none', fontSize: '0.85rem' }}>
              &larr; Overview
            </Link>
          </div>
          <h1>My Published Academic Results</h1>
          <p>Official course evaluations, letter grades, and academic endorsements</p>
        </div>

        <button
          onClick={fetchResults}
          disabled={isLoading}
          className="btn-secondary"
          style={{ width: 'auto', padding: '0.5rem 1rem' }}
        >
          <RefreshCw size={15} className={isLoading ? 'animate-spin' : ''} />
          <span>Refresh</span>
        </button>
      </div>

      {/* Metrics */}
      <section className="metrics-grid" aria-label="Academic Performance Metrics">
        <div className="metric-card gold glass-panel">
          <div className="metric-card-header">
            <span className="metric-label">Published Subjects</span>
            <div className="metric-icon-box">
              <FileSpreadsheet size={18} className="text-gold" />
            </div>
          </div>
          <div className="metric-card-body">
            <div className="metric-value">{results.length}</div>
            <div className="metric-subtext">
              <span>Completed evaluations</span>
            </div>
          </div>
        </div>

        <div className="metric-card teal glass-panel">
          <div className="metric-card-header">
            <span className="metric-label">Average Score</span>
            <div className="metric-icon-box">
              <TrendingUp size={18} className="text-teal" />
            </div>
          </div>
          <div className="metric-card-body">
            <div className="metric-value">
              {averageScore !== null ? `${averageScore}%` : 'N/A'}
            </div>
            <div className="metric-subtext">
              <span>Overall published term score</span>
            </div>
          </div>
        </div>

        <div className="metric-card emerald glass-panel">
          <div className="metric-card-header">
            <span className="metric-label">Teacher Endorsements</span>
            <div className="metric-icon-box">
              <MessageSquare size={18} className="text-emerald" />
            </div>
          </div>
          <div className="metric-card-body">
            <div className="metric-value">{comments.length}</div>
            <div className="metric-subtext">
              <span>Official approved remarks</span>
            </div>
          </div>
        </div>
      </section>

      {/* Policy Banner */}
      <div style={{
        padding: '0.85rem 1.25rem',
        borderRadius: '10px',
        background: 'rgba(217, 119, 6, 0.1)',
        border: '1px solid rgba(245, 158, 11, 0.25)',
        display: 'flex',
        alignItems: 'center',
        gap: '0.75rem',
        marginBottom: '1.5rem',
        fontSize: '0.85rem',
      }}>
        <ShieldCheck size={18} className="text-gold" />
        <span>
          <strong>Academic Governance Policy:</strong> Grades and remarks displayed here have undergone official moderation and are formally published by school administration.
        </span>
      </div>

      {/* Table */}
      <section className="glass-panel" style={{ padding: '1.5rem', marginBottom: '2rem' }}>
        <h3 style={{ fontSize: '1.15rem', fontWeight: 700, marginBottom: '1.25rem' }}>
          Course Evaluation Scores ({results.length})
        </h3>

        {results.length > 0 ? (
          <div className="portal-table-container">
            <table className="portal-table">
              <thead>
                <tr>
                  <th>Subject</th>
                  <th>Session / Term</th>
                  <th>Score</th>
                  <th>Grade</th>
                  <th>Remark</th>
                  <th>Arm Rank</th>
                  <th>Class Rank</th>
                </tr>
              </thead>
              <tbody>
                {results.map((res) => (
                  <tr key={res.id}>
                    <td style={{ fontWeight: 700 }}>{res.subject.name}</td>
                    <td style={{ color: 'var(--text-secondary)' }}>
                      {res.academicYear.name} • {res.term.name}
                    </td>
                    <td style={{ fontWeight: 700, fontSize: '0.95rem' }}>
                      {res.totalScore !== null ? `${res.totalScore}%` : 'Pending'}
                    </td>
                    <td>
                      <span className="status-pill warning" style={{ fontWeight: 800 }}>
                        {res.letterGrade}
                      </span>
                    </td>
                    <td style={{ color: 'var(--text-secondary)' }}>{res.remark || 'Satisfactory'}</td>
                    <td>{res.armRank ? `#${res.armRank}` : '—'}</td>
                    <td>{res.classRank ? `#${res.classRank}` : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div style={{ textAlign: 'center', padding: '3rem 1rem', color: 'var(--text-secondary)' }}>
            <FileSpreadsheet size={36} className="text-muted" style={{ margin: '0 auto 0.75rem auto' }} />
            <p style={{ fontWeight: 600 }}>No published results available</p>
          </div>
        )}
      </section>

      {/* Teacher Comments */}
      {comments.length > 0 && (
        <section className="glass-panel" style={{ padding: '1.5rem' }}>
          <h3 style={{ fontSize: '1.15rem', fontWeight: 700, marginBottom: '1.25rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <MessageSquare size={18} className="text-teal" />
            <span>Approved Teacher Remarks</span>
          </h3>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
            {comments.map((comment) => (
              <div
                key={comment.id}
                style={{
                  padding: '1.25rem',
                  borderRadius: '10px',
                  background: 'rgba(255, 255, 255, 0.02)',
                  border: '1px solid var(--border-subtle)',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.75rem' }}>
                  <span style={{ fontWeight: 700, color: 'var(--teal-accent)' }}>
                    {comment.academicYear.name} • {comment.term.name}
                  </span>
                  <span className="status-pill success" style={{ fontSize: '0.7rem' }}>
                    <CheckCircle2 size={12} /> Approved
                  </span>
                </div>
                <p style={{ fontSize: '0.925rem', lineHeight: 1.6, marginBottom: '0.5rem' }}>
                  &ldquo;{comment.commentText}&rdquo;
                </p>
                {comment.recommendation && (
                  <p style={{ fontSize: '0.85rem', color: 'var(--gold-glow)' }}>
                    <strong>Recommendation:</strong> {comment.recommendation}
                  </p>
                )}
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
