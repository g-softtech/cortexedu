"use client";

import React, { useState } from "react";

interface PaymentItem {
  id: string;
  paymentNumber: string;
  amount: number;
  channel: string;
  payerName: string;
  student?: {
    studentNumber?: string;
    firstName: string;
    lastName: string;
  };
  reconciliationStatus: string;
  reconciliationNotes?: string;
}

interface ReconcilePaymentModalProps {
  isOpen: boolean;
  onClose: () => void;
  payment: PaymentItem | null;
  onSuccess: () => void;
}

export const ReconcilePaymentModal: React.FC<ReconcilePaymentModalProps> = ({
  isOpen,
  onClose,
  payment,
  onSuccess,
}) => {
  const [action, setAction] = useState<"RECONCILE" | "FLAG_DISCREPANCY" | "UNRECONCILE">("RECONCILE");
  const [statementRef, setStatementRef] = useState("");
  const [notes, setNotes] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  if (!isOpen || !payment) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    let status = "RECONCILED";
    if (action === "FLAG_DISCREPANCY") {
      status = "DISCREPANCY_FLAGGED";
      if (!notes.trim()) {
        setErrorMessage("Please enter an explanation note for the discrepancy.");
        return;
      }
    } else if (action === "UNRECONCILE") {
      status = "UNRECONCILED";
    }

    setIsSubmitting(true);
    try {
      const token =
        sessionStorage.getItem("schoolos_session_token") ||
        localStorage.getItem("schoolos_session_token");
      const userStr =
        sessionStorage.getItem("schoolos_user") ||
        localStorage.getItem("schoolos_user");
      let schoolId = "";
      if (userStr) {
        try {
          const parsed = JSON.parse(userStr);
          schoolId = parsed.user?.schoolId || parsed.schoolId || "";
        } catch {
          // fallback
        }
      }

      const res = await fetch(
        `http://localhost:3005/api/v1/finance/reconciliation/payments/${payment.id}?schoolId=${schoolId}`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            status,
            notes: notes.trim() || undefined,
            statementReference: statementRef.trim() || undefined,
          }),
        }
      );

      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.message || "Failed to update reconciliation status");
      }

      onSuccess();
      onClose();
    } catch (err: any) {
      setErrorMessage(err.message || "An unexpected error occurred");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      id="modal-reconcile-payment"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 overflow-y-auto"
    >
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-2xl max-w-lg w-full p-6 text-slate-900 dark:text-slate-100">
        <div className="flex items-center justify-between pb-4 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h3 className="text-lg font-bold">Bank Statement & Settlement Reconciliation</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Audit and match payment {payment.paymentNumber} against external records
            </p>
          </div>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-1"
          >
            ✕
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          {errorMessage && (
            <div className="p-3 text-xs bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-rose-700 dark:text-rose-300 rounded-lg">
              {errorMessage}
            </div>
          )}

          {/* Transaction Metadata Card */}
          <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 text-xs space-y-1.5">
            <div className="flex justify-between">
              <span className="text-slate-500 dark:text-slate-400">Payment Reference:</span>
              <span className="font-mono font-semibold">{payment.paymentNumber}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500 dark:text-slate-400">Payment Amount:</span>
              <span className="font-bold text-emerald-600 dark:text-emerald-400">
                ₦{payment.amount.toLocaleString(undefined, { minimumFractionDigits: 2 })}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500 dark:text-slate-400">Channel / Method:</span>
              <span className="font-medium">{payment.channel}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500 dark:text-slate-400">Payer & Student:</span>
              <span>
                {payment.payerName} ({payment.student?.firstName} {payment.student?.lastName})
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500 dark:text-slate-400">Current Status:</span>
              <span className="font-semibold uppercase">{payment.reconciliationStatus}</span>
            </div>
          </div>

          {/* Action Selector */}
          <div>
            <label className="block text-xs font-semibold mb-1">Reconciliation Action</label>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                id="btn-action-reconcile"
                onClick={() => setAction("RECONCILE")}
                className={`p-2.5 rounded-lg border text-xs font-semibold text-center transition-all ${
                  action === "RECONCILE"
                    ? "border-emerald-600 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300"
                    : "border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400"
                }`}
              >
                ✓ Reconciled
              </button>
              <button
                type="button"
                id="btn-action-flag"
                onClick={() => setAction("FLAG_DISCREPANCY")}
                className={`p-2.5 rounded-lg border text-xs font-semibold text-center transition-all ${
                  action === "FLAG_DISCREPANCY"
                    ? "border-rose-600 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300"
                    : "border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400"
                }`}
              >
                ⚠ Flag Discrepancy
              </button>
              <button
                type="button"
                id="btn-action-unreconcile"
                onClick={() => setAction("UNRECONCILE")}
                className={`p-2.5 rounded-lg border text-xs font-semibold text-center transition-all ${
                  action === "UNRECONCILE"
                    ? "border-amber-600 bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300"
                    : "border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400"
                }`}
              >
                Reset
              </button>
            </div>
          </div>

          {/* External Statement / POS Reference */}
          {action === "RECONCILE" && (
            <div>
              <label className="block text-xs font-semibold mb-1">
                Statement Reference / Slip Batch ID (Optional)
              </label>
              <input
                type="text"
                id="input-statement-ref"
                value={statementRef}
                onChange={(e) => setStatementRef(e.target.value)}
                placeholder="e.g. NIP/20261114/004928 or POS Batch 092"
                className="w-full text-xs p-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
            </div>
          )}

          {/* Audit Notes */}
          <div>
            <label className="block text-xs font-semibold mb-1">
              Audit Notes {action === "FLAG_DISCREPANCY" && <span className="text-rose-500">* (Required)</span>}
            </label>
            <textarea
              id="textarea-reconciliation-notes"
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={
                action === "FLAG_DISCREPANCY"
                  ? "Describe the exact discrepancy (e.g. Bank credit was ₦45,000 instead of ₦50,000, reference missing)"
                  : "Additional verification or statement comments (optional)"
              }
              className="w-full text-xs p-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            />
          </div>

          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium border border-slate-300 dark:border-slate-700 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              id="btn-confirm-reconciliation"
              disabled={isSubmitting}
              className={`px-4 py-2 text-xs font-medium text-white rounded-lg transition-all ${
                action === "FLAG_DISCREPANCY"
                  ? "bg-rose-600 hover:bg-rose-700"
                  : action === "UNRECONCILE"
                  ? "bg-amber-600 hover:bg-amber-700"
                  : "bg-emerald-600 hover:bg-emerald-700"
              } disabled:opacity-50`}
            >
              {isSubmitting ? "Updating..." : "Commit Reconciliation"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
