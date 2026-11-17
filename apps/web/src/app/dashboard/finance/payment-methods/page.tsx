'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/context/auth-context';
import { apiFetch } from '@/lib/api-client';
import { PaymentMethodStatusBadge } from '@/components/finance/payment-methods/PaymentMethodStatusBadge';
import { RegisterPaymentMethodModal } from '@/components/finance/payment-methods/RegisterPaymentMethodModal';
import { CardholderConsentModal } from '@/components/finance/payment-methods/CardholderConsentModal';
import { SchoolAuthorizationModal } from '@/components/finance/payment-methods/SchoolAuthorizationModal';
import { ReplacePaymentMethodModal } from '@/components/finance/payment-methods/ReplacePaymentMethodModal';
import { RevokePaymentMethodModal } from '@/components/finance/payment-methods/RevokePaymentMethodModal';
import { PaymentMethodAuditModal } from '@/components/finance/payment-methods/PaymentMethodAuditModal';
import {
  CreditCard,
  Plus,
  RefreshCw,
  Search,
  Filter,
  ShieldAlert,
  Building2,
  CheckCircle2,
  Ban,
  Lock,
  History,
  MoreVertical,
  Check,
  ShieldCheck,
  FileText,
  AlertCircle,
  HelpCircle,
} from 'lucide-react';

export default function FinancePaymentMethodsPage() {
  const router = useRouter();
  const { user, activeWorkspace, workspaces, isLoading: authLoading, isAuthenticated } = useAuth();

  const schoolId =
    activeWorkspace?.schoolId ||
    user?.schoolId ||
    (workspaces?.find((w: any) => w.type === 'TENANT') as any)?.schools?.[0]?.schoolId ||
    (workspaces?.[0] as any)?.schoolId ||
    '';

  const isAuthorized = useMemo(() => {
    if (!user) return false;
    if (user.platformRole === 'SUPER_ADMIN') return true;
    const roles = (user.roles || []).map((r: any) => (typeof r === 'string' ? r : r.code));
    return (
      roles.includes('TENANT_ADMIN') ||
      roles.includes('SCHOOL_ADMIN') ||
      roles.includes('BURSAR') ||
      roles.includes('ACCOUNTANT')
    );
  }, [user]);

  const [methods, setMethods] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedStatusFilter, setSelectedStatusFilter] = useState('ALL');
  const [selectedOwnershipFilter, setSelectedOwnershipFilter] = useState('ALL');

  // Modals state
  const [isRegisterOpen, setIsRegisterOpen] = useState(false);
  const [activeConsentMethod, setActiveConsentMethod] = useState<any | null>(null);
  const [activeAuthMethod, setActiveAuthMethod] = useState<any | null>(null);
  const [activeReplaceMethod, setActiveReplaceMethod] = useState<any | null>(null);
  const [activeRevokeMethod, setActiveRevokeMethod] = useState<any | null>(null);
  const [activeAuditMethod, setActiveAuditMethod] = useState<any | null>(null);

  const [actionMessage, setActionMessage] = useState<{ text: string; type: 'success' | 'error' } | null>(null);

  const fetchMethods = useCallback(() => {
    if (!schoolId) return;
    setLoading(true);

    apiFetch<any>(`/api/v1/finance/payment-methods?schoolId=${schoolId}`)
      .then((res: any) => {
        const list = res?.data || res || [];
        setMethods(Array.isArray(list) ? list : []);
      })
      .catch((err: any) => {
        console.error('Failed to load payment methods:', err);
      })
      .finally(() => {
        setLoading(false);
      });
  }, [schoolId]);

  useEffect(() => {
    fetchMethods();
  }, [fetchMethods]);

  const handleVerifyToken = async (methodId: string) => {
    try {
      await apiFetch<any>(`/api/v1/finance/payment-methods/${methodId}/verify-token?schoolId=${schoolId}`, {
        method: 'POST',
        body: JSON.stringify({ notes: 'Provider token verification confirmed via dashboard' }),
      });
      setActionMessage({ text: 'Provider token verified successfully.', type: 'success' });
      fetchMethods();
    } catch (err: any) {
      setActionMessage({ text: err.message || 'Token verification failed.', type: 'error' });
    }
  };

  const filteredMethods = useMemo(() => {
    return methods.filter((m) => {
      if (selectedStatusFilter === 'AUTHORIZED' && !m.isChargeEligible) return false;
      if (selectedStatusFilter === 'PENDING' && (m.isChargeEligible || m.status === 'REVOKED')) return false;
      if (selectedStatusFilter === 'REVOKED' && m.status !== 'REVOKED') return false;
      if (selectedOwnershipFilter !== 'ALL' && m.ownershipType !== selectedOwnershipFilter) return false;

      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchesName = (m.cardholderName || '').toLowerCase().includes(q);
        const matchesLast4 = (m.last4 || '').includes(q);
        const matchesBrand = (m.cardBrand || '').toLowerCase().includes(q);
        const matchesRole = (m.cardholderRole || '').toLowerCase().includes(q);
        return matchesName || matchesLast4 || matchesBrand || matchesRole;
      }
      return true;
    });
  }, [methods, selectedStatusFilter, selectedOwnershipFilter, searchQuery]);

  const stats = useMemo(() => {
    const total = methods.length;
    const authorized = methods.filter((m) => m.isChargeEligible).length;
    const pending = methods.filter((m) => !m.isChargeEligible && m.status !== 'REVOKED').length;
    const revoked = methods.filter((m) => m.status === 'REVOKED').length;
    return { total, authorized, pending, revoked };
  }, [methods]);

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
        <ShieldAlert className="w-12 h-12 text-rose-500 mx-auto mb-4" />
        <h2 className="text-xl font-bold text-slate-900 dark:text-white mb-2">Access Restricted</h2>
        <p className="text-sm text-slate-500 max-w-md mx-auto">
          Financial payment method management requires Bursar, School Admin, or Financial Officer privileges.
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
              Platform Fee Payment Methods
            </h1>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200 dark:bg-indigo-950/40 dark:text-indigo-400 dark:border-indigo-800">
              School Operational Liabilities
            </span>
          </div>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Manage school-owned and director personal payment instruments for SchoolOS platform fee settlement.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={fetchMethods}
            disabled={loading}
            className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
            title="Refresh"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin text-indigo-600' : ''}`} />
          </button>
          <button
            onClick={() => setIsRegisterOpen(true)}
            className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold flex items-center gap-2 shadow-lg shadow-indigo-600/20 transition-all"
          >
            <Plus className="w-4 h-4" />
            Register Payment Method
          </button>
        </div>
      </div>

      {/* Operational Safeguards Banner */}
      <div className="p-4 rounded-2xl bg-gradient-to-r from-blue-50 to-indigo-50 dark:from-blue-950/30 dark:to-indigo-950/30 border border-blue-200/80 dark:border-blue-900/60 flex flex-col md:flex-row items-start md:items-center justify-between gap-3 text-xs text-blue-900 dark:text-blue-300">
        <div className="flex items-center gap-2.5">
          <ShieldCheck className="w-5 h-5 text-indigo-600 dark:text-indigo-400 shrink-0" />
          <div>
            <span className="font-bold">Strict Operational Invariant:</span> No payment method is charged upon registration. Payment fallback is strictly governed by the approved 14-day grace period policy and requires prior school liability notification.
          </div>
        </div>
        <div className="shrink-0 font-mono text-[11px] bg-white/80 dark:bg-slate-900/80 px-2.5 py-1 rounded-lg border border-blue-200 dark:border-blue-800">
          PCI-DSS SAQ-A Compliant
        </div>
      </div>

      {actionMessage && (
        <div
          className={`p-4 rounded-xl border text-xs flex items-center justify-between animate-fade-in ${
            actionMessage.type === 'success'
              ? 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800'
              : 'bg-rose-50 text-rose-800 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800'
          }`}
        >
          <span>{actionMessage.text}</span>
          <button onClick={() => setActionMessage(null)} className="text-slate-400 hover:text-slate-600">
            &times;
          </button>
        </div>
      )}

      {/* Metric Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
          <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Total Registered</p>
          <p className="text-2xl font-bold text-slate-900 dark:text-white mt-1">{stats.total}</p>
          <p className="text-[11px] text-slate-400 mt-0.5">Payment instruments</p>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
          <p className="text-xs font-semibold text-emerald-600 uppercase tracking-wider">Authorized For Use</p>
          <p className="text-2xl font-bold text-emerald-600 mt-1">{stats.authorized}</p>
          <p className="text-[11px] text-emerald-500/80 mt-0.5">All 7 conditions satisfied</p>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
          <p className="text-xs font-semibold text-amber-600 uppercase tracking-wider">Pending Completion</p>
          <p className="text-2xl font-bold text-amber-600 mt-1">{stats.pending}</p>
          <p className="text-[11px] text-amber-500/80 mt-0.5">Consent / Auth / Verification</p>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
          <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Revoked</p>
          <p className="text-2xl font-bold text-slate-500 mt-1">{stats.revoked}</p>
          <p className="text-[11px] text-slate-400 mt-0.5">Permanently cancelled</p>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-col md:flex-row gap-3 items-center justify-between">
        <div className="relative w-full md:w-80">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
          <input
            type="text"
            placeholder="Search by cardholder, last 4, brand..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-9 pr-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs focus:ring-2 focus:ring-indigo-500 focus:outline-none"
          />
        </div>

        <div className="flex items-center gap-3 w-full md:w-auto">
          <select
            value={selectedStatusFilter}
            onChange={(e) => setSelectedStatusFilter(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-700 dark:text-slate-300"
          >
            <option value="ALL">All Statuses</option>
            <option value="AUTHORIZED">Authorized For Use</option>
            <option value="PENDING">Pending Action</option>
            <option value="REVOKED">Revoked</option>
          </select>

          <select
            value={selectedOwnershipFilter}
            onChange={(e) => setSelectedOwnershipFilter(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-700 dark:text-slate-300"
          >
            <option value="ALL">All Ownership Types</option>
            <option value="SCHOOL_OWNED">School-Owned</option>
            <option value="PROPRIETOR_PERSONAL">Proprietor Personal</option>
            <option value="DIRECTOR_PERSONAL">Director Personal</option>
          </select>
        </div>
      </div>

      {/* Payment Methods List */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden shadow-sm">
        {loading ? (
          <div className="p-12 text-center text-slate-400 text-sm flex items-center justify-center gap-2">
            <RefreshCw className="w-5 h-5 animate-spin text-indigo-500" />
            Loading payment instruments...
          </div>
        ) : filteredMethods.length === 0 ? (
          <div className="p-12 text-center text-slate-400 text-sm">
            <CreditCard className="w-10 h-10 text-slate-300 dark:text-slate-600 mx-auto mb-3" />
            <p className="font-semibold text-slate-700 dark:text-slate-300">No payment methods found</p>
            <p className="text-xs text-slate-400 mt-1">Register a payment method to configure fallback settlement.</p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {filteredMethods.map((m) => (
              <div
                key={m.id}
                className="p-5 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4 hover:bg-slate-50/50 dark:hover:bg-slate-800/20 transition-colors"
              >
                {/* Left Card Info */}
                <div className="flex items-start gap-4">
                  <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-indigo-500 to-indigo-700 text-white flex items-center justify-center font-bold text-xs shadow-md shadow-indigo-500/20 shrink-0">
                    {m.cardBrand || 'CARD'}
                  </div>
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono font-bold text-base text-slate-900 dark:text-white">
                        •••• •••• •••• {m.last4 || '••••'}
                      </span>
                      {m.isDefault && (
                        <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-indigo-100 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800">
                          DEFAULT
                        </span>
                      )}
                      <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400">
                        {m.ownershipType?.replace(/_/g, ' ')}
                      </span>
                    </div>

                    <div className="flex items-center gap-3 text-xs text-slate-500 dark:text-slate-400 mt-1">
                      <span>Cardholder: <strong className="text-slate-700 dark:text-slate-200">{m.cardholderName}</strong> ({m.cardholderRole})</span>
                      <span>•</span>
                      <span>Expires: {m.expiryMonth ? `${String(m.expiryMonth).padStart(2, '0')}/${m.expiryYear}` : 'N/A'}</span>
                      <span>•</span>
                      <span className="uppercase">{m.provider}</span>
                    </div>

                    {/* Eligibility details */}
                    <div className="mt-2.5 flex items-center gap-2 flex-wrap">
                      <PaymentMethodStatusBadge
                        status={m.displayStatus}
                        isChargeEligible={m.isChargeEligible}
                      />

                      {m.mandate && (
                        <span className="text-[11px] text-slate-400 font-mono">
                          Mandate: {m.mandate.mandateReference} (v{m.mandate.termsVersion})
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Right Actions */}
                <div className="flex items-center gap-2 self-end lg:self-center flex-wrap">
                  {/* Action 1: Provide Consent */}
                  {m.displayStatus === 'PENDING_CONSENT' && m.status !== 'REVOKED' && (
                    <button
                      onClick={() => setActiveConsentMethod(m)}
                      className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-amber-50 text-amber-700 hover:bg-amber-100 dark:bg-amber-950/40 dark:text-amber-300 border border-amber-200 dark:border-amber-800 flex items-center gap-1"
                    >
                      <ShieldCheck className="w-3.5 h-3.5" />
                      Capture Consent
                    </button>
                  )}

                  {/* Action 2: Authorize School Resolution */}
                  {m.displayStatus === 'PENDING_AUTHORIZATION' && m.status !== 'REVOKED' && (
                    <button
                      onClick={() => setActiveAuthMethod(m)}
                      className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-blue-50 text-blue-700 hover:bg-blue-100 dark:bg-blue-950/40 dark:text-blue-300 border border-blue-200 dark:border-blue-800 flex items-center gap-1"
                    >
                      <Building2 className="w-3.5 h-3.5" />
                      Authorize Resolution
                    </button>
                  )}

                  {/* Action 3: Verify Token */}
                  {m.verificationStatus !== 'VERIFIED' && m.status !== 'REVOKED' && (
                    <button
                      onClick={() => handleVerifyToken(m.id)}
                      className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-purple-50 text-purple-700 hover:bg-purple-100 dark:bg-purple-950/40 dark:text-purple-300 border border-purple-200 dark:border-purple-800 flex items-center gap-1"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      Verify Token
                    </button>
                  )}

                  {/* Action 4: Audit History */}
                  <button
                    onClick={() => setActiveAuditMethod(m)}
                    className="p-2 rounded-lg text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                    title="View Audit Trail"
                  >
                    <History className="w-4 h-4" />
                  </button>

                  {/* Action 5: Replace */}
                  {m.status !== 'REVOKED' && (
                    <button
                      onClick={() => setActiveReplaceMethod(m)}
                      className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                    >
                      Replace
                    </button>
                  )}

                  {/* Action 6: Revoke */}
                  {m.status !== 'REVOKED' && (
                    <button
                      onClick={() => setActiveRevokeMethod(m)}
                      className="px-3 py-1.5 rounded-lg text-xs font-semibold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors"
                    >
                      Revoke
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Modals */}
      <RegisterPaymentMethodModal
        isOpen={isRegisterOpen}
        onClose={() => setIsRegisterOpen(false)}
        onSuccess={() => {
          setActionMessage({ text: 'Payment method registered successfully.', type: 'success' });
          fetchMethods();
        }}
        schoolId={schoolId}
      />

      <CardholderConsentModal
        isOpen={Boolean(activeConsentMethod)}
        onClose={() => setActiveConsentMethod(null)}
        onSuccess={() => {
          setActionMessage({ text: 'Cardholder consent recorded successfully.', type: 'success' });
          fetchMethods();
        }}
        schoolId={schoolId}
        method={activeConsentMethod}
      />

      <SchoolAuthorizationModal
        isOpen={Boolean(activeAuthMethod)}
        onClose={() => setActiveAuthMethod(null)}
        onSuccess={() => {
          setActionMessage({ text: 'Institutional school authorization saved.', type: 'success' });
          fetchMethods();
        }}
        schoolId={schoolId}
        method={activeAuthMethod}
      />

      <ReplacePaymentMethodModal
        isOpen={Boolean(activeReplaceMethod)}
        onClose={() => setActiveReplaceMethod(null)}
        onSuccess={() => {
          setActionMessage({ text: 'Payment method replaced successfully.', type: 'success' });
          fetchMethods();
        }}
        schoolId={schoolId}
        method={activeReplaceMethod}
      />

      <RevokePaymentMethodModal
        isOpen={Boolean(activeRevokeMethod)}
        onClose={() => setActiveRevokeMethod(null)}
        onSuccess={() => {
          setActionMessage({ text: 'Payment method revoked. Charge eligibility removed.', type: 'success' });
          fetchMethods();
        }}
        schoolId={schoolId}
        method={activeRevokeMethod}
      />

      <PaymentMethodAuditModal
        isOpen={Boolean(activeAuditMethod)}
        onClose={() => setActiveAuditMethod(null)}
        schoolId={schoolId}
        method={activeAuditMethod}
      />
    </div>
  );
}
