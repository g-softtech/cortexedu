'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/context/auth-context';
import { apiFetch } from '@/lib/api-client';
import {
  Shield,
  ShieldCheck,
  Zap,
  ArrowLeft,
  CheckCircle2,
  AlertTriangle,
  AlertOctagon,
  Loader2,
  Save,
  Info,
  Clock,
  UserCheck,
  Check,
  BookOpen,
} from 'lucide-react';

export type CBTPublishingPolicy = 'DIRECT_PUBLISH' | 'REQUIRE_APPROVAL';

export interface CBTPolicyResponse {
  schoolId: string;
  tenantId: string;
  publishingPolicy: CBTPublishingPolicy;
  policy: CBTPublishingPolicy;
  requireInvigilatorVerification?: boolean;
  isDefault: boolean;
  updatedAt: string | null;
  updatedByUserId: string | null;
  message?: string;
}

export default function CBTPolicySettingsPage() {
  const router = useRouter();
  const { user, activeWorkspace, isAuthenticated, isLoading: authLoading } = useAuth();

  // State
  const [activePolicy, setActivePolicy] = useState<CBTPublishingPolicy>('DIRECT_PUBLISH');
  const [selectedPolicy, setSelectedPolicy] = useState<CBTPublishingPolicy>('DIRECT_PUBLISH');
  const [activeVerification, setActiveVerification] = useState<boolean>(false);
  const [selectedVerification, setSelectedVerification] = useState<boolean>(false);
  const [isDefault, setIsDefault] = useState<boolean>(true);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<string | null>(null);
  const [lastUpdatedBy, setLastUpdatedBy] = useState<string | null>(null);

  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  // School Context
  const currentSchoolId = useMemo(() => {
    return activeWorkspace?.schoolId || user?.schoolId || null;
  }, [activeWorkspace, user]);

  const schoolName = useMemo(() => {
    return activeWorkspace?.schoolName || 'Current School';
  }, [activeWorkspace]);

  // Authorization: check admin roles (authoritative: SUPER_ADMIN, TENANT_ADMIN, SCHOOL_ADMIN)
  const isAdmin = useMemo(() => {
    const roles = (user?.roles || []).map((r: any) => (typeof r === 'string' ? r : r.code || r.role?.code));
    return (
      user?.platformRole === 'SUPER_ADMIN' ||
      roles.includes('SUPER_ADMIN') ||
      roles.includes('TENANT_ADMIN') ||
      roles.includes('SCHOOL_ADMIN')
    );
  }, [user]);

  // Load Current School Policy
  const loadPolicy = useCallback(async () => {
    if (!currentSchoolId || !isAdmin) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<CBTPolicyResponse>(`api/v1/cbt/schools/${currentSchoolId}/policy`);
      if (res.data) {
        const effective = res.data.publishingPolicy || res.data.policy || 'DIRECT_PUBLISH';
        const effectiveVerification = Boolean(res.data.requireInvigilatorVerification);
        setActivePolicy(effective);
        setSelectedPolicy(effective);
        setActiveVerification(effectiveVerification);
        setSelectedVerification(effectiveVerification);
        setIsDefault(!!res.data.isDefault);
        setLastUpdatedAt(res.data.updatedAt ? new Date(res.data.updatedAt).toLocaleString() : null);
        setLastUpdatedBy(res.data.updatedByUserId);
      }
    } catch (err: any) {
      setError(err?.message || 'Failed to load school CBT publishing policy.');
    } finally {
      setLoading(false);
    }
  }, [currentSchoolId, isAdmin]);

  useEffect(() => {
    if (!authLoading && isAuthenticated && currentSchoolId && isAdmin) {
      loadPolicy();
    }
  }, [authLoading, isAuthenticated, currentSchoolId, isAdmin, loadPolicy]);

  // Save Policy Mutation
  const handleSavePolicy = async () => {
    if (!currentSchoolId || !isAdmin) return;
    if (selectedPolicy === activePolicy && selectedVerification === activeVerification) return;

    setSaving(true);
    setError(null);
    setSuccessMessage(null);
    try {
      const res = await apiFetch<CBTPolicyResponse>(`api/v1/cbt/schools/${currentSchoolId}/policy`, {
        method: 'PUT',
        body: JSON.stringify({
          policy: selectedPolicy,
          requireInvigilatorVerification: selectedVerification,
        }),
      });
      if (res.data) {
        const updated = res.data.publishingPolicy || res.data.policy || selectedPolicy;
        const updatedVerification = Boolean(res.data.requireInvigilatorVerification);
        setActivePolicy(updated);
        setSelectedPolicy(updated);
        setActiveVerification(updatedVerification);
        setSelectedVerification(updatedVerification);
        setIsDefault(false);
        setLastUpdatedAt(res.data.updatedAt ? new Date(res.data.updatedAt).toLocaleString() : 'Just now');
        setSuccessMessage(
          `CBT policy updated ("${updated.replace('_', ' ')}", Invigilator Verification: ${updatedVerification ? 'Required' : 'Optional'}).`
        );
      }
    } catch (err: any) {
      setError(err?.message || 'Failed to update publishing policy.');
    } finally {
      setSaving(false);
    }
  };

  const hasDirtyChanges = selectedPolicy !== activePolicy || selectedVerification !== activeVerification;

  // Loading state
  if (authLoading) {
    return (
      <div style={{ padding: '4rem', textAlign: 'center', color: 'var(--text-secondary)' }}>
        <Loader2 className="animate-spin" size={32} style={{ margin: '0 auto 1rem' }} />
        <p>Loading session and workspace...</p>
      </div>
    );
  }

  // Unauthorized state (Role Gating)
  if (!isAdmin) {
    return (
      <main style={{ minHeight: '100vh', padding: '2rem', maxWidth: '800px', margin: '4rem auto', textAlign: 'center' }}>
        <div className="glass-panel" style={{ padding: '3rem 2rem', borderRadius: '16px' }}>
          <Shield size={48} color="var(--danger, #EF4444)" style={{ margin: '0 auto 1rem' }} />
          <h2 style={{ fontSize: '1.5rem', fontWeight: 800, marginBottom: '0.75rem' }}>
            Administrative Authority Required
          </h2>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.95rem', maxWidth: '500px', margin: '0 auto 1.5rem', lineHeight: 1.6 }}>
            Only platform Super Administrators, Tenant Administrators, and School Administrators can modify examination publishing policies.
          </p>
          <button
            onClick={() => router.push('/dashboard/cbt/exams')}
            className="btn-primary"
            style={{ padding: '0.75rem 1.5rem', display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}
          >
            <BookOpen size={16} />
            <span>Return to CBT Studio</span>
          </button>
        </div>
      </main>
    );
  }

  return (
    <main
      data-testid="cbt-settings-page"
      style={{
        minHeight: '100vh',
        padding: '1.5rem',
        maxWidth: '1000px',
        margin: '0 auto',
        display: 'flex',
        flexDirection: 'column',
        gap: '1.5rem',
      }}
    >
      {/* Header */}
      <header
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '1rem',
          borderBottom: '1px solid var(--border-subtle)',
          paddingBottom: '1.25rem',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
          <button
            onClick={() => router.push('/dashboard/cbt/exams')}
            className="btn-secondary"
            style={{ padding: '0.5rem 0.75rem', display: 'flex', alignItems: 'center', gap: '0.4rem', borderRadius: '8px' }}
            title="Back to CBT Studio"
          >
            <ArrowLeft size={16} />
            <span>CBT Studio</span>
          </button>
          <div>
            <h1 style={{ fontSize: '1.5rem', fontWeight: 800, display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
              <ShieldCheck size={24} color="#D2AD36" />
              CBT Publishing <span className="gold-gradient-text">Policy &amp; Settings</span>
            </h1>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
              Configure examination publication governance and review requirements &bull; {schoolName}
            </p>
          </div>
        </div>

        <button
          onClick={() => router.push('/dashboard/cbt/approvals')}
          className="btn-secondary"
          style={{ padding: '0.6rem 1rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}
        >
          <UserCheck size={16} color="var(--teal-accent)" />
          <span>Approval Queue</span>
        </button>
      </header>

      {/* Banners */}
      {successMessage && (
        <div
          data-testid="settings-success-banner"
          style={{
            padding: '0.85rem 1.25rem',
            borderRadius: '10px',
            background: 'rgba(16, 185, 129, 0.15)',
            border: '1px solid var(--success)',
            color: '#A7F3D0',
            display: 'flex',
            alignItems: 'center',
            gap: '0.6rem',
            fontSize: '0.9rem',
          }}
        >
          <CheckCircle2 size={18} color="var(--success)" />
          <span>{successMessage}</span>
        </div>
      )}

      {error && (
        <div
          data-testid="settings-error-banner"
          style={{
            padding: '0.85rem 1.25rem',
            borderRadius: '10px',
            background: 'var(--danger-bg)',
            border: '1px solid var(--danger)',
            color: 'var(--danger-text)',
            display: 'flex',
            alignItems: 'center',
            gap: '0.6rem',
            fontSize: '0.9rem',
          }}
        >
          <AlertOctagon size={18} />
          <span>{error}</span>
        </div>
      )}

      {/* Main Settings Card */}
      {loading ? (
        <div style={{ padding: '4rem', textAlign: 'center', color: 'var(--text-secondary)' }}>
          <Loader2 className="animate-spin" size={32} style={{ margin: '0 auto 1rem' }} />
          <p>Retrieving school CBT publishing configuration...</p>
        </div>
      ) : (
        <div className="glass-panel" style={{ padding: '2rem', borderRadius: '14px', display: 'flex', flexDirection: 'column', gap: '1.75rem' }}>
          {/* Status Overview Header */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
            <div>
              <span style={{ fontSize: '0.75rem', fontWeight: 700, color: '#D2AD36', textTransform: 'uppercase' }}>
                Governance Mode
              </span>
              <h2 style={{ fontSize: '1.25rem', fontWeight: 800, marginTop: '0.2rem' }}>
                Examination Publication Policy
              </h2>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
              <span
                data-testid="current-policy-badge"
                style={{
                  padding: '4px 10px',
                  borderRadius: '6px',
                  fontSize: '0.8rem',
                  fontWeight: 700,
                  background: activePolicy === 'REQUIRE_APPROVAL' ? 'rgba(96, 165, 250, 0.15)' : 'rgba(52, 211, 153, 0.15)',
                  color: activePolicy === 'REQUIRE_APPROVAL' ? '#60A5FA' : '#34D399',
                  border: `1px solid ${activePolicy === 'REQUIRE_APPROVAL' ? 'rgba(96, 165, 250, 0.3)' : 'rgba(52, 211, 153, 0.3)'}`,
                }}
              >
                {activePolicy === 'REQUIRE_APPROVAL' ? 'APPROVAL REQUIRED' : 'DIRECT PUBLISH'}
              </span>
              {isDefault && (
                <span
                  style={{
                    padding: '4px 8px',
                    borderRadius: '6px',
                    fontSize: '0.75rem',
                    background: 'rgba(255, 255, 255, 0.08)',
                    color: 'var(--text-secondary)',
                  }}
                >
                  Platform Default
                </span>
              )}
            </div>
          </div>

          <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', lineHeight: 1.6 }}>
            Select the publishing governance model enforced across all teachers and subject instructors in this school. Changes take effect immediately for future submissions and publications.
          </p>

          {/* Interactive Policy Cards */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '1.25rem' }}>
            {/* Card 1: DIRECT_PUBLISH */}
            <div
              data-testid="policy-card-direct-publish"
              onClick={() => setSelectedPolicy('DIRECT_PUBLISH')}
              style={{
                padding: '1.5rem',
                borderRadius: '12px',
                cursor: 'pointer',
                transition: 'all 0.2s ease',
                background: selectedPolicy === 'DIRECT_PUBLISH' ? 'rgba(13, 148, 136, 0.12)' : 'rgba(15, 23, 42, 0.6)',
                border: selectedPolicy === 'DIRECT_PUBLISH' ? '2px solid var(--teal-accent)' : '1px solid var(--border-subtle)',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.75rem',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <Zap size={20} color={selectedPolicy === 'DIRECT_PUBLISH' ? 'var(--teal-accent)' : 'var(--text-muted)'} />
                  <h3 style={{ fontSize: '1.05rem', fontWeight: 700 }}>Direct Publish Mode</h3>
                </div>
                <div
                  style={{
                    width: '20px',
                    height: '20px',
                    borderRadius: '50%',
                    border: selectedPolicy === 'DIRECT_PUBLISH' ? '6px solid var(--teal-accent)' : '2px solid var(--border-subtle)',
                    background: 'transparent',
                  }}
                />
              </div>

              <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', lineHeight: 1.5, margin: 0 }}>
                Teachers holding active primary subject assignments can directly publish validated draft examinations to candidates without prior administrative clearance.
              </p>

              <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap', marginTop: 'auto', paddingTop: '0.5rem' }}>
                <span style={{ fontSize: '0.7rem', padding: '2px 6px', borderRadius: '4px', background: 'rgba(255, 255, 255, 0.05)', color: 'var(--text-muted)' }}>
                  Immediate Student Sitting
                </span>
                <span style={{ fontSize: '0.7rem', padding: '2px 6px', borderRadius: '4px', background: 'rgba(255, 255, 255, 0.05)', color: 'var(--text-muted)' }}>
                  Automated Mark Checks
                </span>
              </div>
            </div>

            {/* Card 2: REQUIRE_APPROVAL */}
            <div
              data-testid="policy-card-require-approval"
              onClick={() => setSelectedPolicy('REQUIRE_APPROVAL')}
              style={{
                padding: '1.5rem',
                borderRadius: '12px',
                cursor: 'pointer',
                transition: 'all 0.2s ease',
                background: selectedPolicy === 'REQUIRE_APPROVAL' ? 'rgba(217, 119, 6, 0.12)' : 'rgba(15, 23, 42, 0.6)',
                border: selectedPolicy === 'REQUIRE_APPROVAL' ? '2px solid var(--gold-primary)' : '1px solid var(--border-subtle)',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.75rem',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <ShieldCheck size={20} color={selectedPolicy === 'REQUIRE_APPROVAL' ? 'var(--gold-primary)' : 'var(--text-muted)'} />
                  <h3 style={{ fontSize: '1.05rem', fontWeight: 700 }}>Administrative Approval Required</h3>
                </div>
                <div
                  style={{
                    width: '20px',
                    height: '20px',
                    borderRadius: '50%',
                    border: selectedPolicy === 'REQUIRE_APPROVAL' ? '6px solid var(--gold-primary)' : '2px solid var(--border-subtle)',
                    background: 'transparent',
                  }}
                />
              </div>

              <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', lineHeight: 1.5, margin: 0 }}>
                Examinations must be submitted to the administrative queue. An independent administrator must review and approve each test before it can be published to candidates.
              </p>

              <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap', marginTop: 'auto', paddingTop: '0.5rem' }}>
                <span style={{ fontSize: '0.7rem', padding: '2px 6px', borderRadius: '4px', background: 'rgba(255, 255, 255, 0.05)', color: 'var(--text-muted)' }}>
                  Strict Separation of Duties
                </span>
                <span style={{ fontSize: '0.7rem', padding: '2px 6px', borderRadius: '4px', background: 'rgba(255, 255, 255, 0.05)', color: 'var(--text-muted)' }}>
                  Two-Step Governance
                </span>
                <span style={{ fontSize: '0.7rem', padding: '2px 6px', borderRadius: '4px', background: 'rgba(255, 255, 255, 0.05)', color: 'var(--text-muted)' }}>
                  Return for Correction
                </span>
              </div>
            </div>
          </div>

          {/* Invigilator Identity Verification Policy */}
          <div
            data-testid="invigilator-verification-toggle"
            onClick={() => setSelectedVerification((prev) => !prev)}
            style={{
              marginTop: '1.25rem',
              padding: '1.25rem',
              borderRadius: '12px',
              cursor: 'pointer',
              background: selectedVerification ? 'rgba(16, 185, 129, 0.1)' : 'rgba(15, 23, 42, 0.5)',
              border: selectedVerification ? '2px solid #10B981' : '1px solid var(--border-subtle)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '1rem',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.75rem' }}>
              <UserCheck size={20} color={selectedVerification ? '#10B981' : 'var(--text-muted)'} style={{ marginTop: '2px', flexShrink: 0 }} />
              <div>
                <div style={{ fontWeight: 700, fontSize: '0.98rem' }}>
                  Require Invigilator Identity Verification for Formal Examinations
                </div>
                <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', marginTop: '0.2rem', lineHeight: 1.45 }}>
                  When enabled, candidates must be checked in by an invigilator for each sitting before starting their attempt. Exams inherit this policy automatically unless explicitly overridden by an administrator.
                </div>
              </div>
            </div>
            <input
              type="checkbox"
              checked={selectedVerification}
              onChange={(e) => setSelectedVerification(e.target.checked)}
              onClick={(e) => e.stopPropagation()}
              style={{ width: '20px', height: '20px', cursor: 'pointer', flexShrink: 0 }}
            />
          </div>

          {/* Policy Invariant Safeguards Box */}
          <div
            style={{
              padding: '1.25rem',
              borderRadius: '10px',
              background: 'rgba(15, 23, 42, 0.75)',
              border: '1px solid var(--border-subtle)',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.6rem',
              fontSize: '0.85rem',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontWeight: 700, color: '#D2AD36' }}>
              <Info size={16} />
              <span>Policy Transition Safeguards</span>
            </div>
            <ul style={{ margin: 0, paddingLeft: '1.25rem', color: 'var(--text-secondary)', display: 'flex', flexDirection: 'column', gap: '0.35rem', lineHeight: 1.5 }}>
              <li>
                Switching to <strong>Administrative Approval Required</strong> does <em>not</em> unpublish or alter active published examinations. Existing draft examinations must be submitted for review before publishing.
              </li>
              <li>
                Switching to <strong>Direct Publish Mode</strong> does <em>not</em> automatically publish pending or approved draft examinations.
              </li>
              <li>
                <strong>Strict Anti-Self-Approval:</strong> When approval is required, an administrator who authored or submitted an examination cannot approve their own submission.
              </li>
            </ul>
          </div>

          {/* Audit / Update Metadata */}
          {lastUpdatedAt && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.8rem', color: 'var(--text-muted)' }}>
              <Clock size={14} />
              <span>Last updated: {lastUpdatedAt}</span>
              {lastUpdatedBy && <span>&bull; by User ID: {lastUpdatedBy}</span>}
            </div>
          )}

          {/* Save Action */}
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '1rem', borderTop: '1px solid var(--border-subtle)', paddingTop: '1.25rem' }}>
            <button
              onClick={() => setSelectedPolicy(activePolicy)}
              disabled={!hasDirtyChanges || saving}
              className="btn-secondary"
              style={{ padding: '0.65rem 1.25rem', opacity: hasDirtyChanges ? 1 : 0.5 }}
            >
              Reset
            </button>
            <button
              data-testid="save-policy-btn"
              onClick={handleSavePolicy}
              disabled={!hasDirtyChanges || saving}
              className="btn-primary"
              style={{
                padding: '0.65rem 1.5rem',
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
                opacity: hasDirtyChanges ? 1 : 0.5,
                cursor: hasDirtyChanges ? 'pointer' : 'not-allowed',
              }}
            >
              {saving ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
              <span>Save Policy Configuration</span>
            </button>
          </div>
        </div>
      )}
    </main>
  );
}

