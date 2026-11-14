'use client';

import React, { useState } from 'react';
import { apiFetch } from '@/lib/api-client';
import { X, FileText, AlertCircle, RefreshCw, Hash, FileMinus } from 'lucide-react';

interface CreateCreditNoteModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  schoolId: string;
  campusId?: string;
}

export function CreateCreditNoteModal({
  isOpen,
  onClose,
  onSuccess,
  schoolId,
  campusId,
}: CreateCreditNoteModalProps) {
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
      setErrorMessage('Credit note amount must be greater than zero.');
      return;
    }

    if (!invoiceId.trim()) {
      setErrorMessage('Target Invoice UUID is required.');
      return;
    }

    if (!reason.trim() || reason.trim().length < 5) {
      setErrorMessage('Reason must be at least 5 characters long.');
      return;
    }

    setSubmitting(true);
    try {
      await apiFetch('/api/v1/finance/credit-notes', {
        method: 'POST',
        body: JSON.stringify({
          schoolId,
          campusId: campusId || undefined,
          invoiceId: invoiceId.trim(),
          amount: parsedAmount,
          reason: reason.trim(),
          notes: notes.trim() ? notes.trim() : undefined,
        }),
      });

      setInvoiceId('');
      setAmount('');
      setReason('');
      setNotes('');
      onSuccess();
      onClose();
    } catch (err: any) {
      console.error('Failed to create credit note', err);
      setErrorMessage(
        err?.message ||
          'Failed to create credit note. Verify that invoice is in ISSUED or PARTIALLY_PAID status and has sufficient remaining balance.'
      );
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
            <FileMinus className="h-6 w-6" />
          </div>
          <div>
            <h2 className="text-xl font-semibold text-foreground">Issue Credit Note</h2>
            <p className="text-xs text-muted-foreground">
              Credit an invoice balance with double-entry General Ledger reversal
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
          <div>
            <label className="block text-xs font-medium text-foreground mb-1">
              Target Invoice UUID <span className="text-destructive">*</span>
            </label>
            <div className="relative">
              <FileText className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
              <input
                type="text"
                required
                value={invoiceId}
                onChange={(e) => setInvoiceId(e.target.value)}
                placeholder="e.g. 1a2b3c4d-5e6f-7a8b-9c0d-1e2f3a4b5c6d"
                className="w-full rounded-md border border-input bg-background pl-9 pr-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary font-mono text-xs"
              />
            </div>
            <p className="text-[11px] text-muted-foreground mt-0.5">
              The issued invoice against which the credit is being applied.
            </p>
          </div>

          <div>
            <label className="block text-xs font-medium text-foreground mb-1">
              Credit Amount (NGN) <span className="text-destructive">*</span>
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
            <p className="text-[11px] text-muted-foreground mt-0.5">
              Cannot exceed the invoice outstanding balance or invoice total.
            </p>
          </div>

          <div>
            <label className="block text-xs font-medium text-foreground mb-1">
              Reason for Credit <span className="text-destructive">*</span>
            </label>
            <input
              type="text"
              required
              minLength={5}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. Scholarship concession / administrative billing adjustment"
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-foreground mb-1">
              Internal Notes / Minute Ref <span className="text-muted-foreground">(Optional)</span>
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Board approval minute, committee reference, or justification"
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
                  Issuing...
                </>
              ) : (
                'Issue Credit Note'
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

