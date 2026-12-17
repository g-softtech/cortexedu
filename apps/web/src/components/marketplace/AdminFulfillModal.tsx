'use client';

import React, { useState } from 'react';
import { X, ShieldCheck, CheckCircle2, AlertCircle, KeyRound } from 'lucide-react';
import { MarketOrder } from './marketplace-types';
import { apiFetch } from '@/lib/api-client';

interface AdminFulfillModalProps {
  schoolId: string;
  order: MarketOrder | null;
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

export function AdminFulfillModal({
  schoolId,
  order,
  isOpen,
  onClose,
  onSuccess,
}: AdminFulfillModalProps) {
  const [pin, setPin] = useState('');
  const [selectedItemIds, setSelectedItemIds] = useState<string[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successResult, setSuccessResult] = useState<any | null>(null);

  // Initialize selected items when modal opens
  React.useEffect(() => {
    if (order && order.items) {
      const eligible = order.items
        .filter((i) => i.status !== 'FULFILLED' && i.status !== 'CANCELLED')
        .map((i) => i.id);
      setSelectedItemIds(eligible);
    }
    setPin('');
    setError(null);
    setSuccessResult(null);
  }, [order, isOpen]);

  if (!isOpen || !order) return null;

  const toggleItem = (id: string) => {
    setSelectedItemIds((prev) =>
      prev.includes(id) ? prev.filter((i) => i !== id) : [...prev, id]
    );
  };

  const handleSelectAll = () => {
    const eligible = order.items
      .filter((i) => i.status !== 'FULFILLED' && i.status !== 'CANCELLED')
      .map((i) => i.id);
    setSelectedItemIds(eligible);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^\d{6}$/.test(pin)) {
      setError('Collection PIN must be exactly 6 numeric digits.');
      return;
    }
    if (selectedItemIds.length === 0) {
      setError('Please select at least one item to fulfill.');
      return;
    }

    setIsSubmitting(true);
    setError(null);

    try {
      const res = await apiFetch(`api/v1/marketplace/admin/orders/${order.id}/verify-pickup`, {
        method: 'POST',
        body: JSON.stringify({
          schoolId,
          pin,
          itemIds: selectedItemIds,
        }),
      });

      if (!res.success) {
        throw new Error(res.message || 'Verification and fulfillment failed');
      }

      setSuccessResult(res.data);
      setTimeout(() => {
        onSuccess();
        onClose();
      }, 1500);
    } catch (err: any) {
      setError(err.message || 'Failed to verify PIN and fulfill order');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
      <div className="relative w-full max-w-lg rounded-2xl bg-slate-900 border border-slate-800 p-6 shadow-2xl text-slate-100">
        <button
          onClick={onClose}
          className="absolute top-4 right-4 p-2 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition"
        >
          <X size={20} />
        </button>

        <h3 className="text-xl font-bold mb-1 flex items-center gap-2">
          <ShieldCheck className="text-amber-400" size={24} />
          <span>Verify Collection PIN & Fulfill</span>
        </h3>
        <p className="text-sm text-slate-400 mb-4">
          Order <span className="font-mono text-amber-400 font-semibold">{order.orderNumber}</span> • Guardian: {order.guardianName || 'Authorized Guardian'}
        </p>

        {successResult ? (
          <div className="p-6 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-center space-y-2">
            <CheckCircle2 size={40} className="mx-auto text-emerald-400" />
            <h4 className="text-lg font-bold">Fulfillment Successful!</h4>
            <p className="text-sm text-slate-300">
              PIN verified. {successResult.fulfilledItemsCount} item(s) marked fulfilled.
            </p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {error && (
              <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-400 text-sm flex items-center gap-2">
                <AlertCircle size={16} />
                <span>{error}</span>
              </div>
            )}

            {/* PIN Entry Field */}
            <div className="p-4 rounded-xl bg-slate-800/80 border border-slate-700/60 space-y-2">
              <label className="block text-xs font-semibold text-amber-400 uppercase tracking-wider">
                Guardian 6-Digit Collection PIN *
              </label>
              <div className="relative">
                <KeyRound className="absolute left-3 top-3 text-slate-400" size={18} />
                <input
                  type="text"
                  maxLength={6}
                  id="pickup-pin-input"
                  required
                  autoFocus
                  value={pin}
                  onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
                  placeholder="000000"
                  className="w-full pl-10 pr-4 py-2.5 rounded-lg bg-slate-900 border border-slate-700 text-amber-400 font-mono text-xl tracking-widest focus:outline-none focus:border-amber-500 transition placeholder-slate-600"
                />
              </div>
              <p className="text-xs text-slate-400">
                Ask the guardian to provide their one-time 6-digit collection PIN.
              </p>
            </div>

            {/* Item Selection for Fulfillment */}
            <div>
              <div className="flex justify-between items-center mb-2">
                <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
                  Select Items to Fulfill ({selectedItemIds.length}/{order.items.length})
                </span>
                <button
                  type="button"
                  onClick={handleSelectAll}
                  className="text-xs text-amber-400 hover:underline"
                >
                  Select All Eligible
                </button>
              </div>

              <div className="max-h-48 overflow-y-auto space-y-2 pr-1">
                {order.items.map((item) => {
                  const isEligible = item.status !== 'FULFILLED' && item.status !== 'CANCELLED';
                  const isChecked = selectedItemIds.includes(item.id);

                  return (
                    <div
                      key={item.id}
                      id={`fulfill-item-row-${item.id}`}
                      onClick={() => isEligible && toggleItem(item.id)}
                      className={`flex items-center justify-between p-3 rounded-lg border text-sm transition ${
                        !isEligible
                          ? 'bg-slate-950/40 border-slate-800 opacity-50 cursor-not-allowed'
                          : isChecked
                          ? 'bg-amber-500/10 border-amber-500/40 cursor-pointer'
                          : 'bg-slate-800/40 border-slate-700/60 cursor-pointer hover:border-slate-600'
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <input
                          type="checkbox"
                          disabled={!isEligible}
                          checked={isChecked}
                          onChange={() => {}} // handled by parent div click
                          className="rounded bg-slate-900 border-slate-700 text-amber-500 focus:ring-amber-500"
                        />
                        <div>
                          <p className="font-medium text-white">{item.productTitle}</p>
                          <p className="text-xs text-slate-400 font-mono">
                            {item.variantSku || 'Standard'} • Qty: {item.quantity} • For: {item.studentName || 'Ward'}
                          </p>
                        </div>
                      </div>

                      <span
                        className={`text-xs px-2 py-0.5 rounded font-mono ${
                          item.status === 'FULFILLED'
                            ? 'bg-emerald-500/20 text-emerald-400'
                            : item.status === 'CANCELLED'
                            ? 'bg-rose-500/20 text-rose-400'
                            : 'bg-amber-500/20 text-amber-400'
                        }`}
                      >
                        {item.status}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="flex justify-end gap-3 pt-4 border-t border-slate-800">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-sm font-medium transition"
              >
                Cancel
              </button>
              <button
                type="submit"
                id="confirm-fulfillment-btn"
                disabled={isSubmitting || selectedItemIds.length === 0 || pin.length !== 6}
                className="flex items-center gap-2 px-5 py-2 rounded-lg bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-sm transition disabled:opacity-50"
              >
                <CheckCircle2 size={16} />
                <span>{isSubmitting ? 'Verifying & Fulfilling...' : 'Verify PIN & Hand Over Items'}</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
