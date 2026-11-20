'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import Link from 'next/link';
import { usePortal } from '@/context/portal-context';
import { apiFetch } from '@/lib/api-client';
import {
  CreditCard,
  Wallet,
  Receipt,
  AlertCircle,
  CheckCircle2,
  Clock,
  RefreshCw,
  ShieldCheck,
  ChevronDown,
  ChevronUp,
  Info,
  DollarSign,
  ArrowRight,
  X,
} from 'lucide-react';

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

interface WardFinanceResponse {
  studentId: string;
  summary: {
    totalInvoiced: number;
    totalPaid: number;
    outstandingBalance: number;
  };
  invoices: WardInvoice[];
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
  const {
    activeContext,
    selectedWardId,
    selectedWard,
    setSelectedWardId,
  } = usePortal();

  const [financeData, setFinanceData] = useState<WardFinanceResponse | null>(null);
  const [expandedInvoiceId, setExpandedInvoiceId] = useState<string | null>(null);
  const [selectedInvoiceForPayment, setSelectedInvoiceForPayment] = useState<WardInvoice | null>(null);
  const [feeBreakdown, setFeeBreakdown] = useState<FeeBreakdownData | null>(null);
  const [isCalculatingFee, setIsCalculatingFee] = useState<boolean>(false);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const wards = activeContext?.guardianData?.wards || [];
  const currentWardId = selectedWardId || wards[0]?.wardId;

  const fetchFinance = useCallback(async (wardId: string) => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await apiFetch<WardFinanceResponse>(
        `api/v1/portal/guardian/wards/${wardId}/finance`
      );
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
    if (currentWardId) {
      fetchFinance(currentWardId);
    }
  }, [currentWardId, fetchFinance]);

  const summary = financeData?.summary;
  const invoices = financeData?.invoices || [];

  // Paystack Fee Calculation Utility (1.5% capped at ₦2000, waived for < ₦2500 if standard)
  const calculatePaystackFee = (amount: number) => {
    if (amount <= 0) return 0;
    const baseFee = amount * 0.015;
    const flatAdd = amount >= 2500 ? 100 : 0;
    const totalFee = baseFee + flatAdd;
    return Math.min(2000, Math.round(totalFee));
  };

  // Authoritative fallback matching PaymentGatewayService.calculateFeeBreakdown (Mode A default)
  const calculateAuthoritativeFeeBreakdown = useCallback((net: number): FeeBreakdownData => {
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
    const flat = net >= 2500 ? 100 : 0;
    const cap = 2000;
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

  // Fetch authoritative fee breakdown from backend gateway service whenever an invoice is selected
  useEffect(() => {
    if (!selectedInvoiceForPayment) {
      setFeeBreakdown(null);
      return;
    }

    const netAmount = selectedInvoiceForPayment.outstandingAmount;
    setIsCalculatingFee(true);

    apiFetch<FeeBreakdownData>('api/v1/finance/gateway/calculate-fee', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        provider: 'PAYSTACK',
        amount: netAmount,
        channel: 'CARD',
      }),
    })
      .then((res) => {
        if (res.success && res.data) {
          setFeeBreakdown(res.data);
        } else {
          setFeeBreakdown(calculateAuthoritativeFeeBreakdown(netAmount));
        }
      })
      .catch(() => {
        setFeeBreakdown(calculateAuthoritativeFeeBreakdown(netAmount));
      })
      .finally(() => {
        setIsCalculatingFee(false);
      });
  }, [selectedInvoiceForPayment, calculateAuthoritativeFeeBreakdown]);

  return (
    <div className="guardian-finance-view">
      <div className="portal-page-header">
        <div className="portal-page-title-group">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.25rem' }}>
            <Link href="/portal/guardian" className="text-secondary" style={{ textDecoration: 'none', fontSize: '0.85rem' }}>
              &larr; Overview
            </Link>
          </div>
          <h1>School Invoices & Financial Account</h1>
          <p>
            Official school billing, itemized fees, payment receipts, and settlement history for{' '}
            {selectedWard?.firstName || 'Ward'}
          </p>
        </div>

        {currentWardId && (
          <button
            onClick={() => fetchFinance(currentWardId)}
            disabled={isLoading}
            className="btn-secondary"
            style={{ width: 'auto', padding: '0.5rem 1rem' }}
          >
            <RefreshCw size={15} className={isLoading ? 'animate-spin' : ''} />
            <span>Refresh</span>
          </button>
        )}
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

      {/* Financial Summary Cards */}
      <section className="metrics-grid" aria-label="Financial Summary Cards">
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
            <span className="metric-label">Total Paid & Allocated</span>
            <div className="metric-icon-box">
              <CheckCircle2 size={18} className="text-emerald" />
            </div>
          </div>
          <div className="metric-card-body">
            <div className="metric-value">
              ₦{(summary?.totalPaid ?? 0).toLocaleString()}
            </div>
            <div className="metric-subtext">
              <span>Verified school settlements</span>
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
            <div className="metric-value" style={{ color: (summary?.outstandingBalance ?? 0) > 0 ? 'var(--danger-text)' : 'var(--success)' }}>
              ₦{(summary?.outstandingBalance ?? 0).toLocaleString()}
            </div>
            <div className="metric-subtext">
              {(summary?.outstandingBalance ?? 0) > 0 ? (
                <span className="text-danger">Action required before term deadline</span>
              ) : (
                <span className="text-emerald">All tuition & levies cleared</span>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Invoices List */}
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

                    <div style={{ display: 'flex', alignItems: 'center', gap: '1.5rem' }}>
                      <div style={{ textAlign: 'right' }}>
                        <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                          Outstanding
                        </span>
                        <p style={{ fontWeight: 800, fontSize: '1.1rem', color: inv.outstandingAmount > 0 ? 'var(--danger-text)' : 'var(--success)' }}>
                          ₦{inv.outstandingAmount.toLocaleString()}
                        </p>
                      </div>

                      {inv.outstandingAmount > 0 && (
                        <button
                          id={`pay-btn-${inv.id}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedInvoiceForPayment(inv);
                          }}
                          className="btn-primary"
                          style={{ width: 'auto', padding: '0.5rem 1rem', fontSize: '0.85rem' }}
                        >
                          <CreditCard size={14} />
                          <span>Pay Now</span>
                        </button>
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
                      <h4 style={{ fontSize: '0.875rem', fontWeight: 700, marginBottom: '0.75rem', textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--gold-glow)' }}>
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
                          <h4 style={{ fontSize: '0.875rem', fontWeight: 700, marginBottom: '0.75rem', textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--teal-primary)' }}>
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
                                </tr>
                              </thead>
                              <tbody>
                                {inv.payments.map((alloc) => (
                                  <tr key={alloc.allocationId}>
                                    <td style={{ fontWeight: 600 }}>{alloc.paymentNumber}</td>
                                    <td>{alloc.channel}</td>
                                    <td>{new Date(alloc.paymentDate).toLocaleDateString()}</td>
                                    <td>
                                      <span className="status-pill success">{alloc.settlementStatus}</span>
                                    </td>
                                    <td style={{ textAlign: 'right', fontWeight: 700 }}>
                                      ₦{alloc.allocatedAmount.toLocaleString()}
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
            <Receipt size={36} className="text-muted" style={{ margin: '0 auto 0.75rem auto' }} />
            <p style={{ fontWeight: 600 }}>No school invoices on record</p>
            <p style={{ fontSize: '0.825rem', marginTop: '0.25rem' }}>
              Term tuition fees and levies will be displayed as the bursary issues official statements.
            </p>
          </div>
        )}
      </section>

      {/* Paystack Fee Itemization and Settlement Modal */}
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
                <span style={{ color: 'var(--text-secondary)' }}>School Outstanding Amount:</span>
                <span style={{ fontWeight: 700 }}>
                  ₦{(feeBreakdown?.invoiceAmount ?? selectedInvoiceForPayment.outstandingAmount).toLocaleString()}
                </span>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px dashed var(--border-subtle)', paddingTop: '0.5rem' }}>
                <span style={{ color: 'var(--text-secondary)' }}>
                  Paystack Transaction Processing Fee (1.5%):
                </span>
                <span style={{ fontWeight: 600, color: 'var(--gold-glow)' }}>
                  ₦{(feeBreakdown?.gatewayFee ?? calculatePaystackFee(selectedInvoiceForPayment.outstandingAmount)).toLocaleString()}
                </span>
              </div>

              {feeBreakdown && feeBreakdown.baseFee > 0 && (
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem', paddingLeft: '0.75rem', color: 'var(--text-muted)' }}>
                  <span>Base Fee (ex-VAT): ₦{feeBreakdown.baseFee.toLocaleString()} • VAT (7.5%): ₦{feeBreakdown.vatAmount.toLocaleString()}</span>
                  <span>Cap: ₦2,000 max</span>
                </div>
              )}

              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--text-secondary)' }}>SchoolOS Platform Assessment Fee:</span>
                <span style={{ fontWeight: 600, color: 'var(--teal-accent)' }}>
                  Included in School Fee
                </span>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px solid var(--border-subtle)', paddingTop: '0.75rem', fontSize: '1.05rem', fontWeight: 800 }}>
                <span>Total Amount Payable:</span>
                <span className="gold-gradient-text">
                  ₦{(feeBreakdown?.totalPayable ?? (selectedInvoiceForPayment.outstandingAmount + calculatePaystackFee(selectedInvoiceForPayment.outstandingAmount))).toLocaleString()}
                </span>
              </div>
            </div>

            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginBottom: '1.5rem', lineHeight: 1.5 }}>
              <Info size={14} style={{ display: 'inline', marginRight: '4px' }} />
              Direct payment processing is routed through verified school bursary channels. In sandbox mode, mock settlement receipts can be generated through the Finance bursary module.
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
    </div>
  );
}
