'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth, TenantWorkspace } from '@/context/auth-context';
import { apiFetch } from '@/lib/api-client';
import {
  ArrowLeft,
  Plus,
  Trash2,
  Save,
  AlertCircle,
  Package,
  Layers,
  School,
} from 'lucide-react';
import { MarketCategory } from '@/components/marketplace/marketplace-types';

interface VariantRow {
  sku: string;
  name: string;
  priceOverride: string;
  initialStock: string;
  isDefault: boolean;
}

export default function CreateProductPage() {
  const router = useRouter();
  const { user, activeWorkspace, workspaces } = useAuth();

  const availableSchools = useMemo(() => {
    const list: Array<{ id: string; name: string; code: string }> = [];
    for (const w of workspaces) {
      if (w.type === 'TENANT') {
        const tw = w as TenantWorkspace;
        for (const s of tw.schools || []) {
          list.push({ id: s.schoolId, name: s.schoolName, code: s.schoolCode });
        }
      }
    }
    return list;
  }, [workspaces]);

  const [selectedSchoolId, setSelectedSchoolId] = useState<string>(() => {
    return activeWorkspace?.schoolId || user?.schoolId || '';
  });

  useEffect(() => {
    if (!selectedSchoolId && availableSchools.length > 0) {
      setSelectedSchoolId(availableSchools[0].id);
    }
  }, [availableSchools, selectedSchoolId]);

  const [categories, setCategories] = useState<MarketCategory[]>([]);
  const [loading, setLoading] = useState(false);

  // Form Fields
  const [title, setTitle] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [basePrice, setBasePrice] = useState('15000');
  const [status, setStatus] = useState<'PUBLISHED' | 'DRAFT'>('PUBLISHED');
  const [description, setDescription] = useState('');
  const [variants, setVariants] = useState<VariantRow[]>([
    {
      sku: 'SKU-STD-01',
      name: 'Standard',
      priceOverride: '',
      initialStock: '50',
      isDefault: true,
    },
  ]);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (selectedSchoolId) {
      apiFetch(`api/v1/marketplace/admin/categories?schoolId=${selectedSchoolId}`).then((res) => {
        if (res.success && res.data) {
          setCategories(res.data);
          if (res.data.length > 0) {
            setCategoryId(res.data[0].id);
          }
        }
      });
    }
  }, [selectedSchoolId]);

  const addVariantRow = () => {
    const nextIdx = variants.length + 1;
    setVariants((prev) => [
      ...prev,
      {
        sku: `SKU-VAR-0${nextIdx}`,
        name: `Size ${nextIdx === 2 ? 'M' : nextIdx === 3 ? 'L' : 'XL'}`,
        priceOverride: '',
        initialStock: '25',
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
          schoolId: selectedSchoolId,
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

      router.push('/dashboard/marketplace/products');
    } catch (err: any) {
      setError(err.message || 'Failed to create product');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 p-6 md:p-8 space-y-6 max-w-4xl mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between pb-6 border-b border-slate-800">
        <div className="flex items-center gap-3">
          <Link
            href="/dashboard/marketplace/products"
            className="p-2 rounded-xl bg-slate-900 border border-slate-800 text-slate-400 hover:text-white transition"
          >
            <ArrowLeft size={18} />
          </Link>
          <div>
            <h1 className="text-2xl font-black text-white flex items-center gap-2">
              <Package className="text-amber-400" size={24} />
              <span>Create Store Product</span>
            </h1>
            <p className="text-sm text-slate-400">
              Add a new item to your school store catalog with variant pricing and initial stock.
            </p>
          </div>
        </div>

        {availableSchools.length > 1 && (
          <div className="flex items-center gap-2 bg-slate-900 border border-slate-800 rounded-xl px-3 py-1.5">
            <School size={16} className="text-amber-400" />
            <select
              value={selectedSchoolId}
              onChange={(e) => setSelectedSchoolId(e.target.value)}
              className="bg-transparent text-sm text-white focus:outline-none"
            >
              {availableSchools.map((s) => (
                <option key={s.id} value={s.id} className="bg-slate-900 text-white">
                  {s.name} ({s.code})
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-400 text-sm flex items-center gap-2">
          <AlertCircle size={18} />
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-6 bg-slate-900 border border-slate-800 rounded-2xl p-6">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1">
              Product Title *
            </label>
            <input
              type="text"
              required
              id="new-product-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Senior Secondary Blazer"
              className="w-full px-4 py-2.5 rounded-xl bg-slate-800 border border-slate-700 text-white placeholder-slate-500 focus:outline-none focus:border-amber-500 transition text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1">
              Category *
            </label>
            <select
              required
              id="new-product-category"
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              className="w-full px-4 py-2.5 rounded-xl bg-slate-800 border border-slate-700 text-white focus:outline-none focus:border-amber-500 transition text-sm"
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
              id="new-product-base-price"
              value={basePrice}
              onChange={(e) => setBasePrice(e.target.value)}
              className="w-full px-4 py-2.5 rounded-xl bg-slate-800 border border-slate-700 text-white font-mono focus:outline-none focus:border-amber-500 transition text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1">
              Status *
            </label>
            <select
              id="new-product-status"
              value={status}
              onChange={(e) => setStatus(e.target.value as any)}
              className="w-full px-4 py-2.5 rounded-xl bg-slate-800 border border-slate-700 text-white focus:outline-none focus:border-amber-500 transition text-sm"
            >
              <option value="PUBLISHED">PUBLISHED (Visible to Guardians)</option>
              <option value="DRAFT">DRAFT (Hidden)</option>
            </select>
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1">
            Description
          </label>
          <textarea
            id="new-product-description"
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Fabric material, sizing notes, care instructions..."
            className="w-full px-4 py-2.5 rounded-xl bg-slate-800 border border-slate-700 text-white placeholder-slate-500 focus:outline-none focus:border-amber-500 transition text-sm"
          />
        </div>

        {/* Variants Matrix */}
        <div className="pt-4 border-t border-slate-800 space-y-3">
          <div className="flex justify-between items-center">
            <div>
              <h4 className="font-bold text-white text-sm">Product Variants Matrix</h4>
              <p className="text-xs text-slate-400">
                Define sizes, colors, SKUs, and initial stock quantities.
              </p>
            </div>
            <button
              type="button"
              id="add-variant-btn"
              onClick={addVariantRow}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500/10 hover:bg-amber-500/20 text-amber-400 border border-amber-500/30 text-xs font-bold transition"
            >
              <Plus size={14} />
              <span>Add Variant</span>
            </button>
          </div>

          <div className="space-y-2">
            {variants.map((v, idx) => (
              <div
                key={idx}
                id={`variant-row-${idx}`}
                className="grid grid-cols-12 gap-3 items-center p-3 rounded-xl bg-slate-800/70 border border-slate-700/60 text-xs"
              >
                <div className="col-span-3">
                  <label className="block text-[10px] text-slate-400 uppercase mb-0.5">SKU</label>
                  <input
                    type="text"
                    required
                    id={`variant-sku-${idx}`}
                    value={v.sku}
                    onChange={(e) => updateVariantRow(idx, 'sku', e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 font-mono text-white"
                  />
                </div>
                <div className="col-span-3">
                  <label className="block text-[10px] text-slate-400 uppercase mb-0.5">Variant Name</label>
                  <input
                    type="text"
                    required
                    id={`variant-name-${idx}`}
                    value={v.name}
                    onChange={(e) => updateVariantRow(idx, 'name', e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white"
                  />
                </div>
                <div className="col-span-3">
                  <label className="block text-[10px] text-slate-400 uppercase mb-0.5">Price Override (₦)</label>
                  <input
                    type="number"
                    placeholder="Base price"
                    id={`variant-price-${idx}`}
                    value={v.priceOverride}
                    onChange={(e) => updateVariantRow(idx, 'priceOverride', e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 font-mono text-white"
                  />
                </div>
                <div className="col-span-2">
                  <label className="block text-[10px] text-slate-400 uppercase mb-0.5">Initial Stock</label>
                  <input
                    type="number"
                    min="0"
                    required
                    id={`variant-stock-${idx}`}
                    value={v.initialStock}
                    onChange={(e) => updateVariantRow(idx, 'initialStock', e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 font-mono text-white"
                  />
                </div>
                <div className="col-span-1 flex justify-center pt-3">
                  <button
                    type="button"
                    disabled={variants.length <= 1}
                    onClick={() => removeVariantRow(idx)}
                    className="p-1 rounded text-slate-400 hover:text-rose-400 disabled:opacity-20 transition"
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="flex justify-end gap-3 pt-6 border-t border-slate-800">
          <Link
            href="/dashboard/marketplace/products"
            className="px-5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-medium text-sm transition"
          >
            Cancel
          </Link>
          <button
            type="submit"
            id="submit-product-btn"
            disabled={isSubmitting}
            className="flex items-center gap-2 px-6 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-sm transition disabled:opacity-50"
          >
            <Save size={16} />
            <span>{isSubmitting ? 'Creating Product...' : 'Publish Product'}</span>
          </button>
        </div>
      </form>
    </div>
  );
}
