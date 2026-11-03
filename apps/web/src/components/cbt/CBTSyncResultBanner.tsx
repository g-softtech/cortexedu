'use client';

import React, { useState } from 'react';
import {
  CheckCircle2,
  AlertTriangle,
  AlertCircle,
  ChevronDown,
  ChevronUp,
  Info,
} from 'lucide-react';
import { CBTSyncStatus } from './CBTSyncStatusPill';

export interface CBTSyncCandidateIssue {
  studentId: string;
  studentName?: string;
  classArmId: string | null;
  status: string;
  message?: string;
}

export interface CBTSyncResultBannerProps {
  status: CBTSyncStatus;
  syncedCount: number;
  skippedOverridesCount: number;
  unattemptedCount: number;
  issueCount: number;
  totalEligible: number;
  candidateIssues?: CBTSyncCandidateIssue[];
  onDismiss?: () => void;
}

export const CBTSyncResultBanner: React.FC<CBTSyncResultBannerProps> = ({
  status,
  syncedCount,
  skippedOverridesCount,
  unattemptedCount,
  issueCount,
  totalEligible,
  candidateIssues = [],
  onDismiss,
}) => {
  const [showIssues, setShowIssues] = useState(false);

  if (status === 'NOT_LINKED') {
    return (
      <div
        data-testid="cbt-sync-not-linked-banner"
        style={{
          background: 'rgba(148, 163, 184, 0.08)',
          border: '1px solid rgba(148, 163, 184, 0.25)',
          borderRadius: '8px',
          padding: '0.85rem 1rem',
          fontSize: '0.82rem',
          color: 'var(--text-secondary, #94A3B8)',
          display: 'flex',
          alignItems: 'center',
          gap: '0.6rem',
        }}
      >
        <Info size={16} color="#94A3B8" style={{ flexShrink: 0 }} />
        <div>
          This examination is not linked to an Academic Gradebook assessment component.
          Scores cannot be synchronized.
        </div>
      </div>
    );
  }

  let bg = 'rgba(16, 185, 129, 0.1)';
  let border = '1px solid rgba(16, 185, 129, 0.3)';
  let textColor = '#10B981';
  let Icon = CheckCircle2;
  let headline = `All eligible scores synchronized (${syncedCount} / ${totalEligible})`;

  if (status === 'SYNCED_WITH_MANUAL_OVERRIDES') {
    bg = 'rgba(245, 158, 11, 0.1)';
    border = '1px solid rgba(245, 158, 11, 0.35)';
    textColor = '#F59E0B';
    Icon = AlertTriangle;
    headline = `Scores synchronized with ${skippedOverridesCount} manual teacher override(s) preserved`;
  } else if (status === 'SYNC_PARTIAL') {
    bg = 'rgba(249, 115, 22, 0.1)';
    border = '1px solid rgba(249, 115, 22, 0.35)';
    textColor = '#F97316';
    Icon = AlertCircle;
    headline = `Partial synchronization: ${syncedCount} candidate(s) synced, ${issueCount} reconciliation issue(s) detected`;
  } else if (status === 'SYNC_PENDING') {
    bg = 'rgba(96, 165, 250, 0.08)';
    border = '1px solid rgba(96, 165, 250, 0.25)';
    textColor = '#60A5FA';
    Icon = Info;
    headline = 'Examination closed. Scores have not yet been synchronized to the Gradebook.';
  }

  return (
    <div
      data-testid="cbt-sync-result-banner"
      style={{
        background: bg,
        border,
        borderRadius: '8px',
        padding: '0.85rem 1rem',
        fontSize: '0.82rem',
        display: 'flex',
        flexDirection: 'column',
        gap: '0.5rem',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
          <Icon size={16} color={textColor} style={{ flexShrink: 0 }} />
          <strong style={{ color: textColor }}>{headline}</strong>
        </div>

        {candidateIssues.length > 0 && (
          <button
            type="button"
            onClick={() => setShowIssues(!showIssues)}
            style={{
              background: 'transparent',
              border: 'none',
              color: textColor,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '0.25rem',
              fontSize: '0.78rem',
              fontWeight: 600,
            }}
          >
            <span>{showIssues ? 'Hide issues' : `View ${candidateIssues.length} issue(s)`}</span>
            {showIssues ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </button>
        )}
      </div>

      {/* Breakdown Metrics */}
      <div
        style={{
          display: 'flex',
          gap: '1.25rem',
          flexWrap: 'wrap',
          color: 'var(--text-secondary, #94A3B8)',
          fontSize: '0.78rem',
          paddingTop: '0.35rem',
          borderTop: '1px solid rgba(148, 163, 184, 0.15)',
        }}
      >
        <span>Synced: <strong style={{ color: 'var(--text-primary, #F8FAFC)' }}>{syncedCount}</strong></span>
        <span>Overrides Preserved: <strong style={{ color: 'var(--text-primary, #F8FAFC)' }}>{skippedOverridesCount}</strong></span>
        <span>Unattempted: <strong style={{ color: 'var(--text-primary, #F8FAFC)' }}>{unattemptedCount}</strong></span>
        <span>Total Candidates: <strong style={{ color: 'var(--text-primary, #F8FAFC)' }}>{totalEligible}</strong></span>
      </div>

      {/* Expanded Candidate Issues List */}
      {showIssues && candidateIssues.length > 0 && (
        <div
          data-testid="cbt-sync-issues-list"
          style={{
            marginTop: '0.5rem',
            paddingTop: '0.5rem',
            borderTop: '1px solid rgba(148, 163, 184, 0.2)',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.4rem',
            maxHeight: '180px',
            overflowY: 'auto',
          }}
        >
          {candidateIssues.map((issue, idx) => (
            <div
              key={issue.studentId || idx}
              style={{
                background: 'rgba(15, 23, 42, 0.6)',
                padding: '0.4rem 0.6rem',
                borderRadius: '4px',
                fontSize: '0.75rem',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.2rem',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ fontWeight: 600, color: 'var(--text-primary, #F8FAFC)' }}>
                  {issue.studentName || issue.studentId}
                </span>
                <span style={{ color: '#F87171', fontWeight: 600, textTransform: 'uppercase', fontSize: '0.7rem' }}>
                  {issue.status}
                </span>
              </div>
              {issue.message && (
                <div style={{ color: 'var(--text-secondary, #94A3B8)', fontSize: '0.72rem' }}>
                  {issue.message}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
