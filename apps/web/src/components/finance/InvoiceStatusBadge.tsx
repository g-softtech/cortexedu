'use client';

import React from 'react';
import { FinInvoiceStatus } from './finance-types';
import { CheckCircle2, Clock, AlertTriangle, AlertCircle, Ban, FileEdit } from 'lucide-react';

interface Props {
  status: FinInvoiceStatus;
}

export function InvoiceStatusBadge({ status }: Props) {
  switch (status) {
    case 'PAID':
      return (
        <span
          data-testid="badge-paid"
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
          Paid
        </span>
      );
    case 'PARTIALLY_PAID':
      return (
        <span
          data-testid="badge-partially-paid"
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
          <Clock size={12} />
          Partially Paid
        </span>
      );
    case 'ISSUED':
      return (
        <span
          data-testid="badge-issued"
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
          <CheckCircle2 size={12} />
          Issued
        </span>
      );
    case 'OVERDUE':
      return (
        <span
          data-testid="badge-overdue"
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
          Overdue
        </span>
      );
    case 'VOIDED':
      return (
        <span
          data-testid="badge-voided"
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
          <Ban size={12} />
          Voided
        </span>
      );
    case 'DRAFT':
    default:
      return (
        <span
          data-testid="badge-draft"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.35rem',
            padding: '3px 8px',
            borderRadius: '9999px',
            fontSize: '0.75rem',
            fontWeight: 600,
            background: 'rgba(168, 85, 247, 0.15)',
            border: '1px solid #A855F7',
            color: '#C084FC',
          }}
        >
          <FileEdit size={12} />
          Draft
        </span>
      );
  }
}

