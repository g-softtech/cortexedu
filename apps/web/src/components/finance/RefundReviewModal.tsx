'use client';

import React, { useState } from 'react';
import { apiFetch } from '@/lib/api-client';
import { useAuth } from '@/context/auth-context';
import {
  resolveRefundStudent,
  resolveRefundInvoiceLabel,
  canUserActAsRefundChecker,
} from './finance-types';
import {
  X,
  CheckCircle2,
  XCircle,
  ArrowRight,
  AlertTriangle,
  RefreshCw,
  Building2,
  Calendar,
  CreditCard,
  FileText,
  User,
} from 'lucide-react';
import { formatCurrency, formatDate } from './ReceiptPrintModal';

export interface RefundData {
  id: string;
  refundNumber: string;
  amount: number | string;
  currency: string;
  reason: string;
  status: 'REQUESTED' | 'APPROVED' | 'REJECTED' | 'DISBURSED' | 'FAILED';
  disbursementChannel?: string | null;
  rejectionReason?: string | null;
  notes?: string | null;
  createdAt: string;
  approvedAt?: string | null;
  paymentId: string;
  invoiceId?: string | null;
  requestedById?: string | null;
  student?: {
    id: string;
    firstName: string;
    lastName: string;
    studentNumber: string;
  } | null;
  invoice?: {
    id: string;
    invoiceNumber: string;
  } | null;
  campus?: {
    id: string;
    name: string;
  } | null;
  payment?: {
    paymentNumber: string;
    payerName?: string;
    amount: number | string;
    student?: {
      id: string;
      firstName: string;
      lastName: string;
      studentNumber: string;
    } | null;
  } | null;
}

interface RefundReviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  refund: RefundData | null;
}

export function RefundReviewModal({
  isOpen,
  onClose,
  onSuccess,
  refund,
}: RefundReviewModalProps) {
  const { user } = useAuth();
  const [actionType, setActionType] = useState<'NONE' | 'APPROVE' | 'REJECT' | 'DISBURSE'>('NONE');
  const [notes, setNotes] = useState('');
  const [rejectionReason, setRejectionReason] = useState('');
  const [disbursementChannel, setDisbursementChannel] = useState('BANK_TRANSFER');
  const [disbursementReference, setDisbursementReference] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  if (!isOpen || !refund) return null;

  const handleApprove = async () => {
    setSubmitting(true);
    setErrorMessage(null);
    try {
      await apiFetch(`/api/v1/finance/refunds/${refund.id}/approve`, {
        method: 'POST',
        body: JSON.stringify({ notes: notes.trim() || undefined }),
      });
      onSuccess();
      onClose();
    } catch (err: any) {
      console.error('Failed to approve refund', err);
      setErrorMessage(err?.message || 'Failed to approve refund.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleReject = async () => {
    if (!rejectionReason.trim() || rejectionReason.trim().length < 5) {
      setErrorMessage('Rejection reason must be at least 5 characters long.');
      return;
    }
    setSubmitting(true);
    setErrorMessage(null);
    try {
      await apiFetch(`/api/v1/finance/refunds/${refund.id}/reject`, {
        method: 'POST',
        body: JSON.stringify({ rejectionReason: rejectionReason.trim() }),
      });
      onSuccess();
      onClose();
    } catch (err: any) {
      console.error('Failed to reject refund', err);
      setErrorMessage(err?.message || 'Failed to reject refund.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDisburse = async () => {
    if (!disbursementReference.trim()) {
      setErrorMessage('Disbursement reference (e.g. bank transfer reference or voucher number) is required.');
      return;
    }
    setSubmitting(true);
    setErrorMessage(null);
    try {
      await apiFetch(`/api/v1/finance/refunds/${refund.id}/disburse`, {
        method: 'POST',
        body: JSON.stringify({
          disbursementChannel,
          disbursementReference: disbursementReference.trim(),
          notes: notes.trim() || undefined,
        }),
      });
      onSuccess();
      onClose();
    } catch (err: any) {
      console.error('Failed to disburse refund', err);
      setErrorMessage(err?.message || 'Failed to disburse refund. Ensure accounting period is open and accounts exist.');
    } finally {
      setSubmitting(false);
    }
  };

  const statusBadge = () => {
    switch (refund.status) {
      case 'REQUESTED':
        return (
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-500/10 text-amber-500 border border-amber-500/20">
            REQUESTED
          </span>
        );
      case 'APPROVED':
        return (
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-blue-500/10 text-blue-500 border border-blue-500/20">
            APPROVED
          </span>
        );
      case 'DISBURSED':
        return (
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-500/10 text-emerald-500 border border-emerald-500/20">
            DISBURSED
          </span>
        );
      case 'REJECTED':
        return (
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-rose-500/10 text-rose-500 border border-rose-500/20">
            REJECTED
          </span>
        );
      case 'FAILED':
        return (
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-destructive/10 text-destructive border border-destructive/20">
            FAILED
          </span>
        );
      default:
        return null;
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 overflow-y-auto">
      <div className="relative w-full max-w-xl rounded-xl border border-border bg-card text-card-foreground shadow-2xl p-6 sm:p-8 animate-in fade-in zoom-in-95 duration-150">
        <button
          onClick={onClose}
          disabled={submitting}
          className="absolute right-4 top-4 rounded-md p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground transition-colors"
          aria-label="Close"
        >
          <X className="h-5 w-5" />
        </button>

        <div className="flex items-start justify-between gap-4 mb-6">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <h2 id="refund-review-modal-title" className="text-xl font-bold font-mono tracking-tight text-foreground">{refund.refundNumber}</h2>
              {statusBadge()}
            </div>
            <p className="text-xs text-muted-foreground">Created on {formatDate(refund.createdAt)}</p>
          </div>
          <div className="text-right">
            <div className="text-xl font-bold text-foreground">
              {formatCurrency(Number(refund.amount), refund.currency)}
            </div>
            <p className="text-[11px] text-muted-foreground">Authorized Refund Ceiling</p>
          </div>
        </div>

        {errorMessage && (
          <div className="mb-4 flex items-start gap-2.5 rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive">
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{errorMessage}</span>
          </div>
        )}

        {/* Details Grid */}
        <div className="grid grid-cols-2 gap-4 rounded-lg border border-border bg-muted/40 p-4 text-xs mb-6">
          <div>
            <span className="text-muted-foreground block mb-0.5">Beneficiary / Student:</span>
            <span className="font-medium text-foreground">
              {(() => {
                const student = resolveRefundStudent(refund);
                return student
                  ? `${student.firstName} ${student.lastName}${student.studentNumber ? ` (${student.studentNumber})` : ''}`
                  : 'Account Holder';
              })()}
            </span>
          </div>
          <div>
            <span className="text-muted-foreground block mb-0.5">Originating Payment:</span>
            <span className="font-mono text-foreground font-semibold">
              {refund.payment?.paymentNumber || 'Confirmed Payment'}
            </span>
          </div>
          <div>
            <span className="text-muted-foreground block mb-0.5">Campus:</span>
            <span className="font-medium text-foreground">{refund.campus?.name || 'All Campuses'}</span>
          </div>
          <div>
            <span className="text-muted-foreground block mb-0.5">Invoice Target:</span>
            <span className="font-mono text-foreground">
              {resolveRefundInvoiceLabel(refund)}
            </span>
          </div>
          <div className="col-span-2 border-t border-border/50 pt-2 mt-1">
            <span className="text-muted-foreground block mb-0.5">Stated Reason:</span>
            <span className="text-foreground italic">{refund.reason}</span>
          </div>
          {refund.notes && (
            <div className="col-span-2 border-t border-border/50 pt-2 mt-1">
              <span className="text-muted-foreground block mb-0.5">Internal Audit Notes:</span>
              <span className="text-foreground">{refund.notes}</span>
            </div>
          )}
          {refund.rejectionReason && (
            <div className="col-span-2 border-t border-border/50 pt-2 mt-1 bg-destructive/10 p-2 rounded text-destructive">
              <span className="font-semibold block mb-0.5">Rejection Audit Reason:</span>
              <span>{refund.rejectionReason}</span>
            </div>
          )}
        </div>

        {/* Action Panel for Maker-Checker */}
        {refund.status === 'REQUESTED' && (
          <div className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-4 space-y-3 mb-6">
            <h4 className="text-xs font-semibold text-amber-500 flex items-center gap-1.5">
              <AlertTriangle className="h-4 w-4" />
              Maker-Checker Authorization Required
            </h4>

            {actionType === 'NONE' && (() => {
              const checkerStatus = canUserActAsRefundChecker(refund, user);
              if (!checkerStatus.allowed) {
                return (
                  <div className="rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2.5 text-xs text-amber-300 font-medium">
                    {checkerStatus.notice || 'Awaiting review by another authorized administrator.'}
                  </div>
                );
              }
              return (
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setActionType('APPROVE')}
                    className="flex-1 py-2 px-3 text-xs font-medium rounded-md bg-blue-600 hover:bg-blue-700 text-white transition-colors flex items-center justify-center gap-1.5"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    Approve Refund
                  </button>
                  <button
                    type="button"
                    onClick={() => setActionType('REJECT')}
                    className="flex-1 py-2 px-3 text-xs font-medium rounded-md border border-destructive text-destructive hover:bg-destructive/10 transition-colors flex items-center justify-center gap-1.5"
                  >
                    <XCircle className="h-4 w-4" />
                    Reject Refund
                  </button>
                </div>
              );
            })()}

            {actionType === 'APPROVE' && (
              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-medium text-foreground mb-1">
                    Approval Notes (Optional)
                  </label>
                  <input
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Verified bank statement or administrative clearance"
                    className="w-full rounded-md border border-input bg-background px-3 py-1.5 text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
                  />
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setActionType('NONE')}
                    className="px-3 py-1.5 text-xs font-medium rounded-md border border-input bg-background text-muted-foreground hover:bg-accent"
                  >
                    Back
                  </button>
                  <button
                    type="button"
                    onClick={handleApprove}
                    disabled={submitting}
                    className="px-3 py-1.5 text-xs font-medium rounded-md bg-blue-600 hover:bg-blue-700 text-white"
                  >
                    {submitting ? 'Approving...' : 'Confirm Approval'}
                  </button>
                </div>
              </div>
            )}

            {actionType === 'REJECT' && (
              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-medium text-foreground mb-1">
                    Rejection Reason <span className="text-destructive">*</span>
                  </label>
                  <textarea
                    rows={2}
                    required
                    value={rejectionReason}
                    onChange={(e) => setRejectionReason(e.target.value)}
                    placeholder="Provide detailed administrative justification for rejecting this refund request"
                    className="w-full rounded-md border border-input bg-background px-3 py-1.5 text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-destructive"
                  />
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setActionType('NONE')}
                    className="px-3 py-1.5 text-xs font-medium rounded-md border border-input bg-background text-muted-foreground hover:bg-accent"
                  >
                    Back
                  </button>
                  <button
                    type="button"
                    onClick={handleReject}
                    disabled={submitting}
                    className="px-3 py-1.5 text-xs font-medium rounded-md bg-destructive text-destructive-foreground hover:bg-destructive/90"
                  >
                    {submitting ? 'Rejecting...' : 'Confirm Rejection'}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {refund.status === 'APPROVED' && (
          <div className="rounded-lg border border-blue-500/30 bg-blue-500/5 p-4 space-y-3 mb-6">
            <h4 className="text-xs font-semibold text-blue-500 flex items-center gap-1.5">
              <CreditCard className="h-4 w-4" />
              Ready for Disbursement & General Ledger Posting
            </h4>

            {actionType === 'NONE' && (
              <button
                type="button"
                onClick={() => setActionType('DISBURSE')}
                className="w-full py-2.5 px-3 text-xs font-medium rounded-md bg-emerald-600 hover:bg-emerald-700 text-white transition-colors flex items-center justify-center gap-1.5 shadow-sm"
              >
                <ArrowRight className="h-4 w-4" />
                Proceed to Disbursement
              </button>
            )}

            {actionType === 'DISBURSE' && (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-foreground mb-1">
                      Payment Channel <span className="text-destructive">*</span>
                    </label>
                    <select
                      value={disbursementChannel}
                      onChange={(e) => setDisbursementChannel(e.target.value)}
                      className="w-full rounded-md border border-input bg-background px-2.5 py-1.5 text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
                    >
                      <option value="BANK_TRANSFER">Bank Transfer (1010)</option>
                      <option value="CASH">Cash Till (1020)</option>
                      <option value="CHEQUE">Cheque (1010)</option>
                      <option value="WALLET">Family Wallet Credit (2050)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-foreground mb-1">
                      Transaction Ref / Voucher <span className="text-destructive">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={disbursementReference}
                      onChange={(e) => setDisbursementReference(e.target.value)}
                      placeholder="e.g. NIP-TX-883921"
                      className="w-full rounded-md border border-input bg-background px-2.5 py-1.5 text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-primary font-mono"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-foreground mb-1">
                    Disbursement Notes (Optional)
                  </label>
                  <input
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="e.g. Parent confirmed receipt via WhatsApp"
                    className="w-full rounded-md border border-input bg-background px-3 py-1.5 text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
                  />
                </div>

                <div className="flex justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setActionType('NONE')}
                    className="px-3 py-1.5 text-xs font-medium rounded-md border border-input bg-background text-muted-foreground hover:bg-accent"
                  >
                    Back
                  </button>
                  <button
                    type="button"
                    onClick={handleDisburse}
                    disabled={submitting}
                    className="px-4 py-1.5 text-xs font-medium rounded-md bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm flex items-center gap-1.5"
                  >
                    {submitting ? (
                      <>
                        <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                        Disbursing...
                      </>
                    ) : (
                      'Disburse & Post GL'
                    )}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        <div className="flex justify-end pt-3 border-t border-border">
          <button
            type="button"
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
