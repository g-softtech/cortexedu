'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { apiFetch } from '@/lib/api-client';
import {
  RefundEligiblePayment,
  filterRefundEligiblePayments,
  formatRefundPaymentLabel,
  getRefundAllocationOptions,
  computeRefundSummary,
  validateRefundAmount,
  formatNairaAmount,
} from './finance-types';
import { X, RefreshCw, AlertCircle, Search, FileText, CreditCard } from 'lucide-react';

interface InitiateRefundModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  schoolId: string;
  campusId?: string;
}

export function InitiateRefundModal({
  isOpen,
  onClose,
  onSuccess,
  schoolId,
  campusId,
}: InitiateRefundModalProps) {
  const [payments, setPayments] = useState<RefundEligiblePayment[]>([]);
  const [loadingPayments, setLoadingPayments] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const [paymentId, setPaymentId] = useState('');
  const [invoiceId, setInvoiceId] = useState('');
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen || !schoolId) return;
    let cancelled = false;

    const loadEligiblePayments = async () => {
      setLoadingPayments(true);
      setErrorMessage(null);
      try {
        const params = new URLSearchParams({
          schoolId,
          settlementStatus: 'CONFIRMED',
          limit: '100',
        });
        if (campusId) {
          params.set('campusId', campusId);
        }
        const res = await apiFetch<any>(`api/v1/finance/payments?${params.toString()}`);
        const list = res?.data?.data || res?.data || [];
        if (!cancelled) {
          setPayments(Array.isArray(list) ? list : []);
        }
      } catch (err: any) {
        if (!cancelled) {
          setErrorMessage(err?.message || 'Failed to load eligible confirmed payments.');
        }
      } finally {
        if (!cancelled) {
          setLoadingPayments(false);
        }
      }
    };

    loadEligiblePayments();
    return () => {
      cancelled = true;
    };
  }, [isOpen, schoolId, campusId]);

  const filteredPayments = useMemo(
    () => filterRefundEligiblePayments(payments, searchQuery),
    [payments, searchQuery]
  );

  const selectedPayment = useMemo(
    () => payments.find((p) => p.id === paymentId) || null,
    [payments, paymentId]
  );

  const allocationOptions = useMemo(
    () => getRefundAllocationOptions(selectedPayment),
    [selectedPayment]
  );

  const refundSummary = useMemo(
    () => computeRefundSummary(selectedPayment, invoiceId),
    [selectedPayment, invoiceId]
  );

  const handleSelectPayment = (nextPaymentId: string) => {
    setPaymentId(nextPaymentId);
    setErrorMessage(null);
    const nextPayment = payments.find((p) => p.id === nextPaymentId) || null;
    const nextAllocs = getRefundAllocationOptions(nextPayment);
    const unalloc = Number(nextPayment?.unallocatedAmount || 0);
    if (nextAllocs.length > 0 && unalloc <= 0) {
      setInvoiceId(nextAllocs[0].invoiceId);
    } else {
      setInvoiceId('');
    }
  };

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (!paymentId.trim() || !selectedPayment) {
      setErrorMessage('Please select a confirmed payment to refund.');
      return;
    }

    const amountError = validateRefundAmount(amount, refundSummary.maxRefundable);
    if (amountError) {
      setErrorMessage(amountError);
      return;
    }

    if (!reason.trim() || reason.trim().length < 5) {
      setErrorMessage('Reason must be at least 5 characters long.');
      return;
    }

    const parsedAmount = parseFloat(amount);
    setSubmitting(true);
    try {
      await apiFetch('/api/v1/finance/refunds', {
        method: 'POST',
        body: JSON.stringify({
          schoolId,
          campusId: campusId || undefined,
          paymentId: paymentId.trim(),
          invoiceId: invoiceId.trim() ? invoiceId.trim() : undefined,
          amount: parsedAmount,
          reason: reason.trim(),
          notes: notes.trim() ? notes.trim() : undefined,
        }),
      });

      setSearchQuery('');
      setPaymentId('');
      setInvoiceId('');
      setAmount('');
      setReason('');
      setNotes('');
      onSuccess();
      onClose();
    } catch (err: any) {
      console.error('Failed to initiate refund', err);
      setErrorMessage(
        err?.message || 'Failed to initiate refund. Check that payment is confirmed and balance is available.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 overflow-y-auto">
      <div className="relative w-full max-w-xl rounded-xl border border-border bg-card text-card-foreground shadow-2xl p-6 sm:p-8 animate-in fade-in zoom-in-95 duration-150">
        <button
          onClick={onClose}
          disabled={submitting}
          className="absolute right-4 top-4 rounded-md p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground transition-colors"
          aria-label="Close"
        >
          <X className="h-5 w-5" />
        </button>

        <div className="flex items-center gap-3 mb-6">
          <div className="p-2.5 rounded-lg bg-primary/10 text-primary">
            <RefreshCw className="h-6 w-6" />
          </div>
          <div>
            <h2 className="text-xl font-semibold text-foreground">Initiate Refund Request</h2>
            <p className="text-xs text-muted-foreground">
              Search by student name, registration number, or payment number
            </p>
          </div>
        </div>

        {errorMessage && (
          <div className="mb-4 flex items-start gap-2.5 rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{errorMessage}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Searchable Confirmed Payment Picker */}
          <div className="space-y-2">
            <label className="block text-xs font-medium text-foreground">
              Select Confirmed Payment <span className="text-destructive">*</span>
            </label>
            <div className="relative">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search student name, reg # (e.g. SOAT/2026/0003), or PMT-..."
                className="w-full rounded-md border border-input bg-background pl-9 pr-3 py-2 text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
              />
            </div>

            <div className="relative">
              <CreditCard className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground pointer-events-none" />
              <select
                required
                value={paymentId}
                onChange={(e) => handleSelectPayment(e.target.value)}
                disabled={loadingPayments}
                className="w-full rounded-md border border-input bg-background pl-9 pr-3 py-2 text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
              >
                <option value="">
                  {loadingPayments
                    ? 'Loading confirmed payments...'
                    : filteredPayments.length === 0
                      ? 'No matching eligible confirmed payments found'
                      : `-- Select a payment (${filteredPayments.length} eligible) --`}
                </option>
                {filteredPayments.map((p) => (
                  <option key={p.id} value={p.id}>
                    {formatRefundPaymentLabel(p)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Contextual Target Invoice Dropdown */}
          <div>
            <label className="block text-xs font-medium text-foreground mb-1">
              Target Invoice <span className="text-muted-foreground">(Allocated to Selected Payment)</span>
            </label>
            <div className="relative">
              <FileText className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground pointer-events-none" />
              <select
                value={invoiceId}
                onChange={(e) => {
                  setInvoiceId(e.target.value);
                  setErrorMessage(null);
                }}
                disabled={!selectedPayment}
                className="w-full rounded-md border border-input bg-background pl-9 pr-3 py-2 text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-primary disabled:opacity-60"
              >
                <option value="">
                  None — Refund Unallocated Credit ({formatNairaAmount(refundSummary.unallocatedAvailable)} available)
                </option>
                {allocationOptions.map((alloc) => (
                  <option key={alloc.allocationId} value={alloc.invoiceId}>
                    {alloc.invoiceNumber} — {alloc.studentName} ({formatNairaAmount(alloc.allocatedAmount)} allocated)
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Refund Balance Context */}
          {selectedPayment && (
            <div className="grid grid-cols-3 gap-2 rounded-lg border border-border bg-muted/30 p-3 text-xs">
              <div>
                <span className="block text-[11px] text-muted-foreground">Original Payment</span>
                <strong className="text-foreground">{formatNairaAmount(refundSummary.originalAmount)}</strong>
              </div>
              <div>
                <span className="block text-[11px] text-muted-foreground">Previously Refunded</span>
                <strong className="text-foreground">{formatNairaAmount(refundSummary.previouslyRefunded)}</strong>
              </div>
              <div>
                <span className="block text-[11px] text-muted-foreground">Max Refundable</span>
                <strong className={refundSummary.maxRefundable > 0 ? 'text-emerald-500' : 'text-destructive'}>
                  {formatNairaAmount(refundSummary.maxRefundable)}
                </strong>
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-foreground mb-1">
              Refund Amount (NGN) <span className="text-destructive">*</span>
            </label>
            <div className="relative">
              <span className="absolute left-3 top-2 text-sm font-semibold text-muted-foreground">₦</span>
              <input
                type="number"
                step="0.01"
                min="0.01"
                max={selectedPayment && refundSummary.maxRefundable > 0 ? refundSummary.maxRefundable : undefined}
                required
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0.00"
                className="w-full rounded-md border border-input bg-background pl-8 pr-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary font-semibold"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-foreground mb-1">
              Refund Reason <span className="text-destructive">*</span>
            </label>
            <input
              type="text"
              required
              minLength={5}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. Overpayment credit refund / approved fee waiver"
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-foreground mb-1">
              Internal Notes <span className="text-muted-foreground">(Optional)</span>
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Parent bank details, authorization references or administrative comments"
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
            />
          </div>

          <div className="flex justify-end gap-3 pt-3 border-t border-border mt-6">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="px-4 py-2 text-xs font-medium rounded-md border border-input bg-background hover:bg-accent text-foreground transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || !selectedPayment || refundSummary.maxRefundable <= 0}
              className="px-4 py-2 text-xs font-medium rounded-md bg-primary text-primary-foreground hover:bg-primary/90 transition-colors flex items-center gap-1.5 shadow-sm disabled:opacity-50"
            >
              {submitting ? (
                <>
                  <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                  Submitting...
                </>
              ) : (
                'Submit Request'
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
