'use client';

import React, { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import { useAuth } from '@/context/auth-context';
import { usePortal } from '@/context/portal-context';
import { apiFetch } from '@/lib/api-client';
import {
  ArrowLeft,
  KeyRound,
  ShieldCheck,
  CheckCircle2,
  AlertTriangle,
  Copy,
  Check,
  Clock,
  User,
  ShoppingBag,
  RefreshCw,
  Wallet,
} from 'lucide-react';
import { MarketOrder } from '@/components/marketplace/marketplace-types';
import { RegeneratePinModal } from '@/components/marketplace/RegeneratePinModal';
import { CancelOrderModal } from '@/components/marketplace/CancelOrderModal';

export default function GuardianOrderReceiptPage() {
  const params = useParams();
  const searchParams = useSearchParams();
  const orderId = params?.id as string;
  const isNew = searchParams?.get('new') === 'true';

  const { user, activeWorkspace } = useAuth();
  const { activeContext } = usePortal();
  const schoolId = activeContext?.activeSchool?.id || activeWorkspace?.schoolId || user?.schoolId || '';

  const [order, setOrder] = useState<MarketOrder | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // One-time PIN state from sessionStorage
  const [oneTimePin, setOneTimePin] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    return sessionStorage.getItem(`order_pin_${orderId}`);
  });
  const [copied, setCopied] = useState(false);

  // Modals
  const [regenModalOpen, setRegenModalOpen] = useState(false);
  const [cancelModalOpen, setCancelModalOpen] = useState(false);

  const fetchOrder = () => {
    if (!orderId || !schoolId) return;
    setLoading(true);
    apiFetch(`api/v1/marketplace/guardian/orders/${orderId}?schoolId=${schoolId}`)
      .then((res) => {
        if (res.success && res.data) {
          setOrder(res.data);
        } else {
          setError(res.message || 'Order not found');
        }
      })
      .catch((err) => setError(err.message || 'Failed to fetch order'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    fetchOrder();
  }, [orderId, schoolId]);

  const copyPin = () => {
    if (oneTimePin) {
      navigator.clipboard.writeText(oneTimePin);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const hasEligibleItemsToCancel = useMemo(() => {
    if (!order || order.status === 'CANCELLED' || order.status === 'FULFILLED') return false;
    return order.items.some((i) => i.status !== 'FULFILLED' && i.status !== 'CANCELLED');
  }, [order]);

  if (loading) {
    return (
      <div className="p-12 text-center text-slate-400">
        Loading order receipt...
      </div>
    );
  }

  if (error || !order) {
    return (
      <div className="p-8 rounded-2xl bg-slate-900 border border-slate-800 text-center space-y-4 max-w-lg mx-auto">
        <AlertTriangle size={36} className="mx-auto text-rose-400" />
        <h3 className="text-lg font-bold text-white">{error || 'Order not found'}</h3>
        <Link
          href="/portal/guardian/marketplace/orders"
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-800 text-slate-200 text-sm font-semibold"
        >
          <ArrowLeft size={16} />
          <span>Back to Orders</span>
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-3xl mx-auto">
      {/* Back button */}
      <div>
        <Link
          href="/portal/guardian/marketplace/orders"
          className="inline-flex items-center gap-2 text-xs font-semibold text-slate-400 hover:text-white transition"
        >
          <ArrowLeft size={14} />
          <span>Back to Orders</span>
        </Link>
      </div>

      {/* ONE-TIME COLLECTION PIN DISCLOSURE CARD (CRITICAL SECURITY FEATURE) */}
      {oneTimePin ? (
        <div className="rounded-3xl bg-gradient-to-br from-amber-500/20 via-slate-900 to-slate-900 border-2 border-amber-500/50 p-6 md:p-8 shadow-2xl space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-amber-400 font-bold text-xs uppercase tracking-wider">
              <KeyRound size={18} />
              <span>Your Official Collection PIN</span>
            </div>
            <span className="text-xs px-2.5 py-0.5 rounded-full bg-amber-500/20 text-amber-300 font-mono font-semibold">
              Single-Use Only
            </span>
          </div>

          <div className="flex flex-col sm:flex-row items-center justify-between gap-4 p-5 rounded-2xl bg-slate-950/80 border border-amber-500/30">
            <div>
              <span className="text-xs text-slate-400 block mb-1">Present this PIN at the Store Desk:</span>
              <div className="font-mono text-4xl sm:text-5xl font-black text-white tracking-widest">
                {oneTimePin}
              </div>
            </div>

            <button
              type="button"
              id="copy-pin-btn"
              onClick={copyPin}
              className="flex items-center gap-2 px-5 py-3 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-black text-sm transition shadow-lg"
            >
              {copied ? <Check size={18} className="text-slate-950" /> : <Copy size={18} />}
              <span>{copied ? 'Copied to Clipboard!' : 'Copy PIN'}</span>
            </button>
          </div>

          <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/20 text-xs text-amber-300 space-y-1">
            <p className="font-bold flex items-center gap-1.5">
              <span>⚠️ IMPORTANT SECURITY NOTICE:</span>
            </p>
            <p className="leading-relaxed">
              Please take a screenshot or write down this PIN now. For your protection, plaintext PINs are never stored or displayed again after leaving this page.
            </p>
          </div>
        </div>
      ) : (
        <div className="rounded-2xl bg-slate-900 border border-slate-800 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="p-2.5 rounded-xl bg-slate-800 text-amber-400">
              <KeyRound size={20} />
            </div>
            <div>
              <h4 className="font-bold text-white text-sm">Collection PIN Protected</h4>
              <p className="text-xs text-slate-400 mt-0.5">
                Plaintext PIN is masked for security. If you misplaced your PIN, you can regenerate it.
              </p>
            </div>
          </div>

          <button
            type="button"
            id="open-regenerate-pin-modal-btn"
            onClick={() => setRegenModalOpen(true)}
            className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-400 text-xs font-bold transition self-end sm:self-auto"
          >
            <RefreshCw size={14} />
            <span>Regenerate PIN</span>
          </button>
        </div>
      )}

      {/* Order Summary & Status Card */}
      <div className="rounded-3xl bg-slate-900 border border-slate-800 p-6 md:p-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-800">
          <div>
            <span className="text-[10px] text-slate-500 uppercase font-mono tracking-wider">
              Order Receipt
            </span>
            <h2 className="text-2xl font-black font-mono text-white mt-0.5">
              {order.orderNumber}
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              Placed on {new Date(order.createdAt).toLocaleString()}
            </p>
          </div>

          <div className="flex items-center gap-3">
            <span
              className={`text-xs px-3 py-1 rounded-full font-mono font-bold ${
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

            {hasEligibleItemsToCancel && (
              <button
                type="button"
                id="open-cancel-order-modal-btn"
                onClick={() => setCancelModalOpen(true)}
                className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-rose-500/20 text-slate-300 hover:text-rose-400 text-xs font-semibold transition"
              >
                Cancel Order
              </button>
            )}
          </div>
        </div>

        {/* Line Items Breakdown */}
        <div className="space-y-3">
          <h4 className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
            Ordered Items ({order.items.length})
          </h4>

          <div className="divide-y divide-slate-800 rounded-2xl border border-slate-800 overflow-hidden bg-slate-950/40">
            {order.items.map((item) => (
              <div
                key={item.id}
                className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-sm"
              >
                <div className="space-y-1">
                  <p className="font-bold text-white">{item.productTitle}</p>
                  <p className="text-xs text-slate-400 font-mono">
                    SKU: {item.variantSku || 'Standard'} • Quantity: {item.quantity}
                  </p>
                  <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-slate-800 text-slate-300 text-xs">
                    <User size={12} className="text-amber-400" />
                    <span>For: {item.studentName || item.studentId}</span>
                  </div>
                </div>

                <div className="flex items-center justify-between sm:justify-end gap-6 pt-2 sm:pt-0">
                  <div className="font-mono text-right">
                    <span className="font-bold text-white">
                      ₦{Number(item.totalPrice).toLocaleString()}
                    </span>
                    <span className="block text-[10px] text-slate-500">
                      ₦{Number(item.unitPrice).toLocaleString()} each
                    </span>
                  </div>

                  <span
                    className={`text-xs px-2.5 py-1 rounded font-mono font-semibold ${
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
        </div>

        {/* Financial Breakdown */}
        <div className="pt-4 border-t border-slate-800 space-y-2 text-xs">
          <div className="flex justify-between text-slate-400">
            <span>Subtotal</span>
            <span className="font-mono text-slate-200">₦{Number(order.subtotal || order.totalAmount).toLocaleString()}</span>
          </div>

          {order.processingFee ? (
            <div className="flex justify-between text-slate-400">
              <span>Payment Processing Fee</span>
              <span className="font-mono text-slate-200">₦{Number(order.processingFee).toLocaleString()}</span>
            </div>
          ) : null}

          <div className="flex justify-between text-slate-400">
            <span>Payment Method</span>
            <span className="font-mono text-slate-200">{order.paymentMethod}</span>
          </div>

          <div className="flex justify-between text-base font-extrabold text-white pt-2 border-t border-slate-800">
            <span>Total Paid</span>
            <span className="font-mono text-amber-400 text-lg">
              ₦{Number(order.totalAmount).toLocaleString()}
            </span>
          </div>
        </div>

        {/* Pickup Instructions */}
        <div className="p-4 rounded-2xl bg-slate-800/60 border border-slate-700/60 space-y-2 text-xs text-slate-300">
          <div className="flex items-center gap-2 font-bold text-white">
            <ShoppingBag size={16} className="text-amber-400" />
            <span>Pickup & Collection Desk</span>
          </div>
          <p>
            Location: <span className="font-semibold text-white">{order.pickupLocation || 'Main Campus Store Desk'}</span>
          </p>
          <p className="text-slate-400">
            Staff will ask for your 6-digit Collection PIN before handing over items. Partial pickups are permitted.
          </p>
        </div>
      </div>

      {/* Modals */}
      <RegeneratePinModal
        schoolId={schoolId}
        orderId={order.id}
        orderNumber={order.orderNumber}
        isOpen={regenModalOpen}
        onClose={() => setRegenModalOpen(false)}
        onSuccess={fetchOrder}
      />

      <CancelOrderModal
        schoolId={schoolId}
        order={order}
        isOpen={cancelModalOpen}
        onClose={() => setCancelModalOpen(false)}
        onSuccess={fetchOrder}
      />
    </div>
  );
}
