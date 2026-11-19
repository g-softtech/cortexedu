'use client';

import React from 'react';
import Link from 'next/link';
import { FileSpreadsheet, ArrowLeft, Clock } from 'lucide-react';

export default function TeacherGradebookPage() {
  return (
    <div className="portal-page-container" id="teacher-gradebook-page">
      <div className="portal-header-section">
        <Link href="/portal/teacher" className="back-link" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', color: 'var(--gold-glow)', textDecoration: 'none', fontSize: '0.875rem', marginBottom: '0.75rem' }}>
          <ArrowLeft size={16} />
          <span>Back to Teacher Dashboard</span>
        </Link>
        <h1 className="portal-page-title">Continuous Assessment & Gradebook Matrix</h1>
        <p className="portal-page-subtitle">
          Test score entry, CA component assessments, draft saving, and gradebook submission
        </p>
      </div>

      <div className="portal-section-card" style={{ marginTop: '1.5rem', textAlign: 'center', padding: '3.5rem 1.5rem' }}>
        <div style={{ display: 'inline-flex', padding: '1rem', borderRadius: '50%', background: 'rgba(210, 173, 54, 0.1)', color: 'var(--gold-glow)', marginBottom: '1.25rem' }}>
          <FileSpreadsheet size={40} />
        </div>
        <div style={{ display: 'inline-block', marginBottom: '1rem' }}>
          <span className="status-pill warning" style={{ fontSize: '0.8rem', padding: '0.35rem 0.85rem' }}>
            <Clock size={12} />
            Stage 5B Roadmap Milestone
          </span>
        </div>
        <h2 style={{ fontSize: '1.25rem', fontWeight: 700, marginBottom: '0.75rem' }}>
          Unified Gradebook Score Entry Matrix Scheduled for Stage 5B
        </h2>
        <p style={{ maxWidth: '540px', margin: '0 auto 1.75rem', color: 'var(--text-secondary)', fontSize: '0.9rem', lineHeight: 1.6 }}>
          Your gradebook submission workload across assigned subjects is actively tracked on your <strong>Teacher Dashboard</strong>. The unified 2026 SaaS Continuous Assessment matrix, autosave pills, and primary-teacher submission locks will be integrated directly into this view in Stage 5B.
        </p>
        <div>
          <Link
            href="/portal/teacher"
            className="btn btn-primary"
            style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', padding: '0.65rem 1.25rem', borderRadius: '8px', background: 'var(--gold-glow)', color: '#0A192E', fontWeight: 700, textDecoration: 'none' }}
          >
            <span>Return to Executive Dashboard</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
