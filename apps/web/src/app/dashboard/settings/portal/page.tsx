'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/context/auth-context';
import { apiFetch } from '@/lib/api-client';
import { AdminStudentAccessGovernance } from '@/components/portal/admin-student-access-governance';
import {
  Shield,
  Sliders,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  Save,
  Lock,
  Eye,
  EyeOff,
  Clock,
  ArrowLeft,
  Building,
  GraduationCap,
  Users,
  CreditCard,
  FileSpreadsheet,
  CalendarCheck2,
} from 'lucide-react';

interface PortalAdminSchoolConfig {
  id: string;
  tenantId: string;
  schoolId: string;
  isStudentPortalEnabled: boolean;
  allowStudentFinancials: boolean;
  allowStudentAttendanceView: boolean;
  allowStudentReportCardView: boolean;
  maxConcurrentSessions: number;
  sessionTimeoutMinutes: number;
  restrictAccessHours: boolean;
  accessStartHour?: number | null;
  accessEndHour?: number | null;
}

export default function SchoolPortalSettingsPage() {
  const router = useRouter();
  const { user, activeWorkspace, isLoading: authLoading, isAuthenticated } = useAuth();

  const [config, setConfig] = useState<PortalAdminSchoolConfig | null>(null);
  const [formData, setFormData] = useState<{
    isStudentPortalEnabled: boolean;
    allowStudentFinancials: boolean;
    allowStudentAttendanceView: boolean;
    allowStudentReportCardView: boolean;
    maxConcurrentSessions: number;
    sessionTimeoutMinutes: number;
  }>({
    isStudentPortalEnabled: false,
    allowStudentFinancials: false,
    allowStudentAttendanceView: true,
    allowStudentReportCardView: true,
    maxConcurrentSessions: 3,
    sessionTimeoutMinutes: 30,
  });

  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [saveSuccess, setSaveSuccess] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const roles = user?.roles || [];
  const isAuthorizedAdmin =
    user?.platformRole === 'SUPER_ADMIN' ||
    roles.includes('TENANT_ADMIN') ||
    roles.includes('SCHOOL_ADMIN');

  const targetSchoolId = activeWorkspace?.schoolId || user?.schoolId;
  const schoolName = activeWorkspace?.schoolName || user?.schoolName || 'Active School';

  const fetchConfig = useCallback(async () => {
    if (!targetSchoolId) {
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    setErrorMessage(null);
    try {
      const res = await apiFetch<PortalAdminSchoolConfig>(
        `api/v1/portal/admin/school-config?schoolId=${targetSchoolId}`
      );
      if (res.success && res.data) {
        setConfig(res.data);
        setFormData({
          isStudentPortalEnabled: res.data.isStudentPortalEnabled,
          allowStudentFinancials: res.data.allowStudentFinancials,
          allowStudentAttendanceView: res.data.allowStudentAttendanceView,
          allowStudentReportCardView: res.data.allowStudentReportCardView,
          maxConcurrentSessions: res.data.maxConcurrentSessions || 3,
          sessionTimeoutMinutes: res.data.sessionTimeoutMinutes || 30,
        });
      } else {
        setErrorMessage(res.message || 'Failed to retrieve portal configuration');
      }
    } catch (err: any) {
      setErrorMessage(err.message || 'Error connecting to school configuration service');
    } finally {
      setIsLoading(false);
    }
  }, [targetSchoolId]);

  useEffect(() => {
    if (!authLoading && isAuthenticated && isAuthorizedAdmin) {
      fetchConfig();
    } else if (!authLoading && (!isAuthenticated || !isAuthorizedAdmin)) {
      setIsLoading(false);
    }
  }, [authLoading, isAuthenticated, isAuthorizedAdmin, fetchConfig]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetSchoolId) {
      setErrorMessage('No active school selected in workspace.');
      return;
    }

    setIsSaving(true);
    setErrorMessage(null);
    setSaveSuccess(null);

    try {
      const res = await apiFetch<PortalAdminSchoolConfig>('api/v1/portal/admin/school-config', {
        method: 'PATCH',
        body: JSON.stringify({
          schoolId: targetSchoolId,
          isStudentPortalEnabled: formData.isStudentPortalEnabled,
          allowStudentFinancials: formData.allowStudentFinancials,
          allowStudentAttendanceView: formData.allowStudentAttendanceView,
          allowStudentReportCardView: formData.allowStudentReportCardView,
        }),
      });

      if (res.success && res.data) {
        setConfig(res.data);
        setSaveSuccess('School portal policy updated successfully! Changes take effect immediately.');
        setTimeout(() => setSaveSuccess(null), 5000);
      } else {
        setErrorMessage(res.message || 'Failed to update portal configuration');
      }
    } catch (err: any) {
      setErrorMessage(err.message || 'Error updating portal configuration');
    } finally {
      setIsSaving(false);
    }
  };

  if (authLoading || isLoading) {
    return (
      <main style={{ minHeight: '80vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <p style={{ color: 'var(--text-secondary)' }}>Loading school portal configuration...</p>
      </main>
    );
  }

  if (!isAuthorizedAdmin) {
    return (
      <main style={{ minHeight: '80vh', padding: '3rem 1.5rem', maxWidth: '700px', margin: '0 auto' }}>
        <div className="glass-panel" style={{ padding: '2.5rem', textAlign: 'center' }}>
          <AlertCircle size={48} className="text-danger" style={{ margin: '0 auto 1rem auto' }} />
          <h2>Administrative Access Required</h2>
          <p style={{ color: 'var(--text-secondary)', marginTop: '0.5rem', marginBottom: '1.5rem' }}>
            Only verified School Administrators or Organization Admins have permission to modify school-wide portal policies.
          </p>
          <Link href="/dashboard" className="btn-primary" style={{ maxWidth: '240px', margin: '0 auto' }}>
            Return to Dashboard
          </Link>
        </div>
      </main>
    );
  }

  return (
    <main style={{ minHeight: '100vh', padding: '2rem 1.5rem', maxWidth: '1000px', margin: '0 auto' }}>
      {/* Top Header */}
      <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '1.25rem', marginBottom: '2rem', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.25rem' }}>
            <Link href="/dashboard" className="text-secondary" style={{ textDecoration: 'none', fontSize: '0.85rem' }}>
              &larr; Workspace Dashboard
            </Link>
          </div>
          <h1 style={{ fontSize: '1.65rem', fontWeight: 800 }}>
            School Portal Policy & Configuration
          </h1>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.875rem' }}>
            Manage Student Self-Service availability, section visibility gates, and session security for{' '}
            <strong>{schoolName}</strong>
          </p>
        </div>

        <button
          onClick={fetchConfig}
          disabled={isLoading || isSaving}
          className="btn-secondary"
          style={{ width: 'auto', padding: '0.5rem 1rem' }}
        >
          <RefreshCw size={15} className={isLoading ? 'animate-spin' : ''} />
          <span>Refresh</span>
        </button>
      </header>

      {/* Notifications */}
      {saveSuccess && (
        <div style={{
          background: 'rgba(16, 185, 129, 0.15)',
          border: '1px solid #10B981',
          color: '#6EE7B7',
          padding: '0.85rem 1.25rem',
          borderRadius: '10px',
          display: 'flex',
          alignItems: 'center',
          gap: '0.5rem',
          marginBottom: '1.5rem',
          fontSize: '0.9rem',
          fontWeight: 600,
        }} id="portal-config-save-success">
          <CheckCircle2 size={18} />
          <span>{saveSuccess}</span>
        </div>
      )}

      {errorMessage && (
        <div style={{
          background: 'var(--danger-bg)',
          border: '1px solid var(--danger)',
          color: '#FCA5A5',
          padding: '0.85rem 1.25rem',
          borderRadius: '10px',
          display: 'flex',
          alignItems: 'center',
          gap: '0.5rem',
          marginBottom: '1.5rem',
          fontSize: '0.9rem',
          fontWeight: 600,
        }} id="portal-config-error">
          <AlertCircle size={18} />
          <span>{errorMessage}</span>
        </div>
      )}

      <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: '2rem' }}>
        {/* Master Policy Card: Student Portal Enabled */}
        <section className="glass-panel" style={{ padding: '1.75rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
            <div style={{ maxWidth: '600px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.25rem' }}>
                <GraduationCap size={20} className="text-gold" />
                <h3 style={{ fontSize: '1.2rem', fontWeight: 800 }}>
                  Student Self-Service Portal Access
                </h3>
              </div>
              <p style={{ color: 'var(--text-secondary)', fontSize: '0.875rem', lineHeight: 1.5 }}>
                Master switch for student self-service logins. When disabled, student endpoints fail closed (403 Forbidden) and students see a clear policy explanation. Guardian access is completely preserved.
              </p>
            </div>

            <label style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', cursor: 'pointer' }}>
              <input
                type="checkbox"
                id="toggle-student-portal-enabled"
                checked={formData.isStudentPortalEnabled}
                onChange={(e) =>
                  setFormData({ ...formData, isStudentPortalEnabled: e.target.checked })
                }
                style={{ width: '22px', height: '22px', cursor: 'pointer', accentColor: 'var(--gold-glow)' }}
              />
              <span style={{ fontWeight: 700, fontSize: '1rem', color: formData.isStudentPortalEnabled ? 'var(--gold-glow)' : 'var(--text-muted)' }}>
                {formData.isStudentPortalEnabled ? 'ENABLED' : 'DISABLED'}
              </span>
            </label>
          </div>
        </section>

        {/* Granular Section Visibility Policies */}
        <section className="glass-panel" style={{ padding: '1.75rem' }}>
          <h3 style={{ fontSize: '1.15rem', fontWeight: 700, marginBottom: '0.5rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <Sliders size={18} className="text-teal" />
            <span>Granular Student Section Visibility</span>
          </h3>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', marginBottom: '1.5rem' }}>
            Control which operational modules students can view when student self-service is enabled.
          </p>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
            {/* Attendance Visibility Toggle */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '1rem', background: 'rgba(255, 255, 255, 0.02)', borderRadius: '10px', border: '1px solid var(--border-subtle)' }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <CalendarCheck2 size={16} className="text-teal" />
                  <span style={{ fontWeight: 700, fontSize: '0.95rem' }}>Student Attendance Visibility</span>
                </div>
                <p style={{ color: 'var(--text-secondary)', fontSize: '0.8rem', marginTop: '0.2rem' }}>
                  Allow enrolled students to view their finalized daily attendance registers and absence counts.
                </p>
              </div>

              <input
                type="checkbox"
                id="toggle-student-attendance"
                checked={formData.allowStudentAttendanceView}
                onChange={(e) =>
                  setFormData({ ...formData, allowStudentAttendanceView: e.target.checked })
                }
                style={{ width: '20px', height: '20px', cursor: 'pointer', accentColor: 'var(--teal-primary)' }}
              />
            </div>

            {/* Report Card Visibility Toggle */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '1rem', background: 'rgba(255, 255, 255, 0.02)', borderRadius: '10px', border: '1px solid var(--border-subtle)' }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <FileSpreadsheet size={16} className="text-gold" />
                  <span style={{ fontWeight: 700, fontSize: '0.95rem' }}>Student Report Card & Results Visibility</span>
                </div>
                <p style={{ color: 'var(--text-secondary)', fontSize: '0.8rem', marginTop: '0.2rem' }}>
                  Allow students to view officially published subject scores, letter grades, and approved remarks.
                </p>
              </div>

              <input
                type="checkbox"
                id="toggle-student-report-cards"
                checked={formData.allowStudentReportCardView}
                onChange={(e) =>
                  setFormData({ ...formData, allowStudentReportCardView: e.target.checked })
                }
                style={{ width: '20px', height: '20px', cursor: 'pointer', accentColor: 'var(--gold-glow)' }}
              />
            </div>

            {/* Financial Visibility Toggle */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '1rem', background: 'rgba(255, 255, 255, 0.02)', borderRadius: '10px', border: '1px solid var(--border-subtle)' }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <CreditCard size={16} className="text-danger" />
                  <span style={{ fontWeight: 700, fontSize: '0.95rem' }}>Student Financial & Billing Visibility</span>
                </div>
                <p style={{ color: 'var(--text-secondary)', fontSize: '0.8rem', marginTop: '0.2rem' }}>
                  Allow students to view outstanding invoices and fee balances. (Default recommended: disabled).
                </p>
              </div>

              <input
                type="checkbox"
                id="toggle-student-financials"
                checked={formData.allowStudentFinancials}
                onChange={(e) =>
                  setFormData({ ...formData, allowStudentFinancials: e.target.checked })
                }
                style={{ width: '20px', height: '20px', cursor: 'pointer', accentColor: 'var(--danger)' }}
              />
            </div>
          </div>
        </section>

        {/* Session Security Limits */}
        <section className="glass-panel" style={{ padding: '1.75rem' }}>
          <h3 style={{ fontSize: '1.15rem', fontWeight: 700, marginBottom: '0.5rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <Lock size={18} className="text-gold" />
            <span>Portal Session Security Constraints</span>
          </h3>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', marginBottom: '1.5rem' }}>
            Session limits protect against account sharing and credential leakage across student devices.
          </p>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '1.25rem' }}>
            <div>
              <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '0.4rem' }}>
                Max Concurrent Sessions per Student
              </label>
              <input
                type="number"
                min="1"
                max="10"
                id="input-max-concurrent-sessions"
                value={formData.maxConcurrentSessions}
                onChange={(e) =>
                  setFormData({ ...formData, maxConcurrentSessions: Number(e.target.value) })
                }
                style={{
                  width: '100%',
                  padding: '0.65rem 0.85rem',
                  borderRadius: '8px',
                  background: 'var(--bg-input)',
                  border: '1px solid var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '0.4rem' }}>
                Session Inactivity Timeout (Minutes)
              </label>
              <input
                type="number"
                min="5"
                max="1440"
                id="input-session-timeout-minutes"
                value={formData.sessionTimeoutMinutes}
                onChange={(e) =>
                  setFormData({ ...formData, sessionTimeoutMinutes: Number(e.target.value) })
                }
                style={{
                  width: '100%',
                  padding: '0.65rem 0.85rem',
                  borderRadius: '8px',
                  background: 'var(--bg-input)',
                  border: '1px solid var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              />
            </div>
          </div>
        </section>

        {/* Student Access Governance & Approval Queue */}
        {targetSchoolId && (
          <AdminStudentAccessGovernance schoolId={targetSchoolId} schoolName={schoolName} />
        )}

        {/* Submit Actions */}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '1rem' }}>
          <Link href="/dashboard" className="btn-secondary" style={{ width: 'auto', padding: '0.75rem 1.5rem' }}>
            Cancel
          </Link>
          <button
            type="submit"
            id="save-portal-config-btn"
            disabled={isSaving}
            className="btn-primary"
            style={{ width: 'auto', padding: '0.75rem 2rem' }}
          >
            <Save size={16} />
            <span>{isSaving ? 'Saving Policy...' : 'Save Portal Policy'}</span>
          </button>
        </div>
      </form>
    </main>
  );
}
