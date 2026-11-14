'use client';

import React from 'react';
import { FinWalletStatus } from './finance-types';
import { CheckCircle2, PauseCircle, XCircle } from 'lucide-react';

interface Props {
  status: FinWalletStatus;
}

export function WalletStatusBadge({ status }: Props) {
  switch (status) {
    case 'ACTIVE':
      return (
        <span
          data-testid="badge-wallet-active"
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
          Active
        </span>
      );
    case 'SUSPENDED':
      return (
        <span
          data-testid="badge-wallet-suspended"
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
          <PauseCircle size={12} />
          Suspended
        </span>
      );
    case 'CLOSED':
      return (
        <span
          data-testid="badge-wallet-closed"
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
          <XCircle size={12} />
          Closed
        </span>
      );
    default:
      return (
        <span
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            padding: '3px 8px',
            borderRadius: '9999px',
            fontSize: '0.75rem',
            fontWeight: 600,
            background: 'rgba(148, 163, 184, 0.15)',
            color: '#94A3B8',
          }}
        >
          {status}
        </span>
      );
  }
}

