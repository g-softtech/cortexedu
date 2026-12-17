'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { useAuth } from '@/context/auth-context';
import { ReadOnlyGuard } from '@/components/read-only-guard';
import { useDashboard } from '@/context/dashboard-context';
import { getActiveAcademicCalendarDisplay } from '@/components/settings/academic-calendar-display';
import { apiFetch } from '@/lib/api-client';
import {
  Building2,
  Shield,
  Sliders,
  Laptop,
  CreditCard,
  FileSpreadsheet,
  Globe,
  CheckCircle2,
  ChevronRight,
  ArrowLeft,
  Save,
  Lock,
  Calendar,
  Layers,
  Loader2,
  AlertCircle,
  RefreshCw,
} from 'lucide-react';

interface ResolvedBranding {
  tenantId?: string;
  tenantName?: string | null;
  schoolId?: string;
  schoolName?: string;
  schoolCode?: string;
  motto?: string | null;
  email?: string | null;
  phone?: string | null;
  address?: string | null;
  city?: string | null;
  state?: string | null;
  country?: string | null;
}

export default function SchoolSettingsPage() {
  const { user, activeWorkspace } = useAuth();
  const { academicSession } = useDashboard();

  const [tenantName, setTenantName] = useState(
    activeWorkspace?.tenantName || user?.tenantName || ''
  );
  const [schoolName, setSchoolName] = useState(
    activeWorkspace?.schoolName || user?.schoolName || ''
  );
  const [schoolCode, setSchoolCode] = useState(
    activeWorkspace?.schoolCode || ''
  );
  const [schoolMotto, setSchoolMotto] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [address, setAddress] = useState('');

  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isSaved, setIsSaved] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const targetSchoolId = activeWorkspace?.schoolId || user?.schoolId;

  // Load canonical settings from backend on mount or when active school context changes
  const loadSettings = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage(null);
    setSchoolMotto('');
    setContactEmail('');
    setContactPhone('');
    setAddress('');
    try {
      const endpoint = targetSchoolId
        ? `api/v1/academics/school-branding?schoolId=${encodeURIComponent(targetSchoolId)}`
        : `api/v1/academics/school-branding`;

      const res = await apiFetch<ResolvedBranding>(endpoint);
      if (res?.success && res.data) {
        if (res.data.tenantName) setTenantName(res.data.tenantName);
        if (res.data.schoolName) setSchoolName(res.data.schoolName);
        if (res.data.schoolCode) setSchoolCode(res.data.schoolCode);
        if (res.data.motto) setSchoolMotto(res.data.motto);
        if (res.data.email) setContactEmail(res.data.email);
        if (res.data.phone) setContactPhone(res.data.phone);
        if (res.data.address) setAddress(res.data.address);
      }
    } catch (err: any) {
      // Non-blocking warning on fetch failure; retains context defaults
      console.warn('Failed to load canonical school settings:', err?.message);
    } finally {
      setIsLoading(false);
    }
  }, [targetSchoolId]);

  // Synchronize when the administrator switches school or organization in the workspace switcher
  useEffect(() => {
    if (activeWorkspace?.tenantName) setTenantName(activeWorkspace.tenantName);
    if (activeWorkspace?.schoolName) setSchoolName(activeWorkspace.schoolName);
    if (activeWorkspace?.schoolCode) setSchoolCode(activeWorkspace.schoolCode);
  }, [activeWorkspace?.tenantName, activeWorkspace?.schoolName, activeWorkspace?.schoolCode]);

  useEffect(() => {
    loadSettings();
  }, [loadSettings]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    setIsSaved(false);
    setErrorMessage(null);

    try {
      const endpoint = targetSchoolId
        ? `api/v1/academics/school-branding?schoolId=${encodeURIComponent(targetSchoolId)}`
        : `api/v1/academics/school-branding`;

      const payload = {
        motto: schoolMotto.trim(),
        email: contactEmail.trim(),
        phone: contactPhone.trim(),
        address: address.trim(),
      };

      const res = await apiFetch<ResolvedBranding>(endpoint, {
        method: 'PUT',
        body: JSON.stringify(payload),
      });

      if (res?.success) {
        setIsSaved(true);
        if (res.data?.schoolName) setSchoolName(res.data.schoolName);
        if (res.data?.motto) setSchoolMotto(res.data.motto);
        if (res.data?.email) setContactEmail(res.data.email);
        if (res.data?.phone) setContactPhone(res.data.phone);
        if (res.data?.address) setAddress(res.data.address);
        setTimeout(() => setIsSaved(false), 4000);
      } else {
        throw new Error(res?.message || 'Failed to update school profile.');
      }
    } catch (err: any) {
      setErrorMessage(err?.message || 'Failed to update school profile settings.');
    } finally {
      setIsSaving(false);
    }
  };

  const settingsModules = [
    {
      title: 'Roles & Access Provisioning',
      description: 'Inspect provisioned canonical operational roles (TEACHER, BURSAR, ACCOUNTANT) and provision approved tenant roles for staff activation.',
      href: '/dashboard/settings/roles',
      icon: Lock,
      badge: 'Access Control',
      badgeColor: '#A5B4FC',
    },
    {
      title: 'Guardian & Student Portal Governance',
      description: 'Configure student portal master switch, financial disclosure, attendance visibility, and session concurrency limits.',
      href: '/dashboard/settings/portal',
      icon: Shield,
      badge: 'Core Policy',
      badgeColor: '#D2AD36',
    },
    {
      title: 'CBT & Examination Policy Settings',
      description: 'Establish examination security policies, pass mark thresholds, auto-submission rules, and approval workflows.',
      href: '/dashboard/cbt/settings',
      icon: Laptop,
      badge: 'Assessment',
      badgeColor: '#34D399',
    },
    {
      title: 'Campuses, Classes & Arm Allocation',
      description: 'Manage school campuses, class levels, and arm allocations.',
      href: '/dashboard/academics',
      icon: Building2,
      badge: 'Structure',
      badgeColor: '#60A5FA',
    },
    {
      title: 'Gradebook & Evaluation Rules',
      description: 'Configure continuous assessment weights, final exam percentages, grade letter bands, and remark templates.',
      href: '/dashboard/gradebook-config',
      icon: FileSpreadsheet,
      badge: 'Grading',
      badgeColor: '#A78BFA',
    },
    {
      title: 'Fee Structures & Bursary Settings',
      description: 'Define authorized termly fee schedules, compulsory tuition items, discount rules, and payment gateway tolerances.',
      href: '/dashboard/finance/fee-structures',
      icon: CreditCard,
      badge: '6 Structures',
      badgeColor: '#F59E0B',
    },
    {
      title: 'Website Studio & Public Domain',
      description: 'Manage institutional public portal branding, theme colors, navigation structure, and admissions lead routing.',
      href: '/dashboard/website',
      icon: Globe,
      badge: 'Public Web',
      badgeColor: '#38BDF8',
    },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      {/* Top Breadcrumb & Title Bar */}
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
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.25rem' }}>
            <Link
              href="/dashboard"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.25rem',
                fontSize: '0.75rem',
                color: 'var(--dash-text-muted)',
                textDecoration: 'none',
              }}
            >
              <ArrowLeft size={14} />
              <span>Back to Dashboard</span>
            </Link>
          </div>
          <h1 style={{ fontSize: '1.25rem', fontWeight: 800, color: 'var(--dash-text)', display: 'flex', alignItems: 'center', gap: '0.625rem' }}>
            School Settings &amp; Institutional Governance
            <span
              style={{
                fontSize: '0.75rem',
                fontWeight: 600,
                padding: '0.125rem 0.625rem',
                borderRadius: '9999px',
                backgroundColor: 'rgba(210, 173, 54, 0.15)',
                color: '#D2AD36',
                border: '1px solid rgba(210, 173, 54, 0.3)',
              }}
            >
              Administrator Scope
            </span>
          </h1>
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.5rem', marginTop: '0.35rem' }}>
            <span
              style={{
                fontSize: '0.75rem',
                fontWeight: 600,
                padding: '0.2rem 0.65rem',
                borderRadius: '0.375rem',
                background: 'var(--dash-surface)',
                border: '1px solid var(--dash-border)',
                color: 'var(--dash-text-muted)',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.35rem',
              }}
            >
              <Layers size={13} color="#60A5FA" />
              <span>Organisation: <strong style={{ color: 'var(--dash-text)' }}>{tenantName}</strong></span>
            </span>

            <span
              style={{
                fontSize: '0.75rem',
                fontWeight: 600,
                padding: '0.2rem 0.65rem',
                borderRadius: '0.375rem',
                background: 'rgba(210, 173, 54, 0.1)',
                border: '1px solid rgba(210, 173, 54, 0.25)',
                color: '#D2AD36',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.35rem',
              }}
            >
              <Building2 size={13} color="#D2AD36" />
              <span>School Context: <strong style={{ color: 'var(--dash-text)' }}>{schoolName}</strong></span>
              <span
                style={{
                  fontSize: '0.6875rem',
                  background: '#D2AD36',
                  color: '#0A192E',
                  padding: '0.05rem 0.35rem',
                  borderRadius: '0.25rem',
                  fontWeight: 800,
                }}
              >
                {schoolCode}
              </span>
            </span>
          </div>
          <p style={{ fontSize: '0.75rem', color: 'var(--dash-text-subtle)', marginTop: '0.35rem' }}>
            Configure institutional profile, academic governance, portal access policies, and operational defaults.
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.35rem',
              fontSize: '0.75rem',
              color: '#34D399',
              background: 'rgba(3, 151, 113, 0.12)',
              border: '1px solid rgba(3, 151, 113, 0.25)',
              padding: '0.35rem 0.65rem',
              borderRadius: '0.5rem',
            }}
          >
            <Lock size={13} />
            <span>Staging Isolation Active</span>
          </div>
        </div>
      </div>

      {/* Save Success Alert */}
      {isSaved && (
        <div
          style={{
            background: 'rgba(3, 151, 113, 0.15)',
            border: '1px solid #039771',
            color: '#34D399',
            padding: '0.75rem 1.25rem',
            borderRadius: '0.625rem',
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
            fontSize: '0.8125rem',
            fontWeight: 600,
          }}
        >
          <CheckCircle2 size={16} />
          <span>Institutional profile settings updated and persisted successfully!</span>
        </div>
      )}

      {/* Error Alert */}
      {errorMessage && (
        <div
          style={{
            background: 'rgba(239, 68, 68, 0.15)',
            border: '1px solid #EF4444',
            color: '#F87171',
            padding: '0.75rem 1.25rem',
            borderRadius: '0.625rem',
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
            fontSize: '0.8125rem',
            fontWeight: 600,
          }}
        >
          <AlertCircle size={16} />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* Grid: Institutional Profile Form (Left) & Governance Hub Cards (Right) */}
      <div className="dash-split-grid">
        {/* Left Column: Institutional Profile & Identity */}
        <div className="dash-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', borderBottom: '1px solid var(--dash-border)', paddingBottom: '0.625rem' }}>
            <div>
              <h2 style={{ fontSize: '0.9rem', fontWeight: 700, color: 'var(--dash-text)' }}>
                Institutional Profile
              </h2>
              <p style={{ fontSize: '0.7rem', color: 'var(--dash-text-subtle)' }}>
                Basic institutional metadata and contact details
              </p>
            </div>
            <Building2 size={18} color="#D2AD36" />
          </div>

          <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: '0.875rem' }}>
            {/* Organisation / Tenant Context */}
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.25rem' }}>
                <label style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--dash-text-muted)' }}>
                  Organisation / Tenant
                </label>
                <span style={{ fontSize: '0.6875rem', color: 'var(--dash-text-subtle)' }}>Multi-School Authority</span>
              </div>
              <input
                type="text"
                value={tenantName}
                readOnly
                disabled
                style={{
                  width: '100%',
                  padding: '0.5rem 0.75rem',
                  fontSize: '0.8125rem',
                  borderRadius: '0.5rem',
                  background: 'var(--dash-surface)',
                  border: '1px solid var(--dash-border)',
                  color: 'var(--dash-text-muted)',
                  cursor: 'not-allowed',
                }}
              />
            </div>

            {/* School Name & School Code */}
            <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '0.75rem' }}>
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.25rem' }}>
                  <label style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--dash-text-muted)' }}>
                    Current School
                  </label>
                  <span style={{ fontSize: '0.6875rem', color: 'var(--dash-text-subtle)' }}>Configured Institution</span>
                </div>
                <input
                  type="text"
                  value={schoolName}
                  readOnly
                  disabled
                  style={{
                    width: '100%',
                    padding: '0.5rem 0.75rem',
                    fontSize: '0.8125rem',
                    borderRadius: '0.5rem',
                    background: 'var(--dash-surface)',
                    border: '1px solid var(--dash-border)',
                    color: 'var(--dash-text-muted)',
                    cursor: 'not-allowed',
                  }}
                />
              </div>

              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.25rem' }}>
                  <label style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--dash-text-muted)' }}>
                    School Code
                  </label>
                  <span style={{ fontSize: '0.6875rem', color: 'var(--dash-text-subtle)' }}>Read-Only</span>
                </div>
                <input
                  type="text"
                  value={schoolCode}
                  readOnly
                  disabled
                  placeholder="—"
                  style={{
                    width: '100%',
                    padding: '0.5rem 0.75rem',
                    fontSize: '0.8125rem',
                    fontWeight: 700,
                    letterSpacing: '0.05em',
                    borderRadius: '0.5rem',
                    background: 'var(--dash-surface)',
                    border: '1px solid var(--dash-border)',
                    color: 'var(--dash-text)',
                    cursor: 'not-allowed',
                  }}
                />
              </div>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: 'var(--dash-text-muted)', marginBottom: '0.25rem' }}>
                School Motto
              </label>
              <input
                type="text"
                value={schoolMotto}
                onChange={(e) => setSchoolMotto(e.target.value)}
                style={{
                  width: '100%',
                  padding: '0.5rem 0.75rem',
                  fontSize: '0.8125rem',
                  borderRadius: '0.5rem',
                  background: 'var(--dash-input-bg)',
                  border: '1px solid var(--dash-input-border)',
                  color: 'var(--dash-text)',
                  outline: 'none',
                }}
              />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: 'var(--dash-text-muted)', marginBottom: '0.25rem' }}>
                  Contact Email
                </label>
                <input
                  type="email"
                  value={contactEmail}
                  onChange={(e) => setContactEmail(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '0.5rem 0.75rem',
                    fontSize: '0.8125rem',
                    borderRadius: '0.5rem',
                    background: 'var(--dash-input-bg)',
                    border: '1px solid var(--dash-input-border)',
                    color: 'var(--dash-text)',
                    outline: 'none',
                  }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: 'var(--dash-text-muted)', marginBottom: '0.25rem' }}>
                  Contact Phone
                </label>
                <input
                  type="text"
                  value={contactPhone}
                  onChange={(e) => setContactPhone(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '0.5rem 0.75rem',
                    fontSize: '0.8125rem',
                    borderRadius: '0.5rem',
                    background: 'var(--dash-input-bg)',
                    border: '1px solid var(--dash-input-border)',
                    color: 'var(--dash-text)',
                    outline: 'none',
                  }}
                />
              </div>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: 'var(--dash-text-muted)', marginBottom: '0.25rem' }}>
                Campus Address
              </label>
              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                style={{
                  width: '100%',
                  padding: '0.5rem 0.75rem',
                  fontSize: '0.8125rem',
                  borderRadius: '0.5rem',
                  background: 'var(--dash-input-bg)',
                  border: '1px solid var(--dash-input-border)',
                  color: 'var(--dash-text)',
                  outline: 'none',
                }}
              />
            </div>

            {/* Academic Session Details */}
            {(() => {
              const calendarDisplay = getActiveAcademicCalendarDisplay(academicSession);
              return (
                <div style={{ padding: '0.75rem', borderRadius: '0.5rem', background: 'var(--dash-surface)', border: '1px solid var(--dash-border)', marginTop: '0.25rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.75rem', fontWeight: 600, color: 'var(--dash-text)' }}>
                    <Calendar size={14} color="#D2AD36" />
                    <span>Active Academic Calendar</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.7rem', color: 'var(--dash-text-muted)', marginTop: '0.35rem' }}>
                    <span>Academic Year: <strong id="settings-academic-year">{calendarDisplay.yearLabel}</strong></span>
                    <span>Term: <strong id="settings-academic-term">{calendarDisplay.termLabel}</strong></span>
                    <span>Status: <strong id="settings-academic-status" style={{ color: calendarDisplay.statusColor }}>{calendarDisplay.statusLabel}</strong></span>
                  </div>
                </div>
              );
            })()}

            <div style={{ paddingTop: '0.5rem', display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
              <ReadOnlyGuard>
              <button
                type="submit"
                disabled={isSaving || isLoading}
                style={{
                  padding: '0.5rem 1rem',
                  borderRadius: '0.5rem',
                  fontSize: '0.75rem',
                  fontWeight: 600,
                  background: isSaving ? 'rgba(210, 173, 54, 0.1)' : 'rgba(210, 173, 54, 0.2)',
                  border: '1px solid #D2AD36',
                  color: '#D2AD36',
                  cursor: isSaving || isLoading ? 'not-allowed' : 'pointer',
                  opacity: isSaving || isLoading ? 0.7 : 1,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.35rem',
                  transition: 'all 0.15s ease',
                }}
              >
                {isSaving ? (
                  <>
                    <Loader2 size={14} className="animate-spin" />
                    <span>Saving Settings...</span>
                  </>
                ) : (
                  <>
                    <Save size={14} />
                    <span>Save Profile Settings</span>
                  </>
                )}
              </button>
              </ReadOnlyGuard>

              {isLoading && (
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.75rem', color: 'var(--dash-text-muted)' }}>
                  <Loader2 size={13} className="animate-spin" />
                  <span>Loading institutional data...</span>
                </div>
              )}
            </div>
          </form>
        </div>

        {/* Right Column: Governance Modules Directory */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          <div style={{ padding: '0.25rem 0.5rem' }}>
            <h2 style={{ fontSize: '0.9rem', fontWeight: 700, color: 'var(--dash-text)' }}>
              Governance Modules &amp; Policy Workspaces
            </h2>
            <p style={{ fontSize: '0.7rem', color: 'var(--dash-text-subtle)' }}>
              Configure specific verticals, security rules, and institutional policies
            </p>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.625rem' }}>
            {settingsModules.map((mod, idx) => {
              const Icon = mod.icon;
              return (
                <Link
                  key={idx}
                  href={mod.href}
                  style={{
                    padding: '0.875rem 1rem',
                    borderRadius: '0.75rem',
                    background: 'var(--dash-card-bg)',
                    border: '1px solid var(--dash-border)',
                    textDecoration: 'none',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '1rem',
                    transition: 'all 0.15s ease',
                  }}
                  className="dash-card"
                >
                  <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.875rem' }}>
                    <div
                      style={{
                        width: '34px',
                        height: '34px',
                        borderRadius: '0.5rem',
                        background: 'var(--dash-surface)',
                        border: '1px solid var(--dash-border)',
                        color: mod.badgeColor,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                      }}
                    >
                      <Icon size={16} />
                    </div>
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                        <span style={{ fontSize: '0.8125rem', fontWeight: 700, color: 'var(--dash-text)' }}>
                          {mod.title}
                        </span>
                        <span
                          style={{
                            fontSize: '0.625rem',
                            fontWeight: 700,
                            padding: '0.1rem 0.4rem',
                            borderRadius: '4px',
                            background: 'var(--dash-surface)',
                            color: mod.badgeColor,
                            border: `1px solid ${mod.badgeColor}40`,
                          }}
                        >
                          {mod.badge}
                        </span>
                      </div>
                      <p style={{ fontSize: '0.7rem', color: 'var(--dash-text-muted)', marginTop: '0.2rem', lineHeight: 1.3 }}>
                        {mod.description}
                      </p>
                    </div>
                  </div>

                  <ChevronRight size={16} color="var(--dash-text-subtle)" style={{ flexShrink: 0 }} />
                </Link>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
