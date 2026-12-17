'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import Link from 'next/link';
import { useAuth, TenantWorkspace } from '@/context/auth-context';
import { apiFetch } from '@/lib/api-client';
import {
  ClipboardList,
  Search,
  RefreshCw,
  ArrowLeft,
  School,
  ShieldCheck,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  KeyRound,
  CheckCircle2,
  Clock,
  User,
  ShoppingBag,
} from 'lucide-react';
import { MarketOrder, MarketOrderStatus } from '@/components/marketplace/marketplace-types';
import { AdminFulfillModal } from '@/components/marketplace/AdminFulfillModal';
import { AdminCancelOrderModal } from '@/components/marketplace/AdminCancelOrderModal';

export default function AdminFulfillmentDeskPage() {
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

  const [orders, setOrders] = useState<MarketOrder[]>([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [expandedOrderId, setExpandedOrderId] = useState<string | null>(null);

  // Modals
  const [fulfillModalOpen, setFulfillModalOpen] = useState(false);
  const [fulfillOrder, setFulfillOrder] = useState<MarketOrder | null>(null);

  const [cancelModalOpen, setCancelModalOpen] = useState(false);
  const [cancelOrder, setCancelOrder] = useState<MarketOrder | null>(null);

  const fetchOrders = useCallback(async () => {
    if (!selectedSchoolId) return;
    setLoading(true);
    try {
      const params = new URLSearchParams();
      params.set('schoolId', selectedSchoolId);
      if (statusFilter) params.set('status', statusFilter);
      if (search) params.set('search', search);
      params.set('limit', '50');

      const url = `api/v1/marketplace/admin/orders?${params.toString()}`;
      const res = await apiFetch(url);
      if (res.success) {
        setOrders((res as any).items || res.data?.items || res.data || []);
      }
    } catch (err) {
      console.error('Failed to load orders', err);
    } finally {
      setLoading(false);
    }
  }, [selectedSchoolId, statusFilter, search]);

  useEffect(() => {
    if (selectedSchoolId) {
      fetchOrders();
    }
  }, [selectedSchoolId, fetchOrders]);

  const toggleExpand = (orderId: string) => {
    setExpandedOrderId((prev) => (prev === orderId ? null : orderId));
  };

  const handleOpenFulfill = (order: MarketOrder) => {
    setFulfillOrder(order);
    setFulfillModalOpen(true);
  };

  const handleOpenCancel = (order: MarketOrder) => {
    setCancelOrder(order);
    setCancelModalOpen(true);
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
              <ShieldCheck className="text-amber-400" size={24} />
              <span>Staff Fulfilment & Pickup Desk</span>
            </h1>
            <p className="text-sm text-slate-400">
              Verify guardian 6-digit collection PIN, hand over purchased goods, and track item-level fulfillment.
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
            onClick={fetchOrders}
            className="p-2 rounded-xl bg-slate-900 border border-slate-800 text-slate-400 hover:text-white transition"
          >
            <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />
          </button>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="relative md:col-span-2">
          <Search className="absolute left-3 top-2.5 text-slate-400" size={18} />
          <input
            type="text"
            id="search-orders-input"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by Order # or Guardian Name..."
            className="w-full pl-10 pr-4 py-2 rounded-xl bg-slate-900 border border-slate-800 text-white placeholder-slate-500 text-sm focus:outline-none focus:border-amber-500 transition"
          />
        </div>

        <div>
          <select
            id="filter-order-status-select"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-sm text-white focus:outline-none focus:border-amber-500 transition"
          >
            <option value="">All Fulfillment Statuses</option>
            <option value="PAID">Paid / Ready for Fulfillment</option>
            <option value="READY_FOR_PICKUP">Ready for Pickup</option>
            <option value="PARTIALLY_FULFILLED">Partially Fulfilled</option>
            <option value="FULFILLED">Fulfilled</option>
            <option value="CANCELLED">Cancelled</option>
          </select>
        </div>
      </div>

      {/* Orders List / Cards */}
      <div className="space-y-4">
        {orders.length === 0 ? (
          <div className="p-12 rounded-2xl bg-slate-900 border border-slate-800 text-center text-slate-400 space-y-2">
            <ClipboardList size={36} className="mx-auto text-slate-600" />
            <p className="text-base font-semibold">No store orders match your query.</p>
            <p className="text-xs text-slate-500">
              {loading ? 'Fetching orders from server...' : 'Try adjusting your filters or search keywords.'}
            </p>
          </div>
        ) : (
          orders.map((order) => {
            const isExpanded = expandedOrderId === order.id;
            const eligibleForFulfillment =
              order.status !== 'CANCELLED' &&
              order.status !== 'FULFILLED' &&
              order.items.some((i) => i.status !== 'FULFILLED' && i.status !== 'CANCELLED');
            const eligibleForCancel =
              order.status !== 'CANCELLED' &&
              order.status !== 'FULFILLED' &&
              order.items.some((i) => i.status !== 'FULFILLED' && i.status !== 'CANCELLED');

            return (
              <div
                key={order.id}
                className="rounded-2xl bg-slate-900 border border-slate-800 overflow-hidden shadow-lg transition"
              >
                {/* Header Summary Row */}
                <div className="p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="flex items-start gap-4">
                    <div className="p-3 rounded-xl bg-slate-800 border border-slate-700/60 text-amber-400">
                      <ShoppingBag size={22} />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-base font-bold text-white">
                          {order.orderNumber}
                        </span>
                        <span
                          className={`text-xs px-2.5 py-0.5 rounded-full font-mono font-semibold ${
                            order.status === 'FULFILLED'
                              ? 'bg-emerald-500/20 text-emerald-400'
                              : order.status === 'CANCELLED'
                              ? 'bg-rose-500/20 text-rose-400'
                              : order.status === 'PARTIALLY_FULFILLED'
                              ? 'bg-indigo-500/20 text-indigo-400'
                              : 'bg-amber-500/20 text-amber-400'
                          }`}
                        >
                          {order.status}
                        </span>
                      </div>
                      <div className="flex items-center gap-3 text-xs text-slate-400 mt-1">
                        <span className="flex items-center gap-1">
                          <User size={13} />
                          {order.guardianName || 'Guardian'}
                        </span>
                        <span>•</span>
                        <span className="flex items-center gap-1">
                          <Clock size={13} />
                          {new Date(order.createdAt).toLocaleString()}
                        </span>
                        <span>•</span>
                        <span className="font-mono text-slate-300">
                          {order.items.length} item(s)
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between md:justify-end gap-3 pt-3 md:pt-0 border-t md:border-t-0 border-slate-800">
                    <div className="text-right">
                      <div className="text-xs text-slate-400 uppercase font-mono">Total Paid</div>
                      <div className="text-lg font-black font-mono text-emerald-400">
                        ₦{Number(order.totalAmount).toLocaleString()}
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      {eligibleForFulfillment && (
                        <button
                          onClick={() => handleOpenFulfill(order)}
                          id={`fulfill-order-btn-${order.orderNumber}`}
                          className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs transition"
                        >
                          <KeyRound size={15} />
                          <span>Verify PIN & Fulfill</span>
                        </button>
                      )}

                      {eligibleForCancel && (
                        <button
                          onClick={() => handleOpenCancel(order)}
                          id={`cancel-order-btn-${order.orderNumber}`}
                          className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-rose-500/20 text-slate-300 hover:text-rose-400 text-xs font-semibold transition"
                          title="Cancel Unfulfilled Items"
                        >
                          Cancel
                        </button>
                      )}

                      <button
                        onClick={() => toggleExpand(order.id)}
                        className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 transition"
                      >
                        {isExpanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                      </button>
                    </div>
                  </div>
                </div>

                {/* Expanded Details Drawer */}
                {isExpanded && (
                  <div className="p-5 bg-slate-950/60 border-t border-slate-800 space-y-4">
                    <h4 className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
                      Ordered Items & Student Allocation
                    </h4>

                    <div className="divide-y divide-slate-800/80 rounded-xl border border-slate-800 bg-slate-900/60 overflow-hidden">
                      {order.items.map((item) => (
                        <div
                          key={item.id}
                          className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                        >
                          <div className="space-y-0.5">
                            <p className="font-bold text-white text-sm">{item.productTitle}</p>
                            <p className="text-slate-400 font-mono">
                              SKU: {item.variantSku || 'Standard'} • For Student:{' '}
                              <span className="text-amber-400 font-semibold">
                                {item.studentName || item.studentId}
                              </span>
                            </p>
                          </div>

                          <div className="flex items-center gap-6">
                            <div className="font-mono text-slate-300">
                              Qty: <span className="font-bold text-white">{item.quantity}</span> × ₦
                              {Number(item.unitPrice).toLocaleString()}
                            </div>

                            <span
                              className={`px-2.5 py-1 rounded font-mono font-semibold ${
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
                        </div>
                      ))}
                    </div>

                    <div className="flex flex-col sm:flex-row sm:items-center justify-between text-xs text-slate-500 pt-2 font-mono">
                      <span>Payment Channel: {order.paymentMethod}</span>
                      <span>Security: Collection PIN is verified via Argon2id hash check</span>
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Modals */}
      <AdminFulfillModal
        schoolId={selectedSchoolId}
        order={fulfillOrder}
        isOpen={fulfillModalOpen}
        onClose={() => setFulfillModalOpen(false)}
        onSuccess={fetchOrders}
      />

      <AdminCancelOrderModal
        schoolId={selectedSchoolId}
        order={cancelOrder}
        isOpen={cancelModalOpen}
        onClose={() => setCancelModalOpen(false)}
        onSuccess={fetchOrders}
      />
    </div>
  );
}
