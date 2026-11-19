'use client';

import React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { usePortal } from '@/context/portal-context';
import {
  ShieldAlert,
  Lock,
  ArrowRightLeft,
  ArrowLeft,
  Users,
  Info,
  Building,
  Calendar,
} from 'lucide-react';

interface StudentPortalDisabledBannerProps {
  schoolName?: string;
}

export function StudentPortalDisabledBanner({ schoolName }: StudentPortalDisabledBannerProps) {
  const router = useRouter();
  const { availableExperiences, switchRole } = usePortal();

  const hasGuardianRole = availableExperiences.some((e) => e.role === 'GUARDIAN' && e.isAvailable);

  const handleSwitchToGuardian = async () => {
    await switchRole('GUARDIAN');
    router.push('/portal/guardian');
  };

  return (
    <div className="policy-banner-container glass-panel" id="student-portal-disabled-banner">
      <div className="policy-banner-icon-wrapper danger">
        <ShieldAlert size={36} className="text-danger" />
      </div>

      <div className="policy-banner-content">
        <h2 className="policy-banner-title">Student Portal Disabled</h2>
        <p className="policy-banner-description">
          The Student Portal for <strong>{schoolName || 'this school'}</strong> is currently disabled
          by the school administration. In accordance with school policy, student self-service access
          to academic reports, attendance registers, and financial accounts is temporarily restricted.
        </p>

        <div className="policy-banner-actions">
          {hasGuardianRole ? (
            <button
              id="banner-switch-to-guardian-btn"
              onClick={handleSwitchToGuardian}
              className="btn-primary"
              style={{ maxWidth: '300px' }}
            >
              <Users size={16} />
              <span>Switch to Guardian Portal</span>
            </button>
          ) : (
            <Link href="/dashboard" className="btn-secondary" style={{ maxWidth: '240px' }}>
              <ArrowLeft size={16} />
              <span>Return to Workspace</span>
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}

interface SectionDisabledBannerProps {
  title: string;
  description: string;
  sectionName: string;
  icon?: React.ReactNode;
}

export function SectionDisabledBanner({
  title,
  description,
  sectionName,
  icon,
}: SectionDisabledBannerProps) {
  return (
    <div className="policy-section-disabled glass-panel" id={`section-disabled-${sectionName.toLowerCase()}`}>
      <div className="policy-banner-icon-wrapper warning">
        {icon || <Lock size={32} className="text-amber" />}
      </div>
      <div className="policy-banner-content">
        <h3 className="policy-section-title">{title}</h3>
        <p className="policy-section-desc">{description}</p>
        <div className="policy-badge-info">
          <Info size={14} />
          <span>School Administration Policy: {sectionName} Restricted</span>
        </div>
      </div>
    </div>
  );
}

export function NoLinkedWardsBanner({ schoolName }: { schoolName?: string }) {
  return (
    <div className="policy-banner-container glass-panel" id="no-linked-wards-banner">
      <div className="policy-banner-icon-wrapper info">
        <Users size={36} className="text-teal" />
      </div>

      <div className="policy-banner-content">
        <h2 className="policy-banner-title">No Linked Children Found</h2>
        <p className="policy-banner-description">
          Your Guardian account is not currently linked to any active students at{' '}
          <strong>{schoolName || 'this school'}</strong>. Please contact the school administrative
          office or registrar to issue an official Guardian Link or invitation token.
        </p>
        <div className="policy-banner-actions">
          <Link href="/dashboard" className="btn-secondary" style={{ maxWidth: '240px' }}>
            <ArrowLeft size={16} />
            <span>Return to Workspace</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
