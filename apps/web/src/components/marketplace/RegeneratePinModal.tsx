'use client';

import React, { useState } from 'react';
import { X, RefreshCw, KeyRound, Copy, Check, AlertCircle } from 'lucide-react';
import { apiFetch } from '@/lib/api-client';

interface RegeneratePinModalProps {
  schoolId: string;
  orderId: string;
  orderNumber: string;
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

export function RegeneratePinModal({
  schoolId,
  orderId,
  orderNumber,
  isOpen,
  onClose,
  onSuccess,
}: RegeneratePinModalProps) {
  const [newPin, setNewPin] = useState<string | null>(null);
  const [remainingAttempts, setRemainingAttempts] = useState<number | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  if (!isOpen) return null;

  const handleRegenerate = async () => {
    setIsSubmitting(true);
    setError(null);

    try {
      const res = await apiFetch(`api/v1/marketplace/guardian/orders/${orderId}/regenerate-pin?schoolId=${schoolId}`, {
        method: 'POST',
      });

      if (!res.success) {
        throw new Error(res.message || 'Failed to regenerate PIN');
      }

      setNewPin(res.data.collectionPin || res.data.newPin);
      setRemainingAttempts(res.data.remainingRegenerationsToday);
      onSuccess();
    } catch (err: any) {
      setError(err.message || 'Failed to regenerate PIN');
    } finally {
      setIsSubmitting(false);
    }
  };

  const copyPin = () => {
    if (newPin) {
      navigator.clipboard.writeText(newPin);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
      <div className="relative w-full max-w-md rounded-2xl bg-slate-900 border border-slate-800 p-6 shadow-2xl text-slate-100">
        <button
          onClick={onClose}
          className="absolute top-4 right-4 p-2 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition"
        >
          <X size={20} />
        </button>

        <h3 className="text-xl font-bold mb-1 flex items-center gap-2">
          <KeyRound className="text-amber-400" size={22} />
          <span>Regenerate Collection PIN</span>
        </h3>
        <p className="text-sm text-slate-400 mb-4">
          Order: <span className="font-mono text-white">{orderNumber}</span>
        </p>

        {error && (
          <div className="mb-4 p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-400 text-sm flex items-center gap-2">
            <AlertCircle size={16} />
            <span>{error}</span>
          </div>
        )}

        {newPin ? (
          <div className="space-y-4">
            <div className="p-5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-center space-y-3">
              <span className="text-xs uppercase tracking-wider text-amber-400 font-semibold block">
                Your New 6-Digit Collection PIN
              </span>
              <div className="flex items-center justify-center gap-3">
                <span id="newly-regenerated-pin" className="font-mono text-4xl font-extrabold tracking-widest text-white">
                  {newPin}
                </span>
                <button
                  type="button"
                  onClick={copyPin}
                  className="p-2 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-400 transition"
                  title="Copy PIN"
                >
                  {copied ? <Check size={20} className="text-emerald-400" /> : <Copy size={20} />}
                </button>
              </div>
              <p className="text-xs text-amber-300">
                ⚠️ Save this PIN now! It will not be shown again.
              </p>
            </div>

            {remainingAttempts !== null && (
              <p className="text-xs text-center text-slate-400">
                Remaining regenerations today: <span className="font-bold text-white">{remainingAttempts}</span>
              </p>
            )}

            <button
              onClick={onClose}
              className="w-full py-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white font-medium text-sm transition"
            >
              Done
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            <p className="text-sm text-slate-300 leading-relaxed">
              If you misplaced your collection PIN, you can generate a new one. The previous PIN will be permanently invalidated.
            </p>
            <div className="p-3 rounded-lg bg-slate-800/60 border border-slate-700/60 text-xs text-slate-400">
              For security, PIN regenerations are rate-limited to 3 per day. Exceeding this limit will lock PIN generation for 30 minutes.
            </div>

            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-sm font-medium transition"
              >
                Cancel
              </button>
              <button
                type="button"
                id="confirm-regenerate-pin-btn"
                onClick={handleRegenerate}
                disabled={isSubmitting}
                className="flex items-center gap-2 px-5 py-2 rounded-lg bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-sm transition disabled:opacity-50"
              >
                <RefreshCw size={16} className={isSubmitting ? 'animate-spin' : ''} />
                <span>{isSubmitting ? 'Regenerating...' : 'Generate New PIN'}</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
