'use client';

import React, { useState } from 'react';
import { apiFetch } from '@/lib/api-client';
import { X, ShieldCheck, AlertCircle, Loader2, FileText } from 'lucide-react';
import { MANDATE_TERMS_VERSION, DEFAULT_MANDATE_TERMS } from './RegisterPaymentMethodModal';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  schoolId: string;
  method: any;
}

export function CardholderConsentModal({ isOpen, onClose, onSuccess, schoolId, method }: Props) {
  const [cardholderName, setCardholderName] = useState(method?.cardholderName || '');
  const [cardholderEmail, setCardholderEmail] = useState(method?.cardholderEmail || '');
  const [cardholderPhone, setCardholderPhone] = useState(method?.cardholderPhone || '');
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  if (!isOpen || !method) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!termsAccepted) {
      setErrorMessage('Cardholder must explicitly accept the mandate terms.');
      return;
    }

    setSubmitting(true);
    setErrorMessage(null);

    try {
      await apiFetch<any>(`/api/v1/finance/payment-methods/${method.id}/consent?schoolId=${schoolId}`, {
        method: 'POST',
        body: JSON.stringify({
          cardholderName: cardholderName.trim(),
          cardholderEmail: cardholderEmail.trim() || undefined,
          cardholderPhone: cardholderPhone.trim() || undefined,
          cardholderRole: method.cardholderRole,
          termsAccepted: true,
          termsSnapshot: DEFAULT_MANDATE_TERMS,
          termsVersion: MANDATE_TERMS_VERSION,
          captureMethod: 'DIGITAL_CONSENT_FORM',
          signatureMetadata: { userAgent: navigator.userAgent, timestamp: new Date().toISOString() },
        }),
      });

      onSuccess();
      onClose();
    } catch (err: any) {
      setErrorMessage(err.message || 'Failed to record cardholder consent.');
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
          <div className="p-3 bg-amber-50 dark:bg-amber-950/50 rounded-xl text-amber-600 dark:text-amber-400">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-xl font-bold text-slate-900 dark:text-white">
              Cardholder Mandate Consent
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Card: {method.cardBrand} •••• {method.last4} ({method.ownershipType.replace('_', ' ')})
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
              Cardholder Full Name <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              required
              value={cardholderName}
              onChange={(e) => setCardholderName(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm focus:ring-2 focus:ring-amber-500 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Email
              </label>
              <input
                type="email"
                value={cardholderEmail}
                onChange={(e) => setCardholderEmail(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Phone
              </label>
              <input
                type="tel"
                value={cardholderPhone}
                onChange={(e) => setCardholderPhone(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              />
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2.5">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-600 dark:text-slate-400">
              <span className="flex items-center gap-1.5">
                <FileText className="w-3.5 h-3.5 text-amber-500" />
                Mandate Terms
              </span>
              <span className="font-mono bg-slate-200 dark:bg-slate-700 px-1.5 py-0.5 rounded text-[10px]">
                v{MANDATE_TERMS_VERSION}
              </span>
            </div>
            <div className="max-h-24 overflow-y-auto text-xs text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-900 p-2.5 rounded border border-slate-200 dark:border-slate-800 leading-relaxed">
              {DEFAULT_MANDATE_TERMS}
            </div>
            <label className="flex items-start gap-2.5 cursor-pointer pt-1">
              <input
                type="checkbox"
                required
                checked={termsAccepted}
                onChange={(e) => setTermsAccepted(e.target.checked)}
                className="mt-0.5 w-4 h-4 rounded border-slate-300 text-amber-600 focus:ring-amber-500"
              />
              <span className="text-xs text-slate-700 dark:text-slate-200 font-medium">
                I, {cardholderName || 'the cardholder'}, explicitly consent to tokenizing this card for SchoolOS platform fee settlement.
              </span>
            </label>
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
              disabled={submitting || !termsAccepted}
              className="px-5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-sm font-semibold flex items-center gap-2 shadow-lg shadow-amber-600/20 disabled:opacity-50"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Recording...
                </>
              ) : (
                'Confirm Cardholder Consent'
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
