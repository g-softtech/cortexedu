'use client';

import React, { useState } from 'react';
import { X, PackagePlus, AlertCircle } from 'lucide-react';
import { MarketProduct } from './marketplace-types';
import { apiFetch } from '@/lib/api-client';

interface AdminRestockModalProps {
  schoolId: string;
  product: MarketProduct | null;
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

export function AdminRestockModal({
  schoolId,
  product,
  isOpen,
  onClose,
  onSuccess,
}: AdminRestockModalProps) {
  const [selectedVariantId, setSelectedVariantId] = useState<string>(
    product?.variants && product.variants.length > 0 ? product.variants[0].id : ''
  );
  const [quantity, setQuantity] = useState<string>('10');
  const [reorderThreshold, setReorderThreshold] = useState<string>('5');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen || !product) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const qty = parseInt(quantity, 10);
    if (!qty || qty <= 0) {
      setError('Quantity must be greater than zero.');
      return;
    }

    setIsSubmitting(true);
    setError(null);

    try {
      const res = await apiFetch('api/v1/marketplace/admin/inventory/restock', {
        method: 'POST',
        body: JSON.stringify({
          schoolId,
          productId: product.id,
          variantId: selectedVariantId || undefined,
          quantity: qty,
          reorderThreshold: reorderThreshold ? parseInt(reorderThreshold, 10) : undefined,
        }),
      });

      if (!res.success) {
        throw new Error(res.message || 'Restock failed');
      }

      onSuccess();
      onClose();
    } catch (err: any) {
      setError(err.message || 'Failed to restock inventory');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div className="relative w-full max-w-md rounded-2xl bg-slate-900 border border-slate-800 p-6 shadow-2xl text-slate-100">
        <button
          onClick={onClose}
          className="absolute top-4 right-4 p-2 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition"
        >
          <X size={20} />
        </button>

        <h3 className="text-xl font-bold mb-1 flex items-center gap-2">
          <PackagePlus className="text-emerald-400" size={22} />
          <span>Restock Inventory</span>
        </h3>
        <p className="text-sm text-slate-400 mb-4">{product.title}</p>

        {error && (
          <div className="mb-4 flex items-center gap-2 p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-400 text-sm">
            <AlertCircle size={16} />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {product.variants && product.variants.length > 0 && (
            <div>
              <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1">
                Select Variant
              </label>
              <select
                id="restock-variant-select"
                value={selectedVariantId}
                onChange={(e) => setSelectedVariantId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-slate-800 border border-slate-700 text-white focus:outline-none focus:border-emerald-500 transition text-sm"
              >
                {product.variants.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name} ({v.sku}) — Available: {v.availableStock ?? v.stockOnHand ?? 0}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1">
              Quantity to Add *
            </label>
            <input
              type="number"
              min="1"
              required
              id="restock-qty-input"
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
              placeholder="e.g. 20"
              className="w-full px-3 py-2 rounded-lg bg-slate-800 border border-slate-700 text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500 transition text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1">
              Reorder Alert Threshold
            </label>
            <input
              type="number"
              min="0"
              id="restock-threshold-input"
              value={reorderThreshold}
              onChange={(e) => setReorderThreshold(e.target.value)}
              placeholder="e.g. 5"
              className="w-full px-3 py-2 rounded-lg bg-slate-800 border border-slate-700 text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500 transition text-sm"
            />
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
              id="submit-restock-btn"
              disabled={isSubmitting}
              className="flex items-center gap-2 px-5 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-600 text-slate-950 font-bold text-sm transition disabled:opacity-50"
            >
              <PackagePlus size={16} />
              <span>{isSubmitting ? 'Restocking...' : 'Confirm Restock'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
