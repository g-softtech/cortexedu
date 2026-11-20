'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { apiFetch } from '@/lib/api-client';
import { formatCurrency, formatDate, InvoiceRecord } from './finance-types';
import {
  X,
  History,
  AlertCircle,
  CheckCircle2,
  FileSpreadsheet,
  ArrowRight,
  ShieldCheck,
  Loader2,
  Scale,
  Info,
} from 'lucide-react';

interface HistoricalReconcileModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (result: any) => void;
  invoice: InvoiceRecord | null;
  schoolId: string;
}

export function HistoricalReconcileModal({
  isOpen,
  onClose,
  onSuccess,
  invoice,
  schoolId,
}: HistoricalReconcileModalProps) {
  const [step, setStep] = useState<'EDIT' | 'CONFIRM'>('EDIT');
  const [allocations, setAllocations] = useState<Record<string, string>>({});
  const [reason, setReason] = useState('Imported offline payment breakdown from legacy school register');
  const [evidenceReference, setEvidenceReference] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Compute unitemized historical amount
  const { totalPaid, totalItemAllocated, unitemizedLegacyPaid, items } = useMemo(() => {
    if (!invoice) {
      return { totalPaid: 0, totalItemAllocated: 0, unitemizedLegacyPaid: 0, items: [] };
    }
    const paid = Number(invoice.paidAmount || 0);
    const invoiceItems = invoice.items || [];
    
    // Existing item allocations
    const itemAllocMap = new Map<string, number>();
    for (const ia of (invoice as any).itemAllocations || []) {
      const cur = itemAllocMap.get(ia.invoiceItemId) || 0;
      itemAllocMap.set(ia.invoiceItemId, cur + Number(ia.allocatedAmount));
    }
    const itemRefMap = new Map<string, number>();
    for (const ir of (invoice as any).itemRefunds || []) {
      if (!ir.status || ir.status === 'COMPLETED') {
        const cur = itemRefMap.get(ir.invoiceItemId) || 0;
        itemRefMap.set(ir.invoiceItemId, cur + Number(ir.refundedAmount));
      }
    }

    let netAllocated = 0;
    const enrichedItems = invoiceItems.map((item) => {
      const allocated = itemAllocMap.get(item.id) || 0;
      const refunded = itemRefMap.get(item.id) || 0;
      const net = Math.max(0, allocated - refunded);
      netAllocated += net;
      const subtotal = Number(item.subtotalAmount || 0);
      const remainingHeadroom = Math.max(0, subtotal - net);
      return {
        ...item,
        allocatedAmount: net,
        remainingHeadroom,
      };
    });

    const unitemized = Math.max(0, paid - netAllocated);
    return {
      totalPaid: paid,
      totalItemAllocated: netAllocated,
      unitemizedLegacyPaid: Number(unitemized.toFixed(2)),
      items: enrichedItems,
    };
  }, [invoice]);

  // Initialize allocation inputs
  useEffect(() => {
    if (isOpen && invoice) {
      setStep('EDIT');
      setErrorMessage(null);
      setAllocations({});
      setReason('Imported offline payment breakdown from legacy school register');
      setEvidenceReference('');
    }
  }, [isOpen, invoice]);

  // Sum of currently entered allocations
  const currentAllocatedTotal = useMemo(() => {
    let sum = 0;
    for (const val of Object.values(allocations)) {
      const n = parseFloat(val);
      if (!isNaN(n) && n > 0) {
        sum += n;
      }
    }
    return Number(sum.toFixed(2));
  }, [allocations]);

  if (!isOpen || !invoice) return null;

  const remainingToAllocate = Number((unitemizedLegacyPaid - currentAllocatedTotal).toFixed(2));
  const isBalanced = Math.abs(remainingToAllocate) <= 0.05 && currentAllocatedTotal > 0;

  const handleInputChange = (itemId: string, value: string) => {
    setAllocations((prev) => ({
      ...prev,
      [itemId]: value,
    }));
  };

  const handleQuickFill = (itemId: string, headroom: number) => {
    const available = Math.min(headroom, Math.max(0, remainingToAllocate + (parseFloat(allocations[itemId] || '0') || 0)));
    handleInputChange(itemId, available > 0 ? available.toFixed(2) : '0.00');
  };

  const handleNextToConfirm = () => {
    setErrorMessage(null);
    if (!reason || reason.trim().length < 3) {
      setErrorMessage('Please provide a meaningful reason for historical reconciliation (minimum 3 characters).');
      return;
    }
    if (!isBalanced) {
      setErrorMessage(
        `Total allocated (₦${currentAllocatedTotal.toFixed(2)}) must exactly match the unitemized legacy paid balance (₦${unitemizedLegacyPaid.toFixed(2)}).`
      );
      return;
    }

    // Check individual headroom bounds
    for (const item of items) {
      const val = parseFloat(allocations[item.id] || '0');
      if (val > item.remainingHeadroom + 0.01) {
        setErrorMessage(
          `Allocation for ${item.name} (₦${val.toFixed(2)}) exceeds remaining headroom (₦${item.remainingHeadroom.toFixed(2)}).`
        );
        return;
      }
    }

    setStep('CONFIRM');
  };

  const handleSubmitReconciliation = async () => {
    setLoading(true);
    setErrorMessage(null);
    try {
      const payloadItems = Object.entries(allocations)
        .map(([invoiceItemId, amtStr]) => ({
          invoiceItemId,
          amount: parseFloat(amtStr) || 0,
        }))
        .filter((it) => it.amount > 0);

      const res = await apiFetch(`/api/v1/finance/invoices/${invoice.id}/reconcile-historical`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          schoolId,
          reason,
          evidenceReference: evidenceReference || undefined,
          allocations: payloadItems,
        }),
      });

      onSuccess(res);
      onClose();
    } catch (err: any) {
      setErrorMessage(err.message || 'Failed to reconcile historical invoice. Please review amounts.');
      setStep('EDIT');
    } finally {
      setLoading(false);
    }
  };

  const studentName = invoice.student ? `${invoice.student.firstName} ${invoice.student.lastName}` : 'N/A';

  return (
    <div
      data-testid="historical-reconcile-modal-overlay"
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        width: '100vw',
        height: '100vh',
        zIndex: 60,
        background: 'rgba(0, 0, 0, 0.75)',
        backdropFilter: 'blur(4px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '0.75rem',
      }}
    >
      <div
        data-testid="historical-reconcile-modal-container"
        style={{
          background: 'var(--bg-secondary)',
          border: '1px solid var(--border-card)',
          borderRadius: '16px',
          width: '100%',
          maxWidth: 'min(780px, calc(100vw - 1.5rem))',
          maxHeight: '92vh',
          display: 'flex',
          flexDirection: 'column',
          boxShadow: 'var(--shadow-card)',
          overflow: 'hidden',
        }}
      >
        {/* Header */}
        <div
          style={{
            padding: '1.25rem 1.5rem',
            borderBottom: '1px solid var(--border-subtle)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            background: 'var(--bg-card)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <div
              style={{
                width: '42px',
                height: '42px',
                borderRadius: '10px',
                background: 'rgba(217, 119, 6, 0.15)',
                border: '1px solid rgba(217, 119, 6, 0.4)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: 'var(--gold-glow)',
              }}
            >
              <History size={22} />
            </div>
            <div>
              <h2 style={{ fontSize: '1.15rem', fontWeight: 800, color: 'var(--text-primary)' }}>
                Historical Invoice Reconciliation
              </h2>
              <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                Itemize legacy collected payments into accounting subledgers
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            style={{
              background: 'transparent',
              border: 'none',
              color: 'var(--text-muted)',
              cursor: 'pointer',
              padding: '0.35rem',
              borderRadius: '6px',
            }}
          >
            <X size={20} />
          </button>
        </div>

        {/* Content Body */}
        <div style={{ padding: '1.25rem 1.5rem', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          {/* Disclaimer Banner */}
          <div
            style={{
              padding: '0.85rem 1rem',
              borderRadius: '10px',
              background: 'rgba(56, 189, 248, 0.08)',
              border: '1px solid rgba(56, 189, 248, 0.3)',
              color: '#38BDF8',
              fontSize: '0.825rem',
              display: 'flex',
              gap: '0.65rem',
              alignItems: 'flex-start',
            }}
          >
            <Info size={18} style={{ flexShrink: 0, marginTop: '2px' }} />
            <div>
              <strong>Accounting Subledger Reconciliation: </strong>
              This action attributes historical unitemized offline payments to specific fee categories. It does <em>not</em> create physical cash register receipts or initiate payment gateway transactions.
            </div>
          </div>

          {/* Invoice Summary Strip */}
          <div
            style={{
              background: 'var(--bg-card)',
              border: '1px solid var(--border-subtle)',
              borderRadius: '12px',
              padding: '1rem',
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))',
              gap: '1rem',
              fontSize: '0.85rem',
            }}
          >
            <div>
              <span style={{ color: 'var(--text-muted)', fontSize: '0.75rem' }}>Invoice Number</span>
              <div style={{ fontWeight: 700, color: 'var(--text-primary)', fontFamily: 'monospace' }}>
                {invoice.invoiceNumber}
              </div>
            </div>
            <div>
              <span style={{ color: 'var(--text-muted)', fontSize: '0.75rem' }}>Student</span>
              <div style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{studentName}</div>
            </div>
            <div>
              <span style={{ color: 'var(--text-muted)', fontSize: '0.75rem' }}>Total Billed</span>
              <div style={{ fontWeight: 700, color: 'var(--text-primary)' }}>{formatCurrency(invoice.totalAmount)}</div>
            </div>
            <div>
              <span style={{ color: 'var(--text-muted)', fontSize: '0.75rem' }}>Total Paid to Date</span>
              <div style={{ fontWeight: 700, color: '#34D399' }}>{formatCurrency(totalPaid)}</div>
            </div>
            <div>
              <span style={{ color: 'var(--gold-glow)', fontSize: '0.75rem', fontWeight: 600 }}>Unitemized to Reconcile</span>
              <div style={{ fontWeight: 800, color: 'var(--gold-glow)', fontSize: '1rem' }}>
                {formatCurrency(unitemizedLegacyPaid)}
              </div>
            </div>
          </div>

          {errorMessage && (
            <div
              style={{
                padding: '0.75rem 1rem',
                borderRadius: '8px',
                background: 'rgba(239, 68, 68, 0.15)',
                border: '1px solid #EF4444',
                color: '#FCA5A5',
                fontSize: '0.85rem',
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
              }}
            >
              <AlertCircle size={16} />
              <span>{errorMessage}</span>
            </div>
          )}

          {step === 'EDIT' ? (
            <>
              {/* Items Allocation Table */}
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
                  <h3 style={{ fontSize: '0.9rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                    Itemized Breakdown of Unitemized Funds (₦{unitemizedLegacyPaid.toFixed(2)})
                  </h3>
                  <div style={{ fontSize: '0.8rem', color: isBalanced ? '#34D399' : '#F87171', fontWeight: 600 }}>
                    {isBalanced ? (
                      <span style={{ display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
                        <CheckCircle2 size={14} /> Exact Balance Reconciled
                      </span>
                    ) : (
                      <span>Remaining to allocate: {formatCurrency(remainingToAllocate)}</span>
                    )}
                  </div>
                </div>

                <div
                  style={{
                    background: 'var(--bg-card)',
                    borderRadius: '12px',
                    border: '1px solid var(--border-subtle)',
                    overflow: 'hidden',
                  }}
                >
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.825rem', textAlign: 'left' }}>
                    <thead>
                      <tr style={{ background: 'var(--bg-table-header)', color: 'var(--text-secondary)', borderBottom: '1px solid var(--border-subtle)' }}>
                        <th style={{ padding: '0.65rem 0.85rem' }}>Fee Item</th>
                        <th style={{ padding: '0.65rem 0.85rem' }}>Category</th>
                        <th style={{ padding: '0.65rem 0.85rem', textAlign: 'right' }}>Subtotal</th>
                        <th style={{ padding: '0.65rem 0.85rem', textAlign: 'right' }}>Prior Allocated</th>
                        <th style={{ padding: '0.65rem 0.85rem', textAlign: 'right' }}>Eligible Headroom</th>
                        <th style={{ padding: '0.65rem 0.85rem', width: '160px', textAlign: 'right' }}>Reconcile Amount</th>
                      </tr>
                    </thead>
                    <tbody>
                      {items.map((item) => {
                        const entered = allocations[item.id] || '';
                        const enteredNum = parseFloat(entered) || 0;
                        const isOverHeadroom = enteredNum > item.remainingHeadroom + 0.01;

                        return (
                          <tr key={item.id} style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                            <td style={{ padding: '0.65rem 0.85rem', fontWeight: 600, color: 'var(--text-primary)' }}>
                              {item.name}
                            </td>
                            <td style={{ padding: '0.65rem 0.85rem', fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                              {item.category}
                            </td>
                            <td style={{ padding: '0.65rem 0.85rem', textAlign: 'right', color: 'var(--text-secondary)' }}>
                              {formatCurrency(item.subtotalAmount)}
                            </td>
                            <td style={{ padding: '0.65rem 0.85rem', textAlign: 'right', color: 'var(--text-muted)' }}>
                              {formatCurrency(item.allocatedAmount)}
                            </td>
                            <td style={{ padding: '0.65rem 0.85rem', textAlign: 'right', fontWeight: 600, color: item.remainingHeadroom > 0 ? '#38BDF8' : 'var(--text-muted)' }}>
                              {formatCurrency(item.remainingHeadroom)}
                            </td>
                            <td style={{ padding: '0.5rem 0.85rem', textAlign: 'right' }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', justifyContent: 'flex-end' }}>
                                <input
                                  type="number"
                                  min="0"
                                  step="0.01"
                                  max={item.remainingHeadroom}
                                  placeholder="0.00"
                                  value={entered}
                                  onChange={(e) => handleInputChange(item.id, e.target.value)}
                                  disabled={item.remainingHeadroom <= 0}
                                  style={{
                                    width: '100px',
                                    padding: '0.35rem 0.5rem',
                                    borderRadius: '6px',
                                    border: isOverHeadroom ? '1px solid #EF4444' : '1px solid var(--border-subtle)',
                                    background: 'var(--bg-secondary)',
                                    color: 'var(--text-primary)',
                                    fontSize: '0.825rem',
                                    textAlign: 'right',
                                  }}
                                />
                                {item.remainingHeadroom > 0 && (
                                  <button
                                    type="button"
                                    onClick={() => handleQuickFill(item.id, item.remainingHeadroom)}
                                    title="Auto-fill eligible amount"
                                    style={{
                                      padding: '0.25rem 0.4rem',
                                      fontSize: '0.7rem',
                                      borderRadius: '4px',
                                      background: 'rgba(217, 119, 6, 0.15)',
                                      border: '1px solid var(--border-card)',
                                      color: 'var(--gold-glow)',
                                      cursor: 'pointer',
                                    }}
                                  >
                                    Fill
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>

                  {/* Allocation Totals Summary */}
                  <div
                    style={{
                      padding: '0.85rem 1rem',
                      background: 'rgba(10, 25, 46, 0.7)',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      fontSize: '0.85rem',
                    }}
                  >
                    <span style={{ color: 'var(--text-secondary)' }}>Total Allocated in this Batch:</span>
                    <strong style={{ color: isBalanced ? '#34D399' : 'var(--gold-glow)', fontSize: '0.95rem' }}>
                      {formatCurrency(currentAllocatedTotal)} / {formatCurrency(unitemizedLegacyPaid)}
                    </strong>
                  </div>
                </div>
              </div>

              {/* Reason & Evidence Inputs */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '0.35rem' }}>
                    Reconciliation Reason (Audit Log) *
                  </label>
                  <input
                    type="text"
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="e.g. Imported offline receipts from 2024 register"
                    style={{
                      width: '100%',
                      padding: '0.5rem 0.75rem',
                      borderRadius: '8px',
                      border: '1px solid var(--border-subtle)',
                      background: 'var(--bg-card)',
                      color: 'var(--text-primary)',
                      fontSize: '0.825rem',
                    }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '0.35rem' }}>
                    Evidence Reference (Optional)
                  </label>
                  <input
                    type="text"
                    value={evidenceReference}
                    onChange={(e) => setEvidenceReference(e.target.value)}
                    placeholder="e.g. EXCEL-SHEET-P24 or BURSAR-REC-001"
                    style={{
                      width: '100%',
                      padding: '0.5rem 0.75rem',
                      borderRadius: '8px',
                      border: '1px solid var(--border-subtle)',
                      background: 'var(--bg-card)',
                      color: 'var(--text-primary)',
                      fontSize: '0.825rem',
                    }}
                  />
                </div>
              </div>
            </>
          ) : (
            /* Step 2: Final Review and Confirmation */
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div
                style={{
                  padding: '1rem',
                  borderRadius: '10px',
                  background: 'rgba(16, 185, 129, 0.1)',
                  border: '1px solid #10B981',
                  color: '#34D399',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.75rem',
                }}
              >
                <ShieldCheck size={24} />
                <div>
                  <div style={{ fontWeight: 700 }}>Ready to Post Accounting Reconciliation</div>
                  <div style={{ fontSize: '0.8rem', color: 'var(--text-primary)' }}>
                    Confirm that the breakdown below reflects the actual historical fee payments for this student.
                  </div>
                </div>
              </div>

              <div
                style={{
                  background: 'var(--bg-card)',
                  borderRadius: '12px',
                  border: '1px solid var(--border-subtle)',
                  padding: '1rem',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.5rem',
                }}
              >
                <div style={{ fontWeight: 700, fontSize: '0.85rem', color: 'var(--text-primary)', marginBottom: '0.25rem' }}>
                  Allocations to be Persisted:
                </div>
                {Object.entries(allocations).map(([itemId, amtStr]) => {
                  const amt = parseFloat(amtStr);
                  if (!amt || amt <= 0) return null;
                  const item = items.find((i) => i.id === itemId);
                  return (
                    <div
                      key={itemId}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        fontSize: '0.825rem',
                        borderBottom: '1px solid var(--border-subtle)',
                        paddingBottom: '0.35rem',
                      }}
                    >
                      <span style={{ color: 'var(--text-secondary)' }}>
                        {item?.name} <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>({item?.category})</span>
                      </span>
                      <strong style={{ color: 'var(--text-primary)' }}>{formatCurrency(amt)}</strong>
                    </div>
                  );
                })}

                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.9rem', fontWeight: 800, marginTop: '0.5rem' }}>
                  <span style={{ color: 'var(--gold-glow)' }}>Total Reconciled Amount:</span>
                  <span style={{ color: '#34D399' }}>{formatCurrency(currentAllocatedTotal)}</span>
                </div>
              </div>

              <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                <strong>Audit Reason: </strong> {reason}
                {evidenceReference && ` | Reference: ${evidenceReference}`}
              </div>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div
          style={{
            padding: '1rem 1.5rem',
            borderTop: '1px solid var(--border-subtle)',
            background: 'var(--bg-card)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
          }}
        >
          {step === 'CONFIRM' ? (
            <button
              type="button"
              onClick={() => setStep('EDIT')}
              disabled={loading}
              className="btn-secondary"
              style={{ padding: '0.5rem 1rem', fontSize: '0.85rem' }}
            >
              Back to Edit
            </button>
          ) : (
            <button
              type="button"
              onClick={onClose}
              disabled={loading}
              className="btn-secondary"
              style={{ padding: '0.5rem 1rem', fontSize: '0.85rem' }}
            >
              Cancel
            </button>
          )}

          {step === 'EDIT' ? (
            <button
              type="button"
              onClick={handleNextToConfirm}
              disabled={!isBalanced}
              className="btn-primary"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.4rem',
                padding: '0.5rem 1.25rem',
                fontSize: '0.85rem',
                fontWeight: 600,
                opacity: isBalanced ? 1 : 0.6,
                cursor: isBalanced ? 'pointer' : 'not-allowed',
              }}
            >
              <span>Review & Confirm</span>
              <ArrowRight size={15} />
            </button>
          ) : (
            <button
              type="button"
              onClick={handleSubmitReconciliation}
              disabled={loading}
              className="btn-primary"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.4rem',
                padding: '0.5rem 1.25rem',
                fontSize: '0.85rem',
                fontWeight: 700,
                background: '#059669',
                borderColor: '#10B981',
              }}
            >
              {loading ? (
                <>
                  <Loader2 size={16} className="animate-spin" />
                  <span>Posting Reconciliation...</span>
                </>
              ) : (
                <>
                  <Scale size={16} />
                  <span>Confirm & Post Reconciliation</span>
                </>
              )}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
