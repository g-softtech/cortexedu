"use client";

import React, { useState } from "react";

interface BatchReconcileModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (submittedCount: number, reconciledCount: number) => void;
  paymentIds: string[];
  schoolId: string;
}

export const BatchReconcileModal: React.FC<BatchReconcileModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
  paymentIds,
  schoolId,
}) => {
  const [action, setAction] = useState<"RECONCILED" | "DISCREPANCY_FLAGGED" | "UNRECONCILED">("RECONCILED");
  const [statementRef, setStatementRef] = useState("");
  const [notes, setNotes] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (action === "DISCREPANCY_FLAGGED" && !notes.trim()) {
      setErrorMessage("A detailed audit explanation note is mandatory when flagging reconciliation discrepancies in batch.");
      return;
    }

    setIsSubmitting(true);
    try {
      const token =
        sessionStorage.getItem("schoolos_session_token") ||
        localStorage.getItem("schoolos_session_token");

      const form = e.currentTarget as HTMLFormElement;
      const refInput = form.querySelector("#input-batch-statement-ref") as HTMLInputElement | null;
      const notesInput = form.querySelector("#input-batch-notes") as HTMLTextAreaElement | null;
      const effectiveStatementRef = (refInput?.value ?? statementRef).trim();
      const effectiveNotes = (notesInput?.value ?? notes).trim();

      let activeSchoolId = schoolId;
      if (!activeSchoolId) {
        const userStr =
          sessionStorage.getItem("schoolos_user") ||
          localStorage.getItem("schoolos_user");
        if (userStr) {
          try {
            const parsed = JSON.parse(userStr);
            activeSchoolId = parsed.user?.schoolId || parsed.schoolId || "";
          } catch {}
        }
      }

      let combinedNotes = effectiveNotes;
      if (effectiveStatementRef) {
        combinedNotes = combinedNotes
          ? `${combinedNotes} [Batch Statement Ref: ${effectiveStatementRef}]`
          : `[Batch Statement Ref: ${effectiveStatementRef}]`;
      }

      const res = await fetch(
        `http://localhost:3005/api/v1/finance/reconciliation/payments/batch?schoolId=${activeSchoolId}`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            paymentIds,
            status: action,
            notes: combinedNotes || undefined,
          }),
        }
      );

      const json = await res.json();
      if (!res.ok) {
        console.error("[BATCH MODAL ERROR]", json);
        throw new Error(json.message || "Failed to process batch reconciliation.");
      }

      const submitted = json.data?.submittedCount || paymentIds.length;
      const reconciled = json.data?.reconciledCount || json.data?.count || paymentIds.length;

      onSuccess(submitted, reconciled);
      onClose();
    } catch (err: any) {
      setErrorMessage(err.message || "An unexpected error occurred during batch reconciliation.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      id="modal-batch-reconcile"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 overflow-y-auto"
    >
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-2xl max-w-lg w-full p-6 text-slate-900 dark:text-slate-100">
        <div className="flex items-center justify-between pb-4 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h3 className="text-lg font-bold">Batch Bank Statement Reconciliation</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Matching {paymentIds.length} selected payments against external clearing lines (All-or-Nothing Atomic Execution)
            </p>
          </div>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-1"
          >
            ✕
          </button>
        </div>

        {errorMessage && (
          <div
            id="banner-batch-error"
            className="mt-4 p-3 rounded-lg bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200 text-xs flex items-start gap-2"
          >
            <span className="font-bold">⚠️ Error:</span>
            <span>{errorMessage}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          {/* Action Selector */}
          <div>
            <label className="block text-xs font-semibold mb-1">Reconciliation Action</label>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                id="btn-batch-action-reconcile"
                onClick={() => setAction("RECONCILED")}
                className={`py-2 px-3 text-xs font-semibold rounded-lg border text-center transition ${
                  action === "RECONCILED"
                    ? "bg-emerald-50 dark:bg-emerald-950/60 border-emerald-500 text-emerald-700 dark:text-emerald-300 ring-1 ring-emerald-500"
                    : "border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400"
                }`}
              >
                Reconcile All
              </button>
              <button
                type="button"
                id="btn-batch-action-discrepancy"
                onClick={() => setAction("DISCREPANCY_FLAGGED")}
                className={`py-2 px-3 text-xs font-semibold rounded-lg border text-center transition ${
                  action === "DISCREPANCY_FLAGGED"
                    ? "bg-rose-50 dark:bg-rose-950/60 border-rose-500 text-rose-700 dark:text-rose-300 ring-1 ring-rose-500"
                    : "border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400"
                }`}
              >
                Flag Discrepancy
              </button>
              <button
                type="button"
                id="btn-batch-action-unreconcile"
                onClick={() => setAction("UNRECONCILED")}
                className={`py-2 px-3 text-xs font-semibold rounded-lg border text-center transition ${
                  action === "UNRECONCILED"
                    ? "bg-slate-100 dark:bg-slate-800 border-slate-400 text-slate-800 dark:text-slate-200 ring-1 ring-slate-400"
                    : "border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400"
                }`}
              >
                Reset All
              </button>
            </div>
          </div>

          {/* Batch Statement Reference */}
          {action === "RECONCILED" && (
            <div>
              <label className="block text-xs font-semibold mb-1">
                Batch Statement Reference / Schedule ID (Optional)
              </label>
              <input
                type="text"
                id="input-batch-statement-ref"
                value={statementRef}
                onChange={(e) => setStatementRef(e.target.value)}
                placeholder="e.g. BATCH/ZENITH/2026-11-14/SCH-019"
                className="w-full text-xs p-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
            </div>
          )}

          {/* Audit Notes */}
          <div>
            <label className="block text-xs font-semibold mb-1">
              Audit Notes {action === "DISCREPANCY_FLAGGED" && <span className="text-rose-500">* (Required)</span>}
            </label>
            <textarea
              id="input-batch-notes"
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Enter auditor explanation for this batch reconciliation action..."
              className="w-full text-xs p-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            />
          </div>

          {/* Notice Banner */}
          <div className="p-3 bg-slate-50 dark:bg-slate-800/40 rounded-lg border border-slate-200 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400">
            <strong>All-or-Nothing Invariant:</strong> If any payment in this batch is unconfirmed, nonexistent, or belongs to another campus, the entire batch will be rejected and zero payments will be modified.
          </div>

          {/* Actions */}
          <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="px-4 py-2 text-xs font-semibold border border-slate-300 dark:border-slate-700 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              id="btn-submit-batch-reconcile"
              disabled={isSubmitting}
              className="px-4 py-2 text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg transition disabled:opacity-50"
            >
              {isSubmitting ? "Processing Batch..." : `Execute Batch (${paymentIds.length})`}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
