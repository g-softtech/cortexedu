'use client';

import React from 'react';
import { WalletTransactionRecord, formatCurrency, formatDate } from './finance-types';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Receipt,
  FileText,
  Clock,
  CheckCircle2,
  XCircle,
  HelpCircle,
} from 'lucide-react';

interface Props {
  transactions: WalletTransactionRecord[];
  loading?: boolean;
}

export function WalletTransactionsTable({ transactions, loading }: Props) {
  if (loading) {
    return (
      <div className="py-12 text-center text-xs text-muted-foreground">
        Loading transaction audit trail...
      </div>
    );
  }

  if (transactions.length === 0) {
    return (
      <div className="py-12 text-center text-xs text-muted-foreground rounded-lg border border-dashed border-border p-6">
        No wallet transactions recorded yet.
      </div>
    );
  }

  return (
    <div className="overflow-x-auto rounded-lg border border-border bg-card">
      <table className="w-full text-left text-xs">
        <thead className="bg-muted/50 text-[11px] uppercase font-semibold text-muted-foreground border-b border-border">
          <tr>
            <th className="px-4 py-3">Tx Number</th>
            <th className="px-4 py-3">Date</th>
            <th className="px-4 py-3">Type</th>
            <th className="px-4 py-3 text-right">Amount</th>
            <th className="px-4 py-3 text-right">Post Balance</th>
            <th className="px-4 py-3">Channel / Reference</th>
            <th className="px-4 py-3">Linked Record</th>
            <th className="px-4 py-3 text-center">Status</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border/60">
          {transactions.map((tx) => {
            const isCredit = tx.direction === 'CREDIT';
            const numAmount = typeof tx.amount === 'string' ? parseFloat(tx.amount) : tx.amount;
            const postBalance = typeof tx.balanceAfter === 'string' ? parseFloat(tx.balanceAfter) : tx.balanceAfter;

            return (
              <tr
                key={tx.id}
                data-testid={`tx-row-${tx.id}`}
                className="hover:bg-muted/30 transition-colors"
              >
                {/* Tx Number */}
                <td className="px-4 py-3 font-mono font-bold text-foreground whitespace-nowrap">
                  {tx.transactionNumber}
                </td>

                {/* Date */}
                <td className="px-4 py-3 text-muted-foreground whitespace-nowrap">
                  {formatDate(tx.createdAt)}
                </td>

                {/* Type Badge */}
                <td className="px-4 py-3 whitespace-nowrap">
                  {tx.type === 'CREDIT_TOPUP' && (
                    <span className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                      <ArrowDownLeft size={11} />
                      Top-Up
                    </span>
                  )}
                  {tx.type === 'DEBIT_INVOICE_PAYMENT' && (
                    <span className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-semibold bg-blue-500/10 text-blue-400 border border-blue-500/20">
                      <Receipt size={11} />
                      Invoice Settlement
                    </span>
                  )}
                  {tx.type === 'DEBIT_WITHDRAWAL' && (
                    <span className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-semibold bg-rose-500/10 text-rose-400 border border-rose-500/20">
                      <ArrowUpRight size={11} />
                      Withdrawal
                    </span>
                  )}
                  {tx.type === 'CREDIT_INVOICE_REFUND' && (
                    <span className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                      Refund Credit
                    </span>
                  )}
                  {tx.type === 'ADMIN_ADJUSTMENT' && (
                    <span className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-semibold bg-amber-500/10 text-amber-400 border border-amber-500/20">
                      Adjustment
                    </span>
                  )}
                  {tx.type === 'REVERSAL' && (
                    <span className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-semibold bg-red-500/10 text-red-400 border border-red-500/20">
                      Reversal
                    </span>
                  )}
                </td>

                {/* Amount */}
                <td
                  className={`px-4 py-3 text-right font-mono font-bold whitespace-nowrap ${
                    isCredit ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  {isCredit ? '+' : '-'}{formatCurrency(numAmount)}
                </td>

                {/* Post Balance */}
                <td className="px-4 py-3 text-right font-mono text-muted-foreground whitespace-nowrap">
                  {formatCurrency(postBalance)}
                </td>

                {/* Channel / Reference */}
                <td className="px-4 py-3 text-muted-foreground">
                  <div className="font-medium text-foreground">
                    {tx.paymentChannel || 'INTERNAL'}
                  </div>
                  {tx.reference && (
                    <div className="text-[10px] text-muted-foreground truncate max-w-[180px]">
                      {tx.reference}
                    </div>
                  )}
                </td>

                {/* Linked Record */}
                <td className="px-4 py-3 text-muted-foreground">
                  {tx.invoice ? (
                    <div className="flex items-center gap-1 font-mono text-[11px] text-blue-400">
                      <FileText size={11} />
                      {tx.invoice.invoiceNumber}
                    </div>
                  ) : tx.payment ? (
                    <div className="flex items-center gap-1 font-mono text-[11px] text-emerald-400">
                      <Receipt size={11} />
                      {tx.payment.paymentNumber}
                    </div>
                  ) : (
                    <span className="text-[11px] text-muted-foreground">—</span>
                  )}
                  {tx.student && (
                    <div className="text-[10px] text-slate-400 truncate max-w-[140px]">
                      {tx.student.firstName} {tx.student.lastName}
                    </div>
                  )}
                </td>

                {/* Status */}
                <td className="px-4 py-3 text-center whitespace-nowrap">
                  {tx.status === 'COMPLETED' ? (
                    <span className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold bg-emerald-500/10 text-emerald-400">
                      <CheckCircle2 size={10} />
                      Completed
                    </span>
                  ) : tx.status === 'FAILED' ? (
                    <span className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold bg-rose-500/10 text-rose-400">
                      <XCircle size={10} />
                      Failed
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold bg-amber-500/10 text-amber-400">
                      {tx.status}
                    </span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
