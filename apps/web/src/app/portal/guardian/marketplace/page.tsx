'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import Link from 'next/link';
import { useAuth } from '@/context/auth-context';
import { usePortal } from '@/context/portal-context';
import { apiFetch } from '@/lib/api-client';
import {
  ShoppingBag,
  Search,
  Filter,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  User,
  Package,
  Layers,
  Sparkles,
} from 'lucide-react';
import { MarketProduct, MarketCategory } from '@/components/marketplace/marketplace-types';
import { WardSummary } from '@/context/portal-context';

export default function GuardianStorefrontPage() {
  const { user, activeWorkspace } = useAuth();
  const { activeContext, selectedWard } = usePortal();
  const schoolId = activeContext?.activeSchool?.id || activeWorkspace?.schoolId || user?.schoolId || '';
  const wards: WardSummary[] = activeContext?.guardianData?.wards || [];

  const [products, setProducts] = useState<MarketProduct[]>([]);
  const [categories, setCategories] = useState<MarketCategory[]>([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('');
  const [targetWardFilter, setTargetWardFilter] = useState<string>(selectedWard?.wardId || '');

  // Fetch Categories & Published Catalog
  const fetchData = useCallback(async () => {
    if (!schoolId) return;
    setLoading(true);
    try {
      const selectedWardObj = wards.find((w: WardSummary) => w.wardId === targetWardFilter);
      const classId = selectedWardObj?.enrollment?.class?.id || '';

      const catParams = new URLSearchParams();
      catParams.set('schoolId', schoolId);
      if (selectedCategory) catParams.set('categoryId', selectedCategory);
      if (classId) catParams.set('classId', classId);
      if (search) catParams.set('search', search);

      const [catRes, prodRes] = await Promise.all([
        apiFetch(`api/v1/marketplace/guardian/categories?schoolId=${schoolId}`),
        apiFetch(`api/v1/marketplace/guardian/catalog?${catParams.toString()}`),
      ]);

      if (catRes.success) setCategories(catRes.data || []);
      if (prodRes.success) {
        const list = Array.isArray(prodRes.data)
          ? prodRes.data
          : Array.isArray((prodRes as any).items)
          ? (prodRes as any).items
          : [];
        setProducts(list);
      }
    } catch (err) {
      console.error('Failed to load catalog', err);
    } finally {
      setLoading(false);
    }
  }, [schoolId, selectedCategory, targetWardFilter, wards, search]);

  useEffect(() => {
    if (schoolId) {
      fetchData();
    }
  }, [schoolId, fetchData]);

  return (
    <div className="space-y-6">
      {/* Store Banner */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-amber-500/20 via-slate-900 to-slate-900 border border-amber-500/30 p-6 md:p-8">
        <div className="max-w-2xl space-y-2">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-500/20 border border-amber-500/40 text-amber-300 text-xs font-semibold">
            <Sparkles size={14} />
            <span>Official School Store</span>
          </div>
          <h1 className="text-2xl md:text-3xl font-black text-white">
            Uniforms, Textbooks & School Supplies
          </h1>
          <p className="text-sm text-slate-300">
            Order official school items for your linked wards. Pay instantly with your Family Wallet or card, and collect at the campus fulfillment desk.
          </p>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        {/* Search */}
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3.5 top-3 text-slate-400" size={18} />
          <input
            type="text"
            id="guardian-catalog-search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search uniforms, books, stationery..."
            className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-slate-900 border border-slate-800 text-white placeholder-slate-500 text-sm focus:outline-none focus:border-amber-500 transition"
          />
        </div>

        {/* Linked Ward Filter */}
        {wards.length > 0 && (
          <div className="flex items-center gap-2 bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-sm">
            <User size={16} className="text-amber-400" />
            <span className="text-xs text-slate-400">Ward:</span>
            <select
              id="ward-catalog-filter"
              value={targetWardFilter}
              onChange={(e) => setTargetWardFilter(e.target.value)}
              className="bg-transparent text-white font-medium focus:outline-none text-xs"
            >
              <option value="" className="bg-slate-900 text-white">
                All Items (General Catalog)
              </option>
              {wards.map((w: WardSummary) => (
                <option key={w.wardId} value={w.wardId} className="bg-slate-900 text-white">
                  For {w.firstName} {w.lastName} ({w.enrollment?.class?.name || 'Class'})
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* Category Pills */}
      <div className="flex items-center gap-2 overflow-x-auto pb-2">
        <button
          onClick={() => setSelectedCategory('')}
          className={`px-4 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition ${
            !selectedCategory
              ? 'bg-amber-500 text-slate-950 font-bold'
              : 'bg-slate-900 border border-slate-800 text-slate-400 hover:text-white'
          }`}
        >
          All Categories
        </button>
        {categories.map((c) => (
          <button
            key={c.id}
            onClick={() => setSelectedCategory(c.id)}
            className={`px-4 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition ${
              selectedCategory === c.id
                ? 'bg-amber-500 text-slate-950 font-bold'
                : 'bg-slate-900 border border-slate-800 text-slate-400 hover:text-white'
            }`}
          >
            {c.name}
          </button>
        ))}
      </div>

      {/* Product Grid */}
      {products.length === 0 ? (
        <div className="p-12 rounded-3xl bg-slate-900 border border-slate-800 text-center text-slate-400 space-y-2">
          <ShoppingBag size={40} className="mx-auto text-slate-600" />
          <h3 className="text-base font-bold text-white">No products found</h3>
          <p className="text-xs text-slate-500">
            {loading ? 'Loading catalog items...' : 'No items match your selected category or search filter.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
          {products.map((product) => {
            const minPrice = (product.variants || []).reduce(
              (min, v) => Math.min(min, v.effectivePrice ?? v.priceOverride ?? product.basePrice),
              product.basePrice
            );
            const totalStock = (product.variants || []).reduce(
              (acc, v) => acc + (v.stockOnHand || 0),
              0
            );
            const isOutOfStock = totalStock === 0;

            return (
              <div
                key={product.id}
                className="group flex flex-col justify-between rounded-2xl bg-slate-900 border border-slate-800 hover:border-slate-700 p-5 shadow-lg transition space-y-4"
              >
                <div className="space-y-3">
                  {/* Category & Stock Badge */}
                  <div className="flex items-center justify-between text-xs">
                    <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-400 font-mono">
                      {product.category?.name || 'General'}
                    </span>
                    {isOutOfStock ? (
                      <span className="px-2 py-0.5 rounded bg-rose-500/20 text-rose-400 font-mono text-[11px] font-semibold">
                        Out of Stock
                      </span>
                    ) : totalStock <= 5 ? (
                      <span className="px-2 py-0.5 rounded bg-amber-500/20 text-amber-400 font-mono text-[11px] font-semibold">
                        Only {totalStock} left
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-400 font-mono text-[11px] font-semibold">
                        In Stock
                      </span>
                    )}
                  </div>

                  {/* Title & Description */}
                  <div>
                    <h3 className="font-bold text-white text-base group-hover:text-amber-400 transition line-clamp-1">
                      {product.title}
                    </h3>
                    {product.description && (
                      <p className="text-xs text-slate-400 mt-1 line-clamp-2 leading-relaxed">
                        {product.description}
                      </p>
                    )}
                  </div>
                </div>

                {/* Price & Action */}
                <div className="pt-3 border-t border-slate-800/80 flex items-center justify-between">
                  <div>
                    <span className="text-[10px] text-slate-400 uppercase tracking-wider block">
                      Price
                    </span>
                    <span className="font-mono text-base font-black text-amber-400">
                      ₦{Number(minPrice).toLocaleString()}
                    </span>
                  </div>

                  <Link
                    href={`/portal/guardian/marketplace/product/${product.id}`}
                    id={`view-product-btn-${product.id}`}
                    className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs transition"
                  >
                    <span>View & Order</span>
                    <ArrowRight size={14} />
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
