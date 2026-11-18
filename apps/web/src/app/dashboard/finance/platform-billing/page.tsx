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

  const isAuthorized = useMemo(() => {
    if (!user) return false;
    if (user.platformRole === 'SUPER_ADMIN' || user.platformRole === 'PLATFORM_OPERATOR') return true;
    const roles = (user.roles || []).map((r: any) => (typeof r === 'string' ? r : r.code));
    return (
      roles.includes('TENANT_ADMIN') ||
      roles.includes('SCHOOL_ADMIN') ||
      roles.includes('BURSAR') ||
      roles.includes('ACCOUNTANT')
    );
  }, [user]);

  const [activeTab, setActiveTab] = useState<'subledger' | 'assessments' | 'fallback'>('subledger');
  const [loading, setLoading] = useState(true);
  const [liabilityData, setLiabilityData] = useState<any>(null);
  const [allocationsData, setAllocationsData] = useState<any[]>([]);
  const [fallbackEligibility, setFallbackEligibility] = useState<any>(null);
  const [selectedAssessment, setSelectedAssessment] = useState<any | null>(null);
  const [assessmentAllocations, setAssessmentAllocations] = useState<any[]>([]);
  const [assessmentModalOpen, setAssessmentModalOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedChannelFilter, setSelectedChannelFilter] = useState('ALL');
  const [actionMessage, setActionMessage] = useState<{ text: string; type: 'success' | 'error' } | null>(null);
  const [simulating, setSimulating] = useState(false);

  const fetchData = useCallback(() => {
    if (!schoolId) return;
    setLoading(true);

    Promise.all([
      apiFetch<any>(`/api/v1/finance/platform-billing/liability?schoolId=${schoolId}`),
      apiFetch<any>(`/api/v1/finance/platform-billing/allocations?schoolId=${schoolId}&limit=100`),
      apiFetch<any>(`/api/v1/finance/platform-billing/fallback/eligibility?schoolId=${schoolId}`),
    ])
      .then(([liability, allocations, eligibility]) => {
        setLiabilityData(liability?.data || liability);
        setAllocationsData(allocations?.data?.items || (allocations as any)?.items || []);
        setFallbackEligibility(eligibility?.data || eligibility);
      })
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
        text: `Fallback attempt prepared successfully (${attempt.attemptReference}) for ₦${Number(attempt.eligibleAmount).toLocaleString()}. Live debit execution strictly disabled in Phase 2E.7.`,
        type: 'success',
      });
      fetchData();
    } catch (err: any) {
      setActionMessage({ text: err.message || 'Failed to prepare fallback attempt.', type: 'error' });
    } finally {
      setSimulating(false);
    }
  };

  const filteredAllocations = useMemo(() => {
    return allocationsData.filter((item) => {
      if (selectedChannelFilter !== 'ALL' && item.channel !== selectedChannelFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const clientRef = (item.clientReference || '').toLowerCase();
        const provRef = (item.providerReference || '').toLowerCase();
        const studentName = (
          (item.assessment?.student?.firstName || '') +
          ' ' +
          (item.assessment?.student?.lastName || '')
        ).toLowerCase();
        const studentNum = (item.assessment?.student?.studentNumber || '').toLowerCase();
        return (
          clientRef.includes(q) ||
          provRef.includes(q) ||
          studentName.includes(q) ||
          studentNum.includes(q)
        );
      }
      return true;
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
              Platform Billing & Multi-Allocation Subledger
            </h1>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-400 dark:border-emerald-800">
              Subledger Fidelity & Recovery Fallback
            </span>
          </div>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Authoritative accounting subledger for SchoolOS platform fee allocations, gateway recovery splits, and saved-card fallback orchestration.
          </p>
        </div>

        <div className="flex items-center gap-3">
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
            <span className="font-bold">Phase 2E.7 Architectural Guard:</span> Authoritative multi-allocation subledger with row-level mutex concurrency. All fallback attempts are decisioned against exact outstanding liabilities. Zero live card charges or debits are executed.
          </div>
        </div>
        <div className="shrink-0 font-mono text-[11px] bg-white/80 dark:bg-slate-900/80 px-2.5 py-1 rounded-lg border border-blue-200 dark:border-blue-800">
          Model Agnostic: 1:Many & Many:1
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

      {/* KPI Cards */}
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
            ₦{(liabilityData?.ledgerBreakdown?.totalConfirmedRecoveries || 0).toLocaleString()}
          </p>
          <p className="text-xs text-slate-400 mt-1">
            Across {liabilityData?.ledgerBreakdown?.allocationsCount || 0} allocation events
          </p>
        </div>

        <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">Authoritative Outstanding</span>
            <AlertCircle className="w-4 h-4 text-amber-600" />
          </div>
          <p className="text-2xl font-bold text-amber-600 dark:text-amber-400 mt-2">
            ₦{(liabilityData?.authoritativeOutstanding || 0).toLocaleString()}
          </p>
          <p className="text-xs text-slate-400 mt-1">
            Net current liability due to SchoolOS
          </p>
        </div>

        <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">Fallback Status</span>
            <CreditCard className="w-4 h-4 text-purple-600" />
          </div>
          <div className="mt-2 flex items-center gap-2">
            <span
              className={`px-2.5 py-1 rounded-full text-xs font-bold ${
                fallbackEligibility?.isEligible
                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300'
                  : 'bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-950/40 dark:text-amber-300'
              }`}
            >
              {fallbackEligibility?.status || 'EVALUATING'}
            </span>
          </div>
          <p className="text-xs text-slate-400 mt-1">
            Eligible amount: ₦{(fallbackEligibility?.eligibleAmount || 0).toLocaleString()}
          </p>
        </div>
      </div>

      {/* Tabs */}
      <div className="border-b border-slate-200 dark:border-slate-800 flex items-center gap-6">
        <button
          onClick={() => setActiveTab('subledger')}
          className={`pb-3 text-sm font-semibold transition-colors flex items-center gap-2 border-b-2 ${
            activeTab === 'subledger'
              ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400'
              : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
          }`}
        >
          <History className="w-4 h-4" />
          Multi-Allocation Subledger ({allocationsData.length})
        </button>

        <button
          onClick={() => setActiveTab('assessments')}
          className={`pb-3 text-sm font-semibold transition-colors flex items-center gap-2 border-b-2 ${
            activeTab === 'assessments'
              ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400'
              : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
          }`}
        >
          <Layers className="w-4 h-4" />
          Student Assessments ({liabilityData?.assessments?.length || 0})
        </button>

        <button
          onClick={() => setActiveTab('fallback')}
          className={`pb-3 text-sm font-semibold transition-colors flex items-center gap-2 border-b-2 ${
            activeTab === 'fallback'
              ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400'
              : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
          }`}
        >
          <Sliders className="w-4 h-4" />
          Fallback Decision Engine & Scorecard
        </button>
      </div>

      {/* TAB 1: SUBLEDGER */}
      {activeTab === 'subledger' && (
        <div className="space-y-4">
          {/* Filter Bar */}
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
            <div className="relative w-full sm:w-80">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search by client ref, provider ref, student..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div className="flex items-center gap-2 self-end sm:self-auto">
              <span className="text-xs text-slate-400">Channel:</span>
              <select
                value={selectedChannelFilter}
                onChange={(e) => setSelectedChannelFilter(e.target.value)}
                className="text-xs py-1.5 px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300"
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

          {/* Table */}
          <div className="overflow-x-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50/80 dark:bg-slate-800/40 text-slate-500 uppercase tracking-wider text-[11px] border-b border-slate-200 dark:border-slate-800">
                  <th className="py-3 px-4">Date / Time</th>
                  <th className="py-3 px-4">Client Reference</th>
                  <th className="py-3 px-4">Student / Assessment</th>
                  <th className="py-3 px-4">Channel & Type</th>
                  <th className="py-3 px-4">Amount Allocated</th>
                  <th className="py-3 px-4">Balance Impact</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Provider Ref</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60 font-mono text-slate-700 dark:text-slate-300">
                {filteredAllocations.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-8 text-center text-slate-400 font-sans">
                      No allocation records found matching criteria.
                    </td>
                  </tr>
                ) : (
                  filteredAllocations.map((alloc) => {
                    const isReversal = alloc.allocationType !== 'RECOVERY';
                    return (
                      <tr key={alloc.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/30 transition-colors">
                        <td className="py-3 px-4 whitespace-nowrap text-slate-500">
                          {new Date(alloc.createdAt).toLocaleString()}
                        </td>
                        <td className="py-3 px-4 font-bold text-slate-900 dark:text-white">
                          {alloc.clientReference}
                          {alloc.allocationBatchRef && (
                            <span className="block text-[10px] text-slate-400 font-normal">
                              Batch: {alloc.allocationBatchRef}
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 font-sans">
                          <div className="font-semibold text-slate-800 dark:text-slate-200">
                            {alloc.assessment?.student?.firstName} {alloc.assessment?.student?.lastName}
                          </div>
                          <div className="text-[10px] text-slate-400 font-mono">
                            {alloc.assessment?.student?.studentNumber}
                          </div>
                        </td>
                        <td className="py-3 px-4 font-sans">
                          <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                            {alloc.channel}
                          </span>
                          {isReversal && (
                            <span className="ml-1.5 px-2 py-0.5 rounded text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
                              {alloc.allocationType}
                            </span>
                          )}
                        </td>
                        <td className={`py-3 px-4 font-bold text-sm ${isReversal ? 'text-rose-600' : 'text-emerald-600'}`}>
                          {isReversal ? '-' : '+'}₦{Number(alloc.allocatedAmount).toLocaleString()}
                        </td>
                        <td className="py-3 px-4 text-xs font-mono text-slate-500">
                          ₦{Number(alloc.assessmentBalanceBefore).toLocaleString()} → ₦{Number(alloc.assessmentBalanceAfter).toLocaleString()}
                        </td>
                        <td className="py-3 px-4 font-sans">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              alloc.status === 'SETTLEMENT_CONFIRMED' || alloc.status === 'TRANSACTION_SUCCEEDED'
                                ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300 border border-emerald-200'
                                : alloc.status === 'REVERSED' || alloc.status === 'REFUNDED' || alloc.status === 'CHARGED_BACK'
                                ? 'bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300 border border-rose-200'
                                : 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300 border border-amber-200'
                            }`}
                          >
                            {alloc.status}
                          </span>
                        </td>
                        <td className="py-3 px-4 font-mono text-slate-400 text-[11px]">
                          {alloc.providerReference || '—'}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 2: ASSESSMENTS */}
      {activeTab === 'assessments' && (
        <div className="overflow-x-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50/80 dark:bg-slate-800/40 text-slate-500 uppercase tracking-wider text-[11px] border-b border-slate-200 dark:border-slate-800">
                <th className="py-3 px-4">Student</th>
                <th className="py-3 px-4">Category</th>
                <th className="py-3 px-4">Assessed Amount</th>
                <th className="py-3 px-4">Recovered Amount</th>
                <th className="py-3 px-4">Outstanding Balance</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Allocations</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60 font-mono text-slate-700 dark:text-slate-300">
              {(liabilityData?.assessments || []).map((a: any) => (
                <tr key={a.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/30 transition-colors">
                  <td className="py-3 px-4 font-sans">
                    <div className="font-semibold text-slate-900 dark:text-white">
                      {a.student?.firstName} {a.student?.lastName}
                    </div>
                    <div className="text-[11px] text-slate-400 font-mono">
                      {a.student?.studentNumber}
                    </div>
                  </td>
                  <td className="py-3 px-4 font-sans text-slate-600 dark:text-slate-400">
                    {a.studentCategory}
                  </td>
                  <td className="py-3 px-4 font-bold text-slate-900 dark:text-white">
                    ₦{Number(a.assessedAmount).toLocaleString()}
                  </td>
                  <td className="py-3 px-4 font-bold text-emerald-600">
                    ₦{Number(a.recoveredAmount).toLocaleString()}
                  </td>
                  <td className="py-3 px-4 font-bold text-amber-600">
                    ₦{Number(a.outstandingAmount).toLocaleString()}
                  </td>
                  <td className="py-3 px-4 font-sans">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        a.status === 'FULLY_RECOVERED'
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : a.status === 'PARTIALLY_RECOVERED'
                          ? 'bg-blue-50 text-blue-700 border border-blue-200'
                          : 'bg-amber-50 text-amber-700 border border-amber-200'
                      }`}
                    >
                      {a.status}
                    </span>
                  </td>
                  <td className="py-3 px-4 font-sans text-slate-500">
                    {a.allocations?.length || 0} events
                  </td>
                  <td className="py-3 px-4 text-right font-sans">
                    <button
                      onClick={() => handleOpenAssessmentModal(a)}
                      className="px-3 py-1 rounded-lg text-xs font-semibold bg-indigo-50 text-indigo-700 hover:bg-indigo-100 dark:bg-indigo-950/40 dark:text-indigo-300 transition-colors"
                    >
                      View Allocations
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* TAB 3: FALLBACK ENGINE & SCORECARD */}
      {activeTab === 'fallback' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Left 2 Cols: Eligibility Checklist */}
          <div className="lg:col-span-2 space-y-4">
            <div className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
              <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-indigo-600" />
                Phase 2E.6B Seven-Condition Governance Checklist
              </h2>
              <p className="text-xs text-slate-500">
                All 7 conditions must be satisfied simultaneously before any future fallback collection attempt can be prepared.
              </p>

              <div className="space-y-2.5">
                {[
                  {
                    num: 1,
                    title: 'Valid Provider Tokenization',
                    desc: 'Provider has returned a valid, reusable authorization token.',
                    ok: Boolean(fallbackEligibility?.paymentMethod?.last4),
                  },
                  {
                    num: 2,
                    title: 'Explicit Cardholder Consent',
                    desc: 'Cardholder submitted explicit digital consent for SchoolOS liability fallback.',
                    ok: !fallbackEligibility?.missingConditions?.some((c: string) => /consent/i.test(c)),
                  },
                  {
                    num: 3,
                    title: 'Institutional School Authorization',
                    desc: 'Board resolution or institutional authority reference formally recorded.',
                    ok: !fallbackEligibility?.missingConditions?.some((c: string) => /school authorization/i.test(c)),
                  },
                  {
                    num: 4,
                    title: 'Mandate Version 2026.1 Compliance',
                    desc: 'Governed strictly under approved mandate version 2026.1 text.',
                    ok: !fallbackEligibility?.missingConditions?.some((c: string) => /mandate/i.test(c)),
                  },
                  {
                    num: 5,
                    title: 'Server-Side Token Verification',
                    desc: 'Token verified against provider adapter without test charge.',
                    ok: !fallbackEligibility?.missingConditions?.some((c: string) => /verified/i.test(c)),
                  },
                  {
                    num: 6,
                    title: 'Active, Non-Revoked Payment Method',
                    desc: 'Card instrument is in active standing (not revoked, suspended, or expired).',
                    ok: fallbackEligibility?.paymentMethod?.status === 'ACTIVE',
                  },
                  {
                    num: 7,
                    title: 'Zero Unresolved Transactions & Zero Restrictions',
                    desc: 'No earlier in-flight fallback attempt pending reconciliation.',
                    ok: !fallbackEligibility?.unresolvedAttemptReference,
                  },
                ].map((item) => (
                  <div
                    key={item.num}
                    className="p-3.5 rounded-xl border border-slate-100 dark:border-slate-800 flex items-start justify-between gap-3 bg-slate-50/50 dark:bg-slate-800/20"
                  >
                    <div className="flex items-start gap-3">
                      <span className="w-5 h-5 rounded-full bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300 flex items-center justify-center text-[10px] font-bold shrink-0 mt-0.5">
                        {item.num}
                      </span>
                      <div>
                        <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                          {item.title}
                        </p>
                        <p className="text-[11px] text-slate-500 mt-0.5">{item.desc}</p>
                      </div>
                    </div>
                    {item.ok ? (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center gap-1 shrink-0">
                        <Check className="w-3 h-3" /> Satisfied
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200 flex items-center gap-1 shrink-0">
                        <X className="w-3 h-3" /> Missing
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Right Col: Fallback Action Panel */}
          <div className="space-y-4">
            <div className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Recovery Orchestration Console
              </h3>

              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 space-y-2">
                <span className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">
                  Eligible Fallback Recovery Amount
                </span>
                <p className="text-3xl font-extrabold text-indigo-600 dark:text-indigo-400">
                  ₦{(fallbackEligibility?.eligibleAmount || 0).toLocaleString()}
                </p>
                <p className="text-[11px] text-slate-500">
                  Derived strictly from current authoritative outstanding balance across{' '}
                  {fallbackEligibility?.targetAssessmentIds?.length || 0} student assessments.
                </p>
              </div>

              {fallbackEligibility?.paymentMethod && (
                <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 text-xs space-y-1">
                  <span className="text-[10px] uppercase font-bold text-slate-400">Target Card Instrument</span>
                  <div className="flex items-center justify-between font-mono font-semibold text-slate-800 dark:text-slate-200">
                    <span>{fallbackEligibility.paymentMethod.cardBrand} •••• {fallbackEligibility.paymentMethod.last4}</span>
                    <span className="text-[10px] font-sans px-2 py-0.5 rounded bg-indigo-50 text-indigo-700">
                      {fallbackEligibility.paymentMethod.ownershipType}
                    </span>
                  </div>
                </div>
              )}

              {fallbackEligibility?.missingConditions?.length > 0 && (
                <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 dark:bg-amber-950/30 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-300 space-y-1">
                  <div className="font-bold flex items-center gap-1.5">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>Ineligibility Notice</span>
                  </div>
                  <ul className="list-disc pl-4 space-y-0.5 text-[11px]">
                    {fallbackEligibility.missingConditions.map((cond: string, idx: number) => (
                      <li key={idx}>{cond}</li>
                    ))}
                  </ul>
                </div>
              )}

              <button
                id="btn-simulate-fallback"
                onClick={handleSimulateFallbackAttempt}
                disabled={!fallbackEligibility?.isEligible || simulating}
                className={`w-full py-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 shadow-sm transition-all ${
                  fallbackEligibility?.isEligible
                    ? 'bg-indigo-600 hover:bg-indigo-700 text-white shadow-indigo-600/20'
                    : 'bg-slate-100 text-slate-400 border border-slate-200 cursor-not-allowed'
                }`}
              >
                <RefreshCw className={`w-3.5 h-3.5 ${simulating ? 'animate-spin' : ''}`} />
                {simulating ? 'Orchestrating Attempt...' : 'Simulate Fallback Orchestration'}
              </button>

              <p className="text-[10px] text-center text-slate-400">
                Phase 2E.7 boundary: Decisioning only. Generates attempt reference without dispatching live card debits.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Assessment Itemized Allocations Modal */}
      {assessmentModalOpen && selectedAssessment && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 max-w-2xl w-full p-6 shadow-2xl space-y-4 animate-scale-up">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Assessment Allocations History
                </h3>
                <p className="text-xs text-slate-500 font-mono">
                  {selectedAssessment.student?.firstName} {selectedAssessment.student?.lastName} ({selectedAssessment.student?.studentNumber})
                </p>
              </div>
              <button
                onClick={() => setAssessmentModalOpen(false)}
                className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-3 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/40 text-xs">
              <div>
                <span className="text-slate-400 block text-[10px] uppercase">Assessed</span>
                <span className="font-bold text-slate-900 dark:text-white">
                  ₦{Number(selectedAssessment.assessedAmount).toLocaleString()}
                </span>
              </div>
              <div>
                <span className="text-slate-400 block text-[10px] uppercase">Recovered</span>
                <span className="font-bold text-emerald-600">
                  ₦{Number(selectedAssessment.recoveredAmount).toLocaleString()}
                </span>
              </div>
              <div>
                <span className="text-slate-400 block text-[10px] uppercase">Outstanding</span>
                <span className="font-bold text-amber-600">
                  ₦{Number(selectedAssessment.outstandingAmount).toLocaleString()}
                </span>
              </div>
            </div>

            <div className="max-h-64 overflow-y-auto space-y-2">
              {assessmentAllocations.length === 0 ? (
                <p className="text-xs text-center text-slate-400 py-6">
                  No allocation events recorded against this assessment.
                </p>
              ) : (
                assessmentAllocations.map((a: any) => (
                  <div
                    key={a.id}
                    className="p-3 rounded-xl border border-slate-100 dark:border-slate-800 text-xs flex items-center justify-between"
                  >
                    <div>
                      <span className="font-mono font-bold text-slate-900 dark:text-white">{a.clientReference}</span>
                      <div className="flex items-center gap-2 mt-0.5 text-[11px] text-slate-400">
                        <span>{a.channel}</span>
                        <span>•</span>
                        <span>{new Date(a.createdAt).toLocaleString()}</span>
                      </div>
                    </div>
                    <div className="text-right">
                      <span className="font-bold text-emerald-600">
                        +₦{Number(a.allocatedAmount).toLocaleString()}
                      </span>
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
                className="px-4 py-2 rounded-xl text-xs font-semibold border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 transition-colors"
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
