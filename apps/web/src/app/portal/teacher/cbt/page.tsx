'use client';

import React from 'react';
import Link from 'next/link';
import { Laptop, ArrowLeft, Clock } from 'lucide-react';

export default function TeacherCbtPage() {
  return (
    <div className="portal-page-container" id="teacher-cbt-page">
      <div className="portal-header-section">
        <Link href="/portal/teacher" className="back-link" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', color: 'var(--gold-glow)', textDecoration: 'none', fontSize: '0.875rem', marginBottom: '0.75rem' }}>
          <ArrowLeft size={16} />
          <span>Back to Teacher Dashboard</span>
        </Link>
        <h1 className="portal-page-title">CBT Assessment Studio & Question Bank</h1>
        <p className="portal-page-subtitle">
          Online test authoring, question synchronization, and administrative exam approval dispatch
        </p>
      </div>

      <div className="portal-section-card" style={{ marginTop: '1.5rem', textAlign: 'center', padding: '3.5rem 1.5rem' }}>
        <div style={{ display: 'inline-flex', padding: '1rem', borderRadius: '50%', background: 'rgba(3, 151, 113, 0.1)', color: 'var(--teal-primary)', marginBottom: '1.25rem' }}>
          <Laptop size={40} />
        </div>
        <div style={{ display: 'inline-block', marginBottom: '1rem' }}>
          <span className="status-pill warning" style={{ fontSize: '0.8rem', padding: '0.35rem 0.85rem' }}>
            <Clock size={12} />
            Stage 5C Roadmap Milestone
          </span>
        </div>
        <h2 style={{ fontSize: '1.25rem', fontWeight: 700, marginBottom: '0.75rem' }}>
          Teacher CBT Authoring Studio Scheduled for Stage 5C
        </h2>
        <p style={{ maxWidth: '540px', margin: '0 auto 1.75rem', color: 'var(--text-secondary)', fontSize: '0.9rem', lineHeight: 1.6 }}>
          Computer-Based Test authoring, question bank synchronization, and exam approval dispatch are scheduled for Stage 5C under Section 43 of the master execution plan. The student exam runner remains segregated at its dedicated route.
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
