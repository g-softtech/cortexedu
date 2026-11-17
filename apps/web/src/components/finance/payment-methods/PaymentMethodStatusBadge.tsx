'use client';

import React from 'react';
import {
  CheckCircle2,
  Clock,
  ShieldAlert,
  Building2,
  RefreshCw,
  Ban,
  CalendarX,
  AlertTriangle,
  Lock,
} from 'lucide-react';

interface Props {
  status: string;
  isChargeEligible?: boolean;
  className?: string;
}

export function PaymentMethodStatusBadge({ status, isChargeEligible, className = '' }: Props) {
  switch (status) {
    case 'AUTHORIZED_FOR_FUTURE_USE':
      return (
        <span
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-400 dark:border-emerald-800 ${className}`}
        >
          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
          Authorized for Future Use
        </span>
      );

    case 'PENDING_CONSENT':
      return (
        <span
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-950/40 dark:text-amber-400 dark:border-amber-800 ${className}`}
        >
          <ShieldAlert className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
          Pending Cardholder Consent
        </span>
      );

    case 'PENDING_AUTHORIZATION':
      return (
        <span
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-blue-50 text-blue-700 border border-blue-200 dark:bg-blue-950/40 dark:text-blue-400 dark:border-blue-800 ${className}`}
        >
          <Building2 className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
          Pending School Authorization
        </span>
      );

    case 'PENDING_VERIFICATION':
      return (
        <span
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-purple-50 text-purple-700 border border-purple-200 dark:bg-purple-950/40 dark:text-purple-400 dark:border-purple-800 ${className}`}
        >
          <RefreshCw className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400" />
          Pending Provider Verification
        </span>
      );

    case 'PENDING_REGISTRATION':
      return (
        <span
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-yellow-50 text-yellow-700 border border-yellow-200 dark:bg-yellow-950/40 dark:text-yellow-400 dark:border-yellow-800 ${className}`}
        >
          <Clock className="w-3.5 h-3.5 text-yellow-600 dark:text-yellow-400" />
          Pending Registration
        </span>
      );

    case 'REVOKED':
      return (
        <span
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-rose-50 text-rose-700 border border-rose-200 dark:bg-rose-950/40 dark:text-rose-400 dark:border-rose-800 ${className}`}
        >
          <Ban className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
          Revoked
        </span>
      );

    case 'EXPIRED':
      return (
        <span
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-orange-50 text-orange-700 border border-orange-200 dark:bg-orange-950/40 dark:text-orange-400 dark:border-orange-800 ${className}`}
        >
          <CalendarX className="w-3.5 h-3.5 text-orange-600 dark:text-orange-400" />
          Expired
        </span>
      );

    case 'SUSPENDED':
      return (
        <span
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-red-50 text-red-700 border border-red-200 dark:bg-red-950/40 dark:text-red-400 dark:border-red-800 ${className}`}
        >
          <AlertTriangle className="w-3.5 h-3.5 text-red-600 dark:text-red-400" />
          Suspended
        </span>
      );

    default:
      return (
        <span
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-slate-100 text-slate-700 border border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700 ${className}`}
        >
          <Lock className="w-3.5 h-3.5 text-slate-500" />
          Active — Not Authorized for Charging
        </span>
      );
  }
}
