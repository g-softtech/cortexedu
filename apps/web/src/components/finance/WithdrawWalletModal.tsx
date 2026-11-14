'use client';

import React, { useState } from 'react';
import { apiFetch } from '@/lib/api-client';
import { FamilyWalletRecord, formatCurrency } from './finance-types';
import { X, ArrowUpRight, AlertCircle, CheckCircle2, Loader2, Landmark, Banknote } from 'lucide-react';

interface Props {
  isOpen: boolean;
  wallet: FamilyWalletRecord | null;
  onClose: () => void;
  onSuccess: () => void;
}

export function WithdrawWalletModal({ isOpen, wallet, onClose, onSuccess }: Props) {
  const [amount, setAmount] = useState<string>('');
  const [channel, setChannel] = useState<'BANK_TRANSFER' | 'CASH'>('BANK_TRANSFER');
  const [reference, setReference] = useState<string>('');
  const [notes, setNotes] = useState<string>('');
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  if (!isOpen || !wallet) return null;

  const currentBalance = typeof wallet.balance === 'string' ? parseFloat(wallet.balance) : wallet.balance;
  const numAmount = parseFloat(amount) || 0;
  const projectedBalance = currentBalance - numAmount;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!amount || numAmount <= 0) {
      setErrorMessage('Please enter a valid withdrawal amount greater than zero');
      return;
    }
    if (numAmount > currentBalance) {
      setErrorMessage(`Withdrawal amount (${formatCurrency(numAmount)}) exceeds available wallet balance (${formatCurrency(currentBalance)})`);
      return;
    }
    if (!reference.trim()) {
      setErrorMessage('A payment reference / narration is required for withdrawal audit');
      return;
    }

    setSubmitting(true);
    setErrorMessage(null);

    try {
      await apiFetch<any>(`/api/v1/finance/wallets/${wallet.id}/withdraw`, {
        method: 'POST',
        body: JSON.stringify({
          schoolId: wallet.schoolId,
          amount: numAmount,
          channel: channel,
          reference: reference.trim(),
          notes: notes.trim() || undefined,
        }),
      });

      onSuccess();
      onClose();
    } catch (err: any) {
      setErrorMessage(err.message || 'Failed to process wallet withdrawal');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      data-testid="modal-withdraw"
      id="modal-withdraw"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 overflow-y-auto"
    >
      <div className="relative w-full max-w-lg rounded-2xl border border-border bg-slate-900 p-6 shadow-2xl text-slate-100">
        {/* Header */}
        <div className="flex items-center justify-between pb-4 border-b border-border/50">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-rose-500/10 text-rose-500 border border-rose-500/20">
              <ArrowUpRight size={18} />
            </div>
            <div>
              <h2 className="text-base font-bold text-white">Withdraw Stored-Value Funds</h2>
              <p className="text-xs text-muted-foreground">
                Disburse credit balance to family from wallet {wallet.walletNumber}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-muted-foreground hover:bg-slate-800 hover:text-white transition"
          >
            <X size={18} />
          </button>
        </div>

        {errorMessage && (
          <div className="mt-4 flex items-center gap-2 rounded-lg bg-red-950/50 border border-red-500/40 p-3 text-xs text-red-200">
            <AlertCircle size={14} className="text-red-400 shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}

        {/* Balance Preview Card */}
        <div className="mt-4 rounded-xl border border-slate-800 bg-slate-950/60 p-4">
          <div className="flex items-center justify-between text-xs text-slate-400 pb-2 border-b border-slate-800/80">
            <span>Guardian: <strong className="text-white">{wallet.guardian?.firstName} {wallet.guardian?.lastName}</strong></span>
            <span>Wallet: <strong className="text-amber-400 font-mono">{wallet.walletNumber}</strong></span>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-4">
            <div>
              <span className="text-[10px] uppercase font-semibold text-slate-400">Current Balance</span>
              <div className="text-lg font-bold mt-0.5" style={{ color: '#D2AD36' }}>
                {formatCurrency(currentBalance)}
              </div>
            </div>
            <div>
              <span className="text-[10px] uppercase font-semibold text-slate-400">Projected Balance</span>
              <div className="text-lg font-bold text-slate-200 mt-0.5">
                {formatCurrency(projectedBalance >= 0 ? projectedBalance : 0)}
              </div>
            </div>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          {/* Withdrawal Amount */}
          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1.5">
              Withdrawal Amount (₦) *
            </label>
            <input
              data-testid="input-withdraw-amount"
              id="input-withdraw-amount"
              type="number"
              step="0.01"
              min="1"
              max={currentBalance}
              required
              placeholder="e.g. 20000"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-800/80 px-3 py-2 text-sm text-white font-mono placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-rose-500"
            />
          </div>

          {/* Disbursement Channel */}
          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1.5">
              Disbursement Channel *
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setChannel('BANK_TRANSFER')}
                className={`flex items-center justify-center gap-2 p-2.5 rounded-lg border text-xs font-semibold transition ${
                  channel === 'BANK_TRANSFER'
                    ? 'border-rose-500 bg-rose-500/10 text-rose-400'
                    : 'border-slate-800 bg-slate-800/50 text-slate-400 hover:border-slate-700'
                }`}
              >
                <Landmark size={14} />
                Bank Transfer (1020)
              </button>
              <button
                type="button"
                onClick={() => setChannel('CASH')}
                className={`flex items-center justify-center gap-2 p-2.5 rounded-lg border text-xs font-semibold transition ${
                  channel === 'CASH'
                    ? 'border-rose-500 bg-rose-500/10 text-rose-400'
                    : 'border-slate-800 bg-slate-800/50 text-slate-400 hover:border-slate-700'
                }`}
              >
                <Banknote size={14} />
                Cash Payout (1010)
              </button>
            </div>
            <select
              data-testid="select-withdraw-channel"
              id="select-withdraw-channel"
              value={channel}
              onChange={(e) => setChannel(e.target.value as any)}
              className="hidden"
            >
              <option value="BANK_TRANSFER">Bank Transfer</option>
              <option value="CASH">Cash</option>
            </select>
          </div>

          {/* Reference */}
          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1.5">
              Disbursement Reference / Voucher # *
            </label>
            <input
              data-testid="input-withdraw-reference"
              id="input-withdraw-reference"
              type="text"
              required
              placeholder="e.g. OUT-TRF-98212 or Petty Cash Voucher #104"
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-800/80 px-3 py-2 text-xs text-white placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-rose-500"
            />
          </div>

          {/* Reason / Notes */}
          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1.5">
              Reason / Notes (Optional)
            </label>
            <textarea
              data-testid="input-withdraw-notes"
              id="input-withdraw-notes"
              rows={2}
              placeholder="e.g. Guardian requested refund of excess unspent deposit balance..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-800/80 px-3 py-2 text-xs text-white placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-rose-500"
            />
          </div>

          {/* Double-Entry GL Transparency Banner */}
          <div className="rounded-lg bg-slate-950/80 border border-slate-800 p-2.5 text-[11px] text-slate-400 space-y-1">
            <div className="font-semibold text-slate-300 flex items-center gap-1">
              <CheckCircle2 size={12} className="text-emerald-400" /> Automated Double-Entry GL Posting:
            </div>
            <div className="flex justify-between pl-4 font-mono text-[10px]">
              <span>Debit: 2050 Family Wallet Stored-Value Liability</span>
              <span className="text-amber-400">-{formatCurrency(numAmount)}</span>
            </div>
            <div className="flex justify-between pl-4 font-mono text-[10px]">
              <span>Credit: {channel === 'CASH' ? '1010 Cash on Hand' : '1020 Operating Bank Account'}</span>
              <span className="text-rose-400">-{formatCurrency(numAmount)}</span>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex items-center justify-end gap-3 pt-3 border-t border-border/50">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg px-4 py-2 text-xs font-semibold text-slate-300 hover:bg-slate-800 transition"
            >
              Cancel
            </button>
            <button
              type="submit"
              data-testid="btn-confirm-withdraw"
              id="btn-confirm-withdraw"
              disabled={submitting || numAmount <= 0 || !reference.trim() || numAmount > currentBalance}
              className="inline-flex items-center gap-2 rounded-lg px-5 py-2 text-xs font-bold transition shadow-sm bg-rose-600 text-white hover:bg-rose-700 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {submitting ? (
                <>
                  <Loader2 size={14} className="animate-spin" />
                  Processing Payout...
                </>
              ) : (
                <>
                  <ArrowUpRight size={14} />
                  Authorize Withdrawal ({formatCurrency(numAmount)})
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
