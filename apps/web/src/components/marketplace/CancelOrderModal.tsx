'use client';

import React, { useState } from 'react';
import { X, AlertTriangle, AlertCircle, CheckCircle2, Wallet } from 'lucide-react';
import { MarketOrder } from './marketplace-types';
import { apiFetch } from '@/lib/api-client';

interface CancelOrderModalProps {
  schoolId: string;
  order: MarketOrder | null;
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

export function CancelOrderModal({
  schoolId,
  order,
  isOpen,
  onClose,
  onSuccess,
}: CancelOrderModalProps) {
  const [reason, setReason] = useState('Order cancelled by guardian');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successInfo, setSuccessInfo] = useState<any | null>(null);

  if (!isOpen || !order) return null;

  const eligibleItems = order.items.filter(
    (i) => i.status !== 'FULFILLED' && i.status !== 'CANCELLED'
  );

  const handleCancel = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setError(null);

    try {
      // In the backend, admin cancel endpoint handles cancellation and wallet refunding
      const res = await apiFetch(`api/v1/marketplace/guardian/orders/${order.id}/cancel`, {
        method: 'POST',
        body: JSON.stringify({
          schoolId,
          reason,
          itemIds: eligibleItems.map((i) => i.id),
        }),
      });

      if (!res.success) {
        throw new Error(res.message || 'Failed to cancel order');
      }

      setSuccessInfo(res.data);
      setTimeout(() => {
        onSuccess();
        onClose();
      }, 2000);
    } catch (err: any) {
      setError(err.message || 'Cancellation failed');
    } finally {
      setIsSubmitting(false);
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
          <AlertTriangle className="text-rose-400" size={22} />
          <span>Cancel Order</span>
        </h3>
        <p className="text-sm text-slate-400 mb-4">
          Order: <span className="font-mono text-white">{order.orderNumber}</span>
        </p>

        {successInfo ? (
          <div className="p-5 rounded-xl bg-slate-800/80 border border-slate-700 text-center space-y-3">
            <CheckCircle2 size={40} className="mx-auto text-emerald-400" />
            <h4 className="text-lg font-bold text-white">Order Cancelled</h4>
            <div className="text-sm text-slate-300 space-y-1">
              <p>
                Refund: <span className="font-bold text-emerald-400">₦{Number(successInfo.refundAmount || 0).toLocaleString()}</span>
              </p>
              <p className="text-xs text-amber-300">
                Credited to your <span className="font-semibold">Family Wallet</span>
              </p>
            </div>
          </div>
        ) : (
          <form onSubmit={handleCancel} className="space-y-4">
            {error && (
              <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-400 text-sm flex items-center gap-2">
                <AlertCircle size={16} />
                <span>{error}</span>
              </div>
            )}

            <div className="p-4 rounded-xl bg-slate-800/60 border border-slate-700/60 space-y-2">
              <div className="flex items-center gap-2 text-amber-400 text-sm font-semibold">
                <Wallet size={18} />
                <span>Refund Destination</span>
              </div>
              <p className="text-xs text-slate-300">
                Your refund of{' '}
                <span className="font-bold text-white">₦{Number(order.totalAmount).toLocaleString()}</span>{' '}
                will be credited directly to your <span className="text-amber-400 font-semibold">Family Wallet</span> balance immediately upon cancellation.
              </p>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1">
                Reason for Cancellation
              </label>
              <input
                type="text"
                id="guardian-cancel-reason"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="e.g. Ordered wrong size, changed mind"
                className="w-full px-3 py-2 rounded-lg bg-slate-800 border border-slate-700 text-white placeholder-slate-500 focus:outline-none focus:border-rose-500 transition text-sm"
              />
            </div>

            <div className="flex justify-end gap-3 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-sm font-medium transition"
              >
                Keep Order
              </button>
              <button
                type="submit"
                id="confirm-guardian-cancel-btn"
                disabled={isSubmitting}
                className="flex items-center gap-2 px-5 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold text-sm transition disabled:opacity-50"
              >
                <AlertTriangle size={16} />
                <span>{isSubmitting ? 'Cancelling...' : 'Confirm Cancellation & Refund'}</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
