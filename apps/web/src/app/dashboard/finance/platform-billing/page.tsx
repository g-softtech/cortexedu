'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/context/auth-context';
import { apiFetch } from '@/lib/api-client';
import { resolveExplicitSchoolId } from '@/lib/workspace-mode';
import {
  buildSuspenseResolutionRequest,
  buildManualRemittanceActionRequest,
  buildDisputeResolutionRequest,
} from '@/lib/platform-billing-actions';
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
  Shield,
  Eye,
  Activity,
  Globe,
} from 'lucide-react';

export default function PlatformBillingPortalPage() {
  const router = useRouter();
  const { user, activeWorkspace, workspaces, isLoading: authLoading } = useAuth();

  const isPlatformAdmin = useMemo(() => {
    return user?.platformRole === 'SUPER_ADMIN' || user?.platformRole === 'PLATFORM_OPERATOR';
  }, [user]);

  const schoolId = resolveExplicitSchoolId(user, activeWorkspace, workspaces) || '';

  const [activeTab, setActiveTab] = useState<
    'overview' | 'schools' | 'subledger' | 'suspense' | 'disputes' | 'remittance' | 'sweeper'
  >('overview');

  const [loading, setLoading] = useState(true);
  const [platformOverview, setPlatformOverview] = useState<any>(null);
  const [schoolsDirectory, setSchoolsDirectory] = useState<any[]>([]);
  const [schoolsTotal, setSchoolsTotal] = useState(0);
  const [schoolsSearch, setSchoolsSearch] = useState('');
  const [schoolsStatusFilter, setSchoolsStatusFilter] = useState('ALL');

  // Selected school inspection modal
  const [inspectedSchool, setInspectedSchool] = useState<any | null>(null);
  const [schoolLiability, setSchoolLiability] = useState<any | null>(null);
  const [inspectModalOpen, setInspectModalOpen] = useState(false);

  // Allocations & recoveries
  const [allocationsData, setAllocationsData] = useState<any[]>([]);
  const [selectedChannelFilter, setSelectedChannelFilter] = useState('ALL');

  // Suspense, disputes, remittances, exceptions
  const [suspenseData, setSuspenseData] = useState<any[]>([]);
  const [suspenseSummary, setSuspenseSummary] = useState<any>(null);
  const [disputesData, setDisputesData] = useState<any[]>([]);
  const [remittanceClaims, setRemittanceClaims] = useState<any[]>([]);
  const [exceptionsData, setExceptionsData] = useState<any[]>([]);
  const [reconciliationSummary, setReconciliationSummary] = useState<any>(null);

  // Modals & Action States
  const [actionMessage, setActionMessage] = useState<{ text: string; type: 'success' | 'error' } | null>(null);
  const [runningSweeper, setRunningSweeper] = useState(false);

  // Suspense Resolution Modal
  const [selectedSuspense, setSelectedSuspense] = useState<any | null>(null);
  const [suspenseResolutionModalOpen, setSuspenseResolutionModalOpen] = useState(false);
  const [suspenseActionType, setSuspenseActionType] = useState<'refund' | 'reallocate' | 'credit'>('refund');
  const [suspenseAmount, setSuspenseAmount] = useState('');
  const [suspenseNotes, setSuspenseNotes] = useState('');
  const [suspensePayerRef, setSuspensePayerRef] = useState('');
  const [suspenseTargetAssessmentId, setSuspenseTargetAssessmentId] = useState('');
  const [suspenseClientRef, setSuspenseClientRef] = useState('');
  const [suspenseCreditRef, setSuspenseCreditRef] = useState('');
  const [suspenseModalError, setSuspenseModalError] = useState<string | null>(null);

  // Dispute Resolution Modal
  const [selectedDispute, setSelectedDispute] = useState<any | null>(null);
  const [disputeModalOpen, setDisputeModalOpen] = useState(false);
  const [disputeDecision, setDisputeDecision] = useState<'ACCEPT_LIABILITY_RESTORED' | 'REJECT_MAINTAIN_RECOVERY'>('ACCEPT_LIABILITY_RESTORED');
  const [disputeNotes, setDisputeNotes] = useState('');
  const [disputeModalError, setDisputeModalError] = useState<string | null>(null);

  // Remittance Verification Modal
  const [selectedRemittance, setSelectedRemittance] = useState<any | null>(null);
  const [remittanceVerifyModalOpen, setRemittanceVerifyModalOpen] = useState(false);
  const [remittanceVerificationEvidence, setRemittanceVerificationEvidence] = useState('');
  const [remittanceTargetAssessmentId, setRemittanceTargetAssessmentId] = useState('');
  const [remittanceVerifyNotes, setRemittanceVerifyNotes] = useState('');
  const [remitRejectReason, setRemitRejectReason] = useState('');
  const [remittanceModalError, setRemittanceModalError] = useState<string | null>(null);
  const [academicYears, setAcademicYears] = useState<any[]>([]);
  const [selectedAcademicYearId, setSelectedAcademicYearId] = useState<string>('');
  const [selectedAcademicTermId, setSelectedAcademicTermId] = useState<string>('');

  useEffect(() => {
    if (!isPlatformAdmin) return;
    apiFetch<any>('/api/v1/academics/years')
      .then((res) => {
        const years = res?.data || res || [];
        if (Array.isArray(years)) {
          setAcademicYears(years);
        }
      })
      .catch(() => {
        // Keep All-Time available even if academic years cannot be loaded
      });
  }, [isPlatformAdmin]);

  const fetchPlatformData = useCallback(() => {
    if (!isPlatformAdmin) return;
    setLoading(true);
    const termQuery = selectedAcademicTermId
      ? `academicTermId=${encodeURIComponent(selectedAcademicTermId)}`
      : selectedAcademicYearId
        ? `academicYearId=${encodeURIComponent(selectedAcademicYearId)}`
        : '';

    Promise.all([
      apiFetch<any>(`/api/v1/finance/platform-billing/platform/overview${termQuery ? `?${termQuery}` : ''}`),
      apiFetch<any>(`/api/v1/finance/platform-billing/platform/schools?searchQuery=${schoolsSearch}&status=${schoolsStatusFilter}&limit=100${termQuery ? `&${termQuery}` : ''}`),
      apiFetch<any>(`/api/v1/finance/platform-billing/platform/allocations?limit=100${schoolId ? `&schoolId=${encodeURIComponent(schoolId)}` : ''}${termQuery ? `&${termQuery}` : ''}`),
      apiFetch<any>(`/api/v1/finance/platform-billing/platform/suspense${schoolId ? `?schoolId=${encodeURIComponent(schoolId)}${termQuery ? `&${termQuery}` : ''}` : termQuery ? `?${termQuery}` : ''}`),
      apiFetch<any>(`/api/v1/finance/platform-billing/platform/suspense/summary${schoolId ? `?schoolId=${encodeURIComponent(schoolId)}` : ''}`),
      apiFetch<any>(`/api/v1/finance/platform-billing/platform/disputes${schoolId ? `?schoolId=${encodeURIComponent(schoolId)}${termQuery ? `&${termQuery}` : ''}` : termQuery ? `?${termQuery}` : ''}`),
      apiFetch<any>(`/api/v1/finance/platform-billing/platform/manual-remittance${schoolId ? `?schoolId=${encodeURIComponent(schoolId)}${termQuery ? `&${termQuery}` : ''}` : termQuery ? `?${termQuery}` : ''}`),
      apiFetch<any>(`/api/v1/finance/platform-billing/reconciliation/exceptions${schoolId ? `?schoolId=${encodeURIComponent(schoolId)}` : ''}`),
      apiFetch<any>(`/api/v1/finance/platform-billing/reconciliation/summary${schoolId ? `?schoolId=${encodeURIComponent(schoolId)}` : ''}`),
    ])
      .then(
        ([
          overview,
          schools,
          allocations,
          suspense,
          suspSummary,
          disputes,
          remittances,
          exceptions,
          reconSummary,
        ]) => {
          setPlatformOverview(overview?.data || overview);
          setSchoolsDirectory(schools?.data?.items || (schools as any)?.items || []);
          setSchoolsTotal(schools?.data?.total || (schools as any)?.total || 0);
          setAllocationsData(allocations?.data?.items || (allocations as any)?.items || []);
          setSuspenseData(suspense?.data?.entries || (suspense as any)?.entries || []);
          setSuspenseSummary(suspSummary?.data || suspSummary);
          setDisputesData(disputes?.data?.disputes || (disputes as any)?.disputes || []);
          setRemittanceClaims(remittances?.data?.claims || (remittances as any)?.claims || []);
          setExceptionsData(exceptions?.data?.exceptions || (exceptions as any)?.exceptions || []);
          setReconciliationSummary(reconSummary?.data || reconSummary);
        }
      )
      .catch((err) => {
        console.error('Failed to load platform owner data:', err);
      })
      .finally(() => {
        setLoading(false);
      });
  }, [isPlatformAdmin, schoolId, schoolsSearch, schoolsStatusFilter, selectedAcademicYearId, selectedAcademicTermId]);

  useEffect(() => {
    fetchPlatformData();
  }, [fetchPlatformData]);

  const handleInspectSchool = async (school: any) => {
    setInspectedSchool(school);
    setInspectModalOpen(true);
    try {
      const res = await apiFetch<any>(`/api/v1/finance/platform-billing/liability?schoolId=${school.schoolId}`);
      setSchoolLiability(res?.data || res);
    } catch (err) {
      console.error('Failed to inspect school liability:', err);
    }
  };

  const handleRunSweeper = async () => {
    setRunningSweeper(true);
    setActionMessage(null);
    try {
      const res = await apiFetch<any>('/api/v1/finance/platform-billing/sweeper/run', {
        method: 'POST',
        body: JSON.stringify({ lookbackHours: 48 }),
      });
      const data = res?.data || res;
      setActionMessage({
        text: `Sweeper executed successfully! Inspected ${data.inspectedAllocations || 0} allocations, flagged ${data.staleTransactionsFlagged || 0} stale, ${data.unresolvedAttemptsFlagged || 0} unresolved attempts. (Execution is strictly on demand; zero production cron active).`,
        type: 'success',
      });
      fetchPlatformData();
    } catch (err: any) {
      setActionMessage({ text: err.message || 'Sweeper execution failed', type: 'error' });
    } finally {
      setRunningSweeper(false);
    }
  };

  const handleResolveSuspense = async () => {
    if (!selectedSuspense) return;
    setSuspenseModalError(null);
    let requestSpec;
    try {
      requestSpec = buildSuspenseResolutionRequest({
        suspenseId: selectedSuspense.id,
        targetSchoolId: selectedSuspense.schoolId || schoolId,
        actionType: suspenseActionType,
        amountInput: suspenseAmount,
        maxAvailableAmount: Number(selectedSuspense.amount),
        refundReference: suspensePayerRef,
        targetAssessmentId: suspenseTargetAssessmentId,
        clientReference: suspenseClientRef,
        creditReference: suspenseCreditRef,
        reasonNotes: suspenseNotes,
      });
    } catch (validationErr: any) {
      setSuspenseModalError(validationErr.message || 'Please complete all required fields.');
      return;
    }

    try {
      await apiFetch<any>(requestSpec.url, {
        method: 'POST',
        body: JSON.stringify(requestSpec.body),
      });

      setActionMessage({
        text: `Suspense entry ${selectedSuspense.suspenseReference} resolved via ${suspenseActionType.toUpperCase()}!`,
        type: 'success',
      });
      setSuspenseResolutionModalOpen(false);
      setSelectedSuspense(null);
      setSuspenseModalError(null);
      fetchPlatformData();
    } catch (err: any) {
      const msg = err.message || 'Failed to resolve suspense entry';
      setSuspenseModalError(msg);
      setActionMessage({ text: msg, type: 'error' });
    }
  };

  const handleResolveDispute = async () => {
    if (!selectedDispute) return;
    setDisputeModalError(null);
    let requestSpec;
    try {
      requestSpec = buildDisputeResolutionRequest({
        disputeId: selectedDispute.id,
        targetSchoolId: selectedDispute.schoolId || schoolId,
        decision: disputeDecision,
        resolutionNotes: disputeNotes,
      });
    } catch (validationErr: any) {
      setDisputeModalError(validationErr.message || 'Please provide adjudication notes.');
      return;
    }

    try {
      await apiFetch<any>(requestSpec.url, {
        method: 'POST',
        body: JSON.stringify(requestSpec.body),
      });

      setActionMessage({
        text: `Dispute ${selectedDispute.disputeReference} adjudicated as ${disputeDecision}!`,
        type: 'success',
      });
      setDisputeModalOpen(false);
      setSelectedDispute(null);
      setDisputeModalError(null);
      fetchPlatformData();
    } catch (err: any) {
      const msg = err.message || 'Failed to adjudicate dispute';
      setDisputeModalError(msg);
      setActionMessage({ text: msg, type: 'error' });
    }
  };

  const handleVerifyRemittance = async (isReject: boolean = false) => {
    if (!selectedRemittance) return;
    setRemittanceModalError(null);
    let requestSpec;
    try {
      requestSpec = buildManualRemittanceActionRequest({
        claimId: selectedRemittance.id,
        targetSchoolId: selectedRemittance.schoolId || schoolId,
        isReject,
        verificationEvidence: remittanceVerificationEvidence,
        targetAssessmentId: remittanceTargetAssessmentId,
        notes: remittanceVerifyNotes,
        rejectionReason: remitRejectReason,
      });
    } catch (validationErr: any) {
      setRemittanceModalError(validationErr.message || 'Please complete all required fields.');
      return;
    }

    try {
      await apiFetch<any>(requestSpec.url, {
        method: 'POST',
        body: JSON.stringify(requestSpec.body),
      });
      setActionMessage({
        text: isReject
          ? `Remittance claim ${selectedRemittance.claimReference} rejected.`
          : `Remittance claim ${selectedRemittance.claimReference} verified & allocated!`,
        type: 'success',
      });
      setRemittanceVerifyModalOpen(false);
      setSelectedRemittance(null);
      setRemittanceModalError(null);
      fetchPlatformData();
    } catch (err: any) {
      const msg = err.message || 'Failed to process remittance action';
      setRemittanceModalError(msg);
      setActionMessage({ text: msg, type: 'error' });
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

  if (authLoading) {
    return (
      <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted)' }}>
        <RefreshCw className="animate-spin" size={24} style={{ margin: '0 auto 1rem' }} />
        <p>Loading Platform Owner financial console...</p>
      </div>
    );
  }

  // School user non-platform redirection guard
  if (!isPlatformAdmin) {
    return (
      <div className="glass-panel" style={{ padding: '2.5rem', textAlign: 'center', maxWidth: '650px', margin: '3rem auto' }}>
        <Shield size={48} color="#D2AD36" style={{ margin: '0 auto 1rem' }} />
        <h2 style={{ fontSize: '1.4rem', fontWeight: 800, color: '#F8FAFC' }}>
          Platform Owner Console
        </h2>
        <p style={{ color: 'var(--text-secondary)', marginTop: '0.75rem', fontSize: '0.9rem', lineHeight: '1.5' }}>
          This interface is reserved for SchoolOS Platform Operators and Super Administrators managing platform-wide revenue assessments, cross-school subledgers, disputes, and operational reconciliations.
        </p>
        <p style={{ color: '#93C5FD', marginTop: '0.5rem', fontSize: '0.85rem' }}>
          To view and manage your individual school's billing, collections, assessments, and financial statements, please access the School Owner Financial Portal.
        </p>
        <button
          onClick={() => router.push('/dashboard/finance/school-billing')}
          className="btn-primary"
          style={{
            marginTop: '1.5rem',
            padding: '0.75rem 1.75rem',
            background: 'linear-gradient(135deg, #039771 0%, #02674e 100%)',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.5rem',
            fontWeight: 700,
          }}
        >
          <Building2 size={16} />
          <span>Open School Billing Portal</span>
          <ChevronRight size={16} />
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
          background: 'linear-gradient(135deg, rgba(10, 25, 46, 0.98) 0%, rgba(15, 23, 42, 0.98) 100%)',
          border: '1px solid rgba(210, 173, 54, 0.4)',
          boxShadow: '0 8px 32px 0 rgba(0, 0, 0, 0.45)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '1.25rem' }}>
          <div
            style={{
              width: '52px',
              height: '52px',
              borderRadius: '12px',
              background: 'linear-gradient(135deg, rgba(210, 173, 54, 0.3) 0%, rgba(3, 151, 113, 0.3) 100%)',
              border: '1px solid #D2AD36',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#FDE68A',
            }}
          >
            <Globe size={28} />
          </div>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
              <h1 style={{ fontSize: '1.5rem', fontWeight: 800, color: '#F8FAFC' }}>
                CortexEdu Platform Billing
              </h1>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                <select
                  aria-label="Academic Session"
                  value={selectedAcademicYearId}
                  onChange={(e) => {
                    setSelectedAcademicYearId(e.target.value);
                    setSelectedAcademicTermId('');
                  }}
                  style={{
                    fontSize: '0.78rem',
                    padding: '4px 8px',
                    borderRadius: '6px',
                    background: 'rgba(15, 23, 42, 0.85)',
                    color: '#F8FAFC',
                    border: '1px solid rgba(255,255,255,0.2)',
                  }}
                >
                  <option value="">All Sessions (All-Time)</option>
                  {academicYears.map((yr: any) => (
                    <option key={yr.id} value={yr.id}>
                      {yr.name}
                    </option>
                  ))}
                </select>
                {selectedAcademicYearId && (
                  <select
                    aria-label="Academic Term"
                    value={selectedAcademicTermId}
                    onChange={(e) => setSelectedAcademicTermId(e.target.value)}
                    style={{
                      fontSize: '0.78rem',
                      padding: '4px 8px',
                      borderRadius: '6px',
                      background: 'rgba(15, 23, 42, 0.85)',
                      color: '#F8FAFC',
                      border: '1px solid rgba(255,255,255,0.2)',
                    }}
                  >
                    <option value="">All Terms in Session</option>
                    {(academicYears.find((y: any) => y.id === selectedAcademicYearId)?.terms || []).map((t: any) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                )}
              </div>
              <span
                style={{
                  fontSize: '0.75rem',
                  padding: '3px 10px',
                  borderRadius: '20px',
                  background: 'rgba(210, 173, 54, 0.2)',
                  color: '#FDE68A',
                  border: '1px solid rgba(210, 173, 54, 0.4)',
                  fontWeight: 700,
                }}
              >
                Platform Operator Console
              </span>
              <button
                onClick={() => router.push('/dashboard/finance/school-billing')}
                style={{
                  fontSize: '0.75rem',
                  padding: '3px 10px',
                  borderRadius: '20px',
                  background: 'rgba(3, 151, 113, 0.2)',
                  color: '#34D399',
                  border: '1px solid rgba(3, 151, 113, 0.4)',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '4px',
                }}
              >
                <span>View School Owner Portal</span>
                <ExternalLink size={12} />
              </button>
            </div>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', marginTop: '0.25rem' }}>
              Global platform fee oversight, multi-school subledger directory, suspense & dispute administration, manual remittance clearing, and operational reconciliation.
            </p>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
          <button
            onClick={() => {
              downloadPdf(
                '/api/v1/finance/platform-billing/reports/platform/pdf',
                'Platform_Consolidated_Reconciliation_Report.pdf'
              );
            }}
            className="btn-secondary"
            style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '0.6rem 1rem' }}
          >
            <Download size={14} />
            <span>Download Audit PDF</span>
          </button>
          <button
            onClick={handleRunSweeper}
            disabled={runningSweeper}
            className="btn-primary"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
              padding: '0.6rem 1.25rem',
              background: 'linear-gradient(135deg, #4F46E5 0%, #3730A3 100%)',
            }}
          >
            <Play size={14} className={runningSweeper ? 'animate-spin' : ''} />
            <span>{runningSweeper ? 'Running Sweeper...' : 'Run Sweeper'}</span>
          </button>
          <button
            onClick={fetchPlatformData}
            className="btn-secondary"
            style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '0.6rem 1rem' }}
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
            <span>Refresh</span>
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

      {/* Navigation Tabs */}
      <div style={{ display: 'flex', gap: '0.5rem', borderBottom: '1px solid rgba(255, 255, 255, 0.1)', paddingBottom: '0.5rem', overflowX: 'auto' }}>
        {[
          { key: 'overview', label: 'Platform-Wide Overview', icon: Globe },
          { key: 'schools', label: `Schools Directory (${schoolsTotal})`, icon: Building2 },
          { key: 'subledger', label: `Recovery Monitor (${allocationsData.length})`, icon: Layers },
          { key: 'suspense', label: `Suspense & Disputes (${suspenseData.length + disputesData.length})`, icon: History },
          { key: 'remittance', label: `Manual Remittance Queue (${remittanceClaims.length})`, icon: FileCheck },
          { key: 'sweeper', label: `Sweeper & Exceptions (${exceptionsData.length})`, icon: Activity },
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

      {/* TAB 1: PLATFORM OVERVIEW */}
      {activeTab === 'overview' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
          {/* Global Primary Metrics */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1rem' }}>
            <div className="glass-panel" style={{ padding: '1.25rem', borderLeft: '4px solid #3B82F6' }}>
              <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', textTransform: 'uppercase' }}>Assessed Institutions</span>
              <h3 style={{ fontSize: '1.75rem', fontWeight: 800, marginTop: '0.25rem', color: '#F8FAFC' }}>
                {platformOverview?.totalSchoolsAssessed || 0} Schools
              </h3>
              <p style={{ fontSize: '0.75rem', color: '#93C5FD', marginTop: '0.25rem' }}>
                {platformOverview?.totalBillableEnrolledChildren || 0} Billable Children
              </p>
            </div>

            <div className="glass-panel" style={{ padding: '1.25rem', borderLeft: '4px solid #F59E0B' }}>
              <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', textTransform: 'uppercase' }}>Platform Assessed Liability</span>
              <h3 style={{ fontSize: '1.75rem', fontWeight: 800, marginTop: '0.25rem', color: '#FBBF24' }}>
                ₦{(platformOverview?.totalAssessedLiability || 0).toLocaleString('en-NG', { minimumFractionDigits: 2 })}
              </h3>
              <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '0.25rem' }}>Rate: ₦1,000 / child / term</p>
            </div>

            <div className="glass-panel" style={{ padding: '1.25rem', borderLeft: '4px solid #10B981' }}>
              <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', textTransform: 'uppercase' }}>Confirmed Collections</span>
              <h3 style={{ fontSize: '1.75rem', fontWeight: 800, marginTop: '0.25rem', color: '#34D399' }}>
                ₦{(platformOverview?.totalConfirmedCollections || 0).toLocaleString('en-NG', { minimumFractionDigits: 2 })}
              </h3>
              <p style={{ fontSize: '0.75rem', color: '#A7F3D0', marginTop: '0.25rem' }}>
                Actual Settled: ₦{(platformOverview?.totalActualSettledRecoveries || 0).toLocaleString('en-NG', { minimumFractionDigits: 2 })}
              </p>
            </div>

            <div className="glass-panel" style={{ padding: '1.25rem', borderLeft: '4px solid #EF4444' }}>
              <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', textTransform: 'uppercase' }}>Platform Outstanding Debt</span>
              <h3 style={{ fontSize: '1.75rem', fontWeight: 800, marginTop: '0.25rem', color: '#F87171' }}>
                ₦{(platformOverview?.totalOutstandingLiabilities || 0).toLocaleString('en-NG', { minimumFractionDigits: 2 })}
              </h3>
              <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '0.25rem' }}>Active 14-day institutional grace</p>
            </div>
          </div>

          {/* Operational Risk & Position Metrics */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1rem' }}>
            <div className="glass-panel" style={{ padding: '1.25rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>Suspense Balance</span>
                <History size={18} color="#8B5CF6" />
              </div>
              <h4 style={{ fontSize: '1.4rem', fontWeight: 700, marginTop: '0.5rem', color: '#DDD6FE' }}>
                ₦{(platformOverview?.totalOverRecoveriesAndSuspense || 0).toLocaleString('en-NG', { minimumFractionDigits: 2 })}
              </h4>
              <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '0.25rem' }}>Over-recovery excess requiring operator review</p>
            </div>

            <div className="glass-panel" style={{ padding: '1.25rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>Disputed Funds</span>
                <AlertCircle size={18} color="#EF4444" />
              </div>
              <h4 style={{ fontSize: '1.4rem', fontWeight: 700, marginTop: '0.5rem', color: '#FCA5A5' }}>
                ₦{(platformOverview?.totalDisputedAmount || 0).toLocaleString('en-NG', { minimumFractionDigits: 2 })}
              </h4>
              <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '0.25rem' }}>Quarantined from freely settled revenue</p>
            </div>

            <div className="glass-panel" style={{ padding: '1.25rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>Pending Remittances</span>
                <Clock size={18} color="#F59E0B" />
              </div>
              <h4 style={{ fontSize: '1.4rem', fontWeight: 700, marginTop: '0.5rem', color: '#FDE68A' }}>
                ₦{(platformOverview?.totalPendingRemittancesAmount || 0).toLocaleString('en-NG', { minimumFractionDigits: 2 })}
              </h4>
              <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '0.25rem' }}>
                {platformOverview?.totalPendingRemittancesCount || 0} claims awaiting bank credit verification
              </p>
            </div>

            <div className="glass-panel" style={{ padding: '1.25rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>Reconciliation Exceptions (School-Wide / All-Time)</span>
                <Activity size={18} color="#EC4899" />
              </div>
              <h4 style={{ fontSize: '1.4rem', fontWeight: 700, marginTop: '0.5rem', color: '#FBCFE8' }}>
                {platformOverview?.totalReconciliationExceptions || 0}
              </h4>
              <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '0.25rem' }}>
                Critical: <strong>{platformOverview?.criticalExceptionsCount || 0}</strong> &bull; High: <strong>{platformOverview?.highExceptionsCount || 0}</strong>
              </p>
            </div>
          </div>

          {/* Channel Distribution Breakdown */}
          <div className="glass-panel" style={{ padding: '1.5rem' }}>
            <h4 style={{ fontSize: '1.1rem', fontWeight: 700, marginBottom: '1rem', color: '#F8FAFC' }}>
              Platform Collection Channels Distribution
            </h4>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '1rem' }}>
              {(platformOverview?.channelBreakdown || []).map((ch: any) => (
                <div key={ch.channel} style={{ padding: '1rem', borderRadius: '8px', background: 'rgba(255, 255, 255, 0.04)', border: '1px solid rgba(255, 255, 255, 0.08)' }}>
                  <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', textTransform: 'uppercase' }}>
                    {ch.channel}
                  </span>
                  <h5 style={{ fontSize: '1.25rem', fontWeight: 700, marginTop: '0.25rem', color: '#34D399' }}>
                    ₦{ch.totalAmount.toLocaleString('en-NG', { minimumFractionDigits: 2 })}
                  </h5>
                  <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '0.25rem' }}>{ch.count} transactions</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: SCHOOLS DIRECTORY */}
      {activeTab === 'schools' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          {/* Search & Filter Bar */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flex: 1, minWidth: '300px' }}>
              <div style={{ position: 'relative', width: '100%', maxWidth: '380px' }}>
                <Search size={16} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
                <input
                  type="text"
                  placeholder="Search school name or code..."
                  value={schoolsSearch}
                  onChange={(e) => setSchoolsSearch(e.target.value)}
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
                value={schoolsStatusFilter}
                onChange={(e) => setSchoolsStatusFilter(e.target.value)}
                style={{
                  padding: '0.55rem 0.75rem',
                  borderRadius: '8px',
                  border: '1px solid rgba(255, 255, 255, 0.15)',
                  background: 'rgba(15, 23, 42, 0.8)',
                  color: '#F8FAFC',
                  fontSize: '0.85rem',
                }}
              >
                <option value="ALL">All Financial Standings</option>
                <option value="HAS_OUTSTANDING">Has Outstanding Debt</option>
                <option value="ZERO_BALANCE">Fully Settled (Zero Balance)</option>
                <option value="MISSING_PAYMENT_METHOD">Missing Authorized Card</option>
                <option value="HAS_DISPUTES">Has Active Disputes</option>
              </select>
            </div>

            <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>
              Showing {schoolsDirectory.length} of {schoolsTotal} schools
            </span>
          </div>

          {/* Schools Table */}
          <div className="glass-panel" style={{ overflowX: 'auto', padding: 0 }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.85rem' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid rgba(255, 255, 255, 0.1)', background: 'rgba(15, 23, 42, 0.7)' }}>
                  <th style={{ padding: '0.85rem 1rem', color: 'var(--text-secondary)' }}>School Name & Code</th>
                  <th style={{ padding: '0.85rem 1rem', color: 'var(--text-secondary)' }}>Enrolled</th>
                  <th style={{ padding: '0.85rem 1rem', color: 'var(--text-secondary)' }}>Assessed</th>
                  <th style={{ padding: '0.85rem 1rem', color: 'var(--text-secondary)' }}>Assessed (₦)</th>
                  <th style={{ padding: '0.85rem 1rem', color: 'var(--text-secondary)' }}>Recovered (₦)</th>
                  <th style={{ padding: '0.85rem 1rem', color: 'var(--text-secondary)' }}>Outstanding (₦)</th>
                  <th style={{ padding: '0.85rem 1rem', color: 'var(--text-secondary)' }}>Payment Method</th>
                  <th style={{ padding: '0.85rem 1rem', color: 'var(--text-secondary)' }}>Standing</th>
                  <th style={{ padding: '0.85rem 1rem', color: 'var(--text-secondary)' }}>Action</th>
                </tr>
              </thead>
              <tbody>
                {schoolsDirectory.length === 0 ? (
                  <tr>
                    <td colSpan={9} style={{ padding: '2.5rem', textAlign: 'center', color: 'var(--text-muted)' }}>
                      No schools matching current filter criteria.
                    </td>
                  </tr>
                ) : (
                  schoolsDirectory.map((sch) => (
                    <tr key={sch.schoolId} style={{ borderBottom: '1px solid rgba(255, 255, 255, 0.05)' }}>
                      <td style={{ padding: '0.85rem 1rem' }}>
                        <strong style={{ color: '#F8FAFC', display: 'block' }}>{sch.schoolName}</strong>
                        <span style={{ fontSize: '0.75rem', fontFamily: 'monospace', color: '#93C5FD' }}>{sch.schoolCode}</span>
                      </td>
                      <td style={{ padding: '0.85rem 1rem', fontWeight: 600 }}>{sch.enrolledStudentCount ?? 0}</td>
                      <td style={{ padding: '0.85rem 1rem', fontWeight: 600 }}>{sch.assessedChildCount ?? 0}</td>
                      <td style={{ padding: '0.85rem 1rem', fontWeight: 600 }}>₦{sch.totalAssessed.toFixed(2)}</td>
                      <td style={{ padding: '0.85rem 1rem', color: '#34D399', fontWeight: 600 }}>₦{sch.totalRecovered.toFixed(2)}</td>
                      <td style={{ padding: '0.85rem 1rem', fontWeight: 700, color: sch.totalOutstanding > 0 ? '#F87171' : '#34D399' }}>
                        ₦{sch.totalOutstanding.toFixed(2)}
                      </td>
                      <td style={{ padding: '0.85rem 1rem' }}>
                        {sch.hasRegisteredPaymentMethod && sch.hasActiveMandate ? (
                          <span style={{ fontSize: '0.7rem', padding: '3px 8px', borderRadius: '10px', background: 'rgba(3, 151, 113, 0.2)', color: '#34D399', border: '1px solid rgba(3, 151, 113, 0.4)', fontWeight: 700 }}>
                            {sch.cardBrand || 'CARD'} ACTIVE
                          </span>
                        ) : (
                          <span style={{ fontSize: '0.7rem', padding: '3px 8px', borderRadius: '10px', background: 'rgba(239, 68, 68, 0.2)', color: '#F87171', border: '1px solid rgba(239, 68, 68, 0.4)', fontWeight: 700 }}>
                            MISSING CARD
                          </span>
                        )}
                      </td>
                      <td style={{ padding: '0.85rem 1rem' }}>
                        <span
                          style={{
                            fontSize: '0.7rem',
                            padding: '3px 8px',
                            borderRadius: '12px',
                            fontWeight: 700,
                            background:
                              sch.statusBadge === 'HEALTHY'
                                ? 'rgba(3, 151, 113, 0.2)'
                                : sch.statusBadge === 'OUTSTANDING_BALANCE'
                                ? 'rgba(239, 68, 68, 0.2)'
                                : 'rgba(245, 158, 11, 0.2)',
                            color:
                              sch.statusBadge === 'HEALTHY'
                                ? '#34D399'
                                : sch.statusBadge === 'OUTSTANDING_BALANCE'
                                ? '#F87171'
                                : '#FBBF24',
                          }}
                        >
                          {sch.statusBadge}
                        </span>
                      </td>
                      <td style={{ padding: '0.85rem 1rem' }}>
                        <button
                          onClick={() => handleInspectSchool(sch)}
                          className="btn-secondary"
                          style={{ fontSize: '0.75rem', padding: '0.35rem 0.65rem' }}
                        >
                          Inspect School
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

      {/* TAB 3: RECOVERY MONITOR */}
      {activeTab === 'subledger' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
              <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>Channel Filter:</span>
              <select
                value={selectedChannelFilter}
                onChange={(e) => setSelectedChannelFilter(e.target.value)}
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
            <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>
              Total monitored allocations: {allocationsData.length}
            </span>
          </div>

          <div className="glass-panel" style={{ overflowX: 'auto', padding: 0 }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.85rem' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid rgba(255, 255, 255, 0.1)', background: 'rgba(15, 23, 42, 0.7)' }}>
                  <th style={{ padding: '0.85rem 1rem', color: 'var(--text-secondary)' }}>Date</th>
                  <th style={{ padding: '0.85rem 1rem', color: 'var(--text-secondary)' }}>Channel</th>
                  <th style={{ padding: '0.85rem 1rem', color: 'var(--text-secondary)' }}>Amount</th>
                  <th style={{ padding: '0.85rem 1rem', color: 'var(--text-secondary)' }}>Client Ref</th>
                  <th style={{ padding: '0.85rem 1rem', color: 'var(--text-secondary)' }}>Provider Ref</th>
                  <th style={{ padding: '0.85rem 1rem', color: 'var(--text-secondary)' }}>Tx Status</th>
                  <th style={{ padding: '0.85rem 1rem', color: 'var(--text-secondary)' }}>Settlement</th>
                </tr>
              </thead>
              <tbody>
                {allocationsData.map((alloc) => (
                  <tr key={alloc.id} style={{ borderBottom: '1px solid rgba(255, 255, 255, 0.05)' }}>
                    <td style={{ padding: '0.85rem 1rem', color: 'var(--text-secondary)' }}>
                      {new Date(alloc.createdAt).toLocaleString()}
                    </td>
                    <td style={{ padding: '0.85rem 1rem', fontWeight: 600 }}>{alloc.channel}</td>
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
                        }}
                      >
                        {alloc.settlementStatus || 'INITIATED'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 4: SUSPENSE & DISPUTES */}
      {activeTab === 'suspense' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
          {/* Suspense Entries */}
          <div>
            <h4 style={{ fontSize: '1.1rem', fontWeight: 700, marginBottom: '0.75rem', color: '#F8FAFC' }}>
              Open Suspense Ledger Entries
            </h4>
            <div className="glass-panel" style={{ overflowX: 'auto', padding: 0 }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.85rem' }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid rgba(255, 255, 255, 0.1)', background: 'rgba(15, 23, 42, 0.7)' }}>
                    <th style={{ padding: '0.85rem 1rem', color: 'var(--text-secondary)' }}>Suspense Ref</th>
                    <th style={{ padding: '0.85rem 1rem', color: 'var(--text-secondary)' }}>Reason</th>
                    <th style={{ padding: '0.85rem 1rem', color: 'var(--text-secondary)' }}>Amount</th>
                    <th style={{ padding: '0.85rem 1rem', color: 'var(--text-secondary)' }}>Status</th>
                    <th style={{ padding: '0.85rem 1rem', color: 'var(--text-secondary)' }}>Logged At</th>
                    <th style={{ padding: '0.85rem 1rem', color: 'var(--text-secondary)' }}>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {suspenseData.length === 0 ? (
                    <tr>
                      <td colSpan={6} style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted)' }}>
                        Zero open suspense entries.
                      </td>
                    </tr>
                  ) : (
                    suspenseData.map((s) => (
                      <tr key={s.id} style={{ borderBottom: '1px solid rgba(255, 255, 255, 0.05)' }}>
                        <td style={{ padding: '0.85rem 1rem', fontFamily: 'monospace', color: '#93C5FD' }}>
                          {s.suspenseReference}
                        </td>
                        <td style={{ padding: '0.85rem 1rem' }}>{s.reason}</td>
                        <td style={{ padding: '0.85rem 1rem', fontWeight: 700, color: '#DDD6FE' }}>
                          ₦{Number(s.amount).toFixed(2)}
                        </td>
                        <td style={{ padding: '0.85rem 1rem' }}>{s.status}</td>
                        <td style={{ padding: '0.85rem 1rem', color: 'var(--text-secondary)' }}>
                          {new Date(s.createdAt).toLocaleDateString()}
                        </td>
                        <td style={{ padding: '0.85rem 1rem' }}>
                          <button
                            onClick={() => {
                              setSelectedSuspense(s);
                              setSuspenseActionType('refund');
                              setSuspenseAmount(String(Number(s.amount)));
                              setSuspensePayerRef('');
                              setSuspenseTargetAssessmentId('');
                              setSuspenseClientRef('');
                              setSuspenseCreditRef('');
                              setSuspenseNotes('');
                              setSuspenseModalError(null);
                              setSuspenseResolutionModalOpen(true);
                            }}
                            className="btn-primary"
                            style={{ fontSize: '0.75rem', padding: '0.35rem 0.65rem' }}
                          >
                            Resolve
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Active Disputes */}
          <div>
            <h4 style={{ fontSize: '1.1rem', fontWeight: 700, marginBottom: '0.75rem', color: '#F8FAFC' }}>
              Active Chargebacks & Disputes Queue
            </h4>
            <div className="glass-panel" style={{ overflowX: 'auto', padding: 0 }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.85rem' }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid rgba(255, 255, 255, 0.1)', background: 'rgba(15, 23, 42, 0.7)' }}>
                    <th style={{ padding: '0.85rem 1rem', color: 'var(--text-secondary)' }}>Dispute Ref</th>
                    <th style={{ padding: '0.85rem 1rem', color: 'var(--text-secondary)' }}>Type</th>
                    <th style={{ padding: '0.85rem 1rem', color: 'var(--text-secondary)' }}>Disputed (₦)</th>
                    <th style={{ padding: '0.85rem 1rem', color: 'var(--text-secondary)' }}>Status</th>
                    <th style={{ padding: '0.85rem 1rem', color: 'var(--text-secondary)' }}>Deadline</th>
                    <th style={{ padding: '0.85rem 1rem', color: 'var(--text-secondary)' }}>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {disputesData.length === 0 ? (
                    <tr>
                      <td colSpan={6} style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted)' }}>
                        Zero open chargebacks or disputes.
                      </td>
                    </tr>
                  ) : (
                    disputesData.map((d) => (
                      <tr key={d.id} style={{ borderBottom: '1px solid rgba(255, 255, 255, 0.05)' }}>
                        <td style={{ padding: '0.85rem 1rem', fontFamily: 'monospace', color: '#93C5FD' }}>
                          {d.disputeReference}
                        </td>
                        <td style={{ padding: '0.85rem 1rem' }}>{d.disputeType}</td>
                        <td style={{ padding: '0.85rem 1rem', fontWeight: 700, color: '#F87171' }}>
                          ₦{Number(d.disputedAmount).toFixed(2)}
                        </td>
                        <td style={{ padding: '0.85rem 1rem' }}>{d.status}</td>
                        <td style={{ padding: '0.85rem 1rem', color: 'var(--text-secondary)' }}>
                          {d.evidenceDeadline ? new Date(d.evidenceDeadline).toLocaleDateString() : 'N/A'}
                        </td>
                        <td style={{ padding: '0.85rem 1rem' }}>
                          <button
                            onClick={() => {
                              setSelectedDispute(d);
                              setDisputeNotes('');
                              setDisputeModalError(null);
                              setDisputeModalOpen(true);
                            }}
                            className="btn-primary"
                            style={{ fontSize: '0.75rem', padding: '0.35rem 0.65rem' }}
                          >
                            Adjudicate
                          </button>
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

      {/* TAB 5: MANUAL REMITTANCES */}
      {activeTab === 'remittance' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          <div className="glass-panel" style={{ overflowX: 'auto', padding: 0 }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.85rem' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid rgba(255, 255, 255, 0.1)', background: 'rgba(15, 23, 42, 0.7)' }}>
                  <th style={{ padding: '0.85rem 1rem', color: 'var(--text-secondary)' }}>Claim Ref</th>
                  <th style={{ padding: '0.85rem 1rem', color: 'var(--text-secondary)' }}>School</th>
                  <th style={{ padding: '0.85rem 1rem', color: 'var(--text-secondary)' }}>Bank</th>
                  <th style={{ padding: '0.85rem 1rem', color: 'var(--text-secondary)' }}>Teller / Ref</th>
                  <th style={{ padding: '0.85rem 1rem', color: 'var(--text-secondary)' }}>Amount (₦)</th>
                  <th style={{ padding: '0.85rem 1rem', color: 'var(--text-secondary)' }}>Status</th>
                  <th style={{ padding: '0.85rem 1rem', color: 'var(--text-secondary)' }}>Action</th>
                </tr>
              </thead>
              <tbody>
                {remittanceClaims.length === 0 ? (
                  <tr>
                    <td colSpan={7} style={{ padding: '2.5rem', textAlign: 'center', color: 'var(--text-muted)' }}>
                      No manual remittance claims in queue.
                    </td>
                  </tr>
                ) : (
                  remittanceClaims.map((r) => (
                    <tr key={r.id} style={{ borderBottom: '1px solid rgba(255, 255, 255, 0.05)' }}>
                      <td style={{ padding: '0.85rem 1rem', fontFamily: 'monospace', color: '#93C5FD' }}>
                        {r.claimReference}
                      </td>
                      <td style={{ padding: '0.85rem 1rem', fontWeight: 600 }}>
                        {r.school?.name ? `${r.school.name} (${r.school.code})` : r.schoolId}
                      </td>
                      <td style={{ padding: '0.85rem 1rem' }}>{r.bankName}</td>
                      <td style={{ padding: '0.85rem 1rem', fontFamily: 'monospace', color: '#FDE68A' }}>
                        {r.tellerOrTransactionRef}
                      </td>
                      <td style={{ padding: '0.85rem 1rem', fontWeight: 700, color: '#34D399' }}>
                        ₦{Number(r.claimedAmount).toFixed(2)}
                      </td>
                      <td style={{ padding: '0.85rem 1rem' }}>{r.status}</td>
                      <td style={{ padding: '0.85rem 1rem' }}>
                        {r.status === 'PENDING_VERIFICATION' ? (
                          <button
                            onClick={() => {
                              setSelectedRemittance(r);
                              setRemittanceVerificationEvidence('');
                              setRemittanceTargetAssessmentId(r.assessmentId || '');
                              setRemittanceVerifyNotes('');
                              setRemitRejectReason('');
                              setRemittanceModalError(null);
                              setRemittanceVerifyModalOpen(true);
                            }}
                            className="btn-primary"
                            style={{ fontSize: '0.75rem', padding: '0.35rem 0.65rem' }}
                          >
                            Verify / Reject
                          </button>
                        ) : (
                          <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Closed</span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 6: SWEEPER & EXCEPTIONS */}
      {activeTab === 'sweeper' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
          {/* Operational Sweeper Card */}
          <div
            className="glass-panel"
            style={{
              padding: '1.5rem',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '1rem',
              background: 'linear-gradient(135deg, rgba(79, 70, 229, 0.12) 0%, rgba(3, 151, 113, 0.12) 100%)',
              border: '1px solid rgba(79, 70, 229, 0.3)',
            }}
          >
            <div>
              <h3 style={{ fontSize: '1.2rem', fontWeight: 700, color: '#F8FAFC' }}>
                Operational Reconciliation Sweeper
              </h3>
              <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', marginTop: '0.25rem' }}>
                Inspects stale transactions (&gt;40 min), unsettled provider successes (&gt;24 hr), unresolved recovery attempts, and unlinked reversals.
              </p>
              <div
                style={{
                  marginTop: '0.5rem',
                  fontSize: '0.75rem',
                  color: '#FDE68A',
                  background: 'rgba(217, 119, 6, 0.15)',
                  padding: '4px 8px',
                  borderRadius: '6px',
                  display: 'inline-block',
                }}
              >
                Operational Status: Strictly operator-triggered on demand. Automated production background scheduling is not yet active.
              </div>
            </div>

            <button
              onClick={handleRunSweeper}
              disabled={runningSweeper}
              className="btn-primary"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
                padding: '0.65rem 1.25rem',
                background: 'linear-gradient(135deg, #4F46E5 0%, #3730A3 100%)',
              }}
            >
              <Play size={16} className={runningSweeper ? 'animate-spin' : ''} />
              <span>{runningSweeper ? 'Running Sweeper...' : 'Trigger Sweeper Run'}</span>
            </button>
          </div>

          {/* Exceptions Table */}
          <div className="glass-panel" style={{ overflowX: 'auto', padding: 0 }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.85rem' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid rgba(255, 255, 255, 0.1)', background: 'rgba(15, 23, 42, 0.7)' }}>
                  <th style={{ padding: '0.85rem 1rem', color: 'var(--text-secondary)' }}>Exception Ref</th>
                  <th style={{ padding: '0.85rem 1rem', color: 'var(--text-secondary)' }}>Category</th>
                  <th style={{ padding: '0.85rem 1rem', color: 'var(--text-secondary)' }}>Severity</th>
                  <th style={{ padding: '0.85rem 1rem', color: 'var(--text-secondary)' }}>Status</th>
                  <th style={{ padding: '0.85rem 1rem', color: 'var(--text-secondary)' }}>Details</th>
                  <th style={{ padding: '0.85rem 1rem', color: 'var(--text-secondary)' }}>Detected At</th>
                </tr>
              </thead>
              <tbody>
                {exceptionsData.length === 0 ? (
                  <tr>
                    <td colSpan={6} style={{ padding: '2.5rem', textAlign: 'center', color: 'var(--text-muted)' }}>
                      Zero reconciliation exceptions flagged. Subledger state healthy.
                    </td>
                  </tr>
                ) : (
                  exceptionsData.map((exc) => (
                    <tr key={exc.id} style={{ borderBottom: '1px solid rgba(255, 255, 255, 0.05)' }}>
                      <td style={{ padding: '0.85rem 1rem', fontFamily: 'monospace', color: '#93C5FD' }}>
                        {exc.exceptionReference}
                      </td>
                      <td style={{ padding: '0.85rem 1rem' }}>{exc.category}</td>
                      <td style={{ padding: '0.85rem 1rem' }}>
                        <span
                          style={{
                            fontSize: '0.7rem',
                            padding: '2px 8px',
                            borderRadius: '10px',
                            fontWeight: 700,
                            background:
                              exc.severity === 'CRITICAL'
                                ? 'rgba(239, 68, 68, 0.2)'
                                : exc.severity === 'HIGH'
                                ? 'rgba(245, 158, 11, 0.2)'
                                : 'rgba(59, 130, 246, 0.2)',
                            color:
                              exc.severity === 'CRITICAL'
                                ? '#F87171'
                                : exc.severity === 'HIGH'
                                ? '#FBBF24'
                                : '#93C5FD',
                          }}
                        >
                          {exc.severity}
                        </span>
                      </td>
                      <td style={{ padding: '0.85rem 1rem' }}>{exc.status}</td>
                      <td style={{ padding: '0.85rem 1rem', fontSize: '0.8rem', color: 'var(--text-secondary)', maxWidth: '280px' }}>
                        {exc.details}
                      </td>
                      <td style={{ padding: '0.85rem 1rem', color: 'var(--text-secondary)' }}>
                        {new Date(exc.createdAt).toLocaleDateString()}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* INSPECT SCHOOL MODAL */}
      {inspectModalOpen && inspectedSchool && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0, 0, 0, 0.8)',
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
              maxWidth: '680px',
              padding: '2rem',
              maxHeight: '90vh',
              overflowY: 'auto',
              background: '#0B132B',
              border: '1px solid rgba(210, 173, 54, 0.4)',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem' }}>
              <div>
                <h3 style={{ fontSize: '1.3rem', fontWeight: 800, color: '#F8FAFC' }}>
                  {inspectedSchool.schoolName}
                </h3>
                <p style={{ fontSize: '0.85rem', color: '#93C5FD', marginTop: '0.2rem' }}>
                  School Code: <strong>{inspectedSchool.schoolCode}</strong> &bull; Tenant: {inspectedSchool.tenantName}
                </p>
              </div>
              <button
                onClick={() => setInspectModalOpen(false)}
                style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}
              >
                <X size={20} />
              </button>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.75rem', marginBottom: '1.5rem' }}>
              <div style={{ background: 'rgba(255, 255, 255, 0.05)', padding: '0.75rem', borderRadius: '8px' }}>
                <span style={{ fontSize: '0.7rem', color: 'var(--text-secondary)' }}>TOTAL ASSESSED</span>
                <p style={{ fontSize: '1.1rem', fontWeight: 700 }}>₦{inspectedSchool.totalAssessed.toFixed(2)}</p>
              </div>
              <div style={{ background: 'rgba(255, 255, 255, 0.05)', padding: '0.75rem', borderRadius: '8px' }}>
                <span style={{ fontSize: '0.7rem', color: 'var(--text-secondary)' }}>RECOVERED</span>
                <p style={{ fontSize: '1.1rem', fontWeight: 700, color: '#34D399' }}>₦{inspectedSchool.totalRecovered.toFixed(2)}</p>
              </div>
              <div style={{ background: 'rgba(255, 255, 255, 0.05)', padding: '0.75rem', borderRadius: '8px' }}>
                <span style={{ fontSize: '0.7rem', color: 'var(--text-secondary)' }}>OUTSTANDING</span>
                <p style={{ fontSize: '1.1rem', fontWeight: 700, color: inspectedSchool.totalOutstanding > 0 ? '#F87171' : '#34D399' }}>
                  ₦{inspectedSchool.totalOutstanding.toFixed(2)}
                </p>
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', fontSize: '0.85rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '0.5rem 0', borderBottom: '1px solid rgba(255, 255, 255, 0.06)' }}>
                <span style={{ color: 'var(--text-secondary)' }}>Enrolled Students:</span>
                <strong>{inspectedSchool.enrolledStudentCount ?? 0} active</strong>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '0.5rem 0', borderBottom: '1px solid rgba(255, 255, 255, 0.06)' }}>
                <span style={{ color: 'var(--text-secondary)' }}>Assessed Children:</span>
                <strong>{inspectedSchool.assessedChildCount ?? 0} assessed</strong>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '0.5rem 0', borderBottom: '1px solid rgba(255, 255, 255, 0.06)' }}>
                <span style={{ color: 'var(--text-secondary)' }}>Registered Card Status:</span>
                <span>{inspectedSchool.hasRegisteredPaymentMethod ? `${inspectedSchool.cardBrand} (${inspectedSchool.maskedPan})` : 'Missing'}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '0.5rem 0', borderBottom: '1px solid rgba(255, 255, 255, 0.06)' }}>
                <span style={{ color: 'var(--text-secondary)' }}>Institutional Mandate:</span>
                <span>{inspectedSchool.hasActiveMandate ? 'ACTIVE' : 'PENDING / NONE'}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '0.5rem 0', borderBottom: '1px solid rgba(255, 255, 255, 0.06)' }}>
                <span style={{ color: 'var(--text-secondary)' }}>Suspense Balance:</span>
                <span>₦{inspectedSchool.openSuspenseAmount.toFixed(2)}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '0.5rem 0' }}>
                <span style={{ color: 'var(--text-secondary)' }}>Quarantined Disputes:</span>
                <span>₦{inspectedSchool.openDisputeAmount.toFixed(2)}</span>
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '1.5rem' }}>
              <button
                onClick={() => setInspectModalOpen(false)}
                className="btn-secondary"
                style={{ padding: '0.5rem 1.25rem' }}
              >
                Close Inspection
              </button>
            </div>
          </div>
        </div>
      )}

      {/* SUSPENSE RESOLUTION MODAL */}
      {suspenseResolutionModalOpen && selectedSuspense && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0, 0, 0, 0.8)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 100,
            padding: '1rem',
          }}
        >
          <div
            className="glass-panel"
            style={{ width: '100%', maxWidth: '520px', padding: '1.75rem', background: '#0B132B' }}
          >
            <h3 style={{ fontSize: '1.2rem', fontWeight: 700, color: '#F8FAFC', marginBottom: '0.5rem' }}>
              Resolve Suspense Entry
            </h3>
            <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: '1rem' }}>
              Ref: {selectedSuspense.suspenseReference} &bull; Amount: ₦{Number(selectedSuspense.amount).toFixed(2)}
            </p>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              {suspenseModalError && (
                <div style={{ padding: '0.6rem 0.75rem', borderRadius: '6px', background: 'rgba(239, 68, 68, 0.15)', border: '1px solid rgba(239, 68, 68, 0.45)', color: '#FCA5A5', fontSize: '0.8rem' }}>
                  {suspenseModalError}
                </div>
              )}

              <div>
                <label style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', display: 'block', marginBottom: '4px' }}>Resolution Type</label>
                <select
                  value={suspenseActionType}
                  onChange={(e) => {
                    setSuspenseActionType(e.target.value as any);
                    setSuspenseModalError(null);
                  }}
                  style={{ width: '100%', padding: '0.5rem', borderRadius: '6px', background: '#1E293B', color: '#FFF' }}
                >
                  <option value="refund">Refund Payer</option>
                  <option value="reallocate">Reallocate to Another Student Assessment</option>
                  <option value="credit">Apply as School Credit Balance</option>
                </select>
              </div>

              <div>
                <label style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', display: 'block', marginBottom: '4px' }}>
                  {suspenseActionType === 'refund'
                    ? 'Refund Amount (₦) *'
                    : suspenseActionType === 'reallocate'
                    ? 'Reallocate Amount (₦) *'
                    : 'Credit Amount (₦) *'}
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  max={Number(selectedSuspense.amount)}
                  value={suspenseAmount}
                  onChange={(e) => setSuspenseAmount(e.target.value)}
                  placeholder="0.00"
                  style={{ width: '100%', padding: '0.5rem', borderRadius: '6px', background: '#1E293B', color: '#FFF' }}
                />
              </div>

              {suspenseActionType === 'refund' && (
                <div>
                  <label style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', display: 'block', marginBottom: '4px' }}>Refund Reference *</label>
                  <input
                    type="text"
                    value={suspensePayerRef}
                    onChange={(e) => setSuspensePayerRef(e.target.value)}
                    placeholder="e.g. REF-BANK-12345"
                    style={{ width: '100%', padding: '0.5rem', borderRadius: '6px', background: '#1E293B', color: '#FFF' }}
                  />
                </div>
              )}

              {suspenseActionType === 'reallocate' && (
                <>
                  <div>
                    <label style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', display: 'block', marginBottom: '4px' }}>Target Assessment ID (UUID) *</label>
                    <input
                      type="text"
                      value={suspenseTargetAssessmentId}
                      onChange={(e) => setSuspenseTargetAssessmentId(e.target.value)}
                      placeholder="Target assessment UUID"
                      style={{ width: '100%', padding: '0.5rem', borderRadius: '6px', background: '#1E293B', color: '#FFF' }}
                    />
                  </div>
                  <div>
                    <label style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', display: 'block', marginBottom: '4px' }}>Allocation Client Reference *</label>
                    <input
                      type="text"
                      value={suspenseClientRef}
                      onChange={(e) => setSuspenseClientRef(e.target.value)}
                      placeholder="e.g. REALLOC-SUSP-12345"
                      style={{ width: '100%', padding: '0.5rem', borderRadius: '6px', background: '#1E293B', color: '#FFF' }}
                    />
                  </div>
                </>
              )}

              {suspenseActionType === 'credit' && (
                <div>
                  <label style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', display: 'block', marginBottom: '4px' }}>Credit Reference *</label>
                  <input
                    type="text"
                    value={suspenseCreditRef}
                    onChange={(e) => setSuspenseCreditRef(e.target.value)}
                    placeholder="e.g. CRED-REF-12345"
                    style={{ width: '100%', padding: '0.5rem', borderRadius: '6px', background: '#1E293B', color: '#FFF' }}
                  />
                </div>
              )}

              <div>
                <label style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', display: 'block', marginBottom: '4px' }}>Reason Notes (Optional)</label>
                <textarea
                  value={suspenseNotes}
                  onChange={(e) => setSuspenseNotes(e.target.value)}
                  placeholder="Operator reason for resolution"
                  rows={2}
                  style={{ width: '100%', padding: '0.5rem', borderRadius: '6px', background: '#1E293B', color: '#FFF' }}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '1rem' }}>
                <button onClick={() => setSuspenseResolutionModalOpen(false)} className="btn-secondary">Cancel</button>
                <button onClick={handleResolveSuspense} className="btn-primary">Confirm Resolution</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* DISPUTE RESOLUTION MODAL */}
      {disputeModalOpen && selectedDispute && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0, 0, 0, 0.8)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 100,
            padding: '1rem',
          }}
        >
          <div
            className="glass-panel"
            style={{ width: '100%', maxWidth: '520px', padding: '1.75rem', background: '#0B132B' }}
          >
            <h3 style={{ fontSize: '1.2rem', fontWeight: 700, color: '#F8FAFC', marginBottom: '0.5rem' }}>
              Adjudicate Dispute
            </h3>
            <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: '1rem' }}>
              Ref: {selectedDispute.disputeReference} &bull; Amount: ₦{Number(selectedDispute.disputedAmount).toFixed(2)}
            </p>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              {disputeModalError && (
                <div style={{ padding: '0.6rem 0.75rem', borderRadius: '6px', background: 'rgba(239, 68, 68, 0.15)', border: '1px solid rgba(239, 68, 68, 0.45)', color: '#FCA5A5', fontSize: '0.8rem' }}>
                  {disputeModalError}
                </div>
              )}

              <div>
                <label style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', display: 'block', marginBottom: '4px' }}>Decision</label>
                <select
                  value={disputeDecision}
                  onChange={(e) => setDisputeDecision(e.target.value as any)}
                  style={{ width: '100%', padding: '0.5rem', borderRadius: '6px', background: '#1E293B', color: '#FFF' }}
                >
                  <option value="ACCEPT_LIABILITY_RESTORED">Accept Dispute (Restores Student Liability via Compensating Entry)</option>
                  <option value="REJECT_MAINTAIN_RECOVERY">Reject Dispute (Defended / Maintained Recovery)</option>
                </select>
              </div>

              <div>
                <label style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', display: 'block', marginBottom: '4px' }}>Adjudication Notes</label>
                <textarea
                  value={disputeNotes}
                  onChange={(e) => setDisputeNotes(e.target.value)}
                  placeholder="Reason for adjudication decision"
                  rows={2}
                  style={{ width: '100%', padding: '0.5rem', borderRadius: '6px', background: '#1E293B', color: '#FFF' }}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '1rem' }}>
                <button onClick={() => setDisputeModalOpen(false)} className="btn-secondary">Cancel</button>
                <button onClick={handleResolveDispute} className="btn-primary">Confirm Adjudication</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* REMITTANCE VERIFY / REJECT MODAL */}
      {remittanceVerifyModalOpen && selectedRemittance && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0, 0, 0, 0.8)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 100,
            padding: '1rem',
          }}
        >
          <div
            className="glass-panel"
            style={{ width: '100%', maxWidth: '520px', padding: '1.75rem', background: '#0B132B' }}
          >
            <h3 style={{ fontSize: '1.2rem', fontWeight: 700, color: '#F8FAFC', marginBottom: '0.5rem' }}>
              Verify Manual Remittance Claim
            </h3>
            <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: '1rem' }}>
              Ref: {selectedRemittance.claimReference} &bull; School: {selectedRemittance.school?.name || selectedRemittance.schoolId} &bull; ₦{Number(selectedRemittance.claimedAmount).toFixed(2)}
            </p>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              {remittanceModalError && (
                <div style={{ padding: '0.6rem 0.75rem', borderRadius: '6px', background: 'rgba(239, 68, 68, 0.15)', border: '1px solid rgba(239, 68, 68, 0.45)', color: '#FCA5A5', fontSize: '0.8rem' }}>
                  {remittanceModalError}
                </div>
              )}

              <div>
                <label style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', display: 'block', marginBottom: '4px' }}>
                  Verification Evidence (Bank Statement / Teller Ref) *
                </label>
                <input
                  type="text"
                  value={remittanceVerificationEvidence}
                  onChange={(e) => setRemittanceVerificationEvidence(e.target.value)}
                  placeholder="e.g. CBN-CR-LINE-20261118-01"
                  style={{ width: '100%', padding: '0.5rem', borderRadius: '6px', background: '#1E293B', color: '#FFF' }}
                />
              </div>

              <div>
                <label style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', display: 'block', marginBottom: '4px' }}>
                  Target Assessment ID (Optional)
                </label>
                <input
                  type="text"
                  value={remittanceTargetAssessmentId}
                  onChange={(e) => setRemittanceTargetAssessmentId(e.target.value)}
                  placeholder="Assessment UUID to allocate recovery"
                  style={{ width: '100%', padding: '0.5rem', borderRadius: '6px', background: '#1E293B', color: '#FFF' }}
                />
              </div>

              <div>
                <label style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', display: 'block', marginBottom: '4px' }}>
                  Verification Notes (Optional)
                </label>
                <input
                  type="text"
                  value={remittanceVerifyNotes}
                  onChange={(e) => setRemittanceVerifyNotes(e.target.value)}
                  placeholder="Optional operator verification notes"
                  style={{ width: '100%', padding: '0.5rem', borderRadius: '6px', background: '#1E293B', color: '#FFF' }}
                />
              </div>

              <div style={{ borderTop: '1px solid rgba(255, 255, 255, 0.1)', paddingTop: '0.75rem' }}>
                <label style={{ fontSize: '0.8rem', color: '#F87171', display: 'block', marginBottom: '4px' }}>
                  Rejection Reason (If rejecting claim)
                </label>
                <input
                  type="text"
                  value={remitRejectReason}
                  onChange={(e) => setRemitRejectReason(e.target.value)}
                  placeholder="Reason if credit not verified in bank statement"
                  style={{ width: '100%', padding: '0.5rem', borderRadius: '6px', background: '#1E293B', color: '#FFF' }}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.75rem', marginTop: '1rem' }}>
                <button
                  type="button"
                  onClick={() => handleVerifyRemittance(true)}
                  style={{ padding: '0.5rem 1rem', borderRadius: '6px', background: 'rgba(239, 68, 68, 0.2)', color: '#F87171', border: '1px solid #EF4444', cursor: 'pointer' }}
                >
                  Reject Claim
                </button>
                <div style={{ display: 'flex', gap: '0.5rem' }}>
                  <button onClick={() => setRemittanceVerifyModalOpen(false)} className="btn-secondary">Cancel</button>
                  <button onClick={() => handleVerifyRemittance(false)} className="btn-primary">Verify & Allocate</button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
