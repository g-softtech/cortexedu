'use client';

import React, { useState } from 'react';
import { apiFetch } from '@/lib/api-client';
import {
  X,
  CreditCard,
  Building2,
  UserCheck,
  ShieldCheck,
  AlertCircle,
  Loader2,
  FileText,
  Info,
} from 'lucide-react';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  schoolId: string;
}

export const MANDATE_TERMS_VERSION = '2026.1';
export const DEFAULT_MANDATE_TERMS =
  "I hereby authorize Springfield Academy and SchoolOS to register this payment instrument for the sole and express purpose of settling the school's platform-fee liabilities. I acknowledge that this mandate does NOT settle or deduct parent tuition fees and does not initiate immediate debit. Live collection is strictly subject to the 14-day grace period policy, prior notification to the school, valid institutional authorization, and applicable Central Bank of Nigeria regulations.";

export function RegisterPaymentMethodModal({ isOpen, onClose, onSuccess, schoolId }: Props) {
  const [ownershipType, setOwnershipType] = useState<'SCHOOL_OWNED' | 'PROPRIETOR_PERSONAL' | 'DIRECTOR_PERSONAL'>('SCHOOL_OWNED');
  const [provider, setProvider] = useState<'PAYSTACK' | 'MONNIFY'>('PAYSTACK');
  const [cardholderName, setCardholderName] = useState('');
  const [cardholderEmail, setCardholderEmail] = useState('');
  const [cardholderPhone, setCardholderPhone] = useState('');
  const [cardholderRole, setCardholderRole] = useState('SCHOOL_ENTITY');
  const [tokenInput, setTokenInput] = useState('');
  const [cardBrand, setCardBrand] = useState('MASTERCARD');
  const [last4, setLast4] = useState('4242');
  const [expiryMonth, setExpiryMonth] = useState(12);
  const [expiryYear, setExpiryYear] = useState(2028);

  const [termsAccepted, setTermsAccepted] = useState(false);
  const [schoolAuthRef, setSchoolAuthRef] = useState('');
  const [schoolAuthDocRef, setSchoolAuthDocRef] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleOwnershipChange = (type: 'SCHOOL_OWNED' | 'PROPRIETOR_PERSONAL' | 'DIRECTOR_PERSONAL') => {
    setOwnershipType(type);
    if (type === 'SCHOOL_OWNED') {
      setCardholderRole('SCHOOL_ENTITY');
    } else if (type === 'PROPRIETOR_PERSONAL') {
      setCardholderRole('PROPRIETOR');
    } else {
      setCardholderRole('DIRECTOR');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (!cardholderName.trim()) {
      setErrorMessage('Cardholder name is required.');
      return;
    }

    if (!termsAccepted) {
      setErrorMessage('You must review and agree to the mandate terms to register this payment method.');
      return;
    }

    const tokenToSubmit = tokenInput.trim() || (provider === 'PAYSTACK' ? `AUTH_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}` : `MNF_CARD_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`);

    setSubmitting(true);

    try {
      await apiFetch<any>(`/api/v1/finance/payment-methods?schoolId=${schoolId}`, {
        method: 'POST',
        body: JSON.stringify({
          provider,
          ownershipType,
          token: tokenToSubmit,
          cardholderName: cardholderName.trim(),
          cardholderEmail: cardholderEmail.trim() || undefined,
          cardholderPhone: cardholderPhone.trim() || undefined,
          cardholderRole,
          cardBrand,
          last4,
          expiryMonth: Number(expiryMonth),
          expiryYear: Number(expiryYear),
          termsVersion: MANDATE_TERMS_VERSION,
          termsSnapshot: DEFAULT_MANDATE_TERMS,
          termsAccepted: true,
          schoolAuthorizationReference: schoolAuthRef.trim() || undefined,
          schoolAuthorizationDocumentRef: schoolAuthDocRef.trim() || undefined,
        }),
      });

      onSuccess();
      onClose();
    } catch (err: any) {
      setErrorMessage(err.message || 'Failed to register payment method.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in overflow-y-auto">
      <div className="relative w-full max-w-2xl bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 p-6 md:p-8 my-8 max-h-[90vh] overflow-y-auto">
        <button
          onClick={onClose}
          className="absolute top-5 right-5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition-colors"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-3 mb-6">
          <div className="p-3 bg-indigo-50 dark:bg-indigo-950/50 rounded-xl text-indigo-600 dark:text-indigo-400">
            <CreditCard className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-xl font-bold text-slate-900 dark:text-white">
              Register Payment Method
            </h2>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Tokenize a payment instrument for SchoolOS platform-fee fallback settlement.
            </p>
          </div>
        </div>

        {/* Informational banner */}
        <div className="mb-6 p-4 rounded-xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900 flex gap-3 text-sm text-blue-800 dark:text-blue-300">
          <Info className="w-5 h-5 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold mb-0.5">Zero Immediate Charge Notice</p>
            <p className="text-xs leading-relaxed">
              Registration does not charge your card today. Cards are tokenized via licensed gateways and remain strictly charge-ineligible until explicit institutional authorization and provider verification are completed.
            </p>
          </div>
        </div>

        {errorMessage && (
          <div className="mb-6 p-4 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-sm text-rose-700 dark:text-rose-400 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-6">
          {/* Ownership Selection */}
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">
              Ownership Category
            </label>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {[
                { id: 'SCHOOL_OWNED', label: 'School-Owned', desc: 'Corporate/institutional card', icon: Building2 },
                { id: 'PROPRIETOR_PERSONAL', label: 'Proprietor Personal', desc: 'School owner card', icon: UserCheck },
                { id: 'DIRECTOR_PERSONAL', label: 'Director Personal', desc: 'Governing board member', icon: ShieldCheck },
              ].map((item) => {
                const Icon = item.icon;
                const isSelected = ownershipType === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleOwnershipChange(item.id as any)}
                    className={`p-3.5 rounded-xl border text-left flex flex-col gap-1 transition-all ${
                      isSelected
                        ? 'border-indigo-600 bg-indigo-50/50 dark:bg-indigo-950/30 text-indigo-900 dark:text-indigo-200 ring-2 ring-indigo-500/20'
                        : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    <div className="flex items-center gap-2 font-semibold text-sm">
                      <Icon className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                      {item.label}
                    </div>
                    <span className="text-xs text-slate-500 dark:text-slate-400">{item.desc}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Provider Selection */}
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">
              Tokenization Gateway Provider
            </label>
            <div className="grid grid-cols-2 gap-3">
              {[
                { id: 'PAYSTACK', name: 'Paystack', note: 'Visa, Mastercard, Verve' },
                { id: 'MONNIFY', name: 'Monnify', note: 'Verve & Local Debit Cards' },
              ].map((prov) => (
                <button
                  key={prov.id}
                  type="button"
                  onClick={() => setProvider(prov.id as any)}
                  className={`p-3.5 rounded-xl border text-left transition-all ${
                    provider === prov.id
                      ? 'border-indigo-600 bg-indigo-50/50 dark:bg-indigo-950/30 text-indigo-900 dark:text-indigo-200 ring-2 ring-indigo-500/20'
                      : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  <p className="font-semibold text-sm">{prov.name}</p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">{prov.note}</p>
                </button>
              ))}
            </div>
          </div>

          {/* Cardholder Identity */}
          <div className="space-y-4 pt-2">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white border-b border-slate-100 dark:border-slate-800 pb-2">
              Cardholder & Contact Details
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Cardholder Full Name <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  placeholder={ownershipType === 'SCHOOL_OWNED' ? 'Springfield Academy Main Account' : 'e.g. Seymour Skinner'}
                  value={cardholderName}
                  onChange={(e) => setCardholderName(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Cardholder Role
                </label>
                <input
                  type="text"
                  value={cardholderRole}
                  onChange={(e) => setCardholderRole(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Billing Email
                </label>
                <input
                  type="email"
                  placeholder="finance@school.edu"
                  value={cardholderEmail}
                  onChange={(e) => setCardholderEmail(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Phone Number
                </label>
                <input
                  type="tel"
                  placeholder="+234 800 000 0000"
                  value={cardholderPhone}
                  onChange={(e) => setCardholderPhone(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                />
              </div>
            </div>
          </div>

          {/* Card Presentation Metadata */}
          <div className="space-y-4 pt-2">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white border-b border-slate-100 dark:border-slate-800 pb-2">
              Card Summary (Pre-Tokenized Authorization)
            </h3>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Brand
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
                  Last 4 Digits
                </label>
                <input
                  type="text"
                  maxLength={4}
                  value={last4}
                  onChange={(e) => setLast4(e.target.value.replace(/\D/g, ''))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-center font-mono"
                />
              </div>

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
                Provider Token / Authorization Code (Optional test override)
              </label>
              <input
                type="text"
                placeholder={provider === 'PAYSTACK' ? 'e.g. AUTH_86g9c01729' : 'e.g. MNF_CARD_tok_99182a'}
                value={tokenInput}
                onChange={(e) => setTokenInput(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-mono"
              />
            </div>
          </div>

          {/* Institutional School Authorization (Optional during registration) */}
          <div className="space-y-4 pt-2">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white border-b border-slate-100 dark:border-slate-800 pb-2 flex items-center justify-between">
              <span>Institutional School Authorization</span>
              <span className="text-xs font-normal text-slate-500">Can be provided now or later</span>
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Board Resolution / Executive Ref
                </label>
                <input
                  type="text"
                  placeholder="e.g. BR-2026-NOV-01"
                  value={schoolAuthRef}
                  onChange={(e) => setSchoolAuthRef(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Document Reference ID / URL
                </label>
                <input
                  type="text"
                  placeholder="e.g. DOC-RESOLUTION-01.pdf"
                  value={schoolAuthDocRef}
                  onChange={(e) => setSchoolAuthDocRef(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                />
              </div>
            </div>
          </div>

          {/* Mandate Presentation & Consent Checkbox */}
          <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-3">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-600 dark:text-slate-400">
              <span className="flex items-center gap-1.5">
                <FileText className="w-3.5 h-3.5 text-indigo-500" />
                Electronic Mandate Agreement
              </span>
              <span className="font-mono bg-slate-200 dark:bg-slate-700 px-2 py-0.5 rounded text-[11px]">
                Version {MANDATE_TERMS_VERSION}
              </span>
            </div>
            <div className="max-h-24 overflow-y-auto text-xs text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-900 p-3 rounded-lg border border-slate-200 dark:border-slate-800 leading-relaxed">
              {DEFAULT_MANDATE_TERMS}
            </div>
            <label className="flex items-start gap-3 cursor-pointer pt-1">
              <input
                type="checkbox"
                required
                checked={termsAccepted}
                onChange={(e) => setTermsAccepted(e.target.checked)}
                className="mt-1 w-4 h-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
              <span className="text-xs text-slate-700 dark:text-slate-200 font-medium">
                I confirm that I have verified the cardholder identity and explicitly accept this electronic mandate for SchoolOS platform fee settlement.
              </span>
            </label>
          </div>

          {/* Action buttons */}
          <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="px-5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 text-sm font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || !termsAccepted}
              className="px-6 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold flex items-center gap-2 shadow-lg shadow-indigo-600/20 disabled:opacity-50 transition-all"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Registering...
                </>
              ) : (
                'Register Payment Method'
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
