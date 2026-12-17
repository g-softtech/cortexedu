'use client';

import React, { createContext, useContext, useEffect, useState } from 'react';
import { apiFetch } from '@/lib/api-client';
import { useAuth } from '@/context/auth-context';

export interface ActiveSupportSession {
  id: string;
  schoolId: string;
  tenantId: string;
  schoolName: string;
  schoolCode: string;
  tenantName: string;
  reason: string;
  accessMode: 'READ_ONLY';
  status: string;
  startedAt: string;
  expiresAt: string;
}

export const SupportWorkspaceContext = createContext<ActiveSupportSession | null>(null);

export function useSupportWorkspace(): ActiveSupportSession | null {
  return useContext(SupportWorkspaceContext);
}

export function isSupportSessionValid(session: ActiveSupportSession | null): session is ActiveSupportSession {
  if (!session) return false;
  if (session.status !== 'ACTIVE' || session.accessMode !== 'READ_ONLY') return false;
  if (!session.schoolId || !session.tenantId) return false;
  return new Date(session.expiresAt).getTime() > Date.now();
}

export function normalizeSupportSessionResponse(res: any): ActiveSupportSession | null {
  if (!res || typeof res !== 'object') return null;
  const raw =
    typeof res.id === 'string' && typeof res.schoolId === 'string'
      ? res
      : res.data && typeof res.data === 'object' && typeof res.data.id === 'string' && typeof res.data.schoolId === 'string'
        ? res.data
        : null;
  if (!raw) return null;
  const normalized: ActiveSupportSession = {
    ...raw,
    schoolName: (raw.schoolName || raw.schoolNameSnapshot || '').trim(),
    schoolCode: (raw.schoolCode || raw.schoolCodeSnapshot || '').trim(),
    tenantName: (raw.tenantName || raw.tenantNameSnapshot || '').trim(),
  };
  return isSupportSessionValid(normalized) ? normalized : null;
}

export function SupportAccessBanner({
  isSuperAdmin,
  pathname,
  onNavigate,
  onSessionChange,
}: {
  isSuperAdmin: boolean;
  pathname?: string;
  onNavigate?: (path: string) => void;
  onSessionChange?: (session: ActiveSupportSession | null) => void;
}) {
  const { setSupportWorkspaceOverride } = useAuth();
  const [session, setSession] = useState<ActiveSupportSession | null>(null);
  const [remainingSeconds, setRemainingSeconds] = useState<number>(0);
  const [ending, setEnding] = useState(false);

  const fetchCurrent = async () => {
    if (!isSuperAdmin) return;
    try {
      const res = await apiFetch('/api/v1/platform/support-access/current');
      const active = normalizeSupportSessionResponse(res);
      if (!active) {
        setSession(null);
        onSessionChange?.(null);
        return;
      }
      setSession(active);
      onSessionChange?.(active);
    } catch {
      // Non-blocking
    }
  };

  useEffect(() => {
    setSupportWorkspaceOverride(session);
  }, [session?.id, session?.schoolId, session?.tenantId]);

  useEffect(() => {
    fetchCurrent();
    const handleUpdated = (e: Event) => {
      const custom = e as CustomEvent<ActiveSupportSession | null>;
      if (custom.detail && custom.detail.id) {
        setSession(custom.detail);
        onSessionChange?.(custom.detail);
      } else {
        fetchCurrent();
      }
    };
    window.addEventListener('schoolos:support-access-updated', handleUpdated);
    return () => window.removeEventListener('schoolos:support-access-updated', handleUpdated);
  }, [isSuperAdmin]);

  useEffect(() => {
    if (!session) {
      setRemainingSeconds(0);
      return;
    }
    const updateTimer = () => {
      const diff = Math.max(0, Math.floor((new Date(session.expiresAt).getTime() - Date.now()) / 1000));
      setRemainingSeconds(diff);
      if (diff === 0) {
        setSession(null);
        onSessionChange?.(null);
        if (pathname && !pathname.startsWith('/dashboard/platform')) {
          onNavigate?.('/dashboard/platform/schools?supportExpired=1');
        }
      }
    };
    updateTimer();
    const id = setInterval(updateTimer, 1000);
    return () => clearInterval(id);
  }, [session?.id, session?.expiresAt]);

  if (!isSuperAdmin || !session) return null;

  const mins = String(Math.floor(remainingSeconds / 60)).padStart(2, '0');
  const secs = String(remainingSeconds % 60).padStart(2, '0');
  const hasIdentity = Boolean(session.schoolName && session.tenantName);

  const handleEnterWorkspace = () => {
    if (!isSupportSessionValid(session) || !hasIdentity) return;
    setSupportWorkspaceOverride(session);
    onSessionChange?.(session);
    onNavigate?.('/dashboard');
  };

  const handleEnd = async () => {
    setEnding(true);
    try {
      await apiFetch('/api/v1/platform/support-access/end', {
        method: 'POST',
      });
      setSession(null);
      onSessionChange?.(null);
      if (pathname && !pathname.startsWith('/dashboard/platform')) {
        onNavigate?.('/dashboard/platform/schools');
      }
    } finally {
      setEnding(false);
    }
  };

  return (
    <div
      role="status"
      data-testid="support-access-banner"
      className="flex flex-wrap items-center justify-between gap-3 bg-amber-500/15 border-b border-amber-500/40 px-4 py-2 text-xs text-amber-200"
    >
      <div className="flex items-center gap-2">
        <span className="font-bold uppercase tracking-wider text-amber-300">
          Support Access Mode (Read-Only)
        </span>
        <span>•</span>
        <span className="font-semibold text-white">
          {hasIdentity ? `${session.schoolName}${session.schoolCode ? ` (${session.schoolCode})` : ''}` : 'School identity unavailable'}
        </span>
        <span className="text-amber-300/80">
          {hasIdentity ? `Tenant: ${session.tenantName}` : 'Workspace entry disabled'}
        </span>
        <span>•</span>
        <span className="font-mono text-amber-300">
          Expires in {mins}:{secs}
        </span>
      </div>
      <div className="flex items-center gap-2">
        {pathname?.startsWith('/dashboard/platform') ? (
          <button
            type="button"
            disabled={!hasIdentity || !isSupportSessionValid(session)}
            onClick={handleEnterWorkspace}
            className="rounded bg-emerald-500 px-3 py-1 text-xs font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
          >
            Enter School Workspace
          </button>
        ) : (
          <button
            type="button"
            onClick={() => onNavigate?.('/dashboard/platform/schools')}
            className="rounded border border-amber-400/50 px-3 py-1 text-xs font-semibold text-amber-200 hover:bg-amber-500/20"
          >
            Return to Platform
          </button>
        )}
        <button
          type="button"
          onClick={handleEnd}
          disabled={ending}
          className="rounded bg-amber-500 px-3 py-1 text-xs font-semibold text-slate-950 hover:bg-amber-400 disabled:opacity-50"
        >
          {ending ? 'Ending...' : 'End Support Session'}
        </button>
      </div>
    </div>
  );
}
