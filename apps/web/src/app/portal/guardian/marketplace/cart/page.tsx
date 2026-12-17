'use client';

import React, { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/context/auth-context';
import { usePortal } from '@/context/portal-context';
import { useMarketplaceCart } from '@/components/marketplace/marketplace-cart-context';
import { apiFetch } from '@/lib/api-client';
import {
  ShoppingCart,
  Trash2,
  Plus,
  Minus,
  CreditCard,
  Wallet,
  ArrowRight,
  ArrowLeft,
  ShieldCheck,
  AlertCircle,
  CheckCircle2,
  Lock,
} from 'lucide-react';
import { MarketPaymentMethod } from '@/components/marketplace/marketplace-types';
import { WardSummary } from '@/context/portal-context';

export default function GuardianCartCheckoutPage() {
  const router = useRouter();
  const { user, activeWorkspace } = useAuth();
  const { activeContext, selectedWard } = usePortal();
  const schoolId = activeContext?.activeSchool?.id || activeWorkspace?.schoolId || user?.schoolId || '';
  const wards: WardSummary[] = activeContext?.guardianData?.wards || [];
  const { items, removeItem, updateQuantity, clearCart, totalAmount } = useMarketplaceCart();

  // Payment rail state
  const [paymentMethod, setPaymentMethod] = useState<MarketPaymentMethod>('FAMILY_WALLET');
  const [walletBalance, setWalletBalance] = useState<number | null>(null);
  const [walletLoading, setWalletLoading] = useState(false);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Fetch Family Wallet Balance
  useEffect(() => {
    if (schoolId) {
      setWalletLoading(true);
      apiFetch(`api/v1/finance/guardian/wallet?schoolId=${schoolId}`)
        .then((res) => {
          if (res.success && res.data) {
            setWalletBalance(res.data.balance || 0);
          }
        })
        .catch(() => {
          // If no wallet endpoint or zero balance, default to null
          setWalletBalance(null);
        })
        .finally(() => setWalletLoading(false));
    }
  }, [schoolId]);

  // Paystack Mode A Processing Fee Calculation (Gross-Up: 1.5% + 100 for >= 2500, capped at 2000)
  const gatewayBreakdown = useMemo(() => {
    if (totalAmount <= 0) return { fee: 0, total: 0 };
    let fee = totalAmount * 0.015;
    if (totalAmount >= 2500) {
      fee += 100;
    }
    if (fee > 2000) fee = 2000;
    fee = Math.round(fee * 100) / 100;
    return {
      subtotal: totalAmount,
      fee,
      total: Math.round((totalAmount + fee) * 100) / 100,
    };
  }, [totalAmount]);

  const hasInsufficientWallet = paymentMethod === 'FAMILY_WALLET' && walletBalance !== null && walletBalance < totalAmount;

  const handleCheckout = async () => {
    if (items.length === 0) return;
    setIsSubmitting(true);
    setError(null);

    try {
      const payloadItems = items.map((i) => ({
        productId: i.productId,
        variantId: i.variantId,
        studentId: i.targetStudentId,
        quantity: i.quantity,
      }));

      // Pre-flight cart validation
      const valRes = await apiFetch(`api/v1/marketplace/guardian/cart/validate?schoolId=${schoolId}`, {
        method: 'POST',
        body: JSON.stringify({ items: payloadItems }),
      });

      if (!valRes.success) {
        throw new Error(valRes.message || 'Cart validation failed. Some items may be out of stock.');
      }

      // Execute Checkout
      const checkoutRes = await apiFetch('api/v1/marketplace/guardian/checkout', {
        method: 'POST',
        body: JSON.stringify({
          schoolId,
          paymentMethod,
          items: payloadItems,
          pickupLocation: 'School Store & Fulfillment Desk',
        }),
      });

      if (!checkoutRes.success) {
        throw new Error(checkoutRes.message || 'Checkout failed');
      }

      const checkoutData = checkoutRes.data;

      // Store one-time disclosure details in sessionStorage for the receipt view
      try {
        sessionStorage.setItem(`order_pin_${checkoutData.orderId}`, checkoutData.collectionPin || checkoutData.pickupPin || '');
      } catch {
        // ignore
      }

      clearCart();

      // Navigate to order receipt
      router.push(`/portal/guardian/marketplace/orders/${checkoutData.orderId}?new=true`);
    } catch (err: any) {
      setError(err.message || 'Checkout encountered an error');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (items.length === 0) {
    return (
      <div className="p-12 rounded-3xl bg-slate-900 border border-slate-800 text-center space-y-4 max-w-lg mx-auto">
        <ShoppingCart size={48} className="mx-auto text-slate-600" />
        <h3 className="text-xl font-bold text-white">Your Shopping Cart is Empty</h3>
        <p className="text-sm text-slate-400">
          Browse the school store to add uniforms, stationery, or textbooks for your wards.
        </p>
        <Link
          href="/portal/guardian/marketplace"
          className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-sm transition"
        >
          <ArrowLeft size={16} />
          <span>Browse Storefront</span>
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between pb-4 border-b border-slate-800">
        <div>
          <h1 className="text-2xl font-black text-white flex items-center gap-2">
            <ShoppingCart className="text-amber-400" size={24} />
            <span>Shopping Cart & Checkout</span>
          </h1>
          <p className="text-xs text-slate-400">
            Review your items, assigned wards, and choose your payment rail.
          </p>
        </div>

        <button
          onClick={clearCart}
          className="text-xs text-slate-500 hover:text-rose-400 transition"
        >
          Clear Cart
        </button>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-400 text-sm flex items-center gap-2">
          <AlertCircle size={18} />
          <span>{error}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* Left Column: Cart Items List */}
        <div className="lg:col-span-7 space-y-4">
          <div className="rounded-2xl bg-slate-900 border border-slate-800 divide-y divide-slate-800 overflow-hidden">
            {items.map((item) => (
              <div key={item.id} className="p-4 space-y-3">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <h4 className="font-bold text-white text-sm">{item.productTitle}</h4>
                    <p className="text-xs text-slate-400 font-mono mt-0.5">
                      {item.variantTitle} ({item.sku})
                    </p>
                  </div>

                  <button
                    onClick={() => removeItem(item.id)}
                    className="text-slate-500 hover:text-rose-400 p-1 rounded-lg transition"
                    title="Remove item"
                  >
                    <Trash2 size={16} />
                  </button>
                </div>

                {/* Assigned Ward Badge */}
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-500/10 border border-amber-500/20 text-amber-300 text-xs">
                  <ShieldCheck size={13} />
                  <span>
                    Assigned to: <strong className="font-semibold text-white">{item.targetStudentName}</strong>
                    {item.targetStudentClass ? ` (${item.targetStudentClass})` : ''}
                  </span>
                </div>

                <div className="flex items-center justify-between pt-2">
                  <div className="flex items-center gap-2 bg-slate-800 rounded-lg p-0.5 border border-slate-700">
                    <button
                      onClick={() => updateQuantity(item.id, item.quantity - 1)}
                      className="p-1 rounded text-slate-300 hover:bg-slate-700 transition"
                    >
                      <Minus size={13} />
                    </button>
                    <span className="w-6 text-center font-mono font-bold text-xs text-white">
                      {item.quantity}
                    </span>
                    <button
                      onClick={() => updateQuantity(item.id, item.quantity + 1)}
                      className="p-1 rounded text-slate-300 hover:bg-slate-700 transition"
                    >
                      <Plus size={13} />
                    </button>
                  </div>

                  <div className="font-mono text-sm text-right">
                    <div className="text-xs text-slate-500">
                      ₦{Number(item.unitPrice).toLocaleString()} each
                    </div>
                    <div className="font-bold text-amber-400">
                      ₦{Number(item.unitPrice * item.quantity).toLocaleString()}
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>

          <Link
            href="/portal/guardian/marketplace"
            className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-white font-semibold transition"
          >
            <ArrowLeft size={14} />
            <span>Continue Shopping</span>
          </Link>
        </div>

        {/* Right Column: Payment Rail & Order Summary */}
        <div className="lg:col-span-5 space-y-5">
          <div className="rounded-2xl bg-slate-900 border border-slate-800 p-5 space-y-5">
            <h3 className="font-bold text-white text-base">Select Payment Method</h3>

            {/* Payment Rail Options */}
            <div className="space-y-3">
              {/* Option 1: Family Wallet */}
              <div
                onClick={() => setPaymentMethod('FAMILY_WALLET')}
                className={`p-4 rounded-xl border cursor-pointer transition ${
                  paymentMethod === 'FAMILY_WALLET'
                    ? 'bg-amber-500/10 border-amber-500'
                    : 'bg-slate-850 border-slate-800 hover:border-slate-700'
                }`}
              >
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-3">
                    <div className="p-2 rounded-lg bg-amber-500/20 text-amber-400">
                      <Wallet size={20} />
                    </div>
                    <div>
                      <h4 className="font-bold text-white text-sm">Family Wallet</h4>
                      <p className="text-xs text-slate-400">Instant checkout • Zero fees</p>
                    </div>
                  </div>
                  <input
                    type="radio"
                    name="paymentMethod"
                    id="payment-family-wallet"
                    checked={paymentMethod === 'FAMILY_WALLET'}
                    onChange={() => setPaymentMethod('FAMILY_WALLET')}
                    className="mt-1 text-amber-500 focus:ring-amber-500"
                  />
                </div>

                {walletBalance !== null && (
                  <div className="mt-3 pt-3 border-t border-slate-800/80 flex items-center justify-between text-xs">
                    <span className="text-slate-400">Available Balance:</span>
                    <span
                      className={`font-mono font-bold ${
                        walletBalance >= totalAmount ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      ₦{walletBalance.toLocaleString()}
                    </span>
                  </div>
                )}

                {hasInsufficientWallet && (
                  <div className="mt-2 p-2 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs">
                    Insufficient balance for this order. Please select Paystack or top up your wallet in Fees & Finance.
                  </div>
                )}
              </div>

              {/* Option 2: Paystack Gateway (Mode A Gross-Up) */}
              <div
                onClick={() => setPaymentMethod('GATEWAY_ONLINE')}
                className={`p-4 rounded-xl border cursor-pointer transition ${
                  paymentMethod === 'GATEWAY_ONLINE'
                    ? 'bg-amber-500/10 border-amber-500'
                    : 'bg-slate-850 border-slate-800 hover:border-slate-700'
                }`}
              >
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-3">
                    <div className="p-2 rounded-lg bg-blue-500/20 text-blue-400">
                      <CreditCard size={20} />
                    </div>
                    <div>
                      <h4 className="font-bold text-white text-sm">Paystack Online Payment</h4>
                      <p className="text-xs text-slate-400">Debit card, USSD, or Bank Transfer</p>
                    </div>
                  </div>
                  <input
                    type="radio"
                    name="paymentMethod"
                    id="payment-gateway-online"
                    checked={paymentMethod === 'GATEWAY_ONLINE'}
                    onChange={() => setPaymentMethod('GATEWAY_ONLINE')}
                    className="mt-1 text-amber-500 focus:ring-amber-500"
                  />
                </div>

                {paymentMethod === 'GATEWAY_ONLINE' && (
                  <div className="mt-3 pt-3 border-t border-slate-800/80 space-y-1 text-xs text-slate-400">
                    <div className="flex justify-between">
                      <span>Store Items:</span>
                      <span className="font-mono text-slate-200">₦{totalAmount.toLocaleString()}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Paystack Processing Fee:</span>
                      <span className="font-mono text-slate-200">₦{gatewayBreakdown.fee.toLocaleString()}</span>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Price Summary */}
            <div className="pt-4 border-t border-slate-800 space-y-2">
              <div className="flex justify-between text-xs text-slate-400">
                <span>Items Subtotal</span>
                <span className="font-mono text-slate-200">₦{totalAmount.toLocaleString()}</span>
              </div>

              {paymentMethod === 'GATEWAY_ONLINE' && (
                <div className="flex justify-between text-xs text-slate-400">
                  <span>Payment Gateway Surcharge</span>
                  <span className="font-mono text-slate-200">₦{gatewayBreakdown.fee.toLocaleString()}</span>
                </div>
              )}

              <div className="flex justify-between text-base font-extrabold text-white pt-2 border-t border-slate-800">
                <span>Total Payable</span>
                <span className="font-mono text-amber-400 text-lg">
                  ₦
                  {paymentMethod === 'GATEWAY_ONLINE'
                    ? gatewayBreakdown.total.toLocaleString()
                    : totalAmount.toLocaleString()}
                </span>
              </div>
            </div>

            {/* Checkout Action */}
            <button
              type="button"
              id="confirm-checkout-btn"
              disabled={isSubmitting || hasInsufficientWallet}
              onClick={handleCheckout}
              className="w-full flex items-center justify-center gap-2 py-3 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-black text-sm transition disabled:opacity-50 shadow-xl shadow-amber-500/10"
            >
              <Lock size={16} />
              <span>{isSubmitting ? 'Processing Order...' : 'Pay & Generate Collection PIN'}</span>
            </button>

            <p className="text-[11px] text-center text-slate-500">
              Upon successful payment, you will receive a secure 6-digit PIN required for collection.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
