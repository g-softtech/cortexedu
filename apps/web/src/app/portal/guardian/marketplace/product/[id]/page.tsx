'use client';

import React, { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useAuth } from '@/context/auth-context';
import { usePortal } from '@/context/portal-context';
import { useMarketplaceCart } from '@/components/marketplace/marketplace-cart-context';
import { apiFetch } from '@/lib/api-client';
import {
  ArrowLeft,
  ShoppingBag,
  ShoppingCart,
  User,
  CheckCircle2,
  AlertTriangle,
  Plus,
  Minus,
  Sparkles,
  ShieldCheck,
} from 'lucide-react';
import { MarketProduct, MarketProductVariant } from '@/components/marketplace/marketplace-types';
import { WardSummary } from '@/context/portal-context';

export default function GuardianProductDetailPage() {
  const params = useParams();
  const router = useRouter();
  const productId = params?.id as string;

  const { user, activeWorkspace } = useAuth();
  const { activeContext, selectedWard } = usePortal();
  const schoolId = activeContext?.activeSchool?.id || activeWorkspace?.schoolId || user?.schoolId || '';
  const contextWards: WardSummary[] = activeContext?.guardianData?.wards || [];
  const [localWards, setLocalWards] = useState<WardSummary[]>([]);
  const wards = localWards.length > 0 ? localWards : contextWards;
  const { addItem, totalCount } = useMarketplaceCart();

  const [product, setProduct] = useState<MarketProduct | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // User selections
  const [selectedVariantId, setSelectedVariantId] = useState<string>('');
  const [selectedWardId, setSelectedWardId] = useState<string>(selectedWard?.wardId || (wards[0]?.wardId || ''));
  const [quantity, setQuantity] = useState(1);
  const [addedSuccess, setAddedSuccess] = useState(false);

  useEffect(() => {
    if (contextWards.length > 0) {
      setLocalWards(contextWards);
    } else if (schoolId) {
      apiFetch(`api/v1/portal/context?role=GUARDIAN&schoolId=${schoolId}`).then((r) => {
        if (r.success && r.data?.activeContext?.guardianData?.wards) {
          setLocalWards(r.data.activeContext.guardianData.wards);
        }
      });
    }
  }, [contextWards, schoolId]);

  useEffect(() => {
    if (!selectedWardId && wards.length > 0) {
      setSelectedWardId(wards[0].wardId);
    }
  }, [wards, selectedWardId]);

  useEffect(() => {
    if (productId && schoolId) {
      setLoading(true);
      apiFetch(`api/v1/marketplace/guardian/catalog/${productId}?schoolId=${schoolId}`)
        .then((res) => {
          if (res.success && res.data) {
            setProduct(res.data);
            const vars = res.data.variants || [];
            if (vars.length > 0) {
              const defaultVar = vars.find((v: any) => v.isDefault) || vars[0];
              setSelectedVariantId(defaultVar.id);
            }
          } else {
            setError(res.message || 'Product not found');
          }
        })
        .catch((err) => setError(err.message || 'Failed to load product'))
        .finally(() => setLoading(false));
    }
  }, [productId, schoolId]);

  const activeVariant: MarketProductVariant | undefined = useMemo(() => {
    if (!product || !product.variants) return undefined;
    return product.variants.find((v) => v.id === selectedVariantId) || product.variants[0];
  }, [product, selectedVariantId]);

  const currentPrice = useMemo(() => {
    if (!product) return 0;
    if (activeVariant) {
      return activeVariant.priceOverride ?? activeVariant.effectivePrice ?? product.basePrice;
    }
    return product.basePrice;
  }, [product, activeVariant]);

  const availableStock = useMemo(() => {
    if (activeVariant) {
      if (typeof (activeVariant as any).availableStock === 'number') return (activeVariant as any).availableStock;
      if (typeof (activeVariant as any).stockOnHand === 'number') return (activeVariant as any).stockOnHand;
      if (typeof (activeVariant as any).quantityOnHand === 'number') return (activeVariant as any).quantityOnHand;
      const inv = product?.inventory?.find((i: any) => i.variantId === activeVariant.id);
      if (inv) return Math.max(0, (inv.quantityOnHand || 0) - (inv.quantityReserved || 0));
    }
    const baseInv = product?.inventory?.find((i: any) => !i.variantId);
    if (baseInv) return Math.max(0, (baseInv.quantityOnHand || 0) - (baseInv.quantityReserved || 0));
    return (product as any)?.availableStock ?? (product as any)?.totalStockOnHand ?? 99;
  }, [activeVariant, product]);

  const chosenWard = useMemo(() => {
    return wards.find((w: WardSummary) => w.wardId === selectedWardId) || wards[0];
  }, [wards, selectedWardId]);

  const handleAddToCart = () => {
    const wardToUse = chosenWard || wards[0];
    if (!product || !activeVariant || !wardToUse) return;

    addItem({
      id: `${activeVariant.id}_${wardToUse.wardId}`,
      productId: product.id,
      productTitle: product.title,
      variantId: activeVariant.id,
      variantTitle: activeVariant.name,
      sku: activeVariant.sku,
      unitPrice: currentPrice,
      quantity,
      targetStudentId: wardToUse.wardId,
      targetStudentName: `${wardToUse.firstName} ${wardToUse.lastName}`,
      targetStudentClass: wardToUse.enrollment?.class?.name,
    });

    setAddedSuccess(true);
    setTimeout(() => setAddedSuccess(false), 2500);
  };

  if (loading) {
    return (
      <div className="p-12 text-center text-slate-400">
        Loading product details...
      </div>
    );
  }

  if (error || !product) {
    return (
      <div className="p-8 rounded-2xl bg-slate-900 border border-slate-800 text-center space-y-4">
        <AlertTriangle size={36} className="mx-auto text-rose-400" />
        <h3 className="text-lg font-bold text-white">{error || 'Product not found'}</h3>
        <Link
          href="/portal/guardian/marketplace"
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-800 text-slate-200 text-sm font-semibold"
        >
          <ArrowLeft size={16} />
          <span>Back to Store</span>
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      {/* Back button */}
      <div>
        <Link
          href="/portal/guardian/marketplace"
          className="inline-flex items-center gap-2 text-xs font-semibold text-slate-400 hover:text-white transition"
        >
          <ArrowLeft size={14} />
          <span>Back to Catalog</span>
        </Link>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-8 bg-slate-900 border border-slate-800 rounded-3xl p-6 md:p-8">
        {/* Left Column: Visual Display */}
        <div className="flex flex-col items-center justify-center p-8 rounded-2xl bg-slate-950/60 border border-slate-800/80 text-center space-y-4">
          <div className="w-32 h-32 rounded-3xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-400">
            <ShoppingBag size={56} />
          </div>
          <div>
            <span className="text-xs font-mono uppercase tracking-wider text-slate-500">
              {product.category?.name || 'School Supply'}
            </span>
            <h2 className="text-xl font-black text-white mt-1">{product.title}</h2>
          </div>
        </div>

        {/* Right Column: Order Configuration */}
        <div className="space-y-5">
          <div>
            <div className="flex items-center justify-between">
              <span className="text-xs font-mono text-slate-400">SKU: {activeVariant?.sku || 'STD'}</span>
              {availableStock > 0 ? (
                <span className="text-xs px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400 font-mono font-semibold">
                  {availableStock > 5 ? 'In Stock' : `Only ${availableStock} Left`}
                </span>
              ) : (
                <span className="text-xs px-2.5 py-0.5 rounded-full bg-rose-500/20 text-rose-400 font-mono font-semibold">
                  Out of Stock
                </span>
              )}
            </div>

            <div className="mt-2 text-3xl font-extrabold font-mono text-amber-400">
              ₦{Number(currentPrice).toLocaleString()}
            </div>
          </div>

          {product.description && (
            <p className="text-xs text-slate-300 leading-relaxed">
              {product.description}
            </p>
          )}

          {/* Variant Selector */}
          {product.variants && product.variants.length > 0 && (
            <div className="space-y-2">
              <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider">
                Select Option / Size
              </label>
              <div className="flex flex-wrap gap-2">
                {product.variants.map((v) => {
                  const isSelected = v.id === selectedVariantId;
                  const vPrice = v.priceOverride ?? v.effectivePrice ?? product.basePrice;
                  return (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => {
                        setSelectedVariantId(v.id);
                        setQuantity(1);
                      }}
                      className={`px-3 py-2 rounded-xl text-xs font-semibold border transition ${
                        isSelected
                          ? 'bg-amber-500 text-slate-950 border-amber-500 font-bold'
                          : 'bg-slate-850 border-slate-700 text-slate-300 hover:border-slate-500'
                      }`}
                    >
                      <span>{v.name}</span>
                      {v.priceOverride && (
                        <span className="ml-1 opacity-80 text-[10px]">
                          (₦{Number(vPrice).toLocaleString()})
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Linked Ward Assignment (Anti-IDOR Enforced) */}
          <div className="space-y-2">
            <label className="block text-xs font-semibold text-amber-400 uppercase tracking-wider flex items-center gap-1.5">
              <ShieldCheck size={14} />
              <span>Assign to Ward (Mandatory) *</span>
            </label>
            <select
              id="product-ward-assignment-select"
              value={selectedWardId}
              onChange={(e) => setSelectedWardId(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl bg-slate-800 border border-slate-700 text-white text-xs font-semibold focus:outline-none focus:border-amber-500 transition"
            >
              {wards.map((w: WardSummary) => (
                <option key={w.wardId} value={w.wardId}>
                  {w.firstName} {w.lastName} ({w.enrollment?.class?.name || 'Class'})
                </option>
              ))}
            </select>
            <p className="text-[11px] text-slate-400">
              Purchases are assigned directly to your ward for school recordkeeping and fulfillment tracking.
            </p>
          </div>

          {/* Quantity Controls & Add to Cart */}
          <div className="pt-4 border-t border-slate-800 space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
                Quantity
              </span>
              <div className="flex items-center gap-3 bg-slate-800 rounded-xl p-1 border border-slate-700">
                <button
                  type="button"
                  disabled={quantity <= 1}
                  onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                  className="p-1 rounded-lg hover:bg-slate-700 text-slate-300 disabled:opacity-30 transition"
                >
                  <Minus size={14} />
                </button>
                <span className="w-8 text-center font-mono font-bold text-white text-sm">
                  {quantity}
                </span>
                <button
                  type="button"
                  disabled={quantity >= availableStock}
                  onClick={() => setQuantity((q) => Math.min(availableStock, q + 1))}
                  className="p-1 rounded-lg hover:bg-slate-700 text-slate-300 disabled:opacity-30 transition"
                >
                  <Plus size={14} />
                </button>
              </div>
            </div>

            <div className="flex items-center gap-3">
              <button
                type="button"
                id="add-to-cart-submit-btn"
                disabled={availableStock <= 0 || (!selectedWardId && !chosenWard)}
                onClick={handleAddToCart}
                className="flex-1 flex items-center justify-center gap-2 py-3 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-sm transition disabled:opacity-50 shadow-lg shadow-amber-500/10"
              >
                <ShoppingCart size={18} />
                <span>
                  {addedSuccess
                    ? 'Added to Cart!'
                    : `Add to Cart • ₦${(currentPrice * quantity).toLocaleString()}`}
                </span>
              </button>

              <Link
                href="/portal/guardian/marketplace/cart"
                id="view-cart-link-btn"
                className="px-4 py-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold transition flex items-center gap-1.5"
              >
                <span>Cart ({totalCount})</span>
              </Link>
            </div>

            {addedSuccess && (
              <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-xs flex items-center gap-2">
                <CheckCircle2 size={16} />
                <span>Item successfully added for {chosenWard?.firstName}!</span>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
