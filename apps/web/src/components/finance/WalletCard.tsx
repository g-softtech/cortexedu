'use client';

import React from 'react';
import { FamilyWalletRecord, formatCurrency, formatDate } from './finance-types';
import { WalletStatusBadge } from './WalletStatusBadge';
import {
  Wallet,
  ArrowDownLeft,
  ArrowUpRight,
  Receipt,
  History,
  Users,
  Phone,
  Mail,
  ShieldCheck,
  AlertCircle,
} from 'lucide-react';

interface Props {
  wallet: FamilyWalletRecord;
  onTopUp: (wallet: FamilyWalletRecord) => void;
  onSpend: (wallet: FamilyWalletRecord) => void;
  onWithdraw: (wallet: FamilyWalletRecord) => void;
  onViewTransactions: (wallet: FamilyWalletRecord) => void;
  onStatusChange?: (wallet: FamilyWalletRecord, newStatus: 'ACTIVE' | 'SUSPENDED' | 'CLOSED') => void;
}

export function WalletCard({
  wallet,
  onTopUp,
  onSpend,
  onWithdraw,
  onViewTransactions,
  onStatusChange,
}: Props) {
  const rawWards = (wallet.guardian as any)?.wards || (wallet.guardian as any)?.students || (wallet as any)?.eligibleWards || [];
  const wards = rawWards.map((w: any) => w.student || w);
  const balanceNum = typeof wallet.balance === 'string' ? parseFloat(wallet.balance) : wallet.balance;
  const isSuspended = wallet.status === 'SUSPENDED';
  const isClosed = wallet.status === 'CLOSED';

  return (
    <div
      data-testid={`wallet-card-${wallet.id}`}
      id={`wallet-card-${wallet.id}`}
      className="group relative flex flex-col justify-between rounded-xl border border-border bg-card p-5 shadow-sm transition-all hover:shadow-md hover:border-amber-500/40"
      style={{
        background: 'linear-gradient(180deg, rgba(15, 23, 42, 0.6) 0%, rgba(10, 25, 46, 0.8) 100%)',
      }}
    >
      <div>
        {/* Card Header: Wallet Number & Status */}
        <div className="flex items-center justify-between gap-2 pb-3 border-b border-border/50">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-500/10 text-amber-500 border border-amber-500/20">
              <Wallet size={16} />
            </div>
            <div>
              <span className="font-mono text-xs font-bold text-foreground tracking-wide">
                {wallet.walletNumber}
              </span>
              <span className="block text-[10px] text-muted-foreground">
                Opened {formatDate(wallet.createdAt)}
              </span>
            </div>
          </div>
          <WalletStatusBadge status={wallet.status} />
        </div>

        {/* Guardian Profile */}
        <div className="mt-3.5 space-y-1">
          <h3 className="text-sm font-bold text-foreground">
            {wallet.guardian?.firstName} {wallet.guardian?.lastName}
          </h3>
          <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
            {wallet.guardian?.phone && (
              <span className="flex items-center gap-1">
                <Phone size={12} className="text-muted-foreground/70" />
                {wallet.guardian.phone}
              </span>
            )}
            {wallet.guardian?.email && (
              <span className="flex items-center gap-1">
                <Mail size={12} className="text-muted-foreground/70" />
                {wallet.guardian.email}
              </span>
            )}
          </div>
        </div>

        {/* Stored-Value Balance Banner (Gold Accent) */}
        <div className="mt-4 rounded-lg bg-amber-950/20 border border-amber-500/30 p-3">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-amber-400/80">
            Stored-Value Balance
          </span>
          <div
            className="text-2xl font-black tracking-tight mt-0.5"
            style={{ color: '#D2AD36' }}
            data-testid={`wallet-balance-${wallet.id}`}
          >
            {formatCurrency(balanceNum)}
          </div>
          <span className="text-[10px] text-muted-foreground">
            Guaranteed customer deposit (GL Account 2050)
          </span>
        </div>

        {/* Eligible Wards */}
        <div className="mt-3.5">
          <div className="flex items-center justify-between text-xs text-muted-foreground mb-1.5">
            <span className="flex items-center gap-1 font-medium">
              <Users size={12} />
              Eligible Wards ({wards.length})
            </span>
          </div>
          <div className="flex flex-wrap gap-1.5 max-h-20 overflow-y-auto">
            {wards.length > 0 ? (
              wards.map((ward: any) => (
                <span
                  key={ward.id}
                  className="inline-flex items-center gap-1 rounded-md bg-muted/60 px-2 py-0.5 text-[11px] font-medium text-foreground border border-border/40"
                  title={`ID: ${ward.studentNumber}`}
                >
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                  {ward.firstName} {ward.lastName}
                  <span className="text-muted-foreground text-[10px]">({ward.studentNumber})</span>
                </span>
              ))
            ) : (
              <span className="text-[11px] text-muted-foreground italic">
                No active wards linked via StudentGuardian
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Action Footer */}
      <div className="mt-5 pt-3 border-t border-border/50">
        <div className="grid grid-cols-2 gap-2">
          {/* Top Up Button */}
          <button
            data-testid={`btn-topup-${wallet.id}`}
            id={`btn-topup-${wallet.id}`}
            onClick={() => onTopUp(wallet)}
            disabled={isClosed || isSuspended}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold transition shadow-sm disabled:opacity-50 disabled:cursor-not-allowed"
            style={{
              backgroundColor: '#D2AD36',
              color: '#0A192E',
            }}
          >
            <ArrowDownLeft size={14} />
            Top-Up
          </button>

          {/* Pay Invoice Button */}
          <button
            data-testid={`btn-spend-${wallet.id}`}
            id={`btn-spend-${wallet.id}`}
            onClick={() => onSpend(wallet)}
            disabled={isClosed || isSuspended || balanceNum <= 0}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold transition shadow-sm bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Receipt size={14} />
            Pay Invoice
          </button>
        </div>

        <div className="mt-2 flex items-center justify-between gap-2">
          {/* Withdraw Button */}
          <button
            data-testid={`btn-withdraw-${wallet.id}`}
            id={`btn-withdraw-${wallet.id}`}
            onClick={() => onWithdraw(wallet)}
            disabled={isClosed || isSuspended || balanceNum <= 0}
            className="inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground hover:text-foreground transition disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <ArrowUpRight size={13} />
            Withdraw
          </button>

          {/* Ledger / History Button */}
          <button
            data-testid={`btn-view-tx-${wallet.id}`}
            id={`btn-view-tx-${wallet.id}`}
            onClick={() => onViewTransactions(wallet)}
            className="inline-flex items-center gap-1 text-[11px] font-medium text-indigo-400 hover:text-indigo-300 transition"
          >
            <History size={13} />
            Audit Ledger
          </button>
        </div>
      </div>
    </div>
  );
}

