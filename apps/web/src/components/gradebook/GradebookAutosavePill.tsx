'use client';

import React from 'react';
import { CheckCircle2, RefreshCw, AlertCircle, AlertTriangle, Circle } from 'lucide-react';

export type AutosaveStatus = 'SAVED' | 'SAVING' | 'UNSAVED' | 'CONFLICT' | 'ERROR';

interface GradebookAutosavePillProps {
  status: AutosaveStatus;
  errorMessage?: string | null;
  onRetry?: () => void;
}

export function GradebookAutosavePill({
  status,
  errorMessage,
  onRetry,
}: GradebookAutosavePillProps) {
  let bg = 'rgba(16, 185, 129, 0.15)';
  let color = '#34D399';
  let border = '1px solid rgba(16, 185, 129, 0.3)';
  let icon = <CheckCircle2 size={13} />;
  let label = 'All changes saved';

  if (status === 'SAVING') {
    bg = 'rgba(59, 130, 246, 0.15)';
    color = '#93C5FD';
    border = '1px solid rgba(59, 130, 246, 0.3)';
    icon = <RefreshCw size={13} className="animate-spin" />;
    label = 'Saving draft...';
  } else if (status === 'UNSAVED') {
    bg = 'rgba(245, 158, 11, 0.15)';
    color = '#FDE68A';
    border = '1px solid rgba(245, 158, 11, 0.3)';
    icon = <Circle size={10} fill="#F59E0B" color="#F59E0B" />;
    label = 'Unsaved changes';
  } else if (status === 'CONFLICT') {
    bg = 'rgba(239, 68, 68, 0.15)';
    color = '#FCA5A5';
    border = '1px solid rgba(239, 68, 68, 0.4)';
    icon = <AlertCircle size={13} />;
    label = 'Conflict: Stale version';
  } else if (status === 'ERROR') {
    bg = 'rgba(239, 68, 68, 0.15)';
    color = '#FCA5A5';
    border = '1px solid rgba(239, 68, 68, 0.4)';
    icon = <AlertTriangle size={13} />;
    label = errorMessage || 'Save failed (click to retry)';
  }

  return (
    <button
      type="button"
      id="gradebook-autosave-pill"
      data-status={status}
      onClick={status === 'ERROR' && onRetry ? onRetry : undefined}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: '0.4rem',
        padding: '0.35rem 0.75rem',
        borderRadius: '20px',
        background: bg,
        color,
        border,
        fontSize: '0.75rem',
        fontWeight: 600,
        cursor: status === 'ERROR' ? 'pointer' : 'default',
        transition: 'all 0.2s ease',
      }}
      title={errorMessage || label}
    >
      {icon}
      <span id={status === 'SAVED' ? 'autosave-pill-saved' : undefined}>{label}</span>
    </button>
  );
}
