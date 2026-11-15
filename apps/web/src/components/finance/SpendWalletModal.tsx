'use client';

import React, { useState, useEffect } from 'react';
import { apiFetch } from '@/lib/api-client';
import { FamilyWalletRecord, formatCurrency, formatDate } from './finance-types';
import { X, Receipt, AlertCircle, CheckCircle2, Loader2, Users, FileText } from 'lucide-react';

interface Props {
  isOpen: boolean;
  wallet: FamilyWalletRecord | null;
  onClose: () => void;
  onSuccess: () => void;
}

export function SpendWalletModal({ isOpen, wallet, onClose, onSuccess }: Props) {
  const [loading, setLoading] = useState<boolean>(false);
  const [eligibleWards, setEligibleWards] = useState<any[]>([]);
  const [allInvoices, setAllInvoices] = useState<any[]>([]);
  const [selectedStudentId, setSelectedStudentId] = useState<string>('');
  const [selectedInvoiceId, setSelectedInvoiceId] = useState<string>('');
  const [spendAmount, setSpendAmount] = useState<string>('');
  const [notes, setNotes] = useState<string>('');
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen || !wallet) return;
    setLoading(true);
    setErrorMessage(null);
    setSelectedStudentId('');
    setSelectedInvoiceId('');
    setSpendAmount('');

    apiFetch<any>(`/api/v1/finance/wallets/${wallet.id}/eligible-invoices?schoolId=${wallet.schoolId}`)
      .then((res: any) => {
        const payload = res?.data || res;
        const wards = payload?.eligibleWards || [];
        const invs = payload?.invoices || [];
        setEligibleWards(wards);
        setAllInvoices(invs);

        if (wards.length > 0) {
          // Intelligently select the first ward that has open unpaid invoices, or fallback to first ward
          const wardWithInvoices = wards.find((w: any) => invs.some((i: any) => i.studentId === w.id));
          setSelectedStudentId(wardWithInvoices ? wardWithInvoices.id : wards[0].id);
        }
      })
      .catch((err: any) => {
        setErrorMessage(err.message || 'Failed to load eligible invoices for wallet');
      })
      .finally(() => {
        setLoading(false);
      });
  }, [isOpen, wallet]);

  // Invoices filtered by selected student
  const filteredInvoices = allInvoices.filter((inv) => inv.studentId === selectedStudentId);

  // When selected student changes, pick first invoice if available
  useEffect(() => {
    if (filteredInvoices.length > 0) {
      const firstInv = filteredInvoices[0];
      setSelectedInvoiceId(firstInv.id);
      const remaining = Number(firstInv.balanceRemaining || 0);
      const balance = Number(wallet?.balance || 0);
      const initialSpend = Math.min(remaining, balance);
      setSpendAmount(String(initialSpend > 0 ? initialSpend : ''));
    } else {
      setSelectedInvoiceId('');
      setSpendAmount('');
    }
  }, [selectedStudentId, allInvoices]);

  // When selected invoice changes, update default amount
  const handleSelectInvoice = (invId: string) => {
    setSelectedInvoiceId(invId);
    const inv = filteredInvoices.find((i) => i.id === invId);
    if (inv) {
      const remaining = Number(inv.balanceRemaining || 0);
      const balance = Number(wallet?.balance || 0);
      const initialSpend = Math.min(remaining, balance);
      setSpendAmount(String(initialSpend > 0 ? initialSpend : ''));
    }
  };

  if (!isOpen || !wallet) return null;

  const currentWalletBalance = typeof wallet.balance === 'string' ? parseFloat(wallet.balance) : wallet.balance;
  const numSpend = parseFloat(spendAmount) || 0;
  const selectedInvoice = filteredInvoices.find((i) => i.id === selectedInvoiceId);
  const invoiceRemaining = selectedInvoice ? Number(selectedInvoice.balanceRemaining || 0) : 0;
  const projectedWalletBalance = currentWalletBalance - numSpend;
  const projectedInvoiceRemaining = invoiceRemaining - numSpend;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const form = e.target as HTMLFormElement;
    const finalInvoiceId = selectedInvoiceId || (form.querySelector('#select-spend-invoice') as HTMLSelectElement)?.value;
    const finalAmount = spendAmount || (form.querySelector('#input-spend-amount') as HTMLInputElement)?.value || '';
    const finalNum = parseFloat(finalAmount) || 0;

    if (!finalInvoiceId) {
      setErrorMessage('Please select an eligible unpaid invoice to settle');
      return;
    }
    if (finalNum <= 0) {
      setErrorMessage('Please enter a valid spend amount greater than zero');
      return;
    }
    if (finalNum > currentWalletBalance) {
      setErrorMessage(`Spend amount (${formatCurrency(finalNum)}) exceeds available wallet balance (${formatCurrency(currentWalletBalance)})`);
      return;
    }
    if (finalNum > invoiceRemaining) {
      setErrorMessage(
        `Spend amount (${formatCurrency(finalNum)}) cannot exceed invoice outstanding balance (${formatCurrency(invoiceRemaining)})`
      );
      return;
    }

    setSubmitting(true);
    setErrorMessage(null);

    try {
      await apiFetch<any>(`/api/v1/finance/wallets/${wallet.id}/spend`, {
        method: 'POST',
        body: JSON.stringify({
          schoolId: wallet.schoolId,
          invoiceId: finalInvoiceId,
          amount: finalNum,
          notes: notes.trim() || undefined,
        }),
      });

      onSuccess();
      onClose();
    } catch (err: any) {
      setErrorMessage(err.message || 'Failed to settle invoice from wallet');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      data-testid="modal-spend"
      id="modal-spend"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 overflow-y-auto"
    >
      <div className="relative w-full max-w-xl rounded-2xl border border-border bg-slate-900 p-6 shadow-2xl text-slate-100">
        {/* Header */}
        <div className="flex items-center justify-between pb-4 border-b border-border/50">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-500 border border-emerald-500/20">
              <Receipt size={18} />
            </div>
            <div>
              <h2 className="text-base font-bold text-white">Settle Invoice from Family Wallet</h2>
              <p className="text-xs text-muted-foreground">
                Apply pre-paid stored-value funds to student fee obligations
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

        {/* Available Wallet Funds Banner */}
        <div className="mt-4 flex items-center justify-between rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5">
          <div>
            <span className="text-[10px] uppercase font-bold text-amber-400/80">Available Wallet Funds</span>
            <div className="text-xl font-black mt-0.5" style={{ color: '#D2AD36' }}>
              {formatCurrency(currentWalletBalance)}
            </div>
            <span className="text-[10px] text-slate-400 font-mono">
              {wallet.walletNumber} • {wallet.guardian?.firstName} {wallet.guardian?.lastName}
            </span>
          </div>
          {numSpend > 0 && (
            <div className="text-right">
              <span className="text-[10px] uppercase font-semibold text-slate-400">Post-Spend Balance</span>
              <div className="text-base font-bold text-slate-200 mt-0.5">
                {formatCurrency(projectedWalletBalance)}
              </div>
            </div>
          )}
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          {/* Select Ward */}
          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1.5 flex items-center gap-1.5">
              <Users size={14} className="text-amber-500" />
              Eligible Ward (Child) *
            </label>
            <select
              data-testid="select-spend-student"
              id="select-spend-student"
              value={selectedStudentId}
              onChange={(e) => setSelectedStudentId(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-800/80 px-3 py-2 text-xs text-white focus:outline-none focus:ring-1 focus:ring-amber-500"
            >
              {eligibleWards.map((w) => {
                const openCount = allInvoices.filter((i) => i.studentId === w.id).length;
                return (
                  <option key={w.id} value={w.id}>
                    {w.firstName} {w.lastName} ({w.studentNumber}) — {openCount} open {openCount === 1 ? 'invoice' : 'invoices'}
                  </option>
                );
              })}
            </select>
          </div>

          {/* Select Eligible Unpaid Invoice */}
          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1.5 flex items-center gap-1.5">
              <FileText size={14} className="text-emerald-500" />
              Select Unpaid Invoice *
            </label>
            {loading ? (
              <div className="flex items-center justify-center py-4 text-xs text-muted-foreground gap-2">
                <Loader2 size={14} className="animate-spin text-amber-500" />
                Loading invoices...
              </div>
            ) : filteredInvoices.length === 0 ? (
              <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-4 text-center text-xs text-slate-400">
                No outstanding unpaid invoices found for this ward.
              </div>
            ) : (
              <select
                data-testid="select-spend-invoice"
                id="select-spend-invoice"
                value={selectedInvoiceId}
                onChange={(e) => handleSelectInvoice(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-800/80 px-3 py-2 text-xs text-white font-mono focus:outline-none focus:ring-1 focus:ring-amber-500"
              >
                {filteredInvoices.map((inv) => (
                  <option key={inv.id} value={inv.id}>
                    {inv.invoiceNumber} — Balance: {formatCurrency(inv.balanceRemaining)} (Total: {formatCurrency(inv.totalAmount)})
                  </option>
                ))}
              </select>
            )}
          </div>

          {/* Selected Invoice Details Pill */}
          {selectedInvoice && (
            <div className="rounded-xl border border-slate-800 bg-slate-950/80 p-3 text-xs space-y-1">
              <div className="flex justify-between text-slate-300">
                <span>Invoice: <strong className="text-white font-mono">{selectedInvoice.invoiceNumber}</strong></span>
                <span>Due Date: {formatDate(selectedInvoice.dueDate)}</span>
              </div>
              <div className="flex justify-between text-slate-300">
                <span>Total Amount: {formatCurrency(selectedInvoice.totalAmount)}</span>
                <span>Current Outstanding: <strong className="text-amber-400">{formatCurrency(invoiceRemaining)}</strong></span>
              </div>
              {numSpend > 0 && (
                <div className="flex justify-between border-t border-slate-800/80 pt-1 text-slate-400 text-[11px]">
                  <span>Projected Invoice Remaining:</span>
                  <span className={projectedInvoiceRemaining === 0 ? 'text-emerald-400 font-bold' : 'text-slate-200'}>
                    {projectedInvoiceRemaining === 0 ? '₦0.00 (Fully Settled)' : formatCurrency(projectedInvoiceRemaining)}
                  </span>
                </div>
              )}
            </div>
          )}

          {/* Spend Amount */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="block text-xs font-semibold text-slate-300">
                Payment Amount to Deduct (₦) *
              </label>
              {invoiceRemaining > 0 && (
                <button
                  type="button"
                  onClick={() => setSpendAmount(String(Math.min(currentWalletBalance, invoiceRemaining)))}
                  className="text-[10px] text-amber-400 hover:underline"
                >
                  Pay Full Outstanding ({formatCurrency(Math.min(currentWalletBalance, invoiceRemaining))})
                </button>
              )}
            </div>
            <input
              data-testid="input-spend-amount"
              id="input-spend-amount"
              type="number"
              step="0.01"
              min="1"
              max={Math.min(currentWalletBalance, invoiceRemaining)}
              required
              placeholder="e.g. 50000"
              value={spendAmount}
              onChange={(e) => setSpendAmount(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-800/80 px-3 py-2 text-sm text-white font-mono placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-amber-500"
            />
          </div>

          {/* Notes */}
          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1.5">
              Settlement Notes (Optional)
            </label>
            <textarea
              data-testid="input-spend-notes"
              id="input-spend-notes"
              rows={2}
              placeholder="e.g. Full tuition settlement for Term 1 from family credit..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-800/80 px-3 py-2 text-xs text-white placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-amber-500"
            />
          </div>

          {/* Double-Entry GL Transparency Banner */}
          <div className="rounded-lg bg-slate-950/80 border border-slate-800 p-2.5 text-[11px] text-slate-400 space-y-1">
            <div className="font-semibold text-slate-300 flex items-center gap-1">
              <CheckCircle2 size={12} className="text-emerald-400" /> Automated Double-Entry GL Posting & Receipt Issuance:
            </div>
            <div className="flex justify-between pl-4 font-mono text-[10px]">
              <span>Debit: 2050 Family Wallet Stored-Value Liability</span>
              <span className="text-amber-400">-{formatCurrency(numSpend)}</span>
            </div>
            <div className="flex justify-between pl-4 font-mono text-[10px]">
              <span>Credit: 1200 Accounts Receivable</span>
              <span className="text-emerald-400">-{formatCurrency(numSpend)}</span>
            </div>
            <div className="text-[10px] text-slate-500 pl-4">
              Channel: WALLET • Issues official FinPaymentReceipt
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
              data-testid="btn-confirm-spend"
              id="btn-confirm-spend"
              disabled={submitting || !selectedInvoiceId || numSpend <= 0 || numSpend > invoiceRemaining}
              className="inline-flex items-center gap-2 rounded-lg px-5 py-2 text-xs font-bold transition shadow-sm bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {submitting ? (
                <>
                  <Loader2 size={14} className="animate-spin" />
                  Settling Invoice...
                </>
              ) : (
                <>
                  <Receipt size={14} />
                  Authorize Settlement ({formatCurrency(numSpend)})
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
