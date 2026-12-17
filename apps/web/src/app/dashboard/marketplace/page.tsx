'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth, TenantWorkspace } from '@/context/auth-context';
import { ReadOnlyGuard } from '@/components/read-only-guard';
import { apiFetch } from '@/lib/api-client';
import {
  ShoppingBag,
  Package,
  Layers,
  ClipboardList,
  AlertTriangle,
  ArrowRight,
  TrendingUp,
  School,
  RefreshCw,
  Plus,
  ShieldCheck,
  CheckCircle2,
  Clock,
} from 'lucide-react';
import { MarketOrder, MarketProduct, MarketCategory } from '@/components/marketplace/marketplace-types';

export default function AdminMarketplaceOverviewPage() {
  const router = useRouter();
  const { user, activeWorkspace, workspaces, isAuthenticated, isLoading } = useAuth();

  // Multi-school workspace resolution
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

  // Dashboard Data State
  const [loading, setLoading] = useState(false);
  const [categories, setCategories] = useState<MarketCategory[]>([]);
  const [products, setProducts] = useState<MarketProduct[]>([]);
  const [orders, setOrders] = useState<MarketOrder[]>([]);
  const [totalProducts, setTotalProducts] = useState(0);
  const [totalOrders, setTotalOrders] = useState(0);

  const fetchDashboardData = useCallback(async () => {
    if (!selectedSchoolId) return;
    setLoading(true);
    try {
      // 1. Fetch Categories
      const catRes = await apiFetch(`api/v1/marketplace/admin/categories?schoolId=${selectedSchoolId}`);
      if (catRes.success) {
        setCategories(catRes.data || []);
      }

      // 2. Fetch Products
      const prodRes: any = await apiFetch(`api/v1/marketplace/admin/products?schoolId=${selectedSchoolId}&limit=50`);
      if (prodRes.success) {
        const prodItems = prodRes.items || prodRes.data?.items || prodRes.data || [];
        setProducts(prodItems);
        setTotalProducts(prodRes.total ?? prodRes.meta?.totalItems ?? prodItems.length);
      }

      // 3. Fetch Orders
      const orderRes: any = await apiFetch(`api/v1/marketplace/admin/orders?schoolId=${selectedSchoolId}&limit=10`);
      if (orderRes.success) {
        const orderItems = orderRes.items || orderRes.data?.items || orderRes.data || [];
        setOrders(orderItems);
        setTotalOrders(orderRes.total ?? orderRes.meta?.totalItems ?? orderItems.length);
      }
    } catch (err) {
      console.error('Failed to load marketplace data', err);
    } finally {
      setLoading(false);
    }
  }, [selectedSchoolId]);

  useEffect(() => {
    if (selectedSchoolId) {
      fetchDashboardData();
    }
  }, [selectedSchoolId, fetchDashboardData]);

  // Derived Metrics
  const activeInventoryUnits = useMemo(() => {
    return products.reduce((acc, p) => {
      const vStock = (p.variants || []).reduce((sum, v) => sum + (v.stockOnHand || 0), 0);
      return acc + (vStock || p.totalStockOnHand || 0);
    }, 0);
  }, [products]);

  const lowStockCount = useMemo(() => {
    let count = 0;
    for (const p of products) {
      for (const v of p.variants || []) {
        if ((v.availableStock ?? v.stockOnHand ?? 0) <= 5) count++;
      }
    }
    return count;
  }, [products]);

  const pendingFulfillmentOrders = useMemo(() => {
    return orders.filter(
      (o) => o.status === 'PAID' || o.status === 'READY_FOR_PICKUP' || o.status === 'PARTIALLY_FULFILLED'
    ).length;
  }, [orders]);

  const totalSalesRevenue = useMemo(() => {
    return orders
      .filter((o) => o.status !== 'CANCELLED')
      .reduce((sum, o) => sum + (Number(o.totalAmount) || 0), 0);
  }, [orders]);

  if (isLoading) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-6">
        <p className="text-slate-400">Loading authenticated session...</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 p-6 md:p-8 space-y-8 max-w-7xl mx-auto">
      {/* Top Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-6 border-b border-slate-800">
        <div className="flex items-center gap-3">
          <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-400">
            <ShoppingBag size={28} />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-2xl font-black text-white">Marketplace Management</h1>
              <span className="text-xs px-2.5 py-0.5 rounded-full bg-amber-500/20 border border-amber-500/40 text-amber-400 font-mono">
                Admin Desk
              </span>
            </div>
            <p className="text-sm text-slate-400">
              School store catalog, inventory stock levels, category taxonomy, and pickup fulfillment desk.
            </p>
          </div>
        </div>

        {/* Multi-School Context Selector */}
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
            onClick={() => fetchDashboardData()}
            className="p-2 rounded-xl bg-slate-900 border border-slate-800 text-slate-400 hover:text-white hover:bg-slate-800 transition"
            title="Refresh Data"
          >
            <RefreshCw size={18} className={loading ? 'animate-spin' : ''} />
          </button>
        </div>
      </div>

      {/* Navigation Sub-Tabs */}
      <div className="flex items-center gap-2 border-b border-slate-800 pb-2">
        <Link
          href="/dashboard/marketplace"
          className="px-4 py-2 rounded-lg bg-amber-500/10 text-amber-400 font-bold text-sm border border-amber-500/30 flex items-center gap-2"
        >
          <TrendingUp size={16} />
          <span>Overview</span>
        </Link>
        <Link
          href="/dashboard/marketplace/categories"
          className="px-4 py-2 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-white text-sm font-medium transition flex items-center gap-2"
        >
          <Layers size={16} />
          <span>Categories</span>
        </Link>
        <Link
          href="/dashboard/marketplace/products"
          className="px-4 py-2 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-white text-sm font-medium transition flex items-center gap-2"
        >
          <Package size={16} />
          <span>Products & Inventory</span>
        </Link>
        <Link
          href="/dashboard/marketplace/orders"
          className="px-4 py-2 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-white text-sm font-medium transition flex items-center gap-2"
        >
          <ClipboardList size={16} />
          <span>Fulfillment Desk</span>
          {pendingFulfillmentOrders > 0 && (
            <span className="px-1.5 py-0.2 rounded-full bg-amber-500 text-slate-950 font-bold text-xs">
              {pendingFulfillmentOrders}
            </span>
          )}
        </Link>
      </div>

      {/* KPI Metric Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Metric 1 */}
        <div className="p-5 rounded-2xl bg-slate-900/80 border border-slate-800/80 space-y-2">
          <div className="flex items-center justify-between text-slate-400 text-xs font-semibold uppercase tracking-wider">
            <span>Total Catalog Products</span>
            <Package size={18} className="text-blue-400" />
          </div>
          <div className="text-3xl font-extrabold text-white">{totalProducts}</div>
          <div className="text-xs text-slate-500 font-mono">{categories.length} categories active</div>
        </div>

        {/* Metric 2 */}
        <div className="p-5 rounded-2xl bg-slate-900/80 border border-slate-800/80 space-y-2">
          <div className="flex items-center justify-between text-slate-400 text-xs font-semibold uppercase tracking-wider">
            <span>Active Inventory Units</span>
            <Layers size={18} className="text-emerald-400" />
          </div>
          <div className="text-3xl font-extrabold text-emerald-400">{activeInventoryUnits}</div>
          <div className="text-xs text-slate-500 font-mono">Stock on hand across variants</div>
        </div>

        {/* Metric 3 */}
        <div className="p-5 rounded-2xl bg-slate-900/80 border border-slate-800/80 space-y-2">
          <div className="flex items-center justify-between text-slate-400 text-xs font-semibold uppercase tracking-wider">
            <span>Low Stock Alerts</span>
            <AlertTriangle size={18} className="text-amber-400" />
          </div>
          <div className="text-3xl font-extrabold text-amber-400">{lowStockCount}</div>
          <div className="text-xs text-slate-500 font-mono">≤ 5 units remaining</div>
        </div>

        {/* Metric 4 */}
        <div className="p-5 rounded-2xl bg-slate-900/80 border border-slate-800/80 space-y-2">
          <div className="flex items-center justify-between text-slate-400 text-xs font-semibold uppercase tracking-wider">
            <span>Orders For Pickup</span>
            <ClipboardList size={18} className="text-indigo-400" />
          </div>
          <div className="text-3xl font-extrabold text-indigo-400">{pendingFulfillmentOrders}</div>
          <div className="text-xs text-slate-500 font-mono">Total Sales: ₦{totalSalesRevenue.toLocaleString()}</div>
        </div>
      </div>

      {/* Quick Action Hub */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <ReadOnlyGuard>
        <Link
          href="/dashboard/marketplace/products/new"
          className="group p-5 rounded-2xl bg-gradient-to-br from-amber-500/10 to-amber-500/5 border border-amber-500/20 hover:border-amber-500/40 transition flex items-center justify-between"
        >
          <div className="space-y-1">
            <h4 className="font-bold text-white group-hover:text-amber-400 transition flex items-center gap-2">
              <Plus size={18} />
              <span>Add New Product</span>
            </h4>
            <p className="text-xs text-slate-400">
              Create product with variants, pricing, and initial stock.
            </p>
          </div>
          <ArrowRight size={20} className="text-amber-400 group-hover:translate-x-1 transition" />
        </Link>
        </ReadOnlyGuard>

        <Link
          href="/dashboard/marketplace/categories"
          className="group p-5 rounded-2xl bg-gradient-to-br from-blue-500/10 to-blue-500/5 border border-blue-500/20 hover:border-blue-500/40 transition flex items-center justify-between"
        >
          <div className="space-y-1">
            <h4 className="font-bold text-white group-hover:text-blue-400 transition flex items-center gap-2">
              <Layers size={18} />
              <span>Manage Categories</span>
            </h4>
            <p className="text-xs text-slate-400">
              Organize store taxonomy and item groupings.
            </p>
          </div>
          <ArrowRight size={20} className="text-blue-400 group-hover:translate-x-1 transition" />
        </Link>

        <Link
          href="/dashboard/marketplace/orders"
          className="group p-5 rounded-2xl bg-gradient-to-br from-emerald-500/10 to-emerald-500/5 border border-emerald-500/20 hover:border-emerald-500/40 transition flex items-center justify-between"
        >
          <div className="space-y-1">
            <h4 className="font-bold text-white group-hover:text-emerald-400 transition flex items-center gap-2">
              <ShieldCheck size={18} />
              <span>Fulfillment Desk</span>
            </h4>
            <p className="text-xs text-slate-400">
              Verify guardian 6-digit PIN and dispatch items.
            </p>
          </div>
          <ArrowRight size={20} className="text-emerald-400 group-hover:translate-x-1 transition" />
        </Link>
      </div>

      {/* Recent Orders Section */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-bold text-white flex items-center gap-2">
            <Clock size={20} className="text-amber-400" />
            <span>Recent Store Orders</span>
          </h3>
          <Link
            href="/dashboard/marketplace/orders"
            className="text-xs text-amber-400 hover:text-amber-300 font-semibold flex items-center gap-1"
          >
            <span>View All ({totalOrders})</span>
            <ArrowRight size={14} />
          </Link>
        </div>

        {orders.length === 0 ? (
          <div className="p-8 rounded-2xl bg-slate-900 border border-slate-800 text-center text-slate-400">
            No marketplace orders recorded yet.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-slate-800 bg-slate-900">
            <table className="w-full text-left text-sm text-slate-300">
              <thead className="bg-slate-800/60 text-xs uppercase tracking-wider text-slate-400 border-b border-slate-800">
                <tr>
                  <th className="px-4 py-3">Order #</th>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Payment</th>
                  <th className="px-4 py-3">Total Amount</th>
                  <th className="px-4 py-3">Fulfillment</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {orders.slice(0, 5).map((o) => (
                  <tr key={o.id} className="hover:bg-slate-800/30 transition">
                    <td className="px-4 py-3 font-mono font-semibold text-white">
                      {o.orderNumber}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-400">
                      {new Date(o.createdAt).toLocaleDateString()}
                    </td>
                    <td className="px-4 py-3">
                      <span className="text-xs px-2 py-0.5 rounded font-mono bg-slate-800 text-slate-300">
                        {o.paymentMethod}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-mono font-semibold text-emerald-400">
                      ₦{Number(o.totalAmount).toLocaleString()}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`text-xs px-2 py-0.5 rounded font-mono font-semibold ${
                          o.status === 'FULFILLED'
                            ? 'bg-emerald-500/20 text-emerald-400'
                            : o.status === 'CANCELLED'
                            ? 'bg-rose-500/20 text-rose-400'
                            : o.status === 'PARTIALLY_FULFILLED'
                            ? 'bg-indigo-500/20 text-indigo-400'
                            : 'bg-amber-500/20 text-amber-400'
                        }`}
                      >
                        {o.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Link
                        href={`/dashboard/marketplace/orders?search=${o.orderNumber}`}
                        className="text-xs text-amber-400 hover:text-amber-300 font-semibold"
                      >
                        Details
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
