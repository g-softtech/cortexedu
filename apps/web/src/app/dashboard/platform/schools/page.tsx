'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useAuth } from '@/context/auth-context';
import { normalizeSupportSessionResponse } from '@/components/support-access-banner';
import { apiFetch } from '@/lib/api-client';
import {
  Building2,
  Plus,
  RefreshCw,
  Copy,
  CheckCircle2,
  AlertCircle,
  Shield,
  Send,
  X,
  Clock,
  Mail,
} from 'lucide-react';
import { SchoolApplicationsPanel } from '@/components/platform/school-applications-panel';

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
  primaryCampus: {
    id: string;
    name: string;
    code: string;
    status: string;
  } | null;
  campusCount: number;
  initialAdmin: {
    id: string;
    email: string;
    firstName: string;
    lastName: string;
    isActive: boolean;
  } | null;
  invitation: {
    id: string;
    status: string;
    expiresAt: string;
    acceptedAt: string | null;
    revokedAt: string | null;
    deliveryStatus: string;
    deliveryAttempts: number;
    lastDeliveryAttemptAt: string | null;
    lastDeliveryError: string | null;
    deliveryProvider: string | null;
  } | null;
  oneTimeActivation?: {
    activationPath: string;
    expiresAt: string;
  };
}

function generateUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export default function PlatformSchoolsPage() {
  const { user, isLoading: authLoading } = useAuth();
  const isSuperAdmin = user?.platformRole === 'SUPER_ADMIN';

  const [schools, setSchools] = useState<PlatformSchoolSummary[]>([]);
  const [activeTab, setActiveTab] = useState<'schools' | 'applications'>('schools');
  const [loading, setLoading] = useState(true);

  const [renameTenantTarget, setRenameTenantTarget] = useState<{ id: string; name: string; slug: string } | null>(null);
  const [renameTenantName, setRenameTenantName] = useState('');
  const [renameError, setRenameError] = useState<string | null>(null);
  const [renameSubmitting, setRenameSubmitting] = useState(false);

  const [addSchoolTenantTarget, setAddSchoolTenantTarget] = useState<{ id: string; name: string; slug: string } | null>(null);
  const [addSchoolForm, setAddSchoolForm] = useState({
    schoolName: '',
    schoolCode: '',
    primaryCampusName: 'Main Campus',
    primaryCampusCode: 'MAIN',
    adminFirstName: '',
    adminLastName: '',
    adminEmail: '',
  });
  const [addSchoolError, setAddSchoolError] = useState<string | null>(null);
  const [addSchoolSubmitting, setAddSchoolSubmitting] = useState(false);
  const [addSchoolIdempotencyKey, setAddSchoolIdempotencyKey] = useState('');

  const updateAddSchoolForm = (patch: Partial<typeof addSchoolForm>) => {
    setAddSchoolForm((prev) => ({ ...prev, ...patch }));
    setAddSchoolIdempotencyKey(generateUuid());
  };
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [oneTimeLink, setOneTimeLink] = useState<{ schoolName: string; url: string; expiresAt: string } | null>(null);
  const [copied, setCopied] = useState(false);

  // Modal state
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [supportTarget, setSupportTarget] = useState<{ id: string; name: string; code: string } | null>(null);
  const [supportReason, setSupportReason] = useState('');
  const [supportLoading, setSupportLoading] = useState(false);
  const [supportError, setSupportError] = useState('');
  const [modalError, setModalError] = useState<string | null>(null);
  const [idempotencyKey, setIdempotencyKey] = useState(() => generateUuid());
  const [tenantName, setTenantName] = useState('');
  const [tenantSlug, setTenantSlug] = useState('');
  const [schoolName, setSchoolName] = useState('');
  const [schoolCode, setSchoolCode] = useState('');
  const [primaryCampusName, setPrimaryCampusName] = useState('Main Campus');
  const [primaryCampusCode, setPrimaryCampusCode] = useState('MAIN');
  const [adminFirstName, setAdminFirstName] = useState('');
  const [adminLastName, setAdminLastName] = useState('');
  const [adminEmail, setAdminEmail] = useState('');

  const loadSchools = useCallback(async () => {
    if (!isSuperAdmin) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<PlatformSchoolSummary[]>('api/v1/platform/schools');
      if (res.success && Array.isArray(res.data)) {
        setSchools(res.data);
      } else {
        setError(res.message || 'Failed to load platform schools.');
      }
    } catch (err: any) {
      setError(err.message || 'Failed to load platform schools.');
    } finally {
      setLoading(false);
    }
  }, [isSuperAdmin]);

  useEffect(() => {
    if (!authLoading) {
      loadSchools();
    }
  }, [authLoading, loadSchools]);

  const handleOpenModal = () => {
    setModalError(null);
    setIdempotencyKey(generateUuid());
    setTenantName('');
    setTenantSlug('');
    setSchoolName('');
    setSchoolCode('');
    setPrimaryCampusName('Main Campus');
    setPrimaryCampusCode('MAIN');
    setAdminFirstName('');
    setAdminLastName('');
    setAdminEmail('');
    setIsModalOpen(true);
  };

  const handleProvision = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setModalError(null);
    setSuccessMsg(null);
    try {
      const res = await apiFetch<PlatformSchoolSummary & { alreadyProvisioned?: boolean }>(
        'api/v1/platform/schools',
        {
          method: 'POST',
          body: JSON.stringify({
            idempotencyKey,
            tenantName,
            tenantSlug,
            schoolName,
            schoolCode,
            primaryCampusName,
            primaryCampusCode,
            adminFirstName,
            adminLastName,
            adminEmail,
          }),
        }
      );

      if (!res.success || !res.data) {
        setModalError(res.message || 'Failed to provision school.');
        return;
      }

      setIsModalOpen(false);
      setSuccessMsg(
        res.data.alreadyProvisioned
          ? `Idempotent replay: ${res.data.school.name} was already provisioned.`
          : `Provisioned ${res.data.school.name} and created initial School Admin invitation.`
      );

      if (res.data.oneTimeActivation?.activationPath) {
        const origin = typeof window !== 'undefined' ? window.location.origin : '';
        setOneTimeLink({
          schoolName: res.data.school.name,
          url: `${origin}${res.data.oneTimeActivation.activationPath}`,
          expiresAt: res.data.oneTimeActivation.expiresAt,
        });
      }
      await loadSchools();
    } catch (err: any) {
      setModalError(err.message || 'Failed to provision school.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleResend = async (schoolId: string) => {
    setError(null);
    setSuccessMsg(null);
    try {
      const res = await apiFetch<PlatformSchoolSummary>(
        `api/v1/platform/schools/${schoolId}/admin-invitation/resend`,
        { method: 'POST' }
      );
      if (res.success && res.data) {
        setSuccessMsg(`Issued fresh activation invitation for ${res.data.school.name}.`);
        if (res.data.oneTimeActivation?.activationPath) {
          const origin = typeof window !== 'undefined' ? window.location.origin : '';
          setOneTimeLink({
            schoolName: res.data.school.name,
            url: `${origin}${res.data.oneTimeActivation.activationPath}`,
            expiresAt: res.data.oneTimeActivation.expiresAt,
          });
        }
        await loadSchools();
      } else {
        setError(res.message || 'Failed to resend invitation.');
      }
    } catch (err: any) {
      setError(err.message || 'Failed to resend invitation.');
    }
  };

  const handleCopy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // Clipboard may be restricted in non-HTTPS contexts
    }
  };

  if (!authLoading && !isSuperAdmin) {
    return (
      <div className="glass-card" style={{ padding: '2rem', maxWidth: '640px', margin: '2rem auto' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', color: '#FCA5A5', marginBottom: '0.5rem' }}>
          <Shield size={20} />
          <h1 style={{ fontSize: '1.15rem', fontWeight: 700, margin: 0 }}>Platform Super Admin Required</h1>
        </div>
        <p style={{ color: 'var(--text-secondary)', margin: 0, fontSize: '0.9rem' }}>
          Only Platform Super Administrators can access CortexEdu platform school provisioning and tenant management.
        </p>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      <div
        className="glass-panel"
        style={{
          padding: '1.25rem 1.5rem',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '1rem',
          flexWrap: 'wrap',
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <Building2 size={20} style={{ color: 'var(--gold-glow)' }} />
            <h1 style={{ fontSize: '1.35rem', fontWeight: 800, margin: 0 }}>
              Platform School Management
            </h1>
          </div>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', margin: '0.25rem 0 0' }}>
            Manage organizations, provision schools and primary campuses, and administer initial School Administrator invitations.
          </p>
        </div>

        <div style={{ display: 'flex', gap: '0.6rem', alignItems: 'center' }}>
          <button onClick={loadSchools} className="btn-secondary" style={{ width: 'auto', padding: '0.55rem 0.9rem' }}>
            <RefreshCw size={15} />
            <span>Refresh</span>
          </button>
          <button
            data-testid="provision-school-btn"
            onClick={handleOpenModal}
            className="btn-primary"
            style={{ width: 'auto', padding: '0.55rem 1rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}
          >
            <Plus size={16} />
            <span>Provision New School</span>
          </button>
        </div>
      </div>

      <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
        <button
          type="button"
          onClick={() => setActiveTab('schools')}
          className={activeTab === 'schools' ? 'btn-primary' : 'btn-secondary'}
          style={{ width: 'auto', padding: '0.45rem 0.95rem', fontSize: '0.84rem' }}
        >
          Provisioned Schools ({schools.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('applications')}
          className={activeTab === 'applications' ? 'btn-primary' : 'btn-secondary'}
          style={{ width: 'auto', padding: '0.45rem 0.95rem', fontSize: '0.84rem' }}
        >
          School Applications
        </button>
      </div>

      {activeTab === 'applications' ? (
        <SchoolApplicationsPanel onApprovedSchool={loadSchools} />
      ) : (
        <>
      {error && (
        <div
          style={{
            padding: '0.85rem 1rem',
            borderRadius: '10px',
            background: 'rgba(239, 68, 68, 0.14)',
            border: '1px solid rgba(239, 68, 68, 0.4)',
            color: '#FCA5A5',
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
            fontSize: '0.88rem',
          }}
        >
          <AlertCircle size={16} />
          <span>{error}</span>
        </div>
      )}

      {successMsg && (
        <div
          style={{
            padding: '0.85rem 1rem',
            borderRadius: '10px',
            background: 'rgba(16, 185, 129, 0.14)',
            border: '1px solid rgba(16, 185, 129, 0.4)',
            color: '#6EE7B7',
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
            fontSize: '0.88rem',
          }}
        >
          <CheckCircle2 size={16} />
          <span>{successMsg}</span>
        </div>
      )}

      {oneTimeLink && (
        <div
          className="glass-card"
          style={{
            padding: '1rem 1.25rem',
            border: '1px solid rgba(245, 158, 11, 0.5)',
            background: 'rgba(245, 158, 11, 0.08)',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem', marginBottom: '0.5rem' }}>
            <strong style={{ fontSize: '0.92rem', color: 'var(--gold-glow)' }}>
              One-Time School Admin Activation Link — {oneTimeLink.schoolName}
            </strong>
            <button
              onClick={() => setOneTimeLink(null)}
              style={{ background: 'transparent', border: 'none', color: 'var(--text-secondary)', cursor: 'pointer' }}
              title="Dismiss"
            >
              <X size={16} />
            </button>
          </div>
          <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', margin: '0 0 0.6rem' }}>
            Copy and share this link securely with the initial School Administrator. It will not be shown again (expires{' '}
            {new Date(oneTimeLink.expiresAt).toLocaleString()}).
          </p>
          <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
            <code
              style={{
                flex: 1,
                padding: '0.55rem 0.75rem',
                borderRadius: '8px',
                background: 'rgba(10, 25, 47, 0.75)',
                color: '#E2E8F0',
                fontSize: '0.78rem',
                wordBreak: 'break-all',
              }}
            >
              {oneTimeLink.url}
            </code>
            <button
              onClick={() => handleCopy(oneTimeLink.url)}
              className="btn-secondary"
              style={{ width: 'auto', padding: '0.5rem 0.85rem', display: 'flex', alignItems: 'center', gap: '0.35rem' }}
            >
              <Copy size={14} />
              <span>{copied ? 'Copied' : 'Copy Link'}</span>
            </button>
          </div>
        </div>
      )}

      <div className="glass-panel" style={{ padding: '1.25rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
        {loading ? (
          <div style={{ padding: '1.5rem', textAlign: 'center', color: 'var(--text-secondary)' }}>
            Loading provisioned organizations and schools...
          </div>
        ) : schools.length === 0 ? (
          <div style={{ padding: '1.5rem', textAlign: 'center', color: 'var(--text-secondary)' }}>
            No organizations or schools provisioned yet.
          </div>
        ) : (
          Array.from(
            schools.reduce((map, row) => {
              const existing = map.get(row.tenant.id);
              if (existing) {
                existing.schools.push(row);
              } else {
                map.set(row.tenant.id, { tenant: row.tenant, schools: [row] });
              }
              return map;
            }, new Map<string, { tenant: PlatformSchoolSummary['tenant']; schools: PlatformSchoolSummary[] }>())
          ).map(([tenantId, org]) => (
            <div
              key={tenantId}
              className="glass-card"
              style={{
                padding: '1rem 1.25rem',
                border: '1px solid var(--border-subtle)',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.85rem',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: '0.75rem',
                  paddingBottom: '0.75rem',
                  borderBottom: '1px solid var(--border-subtle)',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
                  <div>
                    <div style={{ fontSize: '1rem', fontWeight: 700 }}>{org.tenant.name}</div>
                    <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                      Slug: <code>{org.tenant.slug}</code>
                    </div>
                  </div>
                  <span className="chip chip-slate">
                    {org.schools.length} {org.schools.length === 1 ? 'school' : 'schools'}
                  </span>
                </div>
                <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    onClick={() => {
                      setRenameTenantTarget(org.tenant);
                      setRenameTenantName(org.tenant.name);
                      setRenameError(null);
                    }}
                    className="btn-secondary"
                    style={{ width: 'auto', padding: '0.4rem 0.8rem', fontSize: '0.78rem' }}
                  >
                    Rename Org
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAddSchoolTenantTarget(org.tenant);
                      setAddSchoolIdempotencyKey(generateUuid());
                      setAddSchoolError(null);
                    }}
                    className="btn-secondary"
                    style={{ width: 'auto', padding: '0.4rem 0.8rem', fontSize: '0.78rem' }}
                  >
                    + Add School
                  </button>
                </div>
              </div>

              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.84rem' }}>
                  <thead>
                    <tr style={{ borderBottom: '1px solid var(--border-subtle)', textAlign: 'left', color: 'var(--text-secondary)' }}>
                      <th style={{ padding: '0.5rem' }}>School</th>
                      <th style={{ padding: '0.5rem' }}>Primary Campus</th>
                      <th style={{ padding: '0.5rem' }}>Initial School Admin</th>
                      <th style={{ padding: '0.5rem' }}>Activation</th>
                      <th style={{ padding: '0.5rem' }}>Delivery</th>
                      <th style={{ padding: '0.5rem' }}>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {org.schools.map((row) => (
                      <tr key={row.school.id} style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                        <td style={{ padding: '0.65rem 0.5rem' }}>
                          <div style={{ fontWeight: 700 }}>{row.school.name}</div>
                          <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>Code: {row.school.code}</div>
                        </td>
                        <td style={{ padding: '0.65rem 0.5rem' }}>
                          {row.primaryCampus ? (
                            <span>
                              {row.primaryCampus.name} ({row.primaryCampus.code})
                            </span>
                          ) : (
                            <span style={{ color: 'var(--text-secondary)' }}>—</span>
                          )}
                        </td>
                        <td style={{ padding: '0.65rem 0.5rem' }}>
                          {row.initialAdmin ? (
                            <div>
                              <div style={{ fontWeight: 600 }}>
                                {row.initialAdmin.firstName} {row.initialAdmin.lastName}
                              </div>
                              <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                                {row.initialAdmin.email}
                              </div>
                            </div>
                          ) : (
                            <span style={{ color: 'var(--text-secondary)' }}>Seeded / Legacy</span>
                          )}
                        </td>
                        <td style={{ padding: '0.65rem 0.5rem' }}>
                          {row.initialAdmin?.isActive ? (
                            <span className="chip chip-teal">ACTIVE</span>
                          ) : row.invitation ? (
                            <span className="chip chip-gold">{row.invitation.status}</span>
                          ) : (
                            <span className="chip chip-slate">—</span>
                          )}
                        </td>
                        <td style={{ padding: '0.65rem 0.5rem' }}>
                          {row.invitation ? (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.15rem' }}>
                              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem', fontSize: '0.78rem' }}>
                                <Mail size={12} />
                                {row.invitation.deliveryStatus} ({row.invitation.deliveryAttempts})
                              </span>
                              {row.invitation.lastDeliveryError && (
                                <span style={{ fontSize: '0.72rem', color: '#FCA5A5' }}>
                                  {row.invitation.lastDeliveryError}
                                </span>
                              )}
                            </div>
                          ) : (
                            <span style={{ color: 'var(--text-secondary)' }}>—</span>
                          )}
                        </td>
                        <td style={{ padding: '0.65rem 0.5rem' }}>
                          <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                            <button
                              type="button"
                              onClick={() => {
                                setSupportTarget({ id: row.school.id, name: row.school.name, code: row.school.code });
                                setSupportReason('');
                                setSupportError('');
                              }}
                              className="btn-secondary"
                              style={{ width: 'auto', padding: '0.35rem 0.7rem', fontSize: '0.76rem' }}
                            >
                              Support Access
                            </button>
                            {row.invitation && !row.initialAdmin?.isActive && (
                              <button
                                onClick={() => handleResend(row.school.id)}
                                className="btn-secondary"
                                style={{ width: 'auto', padding: '0.35rem 0.7rem', fontSize: '0.76rem', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}
                              >
                                <Send size={12} />
                                <span>Resend</span>
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))
        )}
      </div>

      {isModalOpen && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(2, 6, 23, 0.75)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '1rem',
            zIndex: 60,
          }}
        >
          <div
            className="glass-panel"
            style={{
              width: '100%',
              maxWidth: '580px',
              maxHeight: '90vh',
              overflowY: 'auto',
              padding: '1.5rem',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
              <h2 style={{ fontSize: '1.15rem', fontWeight: 800, margin: 0 }}>Provision New School</h2>
              <button
                onClick={() => setIsModalOpen(false)}
                style={{ background: 'transparent', border: 'none', color: 'var(--text-secondary)', cursor: 'pointer' }}
              >
                <X size={18} />
              </button>
            </div>

            {modalError && (
              <div
                style={{
                  padding: '0.7rem 0.9rem',
                  borderRadius: '8px',
                  background: 'rgba(239, 68, 68, 0.15)',
                  border: '1px solid rgba(239, 68, 68, 0.4)',
                  color: '#FCA5A5',
                  fontSize: '0.82rem',
                  marginBottom: '0.9rem',
                }}
              >
                {modalError}
              </div>
            )}

            <form onSubmit={handleProvision} style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.78rem', marginBottom: '0.25rem' }}>Organization / Tenant Name *</label>
                  <input
                    required
                    value={tenantName}
                    onChange={(e) => setTenantName(e.target.value)}
                    placeholder="e.g. Horizon Education Trust"
                    className="form-input"
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.78rem', marginBottom: '0.25rem' }}>Tenant Slug *</label>
                  <input
                    required
                    value={tenantSlug}
                    onChange={(e) => setTenantSlug(e.target.value.toLowerCase())}
                    placeholder="e.g. horizon-trust"
                    className="form-input"
                  />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '0.75rem' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.78rem', marginBottom: '0.25rem' }}>School Name *</label>
                  <input
                    required
                    value={schoolName}
                    onChange={(e) => setSchoolName(e.target.value)}
                    placeholder="e.g. Horizon Academy"
                    className="form-input"
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.78rem', marginBottom: '0.25rem' }}>School Code *</label>
                  <input
                    required
                    value={schoolCode}
                    onChange={(e) => setSchoolCode(e.target.value.toUpperCase())}
                    placeholder="e.g. HZA"
                    className="form-input"
                  />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '0.75rem' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.78rem', marginBottom: '0.25rem' }}>Primary Campus Name *</label>
                  <input
                    required
                    value={primaryCampusName}
                    onChange={(e) => setPrimaryCampusName(e.target.value)}
                    className="form-input"
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.78rem', marginBottom: '0.25rem' }}>Campus Code *</label>
                  <input
                    required
                    value={primaryCampusCode}
                    onChange={(e) => setPrimaryCampusCode(e.target.value.toUpperCase())}
                    className="form-input"
                  />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.78rem', marginBottom: '0.25rem' }}>Admin First Name *</label>
                  <input
                    required
                    value={adminFirstName}
                    onChange={(e) => setAdminFirstName(e.target.value)}
                    className="form-input"
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.78rem', marginBottom: '0.25rem' }}>Admin Last Name *</label>
                  <input
                    required
                    value={adminLastName}
                    onChange={(e) => setAdminLastName(e.target.value)}
                    className="form-input"
                  />
                </div>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.78rem', marginBottom: '0.25rem' }}>Initial School Admin Email *</label>
                <input
                  required
                  type="email"
                  value={adminEmail}
                  onChange={(e) => setAdminEmail(e.target.value)}
                  placeholder="admin@school.test"
                  className="form-input"
                />
              </div>

              <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                <Clock size={12} />
                <span>Idempotency Key: {idempotencyKey}</span>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.6rem', marginTop: '0.5rem' }}>
                <button type="button" onClick={() => setIsModalOpen(false)} className="btn-secondary" style={{ width: 'auto', padding: '0.5rem 1rem' }}>
                  Cancel
                </button>
                <button type="submit" disabled={submitting} className="btn-primary" style={{ width: 'auto', padding: '0.5rem 1.2rem' }}>
                  {submitting ? 'Provisioning...' : 'Provision School & Create Invitation'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
        </>
      )}
      {supportTarget && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.65)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 60 }}>
          <div className="dash-card" style={{ maxWidth: '480px', width: '100%', padding: '1.5rem' }}>
            <h3 style={{ margin: '0 0 0.5rem', fontSize: '1.05rem', fontWeight: 700 }}>
              Start Read-Only Support Access
            </h3>
            <p style={{ margin: '0 0 1rem', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
              Target: <strong>{supportTarget.name}</strong> ({supportTarget.code}). This session is strictly <strong>READ-ONLY</strong>, expires in <strong>30 minutes</strong>, and all sensitive reads are audited.
            </p>
            <label style={{ display: 'block', fontSize: '0.8rem', marginBottom: '0.35rem' }}>
              Reason for access (min 10 characters)
            </label>
            <textarea
              value={supportReason}
              onChange={(e) => setSupportReason(e.target.value)}
              rows={3}
              placeholder="e.g. Investigating ticket #1234 regarding student enrollment"
              style={{ width: '100%', padding: '0.5rem', borderRadius: '6px', marginBottom: '0.75rem' }}
            />
            {supportError && (
              <p style={{ color: '#FCA5A5', fontSize: '0.8rem', margin: '0 0 0.75rem' }}>{supportError}</p>
            )}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setSupportTarget(null)}
                disabled={supportLoading}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn-primary"
                disabled={supportLoading || supportReason.trim().length < 10}
                onClick={async () => {
                  setSupportLoading(true);
                  setSupportError('');
                  try {
                    const res = await apiFetch('/api/v1/platform/support-access/start', {
                      method: 'POST',
                      body: JSON.stringify({ schoolId: supportTarget.id, reason: supportReason.trim() }),
                    });
                    const session = normalizeSupportSessionResponse(res);
                    if (!session && !res.success) {
                      throw new Error(res.message || 'Failed to start support session');
                    }
                    setSupportTarget(null);
                    if (typeof window !== 'undefined') {
                      window.dispatchEvent(new CustomEvent('schoolos:support-access-updated', { detail: session }));
                    }
                  } catch (e: any) {
                    setSupportError(e.message || 'Failed to start support session');
                  } finally {
                    setSupportLoading(false);
                  }
                }}
              >
                {supportLoading ? 'Starting...' : 'Confirm & Start Support Session'}
              </button>
            </div>
          </div>
        </div>
      )}

      {renameTenantTarget && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(2, 6, 23, 0.75)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '1rem',
            zIndex: 60,
          }}
        >
          <div className="glass-card" style={{ width: '100%', maxWidth: '460px', padding: '1.5rem' }}>
            <h2 style={{ fontSize: '1.1rem', fontWeight: 800, margin: '0 0 0.5rem 0' }}>Rename Organization</h2>
            <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', marginBottom: '1rem' }}>
              Organization slug: <strong>{renameTenantTarget.slug}</strong>
            </p>
            {renameError && (
              <div style={{ padding: '0.7rem', borderRadius: '8px', background: 'rgba(239,68,68,0.14)', color: '#FCA5A5', marginBottom: '0.85rem', fontSize: '0.82rem' }}>
                {renameError}
              </div>
            )}
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setRenameError(null);
                setRenameSubmitting(true);
                try {
                  const res = await apiFetch(`api/v1/platform/schools/tenants/${renameTenantTarget.id}`, {
                    method: 'PATCH',
                    body: JSON.stringify({ tenantName: renameTenantName.trim() }),
                  });
                  if (!res.success) {
                    setRenameError(res.message || 'Failed to rename organization.');
                    return;
                  }
                  setSuccessMsg(`Renamed organization to ${renameTenantName.trim()}.`);
                  setRenameTenantTarget(null);
                  await loadSchools();
                } catch (err: any) {
                  setRenameError(err.message || 'Failed to rename organization.');
                } finally {
                  setRenameSubmitting(false);
                }
              }}
              style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}
            >
              <div>
                <label className="label">Organization Name</label>
                <input
                  className="input-field"
                  value={renameTenantName}
                  onChange={(e) => setRenameTenantName(e.target.value)}
                  required
                  minLength={2}
                />
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
                <button type="button" className="btn-secondary" onClick={() => setRenameTenantTarget(null)}>
                  Cancel
                </button>
                <button type="submit" className="btn-primary" disabled={renameSubmitting}>
                  {renameSubmitting ? 'Saving...' : 'Save Name'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {addSchoolTenantTarget && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(2, 6, 23, 0.75)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '1rem',
            zIndex: 60,
          }}
        >
          <div className="glass-card" style={{ width: '100%', maxWidth: '540px', padding: '1.5rem' }}>
            <h2 style={{ fontSize: '1.1rem', fontWeight: 800, margin: '0 0 0.5rem 0' }}>
              Add School to {addSchoolTenantTarget.name}
            </h2>
            <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', marginBottom: '1rem' }}>
              Provisions a new School and Campus under organization <strong>{addSchoolTenantTarget.slug}</strong>.
            </p>
            {addSchoolError && (
              <div style={{ padding: '0.7rem', borderRadius: '8px', background: 'rgba(239,68,68,0.14)', color: '#FCA5A5', marginBottom: '0.85rem', fontSize: '0.82rem' }}>
                {addSchoolError}
              </div>
            )}
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setAddSchoolError(null);
                setAddSchoolSubmitting(true);
                try {
                  const res = await apiFetch(`api/v1/platform/schools/tenants/${addSchoolTenantTarget.id}/schools`, {
                    method: 'POST',
                    body: JSON.stringify({
                      ...addSchoolForm,
                      idempotencyKey: addSchoolIdempotencyKey || generateUuid(),
                    }),
                  });
                  if (!res.success) {
                    setAddSchoolError(res.message || 'Failed to add school.');
                    return;
                  }
                  setSuccessMsg(`Added ${addSchoolForm.schoolName} to ${addSchoolTenantTarget.name}.`);
                  setAddSchoolTenantTarget(null);
                  setAddSchoolForm({
                    schoolName: '',
                    schoolCode: '',
                    primaryCampusName: 'Main Campus',
                    primaryCampusCode: 'MAIN',
                    adminFirstName: '',
                    adminLastName: '',
                    adminEmail: '',
                  });
                  await loadSchools();
                } catch (err: any) {
                  setAddSchoolError(err.message || 'Failed to add school.');
                } finally {
                  setAddSchoolSubmitting(false);
                }
              }}
              style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}
            >
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                <div>
                  <label className="label">School Name</label>
                  <input className="input-field" value={addSchoolForm.schoolName} onChange={(e) => updateAddSchoolForm({ schoolName: e.target.value })} required />
                </div>
                <div>
                  <label className="label">School Code</label>
                  <input className="input-field" value={addSchoolForm.schoolCode} onChange={(e) => updateAddSchoolForm({ schoolCode: e.target.value })} required />
                </div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                <div>
                  <label className="label">Primary Campus Name</label>
                  <input className="input-field" value={addSchoolForm.primaryCampusName} onChange={(e) => updateAddSchoolForm({ primaryCampusName: e.target.value })} required />
                </div>
                <div>
                  <label className="label">Primary Campus Code</label>
                  <input className="input-field" value={addSchoolForm.primaryCampusCode} onChange={(e) => updateAddSchoolForm({ primaryCampusCode: e.target.value })} required />
                </div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                <div>
                  <label className="label">Admin First Name</label>
                  <input className="input-field" value={addSchoolForm.adminFirstName} onChange={(e) => updateAddSchoolForm({ adminFirstName: e.target.value })} required />
                </div>
                <div>
                  <label className="label">Admin Last Name</label>
                  <input className="input-field" value={addSchoolForm.adminLastName} onChange={(e) => updateAddSchoolForm({ adminLastName: e.target.value })} required />
                </div>
              </div>
              <div>
                <label className="label">Admin Email</label>
                <input type="email" className="input-field" value={addSchoolForm.adminEmail} onChange={(e) => updateAddSchoolForm({ adminEmail: e.target.value })} required />
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '0.25rem' }}>
                <button type="button" className="btn-secondary" onClick={() => setAddSchoolTenantTarget(null)}>
                  Cancel
                </button>
                <button type="submit" className="btn-primary" disabled={addSchoolSubmitting}>
                  {addSchoolSubmitting ? 'Adding...' : 'Add School'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
