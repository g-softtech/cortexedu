'use client';

import React, { useState } from 'react';
import { apiFetch } from '@/lib/api-client';
import { X, RefreshCw, AlertCircle, DollarSign, CreditCard, FileText } from 'lucide-react';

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
  const [paymentId, setPaymentId] = useState('');
  const [invoiceId, setInvoiceId] = useState('');
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    const parsedAmount = parseFloat(amount);
    if (isNaN(parsedAmount) || parsedAmount <= 0) {
      setErrorMessage('Please enter a valid refund amount greater than 0.');
      return;
    }

    if (!paymentId.trim()) {
      setErrorMessage('Payment UUID is required to initiate a refund.');
      return;
    }

    if (!reason.trim() || reason.trim().length < 5) {
      setErrorMessage('Reason must be at least 5 characters long.');
      return;
    }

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

      // Reset and close
      setPaymentId('');
      setInvoiceId('');
      setAmount('');
      setReason('');
      setNotes('');
      onSuccess();
      onClose();
    } catch (err: any) {
      console.error('Failed to initiate refund', err);
      setErrorMessage(err?.message || 'Failed to initiate refund. Check that payment is confirmed and balance is available.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 overflow-y-auto">
      <div className="relative w-full max-w-lg rounded-xl border border-border bg-card text-card-foreground shadow-2xl p-6 sm:p-8 animate-in fade-in zoom-in-95 duration-150">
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
            <p className="text-xs text-muted-foreground">Submit a refund request for maker-checker bursary approval</p>
          </div>
        </div>

        {errorMessage && (
          <div className="mb-4 flex items-start gap-2.5 rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{errorMessage}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-foreground mb-1">
              Payment UUID <span className="text-destructive">*</span>
            </label>
            <div className="relative">
              <CreditCard className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
              <input
                type="text"
                required
                value={paymentId}
                onChange={(e) => setPaymentId(e.target.value)}
                placeholder="e.g. 550e8400-e29b-41d4-a716-446655440000"
                className="w-full rounded-md border border-input bg-background pl-9 pr-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary font-mono text-xs"
              />
            </div>
            <p className="text-[11px] text-muted-foreground mt-0.5">
              The confirmed settlement payment from which funds are being refunded.
            </p>
          </div>

          <div>
            <label className="block text-xs font-medium text-foreground mb-1">
              Target Invoice UUID <span className="text-muted-foreground">(Optional)</span>
            </label>
            <div className="relative">
              <FileText className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
              <input
                type="text"
                value={invoiceId}
                onChange={(e) => setInvoiceId(e.target.value)}
                placeholder="Leave blank to refund unallocated account credit"
                className="w-full rounded-md border border-input bg-background pl-9 pr-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary font-mono text-xs"
              />
            </div>
            <p className="text-[11px] text-muted-foreground mt-0.5">
              Specify only if refunding funds previously applied to a specific invoice.
            </p>
          </div>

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
              disabled={submitting}
              className="px-4 py-2 text-xs font-medium rounded-md bg-primary text-primary-foreground hover:bg-primary/90 transition-colors flex items-center gap-1.5 shadow-sm"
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

