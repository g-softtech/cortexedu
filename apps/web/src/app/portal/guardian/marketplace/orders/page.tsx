'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { useAuth } from '@/context/auth-context';
import { usePortal } from '@/context/portal-context';
import { apiFetch } from '@/lib/api-client';
import {
  Clock,
  ShoppingBag,
  ArrowRight,
  ShieldCheck,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  Search,
} from 'lucide-react';
import { MarketOrder } from '@/components/marketplace/marketplace-types';
import { getOrderItemsSummary } from '@/components/marketplace/marketplace-order-helpers';

export default function GuardianOrdersPage() {
  const { user, activeWorkspace } = useAuth();
  const { activeContext } = usePortal();
  const schoolId = activeContext?.activeSchool?.id || activeWorkspace?.schoolId || user?.schoolId || '';

  const [orders, setOrders] = useState<MarketOrder[]>([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');

  const fetchOrders = useCallback(async () => {
    if (!schoolId) return;
    setLoading(true);
    try {
      const res = await apiFetch(
        `api/v1/marketplace/guardian/orders?schoolId=${schoolId}&search=${encodeURIComponent(search)}`
      );
      if (res.success) {
        const list = Array.isArray(res.data)
          ? res.data
          : Array.isArray((res as any).items)
          ? (res as any).items
          : [];
        setOrders(list);
      }
    } catch (err) {
      console.error('Failed to load orders', err);
    } finally {
      setLoading(false);
    }
  }, [schoolId, search]);

  useEffect(() => {
    if (schoolId) {
      fetchOrders();
    }
  }, [schoolId, fetchOrders]);

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-800">
        <div>
          <h1 className="text-2xl font-black text-white flex items-center gap-2">
            <Clock className="text-amber-400" size={24} />
            <span>My Store Orders</span>
          </h1>
          <p className="text-xs text-slate-400">
            View order receipts, track fulfillment progress, and retrieve your collection PIN.
          </p>
        </div>

        <button
          onClick={fetchOrders}
          className="p-2 rounded-xl bg-slate-900 border border-slate-800 text-slate-400 hover:text-white transition self-end sm:self-auto"
        >
          <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />
        </button>
      </div>

      {/* Orders List */}
      <div className="space-y-4">
        {orders.length === 0 ? (
          <div className="p-12 rounded-3xl bg-slate-900 border border-slate-800 text-center space-y-4">
            <ShoppingBag size={40} className="mx-auto text-slate-600" />
            <h3 className="text-base font-bold text-white">No Orders Found</h3>
            <p className="text-xs text-slate-400">
              {loading ? 'Fetching your order history...' : "You haven't placed any orders in the school store yet."}
            </p>
            <Link
              href="/portal/guardian/marketplace"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs transition"
            >
              <span>Explore Store Catalog</span>
              <ArrowRight size={14} />
            </Link>
          </div>
        ) : (
          orders.map((order) => (
            <div
              key={order.id}
              className="rounded-2xl bg-slate-900 border border-slate-800 p-5 shadow-lg hover:border-slate-700 transition space-y-4"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1">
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
                  <p className="text-xs text-slate-400">
                    Placed on {new Date(order.createdAt).toLocaleDateString()} via {order.paymentMethod}
                  </p>
                </div>

                <div className="flex items-center justify-between sm:justify-end gap-4 pt-3 sm:pt-0 border-t sm:border-t-0 border-slate-800">
                  <div className="text-right">
                    <div className="text-[10px] text-slate-400 uppercase font-mono">Total</div>
                    <div className="font-mono font-bold text-base text-amber-400">
                      ₦{Number(order.totalAmount).toLocaleString()}
                    </div>
                  </div>

                  <Link
                    href={`/portal/guardian/marketplace/orders/${order.id}`}
                    id={`view-order-receipt-${order.orderNumber}`}
                    className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-bold text-xs transition"
                  >
                    <span>View Receipt & PIN</span>
                    <ArrowRight size={14} />
                  </Link>
                </div>
              </div>

              {/* Items summary */}
              <div className="pt-2 border-t border-slate-800/80 flex flex-wrap gap-2 text-xs text-slate-400">
                {(() => {
                  const summary = getOrderItemsSummary(order as any);
                  if (summary.items.length > 0) {
                    return summary.items.map((i, idx) => (
                      <span key={idx} className="px-2 py-0.5 rounded bg-slate-850 font-mono text-[11px]">
                        {i.quantity}x {i.productTitle} ({i.status})
                      </span>
                    ));
                  }
                  return (
                    <span className="px-2 py-0.5 rounded bg-slate-850 font-mono text-[11px] text-slate-400">
                      {summary.fallbackLabel}
                    </span>
                  );
                })()}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
