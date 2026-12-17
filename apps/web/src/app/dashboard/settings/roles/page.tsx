'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { useAuth } from '@/context/auth-context';
import { apiFetch } from '@/lib/api-client';
import {
  Shield,
  ArrowLeft,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  Lock,
  Loader2,
  RefreshCw,
} from 'lucide-react';

interface OperationalRoleStatus {
  code: 'TEACHER' | 'BURSAR' | 'ACCOUNTANT';
  name: string;
  description: string;
  provisioned: boolean;
  isSystem: boolean;
  conflict: boolean;
  availableForStaffActivation: boolean;
  authorizationModel: string;
  makerCheckerNotes: string;
  permissionCodes: string[];
}

interface OperationalRolesResponse {
  tenantId: string;
  schoolId: string;
  schoolName: string;
  permissionCatalogueNotice: string;
  roles: OperationalRoleStatus[];
}

interface ProvisionResultItem {
  roleCode: string;
  outcome: 'PROVISIONED' | 'ALREADY_PROVISIONED';
  roleId: string;
}

export default function RolesAndAccessSettingsPage() {
  const { user, activeWorkspace } = useAuth();
  const schoolId = activeWorkspace?.schoolId || user?.schoolId;

  const [data, setData] = useState<OperationalRolesResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedCodes, setSelectedCodes] = useState<string[]>([]);
  const [confirmChecked, setConfirmChecked] = useState(false);
  const [isProvisioning, setIsProvisioning] = useState(false);
  const [provisionResults, setProvisionResults] = useState<ProvisionResultItem[] | null>(null);

  const loadRoles = useCallback(async () => {
    if (!schoolId) return;
    setIsLoading(true);
    setError(null);
    try {
      const res = await apiFetch<OperationalRolesResponse>(
        `api/v1/identity/roles/operational?schoolId=${encodeURIComponent(schoolId)}`
      );
      if (res?.data) {
        setData(res.data);
      }
    } catch (err: any) {
      setError(err?.message || 'Unable to load operational role status.');
    } finally {
      setIsLoading(false);
    }
  }, [schoolId]);

  useEffect(() => {
    loadRoles();
  }, [loadRoles]);

  const toggleRoleSelection = (code: string) => {
    setConfirmChecked(false);
    setProvisionResults(null);
    setSelectedCodes((prev) =>
      prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]
    );
  };

  const handleProvision = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!schoolId || selectedCodes.length === 0 || !confirmChecked || isProvisioning) return;

    setIsProvisioning(true);
    setError(null);
    setProvisionResults(null);

    try {
      const res = await apiFetch<{ results: ProvisionResultItem[] }>(
        `api/v1/identity/roles/provision?schoolId=${encodeURIComponent(schoolId)}`,
        {
          method: 'POST',
          body: JSON.stringify({ roleCodes: selectedCodes }),
        }
      );
      if (res?.data?.results) {
        setProvisionResults(res.data.results);
      }
      setSelectedCodes([]);
      setConfirmChecked(false);
      await loadRoles();
    } catch (err: any) {
      setError(err?.message || 'Failed to provision selected operational roles.');
    } finally {
      setIsProvisioning(false);
    }
  };

  return (
    <div style={{ maxWidth: '960px', margin: '0 auto', padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <Link
            href="/dashboard/settings"
            style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.82rem', color: 'var(--text-secondary)', textDecoration: 'none', marginBottom: '0.4rem' }}
          >
            <ArrowLeft size={14} />
            <span>Back to Settings</span>
          </Link>
          <h1 style={{ fontSize: '1.45rem', fontWeight: 800, margin: 0, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <Shield size={22} color="#A5B4FC" />
            <span>Roles &amp; Access Provisioning</span>
          </h1>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', margin: '0.25rem 0 0 0' }}>
            Tenant-scoped canonical operational role registry for{' '}
            <strong>{data?.schoolName || activeWorkspace?.schoolName || 'this school'}</strong>.
          </p>
        </div>
        <button
          type="button"
          onClick={loadRoles}
          disabled={isLoading}
          className="btn-secondary"
          style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', padding: '0.5rem 0.9rem' }}
        >
          <RefreshCw size={14} />
          <span>Refresh</span>
        </button>
      </div>

      <div style={{
        padding: '0.85rem 1rem',
        borderRadius: '10px',
        background: 'rgba(99, 102, 241, 0.1)',
        border: '1px solid rgba(99, 102, 241, 0.25)',
        fontSize: '0.8rem',
        color: 'var(--text-secondary)',
        lineHeight: 1.5,
      }}>
        <strong>Governance Separation:</strong> Provisioning makes an approved canonical operational role available in this tenant&apos;s{' '}
        <code>Role</code> registry. It does <strong>not</strong> assign the role to you or any staff member. Privileged administrative roles
        (<code>SCHOOL_ADMIN</code>, <code>TENANT_ADMIN</code>, <code>SUPER_ADMIN</code>) are excluded from operational provisioning and ordinary staff activation.
      </div>

      {data?.permissionCatalogueNotice && (
        <div style={{
          padding: '0.75rem 1rem',
          borderRadius: '10px',
          background: 'rgba(245, 158, 11, 0.1)',
          border: '1px solid rgba(245, 158, 11, 0.25)',
          fontSize: '0.78rem',
          color: '#FDE68A',
        }}>
          {data.permissionCatalogueNotice}
        </div>
      )}

      {error && (
        <div role="alert" style={{
          padding: '0.8rem 1rem',
          borderRadius: '8px',
          background: 'rgba(239, 68, 68, 0.15)',
          border: '1px solid rgba(239, 68, 68, 0.35)',
          color: '#FCA5A5',
          display: 'flex',
          alignItems: 'center',
          gap: '0.5rem',
          fontSize: '0.85rem',
        }}>
          <AlertCircle size={16} />
          <span>{error}</span>
        </div>
      )}

      {provisionResults && provisionResults.length > 0 && (
        <div style={{
          padding: '0.85rem 1rem',
          borderRadius: '8px',
          background: 'rgba(16, 185, 129, 0.12)',
          border: '1px solid rgba(16, 185, 129, 0.3)',
          color: '#6EE7B7',
          fontSize: '0.84rem',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.35rem',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontWeight: 700 }}>
            <CheckCircle2 size={16} />
            <span>Operational Role Provisioning Outcome</span>
          </div>
          {provisionResults.map((r) => (
            <div key={r.roleCode} style={{ fontSize: '0.8rem' }}>
              <code>{r.roleCode}</code>: <strong>{r.outcome}</strong>
            </div>
          ))}
        </div>
      )}

      {isLoading ? (
        <div className="glass-panel" style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-secondary)' }}>
          <Loader2 size={22} className="animate-spin" style={{ margin: '0 auto 0.5rem auto' }} />
          <div>Loading tenant operational roles...</div>
        </div>
      ) : (
        <form onSubmit={handleProvision} className="glass-panel" style={{ padding: '1.25rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          <h2 style={{ fontSize: '1.05rem', fontWeight: 700, margin: 0 }}>
            Approved Operational Roles
          </h2>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            {(data?.roles || []).map((role) => {
              const isChecked = selectedCodes.includes(role.code);
              const canSelect = !role.provisioned && !role.conflict;
              return (
                <div
                  key={role.code}
                  style={{
                    padding: '0.9rem 1rem',
                    borderRadius: '10px',
                    background: 'rgba(255, 255, 255, 0.03)',
                    border: isChecked
                      ? '1px solid rgba(99, 102, 241, 0.7)'
                      : '1px solid var(--border-subtle)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.45rem',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', cursor: canSelect ? 'pointer' : 'default' }}>
                      <input
                        type="checkbox"
                        disabled={!canSelect}
                        checked={isChecked}
                        onChange={() => toggleRoleSelection(role.code)}
                      />
                      <span style={{ fontWeight: 700, fontSize: '0.95rem' }}>{role.name}</span>
                      <code style={{ fontSize: '0.75rem', padding: '2px 6px', borderRadius: '4px', background: 'rgba(99, 102, 241, 0.18)', color: '#C7D2FE' }}>
                        {role.code}
                      </code>
                    </label>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                      {role.conflict ? (
                        <span style={{ fontSize: '0.72rem', padding: '2px 8px', borderRadius: '999px', background: 'rgba(239, 68, 68, 0.2)', color: '#FCA5A5', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}>
                          <AlertTriangle size={12} /> Custom Role Conflict
                        </span>
                      ) : role.availableForStaffActivation ? (
                        <span style={{ fontSize: '0.72rem', padding: '2px 8px', borderRadius: '999px', background: 'rgba(16, 185, 129, 0.2)', color: '#6EE7B7', fontWeight: 700 }}>
                          Provisioned • Available for Staff Activation
                        </span>
                      ) : (
                        <span style={{ fontSize: '0.72rem', padding: '2px 8px', borderRadius: '999px', background: 'rgba(245, 158, 11, 0.2)', color: '#FDE68A', fontWeight: 700 }}>
                          Not Provisioned
                        </span>
                      )}
                    </div>
                  </div>

                  <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                    {role.description} — {role.makerCheckerNotes}
                  </div>
                </div>
              );
            })}
          </div>

          {selectedCodes.length > 0 && (
            <div style={{
              padding: '0.85rem 1rem',
              borderRadius: '8px',
              background: 'rgba(255, 255, 255, 0.04)',
              border: '1px solid var(--border-subtle)',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.65rem',
            }}>
              <label htmlFor="confirm-provision-checkbox" style={{ display: 'flex', alignItems: 'flex-start', gap: '0.5rem', fontSize: '0.82rem', cursor: 'pointer' }}>
                <input
                  id="confirm-provision-checkbox"
                  type="checkbox"
                  checked={confirmChecked}
                  onChange={(e) => setConfirmChecked(e.target.checked)}
                  style={{ marginTop: '0.15rem' }}
                />
                <span>
                  I confirm provisioning <strong>{selectedCodes.join(', ')}</strong> as canonical system operational roles for this tenant. This makes the roles selectable during staff activation without assigning them to any user.
                </span>
              </label>

              <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <button
                  id="provision-roles-submit-btn"
                  type="submit"
                  disabled={!confirmChecked || isProvisioning}
                  className="btn-primary"
                  style={{ width: 'auto', display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}
                >
                  <Lock size={14} />
                  <span>{isProvisioning ? 'Provisioning...' : `Provision ${selectedCodes.join(', ')}`}</span>
                </button>
              </div>
            </div>
          )}
        </form>
      )}
    </div>
  );
}
