'use client';

import React, { useState, useEffect } from 'react';
import { apiFetch } from '@/lib/api-client';
import { formatCurrency, formatDate } from './finance-types';
import {
  X,
  Clock,
  DollarSign,
  AlertCircle,
  CheckCircle2,
  Lock,
  Unlock,
  UserCheck,
  Loader2,
  ArrowRight,
  ShieldCheck,
  RefreshCw,
} from 'lucide-react';

interface CashierShiftModalProps {
  isOpen: boolean;
  onClose: () => void;
  schoolId: string;
  campusId?: string | null;
  onShiftUpdated?: () => void;
}

export function CashierShiftModal({
  isOpen,
  onClose,
  schoolId,
  campusId,
  onShiftUpdated,
}: CashierShiftModalProps) {
  const [loading, setLoading] = useState(true);
  const [currentShift, setCurrentShift] = useState<any | null>(null);
  const [action, setAction] = useState<'VIEW' | 'OPEN' | 'CLOSE'>('VIEW');

  // Form states for Opening Shift
  const [openingFloat, setOpeningFloat] = useState<string>('0');
  const [openNotes, setOpenNotes] = useState<string>('');

  // Form states for Closing Shift
  const [closingCashActual, setClosingCashActual] = useState<string>('');
  const [handoverToUserId, setHandoverToUserId] = useState<string>('');
  const [handoverNotes, setHandoverNotes] = useState<string>('');
  const [closeNotes, setCloseNotes] = useState<string>('');

  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const fetchShift = async () => {
    setLoading(true);
    setErrorMessage(null);
    try {
      const res: any = await apiFetch(
        `/api/v1/finance/cashier-shifts/current?schoolId=${schoolId}${campusId ? `&campusId=${campusId}` : ''}`
      );
      const shift = res?.data || null;
      setCurrentShift(shift);
      if (!shift) {
        setAction('OPEN');
      } else {
        setAction('VIEW');
        if (shift.runningTotals) {
          setClosingCashActual(String(Number(shift.openingFloat || 0) + Number(shift.runningTotals.cashTotal || 0)));
        }
      }
    } catch (err: any) {
      console.error('Failed to load cashier shift', err);
      setErrorMessage(err?.message || 'Failed to load cashier shift details.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      fetchShift();
    }
  }, [isOpen, schoolId, campusId]);

  if (!isOpen) return null;

  const handleOpenShift = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setErrorMessage(null);
    try {
      await apiFetch('/api/v1/finance/cashier-shifts/open', {
        method: 'POST',
        body: JSON.stringify({
          schoolId,
          campusId: campusId || undefined,
          openingFloat: parseFloat(openingFloat) || 0,
          notes: openNotes.trim() || undefined,
        }),
      });
      setSuccessMessage('Cashier shift opened successfully!');
      setTimeout(() => setSuccessMessage(null), 3000);
      await fetchShift();
      onShiftUpdated?.();
    } catch (err: any) {
      setErrorMessage(err?.message || 'Failed to open cashier shift.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCloseShift = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentShift) return;
    setSubmitting(true);
    setErrorMessage(null);
    try {
      await apiFetch(`/api/v1/finance/cashier-shifts/${currentShift.id}/close`, {
        method: 'POST',
        body: JSON.stringify({
          closingCashActual: parseFloat(closingCashActual) || 0,
          notes: closeNotes.trim() || undefined,
          handoverToUserId: handoverToUserId.trim() || undefined,
          handoverNotes: handoverNotes.trim() || undefined,
        }),
      });
      setSuccessMessage('Shift closed and till reconciled successfully!');
      setTimeout(() => setSuccessMessage(null), 3000);
      await fetchShift();
      onShiftUpdated?.();
    } catch (err: any) {
      setErrorMessage(err?.message || 'Failed to close cashier shift.');
    } finally {
      setSubmitting(false);
    }
  };

  const expectedCash = currentShift
    ? Number(currentShift.openingFloat || 0) + Number(currentShift.runningTotals?.cashTotal || 0)
    : 0;
  const actualCashNum = parseFloat(closingCashActual) || 0;
  const discrepancy = actualCashNum - expectedCash;

  return (
    <div
      data-testid="modal-cashier-shift"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4 overflow-y-auto"
    >
      <div className="relative w-full max-w-xl rounded-2xl border border-slate-800 bg-slate-900 p-6 shadow-2xl text-slate-100 animate-in fade-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="flex items-center justify-between pb-4 border-b border-slate-800">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500/10 text-amber-400 border border-amber-500/20">
              <Clock size={20} />
            </div>
            <div>
              <h2 className="text-base font-bold text-white">Cashier Shift & Till Management</h2>
              <p className="text-xs text-muted-foreground">
                Shift tracking, physical till reconciliation, and handover records
              </p>
            </div>
          </div>
          <button
            data-testid="btn-close-shift-modal"
            onClick={onClose}
            disabled={submitting}
            className="rounded-lg p-1.5 text-muted-foreground hover:bg-slate-800 hover:text-white transition"
          >
            <X size={18} />
          </button>
        </div>

        {errorMessage && (
          <div className="mt-4 flex items-start gap-2.5 rounded-lg border border-red-500/30 bg-red-950/40 p-3 text-xs text-red-200">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-red-400" />
            <span>{errorMessage}</span>
          </div>
        )}

        {successMessage && (
          <div className="mt-4 flex items-start gap-2.5 rounded-lg border border-emerald-500/30 bg-emerald-950/40 p-3 text-xs text-emerald-200">
            <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-emerald-400" />
            <span>{successMessage}</span>
          </div>
        )}

        {loading ? (
          <div className="py-12 flex flex-col items-center justify-center text-slate-400 gap-3">
            <Loader2 size={28} className="animate-spin text-amber-400" />
            <p className="text-xs">Checking active cashier shift status...</p>
          </div>
        ) : action === 'OPEN' ? (
          /* Open Shift Form */
          <form onSubmit={handleOpenShift} className="mt-5 space-y-4">
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs text-amber-200">
              <div className="font-bold flex items-center gap-1.5 mb-1 text-amber-400">
                <Unlock size={14} /> Open New Shift
              </div>
              <p className="text-[11px] text-slate-300">
                Opening a shift initializes your cash drawer. Record any starting cash float given to you at shift opening.
              </p>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Opening Cash Float (NGN) *
              </label>
              <div className="relative">
                <span className="absolute left-3 top-2.5 text-xs font-bold text-slate-400">₦</span>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  value={openingFloat}
                  onChange={(e) => setOpeningFloat(e.target.value)}
                  placeholder="0.00"
                  className="w-full rounded-lg border border-slate-700 bg-slate-800/80 pl-8 pr-3 py-2.5 text-xs text-white font-mono font-bold focus:outline-none focus:ring-1 focus:ring-amber-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Shift Notes / Till Station
              </label>
              <input
                type="text"
                value={openNotes}
                onChange={(e) => setOpenNotes(e.target.value)}
                placeholder="e.g. Bursar Desk Station 1 - Morning Shift"
                className="w-full rounded-lg border border-slate-700 bg-slate-800/80 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:ring-1 focus:ring-amber-500"
              />
            </div>

            <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-800">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg px-4 py-2 text-xs font-semibold text-slate-300 hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-2 rounded-lg px-5 py-2 text-xs font-bold bg-amber-500 text-slate-950 hover:bg-amber-400 transition"
              >
                {submitting ? <Loader2 size={14} className="animate-spin" /> : <Unlock size={14} />}
                Open Shift & Begin
              </button>
            </div>
          </form>
        ) : action === 'CLOSE' ? (
          /* Close Shift / Till Reconciliation Form */
          <form onSubmit={handleCloseShift} className="mt-5 space-y-4">
            <div className="rounded-xl border border-red-500/30 bg-red-950/20 p-3.5 text-xs space-y-1">
              <div className="font-bold flex items-center gap-1.5 text-red-400">
                <Lock size={14} /> Close Active Shift ({currentShift.shiftNumber})
              </div>
              <p className="text-[11px] text-slate-300">
                Count all physical cash currently in your cash drawer and enter the actual count below.
              </p>
            </div>

            {/* Reconciliation Comparison Card */}
            <div className="rounded-xl border border-slate-800 bg-slate-950/80 p-4 space-y-2 text-xs font-mono">
              <div className="flex justify-between text-slate-400">
                <span>Opening Cash Float:</span>
                <span className="text-white font-bold">{formatCurrency(currentShift.openingFloat)}</span>
              </div>
              <div className="flex justify-between text-slate-400">
                <span>+ Cash Collected during shift:</span>
                <span className="text-emerald-400 font-bold">+{formatCurrency(currentShift.runningTotals?.cashTotal || 0)}</span>
              </div>
              <div className="flex justify-between pt-2 border-t border-slate-800 text-slate-200 font-semibold">
                <span>= Expected Cash in Till:</span>
                <span className="text-amber-400 font-bold">{formatCurrency(expectedCash)}</span>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Actual Physical Cash Counted in Till (NGN) *
              </label>
              <div className="relative">
                <span className="absolute left-3 top-2.5 text-xs font-bold text-slate-400">₦</span>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  value={closingCashActual}
                  onChange={(e) => setClosingCashActual(e.target.value)}
                  placeholder="0.00"
                  className="w-full rounded-lg border border-slate-700 bg-slate-800/80 pl-8 pr-3 py-2.5 text-xs text-white font-mono font-bold focus:outline-none focus:ring-1 focus:ring-amber-500"
                />
              </div>
            </div>

            {/* Discrepancy Indicator */}
            {closingCashActual !== '' && (
              <div
                className={`rounded-lg p-3 text-xs flex items-center justify-between font-mono font-semibold ${
                  discrepancy === 0
                    ? 'bg-emerald-500/10 border border-emerald-500/30 text-emerald-300'
                    : discrepancy > 0
                    ? 'bg-blue-500/10 border border-blue-500/30 text-blue-300'
                    : 'bg-red-500/10 border border-red-500/30 text-red-300'
                }`}
              >
                <span>Till Discrepancy:</span>
                <span>
                  {discrepancy === 0
                    ? '₦0.00 (Balanced — Perfect Match)'
                    : discrepancy > 0
                    ? `+${formatCurrency(discrepancy)} (Cash Over)`
                    : `${formatCurrency(discrepancy)} (Cash Short)`}
                </span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Handover To (Staff ID / Name)
                </label>
                <input
                  type="text"
                  value={handoverToUserId}
                  onChange={(e) => setHandoverToUserId(e.target.value)}
                  placeholder="e.g. Next Shift Cashier"
                  className="w-full rounded-lg border border-slate-700 bg-slate-800/80 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:ring-1 focus:ring-amber-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Handover Notes
                </label>
                <input
                  type="text"
                  value={handoverNotes}
                  onChange={(e) => setHandoverNotes(e.target.value)}
                  placeholder="e.g. Handed keys and cash tray"
                  className="w-full rounded-lg border border-slate-700 bg-slate-800/80 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:ring-1 focus:ring-amber-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Closing Remarks
              </label>
              <textarea
                rows={2}
                value={closeNotes}
                onChange={(e) => setCloseNotes(e.target.value)}
                placeholder="Discrepancy explanation or general handover notes..."
                className="w-full rounded-lg border border-slate-700 bg-slate-800/80 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:ring-1 focus:ring-amber-500"
              />
            </div>

            <div className="flex items-center justify-between pt-4 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setAction('VIEW')}
                className="rounded-lg px-4 py-2 text-xs font-semibold text-slate-300 hover:bg-slate-800"
              >
                Back to Overview
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-2 rounded-lg px-5 py-2 text-xs font-bold bg-red-600 text-white hover:bg-red-500 transition"
              >
                {submitting ? <Loader2 size={14} className="animate-spin" /> : <Lock size={14} />}
                Confirm Till & Close Shift
              </button>
            </div>
          </form>
        ) : (
          /* View Active Shift Overview */
          <div className="mt-5 space-y-4">
            <div className="flex items-center justify-between rounded-xl border border-emerald-500/30 bg-emerald-950/20 p-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="font-mono font-bold text-sm text-emerald-400">{currentShift.shiftNumber}</span>
                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                    OPEN & ACTIVE
                  </span>
                </div>
                <p className="text-xs text-slate-400">
                  Opened at: <span className="text-slate-200">{formatDate(currentShift.openedAt)}</span>
                </p>
              </div>
              <button
                onClick={() => setAction('CLOSE')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-red-500/40 bg-red-950/30 px-3 py-1.5 text-xs font-bold text-red-300 hover:bg-red-900/40 transition"
              >
                <Lock size={13} />
                Close Shift
              </button>
            </div>

            {/* Metrics Breakdown */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3 space-y-1">
                <span className="text-[10px] font-bold text-slate-400 uppercase">Cash Float</span>
                <p className="font-mono text-sm font-bold text-white">{formatCurrency(currentShift.openingFloat)}</p>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3 space-y-1">
                <span className="text-[10px] font-bold text-emerald-400 uppercase">Cash in Till</span>
                <p className="font-mono text-sm font-bold text-emerald-400">
                  {formatCurrency(Number(currentShift.openingFloat) + Number(currentShift.runningTotals?.cashTotal || 0))}
                </p>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3 space-y-1">
                <span className="text-[10px] font-bold text-sky-400 uppercase">POS & Bank</span>
                <p className="font-mono text-sm font-bold text-sky-400">
                  {formatCurrency(
                    Number(currentShift.runningTotals?.posTotal || 0) +
                      Number(currentShift.runningTotals?.bankTransferTotal || 0)
                  )}
                </p>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3 space-y-1">
                <span className="text-[10px] font-bold text-amber-400 uppercase">Total Collected</span>
                <p className="font-mono text-sm font-bold text-amber-400">
                  {formatCurrency(currentShift.runningTotals?.totalCollected || 0)}
                </p>
              </div>
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-950/40 p-3 text-xs text-slate-400 flex items-center justify-between">
              <span>Transactions recorded in this shift:</span>
              <span className="font-bold text-white font-mono">{currentShift.runningTotals?.paymentCount || 0} payments</span>
            </div>

            <div className="flex items-center justify-end pt-3 border-t border-slate-800">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg px-4 py-2 text-xs font-semibold text-slate-300 hover:bg-slate-800"
              >
                Close Window
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

