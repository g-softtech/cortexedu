'use client';

import React, { useState } from 'react';
import { X, AlertTriangle, AlertCircle, CheckCircle2 } from 'lucide-react';
import { MarketOrder } from './marketplace-types';
import { apiFetch } from '@/lib/api-client';

interface AdminCancelOrderModalProps {
  schoolId: string;
  order: MarketOrder | null;
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

export function AdminCancelOrderModal({
  schoolId,
  order,
  isOpen,
  onClose,
  onSuccess,
}: AdminCancelOrderModalProps) {
  const [reason, setReason] = useState('Cancelled by admin/storekeeper');
  const [selectedItemIds, setSelectedItemIds] = useState<string[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [refundResult, setRefundResult] = useState<any | null>(null);

  React.useEffect(() => {
    if (order && order.items) {
      const eligible = order.items
        .filter((i) => i.status !== 'FULFILLED' && i.status !== 'CANCELLED')
        .map((i) => i.id);
      setSelectedItemIds(eligible);
    }
    setReason('Item discontinued or out of stock');
    setError(null);
    setRefundResult(null);
  }, [order, isOpen]);

  if (!isOpen || !order) return null;

  const toggleItem = (id: string) => {
    setSelectedItemIds((prev) =>
      prev.includes(id) ? prev.filter((i) => i !== id) : [...prev, id]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedItemIds.length === 0) {
      setError('Please select at least one item to cancel.');
      return;
    }

    setIsSubmitting(true);
    setError(null);

    try {
      const res = await apiFetch(`api/v1/marketplace/admin/orders/${order.id}/cancel`, {
        method: 'POST',
        body: JSON.stringify({
          schoolId,
          reason,
          itemIds: selectedItemIds,
        }),
      });

      if (!res.success) {
        throw new Error(res.message || 'Order cancellation failed');
      }

      setRefundResult(res.data);
      setTimeout(() => {
        onSuccess();
        onClose();
      }, 2000);
    } catch (err: any) {
      setError(err.message || 'Failed to cancel order');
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
          <AlertTriangle className="text-rose-400" size={24} />
          <span>Cancel Order / Items</span>
        </h3>
        <p className="text-sm text-slate-400 mb-4">
          Order <span className="font-mono text-white font-semibold">{order.orderNumber}</span>
        </p>

        {refundResult ? (
          <div className="p-6 rounded-xl bg-slate-800/80 border border-slate-700 text-center space-y-3">
            <CheckCircle2 size={40} className="mx-auto text-emerald-400" />
            <h4 className="text-lg font-bold text-white">Cancellation Processed</h4>
            <div className="text-sm text-slate-300 space-y-1">
              <p>Refund Destination: <span className="font-semibold text-amber-400">{refundResult.refundMethod}</span></p>
              <p>Refund Amount: <span className="font-semibold text-emerald-400">₦{Number(refundResult.refundAmount || 0).toLocaleString()}</span></p>
              {refundResult.walletTransactionId && (
                <p className="text-xs font-mono text-slate-400">Tx ID: {refundResult.walletTransactionId}</p>
              )}
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {error && (
              <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-400 text-sm flex items-center gap-2">
                <AlertCircle size={16} />
                <span>{error}</span>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1">
                Cancellation Reason *
              </label>
              <input
                type="text"
                required
                id="cancel-reason-input"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Reason for cancellation"
                className="w-full px-3 py-2 rounded-lg bg-slate-800 border border-slate-700 text-white placeholder-slate-500 focus:outline-none focus:border-rose-500 transition text-sm"
              />
            </div>

            <div>
              <span className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">
                Select Items to Cancel ({selectedItemIds.length})
              </span>
              <div className="max-h-44 overflow-y-auto space-y-2">
                {order.items.map((item) => {
                  const isEligible = item.status !== 'FULFILLED' && item.status !== 'CANCELLED';
                  const isChecked = selectedItemIds.includes(item.id);

                  return (
                    <div
                      key={item.id}
                      onClick={() => isEligible && toggleItem(item.id)}
                      className={`flex items-center justify-between p-3 rounded-lg border text-sm transition ${
                        !isEligible
                          ? 'bg-slate-950/40 border-slate-800 opacity-50 cursor-not-allowed'
                          : isChecked
                          ? 'bg-rose-500/10 border-rose-500/40 cursor-pointer'
                          : 'bg-slate-800/40 border-slate-700/60 cursor-pointer hover:border-slate-600'
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <input
                          type="checkbox"
                          disabled={!isEligible}
                          checked={isChecked}
                          onChange={() => {}}
                          className="rounded bg-slate-900 border-slate-700 text-rose-500 focus:ring-rose-500"
                        />
                        <div>
                          <p className="font-medium text-white">{item.productTitle}</p>
                          <p className="text-xs text-slate-400 font-mono">
                            Qty: {item.quantity} • ₦{Number(item.totalPrice).toLocaleString()}
                          </p>
                        </div>
                      </div>
                      <span className="text-xs px-2 py-0.5 rounded font-mono bg-slate-800 text-slate-300">
                        {item.status}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="p-3 rounded-lg bg-amber-500/10 border border-amber-500/20 text-xs text-amber-300">
              Note: Unfulfilled item cancellations will automatically restore inventory stock and refund the guardian via Family Wallet credit or record refund payable.
            </div>

            <div className="flex justify-end gap-3 pt-4 border-t border-slate-800">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-sm font-medium transition"
              >
                Keep Order
              </button>
              <button
                type="submit"
                id="confirm-cancel-order-btn"
                disabled={isSubmitting || selectedItemIds.length === 0}
                className="flex items-center gap-2 px-5 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold text-sm transition disabled:opacity-50"
              >
                <AlertTriangle size={16} />
                <span>{isSubmitting ? 'Cancelling...' : 'Confirm Cancellation'}</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
