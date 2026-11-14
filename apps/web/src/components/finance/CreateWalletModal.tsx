'use client';

import React, { useState, useEffect } from 'react';
import { apiFetch } from '@/lib/api-client';
import { X, Search, Wallet, AlertCircle, CheckCircle2, Users, Loader2 } from 'lucide-react';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  schoolId: string;
}

export function CreateWalletModal({ isOpen, onClose, onSuccess, schoolId }: Props) {
  const [guardians, setGuardians] = useState<any[]>([]);
  const [loading, setLoading] = useState<boolean>(false);
  const [search, setSearch] = useState<string>('');
  const [selectedGuardian, setSelectedGuardian] = useState<any | null>(null);
  const [notes, setNotes] = useState<string>('');
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen || !schoolId) return;
    setLoading(true);
    setErrorMessage(null);
    setSelectedGuardian(null);

    const timer = setTimeout(() => {
      const query = search.trim() ? `&search=${encodeURIComponent(search.trim())}` : '';
      apiFetch<any>(`/api/v1/finance/wallets/guardians/eligible?schoolId=${schoolId}${query}`)
        .then((res: any) => {
          const list = res?.data || res || [];
          setGuardians(Array.isArray(list) ? list : []);
        })
        .catch((err: any) => {
          setErrorMessage(err.message || 'Failed to load eligible guardians');
        })
        .finally(() => {
          setLoading(false);
        });
    }, 300);

    return () => clearTimeout(timer);
  }, [isOpen, schoolId, search]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedGuardian) {
      setErrorMessage('Please select a guardian to create a family wallet');
      return;
    }

    setSubmitting(true);
    setErrorMessage(null);

    try {
      await apiFetch<any>('/api/v1/finance/wallets', {
        method: 'POST',
        body: JSON.stringify({
          schoolId,
          guardianId: selectedGuardian.id,
          notes: notes.trim() || undefined,
        }),
      });

      onSuccess();
      onClose();
    } catch (err: any) {
      setErrorMessage(err.message || 'Failed to create family wallet');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      data-testid="modal-create-wallet"
      id="modal-create-wallet"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 overflow-y-auto"
    >
      <div className="relative w-full max-w-xl rounded-2xl border border-border bg-slate-900 p-6 shadow-2xl text-slate-100">
        {/* Header */}
        <div className="flex items-center justify-between pb-4 border-b border-border/50">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/10 text-amber-500 border border-amber-500/20">
              <Wallet size={18} />
            </div>
            <div>
              <h2 className="text-base font-bold text-white">Open New Family Wallet</h2>
              <p className="text-xs text-muted-foreground">
                Establish an authorized stored-value account for a family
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

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          {/* Guardian Search */}
          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1.5">
              Select Family / Guardian
            </label>
            <div className="relative">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
              <input
                data-testid="input-search-guardian"
                id="input-search-guardian"
                type="text"
                placeholder="Search guardian name, phone, email, or ward..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-800/80 pl-9 pr-3 py-2 text-xs text-white placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-amber-500"
              />
            </div>
          </div>

          {/* Guardians Results List */}
          <div className="max-h-48 overflow-y-auto space-y-1.5 rounded-lg border border-slate-800 bg-slate-950/50 p-2">
            {loading ? (
              <div className="flex items-center justify-center py-6 text-xs text-muted-foreground gap-2">
                <Loader2 size={16} className="animate-spin text-amber-500" />
                Loading guardians...
              </div>
            ) : guardians.length === 0 ? (
              <div className="py-6 text-center text-xs text-muted-foreground">
                No matching guardians found for this school
              </div>
            ) : (
              guardians.map((g) => {
                const isSelected = selectedGuardian?.id === g.id;
                const hasWallet = g.hasWallet;

                return (
                  <div
                    key={g.id}
                    data-testid={`guardian-option-${g.id}`}
                    onClick={() => {
                      if (!hasWallet) {
                        setSelectedGuardian(g);
                        setErrorMessage(null);
                      }
                    }}
                    className={`flex items-center justify-between p-2.5 rounded-lg border transition-all text-xs cursor-pointer ${
                      hasWallet
                        ? 'opacity-50 cursor-not-allowed border-slate-800 bg-slate-900/50'
                        : isSelected
                        ? 'border-amber-500 bg-amber-500/10'
                        : 'border-slate-800 hover:border-slate-700 bg-slate-900/80 hover:bg-slate-800/50'
                    }`}
                  >
                    <div>
                      <div className="font-bold text-white flex items-center gap-2">
                        {g.fullName}
                        {hasWallet && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-400 border border-slate-700">
                            Already has {g.walletNumber}
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-400 mt-0.5">
                        {g.phone || g.email || 'No contact provided'}
                      </div>
                      {/* Wards pills */}
                      <div className="flex flex-wrap gap-1 mt-1.5">
                        {g.wards?.map((w: any) => (
                          <span
                            key={w.id}
                            className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] bg-slate-800 text-slate-300"
                          >
                            <Users size={10} className="text-amber-500" />
                            {w.fullName} ({w.studentNumber})
                          </span>
                        ))}
                      </div>
                    </div>
                    {isSelected && !hasWallet && (
                      <CheckCircle2 size={16} className="text-amber-500 shrink-0 ml-2" />
                    )}
                  </div>
                );
              })
            )}
          </div>

          {/* Selected Guardian Summary */}
          {selectedGuardian && (
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 text-xs space-y-1">
              <div className="font-semibold text-amber-400 flex items-center gap-1.5">
                <CheckCircle2 size={14} /> Selected Family: {selectedGuardian.fullName}
              </div>
              <div className="text-slate-300 text-[11px]">
                {selectedGuardian.wards?.length || 0} eligible ward(s) will be linked to this family wallet for fee settlements.
              </div>
            </div>
          )}

          {/* Notes */}
          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1.5">
              Opening Notes / Remarks (Optional)
            </label>
            <textarea
              data-testid="input-wallet-notes"
              id="input-wallet-notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. Authorized by Principal / Bursar for multi-child family tuition deposit..."
              className="w-full rounded-lg border border-slate-700 bg-slate-800/80 px-3 py-2 text-xs text-white placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-amber-500"
            />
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
              data-testid="btn-confirm-create-wallet"
              id="btn-confirm-create-wallet"
              disabled={submitting || !selectedGuardian}
              className="inline-flex items-center gap-2 rounded-lg px-5 py-2 text-xs font-bold transition shadow-sm disabled:opacity-50 disabled:cursor-not-allowed"
              style={{
                backgroundColor: '#D2AD36',
                color: '#0A192E',
              }}
            >
              {submitting ? (
                <>
                  <Loader2 size={14} className="animate-spin" />
                  Creating...
                </>
              ) : (
                <>
                  <Wallet size={14} />
                  Open Family Wallet
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

