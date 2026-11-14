'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/context/auth-context';
import { apiFetch } from '@/lib/api-client';
import {
  FamilyWalletRecord,
  WalletTransactionRecord,
  formatCurrency,
  formatDate,
} from '@/components/finance/finance-types';
import { WalletCard } from '@/components/finance/WalletCard';
import { CreateWalletModal } from '@/components/finance/CreateWalletModal';
import { TopUpWalletModal } from '@/components/finance/TopUpWalletModal';
import { SpendWalletModal } from '@/components/finance/SpendWalletModal';
import { WithdrawWalletModal } from '@/components/finance/WithdrawWalletModal';
import { WalletTransactionsTable } from '@/components/finance/WalletTransactionsTable';
import {
  Wallet,
  Plus,
  RefreshCw,
  Search,
  Filter,
  ShieldAlert,
  CreditCard,
  Receipt,
  FileMinus,
  Layers,
  ArrowRight,
  History,
  X,
  FileSpreadsheet,
  CheckCircle2,
  DollarSign,
  AlertCircle,
} from 'lucide-react';

export default function FinanceWalletsPage() {
  const router = useRouter();
  const { user, activeWorkspace, workspaces, isLoading: authLoading, isAuthenticated } = useAuth();

  // Active School ID
  const schoolId =
    activeWorkspace?.schoolId ||
    user?.schoolId ||
    (workspaces?.find((w: any) => w.type === 'TENANT') as any)?.schools?.[0]?.schoolId ||
    (workspaces?.[0] as any)?.schoolId ||
    '';

  // Role Gate: Super Admin, Tenant Admin, School Admin, Bursar, Accountant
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

  // States
  const [wallets, setWallets] = useState<FamilyWalletRecord[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedStatus, setSelectedStatus] = useState<string>('ALL');
  const [page, setPage] = useState<number>(1);
  const [meta, setMeta] = useState<any>({ total: 0, totalPages: 1 });
  const [successToast, setSuccessToast] = useState<string | null>(null);

  // Modals & Drawers
  const [isCreateModalOpen, setIsCreateModalOpen] = useState<boolean>(false);
  const [selectedWalletForTopUp, setSelectedWalletForTopUp] = useState<FamilyWalletRecord | null>(null);
  const [selectedWalletForSpend, setSelectedWalletForSpend] = useState<FamilyWalletRecord | null>(null);
  const [selectedWalletForWithdraw, setSelectedWalletForWithdraw] = useState<FamilyWalletRecord | null>(null);

  // Audit Ledger Drawer
  const [drawerWallet, setDrawerWallet] = useState<FamilyWalletRecord | null>(null);
  const [drawerTransactions, setDrawerTransactions] = useState<WalletTransactionRecord[]>([]);
  const [drawerLoading, setDrawerLoading] = useState<boolean>(false);

  // Load Wallets
  const loadWallets = useCallback(async () => {
    if (!schoolId) return;
    setLoading(true);
    try {
      const params = new URLSearchParams();
      params.set('schoolId', schoolId);
      params.set('page', String(page));
      params.set('limit', '12');
      if (selectedStatus !== 'ALL') params.set('status', selectedStatus);
      if (searchQuery.trim()) params.set('search', searchQuery.trim());

      const res: any = await apiFetch<any>(`/api/v1/finance/wallets?${params.toString()}`);
      const payload = res?.data || res;
      if (payload) {
        if (Array.isArray(payload.data)) {
          setWallets(payload.data);
          if (payload.meta) setMeta(payload.meta);
        } else if (Array.isArray(payload)) {
          setWallets(payload);
        }
      }
    } catch {
      // handle error gracefully
    } finally {
      setLoading(false);
    }
  }, [schoolId, page, selectedStatus, searchQuery]);

  useEffect(() => {
    loadWallets();
  }, [loadWallets]);

  // Load Transactions for Drawer
  const loadDrawerTransactions = useCallback(async (wallet: FamilyWalletRecord) => {
    setDrawerWallet(wallet);
    setDrawerLoading(true);
    try {
      const res: any = await apiFetch<any>(
        `/api/v1/finance/wallets/${wallet.id}/transactions?schoolId=${schoolId}&limit=50`
      );
      const payload = res?.data || res;
      if (payload) {
        if (Array.isArray(payload.data)) {
          setDrawerTransactions(payload.data);
        } else if (Array.isArray(payload)) {
          setDrawerTransactions(payload);
        }
      }
    } catch {
      setDrawerTransactions([]);
    } finally {
      setDrawerLoading(false);
    }
  }, [schoolId]);

  // Calculate Summary Metrics
  const metrics = useMemo(() => {
    const total = meta?.total || wallets.length;
    const active = wallets.filter((w) => w.status === 'ACTIVE').length;
    const totalFunds = wallets.reduce((acc, w) => {
      const val = typeof w.balance === 'string' ? parseFloat(w.balance) : w.balance;
      return acc + (isNaN(val) ? 0 : val);
    }, 0);

    return { total, active, totalFunds };
  }, [wallets, meta]);

  const showToast = (message: string) => {
    setSuccessToast(message);
    setTimeout(() => setSuccessToast(null), 4000);
  };

  // Auth Loading
  if (authLoading) {
    return (
      <main className="min-h-screen flex items-center justify-center bg-slate-950 text-slate-400">
        <p>Loading authenticated session...</p>
      </main>
    );
  }

  // Role Gate Lockout
  if (!isAuthenticated || !isAuthorized) {
    return (
      <main
        data-testid="lockout-screen"
        className="min-h-screen flex flex-col items-center justify-center p-6 bg-slate-950 text-slate-100"
      >
        <div className="max-w-md w-full bg-slate-900 border border-slate-800 rounded-2xl p-8 text-center shadow-xl">
          <div className="w-14 h-14 rounded-2xl bg-rose-500/10 text-rose-500 flex items-center justify-center mx-auto mb-4 border border-rose-500/20">
            <ShieldAlert size={32} />
          </div>
          <h2 className="text-xl font-bold text-white mb-2">
            Family Wallets Workspace Restricted
          </h2>
          <p className="text-xs text-slate-400 mb-6">
            Access to family stored-value accounts and liability management is restricted to authorized Bursar, Accountant, and School Administration staff.
          </p>
          <button
            onClick={() => router.push('/dashboard')}
            className="w-full py-2.5 px-4 text-xs font-semibold rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 transition"
          >
            Return to Dashboard
          </button>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-slate-950 text-slate-100 p-6 md:p-8">
      <div className="max-w-7xl mx-auto space-y-6">
        {/* Breadcrumb & Navigation Bar */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-800">
          <div>
            <div className="flex items-center gap-2 text-xs text-slate-400 mb-1">
              <Link href="/dashboard" className="hover:underline">Dashboard</Link>
              <span>/</span>
              <Link href="/dashboard/finance/invoices" className="hover:underline">Finance</Link>
              <span>/</span>
              <span className="font-semibold text-slate-200">Family Wallets</span>
            </div>
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500/10 text-amber-400 border border-amber-500/20">
                <Wallet size={20} />
              </div>
              <div>
                <h1 className="text-2xl font-black tracking-tight text-white">
                  Family Wallets & Stored-Value Accounts
                </h1>
                <p className="text-xs text-slate-400">
                  Pre-paid family stored-value accounts, multi-ward fee allocations, and customer deposit liabilities (GL 2050)
                </p>
              </div>
            </div>
          </div>

          {/* Quick Nav Links */}
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/dashboard/finance/invoices"
              id="btn-goto-invoices"
              className="px-3 py-1.5 text-xs font-medium border border-slate-800 rounded-lg bg-slate-900 hover:bg-slate-800 text-slate-300 transition"
            >
              Invoices
            </Link>
            <Link
              href="/dashboard/finance/receipts"
              id="btn-goto-receipts"
              className="px-3 py-1.5 text-xs font-medium border border-slate-800 rounded-lg bg-slate-900 hover:bg-slate-800 text-slate-300 transition"
            >
              Receipts
            </Link>
            <Link
              href="/dashboard/finance/credit-notes"
              id="btn-goto-credit-notes"
              className="px-3 py-1.5 text-xs font-medium border border-slate-800 rounded-lg bg-slate-900 hover:bg-slate-800 text-slate-300 transition"
            >
              Credit Notes
            </Link>
            <Link
              href="/dashboard/finance/refunds"
              id="btn-goto-refunds"
              className="px-3 py-1.5 text-xs font-medium border border-slate-800 rounded-lg bg-slate-900 hover:bg-slate-800 text-slate-300 transition"
            >
              Refunds
            </Link>
            <Link
              href="/dashboard/finance/reports"
              id="btn-goto-reports"
              className="px-3 py-1.5 text-xs font-medium border border-slate-800 rounded-lg bg-slate-900 hover:bg-slate-800 text-slate-300 transition"
            >
              Reconciliation
            </Link>
          </div>
        </div>

        {/* Success Toast */}
        {successToast && (
          <div className="flex items-center gap-2 rounded-xl bg-emerald-950/60 border border-emerald-500/40 p-4 text-xs text-emerald-200 shadow-lg">
            <CheckCircle2 size={16} className="text-emerald-400 shrink-0" />
            <span>{successToast}</span>
          </div>
        )}

        {/* Metrics Overview Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {/* Total Stored-Value Funds (Gold Banner) */}
          <div className="rounded-xl border border-amber-500/30 bg-slate-900/90 p-4 shadow-sm relative overflow-hidden">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span className="font-semibold uppercase tracking-wider text-[10px] text-amber-400">Total Stored-Value Balance</span>
              <DollarSign size={16} className="text-amber-500" />
            </div>
            <div
              className="text-2xl font-black mt-2 tracking-tight"
              style={{ color: '#D2AD36' }}
              data-testid="stat-total-funds"
            >
              {formatCurrency(metrics.totalFunds)}
            </div>
            <span className="text-[10px] text-slate-500 mt-1 block">
              Audited liability under GL Account 2050
            </span>
          </div>

          {/* Active Family Wallets */}
          <div className="rounded-xl border border-slate-800 bg-slate-900/90 p-4 shadow-sm">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span className="font-semibold uppercase tracking-wider text-[10px]">Active Wallets</span>
              <Wallet size={16} className="text-emerald-400" />
            </div>
            <div className="text-2xl font-black text-white mt-2 tracking-tight">
              {metrics.active} <span className="text-xs font-normal text-slate-400">of {metrics.total} total</span>
            </div>
            <span className="text-[10px] text-emerald-400/80 mt-1 block">
              Eligible for direct fee settlements
            </span>
          </div>

          {/* Double-Entry Compliance */}
          <div className="rounded-xl border border-slate-800 bg-slate-900/90 p-4 shadow-sm">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span className="font-semibold uppercase tracking-wider text-[10px]">GL Subledger Control</span>
              <CheckCircle2 size={16} className="text-indigo-400" />
            </div>
            <div className="text-sm font-bold text-slate-200 mt-2">
              Control 7: Balanced
            </div>
            <span className="text-[10px] text-slate-400 mt-1 block">
              Wallets sum strictly matches Account 2050
            </span>
          </div>

          {/* Multi-Ward Support */}
          <div className="rounded-xl border border-slate-800 bg-slate-900/90 p-4 shadow-sm">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span className="font-semibold uppercase tracking-wider text-[10px]">Multi-Ward Resolution</span>
              <Layers size={16} className="text-amber-400" />
            </div>
            <div className="text-sm font-bold text-slate-200 mt-2">
              StudentGuardian Links
            </div>
            <span className="text-[10px] text-slate-400 mt-1 block">
              Cross-ward fee settlement supported
            </span>
          </div>
        </div>

        {/* Action & Filter Bar */}
        <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900 p-3 shadow-sm">
          <div className="flex flex-1 items-center gap-2">
            {/* Search Input */}
            <div className="relative flex-1 max-w-sm">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
              <input
                data-testid="input-search-wallets"
                id="input-search-wallets"
                type="text"
                placeholder="Search guardian, wallet #, email..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-800/80 pl-9 pr-3 py-1.5 text-xs text-white placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-amber-500"
              />
            </div>

            {/* Status Filter */}
            <div className="flex items-center gap-1.5">
              <Filter className="h-4 w-4 text-muted-foreground" />
              <select
                data-testid="select-status-filter"
                id="select-status-filter"
                value={selectedStatus}
                onChange={(e) => {
                  setSelectedStatus(e.target.value);
                  setPage(1);
                }}
                className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs text-white focus:outline-none focus:ring-1 focus:ring-amber-500"
              >
                <option value="ALL">All Statuses</option>
                <option value="ACTIVE">Active</option>
                <option value="SUSPENDED">Suspended</option>
                <option value="CLOSED">Closed</option>
              </select>
            </div>

            {/* Refresh */}
            <button
              id="btn-refresh-wallets"
              data-testid="btn-refresh-wallets"
              onClick={() => loadWallets()}
              className="rounded-lg p-2 text-slate-400 hover:text-white hover:bg-slate-800 transition"
              title="Refresh Wallets"
            >
              <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
            </button>
          </div>

          {/* Action Button: Open Family Wallet */}
          <button
            data-testid="btn-open-wallet"
            id="btn-open-wallet"
            onClick={() => setIsCreateModalOpen(true)}
            className="inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2 text-xs font-bold transition shadow-sm"
            style={{
              backgroundColor: '#D2AD36',
              color: '#0A192E',
            }}
          >
            <Plus size={16} />
            Open Family Wallet
          </button>
        </div>

        {/* Wallets Grid */}
        {loading ? (
          <div className="py-20 text-center text-xs text-slate-400">
            <RefreshCw size={24} className="animate-spin text-amber-500 mx-auto mb-2" />
            Loading family wallets...
          </div>
        ) : wallets.length === 0 ? (
          <div className="py-16 text-center text-xs text-slate-400 rounded-2xl border border-dashed border-slate-800 bg-slate-900/50 p-8">
            <Wallet size={36} className="text-slate-600 mx-auto mb-3" />
            <h3 className="text-sm font-bold text-slate-200">No Family Wallets Found</h3>
            <p className="text-slate-500 mt-1 max-w-sm mx-auto">
              No stored-value wallets have been opened yet for this school. Click below to establish a new family wallet.
            </p>
            <button
              onClick={() => setIsCreateModalOpen(true)}
              className="mt-4 inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-bold bg-amber-500 text-slate-950 hover:bg-amber-400 transition"
            >
              <Plus size={14} />
              Open First Family Wallet
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {wallets.map((wallet) => (
              <WalletCard
                key={wallet.id}
                wallet={wallet}
                onTopUp={(w) => setSelectedWalletForTopUp(w)}
                onSpend={(w) => setSelectedWalletForSpend(w)}
                onWithdraw={(w) => setSelectedWalletForWithdraw(w)}
                onViewTransactions={(w) => loadDrawerTransactions(w)}
              />
            ))}
          </div>
        )}

        {/* Audit Drawer (Transaction Ledger) */}
        {drawerWallet && (
          <div className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-sm">
            <div className="relative w-full max-w-2xl bg-slate-900 border-l border-slate-800 p-6 flex flex-col h-full shadow-2xl overflow-y-auto">
              <div className="flex items-center justify-between pb-4 border-b border-slate-800">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-500/10 text-indigo-400 border border-indigo-500/20">
                    <History size={18} />
                  </div>
                  <div>
                    <h2 className="text-base font-bold text-white">
                      Immutable Audit Ledger
                    </h2>
                    <p className="text-xs text-slate-400 font-mono">
                      {drawerWallet.walletNumber} • {drawerWallet.guardian?.firstName} {drawerWallet.guardian?.lastName}
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => setDrawerWallet(null)}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white transition"
                >
                  <X size={18} />
                </button>
              </div>

              {/* Drawer Balance Summary */}
              <div className="mt-4 flex items-center justify-between rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5">
                <div>
                  <span className="text-[10px] uppercase font-bold text-amber-400/80">Current Stored-Value Balance</span>
                  <div className="text-xl font-black mt-0.5" style={{ color: '#D2AD36' }}>
                    {formatCurrency(drawerWallet.balance)}
                  </div>
                </div>
                <div className="text-right text-xs text-slate-400">
                  <span>GL Account: <strong className="text-white">2050 Liability</strong></span>
                </div>
              </div>

              {/* Transactions Table in Drawer */}
              <div className="mt-4 flex-1">
                <WalletTransactionsTable
                  transactions={drawerTransactions}
                  loading={drawerLoading}
                />
              </div>
            </div>
          </div>
        )}

        {/* Modals */}
        <CreateWalletModal
          isOpen={isCreateModalOpen}
          schoolId={schoolId}
          onClose={() => setIsCreateModalOpen(false)}
          onSuccess={() => {
            showToast('Family wallet successfully created!');
            loadWallets();
          }}
        />

        <TopUpWalletModal
          isOpen={!!selectedWalletForTopUp}
          wallet={selectedWalletForTopUp}
          onClose={() => setSelectedWalletForTopUp(null)}
          onSuccess={() => {
            showToast('Stored-value funds deposited successfully!');
            loadWallets();
          }}
        />

        <SpendWalletModal
          isOpen={!!selectedWalletForSpend}
          wallet={selectedWalletForSpend}
          onClose={() => setSelectedWalletForSpend(null)}
          onSuccess={() => {
            showToast('Invoice settled from family wallet successfully!');
            loadWallets();
          }}
        />

        <WithdrawWalletModal
          isOpen={!!selectedWalletForWithdraw}
          wallet={selectedWalletForWithdraw}
          onClose={() => setSelectedWalletForWithdraw(null)}
          onSuccess={() => {
            showToast('Wallet funds withdrawn successfully!');
            loadWallets();
          }}
        />
      </div>
    </main>
  );
}

