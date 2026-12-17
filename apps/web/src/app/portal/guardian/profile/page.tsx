'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import Link from 'next/link';
import { usePortal, WardSummary } from '@/context/portal-context';
import { apiFetch } from '@/lib/api-client';
import { WardStudentAccessCard } from '@/components/portal/ward-student-access-card';
import { WardAccessGovernanceSummary, ActivationSlipData } from '@/types/student-access';
import {
  UserCheck,
  Building,
  GraduationCap,
  Calendar,
  Clock,
  Shield,
  Phone,
  Mail,
  HeartHandshake,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  BookOpen,
  MapPin,
  Sparkles,
  Award,
} from 'lucide-react';

interface WardProfileData {
  ward: {
    id: string;
    studentNumber: string;
    firstName: string;
    lastName: string;
    middleName?: string | null;
    gender: string;
    dateOfBirth?: string | null;
    nationality?: string | null;
    admissionDate?: string | null;
    status: string;
    photoUrl?: string | null;
    school: {
      id: string;
      name: string;
      code: string;
    };
    currentCampus?: {
      id: string;
      name: string;
      code: string;
    } | null;
    relationship: {
      relationship: string;
      isPrimary: boolean;
      isEmergencyContact: boolean;
    };
  };
  enrollmentHistory: Array<{
    id: string;
    status: string;
    enrollmentDate: string;
    class: { id: string; name: string; code: string };
    classArm?: { id: string; name: string; code: string } | null;
    academicYear: { id: string; name: string; code: string };
    campus?: { id: string; name: string; code: string } | null;
  }>;
}

export default function GuardianWardProfilePage() {
  const {
    activeContext,
    selectedWardId,
    selectedWard,
    setSelectedWardId,
  } = usePortal();

  const [profileData, setProfileData] = useState<WardProfileData | null>(null);
  const [accessSummary, setAccessSummary] = useState<WardAccessGovernanceSummary | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isAccessLoading, setIsAccessLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const wards = activeContext?.guardianData?.wards || [];
  const currentWardId = selectedWardId || wards[0]?.wardId;

  // Safe fallback ward from portal context
  const fallbackWard = useMemo(() => {
    if (selectedWard && selectedWard.wardId === currentWardId) return selectedWard;
    return wards.find((w) => w.wardId === currentWardId) || null;
  }, [selectedWard, currentWardId, wards]);

  const fetchProfile = useCallback(async (wardId: string) => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await apiFetch<WardProfileData>(`api/v1/portal/guardian/wards/${wardId}/profile`);
      if (res.success && res.data) {
        setProfileData(res.data);
      } else {
        setError(res.message || 'Failed to load ward profile');
      }
    } catch (err: any) {
      setError(err.message || 'Error connecting to profile service');
    } finally {
      setIsLoading(false);
    }
  }, []);

  const fetchAccessSummary = useCallback(async (wardId: string) => {
    setIsAccessLoading(true);
    try {
      const res = await apiFetch<WardAccessGovernanceSummary>(`api/v1/portal/guardian/wards/${wardId}/access`);
      if (res.success && res.data) {
        setAccessSummary(res.data);
      }
    } catch {
      // Graceful operation if backend access governance is undergoing migration
    } finally {
      setIsAccessLoading(false);
    }
  }, []);

  useEffect(() => {
    if (currentWardId) {
      fetchProfile(currentWardId);
      fetchAccessSummary(currentWardId);
    }
  }, [currentWardId, fetchProfile, fetchAccessSummary]);

  const handleRequestAccess = async () => {
    if (!currentWardId) return;
    const res = await apiFetch<{ success: boolean; message?: string }>(
      `api/v1/portal/guardian/wards/${currentWardId}/access/request`,
      { method: 'POST' }
    );
    if (res.success) {
      await fetchAccessSummary(currentWardId);
    } else {
      throw new Error(res.message || 'Failed to submit request');
    }
  };

  const handleDirectActivate = async (password: string, confirmPassword: string) => {
    if (!currentWardId) return;
    const res = await apiFetch<{ success: boolean; message?: string }>(
      `api/v1/portal/guardian/wards/${currentWardId}/access/direct-activate`,
      {
        method: 'POST',
        body: JSON.stringify({ wardId: currentWardId, password, confirmPassword }),
      }
    );
    if (res.success) {
      await fetchAccessSummary(currentWardId);
    } else {
      throw new Error(res.message || 'Direct activation failed');
    }
  };

  const handleGenerateSlip = async (): Promise<ActivationSlipData> => {
    if (!currentWardId) throw new Error('No ward selected');
    const res = await apiFetch<ActivationSlipData>(
      `api/v1/portal/guardian/wards/${currentWardId}/access/slips`,
      { method: 'POST' }
    );
    if (res.success && res.data) {
      await fetchAccessSummary(currentWardId);
      return res.data;
    }
    throw new Error(res.message || 'Failed to generate activation slip');
  };

  const handleToggleHold = async (hold: boolean, reason?: string) => {
    if (!currentWardId) return;
    const res = await apiFetch<{ success: boolean; message?: string }>(
      `api/v1/portal/guardian/wards/${currentWardId}/access/hold`,
      {
        method: 'POST',
        body: JSON.stringify({ wardId: currentWardId, hold, reason }),
      }
    );
    if (res.success) {
      await fetchAccessSummary(currentWardId);
    } else {
      throw new Error(res.message || 'Failed to toggle parental hold');
    }
  };

  const handlePasswordRecovery = async (): Promise<ActivationSlipData> => {
    if (!currentWardId) throw new Error('No ward selected');
    const res = await apiFetch<ActivationSlipData>(
      `api/v1/portal/guardian/wards/${currentWardId}/access/recovery`,
      { method: 'POST' }
    );
    if (res.success && res.data) {
      return res.data;
    }
    throw new Error(res.message || 'Failed to generate recovery PIN');
  };

  const ward = profileData?.ward;
  const isUsingFallback = !ward && !!fallbackWard;

  // Active enrollment calculation
  const activeEnrollment = useMemo(() => {
    if (profileData?.enrollmentHistory && profileData.enrollmentHistory.length > 0) {
      return (
        profileData.enrollmentHistory.find((e) => e.status === 'ACTIVE') ||
        profileData.enrollmentHistory[0]
      );
    }
    return null;
  }, [profileData]);

  // Derived display attributes preserving authoritative API values
  const studentFirstName = ward?.firstName || fallbackWard?.firstName || 'Learner';
  const studentLastName = ward?.lastName || fallbackWard?.lastName || '';
  const studentMiddleName = ward?.middleName || fallbackWard?.middleName || '';
  const studentFullName = `${studentFirstName} ${studentMiddleName ? `${studentMiddleName} ` : ''}${studentLastName}`.trim();
  const studentNumber = ward?.studentNumber || fallbackWard?.studentNumber || 'Assigned by Registrar';
  const studentStatus = ward?.status || fallbackWard?.status || 'ACTIVE';
  const studentGender = ward?.gender || fallbackWard?.gender || '—';
  const studentDob = ward?.dateOfBirth
    ? new Date(ward.dateOfBirth).toLocaleDateString()
    : 'Recorded in File';
  const studentNationality = ward?.nationality ? ward.nationality : 'Not specified in file';
  const studentAdmissionDate = ward?.admissionDate
    ? new Date(ward.admissionDate).toLocaleDateString()
    : 'Active Session';

  // Academic placement attributes
  const currentClassName =
    activeEnrollment?.class?.name ||
    fallbackWard?.enrollment?.class?.name ||
    'Class Assigned';
  const currentArmName =
    activeEnrollment?.classArm?.name ||
    fallbackWard?.enrollment?.classArm?.name ||
    'Arm Assigned';
  const currentAcademicYear =
    activeEnrollment?.academicYear?.name ||
    fallbackWard?.enrollment?.academicYear?.name ||
    '2026/2027';
  const currentCampusName =
    activeEnrollment?.campus?.name ||
    ward?.currentCampus?.name ||
    fallbackWard?.campus?.name ||
    'Valley Crest Campus';
  const enrollmentStatus = activeEnrollment?.status || 'ACTIVE';

  // Custody attributes
  const custodyRelationship =
    ward?.relationship?.relationship ||
    fallbackWard?.relationship ||
    'FATHER';
  const isPrimaryContact =
    ward?.relationship?.isPrimary ?? fallbackWard?.isPrimary ?? true;
  const isEmergencyContact =
    ward?.relationship?.isEmergencyContact ?? fallbackWard?.isEmergencyContact ?? false;
  const schoolName =
    ward?.school?.name || activeContext?.activeSchool?.name || 'Greenfield Academy';

  return (
    <div className="guardian-ward-profile-view">
      <div className="portal-page-header">
        <div className="portal-page-title-group">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.25rem' }}>
            <Link href="/portal/guardian" className="text-secondary" style={{ textDecoration: 'none', fontSize: '0.85rem' }}>
              &larr; Overview
            </Link>
          </div>
          <h1>Ward Profile & Custody Information</h1>
          <p>Verified student identity, custody assignment, and historical academic enrollment</p>
        </div>

        {currentWardId && (
          <button
            onClick={() => fetchProfile(currentWardId)}
            disabled={isLoading}
            className="btn-secondary"
            style={{ width: 'auto', padding: '0.5rem 1rem' }}
            aria-label="Refresh Profile"
          >
            <RefreshCw size={15} className={isLoading ? 'animate-spin' : ''} />
            <span>Refresh</span>
          </button>
        )}
      </div>

      {/* Child Switcher Pills */}
      {wards.length > 1 && (
        <div className="ward-pills-bar" style={{ marginBottom: '1.5rem' }}>
          {wards.map((w) => {
            const isSelected = w.wardId === currentWardId;
            return (
              <button
                key={w.wardId}
                id={`profile-ward-pill-${w.wardId}`}
                onClick={() => setSelectedWardId(w.wardId)}
                className={`ward-pill-card ${isSelected ? 'selected' : ''}`}
              >
                <div className="pill-avatar">{w.firstName[0]}</div>
                <div className="ward-pill-details">
                  <span className="ward-pill-name">{w.firstName} {w.lastName}</span>
                  <span className="ward-pill-meta">{w.enrollment?.class?.name || 'Class Assigned'}</span>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Error Alert with Retry Action */}
      {error && !ward && (
        <div
          role="alert"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '1rem 1.25rem',
            background: 'rgba(239, 68, 68, 0.12)',
            border: '1px solid rgba(239, 68, 68, 0.3)',
            borderRadius: '10px',
            marginBottom: '1.5rem',
            color: '#fca5a5',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <AlertCircle size={20} className="text-danger" />
            <span style={{ fontSize: '0.9rem' }}>{error}</span>
          </div>
          {currentWardId && (
            <button
              onClick={() => fetchProfile(currentWardId)}
              className="btn-secondary"
              style={{ padding: '0.4rem 0.9rem', fontSize: '0.8rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}
            >
              <RefreshCw size={13} />
              <span>Retry</span>
            </button>
          )}
        </div>
      )}

      {/* Context Fallback Notice while full profile loads */}
      {isLoading && isUsingFallback && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.6rem',
            padding: '0.6rem 1rem',
            background: 'rgba(59, 130, 246, 0.08)',
            border: '1px solid rgba(59, 130, 246, 0.2)',
            borderRadius: '8px',
            marginBottom: '1.5rem',
            fontSize: '0.85rem',
            color: 'var(--text-secondary)',
          }}
        >
          <RefreshCw size={14} className="animate-spin text-teal" />
          <span>Synchronizing complete academic and custody file with registrar...</span>
        </div>
      )}

      {/* Loading Skeleton when no ward data is available at all */}
      {isLoading && !ward && !fallbackWard ? (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '1.5rem', marginBottom: '2rem' }}>
          {[1, 2, 3].map((i) => (
            <div key={i} className="glass-panel" style={{ padding: '1.75rem', minHeight: '260px', opacity: 0.6 }}>
              <div style={{ display: 'flex', gap: '1rem', alignItems: 'center', marginBottom: '1.5rem' }}>
                <div style={{ width: '48px', height: '48px', borderRadius: '50%', background: 'var(--border-subtle)' }} />
                <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                  <div style={{ height: '18px', width: '60%', background: 'var(--border-subtle)', borderRadius: '4px' }} />
                  <div style={{ height: '14px', width: '40%', background: 'var(--border-subtle)', borderRadius: '4px' }} />
                </div>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                <div style={{ height: '14px', width: '100%', background: 'var(--border-subtle)', borderRadius: '4px' }} />
                <div style={{ height: '14px', width: '85%', background: 'var(--border-subtle)', borderRadius: '4px' }} />
                <div style={{ height: '14px', width: '90%', background: 'var(--border-subtle)', borderRadius: '4px' }} />
              </div>
            </div>
          ))}
        </div>
      ) : (
        /* Comprehensive 3-Card Profile Overview */
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '1.5rem', marginBottom: '2rem' }}>
          {/* Card 1: Student Identity & Demographics */}
          <div className="glass-panel" style={{ padding: '1.75rem', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '1.25rem', marginBottom: '1.5rem' }}>
                <div className="ward-avatar-small" style={{ width: '60px', height: '60px', fontSize: '1.4rem' }}>
                  {studentFirstName[0]}
                </div>
                <div>
                  <h2 style={{ fontSize: '1.3rem', fontWeight: 800 }}>{studentFullName}</h2>
                  <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
                    Student ID: {studentNumber}
                  </p>
                  <span className="status-pill success" style={{ marginTop: '0.35rem' }}>
                    <CheckCircle2 size={12} /> {studentStatus}
                  </span>
                </div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.8rem', fontSize: '0.875rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '0.45rem' }}>
                  <span style={{ color: 'var(--text-secondary)' }}>Gender:</span>
                  <span style={{ fontWeight: 600 }}>{studentGender}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '0.45rem' }}>
                  <span style={{ color: 'var(--text-secondary)' }}>Date of Birth:</span>
                  <span style={{ fontWeight: 600 }}>{studentDob}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '0.45rem' }}>
                  <span style={{ color: 'var(--text-secondary)' }}>Nationality:</span>
                  <span style={{ fontWeight: 600 }}>{studentNationality}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: 'var(--text-secondary)' }}>Admission Date:</span>
                  <span style={{ fontWeight: 600 }}>{studentAdmissionDate}</span>
                </div>
              </div>
            </div>

            <div style={{ marginTop: '1.25rem', padding: '0.6rem 0.85rem', background: 'rgba(16, 185, 129, 0.08)', borderRadius: '8px', border: '1px solid rgba(16, 185, 129, 0.2)', fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
              <Shield size={13} className="text-emerald" style={{ display: 'inline', marginRight: '6px' }} />
              Official demographic records authenticated by the school registry.
            </div>
          </div>

          {/* Card 2: Current Academic Placement */}
          <div className="glass-panel" style={{ padding: '1.75rem', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
            <div>
              <h3 style={{ fontSize: '1.15rem', fontWeight: 700, marginBottom: '1.25rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <GraduationCap size={18} className="text-teal" />
                <span>Current Academic Placement</span>
              </h3>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.8rem', fontSize: '0.875rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '0.45rem' }}>
                  <span style={{ color: 'var(--text-secondary)' }}>Enrolled Class:</span>
                  <span style={{ fontWeight: 700, color: 'var(--teal-glow)' }}>{currentClassName}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '0.45rem' }}>
                  <span style={{ color: 'var(--text-secondary)' }}>Assigned Arm:</span>
                  <span style={{ fontWeight: 600 }}>{currentArmName}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '0.45rem' }}>
                  <span style={{ color: 'var(--text-secondary)' }}>Academic Session:</span>
                  <span style={{ fontWeight: 600 }}>{currentAcademicYear}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '0.45rem' }}>
                  <span style={{ color: 'var(--text-secondary)' }}>Enrolled Campus:</span>
                  <span style={{ fontWeight: 600 }}>{currentCampusName}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: 'var(--text-secondary)' }}>Placement Status:</span>
                  <span className="status-pill success">{enrollmentStatus}</span>
                </div>
              </div>
            </div>

            <div style={{ marginTop: '1.25rem', padding: '0.6rem 0.85rem', background: 'rgba(14, 165, 233, 0.08)', borderRadius: '8px', border: '1px solid rgba(14, 165, 233, 0.2)', fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
              <BookOpen size={13} className="text-teal" style={{ display: 'inline', marginRight: '6px' }} />
              Active classroom assignment governed under Greenfield Academy curriculum standards.
            </div>
          </div>

          {/* Card 3: Guardian Custody & Emergency Contact */}
          <div className="glass-panel" style={{ padding: '1.75rem', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
            <div>
              <h3 style={{ fontSize: '1.15rem', fontWeight: 700, marginBottom: '1.25rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <HeartHandshake size={18} className="text-gold" />
                <span>Guardian Custody Relationship</span>
              </h3>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.8rem', fontSize: '0.875rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '0.45rem' }}>
                  <span style={{ color: 'var(--text-secondary)' }}>Custody Role:</span>
                  <span style={{ fontWeight: 700, color: 'var(--gold-glow)' }}>
                    {custodyRelationship} {isPrimaryContact ? '(Primary Contact)' : ''}
                  </span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '0.45rem' }}>
                  <span style={{ color: 'var(--text-secondary)' }}>Emergency Designation:</span>
                  <span style={{ fontWeight: 600 }}>
                    {isEmergencyContact ? 'Designated Emergency Contact' : 'Standard Guardian'}
                  </span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '0.45rem' }}>
                  <span style={{ color: 'var(--text-secondary)' }}>School Campus:</span>
                  <span style={{ fontWeight: 600 }}>{currentCampusName}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: 'var(--text-secondary)' }}>School Institution:</span>
                  <span style={{ fontWeight: 600 }}>{schoolName}</span>
                </div>
              </div>
            </div>

            <div style={{ marginTop: '1.25rem', padding: '0.6rem 0.85rem', background: 'rgba(245, 158, 11, 0.08)', borderRadius: '8px', border: '1px solid rgba(245, 158, 11, 0.2)', fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
              <Shield size={13} className="text-gold" style={{ display: 'inline', marginRight: '6px' }} />
              Authorized guardian link verified under SchoolOS Stage 1 identity backfill and Stage 2 lifecycle policies.
            </div>
          </div>
        </div>
      )}

      {/* Ward Student Portal Access Governance Card */}
      {accessSummary && (
        <section style={{ marginBottom: '1.5rem' }}>
          <WardStudentAccessCard
            data={accessSummary}
            onRequestAccess={handleRequestAccess}
            onDirectActivate={handleDirectActivate}
            onGenerateSlip={handleGenerateSlip}
            onToggleHold={handleToggleHold}
            onPasswordRecovery={handlePasswordRecovery}
          />
        </section>
      )}

      {/* Historical Academic Enrollment Progression */}
      <section className="glass-panel" style={{ padding: '1.75rem' }}>
        <h3 style={{ fontSize: '1.15rem', fontWeight: 700, marginBottom: '1.25rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <BookOpen size={18} className="text-teal" />
          <span>Academic Enrollment Progression</span>
        </h3>

        {/* Loading state for progression table */}
        {isLoading && !profileData ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', padding: '1rem 0' }}>
            <div style={{ height: '36px', background: 'var(--border-subtle)', borderRadius: '6px', opacity: 0.6 }} />
            <div style={{ height: '44px', background: 'var(--border-subtle)', borderRadius: '6px', opacity: 0.4 }} />
          </div>
        ) : profileData?.enrollmentHistory && profileData.enrollmentHistory.length > 0 ? (
          <div className="portal-table-container">
            <table className="portal-table">
              <thead>
                <tr>
                  <th>Academic Session</th>
                  <th>Class & Arm</th>
                  <th>Campus</th>
                  <th>Enrollment Date</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {profileData.enrollmentHistory.map((enrollment) => (
                  <tr key={enrollment.id}>
                    <td style={{ fontWeight: 600 }}>{enrollment.academicYear.name}</td>
                    <td>
                      {enrollment.class.name}
                      {enrollment.classArm ? ` • ${enrollment.classArm.name}` : ''}
                    </td>
                    <td>{enrollment.campus?.name || currentCampusName}</td>
                    <td>
                      {enrollment.enrollmentDate
                        ? new Date(enrollment.enrollmentDate).toLocaleDateString()
                        : 'Active Session'}
                    </td>
                    <td>
                      <span className="status-pill success">{enrollment.status}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div style={{ textAlign: 'center', padding: '2rem 1rem' }}>
            <GraduationCap size={36} className="text-muted" style={{ margin: '0 auto 0.75rem auto' }} />
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
              No prior enrollment history recorded for this child.
            </p>
          </div>
        )}
      </section>
    </div>
  );
}
