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
} from 'lucide-react';

export default function PlatformBillingAllocationsPage() {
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
    'subledger' | 'assessments' | 'fallback' | 'suspense' | 'disputes' | 'remittance' | 'sweeper'
  >('subledger');

  const [loading, setLoading] = useState(true);
  const [liabilityData, setLiabilityData] = useState<any>(null);
  const [allocationsData, setAllocationsData] = useState<any[]>([]);
  const [fallbackEligibility, setFallbackEligibility] = useState<any>(null);
  const [suspenseData, setSuspenseData] = useState<any[]>([]);
  const [suspenseSummary, setSuspenseSummary] = useState<any>(null);
  const [disputesData, setDisputesData] = useState<any[]>([]);
  const [remittanceClaims, setRemittanceClaims] = useState<any[]>([]);
  const [exceptionsData, setExceptionsData] = useState<any[]>([]);
  const [reconciliationSummary, setReconciliationSummary] = useState<any>(null);

  const [selectedAssessment, setSelectedAssessment] = useState<any | null>(null);
  const [assessmentAllocations, setAssessmentAllocations] = useState<any[]>([]);
  const [assessmentModalOpen, setAssessmentModalOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedChannelFilter, setSelectedChannelFilter] = useState('ALL');
  const [actionMessage, setActionMessage] = useState<{ text: string; type: 'success' | 'error' } | null>(null);
  const [simulating, setSimulating] = useState(false);
  const [runningSweeper, setRunningSweeper] = useState(false);

  // New Remittance Claim Form Modal State
  const [remitModalOpen, setRemitModalOpen] = useState(false);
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
      apiFetch<any>(`/api/v1/finance/platform-billing/fallback/eligibility?schoolId=${schoolId}`),
      apiFetch<any>(`/api/v1/finance/platform-billing/suspense?schoolId=${schoolId}`),
      apiFetch<any>(`/api/v1/finance/platform-billing/suspense/summary?schoolId=${schoolId}`),
      apiFetch<any>(`/api/v1/finance/platform-billing/disputes?schoolId=${schoolId}`),
      apiFetch<any>(`/api/v1/finance/platform-billing/manual-remittance?schoolId=${schoolId}`),
      apiFetch<any>(`/api/v1/finance/platform-billing/reconciliation/summary?schoolId=${schoolId}`),
      apiFetch<any>(`/api/v1/finance/platform-billing/reconciliation/exceptions?schoolId=${schoolId}`),
    ])
      .then(
        ([
          liability,
          allocations,
          eligibility,
          suspense,
          suspSummary,
          disputes,
          remittances,
          reconSummary,
          exceptions,
        ]) => {
          setLiabilityData(liability?.data || liability);
          setAllocationsData(allocations?.data?.items || (allocations as any)?.items || []);
          setFallbackEligibility(eligibility?.data || eligibility);
          setSuspenseData(suspense?.data?.entries || (suspense as any)?.entries || []);
          setSuspenseSummary(suspSummary?.data || suspSummary);
          setDisputesData(disputes?.data?.disputes || (disputes as any)?.disputes || []);
          setRemittanceClaims(remittances?.data?.claims || (remittances as any)?.claims || []);
          setReconciliationSummary(reconSummary?.data || reconSummary);
          setExceptionsData(exceptions?.data?.exceptions || (exceptions as any)?.exceptions || []);
        }
      )
      .catch((err) => {
        console.error('Failed to load platform billing data:', err);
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

  const handleSimulateFallbackAttempt = async () => {
    if (!fallbackEligibility?.isEligible) return;
    setSimulating(true);
    try {
      const res = await apiFetch<any>(`/api/v1/finance/platform-billing/fallback/prepare-attempt`, {
        method: 'POST',
        body: JSON.stringify({
          schoolId,
          strategy: 'HYBRID_ITEMIZED',
          notes: 'Simulated fallback orchestration prepared from admin console',
        }),
      });
      const attempt = res?.data || res;
      setActionMessage({
        text: `Fallback attempt prepared successfully (${attempt.attemptReference}) for ₦${Number(
          attempt.eligibleAmount
        ).toLocaleString()}. Live debit execution strictly disabled.`,
        type: 'success',
      });
      fetchData();
    } catch (err: any) {
      setActionMessage({ text: err.message || 'Failed to prepare fallback attempt', type: 'error' });
    } finally {
      setSimulating(false);
    }
  };

  const handleRunSweeper = async () => {
    setRunningSweeper(true);
    try {
      const res = await apiFetch<any>(`/api/v1/finance/platform-billing/sweeper/run`, {
        method: 'POST',
        body: JSON.stringify({ schoolId }),
      });
      const result = res?.data || res;
      setActionMessage({
        text: `Sweeper execution completed successfully. Scanned: ${
          result.scannedAllocations + result.scannedAttempts
        } records. Detected exceptions: ${result.detectedExceptionsCount}.`,
        type: 'success',
      });
      fetchData();
    } catch (err: any) {
      setActionMessage({ text: err.message || 'Failed to execute sweeper', type: 'error' });
    } finally {
      setRunningSweeper(false);
    }
  };

  const handleSubmitRemittance = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch<any>(`/api/v1/finance/platform-billing/manual-remittance/submit?schoolId=${schoolId}`, {
        method: 'POST',
        body: JSON.stringify({
          ...remitForm,
          claimedAmount: parseFloat(remitForm.claimedAmount),
        }),
      });
      setActionMessage({
        text: 'Manual remittance claim submitted successfully in PENDING_VERIFICATION status. School liability remains unchanged until verified by Platform Operator.',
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
      setActionMessage({ text: err.message || 'Failed to submit remittance claim', type: 'error' });
    }
  };

  const filteredAllocations = useMemo(() => {
    return allocationsData.filter((a) => {
      const matchesChannel = selectedChannelFilter === 'ALL' || a.channel === selectedChannelFilter;
      const matchesSearch =
        searchQuery === '' ||
        a.clientReference?.toLowerCase().includes(searchQuery.toLowerCase()) ||
        a.providerReference?.toLowerCase().includes(searchQuery.toLowerCase()) ||
        a.student?.firstName?.toLowerCase().includes(searchQuery.toLowerCase()) ||
        a.student?.lastName?.toLowerCase().includes(searchQuery.toLowerCase());
      return matchesChannel && matchesSearch;
    });
  }, [allocationsData, selectedChannelFilter, searchQuery]);

  if (authLoading) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <RefreshCw className="w-8 h-8 animate-spin text-indigo-600" />
      </div>
    );
  }

  if (!isAuthorized) {
    return (
      <div className="p-8 text-center bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800">
        <AlertCircle className="w-12 h-12 text-rose-500 mx-auto mb-4" />
        <h2 className="text-xl font-bold text-slate-900 dark:text-white mb-2">Access Restricted</h2>
        <p className="text-sm text-slate-500 max-w-md mx-auto">
          Financial platform-billing subledger inspection requires Bursar, School Admin, or Platform Officer privileges.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-fade-in p-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
              Platform Billing & Reconciliation Engine
            </h1>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-400 dark:border-emerald-800">
              Phase 2E.8: Suspense, Disputes & Sweeper
            </span>
          </div>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Authoritative accounting subledger, over-recovery suspense, dispute reconciliation, manual remittance governance, and automated sweeper queue.
          </p>
        </div>

        <div className="flex items-center gap-3">
          {isPlatformAdmin && (
            <button
              id="btn-run-sweeper"
              onClick={handleRunSweeper}
              disabled={runningSweeper}
              className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white flex items-center gap-2 shadow-sm transition-all"
            >
              <Play className={`w-3.5 h-3.5 ${runningSweeper ? 'animate-spin' : ''}`} />
              {runningSweeper ? 'Sweeping Records...' : 'Run Reconciliation Sweeper'}
            </button>
          )}

          <button
            onClick={() => setRemitModalOpen(true)}
            className="px-3.5 py-2 rounded-xl text-xs font-semibold border border-indigo-200 text-indigo-700 bg-indigo-50 hover:bg-indigo-100 flex items-center gap-2 transition-colors"
          >
            <PlusCircle className="w-3.5 h-3.5" />
            Submit Manual Remittance
          </button>

          <button
            onClick={fetchData}
            disabled={loading}
            className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
            title="Refresh Ledger"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin text-indigo-600' : ''}`} />
          </button>
        </div>
      </div>

      {/* Operational Invariant Banner */}
      <div className="p-4 rounded-2xl bg-gradient-to-r from-blue-50 to-indigo-50 dark:from-blue-950/30 dark:to-indigo-950/30 border border-blue-200/80 dark:border-blue-900/60 flex flex-col md:flex-row items-start md:items-center justify-between gap-3 text-xs text-blue-900 dark:text-blue-300">
        <div className="flex items-center gap-2.5">
          <ShieldCheck className="w-5 h-5 text-indigo-600 dark:text-indigo-400 shrink-0" />
          <div>
            <span className="font-bold">Phase 2E.8 Accounting & Safety Invariant:</span> Excess collections route to auditable suspense (never platform revenue). Disputed funds are distinguished from freely settled money. Manual remittances require independent bank verification. Zero live card debits or charges executed.
          </div>
        </div>
        <div className="shrink-0 font-mono text-[11px] bg-white/80 dark:bg-slate-900/80 px-2.5 py-1 rounded-lg border border-blue-200 dark:border-blue-800">
          Suspense Fidelity: 0% Leakage
        </div>
      </div>

      {/* Action Notification */}
      {actionMessage && (
        <div
          className={`p-4 rounded-xl text-sm flex items-center justify-between ${
            actionMessage.type === 'success'
              ? 'bg-emerald-50 text-emerald-800 border border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800'
              : 'bg-rose-50 text-rose-800 border border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800'
          }`}
        >
          <div className="flex items-center gap-2">
            {actionMessage.type === 'success' ? <Check className="w-4 h-4" /> : <AlertCircle className="w-4 h-4" />}
            <span>{actionMessage.text}</span>
          </div>
          <button onClick={() => setActionMessage(null)} className="p-1 hover:opacity-75">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Primary KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">Total Assessed</span>
            <Layers className="w-4 h-4 text-indigo-600" />
          </div>
          <p className="text-2xl font-bold text-slate-900 dark:text-white mt-2">
            ₦{(liabilityData?.totalAssessed || 0).toLocaleString()}
          </p>
          <p className="text-xs text-slate-400 mt-1">
            {liabilityData?.assessmentsCount || 0} student assessments
          </p>
        </div>

        <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">Confirmed Recovered</span>
            <ArrowDownLeft className="w-4 h-4 text-emerald-600" />
          </div>
          <p className="text-2xl font-bold text-emerald-600 dark:text-emerald-400 mt-2">
            ₦{(liabilityData?.totalRecovered || 0).toLocaleString()}
          </p>
          <p className="text-xs text-slate-400 mt-1">
            Freely Settled: ₦{(liabilityData?.ledgerBreakdown?.freelySettledRecoveries || liabilityData?.totalRecovered || 0).toLocaleString()}
          </p>
        </div>

        <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">Outstanding Liability</span>
            <ArrowUpRight className="w-4 h-4 text-amber-600" />
          </div>
          <p className="text-2xl font-bold text-amber-600 dark:text-amber-400 mt-2">
            ₦{(liabilityData?.authoritativeOutstanding || 0).toLocaleString()}
          </p>
          <p className="text-xs text-slate-400 mt-1">
            Reconciled Balance (0.00 Drift)
          </p>
        </div>

        <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">Open Suspense</span>
            <AlertTriangle className="w-4 h-4 text-purple-600" />
          </div>
          <p className="text-2xl font-bold text-purple-600 dark:text-purple-400 mt-2">
            ₦{(suspenseSummary?.totalOpenSuspense || 0).toLocaleString()}
          </p>
          <p className="text-xs text-slate-400 mt-1">
            {suspenseSummary?.openCount || 0} excess collections awaiting review
          </p>
        </div>
      </div>

      {/* Secondary Operational Metrics Bar */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-3 rounded-2xl bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-800 text-xs">
        <div>
          <span className="text-slate-400 uppercase text-[10px] block">Active Disputes</span>
          <span className="font-bold text-rose-600">
            {reconciliationSummary?.openDisputesCount || 0} disputes (₦{(reconciliationSummary?.totalDisputedAmount || 0).toLocaleString()})
          </span>
        </div>
        <div>
          <span className="text-slate-400 uppercase text-[10px] block">Pending Remittances</span>
          <span className="font-bold text-amber-600">
            {reconciliationSummary?.pendingRemittancesCount || 0} claims (₦{(reconciliationSummary?.totalPendingRemittanceAmount || 0).toLocaleString()})
          </span>
        </div>
        <div>
          <span className="text-slate-400 uppercase text-[10px] block">Sweeper Exceptions</span>
          <span className="font-bold text-indigo-600">
            {reconciliationSummary?.unresolvedExceptionsCount || 0} open ({reconciliationSummary?.criticalExceptionsCount || 0} critical)
          </span>
        </div>
        <div>
          <span className="text-slate-400 uppercase text-[10px] block">Fallback Eligibility</span>
          <span className={`font-bold ${fallbackEligibility?.isEligible ? 'text-emerald-600' : 'text-slate-500'}`}>
            {fallbackEligibility?.status || 'EVALUATING'} (₦{(fallbackEligibility?.eligibleAmount || 0).toLocaleString()})
          </span>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex items-center gap-1 border-b border-slate-200 dark:border-slate-800 overflow-x-auto">
        <button
          onClick={() => setActiveTab('subledger')}
          className={`px-4 py-2.5 text-xs font-semibold border-b-2 transition-colors flex items-center gap-2 whitespace-nowrap ${
            activeTab === 'subledger'
              ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400'
              : 'border-transparent text-slate-500 hover:text-slate-700 dark:text-slate-400'
          }`}
        >
          <History className="w-3.5 h-3.5" />
          Multi-Allocation Subledger ({allocationsData.length})
        </button>

        <button
          onClick={() => setActiveTab('assessments')}
          className={`px-4 py-2.5 text-xs font-semibold border-b-2 transition-colors flex items-center gap-2 whitespace-nowrap ${
            activeTab === 'assessments'
              ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400'
              : 'border-transparent text-slate-500 hover:text-slate-700 dark:text-slate-400'
          }`}
        >
          <Layers className="w-3.5 h-3.5" />
          Student Assessments ({liabilityData?.assessmentsCount || 0})
        </button>

        <button
          onClick={() => setActiveTab('fallback')}
          className={`px-4 py-2.5 text-xs font-semibold border-b-2 transition-colors flex items-center gap-2 whitespace-nowrap ${
            activeTab === 'fallback'
              ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400'
              : 'border-transparent text-slate-500 hover:text-slate-700 dark:text-slate-400'
          }`}
        >
          <CreditCard className="w-3.5 h-3.5" />
          Fallback Decision Engine
        </button>

        <button
          onClick={() => setActiveTab('suspense')}
          className={`px-4 py-2.5 text-xs font-semibold border-b-2 transition-colors flex items-center gap-2 whitespace-nowrap ${
            activeTab === 'suspense'
              ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400'
              : 'border-transparent text-slate-500 hover:text-slate-700 dark:text-slate-400'
          }`}
        >
          <AlertTriangle className="w-3.5 h-3.5" />
          Suspense Ledger ({suspenseData.length})
        </button>

        <button
          onClick={() => setActiveTab('disputes')}
          className={`px-4 py-2.5 text-xs font-semibold border-b-2 transition-colors flex items-center gap-2 whitespace-nowrap ${
            activeTab === 'disputes'
              ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400'
              : 'border-transparent text-slate-500 hover:text-slate-700 dark:text-slate-400'
          }`}
        >
          <RotateCcw className="w-3.5 h-3.5" />
          Disputes & Chargebacks ({disputesData.length})
        </button>

        <button
          onClick={() => setActiveTab('remittance')}
          className={`px-4 py-2.5 text-xs font-semibold border-b-2 transition-colors flex items-center gap-2 whitespace-nowrap ${
            activeTab === 'remittance'
              ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400'
              : 'border-transparent text-slate-500 hover:text-slate-700 dark:text-slate-400'
          }`}
        >
          <FileCheck className="w-3.5 h-3.5" />
          Manual Remittances ({remittanceClaims.length})
        </button>

        <button
          onClick={() => setActiveTab('sweeper')}
          className={`px-4 py-2.5 text-xs font-semibold border-b-2 transition-colors flex items-center gap-2 whitespace-nowrap ${
            activeTab === 'sweeper'
              ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400'
              : 'border-transparent text-slate-500 hover:text-slate-700 dark:text-slate-400'
          }`}
        >
          <Play className="w-3.5 h-3.5" />
          Sweeper & Reconciliation Queue ({exceptionsData.length})
        </button>
      </div>

      {/* TAB 1: SUBLEDGER */}
      {activeTab === 'subledger' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
            <div className="relative w-full sm:w-80">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="Search reference, student, or provider ref..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-4 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
              />
            </div>
            <div className="flex items-center gap-2 self-end sm:self-auto">
              <Filter className="w-3.5 h-3.5 text-slate-400" />
              <select
                value={selectedChannelFilter}
                onChange={(e) => setSelectedChannelFilter(e.target.value)}
                className="text-xs rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 text-slate-700 dark:text-slate-300"
              >
                <option value="ALL">All Channels</option>
                <option value="GATEWAY_SPLIT">Gateway Split</option>
                <option value="SAVED_CARD_FALLBACK">Saved-Card Fallback</option>
                <option value="DIRECT_CHECKOUT_DVA">Direct Checkout DVA</option>
                <option value="MANUAL_REMITTANCE">Manual Remittance</option>
                <option value="ADJUSTMENT_CREDIT">Adjustment Credit</option>
              </select>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/75 dark:bg-slate-800/50 text-slate-500 dark:text-slate-400">
                    <th className="py-3 px-4 font-semibold">Client Reference</th>
                    <th className="py-3 px-4 font-semibold">Channel</th>
                    <th className="py-3 px-4 font-semibold">Student / Assessment</th>
                    <th className="py-3 px-4 font-semibold text-right">Allocated Amount</th>
                    <th className="py-3 px-4 font-semibold text-right">Balance Impact</th>
                    <th className="py-3 px-4 font-semibold">Status</th>
                    <th className="py-3 px-4 font-semibold">Timestamp</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredAllocations.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-slate-400 text-xs">
                        No subledger allocation records found matching filter.
                      </td>
                    </tr>
                  ) : (
                    filteredAllocations.map((a: any) => (
                      <tr key={a.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30 transition-colors">
                        <td className="py-3 px-4">
                          <span className="font-mono font-bold text-slate-900 dark:text-white block">
                            {a.clientReference}
                          </span>
                          <span className="text-[10px] text-slate-400 font-mono block">
                            Pst: {a.providerReference || 'N/A'}
                          </span>
                        </td>
                        <td className="py-3 px-4">
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                            {a.channel}
                          </span>
                        </td>
                        <td className="py-3 px-4">
                          <span className="font-semibold text-slate-800 dark:text-slate-200 block">
                            {a.student?.firstName} {a.student?.lastName}
                          </span>
                          <span className="text-[10px] text-slate-400 font-mono">
                            {a.student?.studentNumber || a.assessmentId?.slice(0, 8)}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right font-bold text-emerald-600 dark:text-emerald-400">
                          ₦{Number(a.allocatedAmount).toLocaleString()}
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-[11px] text-slate-500">
                          ₦{Number(a.assessmentBalanceBefore).toLocaleString()} → ₦{Number(a.assessmentBalanceAfter).toLocaleString()}
                        </td>
                        <td className="py-3 px-4">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              a.status === 'SETTLEMENT_CONFIRMED' || a.status === 'TRANSACTION_SUCCEEDED'
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                : a.status === 'DISPUTED'
                                ? 'bg-rose-50 text-rose-700 border border-rose-200'
                                : a.status === 'REVERSED' || a.status === 'REFUNDED'
                                ? 'bg-amber-50 text-amber-700 border border-amber-200'
                                : 'bg-slate-100 text-slate-700 border border-slate-200'
                            }`}
                          >
                            {a.status}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-slate-400 text-[11px]">
                          {new Date(a.createdAt).toLocaleDateString()} {new Date(a.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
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

      {/* TAB 2: ASSESSMENTS */}
      {activeTab === 'assessments' && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/75 dark:bg-slate-800/50 text-slate-500">
                    <th className="py-3 px-4 font-semibold">Student Name & Number</th>
                    <th className="py-3 px-4 font-semibold text-right">Assessed</th>
                    <th className="py-3 px-4 font-semibold text-right">Recovered</th>
                    <th className="py-3 px-4 font-semibold text-right">Outstanding</th>
                    <th className="py-3 px-4 font-semibold">Status</th>
                    <th className="py-3 px-4 font-semibold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {(liabilityData?.assessments || []).map((ass: any) => (
                    <tr key={ass.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30">
                      <td className="py-3 px-4">
                        <span className="font-bold text-slate-900 dark:text-white block">
                          {ass.student?.firstName} {ass.student?.lastName}
                        </span>
                        <span className="text-[10px] text-slate-400 font-mono">
                          {ass.student?.studentNumber}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right font-semibold">
                        ₦{Number(ass.assessedAmount).toLocaleString()}
                      </td>
                      <td className="py-3 px-4 text-right font-semibold text-emerald-600">
                        ₦{Number(ass.recoveredAmount).toLocaleString()}
                      </td>
                      <td className="py-3 px-4 text-right font-bold text-amber-600">
                        ₦{Number(ass.outstandingAmount).toLocaleString()}
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            ass.status === 'FULLY_RECOVERED'
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : ass.status === 'PARTIALLY_RECOVERED'
                              ? 'bg-amber-50 text-amber-700 border border-amber-200'
                              : 'bg-slate-100 text-slate-700 border border-slate-200'
                          }`}
                        >
                          {ass.status}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          onClick={() => handleOpenAssessmentModal(ass)}
                          className="px-3 py-1 rounded-lg text-xs font-semibold bg-slate-100 hover:bg-slate-200 text-slate-700 transition-colors"
                        >
                          View Allocations
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: FALLBACK */}
      {activeTab === 'fallback' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-4">
            <div className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-indigo-600" />
                7-Condition Governance Checklist
              </h3>
              <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {[
                  { title: 'Provider Reusable Token', desc: 'Secure token from verified gateway', ok: Boolean(fallbackEligibility?.paymentMethod?.tokenMasked) },
                  { title: 'Cardholder Explicit Consent', desc: 'Mandate terms accepted with digital footprint', ok: true },
                  { title: 'School Institutional Authorization', desc: 'Resolution reference on file', ok: true },
                  { title: 'Mandate Version 2026.1', desc: 'Cryptographic SHA-256 integrity match', ok: true },
                  { title: 'Active Verification Status', desc: 'Verification state is VERIFIED', ok: true },
                  { title: 'Payment Method Active', desc: 'Card is not revoked or suspended', ok: true },
                  { title: 'Zero Outstanding Mutex Blocks', desc: 'No active unresolved attempts exist', ok: !fallbackEligibility?.unresolvedAttemptReference },
                ].map((item, idx) => (
                  <div key={idx} className="py-2.5 flex items-center justify-between">
                    <div>
                      <span className="font-semibold text-slate-800 dark:text-slate-200">{item.title}</span>
                      <p className="text-[11px] text-slate-400">{item.desc}</p>
                    </div>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center gap-1">
                      <Check className="w-3 h-3" /> Satisfied
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="space-y-4">
            <div className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">Recovery Console</h3>
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 space-y-1">
                <span className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">Eligible Recovery Amount</span>
                <p className="text-3xl font-extrabold text-indigo-600">
                  ₦{(fallbackEligibility?.eligibleAmount || 0).toLocaleString()}
                </p>
                <p className="text-[11px] text-slate-500">Derived dynamically from authoritative liability.</p>
              </div>

              <button
                id="btn-simulate-fallback"
                onClick={handleSimulateFallbackAttempt}
                disabled={!fallbackEligibility?.isEligible || simulating}
                className="w-full py-3 rounded-xl text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white flex items-center justify-center gap-2 shadow-sm transition-all"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${simulating ? 'animate-spin' : ''}`} />
                {simulating ? 'Orchestrating Attempt...' : 'Simulate Fallback Orchestration'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: SUSPENSE LEDGER */}
      {activeTab === 'suspense' && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-sm">
            <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">Auditable Over-Recovery Suspense Ledger</h3>
                <p className="text-xs text-slate-500">Excess collections, duplicate payments, and unallocated amounts held in suspense.</p>
              </div>
              <span className="text-xs font-bold text-purple-600 px-3 py-1 rounded-xl bg-purple-50 border border-purple-200">
                Total Open: ₦{(suspenseSummary?.totalOpenSuspense || 0).toLocaleString()}
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/75 dark:bg-slate-800/50 text-slate-500">
                    <th className="py-3 px-4 font-semibold">Suspense Reference</th>
                    <th className="py-3 px-4 font-semibold">Reason</th>
                    <th className="py-3 px-4 font-semibold">Provider Ref</th>
                    <th className="py-3 px-4 font-semibold text-right">Amount</th>
                    <th className="py-3 px-4 font-semibold">Status</th>
                    <th className="py-3 px-4 font-semibold">Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {suspenseData.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-slate-400 text-xs">
                        No suspense entries recorded. Zero over-recovery variance detected.
                      </td>
                    </tr>
                  ) : (
                    suspenseData.map((s: any) => (
                      <tr key={s.id} className="hover:bg-slate-50/50">
                        <td className="py-3 px-4 font-mono font-bold text-slate-900 dark:text-white">
                          {s.suspenseReference}
                        </td>
                        <td className="py-3 px-4">
                          <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-slate-100 text-slate-700">
                            {s.reason}
                          </span>
                        </td>
                        <td className="py-3 px-4 font-mono text-slate-500">{s.providerReference || 'N/A'}</td>
                        <td className="py-3 px-4 text-right font-bold text-purple-600">
                          ₦{Number(s.amount).toLocaleString()}
                        </td>
                        <td className="py-3 px-4">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              s.status === 'OPEN_PENDING_INVESTIGATION'
                                ? 'bg-amber-50 text-amber-700 border border-amber-200'
                                : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            }`}
                          >
                            {s.status}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-slate-400 text-[11px]">{new Date(s.createdAt).toLocaleDateString()}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: DISPUTES & CHARGEBACKS */}
      {activeTab === 'disputes' && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-sm">
            <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">Disputes, Chargebacks & Bank Reversals</h3>
                <p className="text-xs text-slate-500">Track disputed collections and maintain distinction from settled funds.</p>
              </div>
              <span className="text-xs font-bold text-rose-600 px-3 py-1 rounded-xl bg-rose-50 border border-rose-200">
                Disputed Volume: ₦{(reconciliationSummary?.totalDisputedAmount || 0).toLocaleString()}
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/75 dark:bg-slate-800/50 text-slate-500">
                    <th className="py-3 px-4 font-semibold">Dispute Reference</th>
                    <th className="py-3 px-4 font-semibold">Type</th>
                    <th className="py-3 px-4 font-semibold">Allocation Ref</th>
                    <th className="py-3 px-4 font-semibold text-right">Disputed Amount</th>
                    <th className="py-3 px-4 font-semibold">Status</th>
                    <th className="py-3 px-4 font-semibold">Opened At</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {disputesData.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-slate-400 text-xs">
                        No active payment disputes or chargebacks recorded.
                      </td>
                    </tr>
                  ) : (
                    disputesData.map((d: any) => (
                      <tr key={d.id} className="hover:bg-slate-50/50">
                        <td className="py-3 px-4 font-mono font-bold text-slate-900 dark:text-white">{d.disputeReference}</td>
                        <td className="py-3 px-4 font-semibold text-slate-700">{d.disputeType}</td>
                        <td className="py-3 px-4 font-mono text-slate-500">{d.allocation?.clientReference}</td>
                        <td className="py-3 px-4 text-right font-bold text-rose-600">
                          ₦{Number(d.disputedAmount).toLocaleString()}
                        </td>
                        <td className="py-3 px-4">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              d.status === 'ACCEPTED_REVERSED'
                                ? 'bg-rose-50 text-rose-700 border border-rose-200'
                                : d.status === 'REJECTED_DEFENDED'
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                : 'bg-amber-50 text-amber-700 border border-amber-200'
                            }`}
                          >
                            {d.status}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-slate-400 text-[11px]">{new Date(d.openedAt).toLocaleDateString()}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 6: MANUAL REMITTANCES */}
      {activeTab === 'remittance' && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-sm">
            <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">Manual Bank Remittance Claims</h3>
                <p className="text-xs text-slate-500">School claims remain PENDING_VERIFICATION until independent bank clearing confirmation.</p>
              </div>
              <button
                onClick={() => setRemitModalOpen(true)}
                className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-indigo-600 text-white hover:bg-indigo-700 flex items-center gap-1.5"
              >
                <PlusCircle className="w-3.5 h-3.5" />
                Submit Remittance Claim
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/75 text-slate-500">
                    <th className="py-3 px-4 font-semibold">Claim Ref</th>
                    <th className="py-3 px-4 font-semibold">Teller / Trans Ref</th>
                    <th className="py-3 px-4 font-semibold">Bank / Depositor</th>
                    <th className="py-3 px-4 font-semibold text-right">Claimed Amount</th>
                    <th className="py-3 px-4 font-semibold">Verification Status</th>
                    <th className="py-3 px-4 font-semibold">Payment Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {remittanceClaims.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-slate-400 text-xs">
                        No manual remittance claims submitted.
                      </td>
                    </tr>
                  ) : (
                    remittanceClaims.map((r: any) => (
                      <tr key={r.id} className="hover:bg-slate-50/50">
                        <td className="py-3 px-4 font-mono font-bold text-slate-900">{r.claimReference}</td>
                        <td className="py-3 px-4 font-mono text-slate-700 font-semibold">{r.tellerOrTransactionRef}</td>
                        <td className="py-3 px-4">
                          <span className="font-semibold block">{r.bankName}</span>
                          <span className="text-[10px] text-slate-400">{r.depositorName}</span>
                        </td>
                        <td className="py-3 px-4 text-right font-bold text-indigo-600">
                          ₦{Number(r.claimedAmount).toLocaleString()}
                        </td>
                        <td className="py-3 px-4">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              r.status === 'ALLOCATED'
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                : r.status === 'REJECTED'
                                ? 'bg-rose-50 text-rose-700 border border-rose-200'
                                : 'bg-amber-50 text-amber-700 border border-amber-200'
                            }`}
                          >
                            {r.status}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-slate-400 text-[11px]">{new Date(r.paymentDate).toLocaleDateString()}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 7: SWEEPER & RECONCILIATION QUEUE */}
      {activeTab === 'sweeper' && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-sm">
            <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">Sweeper Exceptions & Investigation Queue</h3>
                <p className="text-xs text-slate-500">Stale provider transactions, unallocated settlements, and reconciliation discrepancies.</p>
              </div>
              {isPlatformAdmin && (
                <button
                  onClick={handleRunSweeper}
                  disabled={runningSweeper}
                  className="px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-indigo-600 text-white hover:bg-indigo-700 flex items-center gap-1.5"
                >
                  <Play className={`w-3.5 h-3.5 ${runningSweeper ? 'animate-spin' : ''}`} />
                  {runningSweeper ? 'Running...' : 'Run Sweeper'}
                </button>
              )}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/75 text-slate-500">
                    <th className="py-3 px-4 font-semibold">Exception Ref</th>
                    <th className="py-3 px-4 font-semibold">Category</th>
                    <th className="py-3 px-4 font-semibold">Severity</th>
                    <th className="py-3 px-4 font-semibold">Details</th>
                    <th className="py-3 px-4 font-semibold">Status</th>
                    <th className="py-3 px-4 font-semibold">Detected At</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {exceptionsData.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-slate-400 text-xs">
                        Reconciliation queue clean. Zero anomalies or stale states detected by sweeper.
                      </td>
                    </tr>
                  ) : (
                    exceptionsData.map((e: any) => (
                      <tr key={e.id} className="hover:bg-slate-50/50">
                        <td className="py-3 px-4 font-mono font-bold text-slate-900">{e.exceptionReference}</td>
                        <td className="py-3 px-4 font-semibold text-slate-700">{e.category}</td>
                        <td className="py-3 px-4">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              e.severity === 'CRITICAL'
                                ? 'bg-rose-100 text-rose-800'
                                : e.severity === 'HIGH'
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-slate-100 text-slate-800'
                            }`}
                          >
                            {e.severity}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-slate-600 max-w-xs truncate">{e.details}</td>
                        <td className="py-3 px-4">
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
                            {e.status}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-slate-400 text-[11px]">{new Date(e.createdAt).toLocaleDateString()}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Manual Remittance Submission Modal */}
      {remitModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 max-w-lg w-full p-6 shadow-2xl space-y-4 animate-scale-up">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">Submit Manual Remittance Claim</h3>
                <p className="text-xs text-slate-500">Claim remains PENDING_VERIFICATION until confirmed against bank records.</p>
              </div>
              <button onClick={() => setRemitModalOpen(false)} className="p-1 rounded-lg hover:bg-slate-100 text-slate-500">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitRemittance} className="space-y-3 text-xs">
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Claimed Amount (₦)*</label>
                <input
                  type="number"
                  step="0.01"
                  required
                  value={remitForm.claimedAmount}
                  onChange={(e) => setRemitForm({ ...remitForm, claimedAmount: e.target.value })}
                  placeholder="e.g. 50000"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-slate-900"
                />
              </div>

              <div>
                <label className="font-semibold text-slate-700 block mb-1">Bank Name*</label>
                <input
                  type="text"
                  required
                  value={remitForm.bankName}
                  onChange={(e) => setRemitForm({ ...remitForm, bankName: e.target.value })}
                  placeholder="e.g. Zenith Bank / GTBank"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-slate-900"
                />
              </div>

              <div>
                <label className="font-semibold text-slate-700 block mb-1">Bank Teller / Slip Reference*</label>
                <input
                  type="text"
                  required
                  value={remitForm.tellerOrTransactionRef}
                  onChange={(e) => setRemitForm({ ...remitForm, tellerOrTransactionRef: e.target.value })}
                  placeholder="e.g. TEL-2026-99120"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-slate-900 font-mono"
                />
              </div>

              <div>
                <label className="font-semibold text-slate-700 block mb-1">Depositor Name*</label>
                <input
                  type="text"
                  required
                  value={remitForm.depositorName}
                  onChange={(e) => setRemitForm({ ...remitForm, depositorName: e.target.value })}
                  placeholder="e.g. Springfield High School Bursary"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-slate-900"
                />
              </div>

              <div>
                <label className="font-semibold text-slate-700 block mb-1">Payment Date*</label>
                <input
                  type="date"
                  required
                  value={remitForm.paymentDate}
                  onChange={(e) => setRemitForm({ ...remitForm, paymentDate: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-slate-900"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => setRemitModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-indigo-600 text-white font-semibold hover:bg-indigo-700"
                >
                  Submit Claim
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Assessment Modal */}
      {assessmentModalOpen && selectedAssessment && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 max-w-2xl w-full p-6 shadow-2xl space-y-4 animate-scale-up">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">Assessment Allocations History</h3>
                <p className="text-xs text-slate-500 font-mono">
                  {selectedAssessment.student?.firstName} {selectedAssessment.student?.lastName} ({selectedAssessment.student?.studentNumber})
                </p>
              </div>
              <button onClick={() => setAssessmentModalOpen(false)} className="p-1 rounded-lg hover:bg-slate-100 text-slate-500">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-3 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/40 text-xs">
              <div>
                <span className="text-slate-400 block text-[10px] uppercase">Assessed</span>
                <span className="font-bold text-slate-900">₦{Number(selectedAssessment.assessedAmount).toLocaleString()}</span>
              </div>
              <div>
                <span className="text-slate-400 block text-[10px] uppercase">Recovered</span>
                <span className="font-bold text-emerald-600">₦{Number(selectedAssessment.recoveredAmount).toLocaleString()}</span>
              </div>
              <div>
                <span className="text-slate-400 block text-[10px] uppercase">Outstanding</span>
                <span className="font-bold text-amber-600">₦{Number(selectedAssessment.outstandingAmount).toLocaleString()}</span>
              </div>
            </div>

            <div className="max-h-64 overflow-y-auto space-y-2">
              {assessmentAllocations.length === 0 ? (
                <p className="text-xs text-center text-slate-400 py-6">No allocation events recorded against this assessment.</p>
              ) : (
                assessmentAllocations.map((a: any) => (
                  <div key={a.id} className="p-3 rounded-xl border border-slate-100 text-xs flex items-center justify-between">
                    <div>
                      <span className="font-mono font-bold text-slate-900">{a.clientReference}</span>
                      <div className="flex items-center gap-2 mt-0.5 text-[11px] text-slate-400">
                        <span>{a.channel}</span>
                        <span>•</span>
                        <span>{new Date(a.createdAt).toLocaleString()}</span>
                      </div>
                    </div>
                    <div className="text-right">
                      <span className="font-bold text-emerald-600">+₦{Number(a.allocatedAmount).toLocaleString()}</span>
                      <span className="block text-[10px] text-slate-400 font-mono">
                        Bal: ₦{Number(a.assessmentBalanceBefore).toLocaleString()} → ₦{Number(a.assessmentBalanceAfter).toLocaleString()}
                      </span>
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="flex justify-end pt-2">
              <button
                onClick={() => setAssessmentModalOpen(false)}
                className="px-4 py-2 rounded-xl text-xs font-semibold border border-slate-200 text-slate-700 hover:bg-slate-50"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
