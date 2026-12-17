'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/context/auth-context';
import { ReadOnlyGuard } from '@/components/read-only-guard';
import { apiFetch } from '@/lib/api-client';
import { InitiateRefundModal } from '@/components/finance/InitiateRefundModal';
import { RefundReviewModal, RefundData } from '@/components/finance/RefundReviewModal';
import { formatCurrency, formatDate } from '@/components/finance/ReceiptPrintModal';
import {
  RefreshCw,
  Search,
  Filter,
  Plus,
  ArrowRight,
  ShieldAlert,
  ChevronLeft,
  ChevronRight,
  Building2,
  Calendar,
  AlertCircle,
  FileText,
  CreditCard,
  Eye,
} from 'lucide-react';

export default function FinanceRefundsPage() {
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
  const [refunds, setRefunds] = useState<RefundData[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedCampusId, setSelectedCampusId] = useState<string>('ALL');
  const [selectedStatus, setSelectedStatus] = useState<string>('ALL');
  const [campuses, setCampuses] = useState<any[]>([]);
  const [page, setPage] = useState<number>(1);
  const [meta, setMeta] = useState<any>({ total: 0, totalPages: 1 });
  const [isInitiateModalOpen, setIsInitiateModalOpen] = useState<boolean>(false);
  const [selectedRefund, setSelectedRefund] = useState<RefundData | null>(null);
  const [isReviewModalOpen, setIsReviewModalOpen] = useState<boolean>(false);

  // Load Campuses
  useEffect(() => {
    if (!schoolId) return;
    apiFetch<any>(`/api/v1/campuses?schoolId=${schoolId}`)
      .then((res: any) => {
        if (Array.isArray(res)) setCampuses(res);
        else if (Array.isArray(res?.data)) setCampuses(res.data);
      })
      .catch(() => {});
  }, [schoolId]);

  // Load Refunds
  const loadRefunds = useCallback(async () => {
    if (!schoolId) return;
    setLoading(true);
    try {
      const params = new URLSearchParams();
      params.set('schoolId', schoolId);
      params.set('page', String(page));
      params.set('limit', '10');
      if (selectedCampusId !== 'ALL') params.set('campusId', selectedCampusId);
      if (selectedStatus !== 'ALL') params.set('status', selectedStatus);
      if (searchQuery.trim()) params.set('search', searchQuery.trim());

      const res: any = await apiFetch<any>(`/api/v1/finance/refunds?${params.toString()}`);
      const payload = res?.data || res;
      if (payload) {
        if (Array.isArray(payload.data)) {
          setRefunds(payload.data);
          if (payload.meta) setMeta(payload.meta);
        } else if (Array.isArray(payload)) {
          setRefunds(payload);
        } else if (Array.isArray(payload.refunds)) {
          setRefunds(payload.refunds);
        }
      }
    } catch (err) {
      console.error('Failed to load refunds', err);
    } finally {
      setLoading(false);
    }
  }, [schoolId, page, selectedCampusId, selectedStatus, searchQuery]);

  useEffect(() => {
    if (isAuthorized) {
      loadRefunds();
    }
  }, [isAuthorized, loadRefunds]);

  // Status Badge Helper
  const renderStatusBadge = (status: string) => {
    switch (status) {
      case 'REQUESTED':
        return (
          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-amber-500/10 text-amber-500 border border-amber-500/20">
            REQUESTED
          </span>
        );
      case 'APPROVED':
        return (
          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-blue-500/10 text-blue-500 border border-blue-500/20">
            APPROVED
          </span>
        );
      case 'DISBURSED':
        return (
          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-emerald-500/10 text-emerald-500 border border-emerald-500/20">
            DISBURSED
          </span>
        );
      case 'REJECTED':
        return (
          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-rose-500/10 text-rose-500 border border-rose-500/20">
            REJECTED
          </span>
        );
      case 'FAILED':
        return (
          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-destructive/10 text-destructive border border-destructive/20">
            FAILED
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-muted text-muted-foreground">
            {status}
          </span>
        );
    }
  };

  // Unauthorized Screen
  if (!authLoading && !isAuthorized) {
    return (
      <div className="flex h-[75vh] flex-col items-center justify-center p-6 text-center">
        <div className="rounded-full bg-destructive/10 p-4 text-destructive mb-4">
          <ShieldAlert className="h-10 w-10" />
        </div>
        <h2 className="text-xl font-bold tracking-tight text-foreground">Access Restricted</h2>
        <p className="mt-2 max-w-sm text-sm text-muted-foreground">
          You do not have financial bursary authorization to view or manage refunds. Contact your school administrator.
        </p>
        <button
          onClick={() => router.push('/dashboard')}
          className="mt-6 rounded-md bg-primary px-4 py-2 text-xs font-medium text-primary-foreground hover:bg-primary/90"
        >
          Return to Dashboard
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6 p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight text-foreground">Refunds & Disbursements</h1>
            <span className="inline-flex items-center rounded-md bg-primary/10 px-2 py-1 text-xs font-medium text-primary">
              Maker-Checker Governance
            </span>
          </div>
          <p className="text-sm text-muted-foreground mt-0.5">
            Audit-protected refund workflow against confirmed payments and fee invoices.
          </p>
        </div>

        {/* Global Action Buttons */}
        <div className="flex items-center gap-2">
          <button
            onClick={() => router.push('/dashboard/finance/credit-notes')}
            className="inline-flex items-center gap-1.5 rounded-md border border-input bg-background px-3 py-2 text-xs font-medium text-foreground hover:bg-accent transition-colors shadow-sm"
          >
            Credit Notes
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={() => router.push('/dashboard/finance/invoices')}
            className="inline-flex items-center gap-1.5 rounded-md border border-input bg-background px-3 py-2 text-xs font-medium text-foreground hover:bg-accent transition-colors shadow-sm"
          >
            Invoices Workspace
          </button>
          <ReadOnlyGuard>
          <button
            onClick={() => setIsInitiateModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-md bg-primary px-4 py-2 text-xs font-medium text-primary-foreground hover:bg-primary/90 transition-colors shadow-sm"
          >
            <Plus className="h-4 w-4" />
            Initiate Refund
          </button>
          </ReadOnlyGuard>
        </div>
      </div>

      {/* Filter / Search Bar */}
      <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3 rounded-lg border border-border bg-card p-3 shadow-sm">
        <div className="flex flex-1 items-center gap-2">
          <div className="relative flex-1 max-w-sm">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <input
              type="text"
              placeholder="Search refund #, student, reason..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full rounded-md border border-input bg-background pl-9 pr-3 py-1.5 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary"
            />
          </div>

          {/* Campus Scoping Filter */}
          <div className="flex items-center gap-1.5">
            <Building2 className="h-4 w-4 text-muted-foreground" />
            <select
              value={selectedCampusId}
              onChange={(e) => {
                setSelectedCampusId(e.target.value);
                setPage(1);
              }}
              className="rounded-md border border-input bg-background px-2.5 py-1.5 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
            >
              <option value="ALL">All Campuses</option>
              {campuses.map((c: any) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          {/* Status Filter */}
          <div className="flex items-center gap-1.5">
            <Filter className="h-4 w-4 text-muted-foreground" />
            <select
              value={selectedStatus}
              onChange={(e) => {
                setSelectedStatus(e.target.value);
                setPage(1);
              }}
              className="rounded-md border border-input bg-background px-2.5 py-1.5 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
            >
              <option value="ALL">All Statuses</option>
              <option value="REQUESTED">Requested</option>
              <option value="APPROVED">Approved</option>
              <option value="DISBURSED">Disbursed</option>
              <option value="REJECTED">Rejected</option>
              <option value="FAILED">Failed</option>
            </select>
          </div>
        </div>

        <button
          onClick={loadRefunds}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-md border border-input bg-background px-3 py-1.5 text-xs font-medium text-foreground hover:bg-accent transition-colors self-end md:self-auto"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {/* Refunds Registry Table */}
      <div className="rounded-lg border border-border bg-card shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border bg-muted/50 text-muted-foreground font-medium">
              <tr>
                <th className="px-4 py-3">Refund #</th>
                <th className="px-4 py-3">Requested Date</th>
                <th className="px-4 py-3">Beneficiary</th>
                <th className="px-4 py-3">Campus</th>
                <th className="px-4 py-3">Refund Amount</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border text-foreground">
              {loading ? (
                Array.from({ length: 5 }).map((_, i) => (
                  <tr key={i} className="animate-pulse">
                    <td className="px-4 py-3"><div className="h-4 w-28 bg-muted rounded" /></td>
                    <td className="px-4 py-3"><div className="h-4 w-24 bg-muted rounded" /></td>
                    <td className="px-4 py-3"><div className="h-4 w-32 bg-muted rounded" /></td>
                    <td className="px-4 py-3"><div className="h-4 w-20 bg-muted rounded" /></td>
                    <td className="px-4 py-3"><div className="h-4 w-20 bg-muted rounded" /></td>
                    <td className="px-4 py-3"><div className="h-4 w-16 bg-muted rounded" /></td>
                    <td className="px-4 py-3 text-right"><div className="h-6 w-16 bg-muted rounded ml-auto" /></td>
                  </tr>
                ))
              ) : refunds.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-12 text-center text-muted-foreground">
                    <RefreshCw className="h-8 w-8 mx-auto mb-2 opacity-30" />
                    <p className="text-sm font-medium">No refund records found</p>
                    <p className="text-xs mt-1">Initiate a refund request using the button above.</p>
                  </td>
                </tr>
              ) : (
                refunds.map((refund) => (
                  <tr key={refund.id} className="hover:bg-muted/40 transition-colors">
                    <td className="px-4 py-3 font-mono font-semibold text-primary">
                      {refund.refundNumber}
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">
                      {formatDate(refund.createdAt)}
                    </td>
                    <td className="px-4 py-3">
                      {(() => {
                        const student = refund.student || refund.payment?.student;
                        return student ? (
                          <div>
                            <div className="font-medium text-foreground">
                              {student.firstName} {student.lastName}
                            </div>
                            <div className="text-[11px] text-muted-foreground font-mono">
                              {student.studentNumber}
                            </div>
                          </div>
                        ) : (
                          <span className="text-muted-foreground italic">General Account</span>
                        );
                      })()}
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">
                      {refund.campus?.name || 'All Campuses'}
                    </td>
                    <td className="px-4 py-3 font-semibold text-foreground">
                      {formatCurrency(Number(refund.amount), refund.currency)}
                    </td>
                    <td className="px-4 py-3">
                      {renderStatusBadge(refund.status)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        id="btn-review-refund"
                        onClick={() => {
                          setSelectedRefund(refund);
                          setIsReviewModalOpen(true);
                        }}
                        className="btn-review-refund inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium border border-input bg-background hover:bg-accent text-foreground transition-colors"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        Review / Action
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Bar */}
        {meta.totalPages > 1 && (
          <div className="flex items-center justify-between border-t border-border px-4 py-3 text-xs text-muted-foreground">
            <div>
              Showing Page <span className="font-semibold text-foreground">{page}</span> of{' '}
              <span className="font-semibold text-foreground">{meta.totalPages}</span> ({meta.total} records)
            </div>
            <div className="flex items-center gap-1.5">
              <button
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page <= 1}
                className="rounded p-1 border border-input bg-background text-foreground hover:bg-accent disabled:opacity-40"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                onClick={() => setPage((p) => Math.min(meta.totalPages, p + 1))}
                disabled={page >= meta.totalPages}
                className="rounded p-1 border border-input bg-background text-foreground hover:bg-accent disabled:opacity-40"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Modals */}
      <InitiateRefundModal
        isOpen={isInitiateModalOpen}
        onClose={() => setIsInitiateModalOpen(false)}
        onSuccess={loadRefunds}
        schoolId={schoolId}
        campusId={selectedCampusId !== 'ALL' ? selectedCampusId : undefined}
      />

      <RefundReviewModal
        isOpen={isReviewModalOpen}
        onClose={() => setIsReviewModalOpen(false)}
        onSuccess={loadRefunds}
        refund={selectedRefund}
      />
    </div>
  );
}
