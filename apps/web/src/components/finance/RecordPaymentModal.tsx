'use client';

import React, { useState, useEffect, useMemo, useRef } from 'react';
import { apiFetch } from '@/lib/api-client';
import { formatCurrency, formatDate } from './finance-types';
import {
  X,
  CreditCard,
  AlertCircle,
  CheckCircle2,
  Receipt,
  Building2,
  Calendar,
  User,
  ArrowRight,
  ShieldCheck,
  Loader2,
  Search,
  Plus,
  Trash2,
  Users,
  Clock,
  Sparkles,
  Wallet,
} from 'lucide-react';

interface SelectedInvoiceItem {
  id: string;
  invoiceNumber: string;
  totalAmount: number;
  paidAmount: number;
  balanceRemaining: number;
  allocAmount: number;
  campusId?: string | null;
  campusName?: string | null;
  termName?: string | null;
  student?: {
    id: string;
    firstName: string;
    lastName: string;
    studentNumber?: string;
  } | null;
  guardians?: Array<{
    id: string;
    firstName: string;
    lastName: string;
    phone?: string;
    email?: string;
    relationship?: string;
  }>;
}

interface TenderRow {
  id: string;
  channel: 'CASH' | 'BANK_TRANSFER' | 'POS' | 'CHEQUE' | 'WALLET';
  amount: string;
  reference: string;
  walletId?: string;
}

interface RecordPaymentModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (receipt: any) => void;
  invoice?: {
    id: string;
    invoiceNumber: string;
    totalAmount: number | string;
    paidAmount: number | string;
    balanceRemaining: number | string;
    campusId?: string | null;
    student?: {
      id: string;
      firstName: string;
      lastName: string;
      studentNumber?: string;
    } | null;
  } | null;
  schoolId: string;
  campusId?: string | null;
}

export function RecordPaymentModal({
  isOpen,
  onClose,
  onSuccess,
  invoice,
  schoolId,
  campusId,
}: RecordPaymentModalProps) {
  // Selected Invoices List
  const [selectedInvoices, setSelectedInvoices] = useState<SelectedInvoiceItem[]>([]);

  // Search & Selector State
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<any[]>([]);
  const [searching, setSearching] = useState(false);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const searchRef = useRef<HTMLDivElement>(null);

  // Sibling Discovery State
  const [siblingInvoices, setSiblingInvoices] = useState<any[]>([]);
  const [loadingSiblings, setLoadingSiblings] = useState(false);

  // Split-Tenders State
  const [tenders, setTenders] = useState<TenderRow[]>([
    { id: '1', channel: 'CASH', amount: '', reference: '' },
  ]);

  // Family Wallets for WALLET tender
  const [availableWallets, setAvailableWallets] = useState<any[]>([]);

  // Cashier Shift State
  const [activeShift, setActiveShift] = useState<any | null>(null);

  // Payer & General Details
  const [payerName, setPayerName] = useState('');
  const [payerRelationship, setPayerRelationship] = useState('PARENT');
  const [payerPhone, setPayerPhone] = useState('');
  const [payerEmail, setPayerEmail] = useState('');
  const [paymentDate, setPaymentDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [notes, setNotes] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // 1. Initialize from prop invoice if provided
  useEffect(() => {
    if (invoice && isOpen) {
      const balance = Number(invoice.balanceRemaining || 0);
      const initItem: SelectedInvoiceItem = {
        id: invoice.id,
        invoiceNumber: invoice.invoiceNumber,
        totalAmount: Number(invoice.totalAmount || 0),
        paidAmount: Number(invoice.paidAmount || 0),
        balanceRemaining: balance,
        allocAmount: balance,
        campusId: invoice.campusId || null,
        student: invoice.student || null,
      };
      setSelectedInvoices([initItem]);
      setTenders([{ id: '1', channel: 'CASH', amount: String(balance), reference: '' }]);
      if (invoice.student) {
        setPayerName(`${invoice.student.firstName} ${invoice.student.lastName}`);
      }
      setErrorMessage(null);
    } else if (!invoice && isOpen) {
      setSelectedInvoices([]);
      setTenders([{ id: '1', channel: 'CASH', amount: '', reference: '' }]);
      setPayerName('');
      setErrorMessage(null);
    }
  }, [invoice, isOpen]);

  // 2. Fetch Active Cashier Shift & Family Wallets
  useEffect(() => {
    if (isOpen && schoolId) {
      apiFetch(`/api/v1/finance/cashier-shifts/current?schoolId=${schoolId}${campusId ? `&campusId=${campusId}` : ''}`)
        .then((res: any) => setActiveShift(res?.data || null))
        .catch(() => setActiveShift(null));

      apiFetch(`/api/v1/finance/wallets?schoolId=${schoolId}&status=ACTIVE`)
        .then((res: any) => setAvailableWallets(res?.data?.items || []))
        .catch(() => setAvailableWallets([]));
    }
  }, [isOpen, schoolId, campusId]);

  // 3. Debounced Search for Eligible Invoices
  useEffect(() => {
    if (!isOpen || !schoolId) return;

    if (!searchQuery.trim()) {
      setSearchResults([]);
      setSearching(false);
      return;
    }

    setSearching(true);
    const timer = setTimeout(async () => {
      try {
        const res: any = await apiFetch(
          `/api/v1/finance/payments/eligible-invoices?schoolId=${schoolId}&search=${encodeURIComponent(
            searchQuery.trim()
          )}${campusId ? `&campusId=${campusId}` : ''}&includeSiblings=true`
        );
        setSearchResults(res?.data || []);
      } catch (err) {
        console.error('Invoice search error', err);
        setSearchResults([]);
      } finally {
        setSearching(false);
      }
    }, 250);

    return () => clearTimeout(timer);
  }, [searchQuery, isOpen, schoolId, campusId]);

  // 4. Discover Sibling Invoices when target invoice or student is chosen
  useEffect(() => {
    if (selectedInvoices.length === 0 || !schoolId) {
      setSiblingInvoices([]);
      return;
    }

    const firstStudentId = selectedInvoices[0]?.student?.id;
    if (!firstStudentId) return;

    setLoadingSiblings(true);
    apiFetch(
      `/api/v1/finance/payments/eligible-invoices?schoolId=${schoolId}&studentId=${firstStudentId}&includeSiblings=true${campusId ? `&campusId=${campusId}` : ''
      }`
    )
      .then((res: any) => {
        const items = res?.data || [];
        const selectedIds = new Set(selectedInvoices.map((i) => i.id));
        // Filter out invoices that are already selected
        const unselectedSiblings = items.filter(
          (inv: any) => !selectedIds.has(inv.id) && inv.student?.id !== firstStudentId
        );
        setSiblingInvoices(unselectedSiblings);
      })
      .catch(() => setSiblingInvoices([]))
      .finally(() => setLoadingSiblings(false));
  }, [selectedInvoices, schoolId, campusId]);

  // Click outside search dropdown
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (searchRef.current && !searchRef.current.contains(event.target as Node)) {
        setIsSearchOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Add an invoice to selection
  const handleSelectInvoice = (inv: any) => {
    if (selectedInvoices.some((item) => item.id === inv.id)) {
      setIsSearchOpen(false);
      return;
    }

    const balance = Number(inv.balanceRemaining || 0);
    const newItem: SelectedInvoiceItem = {
      id: inv.id,
      invoiceNumber: inv.invoiceNumber,
      totalAmount: Number(inv.totalAmount || 0),
      paidAmount: Number(inv.paidAmount || 0),
      balanceRemaining: balance,
      allocAmount: balance,
      campusId: inv.campusId,
      campusName: inv.campusName,
      termName: inv.termName,
      student: inv.student,
      guardians: inv.guardians,
    };

    const nextInvoices = [...selectedInvoices, newItem];
    setSelectedInvoices(nextInvoices);

    // Auto-update payer name if empty
    if (!payerName.trim() && inv.student) {
      setPayerName(
        inv.primaryGuardian
          ? `${inv.primaryGuardian.firstName} ${inv.primaryGuardian.lastName}`
          : `${inv.student.firstName} ${inv.student.lastName}`
      );
      if (inv.primaryGuardian?.phone && !payerPhone) {
        setPayerPhone(inv.primaryGuardian.phone);
      }
    }

    // Auto-adjust single tender amount if only 1 tender exists
    if (tenders.length === 1) {
      const sumDue = nextInvoices.reduce((acc, curr) => acc + curr.allocAmount, 0);
      setTenders([{ ...tenders[0], amount: String(sumDue) }]);
    }

    setSearchQuery('');
    setIsSearchOpen(false);
  };

  // Add all sibling invoices with one click
  const handleAddAllSiblings = () => {
    if (siblingInvoices.length === 0) return;
    const newItems = siblingInvoices.map((inv) => {
      const balance = Number(inv.balanceRemaining || 0);
      return {
        id: inv.id,
        invoiceNumber: inv.invoiceNumber,
        totalAmount: Number(inv.totalAmount || 0),
        paidAmount: Number(inv.paidAmount || 0),
        balanceRemaining: balance,
        allocAmount: balance,
        campusId: inv.campusId,
        campusName: inv.campusName,
        termName: inv.termName,
        student: inv.student,
        guardians: inv.guardians,
      };
    });

    const combined = [...selectedInvoices, ...newItems];
    setSelectedInvoices(combined);
    setSiblingInvoices([]);

    if (tenders.length === 1) {
      const sumDue = combined.reduce((acc, curr) => acc + curr.allocAmount, 0);
      setTenders([{ ...tenders[0], amount: String(sumDue) }]);
    }
  };

  // Remove an invoice from selection
  const handleRemoveInvoice = (id: string) => {
    const updated = selectedInvoices.filter((item) => item.id !== id);
    setSelectedInvoices(updated);
    if (tenders.length === 1) {
      const sumDue = updated.reduce((acc, curr) => acc + curr.allocAmount, 0);
      setTenders([{ ...tenders[0], amount: String(sumDue) }]);
    }
  };

  // Update allocation amount for a selected invoice
  const handleUpdateAllocation = (id: string, val: string) => {
    const num = parseFloat(val) || 0;
    setSelectedInvoices((prev) =>
      prev.map((item) => (item.id === id ? { ...item, allocAmount: num } : item))
    );
  };

  // Tender handlers
  const handleAddTender = () => {
    const nextId = String(Date.now());
    setTenders([
      ...tenders,
      {
        id: nextId,
        channel: 'BANK_TRANSFER',
        amount: '',
        reference: `GTB/TXN/${Math.floor(100000 + Math.random() * 900000)}`,
      },
    ]);
  };

  const handleRemoveTender = (id: string) => {
    if (tenders.length <= 1) return;
    setTenders(tenders.filter((t) => t.id !== id));
  };

  const handleUpdateTender = (id: string, field: keyof TenderRow, val: any) => {
    setTenders((prev) =>
      prev.map((t) => {
        if (t.id !== id) return t;
        const updated = { ...t, [field]: val };
        if (field === 'channel' && val !== 'CASH' && val !== 'WALLET' && !updated.reference) {
          updated.reference = `GTB/TXN/${Math.floor(100000 + Math.random() * 900000)}`;
        }
        return updated;
      })
    );
  };

  // Mathematical Totals & Payment Conservation Invariants
  const totalAllocated = useMemo(() => {
    return Math.round(selectedInvoices.reduce((sum, item) => sum + (Number(item.allocAmount) || 0), 0) * 100) / 100;
  }, [selectedInvoices]);

  const totalTenders = useMemo(() => {
    return Math.round(tenders.reduce((sum, t) => sum + (parseFloat(t.amount) || 0), 0) * 100) / 100;
  }, [tenders]);

  const underTendered = totalTenders < totalAllocated;
  const isExactTender = totalTenders === totalAllocated && totalTenders > 0;
  const overTendered = totalTenders > totalAllocated;
  const excessAmount = Math.round((totalTenders - totalAllocated) * 100) / 100;

  // Submit Handler
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (selectedInvoices.length === 0) {
      setErrorMessage('Please select at least one invoice to settle.');
      return;
    }

    if (totalTenders <= 0) {
      setErrorMessage('Total tender amount must be greater than zero.');
      return;
    }

    if (underTendered) {
      setErrorMessage(
        `Payment conservation violation: Total tender (₦${totalTenders.toFixed(
          2
        )}) is less than total invoice allocations (₦${totalAllocated.toFixed(2)}).`
      );
      return;
    }

    if (!payerName.trim()) {
      setErrorMessage('Payer name is required.');
      return;
    }

    // Validate tenders
    for (const tender of tenders) {
      const amt = parseFloat(tender.amount) || 0;
      if (amt <= 0) {
        setErrorMessage('All tender amounts must be greater than zero.');
        return;
      }
      if (tender.channel !== 'CASH' && tender.channel !== 'WALLET' && !tender.reference.trim()) {
        setErrorMessage(`Transaction reference is required for ${tender.channel} tender.`);
        return;
      }
      if (tender.channel === 'WALLET' && !tender.walletId) {
        setErrorMessage('Please select a family wallet for the wallet tender.');
        return;
      }
    }

    setSubmitting(true);
    try {
      const payload = {
        schoolId,
        campusId: campusId || selectedInvoices[0]?.campusId || undefined,
        payerName: payerName.trim(),
        payerPhone: payerPhone.trim() || undefined,
        payerEmail: payerEmail.trim() || undefined,
        payerRelationship: payerRelationship || undefined,
        paymentDate: paymentDate || undefined,
        cashierShiftId: activeShift?.id || undefined,
        idempotencyKey: `CSH-${Date.now()}-${Math.random().toString(36).substring(2, 8)}`,
        notes: notes.trim() || undefined,
        tenders: tenders.map((t) => ({
          channel: t.channel,
          amount: parseFloat(t.amount) || 0,
          transactionReference: t.reference.trim() || undefined,
          walletId: t.walletId || undefined,
        })),
        allocations: selectedInvoices.map((inv) => ({
          invoiceId: inv.id,
          amount: Number(inv.allocAmount),
        })),
      };

      const res: any = await apiFetch('/api/v1/finance/payments/cashier-settlement', {
        method: 'POST',
        body: JSON.stringify(payload),
      });

      const settlement = res?.data || res;
      if (!settlement?.receipt) {
        throw new Error(res?.message || 'Settlement failed: No receipt issued.');
      }

      onSuccess(settlement.receipt);
      onClose();
    } catch (err: any) {
      console.error('Cashier settlement failed', err);
      setErrorMessage(err?.message || 'Failed to process cashier settlement.');
    } finally {
      setSubmitting(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div
      data-testid="modal-record-payment"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4 overflow-y-auto"
    >
      <div className="relative w-full max-w-3xl rounded-2xl border border-slate-800 bg-slate-900 p-6 shadow-2xl text-slate-100 animate-in fade-in zoom-in-95 duration-150 max-h-[92vh] flex flex-col">
        {/* Modal Header */}
        <div className="flex items-center justify-between pb-4 border-b border-slate-800 shrink-0">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
              <Receipt size={20} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-bold text-white">Direct Invoice Cashier Desk</h2>
                {activeShift ? (
                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 flex items-center gap-1">
                    <Clock size={10} /> Active Shift: {activeShift.shiftNumber}
                  </span>
                ) : (
                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-amber-500/10 text-amber-400 border border-amber-500/20">
                    No Active Shift
                  </span>
                )}
              </div>
              <p className="text-xs text-muted-foreground">
                Multi-invoice settlement, sibling bill consolidation, split tenders & atomic GL postings
              </p>
            </div>
          </div>
          <button
            data-testid="btn-close-payment-modal"
            onClick={onClose}
            disabled={submitting}
            className="rounded-lg p-1.5 text-muted-foreground hover:bg-slate-800 hover:text-white transition"
          >
            <X size={18} />
          </button>
        </div>

        {errorMessage && (
          <div className="mt-3 shrink-0 flex items-start gap-2.5 rounded-lg border border-red-500/30 bg-red-950/40 p-3 text-xs text-red-200">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-red-400" />
            <span>{errorMessage}</span>
          </div>
        )}

        <div className="mt-4 overflow-y-auto pr-1 space-y-4 flex-1">
          {/* Section 1: Searchable Scoped Invoice Selector */}
          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3.5 space-y-3">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-slate-200 flex items-center gap-1.5">
                <Search size={14} className="text-sky-400" />
                Find & Add Invoices to Settle
              </label>
              <span className="text-[11px] text-slate-400">Search by student name, number, or invoice #</span>
            </div>

            <div className="relative" ref={searchRef}>
              <div className="relative">
                <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-500" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setIsSearchOpen(true);
                  }}
                  onFocus={() => setIsSearchOpen(true)}
                  placeholder="e.g. Lisa Simpson, INV-2026-000001, or 2026-001..."
                  className="w-full rounded-lg border border-slate-700 bg-slate-800/80 pl-9 pr-9 py-2 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:ring-1 focus:ring-sky-500"
                />
                {searching && (
                  <Loader2 className="absolute right-3 top-2.5 h-4 w-4 animate-spin text-sky-400" />
                )}
              </div>

              {/* Search Dropdown Results */}
              {isSearchOpen && searchResults.length > 0 && (
                <div className="absolute left-0 right-0 top-full mt-1.5 z-50 max-h-56 overflow-y-auto rounded-xl border border-slate-700 bg-slate-900 shadow-2xl p-1.5 space-y-1">
                  {searchResults.map((inv) => {
                    const isAlready = selectedInvoices.some((s) => s.id === inv.id);
                    return (
                      <div
                        key={inv.id}
                        onClick={() => !isAlready && handleSelectInvoice(inv)}
                        className={`flex items-center justify-between p-2.5 rounded-lg text-xs cursor-pointer transition ${isAlready
                            ? 'opacity-40 bg-slate-800/40 cursor-not-allowed'
                            : 'hover:bg-slate-800 text-slate-100'
                          }`}
                      >
                        <div className="space-y-0.5">
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-bold text-sky-400">{inv.invoiceNumber}</span>
                            <span className="font-semibold text-white">
                              {inv.student?.firstName} {inv.student?.lastName}
                            </span>
                            {inv.student?.studentNumber && (
                              <span className="text-[10px] text-slate-400">({inv.student.studentNumber})</span>
                            )}
                          </div>
                          <div className="text-[10px] text-slate-400">
                            {inv.termName && <span>{inv.termName} • </span>}
                            {inv.campusName && <span>{inv.campusName} • </span>}
                            <span>Due: {formatDate(inv.dueDate)}</span>
                          </div>
                        </div>
                        <div className="text-right">
                          <div className="font-mono font-bold text-amber-400">
                            {formatCurrency(inv.balanceRemaining)}
                          </div>
                          <div className="text-[10px] text-slate-400">
                            Total: {formatCurrency(inv.totalAmount)}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Sibling Invoices Quick Action Banner */}
            {siblingInvoices.length > 0 && (
              <div className="flex items-center justify-between rounded-lg border border-purple-500/30 bg-purple-950/20 px-3 py-2 text-xs">
                <div className="flex items-center gap-2 text-purple-200">
                  <Users size={14} className="text-purple-400 shrink-0" />
                  <span>
                    <strong>{siblingInvoices.length} sibling invoice(s)</strong> found under the same registered family guardian.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleAddAllSiblings}
                  className="inline-flex items-center gap-1 rounded px-2.5 py-1 text-[11px] font-bold bg-purple-600 text-white hover:bg-purple-500 transition"
                >
                  <Plus size={12} /> Add Sibling Bills
                </button>
              </div>
            )}
          </div>

          {/* Section 2: Selected Invoices Table */}
          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-200">
                Selected Invoices ({selectedInvoices.length})
              </span>
              <span className="text-xs font-mono font-bold text-amber-400">
                Total Due: {formatCurrency(totalAllocated)}
              </span>
            </div>

            {selectedInvoices.length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-500 border border-dashed border-slate-800 rounded-lg">
                No invoices selected yet. Use the search bar above or click on an invoice in the table to add.
              </div>
            ) : (
              <div className="space-y-1.5">
                {selectedInvoices.map((item, idx) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between p-2.5 rounded-lg border border-slate-800/80 bg-slate-900/80 text-xs gap-3"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono font-bold text-white">{item.invoiceNumber}</span>
                        <span className="text-slate-300 font-medium">
                          {item.student?.firstName} {item.student?.lastName}
                        </span>
                        {idx > 0 && item.student?.id !== selectedInvoices[0]?.student?.id && (
                          <span className="text-[10px] px-1.5 py-0.2 rounded bg-purple-500/20 text-purple-300 font-semibold">
                            Sibling
                          </span>
                        )}
                      </div>
                      <div className="text-[10px] text-slate-400">
                        Remaining Balance: <strong className="text-slate-300">{formatCurrency(item.balanceRemaining)}</strong>
                      </div>
                    </div>

                    {/* Allocation Input */}
                    <div className="flex items-center gap-2 shrink-0">
                      <div className="text-right">
                        <span className="text-[10px] text-slate-400 block">Allocate:</span>
                        <div className="relative w-28">
                          <span className="absolute left-2 top-1.5 text-[11px] font-bold text-slate-400">₦</span>
                          <input
                            type="number"
                            step="0.01"
                            min="0.01"
                            max={item.balanceRemaining}
                            value={item.allocAmount}
                            onChange={(e) => handleUpdateAllocation(item.id, e.target.value)}
                            className="w-full rounded border border-slate-700 bg-slate-800 pl-6 pr-2 py-1 text-xs text-white font-mono font-bold focus:outline-none focus:ring-1 focus:ring-emerald-500 text-right"
                          />
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemoveInvoice(item.id)}
                        className="rounded p-1 text-slate-500 hover:text-red-400 hover:bg-slate-800 transition"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Section 3: Split-Tender Payment Methods */}
          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3.5 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <span className="text-xs font-bold text-slate-200">Payment Tenders (Split-Tender Support)</span>
                <p className="text-[10px] text-slate-400">
                  Combine Cash, Bank Transfer, POS Terminal, or Stored-Value Family Wallet in a single settlement
                </p>
              </div>
              <button
                type="button"
                onClick={handleAddTender}
                className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/30 bg-emerald-950/30 px-2.5 py-1 text-xs font-bold text-emerald-400 hover:bg-emerald-900/40 transition"
              >
                <Plus size={12} /> Add Split Tender
              </button>
            </div>

            <div className="space-y-2">
              {tenders.map((t, idx) => (
                <div
                  key={t.id}
                  className="grid grid-cols-1 sm:grid-cols-12 gap-2 p-2.5 rounded-lg border border-slate-800 bg-slate-900/90 items-center text-xs"
                >
                  {/* Channel */}
                  <div className="sm:col-span-4">
                    <label className="text-[10px] text-slate-400 block mb-0.5">Tender #{idx + 1} Channel</label>
                    <select
                      value={t.channel}
                      onChange={(e) => handleUpdateTender(t.id, 'channel', e.target.value)}
                      className="w-full rounded border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs text-white focus:outline-none focus:ring-1 focus:ring-emerald-500"
                    >
                      <option value="CASH">Cash (Cashier Till GL 1020)</option>
                      <option value="BANK_TRANSFER">Bank Transfer (GL 1010)</option>
                      <option value="POS">POS Terminal (GL 1010)</option>
                      <option value="WALLET">Family Wallet (GL 2050)</option>
                      <option value="CHEQUE">Bank Draft / Cheque</option>
                    </select>
                  </div>

                  {/* Wallet Selector if WALLET */}
                  {t.channel === 'WALLET' ? (
                    <div className="sm:col-span-4">
                      <label className="text-[10px] text-slate-400 block mb-0.5">Select Family Wallet</label>
                      <select
                        value={t.walletId || ''}
                        onChange={(e) => handleUpdateTender(t.id, 'walletId', e.target.value)}
                        className="w-full rounded border border-slate-700 bg-slate-800 px-2 py-1.5 text-xs text-white focus:outline-none focus:ring-1 focus:ring-emerald-500 font-mono"
                      >
                        <option value="">-- Choose Active Wallet --</option>
                        {availableWallets.map((w) => (
                          <option key={w.id} value={w.id}>
                            {w.walletNumber} (Bal: ₦{Number(w.balance).toLocaleString()})
                          </option>
                        ))}
                      </select>
                    </div>
                  ) : (
                    /* Reference */
                    <div className="sm:col-span-4">
                      <label className="text-[10px] text-slate-400 block mb-0.5">
                        {t.channel === 'CASH' ? 'Slip / Cash Note (Optional)' : 'Transaction Reference *'}
                      </label>
                      <input
                        type="text"
                        required={t.channel !== 'CASH'}
                        value={t.reference}
                        onChange={(e) => handleUpdateTender(t.id, 'reference', e.target.value)}
                        placeholder={t.channel === 'CASH' ? 'Till slip' : 'e.g. GTB/TXN/100234'}
                        className="w-full rounded border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs text-white font-mono placeholder:text-slate-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
                      />
                    </div>
                  )}

                  {/* Amount */}
                  <div className="sm:col-span-3">
                    <label className="text-[10px] text-slate-400 block mb-0.5">Amount (NGN) *</label>
                    <div className="relative">
                      <span className="absolute left-2.5 top-1.5 text-xs font-bold text-slate-400">₦</span>
                      <input
                        type="number"
                        step="0.01"
                        min="0.01"
                        required
                        value={t.amount}
                        onChange={(e) => handleUpdateTender(t.id, 'amount', e.target.value)}
                        placeholder="0.00"
                        className="w-full rounded border border-slate-700 bg-slate-800 pl-6 pr-2 py-1.5 text-xs text-white font-mono font-bold focus:outline-none focus:ring-1 focus:ring-emerald-500 text-right"
                      />
                    </div>
                  </div>

                  {/* Remove Button */}
                  <div className="sm:col-span-1 flex justify-end pt-3 sm:pt-0">
                    <button
                      type="button"
                      disabled={tenders.length <= 1}
                      onClick={() => handleRemoveTender(t.id)}
                      className="rounded p-1.5 text-slate-500 hover:text-red-400 hover:bg-slate-800 transition disabled:opacity-20"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {/* Payment Conservation Indicator */}
            <div className="rounded-xl border border-slate-800 bg-slate-950 p-3 space-y-1.5 text-xs font-mono">
              <div className="flex justify-between text-slate-400">
                <span>Total Received from Tenders:</span>
                <span className="text-white font-bold">{formatCurrency(totalTenders)}</span>
              </div>
              <div className="flex justify-between text-slate-400">
                <span>Total Invoices Allocated:</span>
                <span className="text-amber-400 font-bold">{formatCurrency(totalAllocated)}</span>
              </div>
              <div className="pt-1.5 border-t border-slate-800 flex justify-between font-semibold">
                <span>Conservation Status:</span>
                {underTendered ? (
                  <span className="text-red-400 font-bold flex items-center gap-1">
                    <AlertCircle size={12} /> Under-tendered by {formatCurrency(totalAllocated - totalTenders)}
                  </span>
                ) : isExactTender ? (
                  <span className="text-emerald-400 font-bold flex items-center gap-1">
                    <CheckCircle2 size={12} /> Exact Match (100% Conserved)
                  </span>
                ) : (
                  <span className="text-sky-400 font-bold flex items-center gap-1">
                    <Sparkles size={12} /> Excess +{formatCurrency(excessAmount)} &rarr; Unapplied Clearing (GL 2020)
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Section 4: Payer & Transaction Metadata */}
          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3.5 space-y-3">
            <span className="text-xs font-bold text-slate-200 block">Payer & Receipt Details</span>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label className="text-[10px] text-slate-400 block mb-0.5">Payer / Depositor Name *</label>
                <input
                  type="text"
                  required
                  value={payerName}
                  onChange={(e) => setPayerName(e.target.value)}
                  placeholder="e.g. Homer Simpson"
                  className="w-full rounded border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
                />
              </div>
              <div>
                <label className="text-[10px] text-slate-400 block mb-0.5">Relationship</label>
                <select
                  value={payerRelationship}
                  onChange={(e) => setPayerRelationship(e.target.value)}
                  className="w-full rounded border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs text-white focus:outline-none focus:ring-1 focus:ring-emerald-500"
                >
                  <option value="PARENT">Parent</option>
                  <option value="FATHER">Father</option>
                  <option value="MOTHER">Mother</option>
                  <option value="GUARDIAN">Guardian</option>
                  <option value="STUDENT">Student</option>
                  <option value="SPONSOR">Sponsor</option>
                  <option value="OTHER">Other</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="text-[10px] text-slate-400 block mb-0.5">Payer Phone</label>
                <input
                  type="text"
                  value={payerPhone}
                  onChange={(e) => setPayerPhone(e.target.value)}
                  placeholder="+234..."
                  className="w-full rounded border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
                />
              </div>
              <div>
                <label className="text-[10px] text-slate-400 block mb-0.5">Payer Email</label>
                <input
                  type="email"
                  value={payerEmail}
                  onChange={(e) => setPayerEmail(e.target.value)}
                  placeholder="parent@example.com"
                  className="w-full rounded border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
                />
              </div>
              <div>
                <label className="text-[10px] text-slate-400 block mb-0.5">Payment Date *</label>
                <input
                  type="date"
                  required
                  value={paymentDate}
                  onChange={(e) => setPaymentDate(e.target.value)}
                  className="w-full rounded border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs text-white focus:outline-none focus:ring-1 focus:ring-emerald-500"
                />
              </div>
            </div>

            <div>
              <label className="text-[10px] text-slate-400 block mb-0.5">Cashier Desk Notes / Till Slip</label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Optional cashier internal remarks..."
                className="w-full rounded border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
              />
            </div>
          </div>
        </div>

        {/* Modal Footer */}
        <div className="flex items-center justify-between pt-4 border-t border-slate-800 shrink-0 mt-3">
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="rounded-lg px-4 py-2 text-xs font-semibold text-slate-300 hover:bg-slate-800 transition"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            disabled={submitting || selectedInvoices.length === 0 || totalTenders <= 0 || underTendered}
            className="inline-flex items-center gap-2 rounded-lg px-6 py-2.5 text-xs font-bold transition shadow-lg bg-emerald-600 text-white hover:bg-emerald-500 disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {submitting ? (
              <>
                <Loader2 size={15} className="animate-spin" />
                Executing Atomic Settlement...
              </>
            ) : (
              <>
                <Receipt size={15} />
                Settle & Issue Official Receipt ({formatCurrency(totalTenders)})
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
