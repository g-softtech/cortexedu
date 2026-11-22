'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth, WorkspaceItem, TenantWorkspace } from '@/context/auth-context';
import { 
  Shield,
  Users, 
  LogOut, 
  Building2, 
  School, 
  MapPin, 
  Layers, 
  CheckCircle2, 
  ArrowRight,
  Check,
  AlertCircle,
  Briefcase,
  FolderTree,
  BookOpen,
  GraduationCap,
  GitCompare,
  Percent,
  Sparkles,
  Laptop,
  Inbox,
  Settings,
  Award,
  Calendar,
  CreditCard,
  FileText,
  Wallet,
  Globe,
  Sliders,
} from 'lucide-react';

export default function DashboardPage() {
  const { user, activeWorkspace, workspaces, selectWorkspace, logout, isLoading, isAuthenticated } = useAuth();
  const [switching, setSwitching] = useState<string | null>(null);
  const [switchMessage, setSwitchMessage] = useState<string | null>(null);
  const [switchError, setSwitchError] = useState<string | null>(null);
  const router = useRouter();

  const roles = user?.roles || [];
  const isAdmin = user?.platformRole === 'SUPER_ADMIN' || roles.includes('TENANT_ADMIN') || roles.includes('SCHOOL_ADMIN');
  const isTeacher = roles.includes('TEACHER');
  const isTeacherOnly = isTeacher && !isAdmin;
  const isStudent = user?.platformRole === 'STUDENT' || roles.includes('STUDENT');
  const isGuardian = user?.platformRole === 'GUARDIAN' || roles.includes('GUARDIAN');

  const handleLogout = async () => {
    await logout();
    router.push('/login');
  };

  const handleSelectWorkspace = async (tenantId: string, schoolId?: string, campusId?: string, label?: string) => {
    const key = `${tenantId}_${schoolId || ''}_${campusId || ''}`;
    setSwitching(key);
    setSwitchMessage(null);
    setSwitchError(null);

    try {
      await selectWorkspace(tenantId, schoolId, campusId);
      setSwitchMessage(`Switched to ${label || 'workspace'} successfully!`);
      setTimeout(() => setSwitchMessage(null), 4000);
    } catch (err: any) {
      setSwitchError(err.message || 'Failed to select workspace');
      setTimeout(() => setSwitchError(null), 5000);
    } finally {
      setSwitching(null);
    }
  };

  useEffect(() => {
    if (!isLoading && (!isAuthenticated || !user)) {
      router.push('/login');
    }
  }, [isLoading, isAuthenticated, user, router]);

  if (isLoading || !isAuthenticated || !user) {
    return (
      <main style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <p style={{ color: 'var(--text-secondary)' }}>Loading authenticated session...</p>
      </main>
    );
  }

  return (
    <main style={{ minHeight: '100vh', padding: '2rem 1.5rem', display: 'flex', flexDirection: 'column', gap: '2rem', maxWidth: '1100px', margin: '0 auto' }}>
      {/* Top Header */}
      <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '1.25rem', flexWrap: 'wrap', gap: '1rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <div style={{
            width: '46px',
            height: '46px',
            borderRadius: '12px',
            background: 'linear-gradient(135deg, rgba(217, 119, 6, 0.2) 0%, rgba(13, 148, 136, 0.2) 100%)',
            border: '1px solid rgba(245, 158, 11, 0.3)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}>
            <Shield size={24} color="#F59E0B" />
          </div>
          <div>
            <h1 style={{ fontSize: '1.45rem', fontWeight: 800 }}>
              School<span className="gold-gradient-text">OS</span> Portal
            </h1>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
              Tenant &rarr; School &rarr; Campus Workspace Hierarchy
            </p>
          </div>
        </div>

        <button id="logout-btn" onClick={handleLogout} className="btn-secondary">
          <LogOut size={16} />
          <span>Sign Out</span>
        </button>
      </header>

      {/* Notification Toast */}
      {switchMessage && (
        <div style={{
          background: 'rgba(16, 185, 129, 0.15)',
          border: '1px solid #10B981',
          color: '#6EE7B7',
          padding: '0.75rem 1.25rem',
          borderRadius: '10px',
          display: 'flex',
          alignItems: 'center',
          gap: '0.5rem',
          fontSize: '0.9rem',
          fontWeight: 600
        }}>
          <CheckCircle2 size={18} />
          <span>{switchMessage}</span>
        </div>
      )}

      {switchError && (
        <div style={{
          background: 'var(--danger-bg)',
          border: '1px solid var(--danger)',
          color: '#FCA5A5',
          padding: '0.75rem 1.25rem',
          borderRadius: '10px',
          display: 'flex',
          alignItems: 'center',
          gap: '0.5rem',
          fontSize: '0.9rem',
          fontWeight: 600
        }}>
          <AlertCircle size={18} />
          <span>{switchError}</span>
        </div>
      )}

      {/* Active Identity Card */}
      <section className="glass-panel" style={{ padding: '1.75rem', display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '1rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
            <div style={{
              width: '54px',
              height: '54px',
              borderRadius: '50%',
              background: 'linear-gradient(135deg, #0F2744 0%, #1B3A60 100%)',
              border: '2px solid var(--border-focus)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#FDE68A',
              fontWeight: 700,
              fontSize: '1.25rem'
            }}>
              {user.firstName[0]}{user.lastName[0]}
            </div>
            <div>
              <h2 style={{ fontSize: '1.35rem', fontWeight: 700 }}>
                {user.firstName} {user.lastName}
              </h2>
              <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem' }}>{user.email}</p>
            </div>
          </div>

          <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center', flexWrap: 'wrap' }}>
            <span style={{
              background: user.platformRole === 'SUPER_ADMIN' ? 'rgba(245, 158, 11, 0.15)' : 'rgba(20, 184, 166, 0.15)',
              border: user.platformRole === 'SUPER_ADMIN' ? '1px solid var(--gold-primary)' : '1px solid var(--teal-primary)',
              color: user.platformRole === 'SUPER_ADMIN' ? '#FDE68A' : '#5EEAD4',
              padding: '0.35rem 0.85rem',
              borderRadius: '9999px',
              fontSize: '0.8rem',
              fontWeight: 700,
              letterSpacing: '0.05em'
            }}>
              {user.platformRole === 'SUPER_ADMIN' ? 'BUSINESS LOGIN: SUPER_ADMIN' : `ROLE: ${user.portalType}`}
            </span>

            <span style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.35rem',
              color: '#10B981',
              fontSize: '0.85rem',
              fontWeight: 600
            }}>
              <CheckCircle2 size={16} /> Active Session
            </span>
          </div>
        </div>

        {/* Active Workspace Banner */}
        <div style={{
          background: 'rgba(15, 39, 68, 0.6)',
          border: '1px solid var(--border-focus)',
          borderRadius: '10px',
          padding: '1rem 1.25rem',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '1rem'
        }}>
          <div>
            <span style={{ fontSize: '0.75rem', color: 'var(--gold-glow)', textTransform: 'uppercase', letterSpacing: '0.05em', fontWeight: 700 }}>
              Current Active Workspace Scope:
            </span>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginTop: '0.25rem', flexWrap: 'wrap' }}>
              <span style={{ fontSize: '1.05rem', fontWeight: 700 }}>
                {activeWorkspace ? (
                  activeWorkspace.type === 'PLATFORM' 
                    ? activeWorkspace.name 
                    : `${activeWorkspace.tenantName} ${activeWorkspace.schoolName ? `› ${activeWorkspace.schoolName}` : ''} ${activeWorkspace.campusName ? `› ${activeWorkspace.campusName}` : ''}`
                ) : (
                  user.tenantName ? `${user.tenantName} ${user.schoolName ? `› ${user.schoolName}` : ''} ${user.campusName ? `› ${user.campusName}` : ''}` : 'Platform Root'
                )}
              </span>

              <span style={{
                fontSize: '0.75rem',
                padding: '2px 8px',
                borderRadius: '6px',
                fontWeight: 700,
                background: (activeWorkspace?.accessLevel || user.accessLevel) === 'ORGANIZATION_WIDE'
                  ? 'rgba(245, 158, 11, 0.2)'
                  : (activeWorkspace?.accessLevel || user.accessLevel) === 'SCHOOL_WIDE'
                    ? 'rgba(20, 184, 166, 0.2)'
                    : 'rgba(59, 130, 246, 0.2)',
                color: (activeWorkspace?.accessLevel || user.accessLevel) === 'ORGANIZATION_WIDE'
                  ? '#FDE68A'
                  : (activeWorkspace?.accessLevel || user.accessLevel) === 'SCHOOL_WIDE'
                    ? '#5EEAD4'
                    : '#93C5FD',
                border: '1px solid currentColor'
              }}>
                {activeWorkspace?.accessLevel || user.accessLevel || 'ORGANIZATION_WIDE'}
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Student, Guardian, Teacher Self-Service or Administrator Management Slices */}
      {isStudent ? (
        <section style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
            <Sparkles size={22} color="var(--gold-glow)" />
            <h2 style={{ fontSize: '1.3rem', fontWeight: 700 }}>
              Student Self-Service Portal
            </h2>
            <span style={{ fontSize: '0.75rem', padding: '3px 8px', borderRadius: '6px', background: 'rgba(217, 119, 6, 0.2)', color: '#D2AD36', border: '1px solid rgba(217, 119, 6, 0.4)', fontWeight: 700 }}>
              Candidate Workspace
            </span>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '1.25rem' }}>
            {/* Student Card 0: Unified Student Portal */}
            <div className="glass-panel" style={{
              padding: '1.5rem',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              gap: '1.25rem',
              background: 'linear-gradient(135deg, rgba(13, 148, 136, 0.2) 0%, rgba(15, 39, 68, 0.8) 100%)',
              border: '1px solid var(--teal-primary)',
              borderRadius: '12px'
            }}>
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: '1rem' }}>
                <div style={{
                  width: '46px',
                  height: '46px',
                  borderRadius: '10px',
                  background: 'rgba(20, 184, 166, 0.2)',
                  border: '1px solid var(--teal-primary)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#5EEAD4',
                  flexShrink: 0
                }}>
                  <GraduationCap size={24} />
                </div>
                <div>
                  <h3 style={{ fontSize: '1.15rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    Unified Student Portal
                    <span style={{ fontSize: '0.7rem', padding: '2px 6px', borderRadius: '4px', background: 'rgba(20, 184, 166, 0.2)', color: '#5EEAD4', border: '1px solid rgba(20, 184, 166, 0.4)' }}>
                      Stage 4
                    </span>
                  </h3>
                  <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', marginTop: '0.35rem' }}>
                    Access your personalized student dashboard, enrolled subjects, finalized attendance registers, and CBT evaluation summaries.
                  </p>
                </div>
              </div>

              <button
                id="nav-student-portal-btn"
                onClick={() => router.push('/portal/student')}
                className="btn-primary"
                style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem', padding: '0.75rem 1.25rem', width: '100%', background: 'linear-gradient(135deg, #0D9488 0%, #14B8A6 100%)', color: '#070B14', fontWeight: 700 }}
              >
                <span>Open Student Portal</span>
                <ArrowRight size={16} />
              </button>
            </div>

            {/* Student Card 1: CBT Examination Center */}
            <div className="glass-panel" style={{
              padding: '1.5rem',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              gap: '1.25rem',
              background: 'linear-gradient(135deg, rgba(15, 39, 68, 0.7) 0%, rgba(217, 119, 6, 0.15) 100%)',
              border: '1px solid rgba(217, 119, 6, 0.4)',
              borderRadius: '12px'
            }}>
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: '1rem' }}>
                <div style={{
                  width: '46px',
                  height: '46px',
                  borderRadius: '10px',
                  background: 'rgba(217, 119, 6, 0.2)',
                  border: '1px solid var(--gold-primary)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#FDE68A',
                  flexShrink: 0
                }}>
                  <Laptop size={24} />
                </div>
                <div>
                  <h3 style={{ fontSize: '1.15rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    Computer-Based Testing (CBT) Center
                    <span style={{ fontSize: '0.7rem', padding: '2px 6px', borderRadius: '4px', background: 'rgba(217, 119, 6, 0.2)', color: '#D2AD36', border: '1px solid rgba(217, 119, 6, 0.4)' }}>
                      Live Sitting
                    </span>
                  </h3>
                  <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', marginTop: '0.35rem' }}>
                    View and take your scheduled computer-based examinations, track active sittings, and view objective scores.
                  </p>
                </div>
              </div>

              <button
                id="nav-student-cbt-btn"
                onClick={() => router.push('/dashboard/cbt')}
                className="btn-primary"
                style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem', padding: '0.75rem 1.25rem', width: '100%' }}
              >
                <span>Launch CBT Exam Center</span>
                <ArrowRight size={16} />
              </button>
            </div>

            {/* Student Card 2: Report Cards */}
            <div className="glass-panel" style={{
              padding: '1.5rem',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              gap: '1.25rem',
              background: 'linear-gradient(135deg, rgba(15, 39, 68, 0.7) 0%, rgba(3, 151, 113, 0.15) 100%)',
              border: '1px solid rgba(3, 151, 113, 0.4)',
              borderRadius: '12px'
            }}>
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: '1rem' }}>
                <div style={{
                  width: '46px',
                  height: '46px',
                  borderRadius: '10px',
                  background: 'rgba(3, 151, 113, 0.2)',
                  border: '1px solid var(--teal-primary)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#5EEAD4',
                  flexShrink: 0
                }}>
                  <Award size={24} />
                </div>
                <div>
                  <h3 style={{ fontSize: '1.15rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    My Academic Report Cards
                  </h3>
                  <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', marginTop: '0.35rem' }}>
                    View verified term results, subject grades, class positions, and personalized principal & teacher remarks.
                  </p>
                </div>
              </div>

              <button
                id="nav-student-results-btn"
                onClick={() => router.push('/dashboard/report-cards')}
                className="btn-secondary"
                style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem', padding: '0.75rem 1.25rem', width: '100%' }}
              >
                <span>View My Report Cards</span>
                <ArrowRight size={16} />
              </button>

              <button
                id="nav-student-attendance-btn"
                onClick={() => router.push('/dashboard/attendance')}
                className="btn-secondary"
                style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem', padding: '0.75rem 1.25rem', width: '100%', marginTop: '0.75rem', border: '1px solid rgba(56, 189, 248, 0.4)', color: '#38BDF8' }}
              >
                <Calendar size={16} />
                <span>View My Attendance Analytics</span>
                <ArrowRight size={16} />
              </button>
            </div>
          </div>
        </section>
      ) : isGuardian ? (
        <section style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
            <Sparkles size={22} color="var(--gold-glow)" />
            <h2 style={{ fontSize: '1.3rem', fontWeight: 700 }}>
              Parent & Guardian Portal
            </h2>
            <span style={{ fontSize: '0.75rem', padding: '3px 8px', borderRadius: '6px', background: 'rgba(217, 119, 6, 0.2)', color: '#D2AD36', border: '1px solid rgba(217, 119, 6, 0.4)', fontWeight: 700 }}>
              Ward Oversight
            </span>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '1.25rem' }}>
            {/* Guardian Card 0: Unified Guardian Portal */}
            <div className="glass-panel" style={{
              padding: '1.5rem',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              gap: '1.25rem',
              background: 'linear-gradient(135deg, rgba(217, 119, 6, 0.2) 0%, rgba(15, 39, 68, 0.8) 100%)',
              border: '1px solid var(--gold-glow)',
              borderRadius: '12px'
            }}>
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: '1rem' }}>
                <div style={{
                  width: '46px',
                  height: '46px',
                  borderRadius: '10px',
                  background: 'rgba(245, 158, 11, 0.2)',
                  border: '1px solid var(--gold-primary)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#FDE68A',
                  flexShrink: 0
                }}>
                  <Users size={24} />
                </div>
                <div>
                  <h3 style={{ fontSize: '1.15rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    Unified Guardian Portal
                    <span style={{ fontSize: '0.7rem', padding: '2px 6px', borderRadius: '4px', background: 'rgba(217, 119, 6, 0.2)', color: '#D2AD36', border: '1px solid rgba(217, 119, 6, 0.4)' }}>
                      Stage 4
                    </span>
                  </h3>
                  <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', marginTop: '0.35rem' }}>
                    Seamlessly switch between linked children, inspect finalized attendance registers, published terminal results, and itemized school invoices.
                  </p>
                </div>
              </div>

              <button
                id="nav-unified-guardian-portal-btn"
                onClick={() => router.push('/portal/guardian')}
                className="btn-primary"
                style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem', padding: '0.75rem 1.25rem', width: '100%', background: 'linear-gradient(135deg, #F59E0B 0%, #D97706 100%)', color: '#070B14', fontWeight: 700 }}
              >
                <span>Open Unified Guardian Portal</span>
                <ArrowRight size={16} />
              </button>
            </div>

            <div className="glass-panel" style={{
              padding: '1.5rem',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              gap: '1.25rem',
              background: 'linear-gradient(135deg, rgba(15, 39, 68, 0.7) 0%, rgba(3, 151, 113, 0.15) 100%)',
              border: '1px solid rgba(3, 151, 113, 0.4)',
              borderRadius: '12px'
            }}>
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: '1rem' }}>
                <div style={{
                  width: '46px',
                  height: '46px',
                  borderRadius: '10px',
                  background: 'rgba(3, 151, 113, 0.2)',
                  border: '1px solid var(--teal-primary)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#5EEAD4',
                  flexShrink: 0
                }}>
                  <Award size={24} />
                </div>
                <div>
                  <h3 style={{ fontSize: '1.15rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    Ward Terminal Report Cards
                  </h3>
                  <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', marginTop: '0.35rem' }}>
                    Access authoritative academic results, attendance, grading breakdown, and official remarks for your linked student.
                  </p>
                </div>
              </div>

              <button
                id="nav-guardian-results-btn"
                onClick={() => router.push('/dashboard/report-cards')}
                className="btn-primary"
                style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem', padding: '0.75rem 1.25rem', width: '100%' }}
              >
                <span>View Ward Results</span>
                <ArrowRight size={16} />
              </button>

              <button
                id="nav-guardian-attendance-btn"
                onClick={() => router.push('/dashboard/attendance')}
                className="btn-secondary"
                style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem', padding: '0.75rem 1.25rem', width: '100%', marginTop: '0.75rem', border: '1px solid rgba(56, 189, 248, 0.4)', color: '#38BDF8' }}
              >
                <Calendar size={16} />
                <span>View Ward Attendance Breakdown</span>
                <ArrowRight size={16} />
              </button>
            </div>

            {/* Guardian Card 2: Fees, Invoices & Family Wallet */}
            <div className="glass-panel" style={{
              padding: '1.5rem',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              gap: '1.25rem',
              background: 'linear-gradient(135deg, rgba(15, 39, 68, 0.7) 0%, rgba(217, 119, 6, 0.15) 100%)',
              border: '1px solid rgba(217, 119, 6, 0.4)',
              borderRadius: '12px'
            }}>
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: '1rem' }}>
                <div style={{
                  width: '46px',
                  height: '46px',
                  borderRadius: '10px',
                  background: 'rgba(217, 119, 6, 0.2)',
                  border: '1px solid rgba(245, 158, 11, 0.5)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#F59E0B',
                  flexShrink: 0
                }}>
                  <CreditCard size={24} />
                </div>
                <div>
                  <h3 style={{ fontSize: '1.15rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    Children's Fees & Family Wallet
                  </h3>
                  <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', marginTop: '0.35rem' }}>
                    View consolidated fee statements across all your wards, top up your Family Wallet via Paystack/Monnify, settle outstanding invoices, and download receipts.
                  </p>
                </div>
              </div>

              <button
                id="nav-guardian-finance-btn"
                onClick={() => router.push('/dashboard/finance/portal')}
                className="btn-primary"
                style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem', padding: '0.75rem 1.25rem', width: '100%', background: 'linear-gradient(135deg, #F59E0B 0%, #D97706 100%)', color: '#090D16', fontWeight: 700 }}
              >
                <Wallet size={16} />
                <span>Open Guardian Finance Portal</span>
                <ArrowRight size={16} />
              </button>
            </div>
          </div>
        </section>
      ) : isTeacherOnly ? (
        <section style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
            <Sparkles size={22} color="var(--gold-glow)" />
            <h2 style={{ fontSize: '1.3rem', fontWeight: 700 }}>
              Teacher Self-Service Portal
            </h2>
            <span style={{ fontSize: '0.75rem', padding: '3px 8px', borderRadius: '6px', background: 'rgba(20, 184, 166, 0.2)', color: '#5EEAD4', border: '1px solid rgba(20, 184, 166, 0.4)', fontWeight: 700 }}>
              Teaching Schedule & Offerings
            </span>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '1.25rem' }}>
            {/* Card 1: My Teaching Assignments */}
            <div className="glass-panel" style={{
              padding: '1.5rem',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              gap: '1.25rem',
              background: 'linear-gradient(135deg, rgba(15, 39, 68, 0.7) 0%, rgba(245, 158, 11, 0.15) 100%)',
              border: '1px solid rgba(245, 158, 11, 0.35)',
              borderRadius: '12px'
            }}>
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: '1rem' }}>
                <div style={{
                  width: '46px',
                  height: '46px',
                  borderRadius: '10px',
                  background: 'rgba(245, 158, 11, 0.2)',
                  border: '1px solid var(--gold-primary)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#FDE68A',
                  flexShrink: 0
                }}>
                  <GraduationCap size={24} />
                </div>
                <div>
                  <h3 style={{ fontSize: '1.15rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    My Teaching Assignments
                    <span style={{ fontSize: '0.7rem', padding: '2px 6px', borderRadius: '4px', background: 'rgba(20, 184, 166, 0.2)', color: '#5EEAD4', border: '1px solid rgba(20, 184, 166, 0.4)' }}>
                      Step 5D.2 / 5D.3
                    </span>
                  </h3>
                  <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', marginTop: '0.35rem' }}>
                    View your allocated subjects, class cohorts, arms, and instructional roles (Primary, Co-Teacher, Assistant).
                  </p>
                </div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', width: '100%' }}>
                <button
                  id="nav-teacher-assignments-btn"
                  onClick={() => router.push('/dashboard/teacher-assignments')}
                  className="btn-primary"
                  style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem', padding: '0.75rem 1.25rem', width: '100%' }}
                >
                  <span>View My Teaching Assignments</span>
                  <ArrowRight size={16} />
                </button>
                <button
                  id="nav-teacher-gradebook-portal-btn"
                  onClick={() => router.push('/dashboard/teacher-gradebook')}
                  className="btn-secondary"
                  style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem', padding: '0.65rem 1.25rem', width: '100%', border: '1px solid rgba(20, 184, 166, 0.4)', color: '#2DD4BF' }}
                >
                  <span>Open Teacher Gradebook Portal</span>
                  <ArrowRight size={16} />
                </button>
                <button
                  id="nav-teacher-report-cards-btn"
                  onClick={() => router.push('/dashboard/report-cards')}
                  className="btn-secondary"
                  style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem', padding: '0.65rem 1.25rem', width: '100%', border: '1px solid rgba(217, 119, 6, 0.4)', color: '#FDE68A' }}
                >
                  <Award size={15} />
                  <span>Cohort Report Cards & Remarks</span>
                  <ArrowRight size={16} />
                </button>
                <button
                  id="nav-teacher-attendance-btn"
                  onClick={() => router.push('/dashboard/attendance')}
                  className="btn-secondary"
                  style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem', padding: '0.65rem 1.25rem', width: '100%', border: '1px solid rgba(56, 189, 248, 0.4)', color: '#38BDF8' }}
                >
                  <Calendar size={15} />
                  <span>Take Daily Roll-Call & Class Attendance</span>
                  <ArrowRight size={16} />
                </button>
              </div>
            </div>

            {/* Card 2: My Class Curriculum & Syllabi */}
            <div className="glass-panel" style={{
              padding: '1.5rem',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              gap: '1.25rem',
              background: 'linear-gradient(135deg, rgba(15, 39, 68, 0.7) 0%, rgba(20, 184, 166, 0.15) 100%)',
              border: '1px solid rgba(20, 184, 166, 0.4)',
              borderRadius: '12px'
            }}>
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: '1rem' }}>
                <div style={{
                  width: '46px',
                  height: '46px',
                  borderRadius: '10px',
                  background: 'rgba(20, 184, 166, 0.2)',
                  border: '1px solid var(--teal-primary)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#5EEAD4',
                  flexShrink: 0
                }}>
                  <BookOpen size={24} />
                </div>
                <div>
                  <h3 style={{ fontSize: '1.15rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    My Class Curriculum & Syllabi
                    <span style={{ fontSize: '0.7rem', padding: '2px 6px', borderRadius: '4px', background: 'rgba(245, 158, 11, 0.2)', color: '#FDE68A', border: '1px solid rgba(245, 158, 11, 0.4)' }}>
                      Step 5D.3 Slice
                    </span>
                  </h3>
                  <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', marginTop: '0.35rem' }}>
                    Inspect curriculum offerings, periods per week, and subject groups for the class cohorts you instruct.
                  </p>
                </div>
              </div>

              <button
                id="nav-class-curriculum-btn"
                onClick={() => router.push('/dashboard/class-curriculum')}
                className="btn-primary"
                style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem', padding: '0.75rem 1.25rem', width: '100%' }}
              >
                <span>View My Class Offerings</span>
                <ArrowRight size={16} />
              </button>
            </div>

            {/* Card 3: Computer-Based Testing (CBT) Studio */}
            <div className="glass-panel" style={{
              padding: '1.5rem',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              gap: '1.25rem',
              background: 'linear-gradient(135deg, rgba(15, 39, 68, 0.7) 0%, rgba(217, 119, 6, 0.15) 100%)',
              border: '1px solid rgba(217, 119, 6, 0.4)',
              borderRadius: '12px'
            }}>
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: '1rem' }}>
                <div style={{
                  width: '46px',
                  height: '46px',
                  borderRadius: '10px',
                  background: 'rgba(217, 119, 6, 0.2)',
                  border: '1px solid var(--gold-primary)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#FDE68A',
                  flexShrink: 0
                }}>
                  <Laptop size={24} />
                </div>
                <div>
                  <h3 style={{ fontSize: '1.15rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    Teacher CBT Exam Studio
                    <span style={{ fontSize: '0.7rem', padding: '2px 6px', borderRadius: '4px', background: 'rgba(217, 119, 6, 0.2)', color: '#D2AD36', border: '1px solid rgba(217, 119, 6, 0.4)' }}>
                      Step 5F Engine
                    </span>
                  </h3>
                  <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', marginTop: '0.35rem' }}>
                    Author objective tests, configure question banks, balance scores, link Gradebook components, and publish CBT exams.
                  </p>
                </div>
              </div>

              <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                <button
                  id="nav-teacher-cbt-exams-btn"
                  onClick={() => router.push('/dashboard/cbt/exams')}
                  className="btn-primary"
                  style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem', padding: '0.75rem 1.25rem', flex: 1 }}
                >
                  <span>Open Exam Studio</span>
                  <ArrowRight size={16} />
                </button>
                <button
                  id="nav-teacher-cbt-hub-btn"
                  onClick={() => router.push('/dashboard/cbt')}
                  className="btn-secondary"
                  style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem', padding: '0.75rem 1rem' }}
                >
                  <span>Test Center</span>
                </button>
                {isAdmin && (
                  <>
                    <button
                      id="nav-admin-cbt-approvals-btn"
                      onClick={() => router.push('/dashboard/cbt/approvals')}
                      className="btn-secondary"
                      style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.4rem', padding: '0.75rem 1rem' }}
                      title="Administrative Approval Queue"
                    >
                      <Inbox size={15} color="#D2AD36" />
                      <span>Approvals</span>
                    </button>
                    <button
                      id="nav-admin-cbt-settings-btn"
                      onClick={() => router.push('/dashboard/cbt/settings')}
                      className="btn-secondary"
                      style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.4rem', padding: '0.75rem 1rem' }}
                      title="CBT Policy Settings"
                    >
                      <Settings size={15} color="#D2AD36" />
                      <span>Settings</span>
                    </button>
                    <button
                      id="nav-admin-homework-approvals-btn"
                      onClick={() => router.push('/dashboard/homework/approvals')}
                      className="btn-secondary"
                      style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.4rem', padding: '0.75rem 1rem' }}
                      title="Homework Oversight & Policy"
                    >
                      <BookOpen size={15} color="#0284c7" />
                      <span>Homework</span>
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>
        </section>
      ) : (
        <>
          {/* Step 4: Academic Management Quick Access Banner */}
          <section className="glass-panel" style={{
        padding: '1.25rem 1.75rem',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: '1rem',
        background: 'linear-gradient(135deg, rgba(15, 39, 68, 0.7) 0%, rgba(13, 148, 136, 0.15) 100%)',
        border: '1px solid rgba(20, 184, 166, 0.4)'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
          <div style={{
            width: '44px',
            height: '44px',
            borderRadius: '10px',
            background: 'rgba(20, 184, 166, 0.2)',
            border: '1px solid var(--teal-primary)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: '#5EEAD4'
          }}>
            <School size={22} />
          </div>
          <div>
            <h3 style={{ fontSize: '1.1rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              Academic Structure & Campuses
              <span style={{ fontSize: '0.7rem', padding: '2px 6px', borderRadius: '4px', background: 'rgba(245, 158, 11, 0.2)', color: '#FDE68A', border: '1px solid rgba(245, 158, 11, 0.4)' }}>
                Step 4 Slice
              </span>
            </h3>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
              Configure Academic Sessions, Terms, Classes, Arms/Streams, and School Campuses
            </p>
          </div>
        </div>

        <button
          id="nav-academics-btn"
          onClick={() => router.push('/dashboard/academics')}
          className="btn-primary"
          style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '0.65rem 1.25rem' }}
        >
          <span>Manage Academics</span>
          <ArrowRight size={16} />
        </button>
      </section>

      {/* Step 5A: Student Directory & Guardian Linking Quick Access Banner */}
      <section className="glass-panel" style={{
        padding: '1.25rem 1.75rem',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: '1rem',
        background: 'linear-gradient(135deg, rgba(15, 39, 68, 0.7) 0%, rgba(245, 158, 11, 0.12) 100%)',
        border: '1px solid rgba(245, 158, 11, 0.35)'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
          <div style={{
            width: '44px',
            height: '44px',
            borderRadius: '10px',
            background: 'rgba(245, 158, 11, 0.2)',
            border: '1px solid var(--gold-primary)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: '#FDE68A'
          }}>
            <Users size={22} />
          </div>
          <div>
            <h3 style={{ fontSize: '1.1rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              Students & Guardians Directory
              <span style={{ fontSize: '0.7rem', padding: '2px 6px', borderRadius: '4px', background: 'rgba(20, 184, 166, 0.2)', color: '#5EEAD4', border: '1px solid rgba(20, 184, 166, 0.4)' }}>
                Step 5A Slice
              </span>
            </h3>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
              Student Profiles, School-Scoped Sequence IDs, and Tenant Guardian Relationships
            </p>
          </div>
        </div>

        <button
          id="nav-students-btn"
          onClick={() => router.push('/dashboard/students')}
          className="btn-primary"
          style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '0.65rem 1.25rem' }}
        >
          <span>Manage Students & Guardians</span>
          <ArrowRight size={16} />
        </button>
      </section>

      {/* Step 5C: Staff Profiles & Campus Allocations Quick Access Banner */}
      <section className="glass-panel" style={{
        padding: '1.25rem 1.75rem',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: '1rem',
        background: 'linear-gradient(135deg, rgba(13, 148, 136, 0.15) 0%, rgba(217, 119, 6, 0.15) 100%)',
        border: '1px solid rgba(20, 184, 166, 0.35)'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
          <div style={{
            width: '44px',
            height: '44px',
            borderRadius: '10px',
            background: 'rgba(20, 184, 166, 0.2)',
            border: '1px solid var(--teal-primary)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: '#5EEAD4'
          }}>
            <Briefcase size={22} />
          </div>
          <div>
            <h3 style={{ fontSize: '1.1rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              Staff Profiles & Allocations
              <span style={{ fontSize: '0.7rem', padding: '2px 6px', borderRadius: '4px', background: 'rgba(245, 158, 11, 0.2)', color: '#FDE68A', border: '1px solid rgba(245, 158, 11, 0.4)' }}>
                Step 5C Slice
              </span>
            </h3>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
              Personnel Directory, Multi-Campus Allocations, OCC Lifecycle Controls & User Account Linking
            </p>
          </div>
        </div>

        <button
          id="nav-staff-btn"
          onClick={() => router.push('/dashboard/staff')}
          className="btn-primary"
          style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '0.65rem 1.25rem' }}
        >
          <span>Manage Staff</span>
          <ArrowRight size={16} />
        </button>
      </section>

      {/* Phase 5C.1: Organizational Departments Quick Access Banner */}
      <section className="glass-panel" style={{
        padding: '1.25rem 1.75rem',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: '1rem',
        background: 'linear-gradient(135deg, rgba(217, 119, 6, 0.15) 0%, rgba(13, 148, 136, 0.15) 100%)',
        border: '1px solid rgba(245, 158, 11, 0.35)'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
          <div style={{
            width: '44px',
            height: '44px',
            borderRadius: '10px',
            background: 'rgba(245, 158, 11, 0.2)',
            border: '1px solid var(--gold-primary)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: '#FDE68A'
          }}>
            <FolderTree size={22} />
          </div>
          <div>
            <h3 style={{ fontSize: '1.1rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              Organizational Departments
              <span style={{ fontSize: '0.7rem', padding: '2px 6px', borderRadius: '4px', background: 'rgba(20, 184, 166, 0.2)', color: '#5EEAD4', border: '1px solid rgba(20, 184, 166, 0.4)' }}>
                Phase 5C.1 Slice
              </span>
            </h3>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
              Academic & Administrative Divisions, Departmental Staff Counts & Lifecycle Archival
            </p>
          </div>
        </div>

        <button
          id="nav-departments-btn"
          onClick={() => router.push('/dashboard/departments')}
          className="btn-primary"
          style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '0.65rem 1.25rem' }}
        >
          <span>Manage Departments</span>
          <ArrowRight size={16} />
        </button>
      </section>

      {/* Step 5D.1: Subject Curriculum & Catalog Quick Access Banner */}
      <section className="glass-panel" style={{
        padding: '1.25rem 1.75rem',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: '1rem',
        background: 'linear-gradient(135deg, rgba(13, 148, 136, 0.15) 0%, rgba(217, 119, 6, 0.15) 100%)',
        border: '1px solid rgba(13, 148, 136, 0.35)'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
          <div style={{
            width: '44px',
            height: '44px',
            borderRadius: '10px',
            background: 'rgba(13, 148, 136, 0.2)',
            border: '1px solid var(--teal-primary)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: '#5EEAD4'
          }}>
            <BookOpen size={22} />
          </div>
          <div>
            <h3 style={{ fontSize: '1.1rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              Subject Curriculum & Catalog
              <span style={{ fontSize: '0.7rem', padding: '2px 6px', borderRadius: '4px', background: 'rgba(245, 158, 11, 0.2)', color: '#FDE68A', border: '1px solid rgba(245, 158, 11, 0.4)' }}>
                Step 5D.1 Slice
              </span>
            </h3>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
              Course Offerings, Normalized Codes, Department Groupings & Lifecycle Archival
            </p>
          </div>
        </div>

        <button
          id="nav-subjects-btn"
          onClick={() => router.push('/dashboard/subjects')}
          className="btn-primary"
          style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '0.65rem 1.25rem' }}
        >
          <span>Manage Subjects</span>
          <ArrowRight size={16} />
        </button>
      </section>

      {/* Step 5D.2: Teacher Subject Assignments & Class-Arm Linkage Quick Access Banner */}
      <section className="glass-panel" style={{
        padding: '1.25rem 1.75rem',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: '1rem',
        background: 'linear-gradient(135deg, rgba(245, 158, 11, 0.15) 0%, rgba(20, 184, 166, 0.15) 100%)',
        border: '1px solid rgba(245, 158, 11, 0.35)'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
          <div style={{
            width: '44px',
            height: '44px',
            borderRadius: '10px',
            background: 'rgba(245, 158, 11, 0.2)',
            border: '1px solid var(--gold-primary)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: '#FDE68A'
          }}>
            <GraduationCap size={22} />
          </div>
          <div>
            <h3 style={{ fontSize: '1.1rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              Teacher Subject Assignments
              <span style={{ fontSize: '0.7rem', padding: '2px 6px', borderRadius: '4px', background: 'rgba(20, 184, 166, 0.2)', color: '#5EEAD4', border: '1px solid rgba(20, 184, 166, 0.4)' }}>
                Step 5D.2 Slice
              </span>
            </h3>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
              Pedagogical Cohort Assignments, Arm Mutex Serialization & Multi-Campus Compliance
            </p>
          </div>
        </div>

        <button
          id="nav-teacher-assignments-btn"
          onClick={() => router.push('/dashboard/teacher-assignments')}
          className="btn-primary"
          style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '0.65rem 1.25rem' }}
        >
          <span>Manage Assignments</span>
          <ArrowRight size={16} />
        </button>
      </section>

      {/* Step 5D.3: Class Curriculum & Subject Offerings Quick Access Banner */}
      <section className="glass-panel" style={{
        padding: '1.25rem 1.75rem',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: '1rem',
        background: 'linear-gradient(135deg, rgba(20, 184, 166, 0.15) 0%, rgba(245, 158, 11, 0.15) 100%)',
        border: '1px solid rgba(20, 184, 166, 0.35)'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
          <div style={{
            width: '44px',
            height: '44px',
            borderRadius: '10px',
            background: 'rgba(20, 184, 166, 0.2)',
            border: '1px solid var(--teal-primary)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: '#5EEAD4'
          }}>
            <GitCompare size={22} />
          </div>
          <div>
            <h3 style={{ fontSize: '1.1rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              Class Curriculum & Offerings
              <span style={{ fontSize: '0.7rem', padding: '2px 6px', borderRadius: '4px', background: 'rgba(245, 158, 11, 0.2)', color: '#FDE68A', border: '1px solid rgba(245, 158, 11, 0.4)' }}>
                Step 5D.3 Slice
              </span>
            </h3>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
              Subject Offerings, Arm Mutex Serialization, 40-Period Workload Advisory, Subject Groups & Demand Reconciliation
            </p>
          </div>
        </div>

        <button
          id="nav-class-curriculum-btn"
          onClick={() => router.push('/dashboard/class-curriculum')}
          className="btn-primary"
          style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '0.65rem 1.25rem' }}
        >
          <span>Manage Curriculum</span>
          <ArrowRight size={16} />
        </button>
      </section>

      {/* Section 48: Timetable & Master Scheduling Quick Access Banner */}
      <section className="glass-panel" style={{
        padding: '1.25rem 1.75rem',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: '1rem',
        background: 'linear-gradient(135deg, rgba(245, 158, 11, 0.15) 0%, rgba(16, 185, 129, 0.15) 100%)',
        border: '1px solid rgba(245, 158, 11, 0.35)'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
          <div style={{
            width: '44px',
            height: '44px',
            borderRadius: '10px',
            background: 'rgba(245, 158, 11, 0.2)',
            border: '1px solid var(--gold-glow)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: '#FDE68A'
          }}>
            <Calendar size={22} />
          </div>
          <div>
            <h3 style={{ fontSize: '1.1rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              Timetable & Master Schedules
              <span style={{ fontSize: '0.7rem', padding: '2px 6px', borderRadius: '4px', background: 'rgba(245, 158, 11, 0.2)', color: '#FDE68A', border: '1px solid rgba(245, 158, 11, 0.4)' }}>
                Section 48
              </span>
            </h3>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
              Weekly Grid Editor, 40-Period Curriculum Generator, Conflict Inspector, Bell Schedules & Published Views
            </p>
          </div>
        </div>

        <button
          id="nav-timetable-btn"
          onClick={() => router.push('/dashboard/timetable')}
          className="btn-primary"
          style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '0.65rem 1.25rem' }}
        >
          <span>Open Timetable</span>
          <ArrowRight size={16} />
        </button>
      </section>

      {/* Step 5E Stage 3: Gradebook Configuration & Validation Quick Access Banner */}
      <section className="glass-panel" style={{
        padding: '1.25rem 1.75rem',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: '1rem',
        background: 'linear-gradient(135deg, rgba(210, 173, 54, 0.15) 0%, rgba(3, 151, 113, 0.15) 100%)',
        border: '1px solid rgba(210, 173, 54, 0.4)'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
          <div style={{
            width: '44px',
            height: '44px',
            borderRadius: '10px',
            background: 'rgba(210, 173, 54, 0.2)',
            border: '1px solid var(--gold-primary)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: '#FDE68A'
          }}>
            <Percent size={22} />
          </div>
          <div>
            <h3 style={{ fontSize: '1.1rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              Gradebook Configuration & Validation
              <span style={{ fontSize: '0.7rem', padding: '2px 6px', borderRadius: '4px', background: 'rgba(210, 173, 54, 0.2)', color: '#D2AD36', border: '1px solid rgba(210, 173, 54, 0.4)' }}>
                Step 5E Stage 3
              </span>
            </h3>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
              Grading Scales, Contiguous Boundary Partitions, Assessment Types Catalog & Cohort Component Weighting Matrices
            </p>
          </div>
        </div>

        <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
          <button
            id="nav-gradebook-portal-btn"
            onClick={() => router.push('/dashboard/teacher-gradebook')}
            className="btn-primary"
            style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '0.65rem 1.25rem', background: 'var(--teal-primary, #0D9488)' }}
          >
            <span>Score Entry Gradebook</span>
            <ArrowRight size={16} />
          </button>
          <button
            id="nav-gradebook-config-btn"
            onClick={() => router.push('/dashboard/gradebook-config')}
            className="btn-secondary"
            style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '0.65rem 1.25rem' }}
          >
            <span>Configure Gradebook</span>
            <ArrowRight size={16} />
          </button>
          <button
            id="nav-gradebook-workflow-btn"
            onClick={() => router.push('/dashboard/gradebook-workflow')}
            className="btn-secondary"
            style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '0.65rem 1.25rem' }}
          >
            <span>Review & Publication</span>
            <ArrowRight size={16} />
          </button>
          <button
            id="nav-gradebook-report-cards-btn"
            onClick={() => router.push('/dashboard/report-cards')}
            className="btn-secondary"
            style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '0.65rem 1.25rem', border: '1px solid rgba(217, 119, 6, 0.4)', color: '#FDE68A' }}
          >
            <Award size={16} />
            <span>Report Cards</span>
            <ArrowRight size={16} />
          </button>
        </div>
      </section>

      {/* Step 5F Stage 4: Computer-Based Testing (CBT) Quick Access Banner */}
      <section className="glass-panel" style={{
        padding: '1.25rem 1.75rem',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: '1rem',
        background: 'linear-gradient(135deg, rgba(217, 119, 6, 0.12) 0%, rgba(20, 184, 166, 0.12) 100%)',
        border: '1px solid rgba(217, 119, 6, 0.35)'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
          <div style={{
            width: '44px',
            height: '44px',
            borderRadius: '10px',
            background: 'rgba(217, 119, 6, 0.2)',
            border: '1px solid var(--gold-primary)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: '#FDE68A'
          }}>
            <Laptop size={22} />
          </div>
          <div>
            <h3 style={{ fontSize: '1.1rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              Computer-Based Testing (CBT) Engine
              <span style={{ fontSize: '0.7rem', padding: '2px 6px', borderRadius: '4px', background: 'rgba(217, 119, 6, 0.2)', color: '#D2AD36', border: '1px solid rgba(217, 119, 6, 0.4)' }}>
                Step 5F Engine
              </span>
            </h3>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
              Author Objective Exams, Shuffle Options, Enforce Deadlines, and Stream Real-time Graded Candidate Assessments
            </p>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
          {isAdmin && (
            <>
              <button
                id="nav-cbt-approvals-btn"
                onClick={() => router.push('/dashboard/cbt/approvals')}
                className="btn-secondary"
                style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', padding: '0.65rem 1rem' }}
              >
                <Inbox size={15} color="#D2AD36" />
                <span>Approval Queue</span>
              </button>
              <button
                id="nav-cbt-settings-btn"
                onClick={() => router.push('/dashboard/cbt/settings')}
                className="btn-secondary"
                style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', padding: '0.65rem 1rem' }}
              >
                <Settings size={15} color="#D2AD36" />
                <span>Policy Settings</span>
              </button>
              <button
                id="nav-homework-approvals-btn"
                onClick={() => router.push('/dashboard/homework/approvals')}
                className="btn-secondary"
                style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', padding: '0.65rem 1rem' }}
              >
                <BookOpen size={15} color="#0284c7" />
                <span>Homework Approvals</span>
              </button>
            </>
          )}
          <button
            id="nav-cbt-studio-btn"
            onClick={() => router.push('/dashboard/cbt/exams')}
            className="btn-primary"
            style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '0.65rem 1.25rem' }}
          >
            <span>Open Exam Studio</span>
            <ArrowRight size={16} />
          </button>
        </div>
      </section>

      {/* Step 5H: Official Student Report Cards & Academic Transcripts Banner */}
      <section className="glass-panel" style={{
        padding: '1.25rem 1.75rem',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: '1rem',
        background: 'linear-gradient(135deg, rgba(217, 119, 6, 0.15) 0%, rgba(3, 151, 113, 0.15) 100%)',
        border: '1px solid rgba(217, 119, 6, 0.4)'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
          <div style={{
            width: '44px',
            height: '44px',
            borderRadius: '10px',
            background: 'rgba(217, 119, 6, 0.2)',
            border: '1px solid var(--gold-primary)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: '#FDE68A'
          }}>
            <Award size={22} />
          </div>
          <div>
            <h3 style={{ fontSize: '1.1rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              Student Report Cards & Academic Transcripts
              <span style={{ fontSize: '0.7rem', padding: '2px 6px', borderRadius: '4px', background: 'rgba(217, 119, 6, 0.2)', color: '#D2AD36', border: '1px solid rgba(217, 119, 6, 0.4)' }}>
                Step 5H
              </span>
            </h3>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
              Authoritative terminal report cards, branded institution themes, position rosters, and AI principal remarks
            </p>
          </div>
        </div>

        <button
          id="nav-admin-report-cards-btn"
          onClick={() => router.push('/dashboard/report-cards')}
          className="btn-primary"
          style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '0.65rem 1.25rem', background: 'linear-gradient(135deg, #D97706 0%, #B45309 100%)' }}
        >
          <Award size={16} />
          <span>Generate & Print Report Cards</span>
          <ArrowRight size={16} />
        </button>
      </section>

      {/* Student Attendance Hub Banner (Stage 4) */}
      <section className="glass-panel" style={{
        padding: '1.25rem 1.75rem',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: '1rem',
        background: 'linear-gradient(135deg, rgba(14, 165, 233, 0.15) 0%, rgba(16, 185, 129, 0.15) 100%)',
        border: '1px solid rgba(56, 189, 248, 0.4)'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
          <div style={{
            width: '44px',
            height: '44px',
            borderRadius: '10px',
            background: 'rgba(56, 189, 248, 0.2)',
            border: '1px solid #38BDF8',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: '#38BDF8'
          }}>
            <Calendar size={22} />
          </div>
          <div>
            <h3 style={{ fontSize: '1.1rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              Student Attendance & Roll-Call Governance
              <span style={{ fontSize: '0.7rem', padding: '2px 6px', borderRadius: '4px', background: 'rgba(56, 189, 248, 0.2)', color: '#38BDF8', border: '1px solid rgba(56, 189, 248, 0.4)' }}>
                Stage 4
              </span>
            </h3>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
              Daily roll-call matrices, excused-absence policies, administrative reopening, audit trails, and cohort analytics
            </p>
          </div>
        </div>

        <button
          id="nav-admin-attendance-btn"
          onClick={() => router.push('/dashboard/attendance')}
          className="btn-primary"
          style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '0.65rem 1.25rem', background: 'linear-gradient(135deg, #0284C7 0%, #0369A1 100%)' }}
        >
          <Calendar size={16} />
          <span>Open Attendance Workspace</span>
          <ArrowRight size={16} />
        </button>
      </section>

      {/* Finance & Bursary Workspace Banner (Finance Stage 1) */}
      <section className="glass-panel" style={{
        padding: '1.25rem 1.75rem',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: '1rem',
        background: 'linear-gradient(135deg, rgba(217, 119, 6, 0.15) 0%, rgba(3, 151, 113, 0.15) 100%)',
        border: '1px solid rgba(217, 119, 6, 0.4)'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
          <div style={{
            width: '44px',
            height: '44px',
            borderRadius: '10px',
            background: 'rgba(217, 119, 6, 0.2)',
            border: '1px solid var(--gold-primary)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: '#FDE68A'
          }}>
            <CreditCard size={22} />
          </div>
          <div>
            <h3 style={{ fontSize: '1.1rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              Finance & Bursary Workspace
              <span style={{ fontSize: '0.7rem', padding: '2px 6px', borderRadius: '4px', background: 'rgba(217, 119, 6, 0.2)', color: '#D2AD36', border: '1px solid rgba(217, 119, 6, 0.4)' }}>
                Stage 1 Core
              </span>
            </h3>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
              Fee structure catalogs, mandatory tuition, optional levies, campus scoping, and term cloning
            </p>
          </div>
        </div>

        <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
          <button
            id="nav-bursar-finance-btn"
            onClick={() => router.push('/dashboard/finance/fee-structures')}
            className="btn-secondary"
            style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '0.65rem 1.15rem', borderColor: 'rgba(217, 119, 6, 0.4)', color: '#D2AD36' }}
          >
            <CreditCard size={16} />
            <span>Fee Catalog</span>
          </button>
          <button
            id="nav-bursar-invoicing-btn"
            onClick={() => router.push('/dashboard/finance/invoices')}
            className="btn-secondary"
            style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '0.65rem 1.15rem', borderColor: 'rgba(217, 119, 6, 0.4)', color: '#D2AD36' }}
          >
            <FileText size={16} />
            <span>Invoicing & Billing</span>
          </button>
          <button
            id="nav-school-billing-btn"
            onClick={() => router.push('/dashboard/finance/school-billing')}
            className="btn-primary"
            style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '0.65rem 1.25rem', background: 'linear-gradient(135deg, #039771 0%, #02674e 100%)' }}
          >
            <Building2 size={16} />
            <span>School Platform Billing</span>
            <ArrowRight size={16} />
          </button>
        </div>
      </section>

      {/* Unified Guardian & Student Portal Configuration Banner (Stage 4) */}
      <section className="glass-panel" style={{
        padding: '1.25rem 1.75rem',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: '1rem',
        background: 'linear-gradient(135deg, rgba(217, 119, 6, 0.15) 0%, rgba(13, 148, 136, 0.2) 100%)',
        border: '1px solid var(--gold-glow)'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
          <div style={{
            width: '44px',
            height: '44px',
            borderRadius: '10px',
            background: 'rgba(245, 158, 11, 0.2)',
            border: '1px solid var(--gold-primary)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: '#FDE68A'
          }}>
            <Sliders size={22} />
          </div>
          <div>
            <h3 style={{ fontSize: '1.1rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              Guardian & Student Portal Governance
              <span style={{ fontSize: '0.7rem', padding: '2px 6px', borderRadius: '4px', background: 'rgba(20, 184, 166, 0.2)', color: '#5EEAD4', border: '1px solid rgba(20, 184, 166, 0.4)' }}>
                Stage 4
              </span>
            </h3>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
              Configure Student self-service availability, student financial visibility, attendance gates, and report card policies
            </p>
          </div>
        </div>

        <button
          id="nav-admin-portal-config-btn"
          onClick={() => router.push('/dashboard/settings/portal')}
          className="btn-primary"
          style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '0.65rem 1.25rem', background: 'linear-gradient(135deg, #F59E0B 0%, #D97706 100%)', color: '#090D16', fontWeight: 700 }}
        >
          <Sliders size={16} />
          <span>Configure Portal Policies</span>
          <ArrowRight size={16} />
        </button>
      </section>
      </>
      )}

      {/* Hierarchy Workspaces Section */}
      <section style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
          <Layers size={22} color="var(--gold-glow)" />
          <h3 style={{ fontSize: '1.3rem', fontWeight: 700 }}>
            Authorized Hierarchy Workspaces
          </h3>
        </div>

        {workspaces.length === 0 ? (
          <p style={{ color: 'var(--text-muted)' }}>No authorized workspaces found for this identity.</p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.75rem' }}>
            {workspaces.map((ws: WorkspaceItem, wsIdx: number) => {
              if (ws.type === 'PLATFORM') {
                return (
                  <div key={wsIdx} className="glass-panel" style={{ padding: '1.5rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
                      <div style={{
                        width: '42px',
                        height: '42px',
                        borderRadius: '10px',
                        background: 'rgba(245, 158, 11, 0.15)',
                        border: '1px solid var(--gold-primary)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center'
                      }}>
                        <Shield size={20} color="#F59E0B" />
                      </div>
                      <div>
                        <h4 style={{ fontSize: '1.15rem', fontWeight: 700 }}>{ws.name}</h4>
                        <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Global Platform Governance &bull; Cross-Tenant Authority</p>
                      </div>
                    </div>

                    <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center' }}>
                      <button
                        id="nav-platform-billing-btn"
                        onClick={() => router.push('/dashboard/finance/platform-billing')}
                        className="btn-secondary"
                        style={{ padding: '0.5rem 1rem', fontSize: '0.85rem', borderColor: '#D2AD36', color: '#FDE68A' }}
                      >
                        <Globe size={14} />
                        <span>Platform Financial Portal</span>
                      </button>
                      <button
                        id="select-platform-root-btn"
                        onClick={() => handleSelectWorkspace('platform-root', undefined, undefined, 'Platform Administration')}
                        className="btn-primary"
                        style={{ padding: '0.5rem 1rem', fontSize: '0.85rem' }}
                      >
                        <span>Select Platform Root</span>
                        <ArrowRight size={14} />
                      </button>
                    </div>
                  </div>
                );
              }

              const tenantWs = ws as TenantWorkspace;
              return (
                <div key={wsIdx} className="glass-panel" style={{ padding: '1.75rem', display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
                  {/* Organization Level (Tenant) */}
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '1rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                      <div style={{
                        width: '38px',
                        height: '38px',
                        borderRadius: '8px',
                        background: 'rgba(217, 119, 6, 0.15)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center'
                      }}>
                        <Building2 size={20} color="#F59E0B" />
                      </div>
                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                          <span style={{ fontSize: '0.7rem', fontWeight: 700, color: 'var(--gold-glow)', textTransform: 'uppercase' }}>
                            Organization (Tenant)
                          </span>
                          <span style={{
                            fontSize: '0.65rem',
                            padding: '1px 6px',
                            borderRadius: '4px',
                            fontWeight: 700,
                            background: tenantWs.isOrganizationWide ? 'rgba(245, 158, 11, 0.2)' : 'rgba(59, 130, 246, 0.2)',
                            color: tenantWs.isOrganizationWide ? '#FDE68A' : '#93C5FD'
                          }}>
                            {tenantWs.isOrganizationWide ? 'ORGANIZATION-WIDE' : 'SCOPED ACCESS'}
                          </span>
                        </div>
                        <h4 style={{ fontSize: '1.2rem', fontWeight: 700 }}>
                          {tenantWs.tenantName}
                        </h4>
                      </div>
                    </div>

                    {tenantWs.isOrganizationWide && (
                      <button
                        onClick={() => handleSelectWorkspace(tenantWs.tenantId, undefined, undefined, tenantWs.tenantName)}
                        className="btn-secondary"
                        style={{ padding: '0.4rem 0.85rem', fontSize: '0.8rem' }}
                      >
                        <Check size={14} />
                        <span>Select Organization Scope</span>
                      </button>
                    )}
                  </div>

                  {/* Schools Level */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
                    {tenantWs.schools.map((school, sIdx) => (
                      <div key={sIdx} style={{
                        background: 'rgba(15, 39, 68, 0.4)',
                        border: '1px solid var(--border-subtle)',
                        borderRadius: '10px',
                        padding: '1.25rem',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '1rem'
                      }}>
                        {/* School Header */}
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                            <School size={18} color="var(--teal-accent)" />
                            <div>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                                <span style={{ fontSize: '0.7rem', color: 'var(--teal-accent)', fontWeight: 700, textTransform: 'uppercase' }}>
                                  School
                                </span>
                                <span style={{
                                  fontSize: '0.65rem',
                                  padding: '1px 6px',
                                  borderRadius: '4px',
                                  fontWeight: 600,
                                  background: school.accessType === 'SCHOOL_WIDE' || school.accessType === 'ORGANIZATION_WIDE'
                                    ? 'rgba(20, 184, 166, 0.2)'
                                    : 'rgba(147, 197, 253, 0.2)',
                                  color: school.accessType === 'SCHOOL_WIDE' || school.accessType === 'ORGANIZATION_WIDE'
                                    ? '#5EEAD4'
                                    : '#93C5FD'
                                }}>
                                  {school.accessType}
                                </span>
                              </div>
                              <h5 style={{ fontSize: '1.05rem', fontWeight: 700 }}>
                                {school.schoolName} ({school.schoolCode})
                              </h5>
                            </div>
                          </div>

                          {(school.accessType === 'SCHOOL_WIDE' || school.accessType === 'ORGANIZATION_WIDE') && (
                            <button
                              onClick={() => handleSelectWorkspace(tenantWs.tenantId, school.schoolId, undefined, school.schoolName)}
                              className="btn-secondary"
                              style={{ padding: '0.35rem 0.75rem', fontSize: '0.75rem' }}
                            >
                              <span>Select Entire School</span>
                            </button>
                          )}
                        </div>

                        {/* Campuses Level */}
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', paddingLeft: '1rem', borderLeft: '2px solid var(--border-subtle)' }}>
                          <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: 600 }}>
                            Authorized Campuses:
                          </span>
                          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: '0.75rem' }}>
                            {school.campuses.map((campus, cIdx) => (
                              <div key={cIdx} style={{
                                background: 'rgba(255, 255, 255, 0.04)',
                                border: '1px solid var(--border-subtle)',
                                borderRadius: '8px',
                                padding: '0.75rem 1rem',
                                display: 'flex',
                                justifyContent: 'space-between',
                                alignItems: 'center',
                                gap: '0.5rem'
                              }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                                  <MapPin size={15} color="var(--gold-glow)" />
                                  <div>
                                    <p style={{ fontSize: '0.85rem', fontWeight: 600 }}>{campus.campusName}</p>
                                    <p style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>Code: {campus.campusCode}</p>
                                  </div>
                                </div>

                                <button
                                  id={`select-campus-${campus.campusCode.toLowerCase()}`}
                                  onClick={() => handleSelectWorkspace(tenantWs.tenantId, school.schoolId, campus.campusId, campus.campusName)}
                                  style={{
                                    background: 'rgba(20, 184, 166, 0.15)',
                                    border: '1px solid var(--teal-primary)',
                                    color: '#5EEAD4',
                                    borderRadius: '6px',
                                    padding: '3px 8px',
                                    fontSize: '0.7rem',
                                    cursor: 'pointer',
                                    fontWeight: 600
                                  }}
                                >
                                  Select Campus
                                </button>
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </main>
  );
}
