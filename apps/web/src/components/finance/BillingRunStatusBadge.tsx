'use client';

import React from 'react';
import { FinBillingRunStatus } from './finance-types';
import { CheckCircle2, Clock, AlertTriangle, AlertCircle, RefreshCw } from 'lucide-react';

interface Props {
  status: FinBillingRunStatus;
}

export function BillingRunStatusBadge({ status }: Props) {
  switch (status) {
    case 'COMPLETED':
      return (
        <span
          data-testid="badge-run-completed"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.35rem',
            padding: '3px 8px',
            borderRadius: '9999px',
            fontSize: '0.75rem',
            fontWeight: 600,
            background: 'rgba(16, 185, 129, 0.15)',
            border: '1px solid #10B981',
            color: '#34D399',
          }}
        >
          <CheckCircle2 size={12} />
          Completed
        </span>
      );
    case 'PROCESSING':
      return (
        <span
          data-testid="badge-run-processing"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.35rem',
            padding: '3px 8px',
            borderRadius: '9999px',
            fontSize: '0.75rem',
            fontWeight: 600,
            background: 'rgba(59, 130, 246, 0.15)',
            border: '1px solid #3B82F6',
            color: '#60A5FA',
          }}
        >
          <RefreshCw size={12} className="animate-spin" />
          Processing
        </span>
      );
    case 'PARTIALLY_FAILED':
      return (
        <span
          data-testid="badge-run-partially-failed"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.35rem',
            padding: '3px 8px',
            borderRadius: '9999px',
            fontSize: '0.75rem',
            fontWeight: 600,
            background: 'rgba(245, 158, 11, 0.15)',
            border: '1px solid #F59E0B',
            color: '#FBBF24',
          }}
        >
          <AlertTriangle size={12} />
          Partially Failed
        </span>
      );
    case 'FAILED':
      return (
        <span
          data-testid="badge-run-failed"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.35rem',
            padding: '3px 8px',
            borderRadius: '9999px',
            fontSize: '0.75rem',
            fontWeight: 600,
            background: 'rgba(239, 68, 68, 0.15)',
            border: '1px solid #EF4444',
            color: '#F87171',
          }}
        >
          <AlertCircle size={12} />
          Failed
        </span>
      );
    case 'PENDING':
    default:
      return (
        <span
          data-testid="badge-run-pending"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.35rem',
            padding: '3px 8px',
            borderRadius: '9999px',
            fontSize: '0.75rem',
            fontWeight: 600,
            background: 'rgba(148, 163, 184, 0.15)',
            border: '1px solid #64748B',
            color: '#94A3B8',
          }}
        >
          <Clock size={12} />
          Pending
        </span>
      );
  }
}

