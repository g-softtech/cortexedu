'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { usePortal } from '@/context/portal-context';
import { apiFetch } from '@/lib/api-client';
import {
  StudentPortalDisabledBanner,
  SectionDisabledBanner,
} from '@/components/portal/portal-policy-banner';
import {
  CreditCard,
  Receipt,
  CheckCircle2,
  RefreshCw,
  ShieldCheck,
  Lock,
} from 'lucide-react';

interface InvoiceItem {
  id: string;
  name: string;
  category: string;
  amount: number;
}

interface StudentInvoice {
  id: string;
  invoiceNumber: string;
  status: string;
  totalAmount: number;
  paidAmount: number;
  outstandingAmount: number;
  dueDate: string;
  items: InvoiceItem[];
}

interface StudentFinanceResponse {
  studentId: string;
  summary: {
    totalInvoiced: number;
    totalPaid: number;
    outstandingBalance: number;
  };
  invoices: StudentInvoice[];
}

export default function StudentFinancePage() {
  const { activeContext } = usePortal();

  const [financeData, setFinanceData] = useState<StudentFinanceResponse | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const portalConfig = activeContext?.portalConfig;
  const isStudentPortalEnabled = portalConfig?.isStudentPortalEnabled ?? false;
  const allowFinancials = portalConfig?.allowStudentFinancials ?? false;

  const fetchFinance = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await apiFetch<StudentFinanceResponse>('api/v1/portal/student/finance');
      if (res.success && res.data) {
        setFinanceData(res.data);
      } else {
        setError(res.message || 'Failed to retrieve financial ledger');
      }
    } catch (err: any) {
      setError(err.message || 'Error connecting to finance service');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isStudentPortalEnabled && allowFinancials) {
      fetchFinance();
    } else {
      setIsLoading(false);
    }
  }, [isStudentPortalEnabled, allowFinancials, fetchFinance]);

  if (!isStudentPortalEnabled && !isLoading) {
    return <StudentPortalDisabledBanner schoolName={activeContext?.activeSchool?.name} />;
  }

  if (!allowFinancials && !isLoading) {
    return (
      <div className="student-finance-view">
        <div className="portal-page-header">
          <div className="portal-page-title-group">
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.25rem' }}>
              <Link href="/portal/student" className="text-secondary" style={{ textDecoration: 'none', fontSize: '0.85rem' }}>
                &larr; Overview
              </Link>
            </div>
            <h1>School Fees & Billing</h1>
          </div>
        </div>

        <SectionDisabledBanner
          sectionName="Financial Ledger & Billing"
          title="Student Financial View Restricted"
          description="In accordance with school policy, tuition statements, invoices, and payment receipts are managed exclusively by registered parents and guardians. Please consult your guardian or the school bursar for billing inquiries."
          icon={<Lock size={32} className="text-amber" />}
        />
      </div>
    );
  }

  const summary = financeData?.summary;
  const invoices = financeData?.invoices || [];

  return (
    <div className="student-finance-view">
      <div className="portal-page-header">
        <div className="portal-page-title-group">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.25rem' }}>
            <Link href="/portal/student" className="text-secondary" style={{ textDecoration: 'none', fontSize: '0.85rem' }}>
              &larr; Overview
            </Link>
          </div>
          <h1>My School Fees & Invoices</h1>
          <p>Authorized student view of term tuition and fee structures</p>
        </div>

        <button
          onClick={fetchFinance}
          disabled={isLoading}
          className="btn-secondary"
          style={{ width: 'auto', padding: '0.5rem 1rem' }}
        >
          <RefreshCw size={15} className={isLoading ? 'animate-spin' : ''} />
          <span>Refresh</span>
        </button>
      </div>

      <section className="metrics-grid" aria-label="Fee Summary">
        <div className="metric-card gold glass-panel">
          <div className="metric-card-header">
            <span className="metric-label">Total Invoiced</span>
            <div className="metric-icon-box">
              <Receipt size={18} className="text-gold" />
            </div>
          </div>
          <div className="metric-card-body">
            <div className="metric-value">
              ₦{(summary?.totalInvoiced ?? 0).toLocaleString()}
            </div>
            <div className="metric-subtext">
              <span>{invoices.length} Registered Invoices</span>
            </div>
          </div>
        </div>

        <div className="metric-card emerald glass-panel">
          <div className="metric-card-header">
            <span className="metric-label">Total Settled</span>
            <div className="metric-icon-box">
              <CheckCircle2 size={18} className="text-emerald" />
            </div>
          </div>
          <div className="metric-card-body">
            <div className="metric-value">
              ₦{(summary?.totalPaid ?? 0).toLocaleString()}
            </div>
            <div className="metric-subtext">
              <span>Bursary confirmed</span>
            </div>
          </div>
        </div>

        <div className="metric-card danger glass-panel">
          <div className="metric-card-header">
            <span className="metric-label">Outstanding Balance</span>
            <div className="metric-icon-box">
              <CreditCard size={18} className="text-danger" />
            </div>
          </div>
          <div className="metric-card-body">
            <div className="metric-value">
              ₦{(summary?.outstandingBalance ?? 0).toLocaleString()}
            </div>
            <div className="metric-subtext">
              <span>Balance due</span>
            </div>
          </div>
        </div>
      </section>

      {/* Invoices Table */}
      <section className="glass-panel" style={{ padding: '1.5rem' }}>
        <h3 style={{ fontSize: '1.15rem', fontWeight: 700, marginBottom: '1.25rem' }}>
          Registered Invoices ({invoices.length})
        </h3>

        {invoices.length > 0 ? (
          <div className="portal-table-container">
            <table className="portal-table">
              <thead>
                <tr>
                  <th>Invoice Ref</th>
                  <th>Status</th>
                  <th>Due Date</th>
                  <th>Total (₦)</th>
                  <th>Paid (₦)</th>
                  <th>Outstanding (₦)</th>
                </tr>
              </thead>
              <tbody>
                {invoices.map((inv) => (
                  <tr key={inv.id}>
                    <td style={{ fontWeight: 700 }}>{inv.invoiceNumber}</td>
                    <td>
                      <span className={`status-pill ${inv.status === 'PAID' ? 'success' : 'warning'}`}>
                        {inv.status}
                      </span>
                    </td>
                    <td>{new Date(inv.dueDate).toLocaleDateString()}</td>
                    <td>₦{inv.totalAmount.toLocaleString()}</td>
                    <td style={{ color: 'var(--success)' }}>₦{inv.paidAmount.toLocaleString()}</td>
                    <td style={{ fontWeight: 700, color: inv.outstandingAmount > 0 ? 'var(--danger-text)' : 'var(--success)' }}>
                      ₦{inv.outstandingAmount.toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div style={{ textAlign: 'center', padding: '3rem 1rem', color: 'var(--text-secondary)' }}>
            <Receipt size={36} className="text-muted" style={{ margin: '0 auto 0.75rem auto' }} />
            <p style={{ fontWeight: 600 }}>No invoices on file</p>
          </div>
        )}
      </section>
    </div>
  );
}
