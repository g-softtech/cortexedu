'use client';

import React, { useState } from 'react';
import { apiFetch } from '@/lib/api-client';
import { formatCurrency } from './finance-types';
import {
  X,
  CreditCard,
  AlertCircle,
  CheckCircle2,
  Receipt,
  Building2,
  Calendar,
  User,
  ArrowRight,
  ShieldCheck,
  Loader2,
} from 'lucide-react';

interface RecordPaymentModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (receipt: any) => void;
  invoice: {
    id: string;
    invoiceNumber: string;
    totalAmount: number | string;
    paidAmount: number | string;
    balanceRemaining: number | string;
    campusId?: string | null;
    student?: {
      id: string;
      firstName: string;
      lastName: string;
      studentNumber?: string;
    } | null;
  } | null;
  schoolId: string;
}

export function RecordPaymentModal({
  isOpen,
  onClose,
  onSuccess,
  invoice,
  schoolId,
}: RecordPaymentModalProps) {
  const [channel, setChannel] = useState<'BANK_TRANSFER' | 'CASH' | 'POS' | 'CHEQUE'>('BANK_TRANSFER');
  const [amount, setAmount] = useState<string>(() => (invoice ? String(invoice.balanceRemaining) : ''));
  const [reference, setReference] = useState<string>('');
  const [payerName, setPayerName] = useState<string>(() =>
    invoice?.student ? `${invoice.student.firstName} ${invoice.student.lastName}` : ''
  );
  const [payerRelationship, setPayerRelationship] = useState<string>('PARENT');
  const [payerPhone, setPayerPhone] = useState<string>('');
  const [payerEmail, setPayerEmail] = useState<string>('');
  const [paymentDate, setPaymentDate] = useState<string>(() => new Date().toISOString().split('T')[0]);
  const [notes, setNotes] = useState<string>('');
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Update amount & payer when invoice changes
  React.useEffect(() => {
    if (invoice) {
      setAmount(String(invoice.balanceRemaining));
      if (invoice.student) {
        setPayerName(`${invoice.student.firstName} ${invoice.student.lastName}`);
      }
      setReference(channel !== 'CASH' ? `GTB/TXN/${Math.floor(100000 + Math.random() * 900000)}` : '');
      setErrorMessage(null);
    }
  }, [invoice, isOpen]);

  if (!isOpen || !invoice) return null;

  const numAmount = parseFloat(amount) || 0;
  const balanceNum = Number(invoice.balanceRemaining || 0);
  const isOverpayment = numAmount > balanceNum;
  const overpaymentAmount = isOverpayment ? numAmount - balanceNum : 0;
  const allocatedAmount = Math.min(numAmount, balanceNum);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (numAmount <= 0) {
      setErrorMessage('Payment amount must be greater than zero.');
      return;
    }

    if (!payerName.trim()) {
      setErrorMessage('Payer name is required.');
      return;
    }

    if (channel !== 'CASH' && !reference.trim()) {
      setErrorMessage(`Transaction reference is required for ${channel} payments.`);
      return;
    }

    if (!invoice.student?.id) {
      setErrorMessage('Invoice student reference is missing.');
      return;
    }

    setSubmitting(true);
    try {
      // 1. Record the Payment Header
      const pmtRes: any = await apiFetch('/api/v1/finance/payments', {
        method: 'POST',
        body: JSON.stringify({
          schoolId,
          campusId: invoice.campusId || undefined,
          studentId: invoice.student.id,
          channel,
          amount: numAmount,
          transactionReference: reference.trim() || undefined,
          payerName: payerName.trim(),
          payerPhone: payerPhone.trim() || undefined,
          payerEmail: payerEmail.trim() || undefined,
          payerRelationship: payerRelationship || undefined,
          paymentDate: paymentDate || undefined,
          notes: notes.trim() || undefined,
        }),
      });

      const payment = pmtRes?.data || pmtRes;
      if (!payment?.id) {
        throw new Error(pmtRes?.message || 'Failed to record payment');
      }

      // 2. If non-cash, confirm payment settlement
      if (channel !== 'CASH') {
        await apiFetch(`/api/v1/finance/payments/${payment.id}/confirm`, {
          method: 'POST',
          body: JSON.stringify({
            verificationMethod: 'CASHIER_VERIFIED',
            notes: 'Verified at Cashier Desk',
          }),
        });
      }

      // 3. Allocate to Invoice
      await apiFetch(`/api/v1/finance/payments/${payment.id}/allocate`, {
        method: 'POST',
        body: JSON.stringify({
          allocations: [
            {
              invoiceId: invoice.id,
              amount: allocatedAmount,
            },
          ],
          notes: `Direct Cashier Allocation to ${invoice.invoiceNumber}`,
        }),
      });

      // 4. Issue Official Branded Payment Receipt
      const rcptRes: any = await apiFetch(`/api/v1/finance/payments/${payment.id}/receipt`, {
        method: 'POST',
        body: JSON.stringify({}),
      });

      const receipt = rcptRes?.data || rcptRes;

      // Close modal and surface the official receipt
      onSuccess(receipt);
      onClose();
    } catch (err: any) {
      console.error('Payment execution failed', err);
      setErrorMessage(err?.message || 'Failed to process cashier payment.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      data-testid="modal-record-payment"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 overflow-y-auto"
    >
      <div className="relative w-full max-w-xl rounded-2xl border border-border bg-slate-900 p-6 shadow-2xl text-slate-100 animate-in fade-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="flex items-center justify-between pb-4 border-b border-border/50">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
              <CreditCard size={20} />
            </div>
            <div>
              <h2 className="text-base font-bold text-white">Record Invoice Payment</h2>
              <p className="text-xs text-muted-foreground">
                Direct cashier desk settlement with double-entry General Ledger posting
              </p>
            </div>
          </div>
          <button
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

        {/* Invoice Summary Card */}
        <div className="mt-4 rounded-xl border border-slate-800 bg-slate-950/70 p-3.5 space-y-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="font-mono font-bold text-sm text-white">{invoice.invoiceNumber}</span>
              <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                Active Obligation
              </span>
            </div>
            <div className="text-xs text-muted-foreground">
              Student: <span className="text-white font-medium">{invoice.student?.firstName} {invoice.student?.lastName}</span>
            </div>
          </div>
          <div className="flex items-center justify-between pt-1 border-t border-slate-800/60 text-xs">
            <div>
              <span className="text-muted-foreground">Total Billed: </span>
              <span className="font-medium text-slate-200">{formatCurrency(invoice.totalAmount)}</span>
            </div>
            <div>
              <span className="text-muted-foreground">Paid to Date: </span>
              <span className="font-medium text-slate-200">{formatCurrency(invoice.paidAmount)}</span>
            </div>
            <div>
              <span className="text-muted-foreground">Current Balance: </span>
              <span className="font-bold text-amber-400">{formatCurrency(invoice.balanceRemaining)}</span>
            </div>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Payment Channel */}
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Payment Channel *
              </label>
              <select
                value={channel}
                onChange={(e) => {
                  const ch = e.target.value as any;
                  setChannel(ch);
                  if (ch !== 'CASH' && !reference) {
                    setReference(`GTB/TXN/${Math.floor(100000 + Math.random() * 900000)}`);
                  }
                }}
                className="w-full rounded-lg border border-slate-700 bg-slate-800/80 px-3 py-2 text-xs text-white focus:outline-none focus:ring-1 focus:ring-emerald-500"
              >
                <option value="BANK_TRANSFER">Bank Transfer</option>
                <option value="CASH">Cashier Desk Till (Cash)</option>
                <option value="POS">Point of Sale (POS Terminal)</option>
                <option value="CHEQUE">Bank Draft / Cheque</option>
              </select>
            </div>

            {/* Payment Amount */}
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-semibold text-slate-300">
                  Payment Amount (NGN) *
                </label>
                {balanceNum > 0 && (
                  <button
                    type="button"
                    onClick={() => setAmount(String(balanceNum))}
                    className="text-[10px] text-emerald-400 hover:underline"
                  >
                    Exact Balance
                  </button>
                )}
              </div>
              <div className="relative">
                <span className="absolute left-3 top-2 text-xs font-bold text-muted-foreground">₦</span>
                <input
                  type="number"
                  step="0.01"
                  min="1"
                  required
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="0.00"
                  className="w-full rounded-lg border border-slate-700 bg-slate-800/80 pl-8 pr-3 py-2 text-xs text-white font-mono font-bold focus:outline-none focus:ring-1 focus:ring-emerald-500"
                />
              </div>
            </div>
          </div>

          {/* Reference & Date */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Transaction Reference {channel !== 'CASH' ? '*' : '(Optional)'}
              </label>
              <input
                type="text"
                required={channel !== 'CASH'}
                value={reference}
                onChange={(e) => setReference(e.target.value)}
                placeholder={channel === 'CASH' ? 'Cashier Till Slip Ref' : 'e.g. GTB/TXN/100234'}
                className="w-full rounded-lg border border-slate-700 bg-slate-800/80 px-3 py-2 text-xs text-white font-mono placeholder:text-slate-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Payment Date *
              </label>
              <input
                type="date"
                required
                value={paymentDate}
                onChange={(e) => setPaymentDate(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-800/80 px-3 py-2 text-xs text-white focus:outline-none focus:ring-1 focus:ring-emerald-500"
              />
            </div>
          </div>

          {/* Payer Details */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Payer Name *
              </label>
              <input
                type="text"
                required
                value={payerName}
                onChange={(e) => setPayerName(e.target.value)}
                placeholder="Parent or Depositor Full Name"
                className="w-full rounded-lg border border-slate-700 bg-slate-800/80 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Relationship
              </label>
              <select
                value={payerRelationship}
                onChange={(e) => setPayerRelationship(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-800/80 px-3 py-2 text-xs text-white focus:outline-none focus:ring-1 focus:ring-emerald-500"
              >
                <option value="PARENT">Parent</option>
                <option value="FATHER">Father</option>
                <option value="MOTHER">Mother</option>
                <option value="GUARDIAN">Guardian</option>
                <option value="STUDENT">Student</option>
                <option value="SPONSOR">Sponsor</option>
                <option value="OTHER">Other</option>
              </select>
            </div>
          </div>

          {/* Overpayment Warning & Accounting Preview */}
          {isOverpayment ? (
            <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs space-y-1.5">
              <div className="flex items-center gap-1.5 font-bold text-amber-400">
                <AlertCircle size={14} />
                <span>Overpayment Detected ({formatCurrency(overpaymentAmount)})</span>
              </div>
              <p className="text-[11px] text-slate-300">
                The payment amount of <strong>{formatCurrency(numAmount)}</strong> exceeds the invoice balance of{' '}
                <strong>{formatCurrency(balanceNum)}</strong>.
              </p>
              <div className="pt-1.5 border-t border-amber-500/20 text-[10px] space-y-0.5 font-mono">
                <div className="flex justify-between text-slate-300">
                  <span>Dr 1010 School Operating Bank:</span>
                  <span className="font-bold text-white">+{formatCurrency(numAmount)}</span>
                </div>
                <div className="flex justify-between text-emerald-400">
                  <span>Cr 1200 Accounts Receivable (Invoice Settle):</span>
                  <span>-{formatCurrency(allocatedAmount)}</span>
                </div>
                <div className="flex justify-between text-amber-400 font-bold">
                  <span>Cr 2020 Unapplied Payments Clearing (Held):</span>
                  <span>+{formatCurrency(overpaymentAmount)}</span>
                </div>
              </div>
            </div>
          ) : (
            <div className="rounded-lg bg-slate-950/80 border border-slate-800 p-2.5 text-[11px] text-slate-400 space-y-1">
              <div className="font-semibold text-slate-300 flex items-center gap-1">
                <CheckCircle2 size={12} className="text-emerald-400" /> Automated Double-Entry General Ledger Posting:
              </div>
              <div className="flex justify-between pl-4 font-mono text-[10px]">
                <span>Dr {channel === 'CASH' ? '1020 Cashier Till' : '1010 School Operating Bank'}</span>
                <span className="text-white font-bold">+{formatCurrency(numAmount)}</span>
              </div>
              <div className="flex justify-between pl-4 font-mono text-[10px]">
                <span>Cr 1200 Accounts Receivable</span>
                <span className="text-emerald-400 font-bold">-{formatCurrency(allocatedAmount)}</span>
              </div>
            </div>
          )}

          {/* Action Buttons */}
          <div className="flex items-center justify-end gap-3 pt-3 border-t border-border/50">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="rounded-lg px-4 py-2 text-xs font-semibold text-slate-300 hover:bg-slate-800 transition"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || numAmount <= 0}
              className="inline-flex items-center gap-2 rounded-lg px-5 py-2 text-xs font-bold transition shadow-sm bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              {submitting ? (
                <>
                  <Loader2 size={14} className="animate-spin" />
                  Processing Payment...
                </>
              ) : (
                <>
                  <Receipt size={14} />
                  Record Payment & Issue Receipt ({formatCurrency(numAmount)})
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

