'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { usePortal } from '@/context/portal-context';
import { apiFetch } from '@/lib/api-client';
import { StudentPortalDisabledBanner } from '@/components/portal/portal-policy-banner';
import {
  UserCheck,
  Building,
  GraduationCap,
  Calendar,
  CheckCircle2,
  RefreshCw,
  Shield,
} from 'lucide-react';

interface StudentProfileData {
  student: {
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

export default function StudentProfilePage() {
  const { activeContext } = usePortal();

  const [profileData, setProfileData] = useState<StudentProfileData | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const portalConfig = activeContext?.portalConfig;
  const isStudentPortalEnabled = portalConfig?.isStudentPortalEnabled ?? false;

  const fetchProfile = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await apiFetch<StudentProfileData>('api/v1/portal/student/profile');
      if (res.success && res.data) {
        setProfileData(res.data);
      } else {
        setError(res.message || 'Failed to retrieve student profile');
      }
    } catch (err: any) {
      setError(err.message || 'Error connecting to student profile service');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isStudentPortalEnabled) {
      fetchProfile();
    } else {
      setIsLoading(false);
    }
  }, [isStudentPortalEnabled, fetchProfile]);

  if (!isStudentPortalEnabled && !isLoading) {
    return <StudentPortalDisabledBanner schoolName={activeContext?.activeSchool?.name} />;
  }

  const student = profileData?.student;

  return (
    <div className="student-profile-view">
      <div className="portal-page-header">
        <div className="portal-page-title-group">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.25rem' }}>
            <Link href="/portal/student" className="text-secondary" style={{ textDecoration: 'none', fontSize: '0.85rem' }}>
              &larr; Overview
            </Link>
          </div>
          <h1>My Student Profile</h1>
          <p>Verified student identity, school enrollment, and curriculum assignment</p>
        </div>

        <button
          onClick={fetchProfile}
          disabled={isLoading}
          className="btn-secondary"
          style={{ width: 'auto', padding: '0.5rem 1rem' }}
        >
          <RefreshCw size={15} className={isLoading ? 'animate-spin' : ''} />
          <span>Refresh</span>
        </button>
      </div>

      {student && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '1.5rem', marginBottom: '2rem' }}>
          {/* Identity Card */}
          <div className="glass-panel" style={{ padding: '1.75rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '1.25rem', marginBottom: '1.5rem' }}>
              <div className="ward-avatar-small" style={{ width: '64px', height: '64px', fontSize: '1.5rem', background: 'linear-gradient(135deg, #0D9488 0%, #0A192E 100%)' }}>
                {student.firstName[0]}
              </div>
              <div>
                <h2 style={{ fontSize: '1.35rem', fontWeight: 800 }}>
                  {student.firstName} {student.middleName ? `${student.middleName} ` : ''}{student.lastName}
                </h2>
                <p style={{ color: 'var(--text-secondary)', fontSize: '0.875rem' }}>
                  Student ID: {student.studentNumber}
                </p>
                <span className="status-pill success" style={{ marginTop: '0.4rem' }}>
                  <CheckCircle2 size={12} /> {student.status}
                </span>
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem', fontSize: '0.9rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '0.5rem' }}>
                <span style={{ color: 'var(--text-secondary)' }}>Gender:</span>
                <span style={{ fontWeight: 600 }}>{student.gender}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '0.5rem' }}>
                <span style={{ color: 'var(--text-secondary)' }}>Date of Birth:</span>
                <span style={{ fontWeight: 600 }}>
                  {student.dateOfBirth ? new Date(student.dateOfBirth).toLocaleDateString() : 'On File'}
                </span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '0.5rem' }}>
                <span style={{ color: 'var(--text-secondary)' }}>Nationality:</span>
                <span style={{ fontWeight: 600 }}>{student.nationality || 'Nigerian'}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--text-secondary)' }}>Admission Date:</span>
                <span style={{ fontWeight: 600 }}>
                  {student.admissionDate ? new Date(student.admissionDate).toLocaleDateString() : 'Active Term'}
                </span>
              </div>
            </div>
          </div>

          {/* School & Campus Context */}
          <div className="glass-panel" style={{ padding: '1.75rem', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
            <div>
              <h3 style={{ fontSize: '1.15rem', fontWeight: 700, marginBottom: '1.25rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <Building size={18} className="text-teal" />
                <span>School Enrollment Context</span>
              </h3>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem', fontSize: '0.9rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '0.5rem' }}>
                  <span style={{ color: 'var(--text-secondary)' }}>School:</span>
                  <span style={{ fontWeight: 600 }}>{student.school.name}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '0.5rem' }}>
                  <span style={{ color: 'var(--text-secondary)' }}>Campus:</span>
                  <span style={{ fontWeight: 600 }}>{student.currentCampus?.name || 'Main Campus'}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: 'var(--text-secondary)' }}>Portal Access Level:</span>
                  <span style={{ fontWeight: 700, color: 'var(--teal-accent)' }}>
                    Student Self-Service Enabled
                  </span>
                </div>
              </div>
            </div>

            <div style={{ marginTop: '1.5rem', padding: '0.75rem', background: 'rgba(20, 184, 166, 0.08)', borderRadius: '8px', border: '1px solid rgba(20, 184, 166, 0.2)', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
              <Shield size={14} className="text-teal" style={{ display: 'inline', marginRight: '6px' }} />
              Authenticated student session with direct access to personal academic records.
            </div>
          </div>
        </div>
      )}

      {/* Historical Academic Enrollment */}
      <section className="glass-panel" style={{ padding: '1.75rem' }}>
        <h3 style={{ fontSize: '1.15rem', fontWeight: 700, marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <GraduationCap size={18} className="text-gold" />
          <span>My Enrollment Progression</span>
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
            No prior enrollment records.
          </p>
        )}
      </section>
    </div>
  );
}
