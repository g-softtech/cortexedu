'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { usePortal } from '@/context/portal-context';
import { apiFetch } from '@/lib/api-client';
import {
  FileSpreadsheet,
  Award,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  GraduationCap,
  Sparkles,
  MessageSquare,
  TrendingUp,
  ShieldCheck,
  Calendar,
} from 'lucide-react';

interface SubjectResultItem {
  id: string;
  subject: { id: string; name: string; code: string };
  academicYear: { id: string; name: string; code: string };
  term: { id: string; name: string; code: string };
  totalScore: number | null;
  letterGrade: string;
  remark?: string | null;
  classRank?: number | null;
  armRank?: number | null;
  status: string;
}

interface ReportCardCommentItem {
  id: string;
  term: { id: string; name: string };
  academicYear: { id: string; name: string };
  commentText: string;
  academicSummary?: string | null;
  strengthsNarrative?: string | null;
  areasForGrowth?: string | null;
  recommendation?: string | null;
  approvedAt?: string | null;
}

interface WardResultsResponse {
  studentId: string;
  publishedResultsCount: number;
  results: SubjectResultItem[];
  comments: ReportCardCommentItem[];
  attendanceSnapshot?: {
    daysPresent: number;
    daysAbsent: number;
    daysLate: number;
    daysExcused: number;
    attendancePercentage: number | null;
    publishedAt: string;
  } | null;
}

export default function GuardianResultsPage() {
  const {
    activeContext,
    selectedWardId,
    selectedWard,
    setSelectedWardId,
  } = usePortal();

  const [resultsData, setResultsData] = useState<WardResultsResponse | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const wards = activeContext?.guardianData?.wards || [];
  const currentWardId = selectedWardId || wards[0]?.wardId;

  const fetchResults = useCallback(async (wardId: string) => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await apiFetch<WardResultsResponse>(
        `api/v1/portal/guardian/wards/${wardId}/results`
      );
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
    if (currentWardId) {
      fetchResults(currentWardId);
    }
  }, [currentWardId, fetchResults]);

  const results = resultsData?.results || [];
  const comments = resultsData?.comments || [];

  // Calculate Average score across published subjects
  const averageScore = results.length > 0
    ? Math.round(
        (results.reduce((acc, r) => acc + (r.totalScore || 0), 0) / results.length) * 10
      ) / 10
    : null;

  return (
    <div className="guardian-results-view">
      <div className="portal-page-header">
        <div className="portal-page-title-group">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.25rem' }}>
            <Link href="/portal/guardian" className="text-secondary" style={{ textDecoration: 'none', fontSize: '0.85rem' }}>
              &larr; Overview
            </Link>
          </div>
          <h1>Official Published Academic Results</h1>
          <p>
            Official report card grades, teacher remarks, and performance rankings for{' '}
            {selectedWard ? `${selectedWard.firstName} ${selectedWard.lastName}` : 'Ward'}
          </p>
        </div>

        {currentWardId && (
          <button
            onClick={() => fetchResults(currentWardId)}
            disabled={isLoading}
            className="btn-secondary"
            style={{ width: 'auto', padding: '0.5rem 1rem' }}
          >
            <RefreshCw size={15} className={isLoading ? 'animate-spin' : ''} />
            <span>Refresh</span>
          </button>
        )}
      </div>

      {/* Child Switcher Pills */}
      {wards.length > 1 && (
        <div className="ward-pills-bar" style={{ marginBottom: '1.5rem' }}>
          {wards.map((w) => {
            const isSelected = w.wardId === currentWardId;
            return (
              <button
                key={w.wardId}
                id={`results-ward-pill-${w.wardId}`}
                onClick={() => setSelectedWardId(w.wardId)}
                className={`ward-pill-card ${isSelected ? 'selected' : ''}`}
              >
                <div className="pill-avatar">{w.firstName[0]}</div>
                <div className="ward-pill-details">
                  <span className="ward-pill-name">{w.firstName} {w.lastName}</span>
                  <span className="ward-pill-meta">{w.enrollment?.class?.name || 'Class Assigned'}</span>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Academic Highlights Cards */}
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
              <span>Official curriculum evaluations</span>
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
            <span className="metric-label">Approved Remarks</span>
            <div className="metric-icon-box">
              <MessageSquare size={18} className="text-emerald" />
            </div>
          </div>
          <div className="metric-card-body">
            <div className="metric-value">{comments.length}</div>
            <div className="metric-subtext">
              <span>Teacher & Principal endorsements</span>
            </div>
          </div>
        </div>
      </section>

      {/* Policy Quality Banner */}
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
          <strong>Published Results Policy:</strong> In accordance with academic governance, only results officially approved by the school academic board and published by administration are displayed. Unapproved drafts remain hidden.
        </span>
      </div>

      {/* Published Subject Results Table */}
      <section className="glass-panel" style={{ padding: '1.5rem', marginBottom: '2rem' }}>
        <h3 style={{ fontSize: '1.15rem', fontWeight: 700, marginBottom: '1.25rem' }}>
          Published Subject Evaluations ({results.length})
        </h3>

        {results.length > 0 ? (
          <div className="portal-table-container">
            <table className="portal-table">
              <thead>
                <tr>
                  <th>Subject</th>
                  <th>Session / Term</th>
                  <th>Total Score</th>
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
            <p style={{ fontWeight: 600 }}>No published results available yet</p>
            <p style={{ fontSize: '0.825rem', marginTop: '0.25rem' }}>
              Academic evaluation results for this child will appear once moderation and publication are formally completed.
            </p>
          </div>
        )}
      </section>

      {/* Official Approved Comments */}
      {comments.length > 0 && (
        <section className="glass-panel" style={{ padding: '1.5rem' }}>
          <h3 style={{ fontSize: '1.15rem', fontWeight: 700, marginBottom: '1.25rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <MessageSquare size={18} className="text-teal" />
            <span>Approved Teacher & Principal Endorsements</span>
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
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.75rem', flexWrap: 'wrap', gap: '0.5rem' }}>
                  <span style={{ fontWeight: 700, color: 'var(--gold-glow)' }}>
                    {comment.academicYear.name} • {comment.term.name} Report
                  </span>
                  <span className="status-pill success" style={{ fontSize: '0.7rem' }}>
                    <CheckCircle2 size={12} /> Approved Remark
                  </span>
                </div>

                <p style={{ fontSize: '0.925rem', lineHeight: 1.6, marginBottom: '0.75rem' }}>
                  &ldquo;{comment.commentText}&rdquo;
                </p>

                {comment.academicSummary && (
                  <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: '0.5rem' }}>
                    <strong>Academic Summary:</strong> {comment.academicSummary}
                  </p>
                )}

                {comment.recommendation && (
                  <p style={{ fontSize: '0.85rem', color: 'var(--teal-accent)' }}>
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
