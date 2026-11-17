'use client';

import React, { useState } from 'react';
import { apiFetch } from '@/lib/api-client';
import { X, Building2, AlertCircle, Loader2 } from 'lucide-react';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  schoolId: string;
  method: any;
}

export function SchoolAuthorizationModal({ isOpen, onClose, onSuccess, schoolId, method }: Props) {
  const [authorizationReference, setAuthorizationReference] = useState('');
  const [authorizationDocumentRef, setAuthorizationDocumentRef] = useState('');
  const [governingBodyNotes, setGoverningBodyNotes] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  if (!isOpen || !method) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authorizationReference.trim()) {
      setErrorMessage('Board resolution or institutional authorization reference is required.');
      return;
    }

    setSubmitting(true);
    setErrorMessage(null);

    try {
      await apiFetch<any>(`/api/v1/finance/payment-methods/${method.id}/authorize-school?schoolId=${schoolId}`, {
        method: 'POST',
        body: JSON.stringify({
          authorizationReference: authorizationReference.trim(),
          authorizationDocumentRef: authorizationDocumentRef.trim() || undefined,
          governingBodyNotes: governingBodyNotes.trim() || undefined,
          notes: notes.trim() || undefined,
        }),
      });

      onSuccess();
      onClose();
    } catch (err: any) {
      setErrorMessage(err.message || 'Failed to record institutional school authorization.');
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
          <div className="p-3 bg-blue-50 dark:bg-blue-950/50 rounded-xl text-blue-600 dark:text-blue-400">
            <Building2 className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-xl font-bold text-slate-900 dark:text-white">
              Institutional School Authorization
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Link a governing board resolution authorizing this payment method for SchoolOS liabilities.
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
              Board Resolution Reference <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              required
              placeholder="e.g. BR-2026-NOV-01"
              value={authorizationReference}
              onChange={(e) => setAuthorizationReference(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Resolution Document Ref / Filename (Optional)
            </label>
            <input
              type="text"
              placeholder="e.g. DOC-RESOLUTION-NOV2026.pdf"
              value={authorizationDocumentRef}
              onChange={(e) => setAuthorizationDocumentRef(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Governing Body Meeting Notes
            </label>
            <textarea
              rows={2}
              placeholder="e.g. Approved during Q4 finance committee session for platform fee fallback reserve."
              value={governingBodyNotes}
              onChange={(e) => setGoverningBodyNotes(e.target.value)}
              className="w-full px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs focus:ring-2 focus:ring-blue-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Internal Bursary Notes
            </label>
            <input
              type="text"
              placeholder="e.g. Primary backup corporate instrument."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs focus:ring-2 focus:ring-blue-500 focus:outline-none"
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
              disabled={submitting || !authorizationReference.trim()}
              className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold flex items-center gap-2 shadow-lg shadow-blue-600/20 disabled:opacity-50"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Recording...
                </>
              ) : (
                'Save Institutional Authorization'
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
