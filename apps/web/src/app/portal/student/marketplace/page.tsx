'use client';

import React from 'react';
import Link from 'next/link';
import { ShieldAlert, ArrowLeft, Lock, ShoppingBag } from 'lucide-react';

export default function StudentMarketplaceDisabledPage() {
  return (
    <div className="min-h-[60vh] flex items-center justify-center p-4">
      <div className="max-w-md w-full rounded-3xl bg-slate-900 border border-slate-800 p-8 shadow-2xl text-center space-y-6">
        <div className="w-16 h-16 rounded-2xl bg-rose-500/10 border border-rose-500/20 text-rose-400 flex items-center justify-center mx-auto">
          <Lock size={32} />
        </div>

        <div className="space-y-2">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-rose-500/10 text-rose-400 text-xs font-mono font-semibold">
            <ShieldAlert size={14} />
            <span>403 Access Forbidden</span>
          </div>

          <h2 className="text-xl font-bold text-white">
            Marketplace Access Disabled
          </h2>

          <p className="text-xs text-slate-400 leading-relaxed">
            Direct student marketplace purchasing and catalog browsing are strictly disabled by school policy.
            Please request your authorized parent or guardian to purchase school uniforms, books, and supplies through their <strong>Guardian Portal</strong>.
          </p>
        </div>

        <div className="p-4 rounded-xl bg-slate-950/60 border border-slate-800 text-xs text-slate-500 font-mono">
          Policy Code: STUDENT_MARKETPLACE_ACCESS_DISABLED
        </div>

        <Link
          href="/portal/student"
          className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-bold text-xs transition"
        >
          <ArrowLeft size={16} />
          <span>Return to Student Overview</span>
        </Link>
      </div>
    </div>
  );
}
