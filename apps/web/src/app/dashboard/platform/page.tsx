'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/context/auth-context';
import { apiFetch } from '@/lib/api-client';
import {
  Building2,
  CreditCard,
  FileCheck2,
  ShieldCheck,
  RefreshCw,
  ArrowRight,
  CheckCircle2,
  Clock,
  AlertCircle,
  Shield,
} from 'lucide-react';

interface PlatformSchoolSummary {
  school: {
    id: string;
    name: string;
    code: string;
    status: string;
    createdAt: string;
  };
  tenant: {
    id: string;
    name: string;
    slug: string;
    status: string;
  };
  campusCount: number;
  invitation: {
    id: string;
    status: string;
    deliveryStatus: string;
    acceptedAt: string | null;
  } | null;
}

interface SchoolApplicationSummary {
  id: string;
  applicationNumber: string;
  schoolName: string;
  countryState: string;
  status: string;
  createdAt: string;
}

interface PlatformBillingOverview {
  totalSchoolsAssessed?: number;
  totalAssessedLiability?: number;
  totalConfirmedCollections?: number;
  totalOutstandingLiabilities?: number;
  totalOverRecoveriesAndSuspense?: number;
  totalDisputedAmount?: number;
  totalPendingRemittancesCount?: number;
  totalReconciliationExceptions?: number;
}

export default function PlatformOverviewPage() {
  const { user, isLoading: authLoading } = useAuth();
  const isSuperAdmin = user?.platformRole === 'SUPER_ADMIN';
  const isPlatformAdmin =
    user?.platformRole === 'SUPER_ADMIN' || user?.platformRole === 'PLATFORM_OPERATOR';

  const [loading, setLoading] = useState(true);
  const [schools, setSchools] = useState<PlatformSchoolSummary[]>([]);
  const [applications, setApplications] = useState<SchoolApplicationSummary[]>([]);
  const [billingOverview, setBillingOverview] = useState<PlatformBillingOverview | null>(null);
  const [commercialPolicy, setCommercialPolicy] = useState<any>(null);
  const [policyAudits, setPolicyAudits] = useState<any[]>([]);
  const [error, setError] = useState<string | null>(null);

  const loadPlatformOverview = useCallback(async () => {
    if (!isPlatformAdmin) {
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const [schoolsRes, appsRes, billingRes, policyRes, auditsRes] = await Promise.allSettled([
        isSuperAdmin ? apiFetch<PlatformSchoolSummary[]>('api/v1/platform/schools') : Promise.resolve(null),
        isSuperAdmin ? apiFetch<SchoolApplicationSummary[]>('api/v1/platform/school-applications') : Promise.resolve(null),
        apiFetch<PlatformBillingOverview>('api/v1/finance/platform-billing/platform/overview'),
        apiFetch<any>('api/v1/finance/commercial/policy'),
        apiFetch<any[]>('api/v1/finance/commercial/policy/audits'),
      ]);

      if (schoolsRes.status === 'fulfilled' && schoolsRes.value && Array.isArray((schoolsRes.value as any).data)) {
        setSchools((schoolsRes.value as any).data);
      } else {
        setSchools([]);
      }

      if (appsRes.status === 'fulfilled' && appsRes.value && Array.isArray((appsRes.value as any).data)) {
        setApplications((appsRes.value as any).data);
      } else {
        setApplications([]);
      }

      if (billingRes.status === 'fulfilled' && billingRes.value) {
        const b = billingRes.value as any;
        setBillingOverview(b?.data || b);
      } else {
        setBillingOverview(null);
      }

      if (policyRes.status === 'fulfilled' && policyRes.value) {
        setCommercialPolicy((policyRes.value as any).data || policyRes.value);
      } else {
        setCommercialPolicy(null);
      }

      if (auditsRes.status === 'fulfilled' && auditsRes.value) {
        const list = (auditsRes.value as any).data || auditsRes.value;
        setPolicyAudits(Array.isArray(list) ? list : []);
      } else {
        setPolicyAudits([]);
      }
    } catch (err: any) {
      setError(err.message || 'Failed to load platform governance metrics.');
    } finally {
      setLoading(false);
    }
  }, [isPlatformAdmin, isSuperAdmin]);

  useEffect(() => {
    if (!authLoading) {
      loadPlatformOverview();
    }
  }, [authLoading, loadPlatformOverview]);

  if (authLoading) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '50vh' }}>
        <p style={{ color: 'var(--dash-text-muted)', fontSize: '0.9rem' }}>
          Loading CortexEdu Platform Administration...
        </p>
      </div>
    );
  }

  if (!isPlatformAdmin) {
    return (
      <div className="dash-card" style={{ maxWidth: '640px', margin: '2rem auto', padding: '2rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', color: '#FCA5A5', marginBottom: '0.5rem' }}>
          <Shield size={20} />
          <h1 style={{ fontSize: '1.15rem', fontWeight: 700, margin: 0 }}>Platform Administrator Access Required</h1>
        </div>
        <p style={{ color: 'var(--dash-text-muted)', fontSize: '0.88rem', margin: 0 }}>
          Only CortexEdu Platform Super Administrators and Platform Operators may access platform-wide governance views.
        </p>
      </div>
    );
  }

  const activeSchoolsCount = schools.filter((s) => s.school?.status === 'ACTIVE').length;
  const acceptedInvitesCount = schools.filter((s) => s.invitation?.status === 'ACCEPTED').length;
  const pendingInvitesCount = schools.filter(
    (s) => s.invitation && s.invitation.status !== 'ACCEPTED'
  ).length;
  const pendingApps = applications.filter(
    (a) => a.status === 'PENDING_REVIEW' || a.status === 'INFO_REQUESTED'
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      {/* Top Header */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '1rem',
          paddingBottom: '0.75rem',
          borderBottom: '1px solid var(--dash-border)',
        }}
      >
        <div>
          <h1 style={{ fontSize: '1.3rem', fontWeight: 800, color: 'var(--dash-text)', display: 'flex', alignItems: 'center', gap: '0.6rem', margin: 0 }}>
            CortexEdu Platform Overview
            <span
              style={{
                fontSize: '0.7rem',
                fontWeight: 700,
                padding: '0.15rem 0.6rem',
                borderRadius: '9999px',
                background: 'rgba(210, 173, 54, 0.16)',
                border: '1px solid rgba(210, 173, 54, 0.35)',
                color: '#D2AD36',
              }}
            >
              PLATFORM GOVERNANCE
            </span>
          </h1>
          <p style={{ fontSize: '0.78rem', color: 'var(--dash-text-subtle)', marginTop: '0.25rem', marginBottom: 0 }}>
            Multi-school onboarding, provisioning status, platform billing reconciliation, and commercial policy oversight.
          </p>
        </div>

        <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap', alignItems: 'center' }}>
          <button
            type="button"
            onClick={loadPlatformOverview}
            className="btn-secondary"
            style={{ width: 'auto', padding: '0.45rem 0.85rem', fontSize: '0.78rem', display: 'flex', alignItems: 'center', gap: '0.35rem' }}
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
            <span>Refresh</span>
          </button>

          <Link
            href="/dashboard/finance/platform-billing"
            style={{
              padding: '0.45rem 0.9rem',
              borderRadius: '0.5rem',
              fontSize: '0.78rem',
              fontWeight: 700,
              background: 'rgba(210, 173, 54, 0.16)',
              border: '1px solid #D2AD36',
              color: '#D2AD36',
              textDecoration: 'none',
              display: 'flex',
              alignItems: 'center',
              gap: '0.4rem',
            }}
          >
            <CreditCard size={14} />
            <span>Open Platform Billing</span>
          </Link>
        </div>
      </div>

      {error && (
        <div
          style={{
            padding: '0.85rem 1rem',
            borderRadius: '8px',
            background: 'rgba(239, 68, 68, 0.14)',
            border: '1px solid rgba(239, 68, 68, 0.4)',
            color: '#FCA5A5',
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
            fontSize: '0.84rem',
          }}
        >
          <AlertCircle size={16} />
          <span>{error}</span>
        </div>
      )}

      {/* Platform KPI Row */}
      <div className="dash-kpi-grid">
        <Link href="/dashboard/platform/schools" style={{ textDecoration: 'none' }}>
          <div className="dash-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.75rem', color: 'var(--dash-text-subtle)', fontWeight: 600, marginBottom: '0.5rem' }}>
              <span>Registered Schools</span>
              <Building2 size={15} color="#D2AD36" />
            </div>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: '0.5rem' }}>
              <span style={{ fontSize: '1.65rem', fontWeight: 800, color: 'var(--dash-text)' }}>
                {loading ? '...' : schools.length}
              </span>
              <span style={{ fontSize: '0.72rem', fontWeight: 700, color: '#34D399' }}>
                {activeSchoolsCount} active
              </span>
            </div>
            <div style={{ marginTop: '0.55rem', paddingTop: '0.45rem', borderTop: '1px solid var(--dash-border)', fontSize: '0.7rem', color: 'var(--dash-text-muted)' }}>
              {acceptedInvitesCount} admin activated • {pendingInvitesCount} invitation pending
            </div>
          </div>
        </Link>

        <Link href="/dashboard/platform/applications" style={{ textDecoration: 'none' }}>
          <div className="dash-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.75rem', color: 'var(--dash-text-subtle)', fontWeight: 600, marginBottom: '0.5rem' }}>
              <span>School Applications</span>
              <FileCheck2 size={15} color="#FBBF24" />
            </div>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: '0.5rem' }}>
              <span style={{ fontSize: '1.65rem', fontWeight: 800, color: 'var(--dash-text)' }}>
                {loading ? '...' : pendingApps.length}
              </span>
              <span style={{ fontSize: '0.72rem', fontWeight: 700, color: '#FCD34D' }}>
                awaiting review
              </span>
            </div>
            <div style={{ marginTop: '0.55rem', paddingTop: '0.45rem', borderTop: '1px solid var(--dash-border)', fontSize: '0.7rem', color: 'var(--dash-text-muted)' }}>
              {applications.length} total submitted onboarding applications
            </div>
          </div>
        </Link>

        <Link href="/dashboard/finance/platform-billing" style={{ textDecoration: 'none' }}>
          <div className="dash-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.75rem', color: 'var(--dash-text-subtle)', fontWeight: 600, marginBottom: '0.5rem' }}>
              <span>Platform Billing &amp; Recovery</span>
              <CreditCard size={15} color="#34D399" />
            </div>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: '0.5rem' }}>
              <span style={{ fontSize: '1.5rem', fontWeight: 800, color: 'var(--dash-text)' }}>
                ₦{Number(billingOverview?.totalConfirmedCollections || 0).toLocaleString()}
              </span>
            </div>
            <div style={{ marginTop: '0.55rem', paddingTop: '0.45rem', borderTop: '1px solid var(--dash-border)', fontSize: '0.7rem', color: 'var(--dash-text-muted)' }}>
              Outstanding: ₦{Number(billingOverview?.totalOutstandingLiabilities || 0).toLocaleString()} • {billingOverview?.totalPendingRemittancesCount || 0} pending claims
            </div>
          </div>
        </Link>

        <a href="#commercial-governance" style={{ textDecoration: 'none' }}>
          <div className="dash-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.75rem', color: 'var(--dash-text-subtle)', fontWeight: 600, marginBottom: '0.5rem' }}>
              <span>Commercial Policy Governance</span>
              <ShieldCheck size={15} color="#93C5FD" />
            </div>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: '0.5rem' }}>
              <span style={{ fontSize: '1.5rem', fontWeight: 800, color: 'var(--dash-text)' }}>
                v{commercialPolicy?.policyVersion || 1}
              </span>
              <span style={{ fontSize: '0.72rem', fontWeight: 700, color: '#93C5FD' }}>
                ₦{Number(commercialPolicy?.feePerStudent || 0).toLocaleString()} / child
              </span>
            </div>
            <div style={{ marginTop: '0.55rem', paddingTop: '0.45rem', borderTop: '1px solid var(--dash-border)', fontSize: '0.7rem', color: 'var(--dash-text-muted)' }}>
              {policyAudits.length} recorded policy audit entries
            </div>
          </div>
        </a>
      </div>

      {/* Schools Registry & Applications Queue Summary */}
      <div className="dash-split-grid">
        {isSuperAdmin && (
          <div className="dash-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
              <div>
                <h3 style={{ fontSize: '0.9rem', fontWeight: 700, color: 'var(--dash-text)', margin: 0 }}>
                  Provisioned Schools &amp; Admin Invitations
                </h3>
                <p style={{ fontSize: '0.72rem', color: 'var(--dash-text-subtle)', margin: '0.15rem 0 0' }}>
                  Platform registry status without school-internal operational data
                </p>
              </div>
              <Link href="/dashboard/platform/schools" style={{ fontSize: '0.74rem', color: '#D2AD36', textDecoration: 'none', display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
                <span>Manage Schools</span>
                <ArrowRight size={13} />
              </Link>
            </div>

            {schools.length === 0 ? (
              <p style={{ fontSize: '0.78rem', color: 'var(--dash-text-muted)' }}>No provisioned schools returned.</p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                {schools.slice(0, 6).map((item) => (
                  <div
                    key={item.school.id}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: '0.75rem',
                      padding: '0.55rem 0.75rem',
                      borderRadius: '8px',
                      background: 'var(--dash-surface)',
                      border: '1px solid var(--dash-border)',
                    }}
                  >
                    <div>
                      <div style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--dash-text)' }}>
                        {item.school.name} <span style={{ color: '#D2AD36', fontFamily: 'monospace' }}>({item.school.code})</span>
                      </div>
                      <div style={{ fontSize: '0.7rem', color: 'var(--dash-text-subtle)' }}>
                        Tenant: {item.tenant?.name} &bull; {item.campusCount} {item.campusCount === 1 ? 'campus' : 'campuses'}
                      </div>
                    </div>
                    <div style={{ textAlign: 'right' }}>
                      <span
                        style={{
                          fontSize: '0.65rem',
                          fontWeight: 700,
                          padding: '0.15rem 0.45rem',
                          borderRadius: '9999px',
                          background: item.school.status === 'ACTIVE' ? 'rgba(3, 151, 113, 0.16)' : 'rgba(245, 158, 11, 0.16)',
                          color: item.school.status === 'ACTIVE' ? '#34D399' : '#FCD34D',
                        }}
                      >
                        {item.school.status}
                      </span>
                      <div style={{ fontSize: '0.68rem', color: 'var(--dash-text-muted)', marginTop: '0.2rem', display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '0.25rem' }}>
                        {item.invitation?.status === 'ACCEPTED' ? (
                          <>
                            <CheckCircle2 size={11} color="#34D399" />
                            <span>Admin Activated</span>
                          </>
                        ) : item.invitation ? (
                          <>
                            <Clock size={11} color="#FCD34D" />
                            <span>Invite: {item.invitation.status}</span>
                          </>
                        ) : (
                          <span>Legacy / Manual Setup</span>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        <div className="dash-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
            <div>
              <h3 style={{ fontSize: '0.9rem', fontWeight: 700, color: 'var(--dash-text)', margin: 0 }}>
                Onboarding Queue &amp; Billing Indicators
              </h3>
              <p style={{ fontSize: '0.72rem', color: 'var(--dash-text-subtle)', margin: '0.15rem 0 0' }}>
                Public school onboarding review and platform reconciliation status
              </p>
            </div>
            {isSuperAdmin && (
              <Link href="/dashboard/platform/applications" style={{ fontSize: '0.74rem', color: '#D2AD36', textDecoration: 'none', display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
                <span>Review Applications</span>
                <ArrowRight size={13} />
              </Link>
            )}
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '0.65rem', marginBottom: '0.85rem' }}>
            <div style={{ padding: '0.65rem', borderRadius: '8px', background: 'var(--dash-surface)', border: '1px solid var(--dash-border)' }}>
              <div style={{ fontSize: '0.68rem', color: 'var(--dash-text-subtle)' }}>OPEN SUSPENSE</div>
              <div style={{ fontSize: '0.95rem', fontWeight: 700, color: '#DDD6FE', marginTop: '0.15rem' }}>
                ₦{Number(billingOverview?.totalOverRecoveriesAndSuspense || 0).toLocaleString()}
              </div>
            </div>
            <div style={{ padding: '0.65rem', borderRadius: '8px', background: 'var(--dash-surface)', border: '1px solid var(--dash-border)' }}>
              <div style={{ fontSize: '0.68rem', color: 'var(--dash-text-subtle)' }}>DISPUTES &amp; EXCEPTIONS</div>
              <div style={{ fontSize: '0.95rem', fontWeight: 700, color: '#FCD34D', marginTop: '0.15rem' }}>
                ₦{Number(billingOverview?.totalDisputedAmount || 0).toLocaleString()} ({billingOverview?.totalReconciliationExceptions || 0} exc)
              </div>
            </div>
          </div>

          {isSuperAdmin && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
              {pendingApps.length === 0 ? (
                <p style={{ fontSize: '0.76rem', color: 'var(--dash-text-muted)', margin: 0 }}>
                  Zero pending public school applications awaiting review.
                </p>
              ) : (
                pendingApps.slice(0, 4).map((app) => (
                  <div
                    key={app.id}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      padding: '0.5rem 0.7rem',
                      borderRadius: '8px',
                      background: 'var(--dash-surface)',
                      border: '1px solid var(--dash-border)',
                      fontSize: '0.76rem',
                    }}
                  >
                    <div>
                      <strong style={{ color: 'var(--dash-text)' }}>{app.schoolName}</strong>
                      <span style={{ color: 'var(--dash-text-subtle)', marginLeft: '0.4rem' }}>({app.applicationNumber})</span>
                    </div>
                    <span style={{ color: '#FCD34D', fontWeight: 700, fontSize: '0.68rem' }}>{app.status}</span>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </div>

      {/* Commercial Policy Governance & Audit History */}
      <div id="commercial-governance" className="dash-card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem', marginBottom: '0.75rem' }}>
          <div>
            <h3 style={{ fontSize: '0.9rem', fontWeight: 700, color: 'var(--dash-text)', margin: 0 }}>
              Platform Commercial Policy &amp; Audit Trail
            </h3>
            <p style={{ fontSize: '0.72rem', color: 'var(--dash-text-subtle)', margin: '0.15rem 0 0' }}>
              Active pricing version: v{commercialPolicy?.policyVersion || 1} &bull; Billing frequency: {commercialPolicy?.billingFrequency || 'TERMLY'} &bull; Recovery: {commercialPolicy?.recoveryMethod || 'TUITION_COLLECTION_FIRST'}
            </p>
          </div>
          <Link
            href="/dashboard/finance/platform-billing"
            style={{ fontSize: '0.74rem', color: '#D2AD36', textDecoration: 'none', fontWeight: 600 }}
          >
            Platform Billing Console &rarr;
          </Link>
        </div>

        {policyAudits.length === 0 ? (
          <p style={{ fontSize: '0.76rem', color: 'var(--dash-text-muted)', margin: 0 }}>
            No policy audit changes recorded.
          </p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
            {policyAudits.slice(0, 5).map((audit: any) => (
              <div
                key={audit.id}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: '1rem',
                  padding: '0.5rem 0.75rem',
                  borderRadius: '8px',
                  background: 'var(--dash-surface)',
                  border: '1px solid var(--dash-border)',
                  fontSize: '0.76rem',
                }}
              >
                <div>
                  <strong style={{ color: 'var(--dash-text)' }}>{audit.changeReason || 'Policy update'}</strong>
                  <div style={{ fontSize: '0.68rem', color: 'var(--dash-text-subtle)' }}>
                    Actor: {audit.admin?.email || audit.adminId}
                  </div>
                </div>
                <span style={{ fontSize: '0.7rem', color: 'var(--dash-text-muted)', whiteSpace: 'nowrap' }}>
                  {audit.createdAt ? new Date(audit.createdAt).toLocaleString() : ''}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
