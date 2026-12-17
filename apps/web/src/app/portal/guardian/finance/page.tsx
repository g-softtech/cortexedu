'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import Link from 'next/link';
import { usePortal } from '@/context/portal-context';
import { apiFetch, downloadAuthenticatedPdf } from '@/lib/api-client';
import {
  isWalletTransactionCredit,
  formatWalletTransactionDescription,
} from '@/components/finance/finance-types';
import { ReceiptPrintModal, ReceiptData } from '@/components/finance/ReceiptPrintModal';
import {
  CreditCard,
  Wallet,
  AlertCircle,
  CheckCircle2,
  Clock,
  RefreshCw,
  ShieldCheck,
  ChevronDown,
  ChevronUp,
  Info,
  ArrowRight,
  X,
  PlusCircle,
  History,
  TrendingDown,
  TrendingUp,
  Eye,
  Download,
} from 'lucide-react';
import { ReceiptNaira } from '@/components/portal/ReceiptNaira';

interface InvoiceItem {
  id: string;
  name: string;
  category: string;
  amount: number;
}

interface PaymentAllocationItem {
  allocationId: string;
  allocatedAmount: number;
  paymentNumber: string;
  channel: string;
  paymentDate: string;
  settlementStatus: string;
  receiptId?: string | null;
  receiptNumber?: string | null;
}

interface WardInvoice {
  id: string;
  invoiceNumber: string;
  status: 'DRAFT' | 'ISSUED' | 'PARTIALLY_PAID' | 'PAID' | 'OVERDUE' | 'VOIDED';
  totalAmount: number;
  paidAmount: number;
  outstandingAmount: number;
  dueDate: string;
  issueDate: string;
  items: InvoiceItem[];
  payments: PaymentAllocationItem[];
}

interface FamilyWalletInfo {
  id: string;
  walletNumber: string;
  balance: number;
  status: string;
  currency: string;
}

interface WardFinanceResponse {
  studentId: string;
  wallet?: FamilyWalletInfo | null;
  summary: {
    totalInvoiced: number;
    totalPaid: number;
    outstandingBalance: number;
  };
  invoices: WardInvoice[];
}

interface WalletTransactionItem {
  id: string;
  transactionNumber: string;
  type: string;
  direction?: string;
  status?: string;
  amount: number;
  balanceBefore: number;
  balanceAfter: number;
  description?: string | null;
  notes?: string | null;
  channel?: string | null;
  reference?: string | null;
  receiptId?: string | null;
  receiptNumber?: string | null;
  createdAt: string;
}

interface FeeBreakdownData {
  invoiceAmount: number;
  baseFee: number;
  vatAmount: number;
  gatewayFee: number;
  totalPayable: number;
  netSchoolAmount: number;
  vatIncludedInFee: boolean;
  vatPricingMode: string;
  channel: string;
}

export default function GuardianFinancePage() {
  const [refunds, setRefunds] = useState<any[]>([]);
  const {
    activeContext,
    selectedWardId,
    selectedWard,
    setSelectedWardId,
  } = usePortal();

  const [activeTab, setActiveTab] = useState<'INVOICES' | 'WALLET'>('INVOICES');
  const [financeData, setFinanceData] = useState<WardFinanceResponse | null>(null);
  const [walletInfo, setWalletInfo] = useState<FamilyWalletInfo | null>(null);
  const [transactions, setTransactions] = useState<WalletTransactionItem[]>([]);
  const [isLoadingTransactions, setIsLoadingTransactions] = useState<boolean>(false);

  const [expandedInvoiceId, setExpandedInvoiceId] = useState<string | null>(null);
  const [selectedInvoiceForPayment, setSelectedInvoiceForPayment] = useState<WardInvoice | null>(null);
  const [selectedInvoiceForWalletSpend, setSelectedInvoiceForWalletSpend] = useState<WardInvoice | null>(null);
  const [spendAmount, setSpendAmount] = useState<number>(0);
  const [isSubmittingSpend, setIsSubmittingSpend] = useState<boolean>(false);
  const [spendMessage, setSpendMessage] = useState<{ text: string; type: 'success' | 'error' } | null>(null);

  // Top Up State
  const [isTopUpModalOpen, setIsTopUpModalOpen] = useState<boolean>(false);
  const [topUpAmount, setTopUpAmount] = useState<number>(10000);
  const [topUpProvider, setTopUpProvider] = useState<'PAYSTACK' | 'MONNIFY'>('PAYSTACK');
  const [isSubmittingTopUp, setIsSubmittingTopUp] = useState<boolean>(false);
  const [topUpResult, setTopUpResult] = useState<{ reference: string; authorizationUrl?: string } | null>(null);
  const [topUpMessage, setTopUpMessage] = useState<{ text: string; type: 'success' | 'error' } | null>(null);

  const [feeBreakdown, setFeeBreakdown] = useState<FeeBreakdownData | null>(null);
  const [isCalculatingFee, setIsCalculatingFee] = useState<boolean>(false);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedReceiptForPreview, setSelectedReceiptForPreview] = useState<ReceiptData | null>(null);
  const [loadingReceiptId, setLoadingReceiptId] = useState<string | null>(null);

  const wards = activeContext?.guardianData?.wards || [];
  const currentWardId = selectedWardId || wards[0]?.wardId;
  const activeSchoolId = activeContext?.activeSchool?.id;

  const handleViewReceipt = async (receiptId: string) => {
    if (!activeSchoolId || !receiptId) return;
    setLoadingReceiptId(receiptId);
    setError(null);
    try {
      const res = await apiFetch<ReceiptData>(
        `api/v1/finance/guardian/receipts/${receiptId}?schoolId=${activeSchoolId}`
      );
      if (res.success && res.data) {
        setSelectedReceiptForPreview(res.data);
      } else {
        setError(res.message || 'Unable to load payment receipt.');
      }
    } catch (err: any) {
      setError(err?.message || 'Unable to load payment receipt.');
    } finally {
      setLoadingReceiptId(null);
    }
  };

  const handleDownloadReceiptPdf = async (receiptId: string, receiptNumber?: string | null) => {
    if (!activeSchoolId || !receiptId) return;
    setError(null);
    try {
      await downloadAuthenticatedPdf(
        `api/v1/finance/guardian/receipts/${receiptId}/pdf?schoolId=${activeSchoolId}`,
        `Receipt-${receiptNumber || receiptId}.pdf`
      );
    } catch (err: any) {
      setError(err?.message || 'Failed to download receipt PDF.');
    }
  };

  // Fetch Ward Financial Ledger & Wallet
  const fetchFinance = useCallback(async (wardId: string) => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await apiFetch<WardFinanceResponse>(
        `api/v1/portal/guardian/wards/${wardId}/finance`
      );
      if (res.success && res.data) {
        setFinanceData(res.data);
        if (res.data.wallet) {
          setWalletInfo(res.data.wallet);
        }
      } else {
        setError(res.message || 'Failed to retrieve financial ledger');
      }
    } catch (err: any) {
      setError(err.message || 'Error connecting to finance service');
    } finally {
      setIsLoading(false);
    }
  }, []);

  // Fetch Wallet Transactions
  const fetchWalletTransactions = useCallback(async () => {
    if (!activeSchoolId) return;
    setIsLoadingTransactions(true);
    try {
      const res = await apiFetch<any>(
        `api/v1/finance/guardian/wallet/transactions?schoolId=${activeSchoolId}&limit=50`
      );
      if (res.success && res.data) {
        setTransactions(res.data.items || res.data || []);
      }
    } catch (err) {
      // Non-blocking
    } finally {
      setIsLoadingTransactions(false);
    }
  }, [activeSchoolId]);

  useEffect(() => {
    if (currentWardId) {
      fetchFinance(currentWardId);
    }
  }, [currentWardId, fetchFinance]);

  useEffect(() => {
    if (activeTab === 'WALLET') {
      fetchWalletTransactions();
    }
  }, [activeTab, fetchWalletTransactions]);

  useEffect(() => {
    if (!activeSchoolId) return;
    apiFetch<any[]>(`api/v1/finance/guardian/refunds?schoolId=${activeSchoolId}`)
      .then((res) => {
        if (res?.success && Array.isArray(res.data)) {
          setRefunds(res.data);
        }
      })
      .catch(() => {});
  }, [activeSchoolId]);

  const summary = financeData?.summary;
  const invoices = financeData?.invoices || [];

  // Paystack Mode A Fee calculation breakdown
  const calculateFeeBreakdown = useCallback((net: number, provider: 'PAYSTACK' | 'MONNIFY' = 'PAYSTACK'): FeeBreakdownData => {
    if (net <= 0) {
      return {
        invoiceAmount: 0,
        baseFee: 0,
        vatAmount: 0,
        gatewayFee: 0,
        totalPayable: 0,
        netSchoolAmount: 0,
        vatIncludedInFee: true,
        vatPricingMode: 'MODE_A_VAT_INCLUSIVE',
        channel: 'CARD',
      };
    }
    const rate = 0.015;
    const flat = provider === 'PAYSTACK' && net >= 2500 ? 100 : 0;
    const cap = provider === 'PAYSTACK' ? 2000 : 1000;
    const vatRate = 0.075;
    const uncappedGross = (net + flat) / (1 - rate);
    const calcFee = uncappedGross - net;
    const totalFee = calcFee > cap ? cap : Math.round(calcFee * 100) / 100;
    const gross = Math.round((net + totalFee) * 100) / 100;
    const baseFee = Math.round((totalFee / (1 + vatRate)) * 100) / 100;
    const vatAmount = Math.round((totalFee - baseFee) * 100) / 100;
    return {
      invoiceAmount: net,
      baseFee,
      vatAmount,
      gatewayFee: totalFee,
      totalPayable: gross,
      netSchoolAmount: net,
      vatIncludedInFee: true,
      vatPricingMode: 'MODE_A_VAT_INCLUSIVE',
      channel: 'CARD',
    };
  }, []);

  // Calculate fee breakdown for Paystack modal
  useEffect(() => {
    if (!selectedInvoiceForPayment) {
      setFeeBreakdown(null);
      return;
    }
    const netAmount = selectedInvoiceForPayment.outstandingAmount;
    setFeeBreakdown(calculateFeeBreakdown(netAmount, 'PAYSTACK'));
  }, [selectedInvoiceForPayment, calculateFeeBreakdown]);

  // Live top-up fee calculation
  const topUpFee = useMemo(() => {
    return calculateFeeBreakdown(topUpAmount, topUpProvider);
  }, [topUpAmount, topUpProvider, calculateFeeBreakdown]);

  // Handle Wallet Top-Up Submission
  const handleTopUpSubmit = async () => {
    if (!activeSchoolId || topUpAmount <= 0) return;
    setIsSubmittingTopUp(true);
    setTopUpMessage(null);
    try {
      const res = await apiFetch<any>('api/v1/finance/guardian/wallet/top-up', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          schoolId: activeSchoolId,
          amount: topUpAmount,
          provider: topUpProvider,
          channel: 'CARD',
        }),
      });

      if (res.success && res.data) {
        setTopUpResult(res.data);
        setTopUpMessage({
          text: `Top-up initiated! Reference: ${res.data.reference}. Gross charged: ₦${res.data.grossAmount?.toLocaleString() || topUpFee.totalPayable.toLocaleString()}.`,
          type: 'success',
        });
      } else {
        setTopUpMessage({
          text: res.message || 'Failed to initialize wallet top-up',
          type: 'error',
        });
      }
    } catch (err: any) {
      setTopUpMessage({
        text: err.message || 'Network error initializing top-up',
        type: 'error',
      });
    } finally {
      setIsSubmittingTopUp(false);
    }
  };

  // Simulate Instant Settlement in Test/Sandbox
  const handleSimulateInstantSettlement = async (reference: string) => {
    if (!activeSchoolId) return;
    setIsSubmittingTopUp(true);
    try {
      const res = await apiFetch<any>(
        `api/v1/finance/guardian/verify-payment/${reference}?schoolId=${activeSchoolId}`,
        { method: 'POST' }
      );
      if (res.success) {
        setTopUpMessage({
          text: 'Payment verified and settled! Wallet credited successfully.',
          type: 'success',
        });
        setTopUpResult(null);
        if (currentWardId) fetchFinance(currentWardId);
        fetchWalletTransactions();
        setTimeout(() => setIsTopUpModalOpen(false), 1500);
      } else {
        setTopUpMessage({
          text: res.message || 'Verification failed',
          type: 'error',
        });
      }
    } catch (err: any) {
      setTopUpMessage({
        text: err.message || 'Error verifying payment',
        type: 'error',
      });
    } finally {
      setIsSubmittingTopUp(false);
    }
  };

  // Handle Spend Wallet on Invoice
  const handleWalletSpendSubmit = async () => {
    if (!activeSchoolId || !selectedInvoiceForWalletSpend || spendAmount <= 0) return;
    setIsSubmittingSpend(true);
    setSpendMessage(null);
    try {
      const idempotencyKey = `spend-inv-${selectedInvoiceForWalletSpend.id}-${Date.now()}`;
      const res = await apiFetch<any>('api/v1/finance/guardian/wallet/spend', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          schoolId: activeSchoolId,
          invoiceId: selectedInvoiceForWalletSpend.id,
          amount: spendAmount,
          idempotencyKey,
        }),
      });

      if (res.success) {
        setSpendMessage({
          text: `Payment of ₦${spendAmount.toLocaleString()} settled successfully from Family Wallet!`,
          type: 'success',
        });
        if (currentWardId) fetchFinance(currentWardId);
        fetchWalletTransactions();
        setTimeout(() => {
          setSelectedInvoiceForWalletSpend(null);
          setSpendMessage(null);
        }, 1500);
      } else {
        setSpendMessage({
          text: res.message || 'Failed to complete wallet payment',
          type: 'error',
        });
      }
    } catch (err: any) {
      setSpendMessage({
        text: err.message || 'Error executing wallet payment',
        type: 'error',
      });
    } finally {
      setIsSubmittingSpend(false);
    }
  };

  return (
    <div className="guardian-finance-view" style={{ maxWidth: '1200px', margin: '0 auto' }}>
      {/* Page Header */}
      <div className="portal-page-header">
        <div className="portal-page-title-group">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.25rem' }}>
            <Link href="/portal/guardian" className="text-secondary" style={{ textDecoration: 'none', fontSize: '0.85rem' }}>
              &larr; Overview
            </Link>
          </div>
          <h1 style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <CreditCard size={24} className="text-emerald" />
            School Invoices & Family Wallet
          </h1>
          <p>
            Official billing, fee itemization, family wallet balance, and real-time payment settlement for{' '}
            {selectedWard ? `${selectedWard.firstName} ${selectedWard.lastName}` : 'Ward'}
          </p>
        </div>

        <div style={{ display: 'flex', gap: '0.5rem' }}>
          <button
            onClick={() => setIsTopUpModalOpen(true)}
            className="btn-primary"
            style={{ width: 'auto', padding: '0.5rem 1rem' }}
          >
            <PlusCircle size={15} />
            <span>Top Up Wallet</span>
          </button>

          {currentWardId && (
            <button
              onClick={() => {
                fetchFinance(currentWardId);
                if (activeTab === 'WALLET') fetchWalletTransactions();
              }}
              disabled={isLoading}
              className="btn-secondary"
              style={{ width: 'auto', padding: '0.5rem 1rem' }}
            >
              <RefreshCw size={15} className={isLoading ? 'animate-spin' : ''} />
              <span>Refresh</span>
            </button>
          )}
        </div>
      </div>

      {/* Child Switcher Pills */}
      {wards.length > 1 && (
        <div className="ward-pills-bar" style={{ marginBottom: '1.5rem' }}>
          {wards.map((w) => {
            const isSelected = w.wardId === currentWardId;
            return (
              <button
                key={w.wardId}
                id={`finance-ward-pill-${w.wardId}`}
                onClick={() => setSelectedWardId(w.wardId)}
                className={`ward-pill-card ${isSelected ? 'selected' : ''}`}
              >
                <div className="pill-avatar">{w.firstName[0]}</div>
                <div className="ward-pill-details">
                  <span className="ward-pill-name">{w.firstName} {w.lastName}</span>
                  <span className="ward-pill-meta">{w.enrollment?.class?.name || 'Class Assigned'}</span>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Financial Summary & Family Wallet Cards */}
      <section className="metrics-grid" aria-label="Financial Summary Cards" style={{ marginBottom: '1.5rem' }}>
        {/* Family Wallet Balance Card */}
        <div className="metric-card teal glass-panel">
          <div className="metric-card-header">
            <span className="metric-label">Family Wallet Balance</span>
            <div className="metric-icon-box">
              <Wallet size={18} className="text-teal" />
            </div>
          </div>
          <div className="metric-card-body">
            <div className="metric-value" style={{ color: '#14b8a6' }}>
              ₦{(walletInfo?.balance ?? 0).toLocaleString()}
            </div>
            <div className="metric-subtext" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span>{walletInfo?.walletNumber || 'Family Wallet'}</span>
              <span
                style={{
                  fontSize: '0.7rem',
                  fontWeight: 600,
                  padding: '0.1rem 0.4rem',
                  borderRadius: '4px',
                  background: 'rgba(20, 184, 166, 0.15)',
                  color: '#14b8a6',
                }}
              >
                {walletInfo?.status || 'ACTIVE'}
              </span>
            </div>
          </div>
        </div>

        <div className="metric-card gold glass-panel">
          <div className="metric-card-header">
            <span className="metric-label">Total Invoiced</span>
            <div className="metric-icon-box">
              <ReceiptNaira size={18} className="text-gold" />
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
            <span className="metric-label">Total Paid & Settled</span>
            <div className="metric-icon-box">
              <CheckCircle2 size={18} className="text-emerald" />
            </div>
          </div>
          <div className="metric-card-body">
            <div className="metric-value">
              ₦{(summary?.totalPaid ?? 0).toLocaleString()}
            </div>
            <div className="metric-subtext">
              <span>Verified school receipts</span>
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
            <div className="metric-value" style={{ color: (summary?.outstandingBalance ?? 0) > 0 ? '#ef4444' : '#10b981' }}>
              ₦{(summary?.outstandingBalance ?? 0).toLocaleString()}
            </div>
            <div className="metric-subtext">
              {(summary?.outstandingBalance ?? 0) > 0 ? (
                <span className="text-danger">Payment required for active term</span>
              ) : (
                <span className="text-emerald">All invoices cleared</span>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Tabs Header */}
      <div style={{ display: 'flex', gap: '0.75rem', marginBottom: '1.5rem', borderBottom: '1px solid rgba(255, 255, 255, 0.08)', paddingBottom: '0.5rem' }}>
        <button
          id="tab-invoices"
          onClick={() => setActiveTab('INVOICES')}
          style={{
            padding: '0.6rem 1.25rem',
            borderRadius: '8px',
            fontSize: '0.9rem',
            fontWeight: 600,
            cursor: 'pointer',
            border: activeTab === 'INVOICES' ? '1px solid var(--accent-gold)' : '1px solid transparent',
            background: activeTab === 'INVOICES' ? 'rgba(217, 119, 6, 0.15)' : 'transparent',
            color: activeTab === 'INVOICES' ? '#f59e0b' : 'var(--text-secondary)',
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
          }}
        >
          <ReceiptNaira size={16} />
          <span>Invoices & Billing Statements ({invoices.length})</span>
        </button>

        <button
          id="tab-wallet"
          onClick={() => setActiveTab('WALLET')}
          style={{
            padding: '0.6rem 1.25rem',
            borderRadius: '8px',
            fontSize: '0.9rem',
            fontWeight: 600,
            cursor: 'pointer',
            border: activeTab === 'WALLET' ? '1px solid #0d9488' : '1px solid transparent',
            background: activeTab === 'WALLET' ? 'rgba(13, 148, 136, 0.15)' : 'transparent',
            color: activeTab === 'WALLET' ? '#14b8a6' : 'var(--text-secondary)',
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
          }}
        >
          <Wallet size={16} />
          <span>Family Wallet & Activity Ledger</span>
        </button>
      </div>

      {/* TAB 1: INVOICES & BILLING */}
      {activeTab === 'INVOICES' && (
        <>
        <section className="glass-panel" style={{ padding: '1.5rem', marginBottom: '2rem' }}>
          <h3 style={{ fontSize: '1.15rem', fontWeight: 700, marginBottom: '1.25rem' }}>
            Registered Invoices & Billing Records ({invoices.length})
          </h3>

          {invoices.length > 0 ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              {invoices.map((inv) => {
                const isExpanded = expandedInvoiceId === inv.id;
                let statusPill = 'neutral';
                if (inv.status === 'PAID') statusPill = 'success';
                else if (inv.status === 'PARTIALLY_PAID') statusPill = 'warning';
                else if (inv.status === 'OVERDUE' || inv.status === 'ISSUED') statusPill = 'danger';

                return (
                  <div
                    key={inv.id}
                    style={{
                      borderRadius: '12px',
                      border: '1px solid var(--border-subtle)',
                      background: 'rgba(255, 255, 255, 0.02)',
                      overflow: 'hidden',
                    }}
                  >
                    <div
                      data-testid={`invoice-card-header-${inv.id}`}
                      style={{
                        padding: '1.25rem',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        flexWrap: 'wrap',
                        gap: '1rem',
                        cursor: 'pointer',
                      }}
                      onClick={() => setExpandedInvoiceId(isExpanded ? null : inv.id)}
                    >
                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                          <span style={{ fontWeight: 800, fontSize: '1rem', color: 'var(--text-primary)' }}>
                            {inv.invoiceNumber}
                          </span>
                          <span className={`status-pill ${statusPill}`}>{inv.status}</span>
                        </div>
                        <p style={{ color: 'var(--text-secondary)', fontSize: '0.8rem', marginTop: '0.25rem' }}>
                          Due: {new Date(inv.dueDate).toLocaleDateString()} • Issued:{' '}
                          {new Date(inv.issueDate).toLocaleDateString()}
                        </p>
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
                        <div style={{ textAlign: 'right' }}>
                          <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                            Outstanding
                          </span>
                          <p style={{ fontWeight: 800, fontSize: '1.1rem', color: inv.outstandingAmount > 0 ? '#ef4444' : '#10b981' }}>
                            ₦{inv.outstandingAmount.toLocaleString()}
                          </p>
                        </div>

                        {inv.outstandingAmount > 0 && (
                          <div style={{ display: 'flex', gap: '0.5rem' }}>
                            {/* Pay with Wallet Button */}
                            <button
                              id={`pay-wallet-btn-${inv.id}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedInvoiceForWalletSpend(inv);
                                const defaultSpend = Math.min(walletInfo?.balance || 0, inv.outstandingAmount);
                                setSpendAmount(defaultSpend > 0 ? defaultSpend : inv.outstandingAmount);
                              }}
                              className="btn-secondary"
                              style={{
                                width: 'auto',
                                padding: '0.5rem 0.85rem',
                                fontSize: '0.85rem',
                                borderColor: 'rgba(20, 184, 166, 0.4)',
                                color: '#14b8a6',
                              }}
                            >
                              <Wallet size={14} />
                              <span>Pay with Wallet</span>
                            </button>

                            {/* Pay Online with Card Button */}
                            <button
                              id={`pay-btn-${inv.id}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedInvoiceForPayment(inv);
                              }}
                              className="btn-primary"
                              style={{ width: 'auto', padding: '0.5rem 0.85rem', fontSize: '0.85rem' }}
                            >
                              <CreditCard size={14} />
                              <span>Card / Online</span>
                            </button>
                          </div>
                        )}

                        <button
                          className="btn-secondary"
                          style={{ width: '32px', height: '32px', padding: 0, borderRadius: '8px' }}
                        >
                          {isExpanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                        </button>
                      </div>
                    </div>

                    {/* Expanded Itemized Line Items & Allocation Details */}
                    {isExpanded && (
                      <div
                        data-testid="itemized-invoice-components"
                        style={{
                          padding: '1.25rem',
                          borderTop: '1px solid var(--border-subtle)',
                          background: 'rgba(0, 0, 0, 0.2)',
                        }}
                      >
                        <h4 style={{ fontSize: '0.875rem', fontWeight: 700, marginBottom: '0.75rem', textTransform: 'uppercase', letterSpacing: '0.05em', color: '#f59e0b' }}>
                          Itemized Invoice Components
                        </h4>

                        <div className="portal-table-container" style={{ marginBottom: '1.25rem' }}>
                          <table className="portal-table">
                            <thead>
                              <tr>
                                <th>Item Name</th>
                                <th>Category</th>
                                <th style={{ textAlign: 'right' }}>Amount (₦)</th>
                              </tr>
                            </thead>
                            <tbody>
                              {inv.items.map((item) => (
                                <tr key={item.id}>
                                  <td style={{ fontWeight: 600 }}>{item.name}</td>
                                  <td>
                                    <span className="status-pill neutral">{item.category}</span>
                                  </td>
                                  <td style={{ textAlign: 'right', fontWeight: 700 }}>
                                    ₦{item.amount.toLocaleString()}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>

                        {/* Payment Allocations */}
                        {inv.payments.length > 0 && (
                          <div>
                            <h4 style={{ fontSize: '0.875rem', fontWeight: 700, marginBottom: '0.75rem', textTransform: 'uppercase', letterSpacing: '0.05em', color: '#14b8a6' }}>
                              Verified Payment Allocations
                            </h4>
                            <div className="portal-table-container">
                              <table className="portal-table">
                                <thead>
                                  <tr>
                                    <th>Receipt / Ref</th>
                                    <th>Channel</th>
                                    <th>Payment Date</th>
                                    <th>Settlement Status</th>
                                    <th style={{ textAlign: 'right' }}>Allocated (₦)</th>
                                    <th style={{ textAlign: 'right' }}>Receipt</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {inv.payments.map((alloc) => (
                                    <tr key={alloc.allocationId}>
                                      <td style={{ fontWeight: 600 }}>{alloc.receiptNumber || alloc.paymentNumber}</td>
                                      <td>{alloc.channel}</td>
                                      <td>{new Date(alloc.paymentDate).toLocaleDateString()}</td>
                                      <td>
                                        <span className="status-pill success">{alloc.settlementStatus}</span>
                                      </td>
                                      <td style={{ textAlign: 'right', fontWeight: 700 }}>
                                        ₦{alloc.allocatedAmount.toLocaleString()}
                                      </td>
                                      <td style={{ textAlign: 'right' }}>
                                        {alloc.settlementStatus === 'CONFIRMED' && alloc.receiptId ? (
                                          <div style={{ display: 'inline-flex', gap: '0.4rem', alignItems: 'center' }}>
                                            <button
                                              type="button"
                                              onClick={() => handleViewReceipt(alloc.receiptId!)}
                                              disabled={loadingReceiptId === alloc.receiptId}
                                              className="btn-secondary"
                                              style={{ width: 'auto', padding: '0.3rem 0.55rem', fontSize: '0.75rem', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}
                                            >
                                              <Eye size={13} />
                                              <span>{loadingReceiptId === alloc.receiptId ? 'Loading...' : 'View'}</span>
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() => handleDownloadReceiptPdf(alloc.receiptId!, alloc.receiptNumber)}
                                              className="btn-secondary"
                                              style={{ width: 'auto', padding: '0.3rem 0.55rem', fontSize: '0.75rem', display: 'inline-flex', alignItems: 'center', gap: '0.3rem', color: '#34D399', borderColor: 'rgba(16, 185, 129, 0.35)' }}
                                              title="Download Official Receipt PDF"
                                            >
                                              <Download size={13} />
                                              <span>PDF</span>
                                            </button>
                                          </div>
                                        ) : (
                                          <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>—</span>
                                        )}
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <div style={{ textAlign: 'center', padding: '3rem 1rem', color: 'var(--text-secondary)' }}>
              <ReceiptNaira size={36} className="text-muted" style={{ margin: '0 auto 0.75rem auto' }} />
              <p style={{ fontWeight: 600 }}>No school invoices on record</p>
              <p style={{ fontSize: '0.825rem', marginTop: '0.25rem' }}>
                Term tuition fees and levies will be displayed as the bursary issues official statements.
              </p>
            </div>
          )}
        </section>

        {/* Disbursed Refunds & Disbursements */}
        <section className="glass-panel" style={{ padding: '1.5rem', marginBottom: '2rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', flexWrap: 'wrap', gap: '0.75rem' }}>
            <div>
              <h2 style={{ fontSize: '1.1rem', fontWeight: 700, margin: 0 }}>Refunds &amp; Disbursements</h2>
              <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', margin: '0.2rem 0 0 0' }}>
                Confirmed disbursed refunds for your linked wards.
              </p>
            </div>
          </div>

          {refunds.length > 0 ? (
            <div style={{ overflowX: 'auto' }}>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Refund #</th>
                    <th>Student</th>
                    <th>Refund Date</th>
                    <th>Channel</th>
                    <th>Payout Ref</th>
                    <th>Reason</th>
                    <th>Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {refunds.map((r: any) => (
                    <tr key={r.id}>
                      <td style={{ fontFamily: 'monospace', fontWeight: 700 }}>{r.refundNumber}</td>
                      <td>
                        {r.student ? `${r.student.firstName} ${r.student.lastName}` : '—'}
                      </td>
                      <td>{new Date(r.refundDate).toLocaleDateString()}</td>
                      <td>{r.channel}</td>
                      <td style={{ fontFamily: 'monospace', fontSize: '0.82rem' }}>{r.payoutReference}</td>
                      <td>{r.reason}</td>
                      <td style={{ fontWeight: 700, color: '#34D399' }}>
                        ₦{Number(r.amount).toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div style={{ textAlign: 'center', padding: '2rem 1rem', color: 'var(--text-secondary)' }}>
              <p style={{ fontWeight: 600, margin: 0 }}>No disbursed refunds on record</p>
              <p style={{ fontSize: '0.8rem', marginTop: '0.25rem' }}>
                Confirmed refund payouts will appear here once disbursed by the school bursary.
              </p>
            </div>
          )}
        </section>
      </>
      )}

      {/* TAB 2: FAMILY WALLET & ACTIVITY LEDGER */}
      {activeTab === 'WALLET' && (
        <section style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem', marginBottom: '2rem' }}>
          {/* Family Wallet Overview Card */}
          <div
            className="glass-panel"
            style={{
              padding: '1.75rem',
              borderRadius: '12px',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '1.5rem',
              background: 'linear-gradient(135deg, rgba(20, 184, 166, 0.08) 0%, rgba(0, 0, 0, 0.4) 100%)',
              border: '1px solid rgba(20, 184, 166, 0.25)',
            }}
          >
            <div>
              <span style={{ fontSize: '0.8rem', textTransform: 'uppercase', letterSpacing: '0.05em', color: '#14b8a6', fontWeight: 600 }}>
                SchoolOS Family Wallet
              </span>
              <h2 style={{ fontSize: '2rem', fontWeight: 800, margin: '0.35rem 0', color: 'var(--text-primary)' }}>
                ₦{(walletInfo?.balance ?? 0).toLocaleString()}
              </h2>
              <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                <span>Wallet Ref: <strong style={{ color: 'var(--text-primary)' }}>{walletInfo?.walletNumber || 'FW-PENDING'}</strong></span>
                <span>•</span>
                <span>Status: <strong style={{ color: '#10b981' }}>{walletInfo?.status || 'ACTIVE'}</strong></span>
              </div>
            </div>

            <div style={{ display: 'flex', gap: '0.75rem' }}>
              <button
                onClick={() => setIsTopUpModalOpen(true)}
                className="btn-primary"
                style={{ width: 'auto', padding: '0.75rem 1.5rem', fontSize: '0.95rem' }}
              >
                <PlusCircle size={16} />
                <span>Top Up Funds</span>
              </button>
            </div>
          </div>

          {/* Transactions Ledger */}
          <div className="glass-panel" style={{ padding: '1.5rem', borderRadius: '12px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem' }}>
              <h3 style={{ fontSize: '1.1rem', fontWeight: 700, margin: 0, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <History size={18} className="text-teal" />
                Wallet Transaction History
              </h3>
              <button
                onClick={fetchWalletTransactions}
                disabled={isLoadingTransactions}
                className="btn-secondary"
                style={{ width: 'auto', padding: '0.4rem 0.8rem', fontSize: '0.8rem' }}
              >
                <RefreshCw size={13} className={isLoadingTransactions ? 'animate-spin' : ''} />
                <span>Refresh Ledger</span>
              </button>
            </div>

            {isLoadingTransactions ? (
              <div style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-secondary)' }}>
                <RefreshCw size={24} className="animate-spin text-teal" style={{ margin: '0 auto 0.5rem' }} />
                <p>Loading wallet transaction history...</p>
              </div>
            ) : transactions.length > 0 ? (
              <div className="portal-table-container">
                <table className="portal-table">
                  <thead>
                    <tr>
                      <th>Date / Time</th>
                      <th>Reference</th>
                      <th>Type</th>
                      <th>Description</th>
                      <th style={{ textAlign: 'right' }}>Amount (₦)</th>
                      <th style={{ textAlign: 'right' }}>Balance After</th>
                      <th style={{ textAlign: 'right' }}>Receipt</th>
                    </tr>
                  </thead>
                  <tbody>
                    {transactions.map((tx) => {
                      const isCredit = isWalletTransactionCredit(tx);
                      const descriptionText = formatWalletTransactionDescription(tx);
                      const isEligibleReceipt =
                        Boolean(tx.receiptId) && (!tx.status || tx.status === 'COMPLETED');
                      return (
                        <tr key={tx.id}>
                          <td style={{ fontSize: '0.85rem' }}>{new Date(tx.createdAt).toLocaleString()}</td>
                          <td style={{ fontWeight: 600, fontSize: '0.85rem' }}>{tx.transactionNumber || tx.reference}</td>
                          <td>
                            <span
                              className="status-pill"
                              style={{
                                background: isCredit ? 'rgba(16, 185, 129, 0.15)' : 'rgba(239, 68, 68, 0.15)',
                                color: isCredit ? '#10b981' : '#ef4444',
                              }}
                            >
                              {tx.type}
                            </span>
                          </td>
                          <td style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>{descriptionText}</td>
                          <td
                            style={{
                              textAlign: 'right',
                              fontWeight: 700,
                              color: isCredit ? '#10b981' : '#ef4444',
                            }}
                          >
                            {isCredit ? '+' : '-'}₦{Math.abs(tx.amount).toLocaleString()}
                          </td>
                          <td style={{ textAlign: 'right', fontWeight: 600 }}>
                            ₦{tx.balanceAfter.toLocaleString()}
                          </td>
                          <td style={{ textAlign: 'right' }}>
                            {isEligibleReceipt ? (
                              <div style={{ display: 'inline-flex', gap: '0.4rem', alignItems: 'center' }}>
                                <button
                                  type="button"
                                  onClick={() => handleViewReceipt(tx.receiptId!)}
                                  disabled={loadingReceiptId === tx.receiptId}
                                  className="btn-secondary"
                                  style={{ width: 'auto', padding: '0.3rem 0.55rem', fontSize: '0.75rem', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}
                                >
                                  <Eye size={13} />
                                  <span>{loadingReceiptId === tx.receiptId ? 'Loading...' : 'View'}</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDownloadReceiptPdf(tx.receiptId!, tx.receiptNumber)}
                                  className="btn-secondary"
                                  style={{ width: 'auto', padding: '0.3rem 0.55rem', fontSize: '0.75rem', display: 'inline-flex', alignItems: 'center', gap: '0.3rem', color: '#34D399', borderColor: 'rgba(16, 185, 129, 0.35)' }}
                                  title="Download Official Receipt PDF"
                                >
                                  <Download size={13} />
                                  <span>PDF</span>
                                </button>
                              </div>
                            ) : (
                              <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>—</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <div style={{ textAlign: 'center', padding: '3rem 1rem', color: 'var(--text-secondary)' }}>
                <History size={36} className="text-muted" style={{ margin: '0 auto 0.75rem auto' }} />
                <p style={{ fontWeight: 600 }}>No transaction history found</p>
                <p style={{ fontSize: '0.825rem', marginTop: '0.25rem' }}>
                  Wallet top-ups, invoice payments, and adjustments will appear here chronologically.
                </p>
              </div>
            )}
          </div>
        </section>
      )}

      {/* MODAL 1: Spend from Family Wallet */}
      {selectedInvoiceForWalletSpend && (
        <div
          id="wallet-spend-modal-backdrop"
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0, 0, 0, 0.75)',
            backdropFilter: 'blur(8px)',
            zIndex: 60,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '1rem',
          }}
          onClick={() => {
            setSelectedInvoiceForWalletSpend(null);
            setSpendMessage(null);
          }}
        >
          <div
            className="glass-panel"
            style={{
              maxWidth: '500px',
              width: '100%',
              padding: '2rem',
              position: 'relative',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <button
              onClick={() => {
                setSelectedInvoiceForWalletSpend(null);
                setSpendMessage(null);
              }}
              style={{
                position: 'absolute',
                top: '1rem',
                right: '1rem',
                background: 'transparent',
                border: 'none',
                color: 'var(--text-muted)',
                cursor: 'pointer',
              }}
            >
              <X size={20} />
            </button>

            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '1.25rem' }}>
              <div className="policy-banner-icon-wrapper info" style={{ width: '44px', height: '44px' }}>
                <Wallet size={22} className="text-teal" />
              </div>
              <div>
                <h3 style={{ fontSize: '1.2rem', fontWeight: 800 }}>Settle Invoice with Family Wallet</h3>
                <p style={{ color: 'var(--text-secondary)', fontSize: '0.8rem' }}>
                  Invoice: {selectedInvoiceForWalletSpend.invoiceNumber}
                </p>
              </div>
            </div>

            {spendMessage && (
              <div
                style={{
                  padding: '0.75rem 1rem',
                  borderRadius: '8px',
                  marginBottom: '1rem',
                  fontSize: '0.85rem',
                  background: spendMessage.type === 'success' ? 'rgba(16, 185, 129, 0.15)' : 'rgba(239, 68, 68, 0.15)',
                  border: `1px solid ${spendMessage.type === 'success' ? '#10b981' : '#ef4444'}`,
                  color: spendMessage.type === 'success' ? '#10b981' : '#ef4444',
                }}
              >
                {spendMessage.text}
              </div>
            )}

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', background: 'rgba(255, 255, 255, 0.03)', padding: '1.25rem', borderRadius: '10px', marginBottom: '1.5rem', fontSize: '0.9rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--text-secondary)' }}>Invoice Outstanding:</span>
                <span style={{ fontWeight: 700 }}>
                  ₦{selectedInvoiceForWalletSpend.outstandingAmount.toLocaleString()}
                </span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--text-secondary)' }}>Available Wallet Balance:</span>
                <span style={{ fontWeight: 700, color: '#14b8a6' }}>
                  ₦{(walletInfo?.balance ?? 0).toLocaleString()}
                </span>
              </div>

              <div style={{ borderTop: '1px dashed var(--border-subtle)', paddingTop: '0.75rem', marginTop: '0.25rem' }}>
                <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '0.5rem' }}>
                  Amount to Deduct from Wallet (₦):
                </label>
                <input
                  type="number"
                  min={1}
                  max={Math.min(walletInfo?.balance || 0, selectedInvoiceForWalletSpend.outstandingAmount)}
                  value={spendAmount}
                  onChange={(e) => setSpendAmount(Number(e.target.value))}
                  style={{
                    width: '100%',
                    padding: '0.65rem 0.85rem',
                    borderRadius: '6px',
                    border: '1px solid rgba(255, 255, 255, 0.15)',
                    background: 'rgba(0, 0, 0, 0.3)',
                    color: 'var(--text-primary)',
                    fontSize: '1rem',
                    fontWeight: 700,
                  }}
                />
              </div>

              {(walletInfo?.balance ?? 0) < spendAmount && (
                <span style={{ fontSize: '0.75rem', color: '#ef4444' }}>
                  Insufficient balance. Please top up your Family Wallet first.
                </span>
              )}

              <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px solid var(--border-subtle)', paddingTop: '0.75rem', fontSize: '0.95rem', fontWeight: 700 }}>
                <span>Remaining Wallet Balance:</span>
                <span style={{ color: '#14b8a6' }}>
                  ₦{Math.max(0, (walletInfo?.balance ?? 0) - spendAmount).toLocaleString()}
                </span>
              </div>
            </div>

            <div style={{ display: 'flex', gap: '0.75rem' }}>
              <button
                onClick={handleWalletSpendSubmit}
                disabled={isSubmittingSpend || spendAmount <= 0 || (walletInfo?.balance ?? 0) < spendAmount}
                className="btn-primary"
                style={{ width: '100%', justifyContent: 'center' }}
              >
                {isSubmittingSpend ? (
                  <RefreshCw size={16} className="animate-spin" />
                ) : (
                  <Wallet size={16} />
                )}
                <span>Confirm Wallet Settlement</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 2: Top-Up Family Wallet */}
      {isTopUpModalOpen && (
        <div
          id="topup-modal-backdrop"
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0, 0, 0, 0.75)',
            backdropFilter: 'blur(8px)',
            zIndex: 60,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '1rem',
          }}
          onClick={() => {
            setIsTopUpModalOpen(false);
            setTopUpMessage(null);
            setTopUpResult(null);
          }}
        >
          <div
            className="glass-panel"
            style={{
              maxWidth: '520px',
              width: '100%',
              padding: '2rem',
              position: 'relative',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <button
              onClick={() => {
                setIsTopUpModalOpen(false);
                setTopUpMessage(null);
                setTopUpResult(null);
              }}
              style={{
                position: 'absolute',
                top: '1rem',
                right: '1rem',
                background: 'transparent',
                border: 'none',
                color: 'var(--text-muted)',
                cursor: 'pointer',
              }}
            >
              <X size={20} />
            </button>

            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '1.25rem' }}>
              <div className="policy-banner-icon-wrapper info" style={{ width: '44px', height: '44px' }}>
                <PlusCircle size={22} className="text-teal" />
              </div>
              <div>
                <h3 style={{ fontSize: '1.2rem', fontWeight: 800 }}>Top Up Family Wallet</h3>
                <p style={{ color: 'var(--text-secondary)', fontSize: '0.8rem' }}>
                  Wallet Ref: {walletInfo?.walletNumber || 'FW-PENDING'} • Mode A Fee Policy
                </p>
              </div>
            </div>

            {topUpMessage && (
              <div
                style={{
                  padding: '0.75rem 1rem',
                  borderRadius: '8px',
                  marginBottom: '1rem',
                  fontSize: '0.85rem',
                  background: topUpMessage.type === 'success' ? 'rgba(16, 185, 129, 0.15)' : 'rgba(239, 68, 68, 0.15)',
                  border: `1px solid ${topUpMessage.type === 'success' ? '#10b981' : '#ef4444'}`,
                  color: topUpMessage.type === 'success' ? '#10b981' : '#ef4444',
                }}
              >
                {topUpMessage.text}
              </div>
            )}

            {/* Amount Selection */}
            <div style={{ marginBottom: '1.25rem' }}>
              <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '0.5rem' }}>
                Deposit Net Amount (₦):
              </label>
              <input
                type="number"
                min={100}
                step={500}
                value={topUpAmount}
                onChange={(e) => setTopUpAmount(Number(e.target.value))}
                style={{
                  width: '100%',
                  padding: '0.75rem 1rem',
                  borderRadius: '6px',
                  border: '1px solid rgba(255, 255, 255, 0.15)',
                  background: 'rgba(0, 0, 0, 0.3)',
                  color: 'var(--text-primary)',
                  fontSize: '1.2rem',
                  fontWeight: 700,
                  marginBottom: '0.5rem',
                }}
              />
              <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                {[5000, 10000, 25000, 50000, 100000].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setTopUpAmount(preset)}
                    style={{
                      padding: '0.25rem 0.6rem',
                      borderRadius: '4px',
                      fontSize: '0.75rem',
                      fontWeight: 600,
                      cursor: 'pointer',
                      border: topUpAmount === preset ? '1px solid #14b8a6' : '1px solid rgba(255, 255, 255, 0.1)',
                      background: topUpAmount === preset ? 'rgba(20, 184, 166, 0.2)' : 'rgba(255, 255, 255, 0.03)',
                      color: topUpAmount === preset ? '#14b8a6' : 'var(--text-secondary)',
                    }}
                  >
                    ₦{preset.toLocaleString()}
                  </button>
                ))}
              </div>
            </div>

            {/* Provider Selector */}
            <div style={{ marginBottom: '1.25rem' }}>
              <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '0.5rem' }}>
                Payment Gateway:
              </label>
              <div style={{ display: 'flex', gap: '0.75rem' }}>
                <button
                  type="button"
                  onClick={() => setTopUpProvider('PAYSTACK')}
                  style={{
                    flex: 1,
                    padding: '0.6rem',
                    borderRadius: '6px',
                    border: topUpProvider === 'PAYSTACK' ? '2px solid #00c3f7' : '1px solid rgba(255, 255, 255, 0.1)',
                    background: topUpProvider === 'PAYSTACK' ? 'rgba(0, 195, 247, 0.1)' : 'rgba(255, 255, 255, 0.02)',
                    color: 'var(--text-primary)',
                    fontWeight: 600,
                    cursor: 'pointer',
                    fontSize: '0.85rem',
                  }}
                >
                  Paystack (1.5% + ₦100)
                </button>
                <button
                  type="button"
                  onClick={() => setTopUpProvider('MONNIFY')}
                  style={{
                    flex: 1,
                    padding: '0.6rem',
                    borderRadius: '6px',
                    border: topUpProvider === 'MONNIFY' ? '2px solid #0052cc' : '1px solid rgba(255, 255, 255, 0.1)',
                    background: topUpProvider === 'MONNIFY' ? 'rgba(0, 82, 204, 0.1)' : 'rgba(255, 255, 255, 0.02)',
                    color: 'var(--text-primary)',
                    fontWeight: 600,
                    cursor: 'pointer',
                    fontSize: '0.85rem',
                  }}
                >
                  Monnify Direct
                </button>
              </div>
            </div>

            {/* Itemized Fee Breakdown Table (Mode A: parent bears fee, school/wallet receives 100%) */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem', background: 'rgba(255, 255, 255, 0.03)', padding: '1.25rem', borderRadius: '10px', marginBottom: '1.5rem', fontSize: '0.85rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--text-secondary)' }}>Net Credited to Wallet:</span>
                <span style={{ fontWeight: 700, color: '#14b8a6' }}>
                  ₦{topUpAmount.toLocaleString()}
                </span>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px dashed var(--border-subtle)', paddingTop: '0.4rem' }}>
                <span style={{ color: 'var(--text-secondary)' }}>Gateway Processing Fee:</span>
                <span style={{ fontWeight: 600, color: '#f59e0b' }}>
                  ₦{topUpFee.gatewayFee.toLocaleString()}
                </span>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.75rem', paddingLeft: '0.5rem', color: 'var(--text-muted)' }}>
                <span>Base Gateway Fee: ₦{topUpFee.baseFee.toLocaleString()} • VAT (7.5%): ₦{topUpFee.vatAmount.toLocaleString()}</span>
                <span>Cap: ₦2,000 max</span>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--text-secondary)' }}>SchoolOS Fee Policy:</span>
                <span style={{ fontWeight: 600, color: '#10b981' }}>
                  Mode A (Parent bears gateway fee)
                </span>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px solid var(--border-subtle)', paddingTop: '0.6rem', fontSize: '1rem', fontWeight: 800 }}>
                <span>Total Amount Charged:</span>
                <span className="gold-gradient-text" style={{ color: '#f59e0b' }}>
                  ₦{topUpFee.totalPayable.toLocaleString()}
                </span>
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              {!topUpResult ? (
                <button
                  onClick={handleTopUpSubmit}
                  disabled={isSubmittingTopUp || topUpAmount <= 0}
                  className="btn-primary"
                  style={{ width: '100%', justifyContent: 'center' }}
                >
                  {isSubmittingTopUp ? (
                    <RefreshCw size={16} className="animate-spin" />
                  ) : (
                    <CreditCard size={16} />
                  )}
                  <span>Authorize Top-Up Payment</span>
                </button>
              ) : (
                <button
                  onClick={() => handleSimulateInstantSettlement(topUpResult.reference)}
                  disabled={isSubmittingTopUp}
                  className="btn-primary"
                  style={{ width: '100%', justifyContent: 'center', background: '#10b981' }}
                >
                  {isSubmittingTopUp ? (
                    <RefreshCw size={16} className="animate-spin" />
                  ) : (
                    <CheckCircle2 size={16} />
                  )}
                  <span>Simulate Instant Settlement (Sandbox)</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* MODAL 3: Paystack Fee Itemization and Settlement Modal for Invoices */}
      {selectedInvoiceForPayment && (
        <div
          id="payment-modal-backdrop"
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0, 0, 0, 0.75)',
            backdropFilter: 'blur(8px)',
            zIndex: 60,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '1rem',
          }}
          onClick={() => setSelectedInvoiceForPayment(null)}
        >
          <div
            className="glass-panel"
            style={{
              maxWidth: '500px',
              width: '100%',
              padding: '2rem',
              position: 'relative',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <button
              onClick={() => setSelectedInvoiceForPayment(null)}
              style={{
                position: 'absolute',
                top: '1rem',
                right: '1rem',
                background: 'transparent',
                border: 'none',
                color: 'var(--text-muted)',
                cursor: 'pointer',
              }}
            >
              <X size={20} />
            </button>

            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '1.25rem' }}>
              <div className="policy-banner-icon-wrapper info" style={{ width: '44px', height: '44px' }}>
                <CreditCard size={22} className="text-teal" />
              </div>
              <div>
                <h3 style={{ fontSize: '1.2rem', fontWeight: 800 }}>Invoice Payment Breakdown</h3>
                <p style={{ color: 'var(--text-secondary)', fontSize: '0.8rem' }}>
                  Invoice Ref: {selectedInvoiceForPayment.invoiceNumber}
                </p>
              </div>
            </div>

            {/* Fee Itemization Table */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', background: 'rgba(255, 255, 255, 0.03)', padding: '1.25rem', borderRadius: '10px', marginBottom: '1.5rem', fontSize: '0.9rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--text-secondary)' }}>School Net Invoice Amount:</span>
                <span style={{ fontWeight: 700 }}>
                  ₦{(feeBreakdown?.invoiceAmount ?? selectedInvoiceForPayment.outstandingAmount).toLocaleString()}
                </span>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px dashed var(--border-subtle)', paddingTop: '0.5rem' }}>
                <span style={{ color: 'var(--text-secondary)' }}>
                  Paystack Transaction Processing Fee (1.5%):
                </span>
                <span style={{ fontWeight: 600, color: '#f59e0b' }}>
                  ₦{(feeBreakdown?.gatewayFee ?? 0).toLocaleString()}
                </span>
              </div>

              {feeBreakdown && feeBreakdown.baseFee > 0 && (
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem', paddingLeft: '0.75rem', color: 'var(--text-muted)' }}>
                  <span>Base Fee: ₦{feeBreakdown.baseFee.toLocaleString()} • VAT (7.5%): ₦{feeBreakdown.vatAmount.toLocaleString()}</span>
                  <span>Cap: ₦2,000 max</span>
                </div>
              )}

              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--text-secondary)' }}>SchoolOS Platform Assessment Fee:</span>
                <span style={{ fontWeight: 600, color: '#10b981' }}>
                  Included in School Fee
                </span>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--text-secondary)' }}>SchoolOS Fee Policy:</span>
                <span style={{ fontWeight: 600, color: '#10b981' }}>
                  Parent bears gateway fee (Mode A)
                </span>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px solid var(--border-subtle)', paddingTop: '0.75rem', fontSize: '1.05rem', fontWeight: 800 }}>
                <span>Total Amount Payable:</span>
                <span className="gold-gradient-text" style={{ color: '#f59e0b' }}>
                  ₦{(feeBreakdown?.totalPayable ?? selectedInvoiceForPayment.outstandingAmount).toLocaleString()}
                </span>
              </div>
            </div>

            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginBottom: '1.5rem', lineHeight: 1.5 }}>
              <Info size={14} style={{ display: 'inline', marginRight: '4px' }} />
              Direct payment processing is routed through verified school bursary channels. The school receives 100% of the invoice balance.
            </div>

            <div style={{ display: 'flex', gap: '0.75rem' }}>
              <button
                onClick={() => {
                  alert(`Payment initiation for ${selectedInvoiceForPayment.invoiceNumber} simulated.`);
                  setSelectedInvoiceForPayment(null);
                }}
                className="btn-primary"
              >
                <span>Proceed with Paystack Gateway</span>
                <ArrowRight size={16} />
              </button>
            </div>
          </div>
        </div>
      )}

      <ReceiptPrintModal
        isOpen={!!selectedReceiptForPreview}
        receipt={selectedReceiptForPreview}
        onClose={() => setSelectedReceiptForPreview(null)}
        pdfEndpoint={
          selectedReceiptForPreview && activeSchoolId
            ? `api/v1/finance/guardian/receipts/${selectedReceiptForPreview.id}/pdf?schoolId=${activeSchoolId}`
            : undefined
        }
      />
    </div>
  );
}
