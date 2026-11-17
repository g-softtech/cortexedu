'use client';

import React, { useRef } from 'react';
import { X, Printer, Building2, Calendar, FileText, User, ShieldCheck, Download } from 'lucide-react';
import { formatCurrency, formatDate } from './ReceiptPrintModal';

export interface CreditNoteData {
  id: string;
  creditNoteNumber: string;
  amount: number | string;
  currency: string;
  reason: string;
  status: 'ISSUED' | 'VOIDED';
  notes?: string | null;
  issuedAt?: string | null;
  createdAt: string;
  voidedAt?: string | null;
  voidReason?: string | null;
  invoiceId: string;
  studentId: string;
  invoice?: {
    invoiceNumber: string;
    totalAmount: number | string;
    balanceRemaining: number | string;
  } | null;
  student?: {
    firstName: string;
    lastName: string;
    studentNumber: string;
  } | null;
  campus?: {
    name: string;
  } | null;
  school?: {
    name: string;
  } | null;
}

interface CreditNotePrintModalProps {
  isOpen: boolean;
  onClose: () => void;
  creditNote: CreditNoteData | null;
}

export function CreditNotePrintModal({
  isOpen,
  onClose,
  creditNote,
}: CreditNotePrintModalProps) {
  const printRef = useRef<HTMLDivElement>(null);

  if (!isOpen || !creditNote) return null;

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 overflow-y-auto">
      <div className="relative w-full max-w-2xl rounded-xl border border-border bg-card text-card-foreground shadow-2xl p-6 sm:p-8 animate-in fade-in zoom-in-95 duration-150">
        {/* Top Controls */}
        <div className="flex items-center justify-between border-b border-border pb-4 mb-6">
          <div className="flex items-center gap-2">
            <span className="font-mono text-sm font-bold text-foreground">
              {creditNote.creditNoteNumber}
            </span>
            {creditNote.status === 'ISSUED' ? (
              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-emerald-500/10 text-emerald-500 border border-emerald-500/20">
                ISSUED
              </span>
            ) : (
              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-destructive/10 text-destructive border border-destructive/20">
                VOIDED
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              id="btn-download-credit-note-pdf"
              onClick={async () => {
                try {
                  const token = localStorage.getItem('schoolos_token') || sessionStorage.getItem('schoolos_token');
                  const res = await fetch(`http://localhost:3005/api/v1/finance/credit-notes/${creditNote.id}/pdf`, {
                    headers: { Authorization: `Bearer ${token}` },
                  });
                  if (!res.ok) throw new Error('Failed to generate PDF');
                  const blob = await res.blob();
                  const url = window.URL.createObjectURL(blob);
                  const a = document.createElement('a');
                  a.href = url;
                  a.download = `CreditNote-${creditNote.creditNoteNumber}.pdf`;
                  document.body.appendChild(a);
                  a.click();
                  window.URL.revokeObjectURL(url);
                  document.body.removeChild(a);
                } catch (err: any) {
                  alert('PDF Download Error: ' + err.message);
                }
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-secondary text-secondary-foreground hover:bg-secondary/80 transition-colors shadow-sm"
            >
              <Download className="h-3.5 w-3.5" />
              Download PDF
            </button>
            <button
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-primary text-primary-foreground hover:bg-primary/90 transition-colors shadow-sm"
            >
              <Printer className="h-3.5 w-3.5" />
              Print Credit Note
            </button>
            <button
              onClick={onClose}
              className="rounded-md p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground transition-colors"
              aria-label="Close"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Printable Document Container */}
        <div
          ref={printRef}
          id="credit-note-print-document"
          className="rounded-lg border border-border bg-background p-6 sm:p-8 text-foreground shadow-sm space-y-6"
        >
          {/* Header */}
          <div className="flex items-start justify-between border-b border-border pb-6">
            <div>
              <div className="flex items-center gap-2 mb-1">
                <div className="h-7 w-7 rounded bg-primary text-primary-foreground flex items-center justify-center font-bold text-sm">
                  S2
                </div>
                <h1 className="text-xl font-bold tracking-tight text-foreground">
                  {creditNote.school?.name || 'SchoolOS Education System'}
                </h1>
              </div>
              <p className="text-xs text-muted-foreground flex items-center gap-1">
                <Building2 className="h-3.5 w-3.5" />
                {creditNote.campus?.name || 'Main Campus'}
              </p>
            </div>
            <div className="text-right">
              <span className="inline-block text-xs font-mono font-bold uppercase tracking-wider text-primary bg-primary/10 px-2 py-0.5 rounded mb-1">
                OFFICIAL CREDIT NOTE
              </span>
              <div className="font-mono text-base font-bold text-foreground">
                {creditNote.creditNoteNumber}
              </div>
              <p className="text-[11px] text-muted-foreground flex items-center justify-end gap-1 mt-0.5">
                <Calendar className="h-3 w-3" />
                {formatDate(creditNote.issuedAt || creditNote.createdAt)}
              </p>
            </div>
          </div>

          {/* Student & Invoice Context */}
          <div className="grid grid-cols-2 gap-4 text-xs">
            <div className="rounded-md border border-border/60 bg-muted/30 p-3 space-y-1">
              <span className="text-muted-foreground font-medium block">Credited Student / Debtor:</span>
              <div className="font-semibold text-foreground text-sm">
                {creditNote.student
                  ? `${creditNote.student.firstName} ${creditNote.student.lastName}`
                  : 'N/A'}
              </div>
              <div className="font-mono text-[11px] text-muted-foreground">
                Student ID: {creditNote.student?.studentNumber || 'N/A'}
              </div>
            </div>

            <div className="rounded-md border border-border/60 bg-muted/30 p-3 space-y-1">
              <span className="text-muted-foreground font-medium block">Applied Against Invoice:</span>
              <div className="font-mono font-semibold text-foreground text-sm">
                {creditNote.invoice?.invoiceNumber || creditNote.invoiceId}
              </div>
              <div className="text-[11px] text-muted-foreground">
                Original Invoiced Total: {creditNote.invoice ? formatCurrency(Number(creditNote.invoice.totalAmount), creditNote.currency) : 'N/A'}
              </div>
            </div>
          </div>

          {/* Credit Amount Breakdown Table */}
          <div className="rounded-md border border-border overflow-hidden">
            <table className="w-full text-left text-xs">
              <thead className="bg-muted/50 border-b border-border text-muted-foreground font-medium">
                <tr>
                  <th className="px-4 py-2.5">Credit Description & Justification</th>
                  <th className="px-4 py-2.5">GL Posting Classification</th>
                  <th className="px-4 py-2.5 text-right">Credit Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                <tr>
                  <td className="px-4 py-3">
                    <div className="font-semibold text-foreground">{creditNote.reason}</div>
                    {creditNote.notes && (
                      <div className="text-[11px] text-muted-foreground mt-0.5">{creditNote.notes}</div>
                    )}
                  </td>
                  <td className="px-4 py-3 text-muted-foreground">
                    Debit Revenue (4010) / Credit AR (1200)
                  </td>
                  <td className="px-4 py-3 text-right font-bold text-foreground">
                    {formatCurrency(Number(creditNote.amount), creditNote.currency)}
                  </td>
                </tr>
              </tbody>
              <tfoot className="bg-muted/30 font-bold border-t border-border">
                <tr>
                  <td colSpan={2} className="px-4 py-2.5 text-right text-foreground">
                    Total Credit Applied:
                  </td>
                  <td className="px-4 py-2.5 text-right text-foreground text-sm">
                    {formatCurrency(Number(creditNote.amount), creditNote.currency)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>

          {/* Voided Alert Banner if Voided */}
          {creditNote.status === 'VOIDED' && (
            <div className="rounded-md border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive">
              <div className="font-semibold">NOTICE: THIS CREDIT NOTE HAS BEEN FORMALLY VOIDED</div>
              <p className="mt-0.5">
                Voided on {formatDate(creditNote.voidedAt || '')}. Reason: {creditNote.voidReason || 'Administrative cancellation'}. Compensating General Ledger reversal posted.
              </p>
            </div>
          )}

          {/* Footer & Signature Block */}
          <div className="pt-6 border-t border-border flex items-end justify-between text-xs text-muted-foreground">
            <div className="space-y-1">
              <div className="flex items-center gap-1.5 font-medium text-foreground">
                <ShieldCheck className="h-4 w-4 text-emerald-500" />
                Verified & Seeded in General Ledger
              </div>
              <p className="text-[10px]">
                Generated by SchoolOS Finance Core 2.0. Computer generated document requiring no physical seal.
              </p>
            </div>
            <div className="text-right">
              <div className="h-10 border-b border-foreground/40 w-44 mb-1" />
              <span className="font-medium text-foreground">Authorized Bursar Signature</span>
            </div>
          </div>
        </div>

        {/* Footer Close */}
        <div className="flex justify-end pt-4 border-t border-border mt-4">
          <button
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium rounded-md border border-input bg-background hover:bg-accent text-foreground transition-colors"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
