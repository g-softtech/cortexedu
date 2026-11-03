'use client';

import React from 'react';
import {
  CheckCircle2,
  AlertTriangle,
  AlertCircle,
  Clock,
  HelpCircle,
} from 'lucide-react';

export type CBTSyncStatus =
  | 'FULLY_SYNCED'
  | 'SYNCED_WITH_MANUAL_OVERRIDES'
  | 'SYNC_PARTIAL'
  | 'SYNC_PENDING'
  | 'NOT_LINKED';

export interface CBTSyncStatusPillProps {
  status: CBTSyncStatus;
  compact?: boolean;
  className?: string;
  style?: React.CSSProperties;
}

export const CBTSyncStatusPill: React.FC<CBTSyncStatusPillProps> = ({
  status,
  compact = false,
  className = '',
  style = {},
}) => {
  let label = 'Sync Pending';
  let color = '#60A5FA';
  let bg = 'rgba(96, 165, 250, 0.15)';
  let border = 'rgba(96, 165, 250, 0.3)';
  let Icon = Clock;

  switch (status) {
    case 'FULLY_SYNCED':
      label = compact ? 'Synced' : 'Fully Synced';
      color = '#10B981';
      bg = 'rgba(16, 185, 129, 0.15)';
      border = 'rgba(16, 185, 129, 0.3)';
      Icon = CheckCircle2;
      break;
    case 'SYNCED_WITH_MANUAL_OVERRIDES':
      label = compact ? 'Overrides' : 'Synced (Overrides Preserved)';
      color = '#F59E0B';
      bg = 'rgba(245, 158, 11, 0.15)';
      border = 'rgba(245, 158, 11, 0.35)';
      Icon = AlertTriangle;
      break;
    case 'SYNC_PARTIAL':
      label = compact ? 'Partial' : 'Partially Synced';
      color = '#F97316';
      bg = 'rgba(249, 115, 22, 0.15)';
      border = 'rgba(249, 115, 22, 0.35)';
      Icon = AlertCircle;
      break;
    case 'NOT_LINKED':
      label = compact ? 'Unlinked' : 'Not Linked to Gradebook';
      color = '#94A3B8';
      bg = 'rgba(148, 163, 184, 0.15)';
      border = 'rgba(148, 163, 184, 0.25)';
      Icon = HelpCircle;
      break;
    case 'SYNC_PENDING':
    default:
      label = compact ? 'Pending' : 'Sync Pending';
      color = '#60A5FA';
      bg = 'rgba(96, 165, 250, 0.15)';
      border = 'rgba(96, 165, 250, 0.3)';
      Icon = Clock;
      break;
  }

  return (
    <span
      data-testid="cbt-sync-status-pill"
      data-status={status}
      className={className}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: compact ? '0.25rem' : '0.4rem',
        padding: compact ? '2px 6px' : '4px 10px',
        borderRadius: compact ? '4px' : '6px',
        fontSize: compact ? '0.68rem' : '0.78rem',
        fontWeight: 600,
        color,
        background: bg,
        border: `1px solid ${border}`,
        whiteSpace: 'nowrap',
        ...style,
      }}
    >
      <Icon size={compact ? 11 : 14} style={{ flexShrink: 0 }} />
      <span>{label}</span>
    </span>
  );
};
