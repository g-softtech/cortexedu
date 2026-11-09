'use client';

import React from 'react';
import { CheckCircle2, RefreshCw, AlertCircle, AlertTriangle, Circle, Lock } from 'lucide-react';

export type AttendanceSaveStatus = 'SAVED' | 'SAVING' | 'UNSAVED' | 'FINALIZED' | 'REOPENED' | 'ERROR';

interface AttendanceAutosavePillProps {
  status: AttendanceSaveStatus;
  errorMessage?: string | null;
  onRetry?: () => void;
}

export function AttendanceAutosavePill({
  status,
  errorMessage,
  onRetry,
}: AttendanceAutosavePillProps) {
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
  } else if (status === 'FINALIZED') {
    bg = 'rgba(16, 185, 129, 0.2)';
    color = '#10B981';
    border = '1px solid rgba(16, 185, 129, 0.4)';
    icon = <Lock size={13} />;
    label = 'Register finalized (Locked)';
  } else if (status === 'REOPENED') {
    bg = 'rgba(249, 115, 22, 0.18)';
    color = '#FB923C';
    border = '1px solid rgba(249, 115, 22, 0.4)';
    icon = <RefreshCw size={13} />;
    label = 'Register reopened (Editing enabled)';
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
      id="attendance-autosave-pill"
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
    >
      {icon}
      <span>{label}</span>
    </button>
  );
}

