'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/context/auth-context';
import { ReadOnlyGuard } from '@/components/read-only-guard';
import { apiFetch } from '@/lib/api-client';
import {
  InvoiceRecord,
  BillingRunRecord,
  ChartOfAccount,
  FinBillingTargetType,
  FinFeeCategory,
  formatCurrency,
  formatDate,
} from '@/components/finance/finance-types';
import { InvoicesTable } from '@/components/finance/InvoicesTable';
import { BillingRunsTable } from '@/components/finance/BillingRunsTable';
import { BillingWizardModal } from '@/components/finance/BillingWizardModal';
import { BillingRunDetailsModal } from '@/components/finance/BillingRunDetailsModal';
import { InvoiceDetailsDrawer } from '@/components/finance/InvoiceDetailsDrawer';
import { AdHocInvoiceModal } from '@/components/finance/AdHocInvoiceModal';
import { InvoicePrintModal } from '@/components/finance/InvoicePrintModal';
import { VoidInvoiceModal } from '@/components/finance/VoidInvoiceModal';
import { RecordPaymentModal } from '@/components/finance/RecordPaymentModal';
import { HistoricalReconcileModal } from '@/components/finance/HistoricalReconcileModal';
import { CashierShiftModal } from '@/components/finance/CashierShiftModal';
import { AccountingPeriodsModal } from '@/components/finance/AccountingPeriodsModal';
import { ReceiptPrintModal, ReceiptData } from '@/components/finance/ReceiptPrintModal';
import {
  FileText,
  CreditCard,
  Plus,
  Layers,
  Sparkles,
  CheckCircle2,
  AlertCircle,
  Clock,
  DollarSign,
  TrendingUp,
  RefreshCw,
  ArrowRight,
  ShieldAlert,
  Receipt,
  FileMinus,
  Wallet,
  Scale,
  Calendar,
} from 'lucide-react';

export default function FinanceInvoicesPage() {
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

  // Workspace Tabs
  const [activeTab, setActiveTab] = useState<'invoices' | 'billing-runs'>('invoices');

  // Metadata States
  const [academicYears, setAcademicYears] = useState<any[]>([]);
  const [terms, setTerms] = useState<any[]>([]);
  const [campuses, setCampuses] = useState<any[]>([]);
  const [classes, setClasses] = useState<any[]>([]);
  const [accounts, setAccounts] = useState<ChartOfAccount[]>([]);
  const [feeStructures, setFeeStructures] = useState<any[]>([]);
  const [initialStudents, setInitialStudents] = useState<any[]>([]);

  // Notifications
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  // Invoices Tab State
  const [invoices, setInvoices] = useState<InvoiceRecord[]>([]);
  const [invoicesTotal, setInvoicesTotal] = useState(0);
  const [loadingInvoices, setLoadingInvoices] = useState(false);
  const [invoiceSearch, setInvoiceSearch] = useState('');
  const [invoiceStatus, setInvoiceStatus] = useState('ALL');
  const [invoiceCampusId, setInvoiceCampusId] = useState('ALL');
  const [invoiceClassId, setInvoiceClassId] = useState('ALL');
  const [invoicePage, setInvoicePage] = useState(1);
  const [invoiceLimit, setInvoiceLimit] = useState(25);

  // Billing Runs Tab State
  const [billingRuns, setBillingRuns] = useState<BillingRunRecord[]>([]);
  const [billingRunsTotal, setBillingRunsTotal] = useState(0);
  const [loadingRuns, setLoadingRuns] = useState(false);
  const [runStatus, setRunStatus] = useState('ALL');
  const [runCampusId, setRunCampusId] = useState('ALL');
  const [runPage, setRunPage] = useState(1);
  const [runLimit, setRunLimit] = useState(25);
  const [retryingRunId, setRetryingRunId] = useState<string | null>(null);

  // Modal States
  const [isWizardOpen, setIsWizardOpen] = useState(false);
  const [isAdHocOpen, setIsAdHocOpen] = useState(false);
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);
  const [isShiftModalOpen, setIsShiftModalOpen] = useState(false);
  const [isPeriodsModalOpen, setIsPeriodsModalOpen] = useState(false);
  const [selectedInvoiceForDetails, setSelectedInvoiceForDetails] = useState<InvoiceRecord | null>(null);
  const [selectedInvoiceForPrint, setSelectedInvoiceForPrint] = useState<InvoiceRecord | null>(null);
  const [selectedInvoiceForPayment, setSelectedInvoiceForPayment] = useState<InvoiceRecord | null>(null);
  const [selectedReceiptForPrint, setSelectedReceiptForPrint] = useState<ReceiptData | null>(null);
  const [selectedInvoiceForVoid, setSelectedInvoiceForVoid] = useState<InvoiceRecord | null>(null);
  const [selectedInvoiceForReconcile, setSelectedInvoiceForReconcile] = useState<InvoiceRecord | null>(null);
  const [selectedRunForDetails, setSelectedRunForDetails] = useState<BillingRunRecord | null>(null);
  const [voidingInProgress, setVoidingInProgress] = useState(false);

  // Load Metadata
  useEffect(() => {
    if (!schoolId || !isAuthorized) return;

    async function loadMetadata() {
      try {
        const [yearsRes, campusesRes, classesRes, accRes, feesRes, studentsRes] = await Promise.all([
          apiFetch<any[]>(`api/v1/academics/years?schoolId=${schoolId}`),
          apiFetch<any[]>(`api/v1/academics/campuses?schoolId=${schoolId}`),
          apiFetch<any[]>(`api/v1/academics/classes?schoolId=${schoolId}`),
          apiFetch<any[]>(`api/v1/finance/accounts?schoolId=${schoolId}`),
          apiFetch<any[]>(`api/v1/finance/fee-structures?schoolId=${schoolId}`),
          apiFetch<any>(`api/v1/students?schoolId=${schoolId}&limit=50`),
        ]);

        const yList = yearsRes.data || [];
        setAcademicYears(yList);
        const curYear = yList.find((y: any) => y.isCurrent) || yList[0];
        if (curYear) {
          setTerms(curYear.terms || []);
        }

        setCampuses(campusesRes.data || []);
        setClasses(classesRes.data || []);
        setAccounts(accRes.data || []);
        setFeeStructures(feesRes.data || []);

        const stList = Array.isArray(studentsRes.data)
          ? studentsRes.data
          : studentsRes.data?.items || studentsRes.data?.students || [];
        setInitialStudents(stList);
      } catch (err: any) {
        setError(err.message || 'Failed to initialize finance catalog metadata.');
      }
    }

    loadMetadata();
  }, [schoolId, isAuthorized]);

  // Fetch Invoices
  const fetchInvoices = useCallback(async () => {
    if (!schoolId || !isAuthorized) return;
    setLoadingInvoices(true);
    try {
      let query = `api/v1/finance/invoices?schoolId=${schoolId}&limit=${invoiceLimit}&offset=${(invoicePage - 1) * invoiceLimit}`;
      if (invoiceStatus && invoiceStatus !== 'ALL') query += `&status=${invoiceStatus}`;
      if (invoiceCampusId && invoiceCampusId !== 'ALL') query += `&campusId=${invoiceCampusId}`;
      if (invoiceClassId && invoiceClassId !== 'ALL') query += `&classId=${invoiceClassId}`;
      if (invoiceSearch.trim()) query += `&search=${encodeURIComponent(invoiceSearch.trim())}`;

      const res = await apiFetch<any>(query);
      if (res.data) {
        setInvoices(res.data.invoices || []);
        setInvoicesTotal(res.data.total || 0);
      }
    } catch (err: any) {
      setError(err.message || 'Failed to load invoices ledger.');
    } finally {
      setLoadingInvoices(false);
    }
  }, [schoolId, isAuthorized, invoiceLimit, invoicePage, invoiceStatus, invoiceCampusId, invoiceClassId, invoiceSearch]);

  // Fetch Billing Runs
  const fetchBillingRuns = useCallback(async () => {
    if (!schoolId || !isAuthorized) return;
    setLoadingRuns(true);
    try {
      let query = `api/v1/finance/billing-runs?schoolId=${schoolId}&limit=${runLimit}&offset=${(runPage - 1) * runLimit}`;
      if (runStatus && runStatus !== 'ALL') query += `&status=${runStatus}`;
      if (runCampusId && runCampusId !== 'ALL') query += `&campusId=${runCampusId}`;

      const res = await apiFetch<any>(query);
      if (res.data) {
        setBillingRuns(res.data.runs || []);
        setBillingRunsTotal(res.data.total || 0);
      }
    } catch (err: any) {
      setError(err.message || 'Failed to load billing runs.');
    } finally {
      setLoadingRuns(false);
    }
  }, [schoolId, isAuthorized, runLimit, runPage, runStatus, runCampusId]);

  // Initial & Filter Triggers
  useEffect(() => {
    fetchInvoices();
  }, [fetchInvoices]);

  useEffect(() => {
    fetchBillingRuns();
  }, [fetchBillingRuns]);

  // Search Students for Ad-Hoc Modal
  const handleSearchStudents = async (query: string): Promise<any[]> => {
    if (!schoolId) return [];
    try {
      const res = await apiFetch<any>(`api/v1/students?schoolId=${schoolId}&search=${encodeURIComponent(query)}&limit=20`);
      return Array.isArray(res.data) ? res.data : res.data?.items || res.data?.students || [];
    } catch {
      return [];
    }
  };

  // Open Invoice Details (Fetches complete details including lines and balanced journal entry)
  const handleSelectInvoice = async (inv: InvoiceRecord) => {
    setError(null);
    try {
      const res = await apiFetch<InvoiceRecord>(`api/v1/finance/invoices/${inv.id}?schoolId=${schoolId}`);
      if (!res.data) {
        throw new Error('Invoice details were not returned by the server.');
      }
      setSelectedInvoiceForDetails(res.data);
    } catch (err: any) {
      setSelectedInvoiceForDetails(null);
      setError(err?.message || `Failed to load details for invoice ${inv.invoiceNumber}.`);
    }
  };

  // Open Run Details (Fetches failure log and full metadata)
  const handleSelectRun = async (run: BillingRunRecord) => {
    try {
      const res = await apiFetch<BillingRunRecord>(`api/v1/finance/billing-runs/${run.id}?schoolId=${schoolId}`);
      setSelectedRunForDetails(res.data || run);
    } catch {
      setSelectedRunForDetails(run);
    }
  };

  // Execute Cohort Billing Run
  const handleExecuteBillingRun = async (payload: {
    schoolId: string;
    academicYearId: string;
    termId: string;
    feeStructureId: string;
    targetType: FinBillingTargetType;
    targetScopeId: string;
    campusId?: string;
    effectiveDate?: string;
    dueDate: string;
    idempotencyKey?: string;
    allowReplacementOfVoided?: boolean;
    notes?: string;
  }) => {
    const res = await apiFetch('api/v1/finance/billing-runs', {
      method: 'POST',
      body: JSON.stringify(payload),
    });

    setSuccessMessage('Billing run successfully queued and executed! Generated invoices have been committed to the ledger.');
    setTimeout(() => setSuccessMessage(null), 5000);

    await Promise.all([fetchBillingRuns(), fetchInvoices()]);
  };

  // Execute Ad-Hoc Invoice Creation
  const handleCreateAdHocInvoice = async (payload: {
    schoolId: string;
    studentId: string;
    academicYearId: string;
    termId: string;
    campusId?: string;
    dueDate: string;
    items: Array<{
      name: string;
      category: FinFeeCategory;
      quantity: number;
      unitAmount: number;
      revenueAccountId: string;
      description?: string;
    }>;
    idempotencyKey?: string;
    replacedInvoiceId?: string;
    justification?: string;
    notes?: string;
  }) => {
    await apiFetch('api/v1/finance/invoices/ad-hoc', {
      method: 'POST',
      body: JSON.stringify(payload),
    });

    setSuccessMessage('Ad-Hoc student invoice created successfully and posted to the general ledger.');
    setTimeout(() => setSuccessMessage(null), 5000);

    await fetchInvoices();
  };

  // Execute Invoice Voiding
  const handleConfirmVoidInvoice = async (invoiceId: string, reason: string) => {
    setVoidingInProgress(true);
    try {
      await apiFetch(`api/v1/finance/invoices/${invoiceId}/void`, {
        method: 'POST',
        body: JSON.stringify({
          schoolId,
          reason,
        }),
      });

      setSuccessMessage(`Invoice successfully voided. General ledger entries and debtor obligations reversed.`);
      setTimeout(() => setSuccessMessage(null), 4000);

      // Close open details drawer if it was the voided invoice
      if (selectedInvoiceForDetails?.id === invoiceId) {
        setSelectedInvoiceForDetails(null);
      }

      await fetchInvoices();
    } finally {
      setVoidingInProgress(false);
    }
  };

  // Retry Failed Billing Run
  const handleRetryBillingRun = async (runId: string) => {
    setRetryingRunId(runId);
    try {
      await apiFetch(`api/v1/finance/billing-runs/${runId}/retry`, {
        method: 'POST',
        body: JSON.stringify({ schoolId }),
      });

      setSuccessMessage('Billing run retry executed successfully! Failed student records reprocessed.');
      setTimeout(() => setSuccessMessage(null), 4000);

      await Promise.all([fetchBillingRuns(), fetchInvoices()]);

      // Refresh details modal if open
      if (selectedRunForDetails?.id === runId) {
        const res = await apiFetch<BillingRunRecord>(`api/v1/finance/billing-runs/${runId}?schoolId=${schoolId}`);
        setSelectedRunForDetails(res.data || null);
      }
    } catch (err: any) {
      setError(err.message || 'Failed to retry billing run.');
    } finally {
      setRetryingRunId(null);
    }
  };

  // KPI Calculations across loaded invoices
  const totalInvoicedSum = useMemo(() => {
    return invoices.reduce((sum, i) => sum + (Number(i.totalAmount) || 0), 0);
  }, [invoices]);

  const totalPaidSum = useMemo(() => {
    return invoices.reduce((sum, i) => sum + (Number(i.paidAmount) || 0), 0);
  }, [invoices]);

  const totalOutstandingSum = useMemo(() => {
    return invoices.reduce((sum, i) => sum + (Number(i.balanceRemaining) || 0), 0);
  }, [invoices]);

  const activeRunsCount = useMemo(() => {
    return billingRuns.filter((r) => r.status === 'PROCESSING' || r.status === 'PENDING').length;
  }, [billingRuns]);

  // Loading Screen
  if (authLoading) {
    return (
      <main style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <p style={{ color: 'var(--text-secondary)' }}>Loading authenticated session...</p>
      </main>
    );
  }

  // Access Control Screen
  if (!isAuthenticated || !isAuthorized) {
    return (
      <main style={{ minHeight: '100vh', padding: '2rem', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
        <ShieldAlert size={48} color="#EF4444" />
        <h2 style={{ marginTop: '1rem', fontSize: '1.4rem', fontWeight: 700 }}>Finance Workspace Restricted</h2>
        <p style={{ color: 'var(--text-secondary)', marginTop: '0.5rem', textAlign: 'center', maxWidth: '400px' }}>
          Invoicing and billing management requires Administrator, Bursar, or Accountant permissions.
        </p>
        <button onClick={() => router.push('/dashboard')} className="btn-primary" style={{ marginTop: '1.5rem' }}>
          Back to Dashboard
        </button>
      </main>
    );
  }

  return (
    <main
      style={{
        minHeight: '100vh',
        padding: '2rem 1.5rem',
        maxWidth: '1280px',
        margin: '0 auto',
        display: 'flex',
        flexDirection: 'column',
        gap: '1.75rem',
      }}
    >
      {/* Top Header & Breadcrumbs */}
      <header
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          flexWrap: 'wrap',
          gap: '1rem',
          borderBottom: '1px solid var(--border-subtle)',
          paddingBottom: '1.25rem',
        }}
      >
        <div>
          {/* Breadcrumb Navigation */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: '0.4rem' }}>
            <button
              onClick={() => router.push('/dashboard')}
              style={{ background: 'none', border: 'none', color: 'inherit', cursor: 'pointer', padding: 0 }}
            >
              Dashboard
            </button>
            <span>&rsaquo;</span>
            <button
              onClick={() => router.push('/dashboard/finance/fee-structures')}
              style={{ background: 'none', border: 'none', color: 'inherit', cursor: 'pointer', padding: 0 }}
            >
              Finance
            </button>
            <span>&rsaquo;</span>
            <span style={{ color: 'var(--text-primary)', fontWeight: 600 }}>Invoicing & Billing</span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <div
              style={{
                width: '46px',
                height: '46px',
                borderRadius: '12px',
                background: 'linear-gradient(135deg, rgba(217, 119, 6, 0.25) 0%, rgba(13, 148, 136, 0.25) 100%)',
                border: '1px solid rgba(217, 119, 6, 0.4)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: 'var(--gold-glow)',
              }}
            >
              <FileText size={24} />
            </div>
            <div>
              <h1 style={{ fontSize: '1.55rem', fontWeight: 800, color: 'var(--text-primary)' }}>
                Invoicing & Billing Workspace
              </h1>
              <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                Cohort billing runs, itemized student invoices, balanced journal postings, and debtor ledger.
              </p>
            </div>
          </div>
        </div>

        {/* Primary Action Buttons */}
        <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', alignItems: 'center' }}>
          <button
            id="btn-goto-fee-catalog"
            onClick={() => router.push('/dashboard/finance/fee-structures')}
            className="btn-secondary"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.45rem',
              padding: '0.65rem 1rem',
              fontSize: '0.85rem',
              borderColor: 'rgba(217, 119, 6, 0.3)',
            }}
          >
            <CreditCard size={15} color="var(--gold-glow)" />
            <span>Fee Catalog</span>
          </button>

          <button
            id="btn-goto-receipts"
            onClick={() => router.push('/dashboard/finance/receipts')}
            className="btn-secondary"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.45rem',
              padding: '0.65rem 1rem',
              fontSize: '0.85rem',
              borderColor: 'rgba(16, 185, 129, 0.3)',
              color: '#10B981',
            }}
          >
            <Receipt size={15} color="#10B981" />
            <span>Official Receipts</span>
          </button>

          <button
            id="btn-goto-credit-notes"
            onClick={() => router.push('/dashboard/finance/credit-notes')}
            className="btn-secondary"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.45rem',
              padding: '0.65rem 1rem',
              fontSize: '0.85rem',
              borderColor: 'rgba(56, 189, 248, 0.3)',
              color: '#38BDF8',
            }}
          >
            <FileMinus size={15} color="#38BDF8" />
            <span>Credit Notes</span>
          </button>

          <button
            id="btn-goto-refunds"
            onClick={() => router.push('/dashboard/finance/refunds')}
            className="btn-secondary"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.45rem',
              padding: '0.65rem 1rem',
              fontSize: '0.85rem',
              borderColor: 'rgba(245, 158, 11, 0.3)',
              color: '#F59E0B',
            }}
          >
            <RefreshCw size={15} color="#F59E0B" />
            <span>Refunds</span>
          </button>

          <button
            id="btn-goto-wallets"
            onClick={() => router.push('/dashboard/finance/wallets')}
            className="btn-secondary"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.45rem',
              padding: '0.65rem 1rem',
              fontSize: '0.85rem',
              borderColor: 'rgba(210, 173, 54, 0.3)',
              color: '#D2AD36',
            }}
          >
            <Wallet size={15} color="#D2AD36" />
            <span>Family Wallets</span>
          </button>

          <button
            id="btn-goto-reports"
            onClick={() => router.push('/dashboard/finance/reports')}
            className="btn-secondary"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.45rem',
              padding: '0.65rem 1rem',
              fontSize: '0.85rem',
              borderColor: 'rgba(99, 102, 241, 0.3)',
              color: '#818CF8',
            }}
          >
            <Scale size={15} color="#818CF8" />
            <span>Reconciliation</span>
          </button>

          <button
            id="btn-accounting-periods"
            onClick={() => setIsPeriodsModalOpen(true)}
            className="btn-secondary"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.45rem',
              padding: '0.65rem 1rem',
              fontSize: '0.85rem',
              borderColor: 'rgba(16, 185, 129, 0.35)',
              color: '#34D399',
            }}
          >
            <Calendar size={15} color="#34D399" />
            <span>Accounting Periods</span>
          </button>

          <button
            id="btn-cashier-shift"
            onClick={() => setIsShiftModalOpen(true)}
            className="btn-secondary"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.45rem',
              padding: '0.65rem 1rem',
              fontSize: '0.85rem',
              borderColor: 'rgba(245, 158, 11, 0.35)',
              color: '#F59E0B',
            }}
          >
            <Clock size={15} color="#F59E0B" />
            <span>Cashier Till & Shift</span>
          </button>

          <ReadOnlyGuard>
            <button
              id="btn-cashier-desk"
              onClick={() => {
                setSelectedInvoiceForPayment(null);
                setIsPaymentModalOpen(true);
              }}
              className="btn-primary"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.45rem',
              padding: '0.65rem 1.25rem',
              fontSize: '0.85rem',
              fontWeight: 700,
              background: 'linear-gradient(135deg, #10B981 0%, #059669 100%)',
              borderColor: '#10B981',
              color: '#FFFFFF',
              boxShadow: '0 4px 14px rgba(16, 185, 129, 0.25)',
            }}
          >
            <Receipt size={16} />
            <span>Cashier Desk Settlement</span>
          </button>
          </ReadOnlyGuard>

          <button
            id="btn-create-adhoc-invoice"
            onClick={() => setIsAdHocOpen(true)}
            className="btn-secondary"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.45rem',
              padding: '0.65rem 1.15rem',
              fontSize: '0.85rem',
              color: '#38BDF8',
              borderColor: 'rgba(56, 189, 248, 0.4)',
            }}
          >
            <Plus size={16} />
            <span>Create Ad-Hoc Invoice</span>
          </button>

          <button
            id="btn-new-billing-run"
            onClick={() => setIsWizardOpen(true)}
            className="btn-primary"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.45rem',
              padding: '0.65rem 1.35rem',
              fontSize: '0.85rem',
              background: 'linear-gradient(135deg, #D97706 0%, #B45309 100%)',
            }}
          >
            <Sparkles size={16} />
            <span>New Billing Run</span>
          </button>
        </div>
      </header>

      {/* Notifications */}
      {successMessage && (
        <div
          style={{
            padding: '0.85rem 1.25rem',
            borderRadius: '10px',
            background: 'rgba(16, 185, 129, 0.15)',
            border: '1px solid #10B981',
            color: '#34D399',
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
            fontSize: '0.875rem',
          }}
        >
          <CheckCircle2 size={18} />
          <span>{successMessage}</span>
        </div>
      )}

      {error && (
        <div
          style={{
            padding: '0.85rem 1.25rem',
            borderRadius: '10px',
            background: 'rgba(239, 68, 68, 0.15)',
            border: '1px solid #EF4444',
            color: '#F87171',
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
            fontSize: '0.875rem',
          }}
        >
          <AlertCircle size={18} />
          <span>{error}</span>
        </div>
      )}

      {/* KPI Summary Metrics Grid */}
      <section style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1rem' }}>
        <div
          style={{
            background: 'var(--bg-card)',
            padding: '1.25rem',
            borderRadius: '14px',
            border: '1px solid var(--border-subtle)',
            display: 'flex',
            alignItems: 'center',
            gap: '1rem',
          }}
        >
          <div
            style={{
              width: '44px',
              height: '44px',
              borderRadius: '10px',
              background: 'rgba(217, 119, 6, 0.15)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: 'var(--gold-glow)',
            }}
          >
            <DollarSign size={22} />
          </div>
          <div>
            <div style={{ fontSize: '0.785rem', color: 'var(--text-muted)', fontWeight: 600 }}>Total Assessed Invoiced</div>
            <div style={{ fontSize: '1.35rem', fontWeight: 800, color: 'var(--text-primary)', marginTop: '0.15rem' }}>
              {formatCurrency(totalInvoicedSum)}
            </div>
          </div>
        </div>

        <div
          style={{
            background: 'var(--bg-card)',
            padding: '1.25rem',
            borderRadius: '14px',
            border: '1px solid var(--border-subtle)',
            display: 'flex',
            alignItems: 'center',
            gap: '1rem',
          }}
        >
          <div
            style={{
              width: '44px',
              height: '44px',
              borderRadius: '10px',
              background: 'rgba(16, 185, 129, 0.15)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#34D399',
            }}
          >
            <CheckCircle2 size={22} />
          </div>
          <div>
            <div style={{ fontSize: '0.785rem', color: 'var(--text-muted)', fontWeight: 600 }}>Total Collected to Date</div>
            <div style={{ fontSize: '1.35rem', fontWeight: 800, color: '#34D399', marginTop: '0.15rem' }}>
              {formatCurrency(totalPaidSum)}
            </div>
          </div>
        </div>

        <div
          style={{
            background: 'var(--bg-card)',
            padding: '1.25rem',
            borderRadius: '14px',
            border: '1px solid var(--border-subtle)',
            display: 'flex',
            alignItems: 'center',
            gap: '1rem',
          }}
        >
          <div
            style={{
              width: '44px',
              height: '44px',
              borderRadius: '10px',
              background: 'rgba(239, 68, 68, 0.15)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#F87171',
            }}
          >
            <AlertCircle size={22} />
          </div>
          <div>
            <div style={{ fontSize: '0.785rem', color: 'var(--text-muted)', fontWeight: 600 }}>Outstanding Debtor Balance</div>
            <div style={{ fontSize: '1.35rem', fontWeight: 800, color: '#F87171', marginTop: '0.15rem' }}>
              {formatCurrency(totalOutstandingSum)}
            </div>
          </div>
        </div>

        <div
          style={{
            background: 'var(--bg-card)',
            padding: '1.25rem',
            borderRadius: '14px',
            border: '1px solid var(--border-subtle)',
            display: 'flex',
            alignItems: 'center',
            gap: '1rem',
          }}
        >
          <div
            style={{
              width: '44px',
              height: '44px',
              borderRadius: '10px',
              background: 'rgba(56, 189, 248, 0.15)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#38BDF8',
            }}
          >
            <Layers size={22} />
          </div>
          <div>
            <div style={{ fontSize: '0.785rem', color: 'var(--text-muted)', fontWeight: 600 }}>Billing Runs Execution</div>
            <div style={{ fontSize: '1.35rem', fontWeight: 800, color: 'var(--text-primary)', marginTop: '0.15rem' }}>
              {billingRunsTotal}{' '}
              <span style={{ fontSize: '0.85rem', fontWeight: 600, color: activeRunsCount > 0 ? '#38BDF8' : 'var(--text-muted)' }}>
                ({activeRunsCount} active)
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Tab Navigation */}
      <div style={{ display: 'flex', borderBottom: '1px solid var(--border-subtle)', gap: '1.5rem' }}>
        <button
          id="tab-invoices"
          onClick={() => setActiveTab('invoices')}
          style={{
            background: 'none',
            border: 'none',
            padding: '0.75rem 0.5rem',
            fontSize: '0.95rem',
            fontWeight: 700,
            color: activeTab === 'invoices' ? 'var(--gold-glow)' : 'var(--text-secondary)',
            borderBottom: activeTab === 'invoices' ? '2px solid var(--gold-glow)' : '2px solid transparent',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
          }}
        >
          <FileText size={17} />
          <span>Invoices Ledger</span>
          <span
            style={{
              fontSize: '0.75rem',
              padding: '2px 8px',
              borderRadius: '9999px',
              background: activeTab === 'invoices' ? 'rgba(217, 119, 6, 0.2)' : 'rgba(255, 255, 255, 0.08)',
              color: activeTab === 'invoices' ? 'var(--gold-glow)' : 'var(--text-muted)',
            }}
          >
            {invoicesTotal}
          </span>
        </button>

        <button
          id="tab-billing-runs"
          onClick={() => setActiveTab('billing-runs')}
          style={{
            background: 'none',
            border: 'none',
            padding: '0.75rem 0.5rem',
            fontSize: '0.95rem',
            fontWeight: 700,
            color: activeTab === 'billing-runs' ? 'var(--gold-glow)' : 'var(--text-secondary)',
            borderBottom: activeTab === 'billing-runs' ? '2px solid var(--gold-glow)' : '2px solid transparent',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
          }}
        >
          <Layers size={17} />
          <span>Cohort Billing Runs</span>
          <span
            style={{
              fontSize: '0.75rem',
              padding: '2px 8px',
              borderRadius: '9999px',
              background: activeTab === 'billing-runs' ? 'rgba(217, 119, 6, 0.2)' : 'rgba(255, 255, 255, 0.08)',
              color: activeTab === 'billing-runs' ? 'var(--gold-glow)' : 'var(--text-muted)',
            }}
          >
            {billingRunsTotal}
          </span>
        </button>
      </div>

      {/* Tab Panels */}
      {activeTab === 'invoices' && (
        <InvoicesTable
          invoices={invoices}
          totalCount={invoicesTotal}
          loading={loadingInvoices}
          search={invoiceSearch}
          onSearchChange={setInvoiceSearch}
          selectedStatus={invoiceStatus}
          onStatusChange={setInvoiceStatus}
          selectedCampusId={invoiceCampusId}
          onCampusChange={setInvoiceCampusId}
          selectedClassId={invoiceClassId}
          onClassChange={setInvoiceClassId}
          campuses={campuses}
          classes={classes}
          page={invoicePage}
          limit={invoiceLimit}
          onPageChange={setInvoicePage}
          onLimitChange={(l) => {
            setInvoiceLimit(l);
            setInvoicePage(1);
          }}
          onResetFilters={() => {
            setInvoiceSearch('');
            setInvoiceStatus('ALL');
            setInvoiceCampusId('ALL');
            setInvoiceClassId('ALL');
            setInvoicePage(1);
          }}
          onSelectInvoice={handleSelectInvoice}
          onPrintInvoice={(inv) => setSelectedInvoiceForPrint(inv)}
          onVoidInvoice={(inv) => setSelectedInvoiceForVoid(inv)}
          onRecordPayment={(inv) => setSelectedInvoiceForPayment(inv)}
        />
      )}

      {activeTab === 'billing-runs' && (
        <BillingRunsTable
          runs={billingRuns}
          totalCount={billingRunsTotal}
          loading={loadingRuns}
          selectedStatus={runStatus}
          onStatusChange={setRunStatus}
          selectedCampusId={runCampusId}
          onCampusChange={setRunCampusId}
          campuses={campuses}
          page={runPage}
          limit={runLimit}
          onPageChange={setRunPage}
          onLimitChange={(l) => {
            setRunLimit(l);
            setRunPage(1);
          }}
          onRefresh={fetchBillingRuns}
          onSelectRun={handleSelectRun}
          onRetryRun={(r) => handleRetryBillingRun(r.id)}
          retryingRunId={retryingRunId}
        />
      )}

      {/* Modals & Drawers */}
      <BillingWizardModal
        isOpen={isWizardOpen}
        onClose={() => setIsWizardOpen(false)}
        schoolId={schoolId}
        academicYears={academicYears}
        campuses={campuses}
        classes={classes}
        feeStructures={feeStructures}
        onOpenAccountingPeriods={() => setIsPeriodsModalOpen(true)}
        onExecute={handleExecuteBillingRun}
      />

      <BillingRunDetailsModal
        run={selectedRunForDetails}
        isOpen={!!selectedRunForDetails}
        onClose={() => setSelectedRunForDetails(null)}
        onRetry={handleRetryBillingRun}
        retrying={retryingRunId === selectedRunForDetails?.id}
      />

      <InvoiceDetailsDrawer
        invoice={selectedInvoiceForDetails}
        isOpen={!!selectedInvoiceForDetails}
        onClose={() => setSelectedInvoiceForDetails(null)}
        onPrint={(inv) => {
          setSelectedInvoiceForPrint(inv);
        }}
        onVoid={(inv) => {
          setSelectedInvoiceForVoid(inv);
        }}
        onRecordPayment={(inv) => {
          setSelectedInvoiceForDetails(null);
          setSelectedInvoiceForPayment(inv);
        }}
        onReconcileHistorical={(inv) => {
          setSelectedInvoiceForDetails(null);
          setSelectedInvoiceForReconcile(inv);
        }}
      />

      <HistoricalReconcileModal
        isOpen={!!selectedInvoiceForReconcile}
        invoice={selectedInvoiceForReconcile}
        schoolId={schoolId}
        onClose={() => setSelectedInvoiceForReconcile(null)}
        onSuccess={() => {
          setSelectedInvoiceForReconcile(null);
          setSuccessMessage(`Invoice ${selectedInvoiceForReconcile?.invoiceNumber || ''} historically reconciled successfully.`);
          fetchInvoices();
        }}
      />

      <AdHocInvoiceModal
        isOpen={isAdHocOpen}
        onClose={() => setIsAdHocOpen(false)}
        schoolId={schoolId}
        academicYears={academicYears}
        campuses={campuses}
        accounts={accounts}
        students={initialStudents}
        onSearchStudents={handleSearchStudents}
        onSave={handleCreateAdHocInvoice}
      />

      <InvoicePrintModal
        invoice={selectedInvoiceForPrint}
        isOpen={!!selectedInvoiceForPrint}
        onClose={() => setSelectedInvoiceForPrint(null)}
        schoolId={schoolId}
        school={{
          name: activeWorkspace?.schoolName || activeWorkspace?.name || 'SchoolOS Institutional Academy',
        }}
      />

      <VoidInvoiceModal
        invoice={selectedInvoiceForVoid}
        isOpen={!!selectedInvoiceForVoid}
        onClose={() => setSelectedInvoiceForVoid(null)}
        onConfirmVoid={handleConfirmVoidInvoice}
        submitting={voidingInProgress}
      />

      <CashierShiftModal
        isOpen={isShiftModalOpen}
        onClose={() => setIsShiftModalOpen(false)}
        schoolId={schoolId}
        onShiftUpdated={() => fetchInvoices()}
      />

      <AccountingPeriodsModal
        isOpen={isPeriodsModalOpen}
        onClose={() => setIsPeriodsModalOpen(false)}
        schoolId={schoolId}
        schoolName={activeWorkspace?.schoolName || activeWorkspace?.name || 'SchoolOS Academy'}
        academicYears={academicYears}
        onPeriodsChanged={() => fetchInvoices()}
      />

      <RecordPaymentModal
        isOpen={isPaymentModalOpen || !!selectedInvoiceForPayment}
        invoice={selectedInvoiceForPayment}
        schoolId={schoolId}
        onClose={() => {
          setIsPaymentModalOpen(false);
          setSelectedInvoiceForPayment(null);
        }}
        onSuccess={(receipt) => {
          fetchInvoices();
          setIsPaymentModalOpen(false);
          setSelectedInvoiceForPayment(null);
          if (receipt) {
            setSelectedReceiptForPrint(receipt);
          }
        }}
      />

      <ReceiptPrintModal
        isOpen={!!selectedReceiptForPrint}
        receipt={selectedReceiptForPrint}
        onClose={() => setSelectedReceiptForPrint(null)}
      />
    </main>
  );
}
