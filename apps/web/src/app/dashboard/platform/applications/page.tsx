'use client';

import React from 'react';
import Link from 'next/link';
import { useAuth } from '@/context/auth-context';
import { FileCheck2, Shield, ArrowLeft } from 'lucide-react';
import { SchoolApplicationsPanel } from '@/components/platform/school-applications-panel';

export default function PlatformApplicationsPage() {
  const { user, isLoading } = useAuth();
  const isSuperAdmin = user?.platformRole === 'SUPER_ADMIN';

  if (isLoading) {
    return (
      <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--dash-text-muted)' }}>
        Loading School Applications Queue...
      </div>
    );
  }

  if (!isSuperAdmin) {
    return (
      <div className="dash-card" style={{ padding: '2rem', maxWidth: '640px', margin: '2rem auto' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', color: '#FCA5A5', marginBottom: '0.5rem' }}>
          <Shield size={20} />
          <h1 style={{ fontSize: '1.15rem', fontWeight: 700, margin: 0 }}>Platform Super Admin Required</h1>
        </div>
        <p style={{ color: 'var(--dash-text-muted)', margin: 0, fontSize: '0.9rem' }}>
          Only Platform Super Administrators can review public school onboarding applications.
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
            <FileCheck2 size={20} style={{ color: 'var(--gold-glow)' }} />
            <h1 style={{ fontSize: '1.35rem', fontWeight: 800, margin: 0 }}>
              Public School Onboarding Applications
            </h1>
          </div>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', margin: '0.25rem 0 0' }}>
            Review submitted school onboarding requests, request clarifications, approve provisioning, or issue status/activation recovery links.
          </p>
        </div>

        <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}>
          <Link href="/dashboard/platform" className="btn-secondary" style={{ width: 'auto', padding: '0.5rem 0.9rem', textDecoration: 'none', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
            <ArrowLeft size={14} />
            <span>Platform Overview</span>
          </Link>
          <Link href="/dashboard/platform/schools" className="btn-secondary" style={{ width: 'auto', padding: '0.5rem 0.9rem', textDecoration: 'none' }}>
            Platform Schools
          </Link>
        </div>
      </div>

      <SchoolApplicationsPanel />
    </div>
  );
}
