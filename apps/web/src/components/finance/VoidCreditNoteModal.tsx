'use client';

import React, { useState } from 'react';
import { apiFetch } from '@/lib/api-client';
import { X, AlertTriangle, RefreshCw } from 'lucide-react';
import { formatCurrency } from './ReceiptPrintModal';
import { CreditNoteData } from './CreditNotePrintModal';

interface VoidCreditNoteModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  creditNote: CreditNoteData | null;
}

export function VoidCreditNoteModal({
  isOpen,
  onClose,
  onSuccess,
  creditNote,
}: VoidCreditNoteModalProps) {
  const [voidReason, setVoidReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  if (!isOpen || !creditNote) return null;

  const handleVoid = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!voidReason.trim() || voidReason.trim().length < 10) {
      setErrorMessage('Administrative void reason must be at least 10 characters long.');
      return;
    }

    setSubmitting(true);
    setErrorMessage(null);
    try {
      await apiFetch(`/api/v1/finance/credit-notes/${creditNote.id}/void`, {
        method: 'POST',
        body: JSON.stringify({ voidReason: voidReason.trim() }),
      });
      setVoidReason('');
      onSuccess();
      onClose();
    } catch (err: any) {
      console.error('Failed to void credit note', err);
      setErrorMessage(err?.message || 'Failed to void credit note. Ensure current accounting period is open.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 overflow-y-auto">
      <div className="relative w-full max-w-md rounded-xl border border-destructive/30 bg-card text-card-foreground shadow-2xl p-6 animate-in fade-in zoom-in-95 duration-150">
        <button
          onClick={onClose}
          disabled={submitting}
          className="absolute right-4 top-4 rounded-md p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground transition-colors"
          aria-label="Close"
        >
          <X className="h-5 w-5" />
        </button>

        <div className="flex items-center gap-3 mb-4 text-destructive">
          <div className="p-2.5 rounded-lg bg-destructive/10">
            <AlertTriangle className="h-6 w-6" />
          </div>
          <div>
            <h2 className="text-lg font-semibold text-foreground">Void Credit Note</h2>
            <p className="text-xs text-muted-foreground font-mono">{creditNote.creditNoteNumber}</p>
          </div>
        </div>

        <div className="rounded-md border border-destructive/20 bg-destructive/5 p-3 text-xs text-foreground mb-4 space-y-1">
          <p className="font-semibold text-destructive">Audited Irreversible Financial Action:</p>
          <p>
            Voiding this credit note will immediately restore{' '}
            <span className="font-bold">{formatCurrency(Number(creditNote.amount), creditNote.currency)}</span> to the target
            invoice balance and post a compensating reversal General Ledger entry.
          </p>
        </div>

        {errorMessage && (
          <div className="mb-4 rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive">
            {errorMessage}
          </div>
        )}

        <form onSubmit={handleVoid} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-foreground mb-1">
              Administrative Void Reason <span className="text-destructive">*</span>
            </label>
            <textarea
              rows={3}
              required
              minLength={10}
              value={voidReason}
              onChange={(e) => setVoidReason(e.target.value)}
              placeholder="e.g. Issued in administrative error; scholarship voucher applied to incorrect term."
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-destructive"
            />
            <p className="text-[11px] text-muted-foreground mt-0.5">Minimum 10 characters required for audit compliance.</p>
          </div>

          <div className="flex justify-end gap-2.5 pt-3 border-t border-border mt-4">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="px-3.5 py-1.5 text-xs font-medium rounded-md border border-input bg-background hover:bg-accent text-foreground transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-1.5 text-xs font-medium rounded-md bg-destructive text-destructive-foreground hover:bg-destructive/90 transition-colors flex items-center gap-1.5 shadow-sm"
            >
              {submitting ? (
                <>
                  <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                  Voiding...
                </>
              ) : (
                'Confirm Void'
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
