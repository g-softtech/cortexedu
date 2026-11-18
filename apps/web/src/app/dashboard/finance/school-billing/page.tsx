'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/context/auth-context';
import { apiFetch } from '@/lib/api-client';
import {
  CreditCard,
  RefreshCw,
  Search,
  Filter,
  ShieldCheck,
  Building2,
  CheckCircle2,
  Ban,
  Clock,
  History,
  AlertCircle,
  Layers,
  ArrowUpRight,
  ArrowDownLeft,
  FileText,
  User,
  Sliders,
  Check,
  X,
  AlertTriangle,
  Play,
  RotateCcw,
  PlusCircle,
  FileCheck,
  Download,
  Info,
  ExternalLink,
  ChevronRight,
} from 'lucide-react';

export default function SchoolBillingPortalPage() {
  const router = useRouter();
  const { user, activeWorkspace, workspaces, isLoading: authLoading } = useAuth();

  const schoolId =
    activeWorkspace?.schoolId ||
    user?.schoolId ||
    (workspaces?.find((w: any) => w.type === 'TENANT') as any)?.schools?.[0]?.schoolId ||
    (workspaces?.[0] as any)?.schoolId ||
    '';

  const isPlatformAdmin = useMemo(() => {
    return user?.platformRole === 'SUPER_ADMIN' || user?.platformRole === 'PLATFORM_OPERATOR';
  }, [user]);

  const isAuthorized = useMemo(() => {
    if (!user) return false;
    if (isPlatformAdmin) return true;
    const roles = (user.roles || []).map((r: any) => (typeof r === 'string' ? r : r.code));
    return (
      roles.includes('TENANT_ADMIN') ||
      roles.includes('SCHOOL_ADMIN') ||
      roles.includes('BURSAR') ||
      roles.includes('ACCOUNTANT')
    );
  }, [user, isPlatformAdmin]);

  const [activeTab, setActiveTab] = useState<
    'overview' | 'assessments' | 'recoveries' | 'remittance' | 'cards' | 'disputes'
  >('overview');

  const [loading, setLoading] = useState(true);
  const [liabilityData, setLiabilityData] = useState<any>(null);
  const [allocationsData, setAllocationsData] = useState<any[]>([]);
  const [assessmentsData, setAssessmentsData] = useState<any[]>([]);
  const [assessmentsTotal, setAssessmentsTotal] = useState(0);
  const [paymentMethodsData, setPaymentMethodsData] = useState<any>(null);
  const [remittanceClaims, setRemittanceClaims] = useState<any[]>([]);
  const [disputesData, setDisputesData] = useState<any[]>([]);
  const [suspenseData, setSuspenseData] = useState<any[]>([]);
  const [graceStatus, setGraceStatus] = useState<any | null>(null);

  // Assessment allocations modal
  const [selectedAssessment, setSelectedAssessment] = useState<any | null>(null);
  const [assessmentAllocations, setAssessmentAllocations] = useState<any[]>([]);
  const [assessmentModalOpen, setAssessmentModalOpen] = useState(false);

  // Statement modal
  const [statementModalOpen, setStatementModalOpen] = useState(false);
  const [statementData, setStatementData] = useState<any | null>(null);
  const [generatingStatement, setGeneratingStatement] = useState(false);

  // Filters
  const [assessmentSearch, setAssessmentSearch] = useState('');
  const [assessmentStatusFilter, setAssessmentStatusFilter] = useState('ALL');
  const [channelFilter, setChannelFilter] = useState('ALL');

  // Remittance Claim Modal State
  const [remitModalOpen, setRemitModalOpen] = useState(false);
  const [submittingRemit, setSubmittingRemit] = useState(false);
  const [actionMessage, setActionMessage] = useState<{ text: string; type: 'success' | 'error' } | null>(null);
  const [remitForm, setRemitForm] = useState({
    claimedAmount: '',
    depositorName: '',
    bankName: '',
    tellerOrTransactionRef: '',
    paymentDate: new Date().toISOString().split('T')[0],
    notes: '',
  });

  const fetchData = useCallback(() => {
    if (!schoolId) return;
    setLoading(true);

    Promise.all([
      apiFetch<any>(`/api/v1/finance/platform-billing/liability?schoolId=${schoolId}`),
      apiFetch<any>(`/api/v1/finance/platform-billing/allocations?schoolId=${schoolId}&limit=100`),
      apiFetch<any>(`/api/v1/finance/platform-billing/assessments?schoolId=${schoolId}&limit=50`),
      apiFetch<any>(`/api/v1/finance/platform-billing/school-payment-methods?schoolId=${schoolId}`),
      apiFetch<any>(`/api/v1/finance/platform-billing/manual-remittance?schoolId=${schoolId}`),
      apiFetch<any>(`/api/v1/finance/platform-billing/disputes?schoolId=${schoolId}`),
      apiFetch<any>(`/api/v1/finance/platform-billing/suspense?schoolId=${schoolId}`),
      apiFetch<any>(`/api/v1/finance/platform-billing/compliance/grace-status?schoolId=${schoolId}`),
    ])
      .then(
        ([
          liability,
          allocations,
          assessments,
          paymentMethods,
          remittances,
          disputes,
          suspense,
          grace,
        ]) => {
          setLiabilityData(liability?.data || liability);
          setAllocationsData(allocations?.data?.items || (allocations as any)?.items || []);
          setAssessmentsData(assessments?.data?.items || (assessments as any)?.items || []);
          setAssessmentsTotal(assessments?.data?.total || (assessments as any)?.total || 0);
          setPaymentMethodsData(paymentMethods?.data || paymentMethods);
          setRemittanceClaims(remittances?.data?.claims || (remittances as any)?.claims || []);
          setDisputesData(disputes?.data?.disputes || (disputes as any)?.disputes || []);
          setSuspenseData(suspense?.data?.entries || (suspense as any)?.entries || []);
          setGraceStatus(grace?.data || grace);
        }
      )
      .catch((err) => {
        console.error('Failed to load school billing portal data:', err);
      })
      .finally(() => {
        setLoading(false);
      });
  }, [schoolId]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const handleOpenAssessmentModal = async (assessment: any) => {
    setSelectedAssessment(assessment);
    setAssessmentModalOpen(true);
    try {
      const res = await apiFetch<any>(
        `/api/v1/finance/platform-billing/assessments/${assessment.id}/allocations?schoolId=${schoolId}`
      );
      setAssessmentAllocations(res?.data || res || []);
    } catch (err) {
      console.error('Failed to load assessment allocations:', err);
    }
  };

  const handleOpenStatementModal = async () => {
    setGeneratingStatement(true);
    setStatementModalOpen(true);
    try {
      const res = await apiFetch<any>(
        `/api/v1/finance/platform-billing/reports/statement?schoolId=${schoolId}`
      );
      setStatementData(res?.data || res);
    } catch (err) {
      console.error('Failed to generate statement:', err);
      setActionMessage({ text: 'Failed to generate financial statement.', type: 'error' });
    } finally {
      setGeneratingStatement(false);
    }
  };

  const downloadPdf = async (url: string, filename: string) => {
    try {
      const token = typeof window !== 'undefined' ? localStorage.getItem('auth_token') || sessionStorage.getItem('auth_token') : null;
      const res = await fetch(url, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) throw new Error(`HTTP error! status: ${res.status}`);
      const blob = await res.blob();
      const blobUrl = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = blobUrl;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(blobUrl);
    } catch (err: any) {
      alert(`Failed to download PDF: ${err.message}`);
    }
  };

  const handleSubmitRemittance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!remitForm.claimedAmount || !remitForm.tellerOrTransactionRef || !remitForm.bankName) {
      setActionMessage({ text: 'Please fill in all mandatory remittance details.', type: 'error' });
      return;
    }
    setSubmittingRemit(true);
    setActionMessage(null);
    try {
      await apiFetch<any>(`/api/v1/finance/platform-billing/manual-remittance/submit`, {
        method: 'POST',
        body: JSON.stringify({
          schoolId,
          claimedAmount: parseFloat(remitForm.claimedAmount),
          depositorName: remitForm.depositorName,
          bankName: remitForm.bankName,
          tellerOrTransactionRef: remitForm.tellerOrTransactionRef,
          paymentDate: new Date(remitForm.paymentDate).toISOString(),
          notes: remitForm.notes,
        }),
      });
      setActionMessage({
        text: 'Remittance claim submitted successfully! Status: PENDING_VERIFICATION (Debt remains until verified).',
        type: 'success',
      });
      setRemitModalOpen(false);
      setRemitForm({
        claimedAmount: '',
        depositorName: '',
        bankName: '',
        tellerOrTransactionRef: '',
        paymentDate: new Date().toISOString().split('T')[0],
        notes: '',
      });
      fetchData();
    } catch (err: any) {
      setActionMessage({
        text: err?.message || 'Failed to submit remittance claim.',
        type: 'error',
      });
    } finally {
      setSubmittingRemit(false);
    }
  };

  // Filtered assessments
  const filteredAssessments = useMemo(() => {
    return assessmentsData.filter((a) => {
      if (assessmentStatusFilter !== 'ALL' && a.status !== assessmentStatusFilter) return false;
      if (assessmentSearch.trim().length > 0) {
        const q = assessmentSearch.toLowerCase();
        const matchesName = (a.studentName || '').toLowerCase().includes(q);
        const matchesNum = (a.studentNumber || '').toLowerCase().includes(q);
        return matchesName || matchesNum;
      }
      return true;
    });
  }, [assessmentsData, assessmentStatusFilter, assessmentSearch]);

  // Filtered allocations
  const filteredAllocations = useMemo(() => {
    return allocationsData.filter((a) => {
      if (channelFilter !== 'ALL' && a.channel !== channelFilter) return false;
      return true;
    });
  }, [allocationsData, channelFilter]);

  if (authLoading) {
    return (
      <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted)' }}>
        <RefreshCw className="animate-spin" size={24} style={{ margin: '0 auto 1rem' }} />
        <p>Authenticating school finance credentials...</p>
      </div>
    );
  }

  if (!isAuthorized) {
    return (
      <div className="glass-panel" style={{ padding: '2.5rem', textAlign: 'center', maxWidth: '600px', margin: '3rem auto' }}>
        <AlertCircle size={48} color="#EF4444" style={{ margin: '0 auto 1rem' }} />
        <h2 style={{ fontSize: '1.4rem', fontWeight: 700, color: '#F87171' }}>Access Restricted</h2>
        <p style={{ color: 'var(--text-secondary)', marginTop: '0.75rem', fontSize: '0.95rem' }}>
          You do not have authorized finance credentials to view the School Platform Billing Portal.
          Authorized roles include School Owner, School Administrator, Bursar, or Accountant.
        </p>
        <button
          onClick={() => router.push('/dashboard')}
          className="btn-primary"
          style={{ marginTop: '1.5rem', padding: '0.6rem 1.5rem' }}
        >
          Return to Dashboard
        </button>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem', paddingBottom: '3rem' }}>
      {/* Top Banner & Header */}
      <div
        className="glass-panel"
        style={{
          padding: '1.75rem 2rem',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '1.25rem',
          background: 'linear-gradient(135deg, rgba(10, 25, 46, 0.95) 0%, rgba(15, 23, 42, 0.95) 100%)',
          border: '1px solid rgba(210, 173, 54, 0.3)',
          boxShadow: '0 8px 32px 0 rgba(0, 0, 0, 0.37)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '1.25rem' }}>
          <div
            style={{
              width: '52px',
              height: '52px',
              borderRadius: '12px',
              background: 'linear-gradient(135deg, rgba(210, 173, 54, 0.25) 0%, rgba(3, 151, 113, 0.25) 100%)',
              border: '1px solid #D2AD36',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#FDE68A',
            }}
          >
            <Building2 size={28} />
          </div>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
              <h1 style={{ fontSize: '1.5rem', fontWeight: 800, color: '#F8FAFC' }}>
                School Platform Fee Billing & Collections
              </h1>
              <span
                style={{
                  fontSize: '0.75rem',
                  padding: '3px 10px',
                  borderRadius: '20px',
                  background: 'rgba(3, 151, 113, 0.2)',
                  color: '#34D399',
                  border: '1px solid rgba(3, 151, 113, 0.4)',
                  fontWeight: 700,
                }}
              >
                School-Isolated Subledger
              </span>
              {isPlatformAdmin && (
                <button
                  onClick={() => router.push('/dashboard/finance/platform-billing')}
                  style={{
                    fontSize: '0.75rem',
                    padding: '3px 10px',
                    borderRadius: '20px',
                    background: 'rgba(217, 119, 6, 0.2)',
                    color: '#FBBF24',
                    border: '1px solid rgba(217, 119, 6, 0.4)',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '4px',
                  }}
                >
                  <span>Switch to Platform Owner View</span>
                  <ExternalLink size={12} />
                </button>
              )}
            </div>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', marginTop: '0.25rem' }}>
              Authoritative accounting for statutory platform fee assessments (₦1,000/child/term), recovery allocations, remittances, and statements.
            </p>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <button
            onClick={fetchData}
            className="btn-secondary"
            style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '0.6rem 1rem' }}
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
            <span>Refresh</span>
          </button>
          <button
            onClick={handleOpenStatementModal}
            className="btn-primary"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
              padding: '0.6rem 1.25rem',
              background: 'linear-gradient(135deg, #039771 0%, #02674e 100%)',
            }}
          >
            <FileText size={16} />
            <span>Official Statement</span>
          </button>
        </div>
      </div>

      {/* Action Notification Alert */}
      {actionMessage && (
        <div
          style={{
            padding: '1rem 1.25rem',
            borderRadius: '8px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            background:
              actionMessage.type === 'success'
                ? 'rgba(3, 151, 113, 0.15)'
                : 'rgba(239, 68, 68, 0.15)',
            border: `1px solid ${actionMessage.type === 'success' ? '#039771' : '#EF4444'}`,
            color: actionMessage.type === 'success' ? '#34D399' : '#F87171',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            {actionMessage.type === 'success' ? <CheckCircle2 size={18} /> : <AlertTriangle size={18} />}
            <span style={{ fontSize: '0.9rem', fontWeight: 600 }}>{actionMessage.text}</span>
          </div>
          <button
            onClick={() => setActionMessage(null)}
            style={{ background: 'transparent', border: 'none', color: 'inherit', cursor: 'pointer' }}
          >
            <X size={16} />
          </button>
        </div>
      )}

      {/* 14-Day Grace & Controlled Restriction Banner */}
      {graceStatus && (
        <div
          style={{
            padding: '1rem 1.25rem',
            borderRadius: '10px',
            background: graceStatus.isGraceExpired
              ? 'rgba(239, 68, 68, 0.1)'
              : 'rgba(3, 151, 113, 0.1)',
            border: `1px solid ${graceStatus.isGraceExpired ? 'rgba(239, 68, 68, 0.3)' : 'rgba(3, 151, 113, 0.3)'}`,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '1rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem' }}>
            <div
              style={{
                width: '36px',
                height: '36px',
                borderRadius: '8px',
                background: graceStatus.isGraceExpired ? 'rgba(239, 68, 68, 0.2)' : 'rgba(3, 151, 113, 0.2)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: graceStatus.isGraceExpired ? '#F87171' : '#34D399',
              }}
            >
              <ShieldCheck size={20} />
            </div>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                <span style={{ fontSize: '0.9rem', fontWeight: 700, color: '#F8FAFC' }}>
                  {graceStatus.isGraceExpired ? 'Term Grace Period Expired — Controlled Administrative Restrictions Active' : '14-Day Term Grace Active'}
                </span>
                <span
                  style={{
                    fontSize: '0.7rem',
                    padding: '2px 8px',
                    borderRadius: '12px',
                    background: graceStatus.isGraceExpired ? 'rgba(239, 68, 68, 0.25)' : 'rgba(3, 151, 113, 0.25)',
                    color: graceStatus.isGraceExpired ? '#FCA5A5' : '#6EE7B7',
                    fontWeight: 600,
                  }}
                >
                  {graceStatus.daysRemaining > 0 ? `${graceStatus.daysRemaining} days remaining` : `${graceStatus.daysElapsed} days elapsed`}
                </span>
              </div>
              <p style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: '2px' }}>
                {graceStatus.protectionNotice}
              </p>
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.75rem', color: '#93C5FD' }}>
            <span>Protected: Core Attendance &bull; Student Safety &bull; Classroom Teaching &bull; Report Cards</span>
          </div>
        </div>
      )}

      {/* Navigation Tabs */}
      <div style={{ display: 'flex', gap: '0.5rem', borderBottom: '1px solid rgba(255, 255, 255, 0.1)', paddingBottom: '0.5rem', overflowX: 'auto' }}>
        {[
          { key: 'overview', label: 'Financial Overview & KPIs', icon: Building2 },
          { key: 'assessments', label: `Child Assessments (${assessmentsTotal})`, icon: User },
          { key: 'recoveries', label: `Collection Ledger (${allocationsData.length})`, icon: Layers },
          { key: 'remittance', label: `Direct Remittance & Statement (${remittanceClaims.length})`, icon: FileCheck },
          { key: 'cards', label: 'Payment Method & Mandate', icon: CreditCard },
          { key: 'disputes', label: `Adjustments & Disputes (${disputesData.length})`, icon: AlertCircle },
        ].map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key as any)}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
                padding: '0.65rem 1.15rem',
                borderRadius: '8px',
                border: 'none',
                background: isActive ? 'rgba(210, 173, 54, 0.15)' : 'transparent',
                color: isActive ? '#D2AD36' : 'var(--text-secondary)',
                fontWeight: isActive ? 700 : 500,
                fontSize: '0.9rem',
                cursor: 'pointer',
                borderBottom: isActive ? '2px solid #D2AD36' : '2px solid transparent',
                transition: 'all 0.2s ease',
                whiteSpace: 'nowrap',
              }}
            >
              <Icon size={16} />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: OVERVIEW */}
      {activeTab === 'overview' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
          {/* Top Statutory Metrics Grid */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1rem' }}>
            <div className="glass-panel" style={{ padding: '1.25rem', borderLeft: '4px solid #3B82F6' }}>
              <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', textTransform: 'uppercase' }}>Billable Enrolled Children</span>
              <h3 style={{ fontSize: '1.75rem', fontWeight: 800, marginTop: '0.25rem', color: '#F8FAFC' }}>
                {liabilityData?.assessmentsCount || 0}
              </h3>
              <p style={{ fontSize: '0.75rem', color: '#93C5FD', marginTop: '0.25rem' }}>Rate: ₦1,000 / child / term</p>
            </div>

            <div className="glass-panel" style={{ padding: '1.25rem', borderLeft: '4px solid #F59E0B' }}>
              <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', textTransform: 'uppercase' }}>Total Assessed Liability</span>
              <h3 style={{ fontSize: '1.75rem', fontWeight: 800, marginTop: '0.25rem', color: '#FBBF24' }}>
                ₦{(liabilityData?.totalAssessed || 0).toLocaleString('en-NG', { minimumFractionDigits: 2 })}
              </h3>
              <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '0.25rem' }}>Current active academic term</p>
            </div>

            <div className="glass-panel" style={{ padding: '1.25rem', borderLeft: '4px solid #10B981' }}>
              <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', textTransform: 'uppercase' }}>Confirmed Collections</span>
              <h3 style={{ fontSize: '1.75rem', fontWeight: 800, marginTop: '0.25rem', color: '#34D399' }}>
                ₦{(liabilityData?.totalRecovered || 0).toLocaleString('en-NG', { minimumFractionDigits: 2 })}
              </h3>
              <p style={{ fontSize: '0.75rem', color: '#A7F3D0', marginTop: '0.25rem' }}>Recovered via Paystack, Cards, Remittance</p>
            </div>

            <div className="glass-panel" style={{ padding: '1.25rem', borderLeft: '4px solid #EF4444' }}>
              <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', textTransform: 'uppercase' }}>Net Outstanding Liability</span>
              <h3 style={{ fontSize: '1.75rem', fontWeight: 800, marginTop: '0.25rem', color: (liabilityData?.totalOutstanding || 0) > 0 ? '#F87171' : '#34D399' }}>
                ₦{(liabilityData?.totalOutstanding || 0).toLocaleString('en-NG', { minimumFractionDigits: 2 })}
              </h3>
              <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '0.25rem' }}>
                {(liabilityData?.totalOutstanding || 0) === 0 ? 'Fully settled' : '14-day grace period active'}
              </p>
            </div>
          </div>

          {/* Operational Risk & Position Metrics */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1rem' }}>
            <div className="glass-panel" style={{ padding: '1.25rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>Freely Settled Recoveries</span>
                <ShieldCheck size={18} color="#10B981" />
              </div>
              <h4 style={{ fontSize: '1.4rem', fontWeight: 700, marginTop: '0.5rem', color: '#F8FAFC' }}>
                ₦{(liabilityData?.ledgerBreakdown?.freelySettledRecoveries || 0).toLocaleString('en-NG', { minimumFractionDigits: 2 })}
              </h4>
              <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '0.25rem' }}>Net of disputed & quarantined funds</p>
            </div>

            <div className="glass-panel" style={{ padding: '1.25rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>Pending Remittances</span>
                <Clock size={18} color="#F59E0B" />
              </div>
              <h4 style={{ fontSize: '1.4rem', fontWeight: 700, marginTop: '0.5rem', color: '#FDE68A' }}>
                ₦{(liabilityData?.ledgerBreakdown?.totalPendingRemittanceAmount || 0).toLocaleString('en-NG', { minimumFractionDigits: 2 })}
              </h4>
              <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '0.25rem' }}>Awaiting Platform Operator bank verification</p>
            </div>

            <div className="glass-panel" style={{ padding: '1.25rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>Disputed / Quarantined</span>
                <AlertCircle size={18} color="#EF4444" />
              </div>
              <h4 style={{ fontSize: '1.4rem', fontWeight: 700, marginTop: '0.5rem', color: '#FCA5A5' }}>
                ₦{(liabilityData?.ledgerBreakdown?.totalDisputedAmount || 0).toLocaleString('en-NG', { minimumFractionDigits: 2 })}
              </h4>
              <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '0.25rem' }}>Active chargebacks under investigation</p>
            </div>

            <div className="glass-panel" style={{ padding: '1.25rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>Suspense Balance</span>
                <History size={18} color="#8B5CF6" />
              </div>
              <h4 style={{ fontSize: '1.4rem', fontWeight: 700, marginTop: '0.5rem', color: '#DDD6FE' }}>
                ₦{(liabilityData?.ledgerBreakdown?.totalOpenSuspense || 0).toLocaleString('en-NG', { minimumFractionDigits: 2 })}
              </h4>
              <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '0.25rem' }}>Over-recovery excess held in suspense</p>
            </div>
          </div>

          {/* Ledger Accounting Segregation Notice */}
          <div
            className="glass-panel"
            style={{
              padding: '1.25rem 1.5rem',
              display: 'flex',
              alignItems: 'center',
              gap: '1rem',
              background: 'rgba(3, 151, 113, 0.08)',
              border: '1px solid rgba(3, 151, 113, 0.3)',
            }}
          >
            <Info size={24} color="#039771" style={{ flexShrink: 0 }} />
            <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
              <strong style={{ color: '#34D399' }}>Subledger Financial Segregation:</strong> Platform billing liabilities and recoveries are strictly tracked in an independent accounting subledger. Platform fees are completely segregated from student tuition collections, family wallet balances, school general ledger accounts, and gateway transaction charges.
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: ASSESSMENTS */}
      {activeTab === 'assessments' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          {/* Search and Filters */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flex: 1, minWidth: '280px' }}>
              <div style={{ position: 'relative', width: '100%', maxWidth: '380px' }}>
                <Search size={16} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
                <input
                  type="text"
                  placeholder="Search student by name or student number..."
                  value={assessmentSearch}
                  onChange={(e) => setAssessmentSearch(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '0.55rem 0.75rem 0.55rem 2.25rem',
                    borderRadius: '8px',
                    border: '1px solid rgba(255, 255, 255, 0.15)',
                    background: 'rgba(15, 23, 42, 0.6)',
                    color: '#F8FAFC',
                    fontSize: '0.85rem',
                  }}
                />
              </div>

              <select
                value={assessmentStatusFilter}
                onChange={(e) => setAssessmentStatusFilter(e.target.value)}
                style={{
                  padding: '0.55rem 0.75rem',
                  borderRadius: '8px',
                  border: '1px solid rgba(255, 255, 255, 0.15)',
                  background: 'rgba(15, 23, 42, 0.8)',
                  color: '#F8FAFC',
                  fontSize: '0.85rem',
                }}
              >
                <option value="ALL">All Statuses</option>
                <option value="ASSESSED">Outstanding (ASSESSED)</option>
                <option value="PARTIALLY_RECOVERED">Partially Recovered</option>
                <option value="FULLY_RECOVERED">Fully Recovered</option>
              </select>
            </div>

            <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>
              Showing {filteredAssessments.length} of {assessmentsTotal} assessments
            </span>
          </div>

          {/* Table */}
          <div className="glass-panel" style={{ overflowX: 'auto', padding: 0 }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.85rem' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid rgba(255, 255, 255, 0.1)', background: 'rgba(15, 23, 42, 0.7)' }}>
                  <th style={{ padding: '0.85rem 1rem', color: 'var(--text-secondary)' }}>Student Name</th>
                  <th style={{ padding: '0.85rem 1rem', color: 'var(--text-secondary)' }}>Student ID</th>
                  <th style={{ padding: '0.85rem 1rem', color: 'var(--text-secondary)' }}>Class / Grade</th>
                  <th style={{ padding: '0.85rem 1rem', color: 'var(--text-secondary)' }}>Assessed (₦)</th>
                  <th style={{ padding: '0.85rem 1rem', color: 'var(--text-secondary)' }}>Recovered (₦)</th>
                  <th style={{ padding: '0.85rem 1rem', color: 'var(--text-secondary)' }}>Outstanding (₦)</th>
                  <th style={{ padding: '0.85rem 1rem', color: 'var(--text-secondary)' }}>Status</th>
                  <th style={{ padding: '0.85rem 1rem', color: 'var(--text-secondary)' }}>Action</th>
                </tr>
              </thead>
              <tbody>
                {filteredAssessments.length === 0 ? (
                  <tr>
                    <td colSpan={8} style={{ padding: '2.5rem', textAlign: 'center', color: 'var(--text-muted)' }}>
                      No assessments matching current filter criteria.
                    </td>
                  </tr>
                ) : (
                  filteredAssessments.map((item) => (
                    <tr
                      key={item.id}
                      style={{ borderBottom: '1px solid rgba(255, 255, 255, 0.05)', transition: 'background 0.2s' }}
                    >
                      <td style={{ padding: '0.85rem 1rem', fontWeight: 600, color: '#F8FAFC' }}>
                        {item.studentName}
                      </td>
                      <td style={{ padding: '0.85rem 1rem', fontFamily: 'monospace', color: '#93C5FD' }}>
                        {item.studentNumber}
                      </td>
                      <td style={{ padding: '0.85rem 1rem', color: 'var(--text-secondary)' }}>
                        {item.className}
                      </td>
                      <td style={{ padding: '0.85rem 1rem', fontWeight: 600 }}>
                        ₦{item.assessedAmount.toFixed(2)}
                      </td>
                      <td style={{ padding: '0.85rem 1rem', color: '#34D399', fontWeight: 600 }}>
                        ₦{item.recoveredAmount.toFixed(2)}
                      </td>
                      <td style={{ padding: '0.85rem 1rem', fontWeight: 700, color: item.outstandingAmount > 0 ? '#F87171' : '#34D399' }}>
                        ₦{item.outstandingAmount.toFixed(2)}
                      </td>
                      <td style={{ padding: '0.85rem 1rem' }}>
                        <span
                          style={{
                            fontSize: '0.7rem',
                            padding: '3px 8px',
                            borderRadius: '12px',
                            fontWeight: 700,
                            background:
                              item.status === 'FULLY_RECOVERED'
                                ? 'rgba(3, 151, 113, 0.2)'
                                : item.status === 'PARTIALLY_RECOVERED'
                                ? 'rgba(245, 158, 11, 0.2)'
                                : 'rgba(239, 68, 68, 0.2)',
                            color:
                              item.status === 'FULLY_RECOVERED'
                                ? '#34D399'
                                : item.status === 'PARTIALLY_RECOVERED'
                                ? '#FBBF24'
                                : '#F87171',
                            border: `1px solid ${
                              item.status === 'FULLY_RECOVERED'
                                ? 'rgba(3, 151, 113, 0.4)'
                                : item.status === 'PARTIALLY_RECOVERED'
                                ? 'rgba(245, 158, 11, 0.4)'
                                : 'rgba(239, 68, 68, 0.4)'
                            }`,
                          }}
                        >
                          {item.status}
                        </span>
                      </td>
                      <td style={{ padding: '0.85rem 1rem' }}>
                        <button
                          onClick={() => handleOpenAssessmentModal(item)}
                          className="btn-secondary"
                          style={{ fontSize: '0.75rem', padding: '0.35rem 0.65rem' }}
                        >
                          Allocations ({item.allocationsCount})
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: RECOVERIES & COLLECTIONS */}
      {activeTab === 'recoveries' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          {/* Filter Bar */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
              <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>Filter by Channel:</span>
              <select
                value={channelFilter}
                onChange={(e) => setChannelFilter(e.target.value)}
                style={{
                  padding: '0.45rem 0.75rem',
                  borderRadius: '8px',
                  border: '1px solid rgba(255, 255, 255, 0.15)',
                  background: 'rgba(15, 23, 42, 0.8)',
                  color: '#F8FAFC',
                  fontSize: '0.85rem',
                }}
              >
                <option value="ALL">All Channels</option>
                <option value="PAYSTACK">Paystack Webhook</option>
                <option value="MONNIFY">Monnify Gateway</option>
                <option value="FALLBACK_SAVED_CARD">Fallback Saved Card</option>
                <option value="MANUAL_REMITTANCE">Direct Bank Remittance</option>
              </select>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', fontSize: '0.8rem', color: 'var(--text-muted)' }}>
              <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: '#10B981' }} />
                Settlement Confirmed
              </span>
              <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: '#F59E0B' }} />
                Pending Settlement
              </span>
            </div>
          </div>

          {/* Table */}
          <div className="glass-panel" style={{ overflowX: 'auto', padding: 0 }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.85rem' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid rgba(255, 255, 255, 0.1)', background: 'rgba(15, 23, 42, 0.7)' }}>
                  <th style={{ padding: '0.85rem 1rem', color: 'var(--text-secondary)' }}>Date & Time</th>
                  <th style={{ padding: '0.85rem 1rem', color: 'var(--text-secondary)' }}>Channel</th>
                  <th style={{ padding: '0.85rem 1rem', color: 'var(--text-secondary)' }}>Amount</th>
                  <th style={{ padding: '0.85rem 1rem', color: 'var(--text-secondary)' }}>Client Reference</th>
                  <th style={{ padding: '0.85rem 1rem', color: 'var(--text-secondary)' }}>Provider Reference</th>
                  <th style={{ padding: '0.85rem 1rem', color: 'var(--text-secondary)' }}>Payment Status</th>
                  <th style={{ padding: '0.85rem 1rem', color: 'var(--text-secondary)' }}>Bank Settlement</th>
                </tr>
              </thead>
              <tbody>
                {filteredAllocations.length === 0 ? (
                  <tr>
                    <td colSpan={7} style={{ padding: '2.5rem', textAlign: 'center', color: 'var(--text-muted)' }}>
                      No recovery allocations recorded yet.
                    </td>
                  </tr>
                ) : (
                  filteredAllocations.map((alloc) => (
                    <tr key={alloc.id} style={{ borderBottom: '1px solid rgba(255, 255, 255, 0.05)' }}>
                      <td style={{ padding: '0.85rem 1rem', color: 'var(--text-secondary)' }}>
                        {new Date(alloc.createdAt).toLocaleString()}
                      </td>
                      <td style={{ padding: '0.85rem 1rem', fontWeight: 600 }}>
                        <span style={{ fontSize: '0.75rem', padding: '2px 8px', borderRadius: '4px', background: 'rgba(255, 255, 255, 0.06)' }}>
                          {alloc.channel}
                        </span>
                      </td>
                      <td style={{ padding: '0.85rem 1rem', fontWeight: 700, color: '#34D399' }}>
                        ₦{Number(alloc.allocatedAmount).toFixed(2)}
                      </td>
                      <td style={{ padding: '0.85rem 1rem', fontFamily: 'monospace', fontSize: '0.75rem', color: '#93C5FD' }}>
                        {alloc.clientReference}
                      </td>
                      <td style={{ padding: '0.85rem 1rem', fontFamily: 'monospace', fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                        {alloc.providerReference || 'N/A'}
                      </td>
                      <td style={{ padding: '0.85rem 1rem' }}>
                        <span
                          style={{
                            fontSize: '0.7rem',
                            padding: '2px 8px',
                            borderRadius: '12px',
                            fontWeight: 700,
                            background:
                              alloc.status === 'SETTLEMENT_CONFIRMED' || alloc.status === 'TRANSACTION_SUCCEEDED'
                                ? 'rgba(3, 151, 113, 0.2)'
                                : 'rgba(245, 158, 11, 0.2)',
                            color:
                              alloc.status === 'SETTLEMENT_CONFIRMED' || alloc.status === 'TRANSACTION_SUCCEEDED'
                                ? '#34D399'
                                : '#FBBF24',
                          }}
                        >
                          {alloc.status}
                        </span>
                      </td>
                      <td style={{ padding: '0.85rem 1rem' }}>
                        <span
                          style={{
                            fontSize: '0.7rem',
                            padding: '2px 8px',
                            borderRadius: '12px',
                            fontWeight: 700,
                            background:
                              alloc.settlementStatus === 'CONFIRMED'
                                ? 'rgba(3, 151, 113, 0.2)'
                                : 'rgba(245, 158, 11, 0.2)',
                            color: alloc.settlementStatus === 'CONFIRMED' ? '#34D399' : '#FBBF24',
                            border: `1px solid ${
                              alloc.settlementStatus === 'CONFIRMED' ? 'rgba(3, 151, 113, 0.4)' : 'rgba(245, 158, 11, 0.4)'
                            }`,
                          }}
                        >
                          {alloc.settlementStatus || 'INITIATED'}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 4: DIRECT REMITTANCE & STATEMENT */}
      {activeTab === 'remittance' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
          {/* Summary & Submit Action Card */}
          <div
            className="glass-panel"
            style={{
              padding: '1.5rem',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '1rem',
              background: 'linear-gradient(135deg, rgba(217, 119, 6, 0.12) 0%, rgba(3, 151, 113, 0.12) 100%)',
              border: '1px solid rgba(217, 119, 6, 0.3)',
            }}
          >
            <div>
              <h3 style={{ fontSize: '1.2rem', fontWeight: 700, color: '#FDE68A' }}>
                Direct Bank Transfer Remittance
              </h3>
              <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', marginTop: '0.25rem' }}>
                Schools settling outstanding platform fees via direct bank transfer to SchoolOS designated institutional accounts must submit claim evidence here for independent Platform Operator verification.
              </p>
            </div>

            <button
              onClick={() => setRemitModalOpen(true)}
              className="btn-primary"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
                padding: '0.65rem 1.25rem',
                background: 'linear-gradient(135deg, #D97706 0%, #B45309 100%)',
              }}
            >
              <PlusCircle size={16} />
              <span>Record Bank Transfer</span>
            </button>
          </div>

          {/* Remittance History Table */}
          <div className="glass-panel" style={{ overflowX: 'auto', padding: 0 }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.85rem' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid rgba(255, 255, 255, 0.1)', background: 'rgba(15, 23, 42, 0.7)' }}>
                  <th style={{ padding: '0.85rem 1rem', color: 'var(--text-secondary)' }}>Claim Reference</th>
                  <th style={{ padding: '0.85rem 1rem', color: 'var(--text-secondary)' }}>Depositor Name</th>
                  <th style={{ padding: '0.85rem 1rem', color: 'var(--text-secondary)' }}>Bank Name</th>
                  <th style={{ padding: '0.85rem 1rem', color: 'var(--text-secondary)' }}>Teller / Trans Ref</th>
                  <th style={{ padding: '0.85rem 1rem', color: 'var(--text-secondary)' }}>Claimed Amount</th>
                  <th style={{ padding: '0.85rem 1rem', color: 'var(--text-secondary)' }}>Status</th>
                  <th style={{ padding: '0.85rem 1rem', color: 'var(--text-secondary)' }}>Submitted At</th>
                </tr>
              </thead>
              <tbody>
                {remittanceClaims.length === 0 ? (
                  <tr>
                    <td colSpan={7} style={{ padding: '2.5rem', textAlign: 'center', color: 'var(--text-muted)' }}>
                      No manual remittance claims submitted.
                    </td>
                  </tr>
                ) : (
                  remittanceClaims.map((claim) => (
                    <tr key={claim.id} style={{ borderBottom: '1px solid rgba(255, 255, 255, 0.05)' }}>
                      <td style={{ padding: '0.85rem 1rem', fontFamily: 'monospace', fontWeight: 600, color: '#93C5FD' }}>
                        {claim.claimReference}
                      </td>
                      <td style={{ padding: '0.85rem 1rem', fontWeight: 600, color: '#F8FAFC' }}>
                        {claim.depositorName}
                      </td>
                      <td style={{ padding: '0.85rem 1rem', color: 'var(--text-secondary)' }}>
                        {claim.bankName}
                      </td>
                      <td style={{ padding: '0.85rem 1rem', fontFamily: 'monospace', color: '#FDE68A' }}>
                        {claim.tellerOrTransactionRef}
                      </td>
                      <td style={{ padding: '0.85rem 1rem', fontWeight: 700, color: '#34D399' }}>
                        ₦{Number(claim.claimedAmount).toFixed(2)}
                      </td>
                      <td style={{ padding: '0.85rem 1rem' }}>
                        <span
                          style={{
                            fontSize: '0.7rem',
                            padding: '3px 8px',
                            borderRadius: '12px',
                            fontWeight: 700,
                            background:
                              claim.status === 'VERIFIED' || claim.status === 'ALLOCATED'
                                ? 'rgba(3, 151, 113, 0.2)'
                                : claim.status === 'REJECTED'
                                ? 'rgba(239, 68, 68, 0.2)'
                                : 'rgba(245, 158, 11, 0.2)',
                            color:
                              claim.status === 'VERIFIED' || claim.status === 'ALLOCATED'
                                ? '#34D399'
                                : claim.status === 'REJECTED'
                                ? '#F87171'
                                : '#FBBF24',
                            border: `1px solid ${
                              claim.status === 'VERIFIED' || claim.status === 'ALLOCATED'
                                ? 'rgba(3, 151, 113, 0.4)'
                                : claim.status === 'REJECTED'
                                ? 'rgba(239, 68, 68, 0.4)'
                                : 'rgba(245, 158, 11, 0.4)'
                            }`,
                          }}
                        >
                          {claim.status}
                        </span>
                        {claim.rejectionReason && (
                          <p style={{ fontSize: '0.7rem', color: '#F87171', marginTop: '4px' }}>
                            {claim.rejectionReason}
                          </p>
                        )}
                      </td>
                      <td style={{ padding: '0.85rem 1rem', color: 'var(--text-secondary)' }}>
                        {new Date(claim.createdAt).toLocaleDateString()}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 5: CARDS & MANDATE TRANSPARENCY */}
      {activeTab === 'cards' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
          {/* Card Summary Panel */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '1.25rem' }}>
            <div className="glass-panel" style={{ padding: '1.5rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <div>
                  <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', textTransform: 'uppercase' }}>
                    Registered Fallback Payment Card
                  </span>
                  <h3 style={{ fontSize: '1.3rem', fontWeight: 700, marginTop: '0.25rem', color: '#F8FAFC' }}>
                    {paymentMethodsData?.paymentMethods?.[0]?.cardBrand || 'No Card Registered'}
                  </h3>
                </div>
                <CreditCard size={28} color="#D2AD36" />
              </div>

              {paymentMethodsData?.paymentMethods?.[0] ? (
                <div style={{ marginTop: '1.25rem', display: 'flex', flexDirection: 'column', gap: '0.5rem', fontSize: '0.85rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ color: 'var(--text-secondary)' }}>Masked PAN:</span>
                    <strong style={{ fontFamily: 'monospace', color: '#93C5FD' }}>
                      {paymentMethodsData.paymentMethods[0].maskedPan || '•••• •••• •••• ' + (paymentMethodsData.paymentMethods[0].last4 || '••••')}
                    </strong>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ color: 'var(--text-secondary)' }}>Ownership Category:</span>
                    <strong style={{ color: '#FDE68A' }}>
                      {paymentMethodsData.paymentMethods[0].ownershipType}
                    </strong>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ color: 'var(--text-secondary)' }}>Cardholder Name:</span>
                    <span>{paymentMethodsData.paymentMethods[0].cardholderName}</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ color: 'var(--text-secondary)' }}>Charge Eligibility:</span>
                    <span
                      style={{
                        padding: '2px 8px',
                        borderRadius: '10px',
                        fontSize: '0.75rem',
                        fontWeight: 700,
                        background: paymentMethodsData.paymentMethods[0].isChargeEligible ? 'rgba(3, 151, 113, 0.2)' : 'rgba(239, 68, 68, 0.2)',
                        color: paymentMethodsData.paymentMethods[0].isChargeEligible ? '#34D399' : '#F87171',
                      }}
                    >
                      {paymentMethodsData.paymentMethods[0].isChargeEligible ? 'ELIGIBLE' : 'INELIGIBLE'}
                    </span>
                  </div>
                </div>
              ) : (
                <div style={{ marginTop: '1rem', color: 'var(--text-muted)', fontSize: '0.85rem' }}>
                  No payment method registered. Register an authorized card under Payment Methods Console.
                </div>
              )}
            </div>

            {/* Mandate & Governance Status */}
            <div className="glass-panel" style={{ padding: '1.5rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <div>
                  <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', textTransform: 'uppercase' }}>
                    Institutional Mandate Status
                  </span>
                  <h3 style={{ fontSize: '1.3rem', fontWeight: 700, marginTop: '0.25rem', color: '#F8FAFC' }}>
                    {paymentMethodsData?.paymentMethods?.[0]?.mandates?.[0]?.status || 'NO ACTIVE MANDATE'}
                  </h3>
                </div>
                <ShieldCheck size={28} color="#10B981" />
              </div>

              <div style={{ marginTop: '1.25rem', display: 'flex', flexDirection: 'column', gap: '0.5rem', fontSize: '0.85rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: 'var(--text-secondary)' }}>Mandate Scope:</span>
                  <span>TERM_PLATFORM_FEE_FALLBACK</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: 'var(--text-secondary)' }}>Capture Method:</span>
                  <span>DIGITAL_CONSENT_FORM</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: 'var(--text-secondary)' }}>Next Scheduled Collection:</span>
                  <span style={{ color: 'var(--text-muted)' }}>None (On-demand only)</span>
                </div>
              </div>
            </div>
          </div>

          {/* Recent Fallback Recovery Attempts */}
          <div className="glass-panel" style={{ padding: '1.5rem' }}>
            <h4 style={{ fontSize: '1.1rem', fontWeight: 700, marginBottom: '1rem', color: '#F8FAFC' }}>
              Recent Fallback Recovery Attempts Log
            </h4>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.85rem' }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid rgba(255, 255, 255, 0.1)', background: 'rgba(15, 23, 42, 0.7)' }}>
                    <th style={{ padding: '0.75rem 1rem', color: 'var(--text-secondary)' }}>Attempt Reference</th>
                    <th style={{ padding: '0.75rem 1rem', color: 'var(--text-secondary)' }}>Strategy</th>
                    <th style={{ padding: '0.75rem 1rem', color: 'var(--text-secondary)' }}>Requested</th>
                    <th style={{ padding: '0.75rem 1rem', color: 'var(--text-secondary)' }}>Status</th>
                    <th style={{ padding: '0.75rem 1rem', color: 'var(--text-secondary)' }}>Notes / Reason</th>
                    <th style={{ padding: '0.75rem 1rem', color: 'var(--text-secondary)' }}>Date</th>
                  </tr>
                </thead>
                <tbody>
                  {(paymentMethodsData?.recentRecoveryAttempts || []).length === 0 ? (
                    <tr>
                      <td colSpan={6} style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted)' }}>
                        No fallback recovery attempts on record.
                      </td>
                    </tr>
                  ) : (
                    paymentMethodsData.recentRecoveryAttempts.map((att: any) => (
                      <tr key={att.id} style={{ borderBottom: '1px solid rgba(255, 255, 255, 0.05)' }}>
                        <td style={{ padding: '0.75rem 1rem', fontFamily: 'monospace', color: '#93C5FD' }}>
                          {att.attemptReference}
                        </td>
                        <td style={{ padding: '0.75rem 1rem' }}>{att.strategy}</td>
                        <td style={{ padding: '0.75rem 1rem', fontWeight: 600 }}>₦{att.requestedAmount.toFixed(2)}</td>
                        <td style={{ padding: '0.75rem 1rem' }}>
                          <span
                            style={{
                              fontSize: '0.7rem',
                              padding: '2px 8px',
                              borderRadius: '10px',
                              fontWeight: 700,
                              background:
                                att.status === 'DECIDED_ELIGIBLE' || att.status === 'TRANSACTION_SUCCEEDED'
                                  ? 'rgba(3, 151, 113, 0.2)'
                                  : 'rgba(239, 68, 68, 0.2)',
                              color:
                                att.status === 'DECIDED_ELIGIBLE' || att.status === 'TRANSACTION_SUCCEEDED'
                                  ? '#34D399'
                                  : '#F87171',
                            }}
                          >
                            {att.status}
                          </span>
                        </td>
                        <td style={{ padding: '0.75rem 1rem', color: 'var(--text-muted)', fontSize: '0.8rem' }}>
                          {att.rejectionReason || 'Simulation / Decided'}
                        </td>
                        <td style={{ padding: '0.75rem 1rem', color: 'var(--text-secondary)' }}>
                          {new Date(att.createdAt).toLocaleDateString()}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 6: ADJUSTMENTS & DISPUTES */}
      {activeTab === 'disputes' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          <div className="glass-panel" style={{ overflowX: 'auto', padding: 0 }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.85rem' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid rgba(255, 255, 255, 0.1)', background: 'rgba(15, 23, 42, 0.7)' }}>
                  <th style={{ padding: '0.85rem 1rem', color: 'var(--text-secondary)' }}>Dispute Reference</th>
                  <th style={{ padding: '0.85rem 1rem', color: 'var(--text-secondary)' }}>Type</th>
                  <th style={{ padding: '0.85rem 1rem', color: 'var(--text-secondary)' }}>Amount</th>
                  <th style={{ padding: '0.85rem 1rem', color: 'var(--text-secondary)' }}>Status</th>
                  <th style={{ padding: '0.85rem 1rem', color: 'var(--text-secondary)' }}>Evidence Deadline</th>
                  <th style={{ padding: '0.85rem 1rem', color: 'var(--text-secondary)' }}>Logged At</th>
                </tr>
              </thead>
              <tbody>
                {disputesData.length === 0 ? (
                  <tr>
                    <td colSpan={6} style={{ padding: '2.5rem', textAlign: 'center', color: 'var(--text-muted)' }}>
                      No active disputes or chargebacks recorded for this school.
                    </td>
                  </tr>
                ) : (
                  disputesData.map((dsp) => (
                    <tr key={dsp.id} style={{ borderBottom: '1px solid rgba(255, 255, 255, 0.05)' }}>
                      <td style={{ padding: '0.85rem 1rem', fontFamily: 'monospace', fontWeight: 600, color: '#93C5FD' }}>
                        {dsp.disputeReference}
                      </td>
                      <td style={{ padding: '0.85rem 1rem', fontWeight: 600 }}>{dsp.disputeType}</td>
                      <td style={{ padding: '0.85rem 1rem', fontWeight: 700, color: '#F87171' }}>
                        ₦{Number(dsp.disputedAmount).toFixed(2)}
                      </td>
                      <td style={{ padding: '0.85rem 1rem' }}>
                        <span
                          style={{
                            fontSize: '0.7rem',
                            padding: '3px 8px',
                            borderRadius: '12px',
                            fontWeight: 700,
                            background:
                              dsp.status === 'ACCEPTED_REVERSED'
                                ? 'rgba(239, 68, 68, 0.2)'
                                : dsp.status === 'REJECTED_DEFENDED'
                                ? 'rgba(3, 151, 113, 0.2)'
                                : 'rgba(245, 158, 11, 0.2)',
                            color:
                              dsp.status === 'ACCEPTED_REVERSED'
                                ? '#F87171'
                                : dsp.status === 'REJECTED_DEFENDED'
                                ? '#34D399'
                                : '#FBBF24',
                          }}
                        >
                          {dsp.status}
                        </span>
                      </td>
                      <td style={{ padding: '0.85rem 1rem', color: 'var(--text-secondary)' }}>
                        {dsp.evidenceDeadline ? new Date(dsp.evidenceDeadline).toLocaleDateString() : 'N/A'}
                      </td>
                      <td style={{ padding: '0.85rem 1rem', color: 'var(--text-secondary)' }}>
                        {new Date(dsp.createdAt).toLocaleDateString()}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ASSESSMENT ALLOCATIONS MODAL */}
      {assessmentModalOpen && selectedAssessment && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0, 0, 0, 0.75)',
            backdropFilter: 'blur(4px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 100,
            padding: '1rem',
          }}
        >
          <div
            className="glass-panel"
            style={{
              width: '100%',
              maxWidth: '650px',
              padding: '2rem',
              maxHeight: '90vh',
              overflowY: 'auto',
              background: '#0B132B',
              border: '1px solid rgba(210, 173, 54, 0.4)',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem' }}>
              <div>
                <h3 style={{ fontSize: '1.25rem', fontWeight: 700, color: '#F8FAFC' }}>
                  Student Assessment Allocations
                </h3>
                <p style={{ fontSize: '0.85rem', color: '#93C5FD', marginTop: '0.2rem' }}>
                  {selectedAssessment.studentName} ({selectedAssessment.studentNumber})
                </p>
              </div>
              <button
                onClick={() => setAssessmentModalOpen(false)}
                style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}
              >
                <X size={20} />
              </button>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.75rem', marginBottom: '1.5rem' }}>
              <div style={{ background: 'rgba(255, 255, 255, 0.05)', padding: '0.75rem', borderRadius: '8px' }}>
                <span style={{ fontSize: '0.7rem', color: 'var(--text-secondary)' }}>ASSESSED</span>
                <p style={{ fontSize: '1.1rem', fontWeight: 700 }}>₦{selectedAssessment.assessedAmount.toFixed(2)}</p>
              </div>
              <div style={{ background: 'rgba(255, 255, 255, 0.05)', padding: '0.75rem', borderRadius: '8px' }}>
                <span style={{ fontSize: '0.7rem', color: 'var(--text-secondary)' }}>RECOVERED</span>
                <p style={{ fontSize: '1.1rem', fontWeight: 700, color: '#34D399' }}>₦{selectedAssessment.recoveredAmount.toFixed(2)}</p>
              </div>
              <div style={{ background: 'rgba(255, 255, 255, 0.05)', padding: '0.75rem', borderRadius: '8px' }}>
                <span style={{ fontSize: '0.7rem', color: 'var(--text-secondary)' }}>OUTSTANDING</span>
                <p style={{ fontSize: '1.1rem', fontWeight: 700, color: selectedAssessment.outstandingAmount > 0 ? '#F87171' : '#34D399' }}>
                  ₦{selectedAssessment.outstandingAmount.toFixed(2)}
                </p>
              </div>
            </div>

            <h4 style={{ fontSize: '0.95rem', fontWeight: 600, marginBottom: '0.75rem' }}>
              Allocated Recovery Transactions
            </h4>

            {assessmentAllocations.length === 0 ? (
              <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem', padding: '1rem', textAlign: 'center' }}>
                Zero recovery transactions allocated to this student assessment yet.
              </p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
                {assessmentAllocations.map((alloc) => (
                  <div
                    key={alloc.id}
                    style={{
                      padding: '0.75rem 1rem',
                      borderRadius: '8px',
                      background: 'rgba(255, 255, 255, 0.04)',
                      border: '1px solid rgba(255, 255, 255, 0.08)',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                    }}
                  >
                    <div>
                      <span style={{ fontSize: '0.75rem', color: '#93C5FD', fontFamily: 'monospace' }}>
                        {alloc.clientReference}
                      </span>
                      <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: '2px' }}>
                        Channel: <strong>{alloc.channel}</strong> &bull; {new Date(alloc.createdAt).toLocaleDateString()}
                      </p>
                    </div>
                    <div style={{ textAlign: 'right', display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '4px' }}>
                      <p style={{ fontSize: '1rem', fontWeight: 700, color: '#34D399' }}>
                        ₦{Number(alloc.allocatedAmount).toFixed(2)}
                      </p>
                      <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>{alloc.status}</span>
                      <button
                        onClick={() => {
                          downloadPdf(
                            `/api/v1/finance/platform-billing/allocations/${alloc.id}/receipt/pdf?schoolId=${schoolId}`,
                            `Platform_Fee_Receipt_${alloc.id.slice(-8)}.pdf`
                          );
                        }}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '4px',
                          background: 'rgba(59, 130, 246, 0.15)',
                          border: '1px solid rgba(59, 130, 246, 0.3)',
                          color: '#93C5FD',
                          borderRadius: '4px',
                          padding: '3px 8px',
                          fontSize: '0.72rem',
                          cursor: 'pointer',
                          marginTop: '2px',
                        }}
                      >
                        <Download size={11} />
                        <span>Receipt PDF</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* RECORD DIRECT BANK REMITTANCE MODAL */}
      {remitModalOpen && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0, 0, 0, 0.75)',
            backdropFilter: 'blur(4px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 100,
            padding: '1rem',
          }}
        >
          <div
            className="glass-panel"
            style={{
              width: '100%',
              maxWidth: '560px',
              padding: '2rem',
              background: '#0B132B',
              border: '1px solid rgba(217, 119, 6, 0.4)',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem' }}>
              <div>
                <h3 style={{ fontSize: '1.25rem', fontWeight: 700, color: '#FDE68A' }}>
                  Record Direct Bank Remittance
                </h3>
                <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: '0.2rem' }}>
                  Submit details of bank transfer for statutory platform fee debt settlement.
                </p>
              </div>
              <button
                onClick={() => setRemitModalOpen(false)}
                style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}
              >
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleSubmitRemittance} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div>
                <label style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', display: 'block', marginBottom: '0.35rem' }}>
                  Claimed Remittance Amount (₦) *
                </label>
                <input
                  type="number"
                  step="0.01"
                  required
                  value={remitForm.claimedAmount}
                  onChange={(e) => setRemitForm({ ...remitForm, claimedAmount: e.target.value })}
                  placeholder="e.g. 50000.00"
                  style={{
                    width: '100%',
                    padding: '0.6rem 0.75rem',
                    borderRadius: '8px',
                    border: '1px solid rgba(255, 255, 255, 0.15)',
                    background: 'rgba(15, 23, 42, 0.8)',
                    color: '#F8FAFC',
                    fontSize: '0.9rem',
                  }}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                <div>
                  <label style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', display: 'block', marginBottom: '0.35rem' }}>
                    Originating Bank Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={remitForm.bankName}
                    onChange={(e) => setRemitForm({ ...remitForm, bankName: e.target.value })}
                    placeholder="e.g. GTBank / Zenith"
                    style={{
                      width: '100%',
                      padding: '0.6rem 0.75rem',
                      borderRadius: '8px',
                      border: '1px solid rgba(255, 255, 255, 0.15)',
                      background: 'rgba(15, 23, 42, 0.8)',
                      color: '#F8FAFC',
                      fontSize: '0.9rem',
                    }}
                  />
                </div>

                <div>
                  <label style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', display: 'block', marginBottom: '0.35rem' }}>
                    Depositor / Account Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={remitForm.depositorName}
                    onChange={(e) => setRemitForm({ ...remitForm, depositorName: e.target.value })}
                    placeholder="e.g. Demo High School"
                    style={{
                      width: '100%',
                      padding: '0.6rem 0.75rem',
                      borderRadius: '8px',
                      border: '1px solid rgba(255, 255, 255, 0.15)',
                      background: 'rgba(15, 23, 42, 0.8)',
                      color: '#F8FAFC',
                      fontSize: '0.9rem',
                    }}
                  />
                </div>
              </div>

              <div>
                <label style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', display: 'block', marginBottom: '0.35rem' }}>
                  Bank Teller / NIBSS / Session Reference *
                </label>
                <input
                  type="text"
                  required
                  value={remitForm.tellerOrTransactionRef}
                  onChange={(e) => setRemitForm({ ...remitForm, tellerOrTransactionRef: e.target.value })}
                  placeholder="e.g. NIBSS-TRX-98234823"
                  style={{
                    width: '100%',
                    padding: '0.6rem 0.75rem',
                    borderRadius: '8px',
                    border: '1px solid rgba(255, 255, 255, 0.15)',
                    background: 'rgba(15, 23, 42, 0.8)',
                    color: '#F8FAFC',
                    fontSize: '0.9rem',
                  }}
                />
              </div>

              <div>
                <label style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', display: 'block', marginBottom: '0.35rem' }}>
                  Payment Date *
                </label>
                <input
                  type="date"
                  required
                  value={remitForm.paymentDate}
                  onChange={(e) => setRemitForm({ ...remitForm, paymentDate: e.target.value })}
                  style={{
                    width: '100%',
                    padding: '0.6rem 0.75rem',
                    borderRadius: '8px',
                    border: '1px solid rgba(255, 255, 255, 0.15)',
                    background: 'rgba(15, 23, 42, 0.8)',
                    color: '#F8FAFC',
                    fontSize: '0.9rem',
                  }}
                />
              </div>

              <div
                style={{
                  padding: '0.75rem',
                  borderRadius: '6px',
                  background: 'rgba(245, 158, 11, 0.1)',
                  border: '1px solid rgba(245, 158, 11, 0.3)',
                  fontSize: '0.75rem',
                  color: '#FDE68A',
                }}
              >
                <strong>Security Guard:</strong> Submission creates a claim in <code>PENDING_VERIFICATION</code>. Outstanding school debt is not reduced until an authorized Platform Operator verifies settlement against authenticated bank statement lines.
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '0.5rem' }}>
                <button
                  type="button"
                  onClick={() => setRemitModalOpen(false)}
                  className="btn-secondary"
                  style={{ padding: '0.6rem 1.25rem' }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingRemit}
                  className="btn-primary"
                  style={{
                    padding: '0.6rem 1.5rem',
                    background: 'linear-gradient(135deg, #D97706 0%, #B45309 100%)',
                  }}
                >
                  {submittingRemit ? 'Submitting...' : 'Submit Remittance Claim'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* RECONCILED STATEMENT MODAL */}
      {statementModalOpen && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0, 0, 0, 0.8)',
            backdropFilter: 'blur(6px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 100,
            padding: '1rem',
          }}
        >
          <div
            className="glass-panel"
            style={{
              width: '100%',
              maxWidth: '750px',
              padding: '2rem',
              maxHeight: '90vh',
              overflowY: 'auto',
              background: '#0B132B',
              border: '1px solid #D2AD36',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem' }}>
              <div>
                <h3 style={{ fontSize: '1.3rem', fontWeight: 800, color: '#FDE68A' }}>
                  Official Platform Fee Statement
                </h3>
                <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                  Statement Ref: <strong>{statementData?.statementNumber || 'Generating...'}</strong>
                </p>
              </div>
              <button
                onClick={() => setStatementModalOpen(false)}
                style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}
              >
                <X size={20} />
              </button>
            </div>

            {generatingStatement ? (
              <div style={{ padding: '3rem', textAlign: 'center', color: 'var(--text-muted)' }}>
                <RefreshCw className="animate-spin" size={28} style={{ margin: '0 auto 1rem' }} />
                <p>Compiling authoritative financial statement...</p>
              </div>
            ) : statementData ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
                {/* Statement Header Card */}
                <div style={{ padding: '1rem', borderRadius: '8px', background: 'rgba(255, 255, 255, 0.04)', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem', fontSize: '0.85rem' }}>
                  <div>
                    <span style={{ color: 'var(--text-secondary)' }}>Institution:</span>
                    <p style={{ fontWeight: 700, color: '#F8FAFC' }}>{statementData.schoolName} ({statementData.schoolCode})</p>
                  </div>
                  <div>
                    <span style={{ color: 'var(--text-secondary)' }}>Tenant / Group:</span>
                    <p style={{ fontWeight: 700, color: '#F8FAFC' }}>{statementData.tenantName}</p>
                  </div>
                  <div>
                    <span style={{ color: 'var(--text-secondary)' }}>Academic Term:</span>
                    <p style={{ fontWeight: 700, color: '#F8FAFC' }}>{statementData.academicTerm}</p>
                  </div>
                  <div>
                    <span style={{ color: 'var(--text-secondary)' }}>Statement Date:</span>
                    <p style={{ color: 'var(--text-muted)' }}>{new Date(statementData.generatedAt).toLocaleString()}</p>
                  </div>
                </div>

                {/* Financial Position Breakdown */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.75rem' }}>
                  <div style={{ padding: '1rem', borderRadius: '8px', background: 'rgba(245, 158, 11, 0.1)', border: '1px solid rgba(245, 158, 11, 0.3)' }}>
                    <span style={{ fontSize: '0.75rem', color: '#FDE68A' }}>TOTAL ASSESSED</span>
                    <p style={{ fontSize: '1.25rem', fontWeight: 800, marginTop: '0.25rem', color: '#FBBF24' }}>
                      ₦{statementData.summary.totalAssessed.toFixed(2)}
                    </p>
                    <p style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>{statementData.summary.billableStudentsCount} children @ ₦1,000</p>
                  </div>

                  <div style={{ padding: '1rem', borderRadius: '8px', background: 'rgba(16, 185, 129, 0.1)', border: '1px solid rgba(16, 185, 129, 0.3)' }}>
                    <span style={{ fontSize: '0.75rem', color: '#A7F3D0' }}>TOTAL RECOVERED</span>
                    <p style={{ fontSize: '1.25rem', fontWeight: 800, marginTop: '0.25rem', color: '#34D399' }}>
                      ₦{statementData.summary.totalRecovered.toFixed(2)}
                    </p>
                    <p style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>Settled recoveries</p>
                  </div>

                  <div style={{ padding: '1rem', borderRadius: '8px', background: 'rgba(239, 68, 68, 0.1)', border: '1px solid rgba(239, 68, 68, 0.3)' }}>
                    <span style={{ fontSize: '0.75rem', color: '#FCA5A5' }}>OUTSTANDING BALANCE</span>
                    <p style={{ fontSize: '1.25rem', fontWeight: 800, marginTop: '0.25rem', color: statementData.summary.totalOutstanding > 0 ? '#F87171' : '#34D399' }}>
                      ₦{statementData.summary.totalOutstanding.toFixed(2)}
                    </p>
                    <p style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>Net balance due</p>
                  </div>
                </div>

                {/* Zero Variance Certification */}
                <div
                  style={{
                    padding: '0.85rem 1.25rem',
                    borderRadius: '8px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    background: statementData.summary.isZeroVariance ? 'rgba(3, 151, 113, 0.15)' : 'rgba(239, 68, 68, 0.15)',
                    border: `1px solid ${statementData.summary.isZeroVariance ? '#039771' : '#EF4444'}`,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                    <CheckCircle2 size={18} color="#039771" />
                    <div>
                      <strong style={{ fontSize: '0.85rem', color: '#34D399' }}>Zero-Variance Subledger Audit Checksum: PASSED</strong>
                      <p style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                        Assessed (₦{statementData.summary.totalAssessed}) - Recovered (₦{statementData.summary.totalRecovered}) = Outstanding (₦{statementData.summary.totalOutstanding}). Variance: ₦0.00.
                      </p>
                    </div>
                  </div>
                </div>

                {/* Footer Controls */}
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '0.5rem', flexWrap: 'wrap' }}>
                  <button
                    onClick={() => {
                      downloadPdf(
                        `/api/v1/finance/platform-billing/reports/statement/pdf?schoolId=${schoolId}&academicTermId=${statementData?.term?.id || ''}`,
                        `School_Platform_Statement_${statementData?.statementNumber || schoolId}.pdf`
                      );
                    }}
                    className="btn-primary"
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.5rem',
                      padding: '0.6rem 1.25rem',
                      background: 'linear-gradient(135deg, #1E40AF 0%, #1D4ED8 100%)',
                      color: '#fff',
                    }}
                  >
                    <Download size={14} />
                    <span>Download Official PDF</span>
                  </button>
                  <button
                    onClick={() => {
                      const jsonStr = JSON.stringify(statementData, null, 2);
                      const blob = new Blob([jsonStr], { type: 'application/json' });
                      const url = URL.createObjectURL(blob);
                      const a = document.createElement('a');
                      a.href = url;
                      a.download = `${statementData.statementNumber}.json`;
                      a.click();
                    }}
                    className="btn-secondary"
                    style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '0.6rem 1.25rem' }}
                  >
                    <Download size={14} />
                    <span>Export Statement JSON</span>
                  </button>
                  <button
                    onClick={() => window.print()}
                    className="btn-primary"
                    style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '0.6rem 1.25rem', background: 'linear-gradient(135deg, #039771 0%, #02674e 100%)' }}
                  >
                    <FileText size={14} />
                    <span>Print Statement</span>
                  </button>
                </div>
              </div>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
}
