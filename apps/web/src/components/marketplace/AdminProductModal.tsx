'use client';

import React, { useState } from 'react';
import { X, Plus, Trash2, Save, AlertCircle, ShoppingBag } from 'lucide-react';
import { MarketProduct, MarketCategory } from './marketplace-types';
import { apiFetch } from '@/lib/api-client';

interface AdminProductModalProps {
  schoolId: string;
  categories: MarketCategory[];
  product?: MarketProduct | null;
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

interface VariantRow {
  sku: string;
  name: string;
  priceOverride: string;
  initialStock: string;
  isDefault: boolean;
}

export function AdminProductModal({
  schoolId,
  categories,
  product,
  isOpen,
  onClose,
  onSuccess,
}: AdminProductModalProps) {
  const isEditing = !!product;

  const [title, setTitle] = useState(product?.title || '');
  const [categoryId, setCategoryId] = useState(product?.categoryId || (categories[0]?.id || ''));
  const [basePrice, setBasePrice] = useState(product?.basePrice?.toString() || '1000');
  const [status, setStatus] = useState(product?.status || 'PUBLISHED');
  const [description, setDescription] = useState(product?.description || '');
  const [variants, setVariants] = useState<VariantRow[]>(() => {
    if (product?.variants && product.variants.length > 0) {
      return product.variants.map((v) => ({
        sku: v.sku,
        name: v.name,
        priceOverride: v.priceOverride?.toString() || '',
        initialStock: v.stockOnHand?.toString() || '0',
        isDefault: v.isDefault,
      }));
    }
    return [
      {
        sku: 'DEFAULT',
        name: 'Standard',
        priceOverride: '',
        initialStock: '50',
        isDefault: true,
      },
    ];
  });

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const addVariantRow = () => {
    setVariants((prev) => [
      ...prev,
      {
        sku: `VAR-${Date.now().toString().slice(-4)}`,
        name: 'Variant',
        priceOverride: '',
        initialStock: '20',
        isDefault: false,
      },
    ]);
  };

  const removeVariantRow = (index: number) => {
    if (variants.length <= 1) return;
    setVariants((prev) => prev.filter((_, idx) => idx !== index));
  };

  const updateVariantRow = (index: number, field: keyof VariantRow, value: any) => {
    setVariants((prev) =>
      prev.map((v, idx) => (idx === index ? { ...v, [field]: value } : v))
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setError('Product title is required.');
      return;
    }
    if (!categoryId) {
      setError('Please select a category.');
      return;
    }
    const bPrice = parseFloat(basePrice);
    if (isNaN(bPrice) || bPrice <= 0) {
      setError('Base price must be greater than zero.');
      return;
    }

    setIsSubmitting(true);
    setError(null);

    try {
      if (isEditing && product) {
        const res = await apiFetch(`api/v1/marketplace/admin/products/${product.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            schoolId,
            categoryId,
            title: title.trim(),
            description: description.trim() || undefined,
            basePrice: bPrice,
            status,
          }),
        });
        if (!res.success) {
          throw new Error(res.message || 'Failed to update product');
        }
      } else {
        const payloadVariants = variants.map((v) => ({
          sku: v.sku.trim().toUpperCase(),
          name: v.name.trim(),
          priceOverride: v.priceOverride ? parseFloat(v.priceOverride) : undefined,
          initialStock: parseInt(v.initialStock, 10) || 0,
          isDefault: v.isDefault,
        }));

        const res = await apiFetch('api/v1/marketplace/admin/products', {
          method: 'POST',
          body: JSON.stringify({
            schoolId,
            categoryId,
            title: title.trim(),
            description: description.trim() || undefined,
            basePrice: bPrice,
            status,
            variants: payloadVariants,
          }),
        });
        if (!res.success) {
          throw new Error(res.message || 'Failed to create product');
        }
      }

      onSuccess();
      onClose();
    } catch (err: any) {
      setError(err.message || 'Operation failed');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4 overflow-y-auto">
      <div className="relative w-full max-w-2xl rounded-2xl bg-slate-900 border border-slate-800 p-6 shadow-2xl text-slate-100 my-8">
        <button
          onClick={onClose}
          className="absolute top-4 right-4 p-2 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition"
        >
          <X size={20} />
        </button>

        <h3 className="text-xl font-bold mb-1 flex items-center gap-2">
          <ShoppingBag className="text-amber-400" size={24} />
          <span>{isEditing ? 'Edit Product' : 'Create New Product'}</span>
        </h3>
        <p className="text-sm text-slate-400 mb-4">
          Configure product details, pricing, and variants.
        </p>

        {error && (
          <div className="mb-4 flex items-center gap-2 p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-400 text-sm">
            <AlertCircle size={16} />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1">
                Product Title *
              </label>
              <input
                type="text"
                required
                id="product-title-input"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. School Blazer (Navy)"
                className="w-full px-3 py-2 rounded-lg bg-slate-800 border border-slate-700 text-white placeholder-slate-500 focus:outline-none focus:border-amber-500 transition text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1">
                Category *
              </label>
              <select
                required
                id="product-category-select"
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-slate-800 border border-slate-700 text-white focus:outline-none focus:border-amber-500 transition text-sm"
              >
                <option value="">Select Category</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1">
                Base Price (₦) *
              </label>
              <input
                type="number"
                step="0.01"
                min="1"
                required
                id="product-price-input"
                value={basePrice}
                onChange={(e) => setBasePrice(e.target.value)}
                placeholder="15000"
                className="w-full px-3 py-2 rounded-lg bg-slate-800 border border-slate-700 text-white placeholder-slate-500 focus:outline-none focus:border-amber-500 transition text-sm font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1">
                Status *
              </label>
              <select
                id="product-status-select"
                value={status}
                onChange={(e) => setStatus(e.target.value as any)}
                className="w-full px-3 py-2 rounded-lg bg-slate-800 border border-slate-700 text-white focus:outline-none focus:border-amber-500 transition text-sm"
              >
                <option value="PUBLISHED">PUBLISHED (Visible to Guardians)</option>
                <option value="DRAFT">DRAFT (Hidden)</option>
                <option value="ARCHIVED">ARCHIVED</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1">
              Description
            </label>
            <textarea
              id="product-description-input"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Detailed description, fabric composition, size guide, etc."
              rows={2}
              className="w-full px-3 py-2 rounded-lg bg-slate-800 border border-slate-700 text-white placeholder-slate-500 focus:outline-none focus:border-amber-500 transition text-sm"
            />
          </div>

          {/* Variants matrix builder (only during create or editable rows) */}
          {!isEditing && (
            <div className="space-y-2 pt-2 border-t border-slate-800">
              <div className="flex justify-between items-center">
                <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
                  Product Variants Matrix ({variants.length})
                </span>
                <button
                  type="button"
                  onClick={addVariantRow}
                  className="flex items-center gap-1 text-xs text-amber-400 hover:text-amber-300 font-semibold"
                >
                  <Plus size={14} />
                  <span>Add Variant</span>
                </button>
              </div>

              <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                {variants.map((v, idx) => (
                  <div
                    key={idx}
                    className="grid grid-cols-12 gap-2 items-center p-2 rounded-lg bg-slate-800/60 border border-slate-700/60 text-xs"
                  >
                    <div className="col-span-3">
                      <input
                        type="text"
                        placeholder="SKU"
                        value={v.sku}
                        onChange={(e) => updateVariantRow(idx, 'sku', e.target.value)}
                        className="w-full px-2 py-1.5 rounded bg-slate-900 border border-slate-700 font-mono text-white"
                      />
                    </div>
                    <div className="col-span-3">
                      <input
                        type="text"
                        placeholder="Name (e.g. Size M)"
                        value={v.name}
                        onChange={(e) => updateVariantRow(idx, 'name', e.target.value)}
                        className="w-full px-2 py-1.5 rounded bg-slate-900 border border-slate-700 text-white"
                      />
                    </div>
                    <div className="col-span-3">
                      <input
                        type="number"
                        placeholder="Price Override"
                        value={v.priceOverride}
                        onChange={(e) => updateVariantRow(idx, 'priceOverride', e.target.value)}
                        className="w-full px-2 py-1.5 rounded bg-slate-900 border border-slate-700 text-white font-mono"
                      />
                    </div>
                    <div className="col-span-2">
                      <input
                        type="number"
                        min="0"
                        placeholder="Initial Stock"
                        value={v.initialStock}
                        onChange={(e) => updateVariantRow(idx, 'initialStock', e.target.value)}
                        className="w-full px-2 py-1.5 rounded bg-slate-900 border border-slate-700 text-white font-mono"
                      />
                    </div>
                    <div className="col-span-1 flex justify-center">
                      <button
                        type="button"
                        disabled={variants.length <= 1}
                        onClick={() => removeVariantRow(idx)}
                        className="text-slate-400 hover:text-rose-400 disabled:opacity-30"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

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
              id="save-product-btn"
              disabled={isSubmitting}
              className="flex items-center gap-2 px-5 py-2 rounded-lg bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-sm transition disabled:opacity-50"
            >
              <Save size={16} />
              <span>{isSubmitting ? 'Saving...' : isEditing ? 'Update Product' : 'Create Product'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
