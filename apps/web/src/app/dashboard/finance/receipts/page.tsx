'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/context/auth-context';
import { apiFetch } from '@/lib/api-client';
import { ReceiptPrintModal, ReceiptData, formatCurrency, formatDate } from '@/components/finance/ReceiptPrintModal';
import {
  Receipt,
  FileText,
  Building2,
  Calendar,
  CreditCard,
  Search,
  RefreshCw,
  Printer,
  Eye,
  ShieldCheck,
  ArrowRight,
  ShieldAlert,
  ChevronLeft,
  ChevronRight,
  Filter,
} from 'lucide-react';

export default function FinanceReceiptsPage() {
  const router = useRouter();
  const { user, activeWorkspace, workspaces, isLoading: authLoading, isAuthenticated } = useAuth();

  // Active School ID
  const schoolId =
    activeWorkspace?.schoolId ||
    user?.schoolId ||
    (workspaces?.find((w: any) => w.type === 'TENANT') as any)?.schools?.[0]?.schoolId ||
    (workspaces?.[0] as any)?.schoolId ||
    '';

  // Role Gate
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
  const [receipts, setReceipts] = useState<ReceiptData[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedCampusId, setSelectedCampusId] = useState<string>('ALL');
  const [campuses, setCampuses] = useState<any[]>([]);
  const [page, setPage] = useState<number>(1);
  const [meta, setMeta] = useState<any>({ total: 0, totalPages: 1 });
  const [selectedReceipt, setSelectedReceipt] = useState<ReceiptData | null>(null);
  const [isModalOpen, setIsModalOpen] = useState<boolean>(false);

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

  // Load Receipts
  const loadReceipts = useCallback(async () => {
    if (!schoolId) return;
    setLoading(true);
    try {
      const params = new URLSearchParams();
      params.set('schoolId', schoolId);
      params.set('page', String(page));
      params.set('limit', '10');
      if (selectedCampusId !== 'ALL') params.set('campusId', selectedCampusId);
      if (searchQuery.trim()) params.set('search', searchQuery.trim());

      const res: any = await apiFetch<any>(`/api/v1/finance/receipts?${params.toString()}`);
      const payload = res?.data || res;
      if (payload) {
        if (Array.isArray(payload.data)) {
          setReceipts(payload.data);
          if (payload.meta) setMeta(payload.meta);
        } else if (Array.isArray(payload)) {
          setReceipts(payload);
        } else if (Array.isArray(payload.receipts)) {
          setReceipts(payload.receipts);
        }
      }
    } catch (err) {
      console.error('Failed to load receipts', err);
    } finally {
      setLoading(false);
    }
  }, [schoolId, page, selectedCampusId, searchQuery]);

  useEffect(() => {
    loadReceipts();
  }, [loadReceipts]);

  const handleOpenReceipt = async (receipt: ReceiptData) => {
    try {
      // Fetch full receipt details
      const full: any = await apiFetch<any>(`/api/v1/finance/receipts/${receipt.id}`);
      setSelectedReceipt(full?.data || full || receipt);
    } catch {
      setSelectedReceipt(receipt);
    }
    setIsModalOpen(true);
  };

  if (authLoading) {
    return (
      <div style={{ padding: '3rem', textAlign: 'center', color: 'var(--text-secondary)' }}>
        Loading finance authorization...
      </div>
    );
  }

  if (!isAuthorized) {
    return (
      <div style={{ padding: '3rem', maxWidth: '600px', margin: '0 auto', textAlign: 'center' }}>
        <div
          style={{
            padding: '2rem',
            background: 'rgba(239, 68, 68, 0.08)',
            border: '1px solid rgba(239, 68, 68, 0.2)',
            borderRadius: '16px',
          }}
        >
          <ShieldAlert className="w-12 h-12 text-rose-500 mx-auto mb-4" />
          <h2 style={{ fontSize: '1.25rem', fontWeight: 700, color: '#EF4444', marginBottom: '0.5rem' }}>
            Access Restricted
          </h2>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', lineHeight: 1.5 }}>
            You do not have the required permissions to view the Official Receipts Registry. This module is
            restricted to Bursars, Accountants, and Finance Administrators.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div style={{ padding: '2rem', maxWidth: '1440px', margin: '0 auto' }}>
      {/* Top Header */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '1rem',
          marginBottom: '2rem',
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '0.25rem' }}>
            <div
              style={{
                width: '40px',
                height: '40px',
                borderRadius: '10px',
                background: 'rgba(16, 185, 129, 0.15)',
                border: '1px solid rgba(16, 185, 129, 0.3)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Receipt className="w-5 h-5 text-emerald-500" />
            </div>
            <h1 style={{ fontSize: '1.75rem', fontWeight: 800, color: 'var(--text-primary)' }}>
              Official Payment Receipts
            </h1>
          </div>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
            Audit-grade registry of confirmed payment receipts with sequential numbering and double-entry reconciliation.
          </p>
        </div>

        {/* Quick Links */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <button
            onClick={() => router.push('/dashboard/finance/invoices')}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.5rem',
              padding: '0.625rem 1.125rem',
              borderRadius: '10px',
              background: 'var(--bg-secondary)',
              border: '1px solid var(--border-card)',
              color: 'var(--text-primary)',
              fontWeight: 600,
              fontSize: '0.875rem',
              cursor: 'pointer',
            }}
          >
            <FileText className="w-4 h-4 text-amber-500" />
            Invoicing & Billing
          </button>
          <button
            onClick={loadReceipts}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.5rem',
              padding: '0.625rem 1.125rem',
              borderRadius: '10px',
              background: 'var(--bg-secondary)',
              border: '1px solid var(--border-card)',
              color: 'var(--text-primary)',
              fontWeight: 600,
              fontSize: '0.875rem',
              cursor: 'pointer',
            }}
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {/* Filters & Search Bar */}
      <div
        style={{
          background: 'var(--bg-secondary)',
          border: '1px solid var(--border-card)',
          borderRadius: '14px',
          padding: '1.25rem',
          marginBottom: '1.5rem',
          display: 'flex',
          flexWrap: 'wrap',
          gap: '1rem',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', alignItems: 'center', flex: 1 }}>
          {/* Search Input */}
          <div style={{ position: 'relative', minWidth: '280px', flex: 1 }}>
            <Search
              className="w-4 h-4"
              style={{
                position: 'absolute',
                left: '12px',
                top: '50%',
                transform: 'translateY(-50%)',
                color: 'var(--text-secondary)',
              }}
            />
            <input
              type="text"
              placeholder="Search receipt #, payer, or student..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              style={{
                width: '100%',
                padding: '0.55rem 1rem 0.55rem 2.25rem',
                borderRadius: '8px',
                border: '1px solid var(--border-card)',
                background: 'var(--bg-card)',
                color: 'var(--text-primary)',
                fontSize: '0.875rem',
              }}
            />
          </div>

          {/* Campus Filter */}
          {campuses.length > 0 && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <Building2 className="w-4 h-4 text-emerald-500" />
              <select
                value={selectedCampusId}
                onChange={(e) => {
                  setSelectedCampusId(e.target.value);
                  setPage(1);
                }}
                style={{
                  padding: '0.55rem 0.875rem',
                  borderRadius: '8px',
                  border: '1px solid var(--border-card)',
                  background: 'var(--bg-card)',
                  color: 'var(--text-primary)',
                  fontSize: '0.875rem',
                  cursor: 'pointer',
                }}
              >
                <option value="ALL">All Campuses</option>
                {campuses.map((c: any) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {/* Total summary */}
        <div style={{ fontSize: '0.875rem', color: 'var(--text-secondary)', fontWeight: 500 }}>
          Total Issued: <strong style={{ color: 'var(--text-primary)' }}>{meta?.total || receipts.length}</strong>
        </div>
      </div>

      {/* Receipts Table */}
      <div
        style={{
          background: 'var(--bg-secondary)',
          border: '1px solid var(--border-card)',
          borderRadius: '14px',
          overflow: 'hidden',
          boxShadow: 'var(--shadow-card)',
        }}
      >
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.875rem' }}>
            <thead>
              <tr
                style={{
                  borderBottom: '1px solid var(--border-card)',
                  background: 'var(--bg-card)',
                  color: 'var(--text-secondary)',
                  fontWeight: 600,
                }}
              >
                <th style={{ padding: '0.875rem 1.25rem' }}>Receipt #</th>
                <th style={{ padding: '0.875rem 1.25rem' }}>Date</th>
                <th style={{ padding: '0.875rem 1.25rem' }}>Payer</th>
                <th style={{ padding: '0.875rem 1.25rem' }}>Student</th>
                <th style={{ padding: '0.875rem 1.25rem' }}>Channel</th>
                <th style={{ padding: '0.875rem 1.25rem' }}>Allocated / Total</th>
                <th style={{ padding: '0.875rem 1.25rem' }}>Status</th>
                <th style={{ padding: '0.875rem 1.25rem', textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={8} style={{ padding: '3rem', textAlign: 'center', color: 'var(--text-secondary)' }}>
                    <RefreshCw className="w-6 h-6 animate-spin mx-auto mb-2 text-emerald-500" />
                    Loading receipts...
                  </td>
                </tr>
              ) : !Array.isArray(receipts) || receipts.length === 0 ? (
                <tr>
                  <td colSpan={8} style={{ padding: '3rem', textAlign: 'center', color: 'var(--text-secondary)' }}>
                    <Receipt className="w-10 h-10 mx-auto mb-2 text-slate-500" />
                    No payment receipts found.
                  </td>
                </tr>
              ) : (
                receipts.map((receipt) => {
                  const studentName = receipt.student
                    ? `${receipt.student.firstName} ${receipt.student.lastName}`
                    : 'N/A';
                  return (
                    <tr
                      key={receipt.id}
                      style={{
                        borderBottom: '1px solid var(--border-subtle)',
                        transition: 'background 0.15s ease',
                      }}
                    >
                      <td style={{ padding: '1rem 1.25rem', fontWeight: 700, fontFamily: 'monospace' }}>
                        <span style={{ color: '#10B981' }}>{receipt.receiptNumber}</span>
                      </td>
                      <td style={{ padding: '1rem 1.25rem', color: 'var(--text-secondary)' }}>
                        {formatDate(receipt.receiptDate)}
                      </td>
                      <td style={{ padding: '1rem 1.25rem', fontWeight: 600, color: 'var(--text-primary)' }}>
                        {receipt.payerName}
                        {receipt.payerRelationship && (
                          <span
                            style={{
                              display: 'block',
                              fontSize: '0.75rem',
                              color: 'var(--text-secondary)',
                              fontWeight: 400,
                            }}
                          >
                            {receipt.payerRelationship}
                          </span>
                        )}
                      </td>
                      <td style={{ padding: '1rem 1.25rem', color: 'var(--text-primary)' }}>
                        {studentName}
                        {receipt.student?.admissionNumber && (
                          <span
                            style={{
                              display: 'block',
                              fontSize: '0.75rem',
                              color: 'var(--text-secondary)',
                              fontFamily: 'monospace',
                            }}
                          >
                            {receipt.student.admissionNumber}
                          </span>
                        )}
                      </td>
                      <td style={{ padding: '1rem 1.25rem' }}>
                        <span
                          style={{
                            fontSize: '0.75rem',
                            padding: '2px 8px',
                            borderRadius: '6px',
                            background: 'rgba(59, 130, 246, 0.12)',
                            color: '#3B82F6',
                            fontWeight: 600,
                          }}
                        >
                          {receipt.channel || receipt.payment?.channel || 'CASH'}
                        </span>
                      </td>
                      <td style={{ padding: '1rem 1.25rem', fontWeight: 700 }}>
                        <div style={{ color: 'var(--text-primary)' }}>
                          {formatCurrency(receipt.totalAmount, receipt.currency)}
                        </div>
                        {receipt.unappliedAmount > 0 && (
                          <div style={{ fontSize: '0.75rem', color: '#F59E0B', fontWeight: 500 }}>
                            +{formatCurrency(receipt.unappliedAmount, receipt.currency)} unapplied
                          </div>
                        )}
                      </td>
                      <td style={{ padding: '1rem 1.25rem' }}>
                        <span
                          style={{
                            fontSize: '0.75rem',
                            padding: '3px 8px',
                            borderRadius: '6px',
                            background: 'rgba(16, 185, 129, 0.12)',
                            color: '#10B981',
                            fontWeight: 600,
                            border: '1px solid rgba(16, 185, 129, 0.25)',
                          }}
                        >
                          CONFIRMED
                        </span>
                      </td>
                      <td style={{ padding: '1rem 1.25rem', textAlign: 'right' }}>
                        <button
                          onClick={() => handleOpenReceipt(receipt)}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.375rem',
                            padding: '0.45rem 0.85rem',
                            borderRadius: '8px',
                            background: 'rgba(16, 185, 129, 0.12)',
                            color: '#10B981',
                            border: '1px solid rgba(16, 185, 129, 0.3)',
                            fontSize: '0.8125rem',
                            fontWeight: 600,
                            cursor: 'pointer',
                            transition: 'all 0.15s ease',
                          }}
                        >
                          <Printer className="w-3.5 h-3.5" />
                          View & Print
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        {meta?.totalPages > 1 && (
          <div
            style={{
              padding: '1rem 1.25rem',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              borderTop: '1px solid var(--border-card)',
              background: 'var(--bg-card)',
            }}
          >
            <span style={{ fontSize: '0.8125rem', color: 'var(--text-secondary)' }}>
              Page {meta.page} of {meta.totalPages} ({meta.total} records)
            </span>
            <div style={{ display: 'flex', gap: '0.5rem' }}>
              <button
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                style={{
                  padding: '0.375rem 0.75rem',
                  borderRadius: '6px',
                  background: 'var(--bg-secondary)',
                  border: '1px solid var(--border-card)',
                  color: page <= 1 ? 'var(--text-disabled)' : 'var(--text-primary)',
                  cursor: page <= 1 ? 'not-allowed' : 'pointer',
                }}
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                disabled={page >= meta.totalPages}
                onClick={() => setPage((p) => Math.min(meta.totalPages, p + 1))}
                style={{
                  padding: '0.375rem 0.75rem',
                  borderRadius: '6px',
                  background: 'var(--bg-secondary)',
                  border: '1px solid var(--border-card)',
                  color: page >= meta.totalPages ? 'var(--text-disabled)' : 'var(--text-primary)',
                  cursor: page >= meta.totalPages ? 'not-allowed' : 'pointer',
                }}
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Receipt Print Modal */}
      <ReceiptPrintModal
        receipt={selectedReceipt}
        isOpen={isModalOpen}
        onClose={() => {
          setIsModalOpen(false);
          setSelectedReceipt(null);
        }}
      />
    </div>
  );
}
