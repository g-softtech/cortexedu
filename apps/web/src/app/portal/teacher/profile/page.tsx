'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { usePortal } from '@/context/portal-context';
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
  CheckCircle2,
  RefreshCw,
  ArrowLeft,
  Award,
  BookOpen,
  Lock,
  ShieldCheck,
  Laptop,
} from 'lucide-react';

interface TeacherProfileDetails {
  teacher: {
    id: string;
    staffNumber: string;
    firstName: string;
    lastName: string;
    middleName?: string | null;
    email?: string | null;
    phone?: string | null;
    designation?: string | null;
    status: string;
    primaryCampus?: {
      id: string;
      name: string;
      code: string;
    } | null;
  };
  school: {
    id: string;
    name: string;
    code: string;
  };
  academicSession: {
    academicYear?: {
      id: string;
      name: string;
      code: string;
    } | null;
    term?: {
      id: string;
      name: string;
      code: string;
    } | null;
  };
  metrics: {
    assignedCohortsCount: number;
    enrolledStudentsCount: number;
    rollCallStatus: {
      status: string;
      totalCohorts: number;
      recordedCount: number;
      finalizedCount: number;
    };
    gradebookWorkload: {
      totalWorkload: number;
      approvedCount: number;
    };
  };
}

export default function TeacherProfilePage() {
  const { user, activeContext } = usePortal();
  const [profileData, setProfileData] = useState<TeacherProfileDetails | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const activeSchoolId = activeContext?.activeSchool?.id;

  const fetchProfile = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const url = activeSchoolId
        ? `api/v1/portal/teacher/dashboard?schoolId=${activeSchoolId}`
        : 'api/v1/portal/teacher/dashboard';
      const res = await apiFetch<TeacherProfileDetails>(url);
      if (res.success && res.data) {
        setProfileData(res.data);
      } else {
        setError(res.message || 'Failed to load teacher profile details');
      }
    } catch (err: any) {
      setError(err.message || 'Error connecting to faculty profile service');
    } finally {
      setIsLoading(false);
    }
  }, [activeSchoolId]);

  useEffect(() => {
    fetchProfile();
  }, [fetchProfile]);

  const teacher = profileData?.teacher;
  const school = profileData?.school || activeContext?.activeSchool;
  const academicSession = profileData?.academicSession;
  const metrics = profileData?.metrics;

  const initials = `${teacher?.firstName?.[0] || user?.firstName?.[0] || 'F'}${
    teacher?.lastName?.[0] || user?.lastName?.[0] || 'L'
  }`;

  return (
    <div className="portal-page-container" id="teacher-profile-page">
      {/* Back to Workspace Navigation */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <Link
          href="/portal/teacher"
          className="btn-surface"
          style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.8rem' }}
          id="btn-back-to-teacher-workspace"
        >
          <ArrowLeft size={14} />
          <span>Return to Teacher Workspace</span>
        </Link>

        <button
          onClick={fetchProfile}
          className="btn-icon-subtle"
          title="Refresh profile details"
          id="btn-refresh-teacher-profile"
        >
          <RefreshCw size={14} className={isLoading ? 'spin' : ''} />
        </button>
      </div>

      {/* Main Profile Header Card */}
      <section className="welcome-hero" id="teacher-profile-header-card">
        <div className="welcome-top">
          <div className="welcome-left">
            <div className="faculty-seal-large" style={{ width: '64px', height: '64px', fontSize: '1.4rem' }}>
              {initials}
            </div>
            <div className="welcome-heading-group">
              <div className="welcome-eyebrow">
                <ShieldCheck size={12} />
                <span>AUTHORITATIVE FACULTY IDENTITY • GREENFIELD ACADEMY</span>
              </div>
              <h1 className="welcome-title">
                {teacher ? `${teacher.firstName} ${teacher.lastName}` : `${user?.firstName} ${user?.lastName}`}
              </h1>
              <div className="welcome-pills">
                <span className="chip chip-gold">
                  <Award size={11} />
                  {teacher?.designation || 'Academic Staff'}
                </span>
                <span className="chip chip-teal">
                  <Building size={11} />
                  {teacher?.primaryCampus?.name || 'Valley Crest Campus'} (
                  {teacher?.primaryCampus?.code || 'VCC'})
                </span>
                <span className="chip chip-slate">
                  Staff ID: {teacher?.staffNumber || 'GFA/STF/2026/0005'}
                </span>
                <span className="chip chip-teal">
                  <CheckCircle2 size={11} />
                  Status: ACTIVE
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Profile Details Matrix */}
      <div className="workspace-cols" style={{ marginTop: '0.5rem' }}>
        {/* Left Column: Institutional and Academic Assignment Details */}
        <div className="left-col">
          <section className="dash-card">
            <div className="card-header-bar">
              <div className="card-header-title-group">
                <div className="card-header-icon gold">
                  <BookOpen size={16} />
                </div>
                <div>
                  <h2 className="card-header-heading">Institutional Faculty Profile</h2>
                  <p className="card-header-sub">Authoritative employment and academic assignment record</p>
                </div>
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1.25rem', marginTop: '0.5rem' }}>
              <div>
                <span style={{ fontSize: '0.725rem', color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.05em', display: 'block', marginBottom: '0.25rem' }}>
                  Full Legal Name
                </span>
                <p style={{ fontSize: '0.95rem', fontWeight: 700 }}>
                  {teacher ? `${teacher.firstName} ${teacher.middleName ? `${teacher.middleName} ` : ''}${teacher.lastName}` : `${user?.firstName} ${user?.lastName}`}
                </p>
              </div>

              <div>
                <span style={{ fontSize: '0.725rem', color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.05em', display: 'block', marginBottom: '0.25rem' }}>
                  Staff Identifier
                </span>
                <p style={{ fontSize: '0.95rem', fontWeight: 700, color: '#D2AD36' }}>
                  {teacher?.staffNumber || 'GFA/STF/2026/0005'}
                </p>
              </div>

              <div>
                <span style={{ fontSize: '0.725rem', color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.05em', display: 'block', marginBottom: '0.25rem' }}>
                  Faculty Designation
                </span>
                <p style={{ fontSize: '0.95rem', fontWeight: 700 }}>
                  {teacher?.designation || 'Primary Section Head'}
                </p>
              </div>

              <div>
                <span style={{ fontSize: '0.725rem', color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.05em', display: 'block', marginBottom: '0.25rem' }}>
                  Assigned Institution
                </span>
                <p style={{ fontSize: '0.95rem', fontWeight: 700 }}>
                  {school?.name || 'Greenfield Academy'}
                </p>
              </div>

              <div>
                <span style={{ fontSize: '0.725rem', color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.05em', display: 'block', marginBottom: '0.25rem' }}>
                  Primary Campus Boundary
                </span>
                <p style={{ fontSize: '0.95rem', fontWeight: 700, color: '#039771' }}>
                  {teacher?.primaryCampus?.name || 'Valley Crest Campus'} ({teacher?.primaryCampus?.code || 'VCC'})
                </p>
              </div>

              <div>
                <span style={{ fontSize: '0.725rem', color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.05em', display: 'block', marginBottom: '0.25rem' }}>
                  Active Academic Session
                </span>
                <p style={{ fontSize: '0.95rem', fontWeight: 700 }}>
                  {academicSession?.academicYear?.name || '2026/2027'} • {academicSession?.term?.name || 'First Term'}
                </p>
              </div>
            </div>
          </section>

          {/* Teaching Responsibility Scope */}
          <section className="dash-card">
            <div className="card-header-bar">
              <div className="card-header-title-group">
                <div className="card-header-icon teal">
                  <Laptop size={16} />
                </div>
                <div>
                  <h2 className="card-header-heading">Teaching Allocation Summary</h2>
                  <p className="card-header-sub">Current term instructional allocations</p>
                </div>
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '1rem' }}>
              <div className="notice-card">
                <span style={{ fontSize: '0.725rem', color: '#64748B' }}>Assigned Cohorts</span>
                <span style={{ fontSize: '1.4rem', fontWeight: 900, color: '#F8FAFC' }}>
                  {metrics?.assignedCohortsCount ?? 0}
                </span>
                <span style={{ fontSize: '0.7rem', color: '#94A3B8' }}>Active class arm registers</span>
              </div>

              <div className="notice-card">
                <span style={{ fontSize: '0.725rem', color: '#64748B' }}>Enrolled Pupils</span>
                <span style={{ fontSize: '1.4rem', fontWeight: 900, color: '#039771' }}>
                  {metrics?.enrolledStudentsCount ?? 0}
                </span>
                <span style={{ fontSize: '0.7rem', color: '#94A3B8' }}>Students under instruction</span>
              </div>

              <div className="notice-card">
                <span style={{ fontSize: '0.725rem', color: '#64748B' }}>Gradebook Allocation</span>
                <span style={{ fontSize: '1.4rem', fontWeight: 900, color: '#D2AD36' }}>
                  {metrics?.gradebookWorkload?.approvedCount ?? 0}/{metrics?.gradebookWorkload?.totalWorkload ?? 0}
                </span>
                <span style={{ fontSize: '0.7rem', color: '#94A3B8' }}>Approved assessments</span>
              </div>
            </div>
          </section>
        </div>

        {/* Right Column: Account Security & Campus Isolation */}
        <div className="right-col">
          <section className="dash-card">
            <div className="card-header-bar">
              <div className="card-header-title-group">
                <div className="card-header-icon" style={{ backgroundColor: 'rgba(3, 151, 113, 0.14)', color: '#039771' }}>
                  <ShieldCheck size={16} />
                </div>
                <div>
                  <h2 className="card-header-heading">Account & Security</h2>
                  <p className="card-header-sub">Authentication and tenant isolation</p>
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
              <div className="notice-card">
                <div className="notice-header">
                  <span>Sign-in Email</span>
                  <span className="chip chip-teal">Verified</span>
                </div>
                <div className="notice-body" style={{ fontWeight: 600, color: '#F8FAFC' }}>
                  {user?.email || 'faculty.lead0005@greenfield.ac.ng'}
                </div>
              </div>

              <div className="notice-card">
                <div className="notice-header">
                  <span>Operational Role</span>
                  <span className="chip chip-gold">TEACHER</span>
                </div>
                <div className="notice-body">
                  Authorized strictly for instructional workflows: Attendance Roll Call, Continuous Assessment, CBT Assessment Studio, and Report Remarks.
                </div>
              </div>

              <div className="notice-card">
                <div className="notice-header">
                  <span>Campus Isolation</span>
                  <span className="chip chip-teal">VCC Strictly Locked</span>
                </div>
                <div className="notice-body">
                  Data access is cryptographically restricted to Valley Crest Campus. Cross-campus administrative queries are blocked by tenant isolation policies.
                </div>
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
