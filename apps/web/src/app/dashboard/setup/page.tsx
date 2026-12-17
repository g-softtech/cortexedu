'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useAuth, TenantWorkspace } from '@/context/auth-context';
import { apiFetch } from '@/lib/api-client';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Circle,
  Compass,
  MinusCircle,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';

export type SetupMilestone =
  | 'NOT_STARTED'
  | 'IN_PROGRESS'
  | 'FOUNDATION_READY'
  | 'OPERATIONALLY_READY';

export interface SetupChecklistItem {
  key: string;
  title: string;
  description: string;
  category: 'REQUIRED' | 'RECOMMENDED' | 'CONDITIONAL';
  isOperationalPrerequisite: boolean;
  isApplicable: boolean;
  completed: boolean;
  status: 'COMPLETE' | 'INCOMPLETE' | 'NOT_APPLICABLE' | 'WARNING';
  warning: string | null;
  route: string;
  actionLabel: string;
  metrics: Record<string, number | boolean | string | null>;
}

export interface SchoolSetupProgress {
  school: {
    id: string;
    name: string;
    code: string;
    status: string;
    tenantId: string;
    tenantName: string;
  };
  milestone: SetupMilestone;
  foundational: { completed: number; total: number; ready: boolean };
  recommended: { completed: number; total: number };
  conditional: {
    status: 'NOT_APPLICABLE' | 'COMPLETE' | 'WARNING';
    applicableCount: number;
    completedCount: number;
    warning: string | null;
  };
  operational: { ready: boolean; missingPrerequisites: string[] };
  evaluatedAt: string;
  items: SetupChecklistItem[];
}

const MILESTONE_META: Record<
  SetupMilestone,
  { label: string; bg: string; color: string; border: string; summary: string }
> = {
  NOT_STARTED: {
    label: 'Not Started',
    bg: 'rgba(148, 163, 184, 0.14)',
    color: '#CBD5E1',
    border: 'rgba(148, 163, 184, 0.3)',
    summary: 'Complete foundational school setup to prepare your workspace.',
  },
  IN_PROGRESS: {
    label: 'In Progress',
    bg: 'rgba(245, 158, 11, 0.14)',
    color: '#FCD34D',
    border: 'rgba(245, 158, 11, 0.35)',
    summary: 'Foundational setup is underway. Complete all 5 required items to reach Foundation Ready.',
  },
  FOUNDATION_READY: {
    label: 'Foundation Ready',
    bg: 'rgba(59, 130, 246, 0.16)',
    color: '#93C5FD',
    border: 'rgba(59, 130, 246, 0.35)',
    summary: 'Foundational structure is complete. Complete curriculum, staff assignments, and any enabled portal rules for Operational Readiness.',
  },
  OPERATIONALLY_READY: {
    label: 'Operationally Ready',
    bg: 'rgba(16, 185, 129, 0.16)',
    color: '#6EE7B7',
    border: 'rgba(16, 185, 129, 0.38)',
    summary: 'All foundational and operational prerequisites are satisfied.',
  },
};

export default function SchoolSetupPage() {
  const { user, activeWorkspace, workspaces, isLoading: authLoading } = useAuth();
  const [progress, setProgress] = useState<SchoolSetupProgress | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  let schoolId = activeWorkspace?.schoolId || user?.schoolId || null;
  if (!schoolId && workspaces) {
    for (const ws of workspaces) {
      if (ws.type === 'TENANT') {
        const tw = ws as TenantWorkspace;
        if (tw.schools && tw.schools.length > 0) {
          schoolId = tw.schools[0].schoolId;
          break;
        }
      }
    }
  }

  const loadProgress = useCallback(async () => {
    if (!schoolId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<SchoolSetupProgress>(
        `api/v1/school-setup/progress?schoolId=${encodeURIComponent(schoolId)}`
      );
      if (res.success && res.data) {
        setProgress(res.data);
      } else {
        setError(res.message || 'Failed to load setup progress.');
      }
    } catch (err: any) {
      setError(err.message || 'Failed to load setup progress.');
    } finally {
      setLoading(false);
    }
  }, [schoolId]);

  useEffect(() => {
    if (!authLoading) {
      loadProgress();
    }
  }, [authLoading, loadProgress]);

  if (loading || authLoading) {
    return (
      <div className="glass-card" style={{ padding: '2rem', textAlign: 'center' }}>
        <p style={{ color: 'var(--text-secondary)', margin: 0 }}>Evaluating live school setup readiness...</p>
      </div>
    );
  }

  if (!schoolId) {
    return (
      <div className="glass-card" style={{ padding: '2rem', maxWidth: '640px', margin: '1rem auto' }}>
        <h1 style={{ fontSize: '1.15rem', fontWeight: 700, margin: '0 0 0.5rem' }}>Select a School Workspace</h1>
        <p style={{ color: 'var(--text-secondary)', margin: 0, fontSize: '0.9rem' }}>
          Switch to a school workspace to monitor its onboarding setup and operational readiness.
        </p>
      </div>
    );
  }

  if (error || !progress) {
    return (
      <div className="glass-card" style={{ padding: '1.5rem', border: '1px solid rgba(239, 68, 68, 0.4)' }}>
        <p style={{ color: '#FCA5A5', margin: '0 0 0.75rem' }}>{error || 'Unable to load setup progress.'}</p>
        <button onClick={loadProgress} className="btn-secondary" style={{ width: 'auto', padding: '0.45rem 0.85rem' }}>
          Retry
        </button>
      </div>
    );
  }

  const milestoneMeta = MILESTONE_META[progress.milestone];
  const foundationalItems = progress.items.filter((i) => i.category === 'REQUIRED');
  const recommendedItems = progress.items.filter((i) => i.category === 'RECOMMENDED');
  const conditionalItems = progress.items.filter((i) => i.category === 'CONDITIONAL');

  const renderSection = (title: string, subtitle: string, items: SetupChecklistItem[]) => (
    <div className="glass-card" style={{ padding: '1.25rem' }}>
      <div style={{ marginBottom: '0.85rem' }}>
        <h2 style={{ fontSize: '1.05rem', fontWeight: 700, margin: 0 }}>{title}</h2>
        <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', margin: '0.2rem 0 0' }}>{subtitle}</p>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
        {items.map((item) => {
          const isComplete = item.status === 'COMPLETE';
          const isWarning = item.status === 'WARNING';
          const isNA = item.status === 'NOT_APPLICABLE';

          return (
            <div
              key={item.key}
              data-testid={`setup-item-${item.key}`}
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: '1rem',
                flexWrap: 'wrap',
                padding: '0.9rem 1rem',
                borderRadius: '10px',
                background: 'rgba(15, 23, 42, 0.45)',
                border: isWarning
                  ? '1px solid rgba(245, 158, 11, 0.5)'
                  : isComplete
                  ? '1px solid rgba(16, 185, 129, 0.3)'
                  : '1px solid rgba(255, 255, 255, 0.08)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.75rem', flex: 1, minWidth: '240px' }}>
                <div style={{ marginTop: '2px' }}>
                  {isComplete ? (
                    <CheckCircle2 size={18} style={{ color: '#34D399' }} />
                  ) : isWarning ? (
                    <AlertTriangle size={18} style={{ color: '#FBBF24' }} />
                  ) : isNA ? (
                    <MinusCircle size={18} style={{ color: '#94A3B8' }} />
                  ) : (
                    <Circle size={18} style={{ color: '#64748B' }} />
                  )}
                </div>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                    <strong style={{ fontSize: '0.93rem' }}>{item.title}</strong>
                    <span
                      style={{
                        fontSize: '0.7rem',
                        fontWeight: 700,
                        padding: '0.12rem 0.45rem',
                        borderRadius: '999px',
                        background: isComplete
                          ? 'rgba(16, 185, 129, 0.16)'
                          : isWarning
                          ? 'rgba(245, 158, 11, 0.18)'
                          : isNA
                          ? 'rgba(148, 163, 184, 0.16)'
                          : 'rgba(100, 116, 139, 0.2)',
                        color: isComplete ? '#6EE7B7' : isWarning ? '#FCD34D' : isNA ? '#CBD5E1' : '#94A3B8',
                      }}
                    >
                      {item.status === 'NOT_APPLICABLE' ? 'NOT APPLICABLE' : item.status}
                    </span>
                    {item.isOperationalPrerequisite && item.category === 'RECOMMENDED' && (
                      <span
                        style={{
                          fontSize: '0.68rem',
                          padding: '0.1rem 0.4rem',
                          borderRadius: '6px',
                          background: 'rgba(59, 130, 246, 0.14)',
                          color: '#93C5FD',
                        }}
                      >
                        Operational Prerequisite
                      </span>
                    )}
                  </div>
                  <p style={{ margin: '0.25rem 0 0', fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                    {item.description}
                  </p>
                  {item.warning && (
                    <p style={{ margin: '0.35rem 0 0', fontSize: '0.8rem', color: '#FCD34D' }}>
                      Warning: {item.warning}
                    </p>
                  )}
                </div>
              </div>

              <Link
                href={item.route}
                className="btn-secondary"
                style={{
                  width: 'auto',
                  padding: '0.45rem 0.85rem',
                  fontSize: '0.8rem',
                  textDecoration: 'none',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.35rem',
                }}
              >
                <span>{item.actionLabel}</span>
                <ArrowRight size={14} />
              </Link>
            </div>
          );
        })}
      </div>
    </div>
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      <div
        className="glass-panel"
        style={{
          padding: '1.25rem 1.5rem',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '1rem',
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
            <Compass size={20} style={{ color: 'var(--gold-glow)' }} />
            <h1 style={{ fontSize: '1.3rem', fontWeight: 800, margin: 0 }}>
              Guided School Setup — {progress.school.name} ({progress.school.code})
            </h1>
            <span
              data-testid="setup-milestone-badge"
              style={{
                fontSize: '0.74rem',
                fontWeight: 700,
                padding: '0.2rem 0.65rem',
                borderRadius: '999px',
                background: milestoneMeta.bg,
                color: milestoneMeta.color,
                border: `1px solid ${milestoneMeta.border}`,
              }}
            >
              {milestoneMeta.label}
            </span>
          </div>
          <p style={{ margin: '0.3rem 0 0', fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
            {milestoneMeta.summary}
          </p>
        </div>

        <button onClick={loadProgress} className="btn-secondary" style={{ width: 'auto', padding: '0.5rem 0.9rem' }}>
          <RefreshCw size={15} />
          <span>Refresh Live Status</span>
        </button>
      </div>

      {/* Four Separate Progress Readouts */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '0.9rem' }}>
        <div className="glass-card" style={{ padding: '1rem' }}>
          <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: 600 }}>Foundational Setup</div>
          <div data-testid="foundational-readout" style={{ fontSize: '1.45rem', fontWeight: 800, marginTop: '0.25rem' }}>
            {progress.foundational.completed} / {progress.foundational.total}
          </div>
          <div style={{ fontSize: '0.76rem', color: progress.foundational.ready ? '#6EE7B7' : '#FCD34D', marginTop: '0.2rem' }}>
            {progress.foundational.ready ? 'Foundation Ready' : 'Required for Foundation Ready'}
          </div>
        </div>

        <div className="glass-card" style={{ padding: '1rem' }}>
          <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: 600 }}>Recommended Setup</div>
          <div data-testid="recommended-readout" style={{ fontSize: '1.45rem', fontWeight: 800, marginTop: '0.25rem' }}>
            {progress.recommended.completed} / {progress.recommended.total}
          </div>
          <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)', marginTop: '0.2rem' }}>
            Branding polish, curriculum, staff & students
          </div>
        </div>

        <div className="glass-card" style={{ padding: '1rem' }}>
          <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: 600 }}>Conditional Setup (Portal)</div>
          <div data-testid="conditional-readout" style={{ fontSize: '1.45rem', fontWeight: 800, marginTop: '0.25rem' }}>
            {progress.conditional.status === 'NOT_APPLICABLE'
              ? 'N/A'
              : `${progress.conditional.completedCount} / ${progress.conditional.applicableCount}`}
          </div>
          <div
            style={{
              fontSize: '0.76rem',
              color:
                progress.conditional.status === 'WARNING'
                  ? '#FCD34D'
                  : progress.conditional.status === 'COMPLETE'
                  ? '#6EE7B7'
                  : 'var(--text-secondary)',
              marginTop: '0.2rem',
            }}
          >
            {progress.conditional.status === 'NOT_APPLICABLE'
              ? 'Portal disabled (not required)'
              : progress.conditional.status === 'WARNING'
              ? 'Configuration warning'
              : 'Portal policy valid'}
          </div>
        </div>

        <div className="glass-card" style={{ padding: '1rem' }}>
          <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
            <ShieldCheck size={14} />
            <span>Operational Readiness</span>
          </div>
          <div data-testid="operational-readout" style={{ fontSize: '1.25rem', fontWeight: 800, marginTop: '0.3rem', color: progress.operational.ready ? '#6EE7B7' : '#E2E8F0' }}>
            {progress.operational.ready ? 'Ready' : 'Not Yet Ready'}
          </div>
          <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)', marginTop: '0.2rem' }}>
            {progress.operational.ready
              ? 'Ready for academic operations'
              : `${progress.operational.missingPrerequisites.length} prerequisite(s) remaining`}
          </div>
        </div>
      </div>

      {renderSection(
        '1. Foundational Setup (Required for Foundation Ready)',
        'Core school identity, contact channel, active calendar, campus, classes, and subject catalog.',
        foundationalItems
      )}

      {renderSection(
        '2. Recommended & Operational Setup',
        'Curriculum offerings and staff/teacher assignments are required for Operational Readiness; students/guardians and branding polish do not block launch.',
        recommendedItems
      )}

      {renderSection(
        '3. Conditional Setup (Portal Access)',
        'Applies only when Student or Guardian portal access is enabled.',
        conditionalItems
      )}
    </div>
  );
}
