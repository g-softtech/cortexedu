'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { usePortal, WardSummary } from '@/context/portal-context';
import { apiFetch } from '@/lib/api-client';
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
  RefreshCw,
  ArrowLeft,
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
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const wards = activeContext?.guardianData?.wards || [];
  const currentWardId = selectedWardId || wards[0]?.wardId;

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

  useEffect(() => {
    if (currentWardId) {
      fetchProfile(currentWardId);
    }
  }, [currentWardId, fetchProfile]);

  const ward = profileData?.ward;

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

      {/* Profile Overview Card */}
      {ward && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '1.5rem', marginBottom: '2rem' }}>
          {/* Personal Details */}
          <div className="glass-panel" style={{ padding: '1.75rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '1.25rem', marginBottom: '1.5rem' }}>
              <div className="ward-avatar-small" style={{ width: '64px', height: '64px', fontSize: '1.5rem' }}>
                {ward.firstName[0]}
              </div>
              <div>
                <h2 style={{ fontSize: '1.35rem', fontWeight: 800 }}>
                  {ward.firstName} {ward.middleName ? `${ward.middleName} ` : ''}{ward.lastName}
                </h2>
                <p style={{ color: 'var(--text-secondary)', fontSize: '0.875rem' }}>
                  Student ID: {ward.studentNumber || 'Assigned by Registrar'}
                </p>
                <span className="status-pill success" style={{ marginTop: '0.4rem' }}>
                  <CheckCircle2 size={12} /> {ward.status}
                </span>
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem', fontSize: '0.9rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '0.5rem' }}>
                <span style={{ color: 'var(--text-secondary)' }}>Gender:</span>
                <span style={{ fontWeight: 600 }}>{ward.gender}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '0.5rem' }}>
                <span style={{ color: 'var(--text-secondary)' }}>Date of Birth:</span>
                <span style={{ fontWeight: 600 }}>
                  {ward.dateOfBirth ? new Date(ward.dateOfBirth).toLocaleDateString() : 'Recorded in File'}
                </span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '0.5rem' }}>
                <span style={{ color: 'var(--text-secondary)' }}>Nationality:</span>
                <span style={{ fontWeight: 600 }}>{ward.nationality || 'Nigerian'}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--text-secondary)' }}>Admission Date:</span>
                <span style={{ fontWeight: 600 }}>
                  {ward.admissionDate ? new Date(ward.admissionDate).toLocaleDateString() : 'Active Session'}
                </span>
              </div>
            </div>
          </div>

          {/* Custody & Campus Link */}
          <div className="glass-panel" style={{ padding: '1.75rem', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
            <div>
              <h3 style={{ fontSize: '1.15rem', fontWeight: 700, marginBottom: '1.25rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <HeartHandshake size={18} className="text-gold" />
                <span>Guardian Custody Relationship</span>
              </h3>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem', fontSize: '0.9rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '0.5rem' }}>
                  <span style={{ color: 'var(--text-secondary)' }}>Custody Role:</span>
                  <span style={{ fontWeight: 700, color: 'var(--gold-glow)' }}>
                    {ward.relationship.relationship} {ward.relationship.isPrimary ? '(Primary Contact)' : ''}
                  </span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '0.5rem' }}>
                  <span style={{ color: 'var(--text-secondary)' }}>Emergency Contact:</span>
                  <span style={{ fontWeight: 600 }}>
                    {ward.relationship.isEmergencyContact ? 'Designated Emergency Contact' : 'Standard Guardian'}
                  </span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '0.5rem' }}>
                  <span style={{ color: 'var(--text-secondary)' }}>School Campus:</span>
                  <span style={{ fontWeight: 600 }}>{ward.currentCampus?.name || 'Main Campus'}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: 'var(--text-secondary)' }}>School Institution:</span>
                  <span style={{ fontWeight: 600 }}>{ward.school.name}</span>
                </div>
              </div>
            </div>

            <div style={{ marginTop: '1.5rem', padding: '0.75rem', background: 'rgba(245, 158, 11, 0.08)', borderRadius: '8px', border: '1px solid rgba(245, 158, 11, 0.2)', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
              <Shield size={14} className="text-gold" style={{ display: 'inline', marginRight: '6px' }} />
              Authorized guardian link verified under SchoolOS Stage 1 identity backfill and Stage 2 lifecycle policies.
            </div>
          </div>
        </div>
      )}

      {/* Historical Academic Enrollment */}
      <section className="glass-panel" style={{ padding: '1.75rem' }}>
        <h3 style={{ fontSize: '1.15rem', fontWeight: 700, marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <GraduationCap size={18} className="text-teal" />
          <span>Academic Enrollment Progression</span>
        </h3>

        {profileData?.enrollmentHistory && profileData.enrollmentHistory.length > 0 ? (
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
                    <td>{enrollment.campus?.name || 'Main Campus'}</td>
                    <td>{new Date(enrollment.enrollmentDate).toLocaleDateString()}</td>
                    <td>
                      <span className="status-pill success">{enrollment.status}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
            No prior enrollment history recorded for this child.
          </p>
        )}
      </section>
    </div>
  );
}
