'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import Link from 'next/link';
import { useAuth, TenantWorkspace } from '@/context/auth-context';
import { apiFetch } from '@/lib/api-client';
import {
  Package,
  Plus,
  Search,
  Edit2,
  PackagePlus,
  RefreshCw,
  ArrowLeft,
  School,
  CheckCircle2,
  AlertTriangle,
  Archive,
  Layers,
} from 'lucide-react';
import { MarketProduct, MarketCategory } from '@/components/marketplace/marketplace-types';
import { AdminProductModal } from '@/components/marketplace/AdminProductModal';
import { AdminRestockModal } from '@/components/marketplace/AdminRestockModal';

export default function AdminProductsPage() {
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

  const [products, setProducts] = useState<MarketProduct[]>([]);
  const [categories, setCategories] = useState<MarketCategory[]>([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  // Modals
  const [productModalOpen, setProductModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<MarketProduct | null>(null);

  const [restockModalOpen, setRestockModalOpen] = useState(false);
  const [restockProduct, setRestockProduct] = useState<MarketProduct | null>(null);

  const fetchData = useCallback(async () => {
    if (!selectedSchoolId) return;
    setLoading(true);
    try {
      const prodParams = new URLSearchParams();
      prodParams.set('schoolId', selectedSchoolId);
      if (categoryFilter) prodParams.set('categoryId', categoryFilter);
      if (statusFilter) prodParams.set('status', statusFilter);
      if (search) prodParams.set('search', search);
      prodParams.set('limit', '100');

      const [catRes, prodRes] = await Promise.all([
        apiFetch(`api/v1/marketplace/admin/categories?schoolId=${selectedSchoolId}`),
        apiFetch(`api/v1/marketplace/admin/products?${prodParams.toString()}`),
      ]);

      if (catRes.success) setCategories(catRes.data || []);
      if (prodRes.success) setProducts((prodRes as any).items || prodRes.data?.items || prodRes.data || []);
    } catch (err) {
      console.error('Failed to load products/categories', err);
    } finally {
      setLoading(false);
    }
  }, [selectedSchoolId, categoryFilter, statusFilter, search]);

  useEffect(() => {
    if (selectedSchoolId) {
      fetchData();
    }
  }, [selectedSchoolId, fetchData]);

  const openCreateProduct = () => {
    setEditingProduct(null);
    setProductModalOpen(true);
  };

  const openEditProduct = (prod: MarketProduct) => {
    setEditingProduct(prod);
    setProductModalOpen(true);
  };

  const openRestock = (prod: MarketProduct) => {
    setRestockProduct(prod);
    setRestockModalOpen(true);
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 p-6 md:p-8 space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-6 border-b border-slate-800">
        <div className="flex items-center gap-3">
          <Link
            href="/dashboard/marketplace"
            className="p-2 rounded-xl bg-slate-900 border border-slate-800 text-slate-400 hover:text-white transition"
          >
            <ArrowLeft size={18} />
          </Link>
          <div>
            <h1 className="text-2xl font-black text-white flex items-center gap-2">
              <Package className="text-amber-400" size={24} />
              <span>Products & Inventory</span>
            </h1>
            <p className="text-sm text-slate-400">
              Manage school store products, variant matrices, pricing, and live inventory levels.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          {availableSchools.length > 1 && (
            <div className="flex items-center gap-2 bg-slate-900 border border-slate-800 rounded-xl px-3 py-1.5">
              <School size={16} className="text-amber-400" />
              <select
                id="school-context-selector"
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

          <button
            onClick={openCreateProduct}
            id="create-product-btn"
            className="flex items-center gap-2 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-sm transition"
          >
            <Plus size={16} />
            <span>New Product</span>
          </button>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <div className="relative md:col-span-2">
          <Search className="absolute left-3 top-2.5 text-slate-400" size={18} />
          <input
            type="text"
            id="search-product-input"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by title, SKU, tags..."
            className="w-full pl-10 pr-4 py-2 rounded-xl bg-slate-900 border border-slate-800 text-white placeholder-slate-500 text-sm focus:outline-none focus:border-amber-500 transition"
          />
        </div>

        <div>
          <select
            id="filter-category-select"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-sm text-white focus:outline-none focus:border-amber-500 transition"
          >
            <option value="">All Categories</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2">
          <select
            id="filter-status-select"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-sm text-white focus:outline-none focus:border-amber-500 transition"
          >
            <option value="">All Statuses</option>
            <option value="PUBLISHED">Published</option>
            <option value="DRAFT">Draft</option>
            <option value="ARCHIVED">Archived</option>
          </select>

          <button
            onClick={fetchData}
            className="p-2 rounded-xl bg-slate-900 border border-slate-800 text-slate-400 hover:text-white transition"
          >
            <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />
          </button>
        </div>
      </div>

      {/* Products Table */}
      <div className="overflow-x-auto rounded-2xl border border-slate-800 bg-slate-900">
        <table className="w-full text-left text-sm text-slate-300">
          <thead className="bg-slate-800/60 text-xs uppercase tracking-wider text-slate-400 border-b border-slate-800">
            <tr>
              <th className="px-5 py-3">Product Title</th>
              <th className="px-5 py-3">Category</th>
              <th className="px-5 py-3">Base Price</th>
              <th className="px-5 py-3">Variants</th>
              <th className="px-5 py-3">Stock on Hand</th>
              <th className="px-5 py-3">Status</th>
              <th className="px-5 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/60">
            {products.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-5 py-8 text-center text-slate-500">
                  {loading ? 'Loading products...' : 'No products found.'}
                </td>
              </tr>
            ) : (
              products.map((p) => {
                const variantStock = (p.variants || []).reduce(
                  (acc, v) => acc + (v.stockOnHand || 0),
                  0
                );
                const inventoryRows: any[] = (p as any).inventory || [];
                const inventoryStock = inventoryRows.reduce(
                  (acc, inv) => acc + Number(inv.quantityOnHand || 0),
                  0
                );
                const totalStock = variantStock > 0 ? variantStock : inventoryStock;
                const hasLowStock =
                  totalStock <= 5 ||
                  (p.variants || []).some(
                    (v) =>
                      v.stockOnHand !== undefined &&
                      (v.availableStock ?? v.stockOnHand ?? 0) <= 5
                  );

                return (
                  <tr key={p.id} className="hover:bg-slate-800/30 transition">
                    <td className="px-5 py-3">
                      <div className="font-semibold text-white">{p.title}</div>
                      <div className="text-xs text-slate-400 font-mono truncate max-w-xs">
                        {p.slug}
                      </div>
                    </td>
                    <td className="px-5 py-3">
                      <span className="text-xs px-2 py-0.5 rounded bg-slate-800 text-slate-300">
                        {p.category?.name || 'Uncategorized'}
                      </span>
                    </td>
                    <td className="px-5 py-3 font-mono font-semibold text-white">
                      ₦{Number(p.basePrice).toLocaleString()}
                    </td>
                    <td className="px-5 py-3 text-xs font-mono text-slate-400">
                      {(p.variants || []).length} variant(s)
                    </td>
                    <td className="px-5 py-3">
                      <div className="flex items-center gap-1.5 font-mono">
                        <span className={`font-bold ${totalStock <= 5 ? 'text-amber-400' : 'text-emerald-400'}`}>
                          {totalStock}
                        </span>
                        {hasLowStock && (
                          <span title="Low Stock Warning">
                            <AlertTriangle size={14} className="text-amber-400" />
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-5 py-3">
                      <span
                        className={`text-xs px-2 py-0.5 rounded font-mono font-semibold ${
                          p.status === 'PUBLISHED'
                            ? 'bg-emerald-500/20 text-emerald-400'
                            : p.status === 'DRAFT'
                            ? 'bg-amber-500/20 text-amber-400'
                            : 'bg-slate-800 text-slate-400'
                        }`}
                      >
                        {p.status}
                      </span>
                    </td>
                    <td className="px-5 py-3 text-right">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          onClick={() => openRestock(p)}
                          id={`restock-product-btn-${p.slug}`}
                          className="p-1.5 rounded-lg text-emerald-400 hover:text-emerald-300 hover:bg-slate-800 transition"
                          title="Restock Inventory"
                        >
                          <PackagePlus size={16} />
                        </button>
                        <button
                          onClick={() => openEditProduct(p)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition"
                          title="Edit Product"
                        >
                          <Edit2 size={16} />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Modals */}
      <AdminProductModal
        schoolId={selectedSchoolId}
        categories={categories}
        product={editingProduct}
        isOpen={productModalOpen}
        onClose={() => setProductModalOpen(false)}
        onSuccess={fetchData}
      />

      <AdminRestockModal
        schoolId={selectedSchoolId}
        product={restockProduct}
        isOpen={restockModalOpen}
        onClose={() => setRestockModalOpen(false)}
        onSuccess={fetchData}
      />
    </div>
  );
}
