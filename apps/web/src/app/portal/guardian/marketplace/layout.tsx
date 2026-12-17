'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ShoppingBag, ShoppingCart, Clock, Store } from 'lucide-react';
import { MarketplaceCartProvider, useMarketplaceCart } from '@/components/marketplace/marketplace-cart-context';

function MarketplaceHeaderNav() {
  const pathname = usePathname();
  const { totalCount, totalAmount } = useMarketplaceCart();

  const isStore = pathname === '/portal/guardian/marketplace' || pathname.startsWith('/portal/guardian/marketplace/product');
  const isOrders = pathname.startsWith('/portal/guardian/marketplace/orders');
  const isCart = pathname === '/portal/guardian/marketplace/cart';

  return (
    <div className="flex items-center justify-between pb-4 border-b border-slate-800">
      <div className="flex items-center gap-2">
        <Link
          href="/portal/guardian/marketplace"
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition ${
            isStore
              ? 'bg-amber-500 text-slate-950 font-bold'
              : 'text-slate-400 hover:text-white hover:bg-slate-800'
          }`}
        >
          <Store size={16} />
          <span>School Store</span>
        </Link>

        <Link
          href="/portal/guardian/marketplace/orders"
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition ${
            isOrders
              ? 'bg-amber-500 text-slate-950 font-bold'
              : 'text-slate-400 hover:text-white hover:bg-slate-800'
          }`}
        >
          <Clock size={16} />
          <span>My Orders</span>
        </Link>
      </div>

      <Link
        href="/portal/guardian/marketplace/cart"
        id="guardian-cart-nav-btn"
        className={`flex items-center gap-2.5 px-4 py-2 rounded-xl text-sm font-bold border transition ${
          isCart
            ? 'bg-amber-500/20 border-amber-500 text-amber-400'
            : 'bg-slate-900 border-slate-800 text-slate-200 hover:border-slate-700'
        }`}
      >
        <ShoppingCart size={18} className="text-amber-400" />
        <span>Cart</span>
        {totalCount > 0 && (
          <span className="px-2 py-0.5 rounded-full bg-amber-500 text-slate-950 font-mono text-xs font-black">
            {totalCount}
          </span>
        )}
      </Link>
    </div>
  );
}

export default function GuardianMarketplaceLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <MarketplaceCartProvider>
      <div className="space-y-6">
        <MarketplaceHeaderNav />
        {children}
      </div>
    </MarketplaceCartProvider>
  );
}
