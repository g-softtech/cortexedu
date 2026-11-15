'use client';

import React, { useState, useEffect, useRef } from 'react';
import { apiFetch } from '@/lib/api-client';
import {
  X,
  FileMinus,
  AlertCircle,
  RefreshCw,
  Search,
  CheckCircle2,
  ChevronDown,
  User,
} from 'lucide-react';
import { formatCurrency, formatDate } from './finance-types';
import { InvoiceStatusBadge } from './InvoiceStatusBadge';

interface InvoiceSearchResult {
  id: string;
  invoiceNumber: string;
  status: any;
  totalAmount: number | string;
  paidAmount: number | string;
  balanceRemaining: number | string;
  dueDate?: string;
  student?: {
    id: string;
    studentNumber: string;
    firstName: string;
    lastName: string;
  };
  campus?: { id: string; name: string };
  academicYear?: { id: string; name: string };
  term?: { id: string; name: string };
}

interface CreateCreditNoteModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  schoolId: string;
  campusId?: string;
}

export function CreateCreditNoteModal({
  isOpen,
  onClose,
  onSuccess,
  schoolId,
  campusId,
}: CreateCreditNoteModalProps) {
  const [selectedInvoice, setSelectedInvoice] = useState<InvoiceSearchResult | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [invoices, setInvoices] = useState<InvoiceSearchResult[]>([]);
  const [loadingInvoices, setLoadingInvoices] = useState(false);
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [showSettled, setShowSettled] = useState(false);

  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const dropdownRef = useRef<HTMLDivElement>(null);

  // Close dropdown when clicking outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Reset or load initial invoices when modal opens/closes
  useEffect(() => {
    if (!isOpen) {
      setSelectedInvoice(null);
      setSearchTerm('');
      setInvoices([]);
      setShowSettled(false);
      setAmount('');
      setReason('');
      setNotes('');
      setErrorMessage(null);
      setIsDropdownOpen(false);
      return;
    }

    fetchInvoices('');
  }, [isOpen, schoolId, campusId]);

  // Debounced search when user types in search box
  useEffect(() => {
    if (!isOpen || selectedInvoice) return;
    const timer = setTimeout(() => {
      fetchInvoices(searchTerm);
    }, 250);
    return () => clearTimeout(timer);
  }, [searchTerm, isOpen, selectedInvoice]);

  const fetchInvoices = async (query: string) => {
    setLoadingInvoices(true);
    try {
      let url = `/api/v1/finance/invoices?schoolId=${schoolId}&limit=20`;
      if (campusId) url += `&campusId=${campusId}`;
      if (query.trim()) url += `&search=${encodeURIComponent(query.trim())}`;

      const res: any = await apiFetch<any>(url);
      const list = res?.data?.invoices || res?.invoices || [];
      setInvoices(list);
    } catch (err) {
      console.error('Failed to search invoices', err);
    } finally {
      setLoadingInvoices(false);
    }
  };

  const isInvoiceEligible = (inv: InvoiceSearchResult) => {
    const isNotVoidOrDraft = inv.status !== 'VOIDED' && inv.status !== 'DRAFT';
    const hasBalance = Number(inv.balanceRemaining || 0) > 0;
    return isNotVoidOrDraft && hasBalance;
  };

  const getIneligibilityReason = (inv: InvoiceSearchResult) => {
    if (inv.status === 'VOIDED') return 'Voided';
    if (inv.status === 'DRAFT') return 'Draft';
    if (Number(inv.balanceRemaining || 0) <= 0) return 'Fully Settled (₦0.00)';
    return 'Ineligible';
  };

  const handleSelectInvoice = (inv: InvoiceSearchResult) => {
    if (!isInvoiceEligible(inv)) return;
    setSelectedInvoice(inv);
    setIsDropdownOpen(false);
    setSearchTerm('');
    setErrorMessage(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (!selectedInvoice) {
      setErrorMessage('Please search and select an eligible invoice.');
      return;
    }

    const parsedAmount = parseFloat(amount);
    if (isNaN(parsedAmount) || parsedAmount <= 0) {
      setErrorMessage('Credit note amount must be greater than zero.');
      return;
    }

    const balanceRemaining = Number(selectedInvoice.balanceRemaining || 0);
    if (parsedAmount > balanceRemaining) {
      setErrorMessage(
        `Credit note amount (${formatCurrency(parsedAmount)}) cannot exceed invoice remaining balance (${formatCurrency(balanceRemaining)}).`
      );
      return;
    }

    if (!reason.trim() || reason.trim().length < 5) {
      setErrorMessage('Reason must be at least 5 characters long.');
      return;
    }

    setSubmitting(true);
    try {
      await apiFetch('/api/v1/finance/credit-notes', {
        method: 'POST',
        body: JSON.stringify({
          schoolId,
          campusId: campusId || undefined,
          invoiceId: selectedInvoice.id,
          amount: parsedAmount,
          reason: reason.trim(),
          notes: notes.trim() ? notes.trim() : undefined,
        }),
      });

      setSelectedInvoice(null);
      setSearchTerm('');
      setAmount('');
      setReason('');
      setNotes('');
      onSuccess();
      onClose();
    } catch (err: any) {
      console.error('Failed to create credit note', err);
      setErrorMessage(
        err?.message ||
          'Failed to create credit note. Verify that invoice is in ISSUED or PARTIALLY_PAID status and has sufficient remaining balance.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 overflow-y-auto">
      <div className="relative w-full max-w-lg rounded-xl border border-border bg-card text-card-foreground shadow-2xl p-6 sm:p-8 animate-in fade-in zoom-in-95 duration-150">
        <button
          onClick={onClose}
          disabled={submitting}
          className="absolute right-4 top-4 rounded-md p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground transition-colors"
          aria-label="Close"
        >
          <X className="h-5 w-5" />
        </button>

        <div className="flex items-center gap-3 mb-6">
          <div className="p-2.5 rounded-lg bg-primary/10 text-primary">
            <FileMinus className="h-6 w-6" />
          </div>
          <div>
            <h2 className="text-xl font-semibold text-foreground">Issue Credit Note</h2>
            <p className="text-xs text-muted-foreground">
              Credit an invoice balance with double-entry General Ledger reversal
            </p>
          </div>
        </div>

        {errorMessage && (
          <div className="mb-4 flex items-start gap-2.5 rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{errorMessage}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Searchable Target Invoice Selector */}
          <div>
            <label className="block text-xs font-medium text-foreground mb-1">
              Target Invoice <span className="text-destructive">*</span>
            </label>

            {selectedInvoice ? (
              /* Selected Invoice Display Card */
              <div className="rounded-lg border border-primary/40 bg-primary/5 p-3.5 transition-all">
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-semibold text-sm text-foreground">
                        {selectedInvoice.invoiceNumber}
                      </span>
                      <InvoiceStatusBadge status={selectedInvoice.status} />
                    </div>
                    <div className="text-xs text-muted-foreground flex items-center gap-1.5">
                      <User className="h-3.5 w-3.5 text-primary shrink-0" />
                      <span className="font-medium text-foreground">
                        {selectedInvoice.student
                          ? `${selectedInvoice.student.firstName} ${selectedInvoice.student.lastName}`
                          : 'General Debtor'}
                      </span>
                      {selectedInvoice.student?.studentNumber && (
                        <span className="text-[11px] text-muted-foreground">
                          ({selectedInvoice.student.studentNumber})
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-4 text-xs pt-1">
                      <div>
                        <span className="text-muted-foreground">Total: </span>
                        <span className="font-medium text-foreground">
                          {formatCurrency(selectedInvoice.totalAmount)}
                        </span>
                      </div>
                      <div>
                        <span className="text-muted-foreground">Outstanding: </span>
                        <span className="font-bold text-amber-400">
                          {formatCurrency(selectedInvoice.balanceRemaining)}
                        </span>
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedInvoice(null)}
                    disabled={submitting}
                    className="text-xs px-2.5 py-1 rounded border border-border bg-background hover:bg-accent text-foreground transition-colors shrink-0"
                  >
                    Change Invoice
                  </button>
                </div>
              </div>
            ) : (
              /* Search Input and Results Dropdown */
              <div className={`relative ${isDropdownOpen ? 'z-50' : 'z-10'}`} ref={dropdownRef}>
                <div className="relative">
                  <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                  <input
                    type="text"
                    value={searchTerm}
                    onChange={(e) => {
                      setSearchTerm(e.target.value);
                      setIsDropdownOpen(true);
                    }}
                    onFocus={() => setIsDropdownOpen(true)}
                    placeholder="Search by invoice # (e.g. INV-2026), student name, or ID..."
                    className="w-full rounded-md border border-input bg-background pl-9 pr-8 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
                  />
                  {loadingInvoices ? (
                    <RefreshCw className="absolute right-3 top-2.5 h-4 w-4 animate-spin text-muted-foreground" />
                  ) : searchTerm ? (
                    <button
                      type="button"
                      onClick={() => setSearchTerm('')}
                      className="absolute right-2.5 top-2.5 text-muted-foreground hover:text-foreground"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  ) : (
                    <ChevronDown className="absolute right-3 top-2.5 h-4 w-4 text-muted-foreground pointer-events-none" />
                  )}
                </div>
                <p className="text-[11px] text-muted-foreground mt-0.5">
                  Search by invoice number or debtor name. Only invoices with outstanding balances are eligible.
                </p>

                {/* Dropdown Menu */}
                {isDropdownOpen && (
                  <div
                    className="absolute z-50 left-0 right-0 mt-1 max-h-72 overflow-y-auto rounded-xl border border-slate-700 bg-slate-900 shadow-2xl divide-y divide-slate-800 scrollbar-thin"
                    style={{ backgroundColor: '#0f172a' }}
                  >
                    {/* Header bar with counter & settled toggle */}
                    <div
                      className="sticky top-0 z-10 px-3 py-2 border-b border-slate-800 flex items-center justify-between text-xs"
                      style={{ backgroundColor: '#0f172a' }}
                    >
                      <div className="flex items-center gap-1.5 text-muted-foreground font-medium text-[11px]">
                        <span className="inline-block w-2 h-2 rounded-full bg-amber-400" />
                        <span>{invoices.filter(isInvoiceEligible).length} eligible with open balance</span>
                      </div>
                      {invoices.length - invoices.filter(isInvoiceEligible).length > 0 && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setShowSettled(!showSettled);
                          }}
                          className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border transition-all ${
                            showSettled
                              ? 'bg-amber-500/15 border-amber-500/50 text-amber-300'
                              : 'bg-slate-800 border-slate-700 text-muted-foreground hover:text-foreground hover:bg-slate-700'
                          }`}
                        >
                          {showSettled
                            ? 'Hide Settled (₦0)'
                            : `+ Show ${invoices.length - invoices.filter(isInvoiceEligible).length} Settled (₦0)`}
                        </button>
                      )}
                    </div>

                    {((showSettled ? invoices : invoices.filter(isInvoiceEligible)).length === 0) ? (
                      <div className="p-5 text-center text-xs space-y-1.5">
                        {loadingInvoices ? (
                          <div className="flex items-center justify-center gap-2 text-muted-foreground py-2">
                            <RefreshCw className="h-4 w-4 animate-spin text-primary" />
                            <span>Searching invoices...</span>
                          </div>
                        ) : invoices.filter(isInvoiceEligible).length === 0 && !showSettled && invoices.length > 0 ? (
                          <div className="space-y-2 py-2">
                            <div className="inline-flex p-2 rounded-full bg-emerald-500/10 text-emerald-400">
                              <CheckCircle2 className="h-5 w-5" />
                            </div>
                            <div className="font-medium text-foreground">
                              {searchTerm ? `No open invoices match "${searchTerm}"` : 'All invoices are fully settled'}
                            </div>
                            <p className="text-[11px] text-muted-foreground max-w-xs mx-auto">
                              Credit notes can only be applied to invoices with an outstanding balance.
                            </p>
                            <button
                              type="button"
                              onClick={() => setShowSettled(true)}
                              className="text-[11px] font-medium text-primary hover:underline block mx-auto pt-1"
                            >
                              View {invoices.length} settled invoice(s)
                            </button>
                          </div>
                        ) : (
                          <div className="text-muted-foreground py-3">
                            {searchTerm ? `No invoices found matching "${searchTerm}"` : 'No invoices found.'}
                          </div>
                        )}
                      </div>
                    ) : (
                      (showSettled ? invoices : invoices.filter(isInvoiceEligible)).map((inv) => {
                        const eligible = isInvoiceEligible(inv);
                        return (
                          <div
                            key={inv.id}
                            onClick={() => {
                              if (eligible) handleSelectInvoice(inv);
                            }}
                            className={`p-3 transition-colors ${
                              eligible
                                ? 'hover:bg-slate-800/90 cursor-pointer'
                                : 'opacity-40 cursor-not-allowed bg-slate-950/40'
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="space-y-1">
                                <div className="flex items-center gap-2">
                                  <span className="font-mono font-bold text-xs text-foreground bg-muted/40 px-1.5 py-0.5 rounded border border-border/60">
                                    {inv.invoiceNumber}
                                  </span>
                                  <InvoiceStatusBadge status={inv.status} />
                                </div>
                                <div className="text-xs text-foreground font-medium flex items-center gap-1.5">
                                  <User className="h-3 w-3 text-primary shrink-0" />
                                  <span>
                                    {inv.student
                                      ? `${inv.student.firstName} ${inv.student.lastName}`
                                      : 'General Debtor'}
                                  </span>
                                  {inv.student?.studentNumber && (
                                    <span className="text-[11px] text-muted-foreground font-normal">
                                      ({inv.student.studentNumber})
                                    </span>
                                  )}
                                </div>
                                <div className="text-[11px] text-muted-foreground">
                                  {inv.term?.name || ''} {inv.academicYear?.name ? `• ${inv.academicYear.name}` : ''}
                                </div>
                              </div>

                              <div className="text-right space-y-1 shrink-0">
                                {eligible ? (
                                  <div className="inline-block px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/30 text-amber-400 font-bold text-xs font-mono">
                                    {formatCurrency(inv.balanceRemaining)} Due
                                  </div>
                                ) : (
                                  <div className="inline-block px-1.5 py-0.5 rounded bg-muted/60 border border-border text-muted-foreground font-semibold text-[10px] uppercase tracking-wider">
                                    {getIneligibilityReason(inv)}
                                  </div>
                                )}
                                <div className="text-[11px] text-muted-foreground">
                                  Billed: {formatCurrency(inv.totalAmount)}
                                </div>
                              </div>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="block text-xs font-medium text-foreground">
                Credit Amount (NGN) <span className="text-destructive">*</span>
              </label>
              {selectedInvoice && Number(selectedInvoice.balanceRemaining) > 0 && (
                <button
                  type="button"
                  onClick={() => setAmount(String(selectedInvoice.balanceRemaining))}
                  className="text-[11px] font-medium text-primary hover:underline"
                >
                  Apply Full Remaining ({formatCurrency(selectedInvoice.balanceRemaining)})
                </button>
              )}
            </div>
            <div className="relative">
              <span className="absolute left-3 top-2 text-sm font-semibold text-muted-foreground">₦</span>
              <input
                type="number"
                step="0.01"
                min="0.01"
                max={selectedInvoice ? Number(selectedInvoice.balanceRemaining) : undefined}
                required
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0.00"
                className="w-full rounded-md border border-input bg-background pl-8 pr-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary font-semibold"
              />
            </div>
            <p className="text-[11px] text-muted-foreground mt-0.5">
              {selectedInvoice
                ? `Maximum credit allowed: ${formatCurrency(selectedInvoice.balanceRemaining)}`
                : 'Cannot exceed the invoice outstanding balance or invoice total.'}
            </p>
          </div>

          <div>
            <label className="block text-xs font-medium text-foreground mb-1">
              Reason for Credit <span className="text-destructive">*</span>
            </label>
            <input
              type="text"
              required
              minLength={5}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. Scholarship concession / administrative billing adjustment"
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-foreground mb-1">
              Internal Notes / Minute Ref <span className="text-muted-foreground">(Optional)</span>
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Board approval minute, committee reference, or justification"
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
            />
          </div>

          <div className="flex justify-end gap-3 pt-3 border-t border-border mt-6">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="px-4 py-2 text-xs font-medium rounded-md border border-input bg-background hover:bg-accent text-foreground transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || !selectedInvoice}
              className="px-4 py-2 text-xs font-medium rounded-md bg-primary text-primary-foreground hover:bg-primary/90 transition-colors flex items-center gap-1.5 shadow-sm disabled:opacity-50"
            >
              {submitting ? (
                <>
                  <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                  Issuing...
                </>
              ) : (
                'Issue Credit Note'
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
