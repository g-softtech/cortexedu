'use client';

import React, { useState } from 'react';
import { apiFetch } from '@/lib/api-client';
import { X, RefreshCw, AlertCircle, Loader2 } from 'lucide-react';
import { MANDATE_TERMS_VERSION, DEFAULT_MANDATE_TERMS } from './RegisterPaymentMethodModal';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  schoolId: string;
  method: any;
}

export function ReplacePaymentMethodModal({ isOpen, onClose, onSuccess, schoolId, method }: Props) {
  const [provider, setProvider] = useState<'PAYSTACK' | 'MONNIFY'>(method?.provider || 'PAYSTACK');
  const [cardBrand, setCardBrand] = useState('VISA');
  const [last4, setLast4] = useState('8899');
  const [expiryMonth, setExpiryMonth] = useState(12);
  const [expiryYear, setExpiryYear] = useState(2029);
  const [tokenInput, setTokenInput] = useState('');
  const [replacementReason, setReplacementReason] = useState('Replaced expired/upgraded physical debit card');
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  if (!isOpen || !method) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setErrorMessage(null);

    const tokenToSubmit = tokenInput.trim() || `${provider === 'PAYSTACK' ? 'AUTH' : 'MNF_CARD'}_repl_${Date.now().toString(36)}`;

    try {
      await apiFetch<any>(`/api/v1/finance/payment-methods/${method.id}/replace?schoolId=${schoolId}`, {
        method: 'POST',
        body: JSON.stringify({
          replacementReason: replacementReason.trim(),
          newMethod: {
            provider,
            ownershipType: method.ownershipType,
            token: tokenToSubmit,
            cardholderName: method.cardholderName,
            cardholderEmail: method.cardholderEmail,
            cardholderPhone: method.cardholderPhone,
            cardholderRole: method.cardholderRole,
            cardBrand,
            last4,
            expiryMonth: Number(expiryMonth),
            expiryYear: Number(expiryYear),
            termsVersion: MANDATE_TERMS_VERSION,
            termsSnapshot: DEFAULT_MANDATE_TERMS,
            termsAccepted: true,
            schoolAuthorizationReference: method.mandate?.schoolAuthorizationReference || 'BR-REPLACEMENT-AUTO',
          },
        }),
      });

      onSuccess();
      onClose();
    } catch (err: any) {
      setErrorMessage(err.message || 'Failed to replace payment method.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in overflow-y-auto">
      <div className="relative w-full max-w-lg bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 p-6 md:p-8">
        <button
          onClick={onClose}
          className="absolute top-5 right-5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-3 mb-6">
          <div className="p-3 bg-indigo-50 dark:bg-indigo-950/50 rounded-xl text-indigo-600 dark:text-indigo-400">
            <RefreshCw className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-xl font-bold text-slate-900 dark:text-white">
              Replace Payment Method
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Replacing {method.cardBrand} •••• {method.last4} atomically revokes the old instrument and issues a new one.
            </p>
          </div>
        </div>

        {errorMessage && (
          <div className="mb-4 p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-xs text-rose-700 dark:text-rose-400 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Replacement Reason <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              required
              value={replacementReason}
              onChange={(e) => setReplacementReason(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm focus:ring-2 focus:ring-indigo-500 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                New Card Brand
              </label>
              <select
                value={cardBrand}
                onChange={(e) => setCardBrand(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              >
                <option value="MASTERCARD">Mastercard</option>
                <option value="VISA">Visa</option>
                <option value="VERVE">Verve</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                New Last 4 Digits
              </label>
              <input
                type="text"
                maxLength={4}
                value={last4}
                onChange={(e) => setLast4(e.target.value.replace(/\D/g, ''))}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-center font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Exp Month
              </label>
              <input
                type="number"
                min={1}
                max={12}
                value={expiryMonth}
                onChange={(e) => setExpiryMonth(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-center"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Exp Year
              </label>
              <input
                type="number"
                min={2024}
                max={2040}
                value={expiryYear}
                onChange={(e) => setExpiryYear(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-center"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              New Provider Token (Optional override)
            </label>
            <input
              type="text"
              placeholder="e.g. AUTH_new_token_7788"
              value={tokenInput}
              onChange={(e) => setTokenInput(e.target.value)}
              className="w-full px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-mono"
            />
          </div>

          <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 text-sm font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold flex items-center gap-2 shadow-lg shadow-indigo-600/20 disabled:opacity-50"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Replacing...
                </>
              ) : (
                'Confirm Card Replacement'
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
