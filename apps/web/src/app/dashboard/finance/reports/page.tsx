"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { Download, FileText, Printer, ShieldCheck, CheckCircle2 } from "lucide-react";
import { useAuth } from "@/context/auth-context";
import { getAccessToken } from "@/lib/api-client";
import {
  normalizeTrialBalanceResponse,
  normalizeIncomeStatementResponse,
  normalizeBalanceSheetResponse,
  formatNairaAmount,
} from "@/components/finance/finance-types";
import { ReconcilePaymentModal } from "../../../../components/finance/ReconcilePaymentModal";
import { BatchReconcileModal } from "../../../../components/finance/BatchReconcileModal";

export default function FinanceReportsPage() {
  const { user: authUser, activeWorkspace, workspaces } = useAuth();
  const [activeTab, setActiveTab] = useState<
    "cashbook" | "debtor-aging" | "subledger-audit" | "fee-realization" | "trial-balance" | "income-statement" | "balance-sheet"
  >("cashbook");

  const [currentUser, setCurrentUser] = useState<any>(null);
  const [isAuthorized, setIsAuthorized] = useState<boolean | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Cashbook Data
  const [cashbookData, setCashbookData] = useState<any>(null);
  const [selectedChannel, setSelectedChannel] = useState<string>("");
  const [startDate, setStartDate] = useState<string>("");
  const [endDate, setEndDate] = useState<string>("");
  const [selectedPaymentIds, setSelectedPaymentIds] = useState<string[]>([]);
  const [isBatchModalOpen, setIsBatchModalOpen] = useState(false);
  const [batchSuccessMessage, setBatchSuccessMessage] = useState<string | null>(null);

  // Debtor Aging Data
  const [debtorAgingData, setDebtorAgingData] = useState<any>(null);
  const [debtorSearch, setDebtorSearch] = useState<string>("");

  // Subledger Audit Data
  const [subledgerAuditData, setSubledgerAuditData] = useState<any>(null);

  // Fee Realization Data
  const [feeRealizationData, setFeeRealizationData] = useState<any>(null);

  // Phase 2E.5 Financial Statements Data
  const [trialBalanceData, setTrialBalanceData] = useState<any>(null);
  const [incomeStatementData, setIncomeStatementData] = useState<any>(null);
  const [balanceSheetData, setBalanceSheetData] = useState<any>(null);

  // Modal State
  const [selectedPayment, setSelectedPayment] = useState<any>(null);
  const [isReconcileModalOpen, setIsReconcileModalOpen] = useState(false);

  useEffect(() => {
    try {
      const userStr =
        sessionStorage.getItem("schoolos_user") ||
        localStorage.getItem("schoolos_user");
      let parsedUser = null;
      if (userStr) {
        const parsed = JSON.parse(userStr);
        parsedUser = parsed.user || parsed;
      }
      const user = authUser || parsedUser;
      if (user) {
        setCurrentUser(user);

        const roles = (user.roles || (user.role ? [user.role] : [])).map(
          (r: any) => (typeof r === 'string' ? r : r.code)
        );
        const permitted = [
          "SUPER_ADMIN",
          "TENANT_ADMIN",
          "SCHOOL_ADMIN",
          "BURSAR",
          "ACCOUNTANT",
        ];
        const hasAccess = user.platformRole === 'SUPER_ADMIN' || roles.some((r: string) => permitted.includes(r));
        setIsAuthorized(hasAccess);
      } else if (authUser === null && !userStr) {
        setIsAuthorized(false);
      }
    } catch {
      setIsAuthorized(false);
    }
  }, [authUser]);

  const schoolId =
    activeWorkspace?.schoolId ||
    authUser?.schoolId ||
    currentUser?.schoolId ||
    (workspaces?.find((w: any) => w.type === 'TENANT') as any)?.schools?.[0]?.schoolId ||
    (currentUser?.schools && currentUser.schools[0]?.id) ||
    "";

  const getToken = () =>
    getAccessToken() ||
    sessionStorage.getItem("schoolos_session_token") ||
    localStorage.getItem("schoolos_session_token");

  const fetchCashbook = async () => {
    if (!schoolId) return;
    setIsLoading(true);
    try {
      const token = getToken();
      let url = `http://localhost:3005/api/v1/finance/reports/daily-cashbook?schoolId=${schoolId}`;
      if (selectedChannel) url += `&channel=${selectedChannel}`;
      if (startDate) url += `&startDate=${startDate}`;
      if (endDate) url += `&endDate=${endDate}`;

      const res = await fetch(url, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await res.json();
      if (res.ok) {
        setCashbookData(json.data);
      } else {
        setErrorMessage(json.message);
      }
    } catch (err: any) {
      setErrorMessage(err.message);
    } finally {
      setIsLoading(false);
    }
  };

  const fetchDebtorAging = async () => {
    if (!schoolId) return;
    setIsLoading(true);
    try {
      const token = getToken();
      let url = `http://localhost:3005/api/v1/finance/reports/debtor-aging?schoolId=${schoolId}`;
      if (debtorSearch) url += `&search=${encodeURIComponent(debtorSearch)}`;

      const res = await fetch(url, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await res.json();
      if (res.ok) {
        setDebtorAgingData(json.data);
      } else {
        setErrorMessage(json.message);
      }
    } catch (err: any) {
      setErrorMessage(err.message);
    } finally {
      setIsLoading(false);
    }
  };

  const fetchSubledgerAudit = async () => {
    if (!schoolId) return;
    setIsLoading(true);
    try {
      const token = getToken();
      const url = `http://localhost:3005/api/v1/finance/reports/subledger-audit?schoolId=${schoolId}`;

      const res = await fetch(url, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await res.json();
      if (res.ok) {
        setSubledgerAuditData(json.data);
      } else {
        setErrorMessage(json.message);
      }
    } catch (err: any) {
      setErrorMessage(err.message);
    } finally {
      setIsLoading(false);
    }
  };

  const fetchFeeRealization = async () => {
    if (!schoolId) return;
    setIsLoading(true);
    try {
      const token = getToken();
      const url = `http://localhost:3005/api/v1/finance/reports/fee-collection-summary?schoolId=${schoolId}`;

      const res = await fetch(url, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await res.json();
      if (res.ok) {
        setFeeRealizationData(json.data);
      } else {
        setErrorMessage(json.message);
      }
    } catch (err: any) {
      setErrorMessage(err.message);
    } finally {
      setIsLoading(false);
    }
  };

  const fetchTrialBalance = async () => {
    if (!schoolId) return;
    setIsLoading(true);
    try {
      const token = getToken();
      const res = await fetch(`http://localhost:3005/api/v1/finance/trial-balance?schoolId=${schoolId}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await res.json();
      if (res.ok) {
        const normalized = normalizeTrialBalanceResponse(json?.data);
        if (normalized.error || !normalized.data) {
          setTrialBalanceData(null);
          setErrorMessage(normalized.error || "Unable to parse Trial Balance data.");
        } else {
          setErrorMessage(null);
          setTrialBalanceData(normalized.data);
        }
      } else {
        setTrialBalanceData(null);
        setErrorMessage(json?.message || "Failed to load Trial Balance.");
      }
    } catch (err: any) {
      setErrorMessage(err.message);
    } finally {
      setIsLoading(false);
    }
  };

  const fetchIncomeStatement = async () => {
    if (!schoolId) return;
    setIsLoading(true);
    try {
      const token = getToken();
      let url = `http://localhost:3005/api/v1/finance/income-statement?schoolId=${schoolId}`;
      if (startDate) url += `&startDate=${startDate}`;
      if (endDate) url += `&endDate=${endDate}`;
      const res = await fetch(url, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await res.json();
      if (res.ok) {
        const normalized = normalizeIncomeStatementResponse(json?.data);
        if (normalized.error || !normalized.data) {
          setIncomeStatementData(null);
          setErrorMessage(normalized.error || "Unable to parse Income Statement data.");
        } else {
          setErrorMessage(null);
          setIncomeStatementData(normalized.data);
        }
      } else {
        setIncomeStatementData(null);
        setErrorMessage(json?.message || "Failed to load Income Statement.");
      }
    } catch (err: any) {
      setIncomeStatementData(null);
      setErrorMessage(err.message);
    } finally {
      setIsLoading(false);
    }
  };

  const fetchBalanceSheet = async () => {
    if (!schoolId) return;
    setIsLoading(true);
    try {
      const token = getToken();
      let url = `http://localhost:3005/api/v1/finance/balance-sheet?schoolId=${schoolId}`;
      if (endDate) url += `&asOfDate=${endDate}`;
      const res = await fetch(url, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await res.json();
      if (res.ok) {
        const normalized = normalizeBalanceSheetResponse(json?.data);
        if (normalized.error || !normalized.data) {
          setBalanceSheetData(null);
          setErrorMessage(normalized.error || "Unable to parse Balance Sheet data.");
        } else {
          setErrorMessage(null);
          setBalanceSheetData(normalized.data);
        }
      } else {
        setBalanceSheetData(null);
        setErrorMessage(json?.message || "Failed to load Balance Sheet.");
      }
    } catch (err: any) {
      setBalanceSheetData(null);
      setErrorMessage(err.message);
    } finally {
      setIsLoading(false);
    }
  };

  const downloadPdf = async (endpoint: string, filename: string) => {
    try {
      const token = getToken();
      const res = await fetch(`http://localhost:3005${endpoint}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.message || 'Failed to download PDF document');
      }
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);
    } catch (err: any) {
      alert('PDF Download Error: ' + err.message);
    }
  };

  useEffect(() => {
    if (isAuthorized && schoolId) {
      if (activeTab === "cashbook") fetchCashbook();
      else if (activeTab === "debtor-aging") fetchDebtorAging();
      else if (activeTab === "subledger-audit") fetchSubledgerAudit();
      else if (activeTab === "fee-realization") fetchFeeRealization();
      else if (activeTab === "trial-balance") fetchTrialBalance();
      else if (activeTab === "income-statement") fetchIncomeStatement();
      else if (activeTab === "balance-sheet") fetchBalanceSheet();
    }
  }, [isAuthorized, schoolId, activeTab]);

  if (isAuthorized === false) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex flex-col items-center justify-center p-6 text-center">
        <div className="max-w-md w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 shadow-sm">
          <div className="w-12 h-12 rounded-full bg-rose-100 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 flex items-center justify-center mx-auto mb-4 text-xl font-bold">
            🔒
          </div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100 mb-2">
            Access Restricted
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 mb-6">
            You do not have authorization to view financial reconciliation and audit reports.
            This area is restricted to bursary, accounting, and administrative staff.
          </p>
          <Link
            href="/dashboard"
            className="inline-block px-4 py-2 text-xs font-semibold bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition"
          >
            Return to Dashboard
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 p-6">
      {/* Top Header */}
      <div className="max-w-7xl mx-auto space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
          <div>
            <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 mb-1">
              <Link href="/dashboard" className="hover:underline">Dashboard</Link>
              <span>/</span>
              <Link href="/dashboard/finance/invoices" className="hover:underline">Finance</Link>
              <span>/</span>
              <span className="font-semibold text-slate-700 dark:text-slate-300">Reconciliation & Reports</span>
            </div>
            <h1 className="text-2xl font-black tracking-tight text-slate-900 dark:text-slate-100">
              Financial Reconciliation & Audit Reports
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Multi-channel settlement matching, debtor aging, control-account subledger audit, and revenue realization
            </p>
          </div>

          <div className="flex items-center gap-2">
            <Link
              href="/dashboard/finance/invoices"
              id="btn-goto-invoices"
              className="px-3 py-1.5 text-xs font-medium border border-slate-300 dark:border-slate-700 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              Invoices
            </Link>
            <Link
              href="/dashboard/finance/receipts"
              id="btn-goto-receipts"
              className="px-3 py-1.5 text-xs font-medium border border-slate-300 dark:border-slate-700 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              Receipts
            </Link>
            <Link
              href="/dashboard/finance/credit-notes"
              id="btn-goto-credit-notes"
              className="px-3 py-1.5 text-xs font-medium border border-slate-300 dark:border-slate-700 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              Credit Notes
            </Link>
            <Link
              href="/dashboard/finance/refunds"
              id="btn-goto-refunds"
              className="px-3 py-1.5 text-xs font-medium border border-slate-300 dark:border-slate-700 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              Refunds
            </Link>
            <Link
              href="/dashboard/finance/wallets"
              id="btn-goto-wallets"
              className="px-3 py-1.5 text-xs font-medium border border-slate-300 dark:border-slate-700 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-amber-500"
            >
              Wallets
            </Link>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex border-b border-slate-200 dark:border-slate-800 gap-2">
          <button
            id="tab-cashbook"
            onClick={() => setActiveTab("cashbook")}
            className={`pb-3 px-3 text-xs font-bold border-b-2 transition-all ${
              activeTab === "cashbook"
                ? "border-indigo-600 text-indigo-600 dark:text-indigo-400"
                : "border-transparent text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200"
            }`}
          >
            Cashbook & Settlement Reconciliation
          </button>
          <button
            id="tab-debtor-aging"
            onClick={() => setActiveTab("debtor-aging")}
            className={`pb-3 px-3 text-xs font-bold border-b-2 transition-all ${
              activeTab === "debtor-aging"
                ? "border-indigo-600 text-indigo-600 dark:text-indigo-400"
                : "border-transparent text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200"
            }`}
          >
            Debtor Aging Analysis
          </button>
          <button
            id="tab-subledger-audit"
            onClick={() => setActiveTab("subledger-audit")}
            className={`pb-3 px-3 text-xs font-bold border-b-2 transition-all ${
              activeTab === "subledger-audit"
                ? "border-indigo-600 text-indigo-600 dark:text-indigo-400"
                : "border-transparent text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200"
            }`}
          >
            GL Sub-ledger Integrity Audit
          </button>
          <button
            id="tab-fee-realization"
            onClick={() => setActiveTab("fee-realization")}
            className={`pb-3 px-3 text-xs font-bold border-b-2 transition-all ${
              activeTab === "fee-realization"
                ? "border-indigo-600 text-indigo-600 dark:text-indigo-400"
                : "border-transparent text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200"
            }`}
          >
            Fee Collection Summary
          </button>
          <button
            id="tab-trial-balance"
            onClick={() => setActiveTab("trial-balance")}
            className={`pb-3 px-3 text-xs font-bold border-b-2 transition-all ${
              activeTab === "trial-balance"
                ? "border-indigo-600 text-indigo-600 dark:text-indigo-400"
                : "border-transparent text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200"
            }`}
          >
            Trial Balance
          </button>
          <button
            id="tab-income-statement"
            onClick={() => setActiveTab("income-statement")}
            className={`pb-3 px-3 text-xs font-bold border-b-2 transition-all ${
              activeTab === "income-statement"
                ? "border-indigo-600 text-indigo-600 dark:text-indigo-400"
                : "border-transparent text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200"
            }`}
          >
            Income & Expenditure
          </button>
          <button
            id="tab-balance-sheet"
            onClick={() => setActiveTab("balance-sheet")}
            className={`pb-3 px-3 text-xs font-bold border-b-2 transition-all ${
              activeTab === "balance-sheet"
                ? "border-indigo-600 text-indigo-600 dark:text-indigo-400"
                : "border-transparent text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200"
            }`}
          >
            Balance Sheet
          </button>
        </div>

        {/* TAB 1: DAILY CASHBOOK & SETTLEMENT RECONCILIATION */}
        {activeTab === "cashbook" && (
          <div className="space-y-6">
            {/* KPI Cards */}
            {cashbookData && (
              <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
                <div className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xs">
                  <div className="text-xs text-slate-500 dark:text-slate-400 font-medium">Gross Collections</div>
                  <div className="text-lg font-bold text-slate-900 dark:text-slate-100 mt-1">
                    ₦{cashbookData.summary.grossTotal.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                  </div>
                  <div className="text-xs text-slate-400 mt-0.5">
                    {cashbookData.summary.totalRecords} total records
                  </div>
                </div>

                <div className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xs">
                  <div className="text-xs text-slate-500 dark:text-slate-400 font-medium">Confirmed & Settled</div>
                  <div className="text-lg font-bold text-emerald-600 dark:text-emerald-400 mt-1">
                    ₦{cashbookData.summary.confirmedTotal.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                  </div>
                  <div className="text-xs text-slate-400 mt-0.5">
                    Pending: ₦{cashbookData.summary.pendingTotal.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                  </div>
                </div>

                <div className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xs">
                  <div className="text-xs text-slate-500 dark:text-slate-400 font-medium">Net Cash in Till</div>
                  <div className="text-lg font-bold text-indigo-600 dark:text-indigo-400 mt-1">
                    ₦{cashbookData.summary.netCashInTill.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                  </div>
                  <div className="text-xs text-slate-400 mt-0.5">Cash Desk Physical Float</div>
                </div>

                <div className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xs">
                  <div className="text-xs text-slate-500 dark:text-slate-400 font-medium">Net Bank Inflow</div>
                  <div className="text-lg font-bold text-blue-600 dark:text-blue-400 mt-1">
                    ₦{cashbookData.summary.netBankInflow.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                  </div>
                  <div className="text-xs text-slate-400 mt-0.5">Transfers, POS & Online</div>
                </div>

                <div className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xs">
                  <div className="text-xs text-slate-500 dark:text-slate-400 font-medium">Reconciled Rate</div>
                  <div className="text-lg font-bold text-emerald-600 dark:text-emerald-400 mt-1">
                    {cashbookData.summary.reconciliation.reconciliationRate}%
                  </div>
                  <div className="text-xs text-slate-400 mt-0.5">
                    {cashbookData.summary.reconciliation.reconciledCount} reconciled of {cashbookData.summary.totalRecords}
                  </div>
                </div>
              </div>
            )}

            {/* Filter Bar */}
            <div className="flex flex-wrap items-center gap-3 p-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
              <div className="flex items-center gap-2">
                <label className="text-xs font-semibold text-slate-600 dark:text-slate-400">Channel:</label>
                <select
                  id="select-channel-filter"
                  value={selectedChannel}
                  onChange={(e) => setSelectedChannel(e.target.value)}
                  className="text-xs p-1.5 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                >
                  <option value="">All Channels</option>
                  <option value="CASH">Cash</option>
                  <option value="BANK_TRANSFER">Bank Transfer</option>
                  <option value="POS">POS Terminal</option>
                  <option value="ONLINE">Online Gateway</option>
                </select>
              </div>

              <div className="flex items-center gap-2">
                <label className="text-xs font-semibold text-slate-600 dark:text-slate-400">Date Range:</label>
                <input
                  type="date"
                  id="input-start-date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="text-xs p-1.5 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                />
                <span className="text-xs text-slate-400">to</span>
                <input
                  type="date"
                  id="input-end-date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="text-xs p-1.5 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                />
              </div>

              <button
                type="button"
                id="btn-apply-cashbook-filters"
                onClick={fetchCashbook}
                className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-lg transition"
              >
                Filter Records
              </button>

              <button
                type="button"
                id="btn-download-cashbook-pdf"
                onClick={() => {
                  let url = `/api/v1/finance/reports/daily-cashbook/pdf?schoolId=${schoolId}`;
                  if (selectedChannel) url += `&channel=${selectedChannel}`;
                  if (startDate) url += `&startDate=${startDate}`;
                  if (endDate) url += `&endDate=${endDate}`;
                  downloadPdf(url, `cashbook-report.pdf`);
                }}
                className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold rounded-lg transition flex items-center gap-1.5"
              >
                <Download size={13} />
                Download PDF
              </button>
            </div>

            {/* Batch Success Message */}
            {batchSuccessMessage && (
              <div
                id="banner-batch-success"
                className="p-3 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-lg text-xs font-semibold text-emerald-800 dark:text-emerald-200 flex justify-between items-center"
              >
                <span>✓ {batchSuccessMessage}</span>
                <button
                  type="button"
                  onClick={() => setBatchSuccessMessage(null)}
                  className="text-emerald-600 dark:text-emerald-400 hover:opacity-75"
                >
                  ✕
                </button>
              </div>
            )}

            {/* Payments Table */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xs overflow-hidden">
              <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <h3 className="text-sm font-bold">Settlement & Statement Reconciliation Ledger</h3>
                  <span className="text-xs text-slate-400">
                    {cashbookData?.records?.length || 0} transactions
                  </span>
                </div>

                {selectedPaymentIds.length > 0 && (
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-indigo-600 dark:text-indigo-400">
                      {selectedPaymentIds.length} payments selected
                    </span>
                    <button
                      type="button"
                      id="btn-open-batch-reconcile"
                      onClick={() => setIsBatchModalOpen(true)}
                      className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-lg shadow-xs transition"
                    >
                      Batch Reconcile ({selectedPaymentIds.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedPaymentIds([])}
                      className="px-2 py-1 text-xs text-slate-500 hover:text-slate-700 dark:hover:text-slate-300"
                    >
                      Clear
                    </button>
                  </div>
                )}
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 font-semibold">
                      <th className="p-3 w-8 text-center">
                        <input
                          type="checkbox"
                          id="checkbox-select-all-payments"
                          checked={
                            Boolean(cashbookData?.records?.length) &&
                            cashbookData?.records
                              ?.filter((p: any) => p.settlementStatus === "CONFIRMED")
                              ?.every((p: any) => selectedPaymentIds.includes(p.id))
                          }
                          onChange={(e) => {
                            if (e.target.checked) {
                              const confirmedIds =
                                cashbookData?.records
                                  ?.filter((p: any) => p.settlementStatus === "CONFIRMED")
                                  ?.map((p: any) => p.id) || [];
                              setSelectedPaymentIds(confirmedIds);
                            } else {
                              setSelectedPaymentIds([]);
                            }
                          }}
                          className="rounded border-slate-300 dark:border-slate-700 text-indigo-600 focus:ring-indigo-500"
                        />
                      </th>
                      <th className="p-3">Reference</th>
                      <th className="p-3">Date</th>
                      <th className="p-3">Student / Payer</th>
                      <th className="p-3">Channel</th>
                      <th className="p-3 text-right">Amount</th>
                      <th className="p-3 text-right">Allocated</th>
                      <th className="p-3 text-right">Unapplied</th>
                      <th className="p-3">Settlement</th>
                      <th className="p-3">Reconciliation</th>
                      <th className="p-3 text-center">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {cashbookData?.records?.map((p: any) => (
                      <tr
                        key={p.id}
                        className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition"
                      >
                        <td className="p-3 text-center">
                          {p.settlementStatus === "CONFIRMED" ? (
                            <input
                              type="checkbox"
                              id={`checkbox-select-payment-${p.id}`}
                              checked={selectedPaymentIds.includes(p.id)}
                              onChange={(e) => {
                                if (e.target.checked) {
                                  setSelectedPaymentIds((prev) => [...prev, p.id]);
                                } else {
                                  setSelectedPaymentIds((prev) => prev.filter((id) => id !== p.id));
                                }
                              }}
                              className="rounded border-slate-300 dark:border-slate-700 text-indigo-600 focus:ring-indigo-500"
                            />
                          ) : (
                            <span className="text-slate-300 dark:text-slate-700">—</span>
                          )}
                        </td>
                        <td className="p-3 font-mono font-bold text-slate-900 dark:text-slate-100">
                          {p.paymentNumber}
                        </td>
                        <td className="p-3 text-slate-500 dark:text-slate-400">
                          {new Date(p.paymentDate).toLocaleDateString()}
                        </td>
                        <td className="p-3">
                          <div className="font-semibold text-slate-800 dark:text-slate-200">
                            {p.student?.firstName} {p.student?.lastName}
                          </div>
                          <div className="text-[10px] text-slate-400">Payer: {p.payerName}</div>
                        </td>
                        <td className="p-3">
                          <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                            {p.channel}
                          </span>
                        </td>
                        <td className="p-3 text-right font-bold text-slate-900 dark:text-slate-100">
                          ₦{p.amount.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                        </td>
                        <td className="p-3 text-right text-emerald-600 dark:text-emerald-400">
                          ₦{p.allocatedAmount.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                        </td>
                        <td className="p-3 text-right text-indigo-600 dark:text-indigo-400">
                          ₦{p.unallocatedAmount.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                        </td>
                        <td className="p-3">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              p.settlementStatus === "CONFIRMED"
                                ? "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800"
                                : p.settlementStatus === "FAILED"
                                ? "bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-400 border border-rose-200 dark:border-rose-800"
                                : "bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-400 border border-amber-200 dark:border-amber-800"
                            }`}
                          >
                            {p.settlementStatus}
                          </span>
                        </td>
                        <td className="p-3">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              p.reconciliationStatus === "RECONCILED"
                                ? "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800"
                                : p.reconciliationStatus === "DISCREPANCY_FLAGGED"
                                ? "bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-400 border border-rose-200 dark:border-rose-800"
                                : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-700"
                            }`}
                          >
                            {p.reconciliationStatus}
                          </span>
                        </td>
                        <td className="p-3 text-center">
                          {p.settlementStatus === "CONFIRMED" && (
                            <button
                              type="button"
                              id={`btn-reconcile-row-${p.id}`}
                              onClick={() => {
                                setSelectedPayment(p);
                                setIsReconcileModalOpen(true);
                              }}
                              className="px-2.5 py-1 text-[11px] font-semibold bg-indigo-50 dark:bg-indigo-950/50 hover:bg-indigo-100 dark:hover:bg-indigo-900 border border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300 rounded-lg transition"
                            >
                              Reconcile
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: DEBTOR AGING ANALYSIS */}
        {activeTab === "debtor-aging" && (
          <div className="space-y-6">
            {/* Aging Summary Metric Cards */}
            {debtorAgingData && (
              <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
                <div className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xs">
                  <div className="text-xs text-slate-500 dark:text-slate-400 font-medium">Total Receivables</div>
                  <div className="text-lg font-bold text-slate-900 dark:text-slate-100 mt-1">
                    ₦{debtorAgingData.summary.totalReceivables.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                  </div>
                  <div className="text-xs text-slate-400 mt-0.5">
                    {debtorAgingData.summary.totalDebtors} debtors identified
                  </div>
                </div>

                <div className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xs">
                  <div className="text-xs text-emerald-600 dark:text-emerald-400 font-semibold">Current (0–30 Days)</div>
                  <div className="text-lg font-bold text-slate-900 dark:text-slate-100 mt-1">
                    ₦{debtorAgingData.summary.agingBuckets.current_0_30.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                  </div>
                  <div className="text-xs text-slate-400 mt-0.5">
                    {debtorAgingData.summary.percentages.current}% of total debt
                  </div>
                </div>

                <div className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xs">
                  <div className="text-xs text-amber-600 dark:text-amber-400 font-semibold">31–60 Days Overdue</div>
                  <div className="text-lg font-bold text-slate-900 dark:text-slate-100 mt-1">
                    ₦{debtorAgingData.summary.agingBuckets.days_31_60.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                  </div>
                  <div className="text-xs text-slate-400 mt-0.5">
                    {debtorAgingData.summary.percentages.days_31_60}% of total debt
                  </div>
                </div>

                <div className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xs">
                  <div className="text-xs text-orange-600 dark:text-orange-400 font-semibold">61–90 Days Overdue</div>
                  <div className="text-lg font-bold text-slate-900 dark:text-slate-100 mt-1">
                    ₦{debtorAgingData.summary.agingBuckets.days_61_90.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                  </div>
                  <div className="text-xs text-slate-400 mt-0.5">
                    {debtorAgingData.summary.percentages.days_61_90}% of total debt
                  </div>
                </div>

                <div className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xs">
                  <div className="text-xs text-rose-600 dark:text-rose-400 font-semibold">91+ Days Overdue</div>
                  <div className="text-lg font-bold text-slate-900 dark:text-slate-100 mt-1">
                    ₦{debtorAgingData.summary.agingBuckets.days_91_plus.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                  </div>
                  <div className="text-xs text-slate-400 mt-0.5">
                    {debtorAgingData.summary.percentages.days_91_plus}% of total debt
                  </div>
                </div>
              </div>
            )}

            {/* GL Cross-Reconciliation Match Banner */}
            {debtorAgingData?.summary?.glCrossReconciliation && (
              <div className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-xs">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold uppercase tracking-wide text-slate-500">
                      GL Control Reconciliation:
                    </span>
                    <span
                      className={`px-2.5 py-0.5 text-xs font-bold rounded-full ${
                        debtorAgingData.summary.glCrossReconciliation.isMatched
                          ? "bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800"
                          : "bg-rose-100 dark:bg-rose-950 text-rose-800 dark:text-rose-300 border border-rose-300 dark:border-rose-800"
                      }`}
                    >
                      {debtorAgingData.summary.glCrossReconciliation.status}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    Subledger Receivables: ₦{debtorAgingData.summary.glCrossReconciliation.subledgerTotalReceivables.toLocaleString(undefined, { minimumFractionDigits: 2 })} | GL Account 1200: ₦{debtorAgingData.summary.glCrossReconciliation.glAccount1200Balance.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                  </p>
                </div>
                <div className="text-right">
                  <div className="text-xs font-semibold text-slate-500">Variance:</div>
                  <div
                    className={`text-sm font-bold font-mono ${
                      debtorAgingData.summary.glCrossReconciliation.isMatched
                        ? "text-emerald-600 dark:text-emerald-400"
                        : "text-rose-600 dark:text-rose-400"
                    }`}
                  >
                    ₦{debtorAgingData.summary.glCrossReconciliation.variance.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                  </div>
                </div>
              </div>
            )}

            {/* Debtors List Table */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xs overflow-hidden">
              <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <h3 className="text-sm font-bold">Itemized Student Debtor Aging Registry</h3>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    id="input-search-debtor"
                    placeholder="Search by student name or ID..."
                    value={debtorSearch}
                    onChange={(e) => setDebtorSearch(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && fetchDebtorAging()}
                    className="text-xs p-1.5 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950 w-64"
                  />
                  <button
                    type="button"
                    id="btn-search-debtors"
                    onClick={fetchDebtorAging}
                    className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-lg"
                  >
                    Search
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 font-semibold">
                      <th className="p-3">Student</th>
                      <th className="p-3">Class / Campus</th>
                      <th className="p-3 text-center">Open Invoices</th>
                      <th className="p-3 text-right">Invoiced</th>
                      <th className="p-3 text-right">Paid</th>
                      <th className="p-3 text-right">Credited</th>
                      <th className="p-3 text-right font-bold text-slate-900 dark:text-slate-100">Total Outstanding</th>
                      <th className="p-3 text-right">0–30 Days</th>
                      <th className="p-3 text-right">31–60 Days</th>
                      <th className="p-3 text-right">61–90 Days</th>
                      <th className="p-3 text-right">91+ Days</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {debtorAgingData?.debtors?.map((d: any) => (
                      <tr key={d.studentId} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="p-3">
                          <div className="font-bold text-slate-900 dark:text-slate-100">{d.studentName}</div>
                          <div className="text-[10px] text-slate-400 font-mono">{d.studentNumber}</div>
                        </td>
                        <td className="p-3 text-slate-600 dark:text-slate-400">
                          <div>{d.className}</div>
                          <div className="text-[10px] text-slate-400">{d.campusName}</div>
                        </td>
                        <td className="p-3 text-center font-semibold">{d.openInvoiceCount}</td>
                        <td className="p-3 text-right">
                          ₦{d.totalInvoiced.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                        </td>
                        <td className="p-3 text-right text-emerald-600 dark:text-emerald-400">
                          ₦{d.totalPaid.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                        </td>
                        <td className="p-3 text-right text-indigo-600 dark:text-indigo-400">
                          ₦{d.totalCredited.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                        </td>
                        <td className="p-3 text-right font-bold text-rose-600 dark:text-rose-400">
                          ₦{d.balanceRemaining.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                        </td>
                        <td className="p-3 text-right font-medium text-emerald-600 dark:text-emerald-400">
                          {d.current > 0 ? `₦${d.current.toLocaleString(undefined, { minimumFractionDigits: 2 })}` : "—"}
                        </td>
                        <td className="p-3 text-right font-medium text-amber-600 dark:text-amber-400">
                          {d.days31To60 > 0 ? `₦${d.days31To60.toLocaleString(undefined, { minimumFractionDigits: 2 })}` : "—"}
                        </td>
                        <td className="p-3 text-right font-medium text-orange-600 dark:text-orange-400">
                          {d.days61To90 > 0 ? `₦${d.days61To90.toLocaleString(undefined, { minimumFractionDigits: 2 })}` : "—"}
                        </td>
                        <td className="p-3 text-right font-medium text-rose-600 dark:text-rose-400">
                          {d.days91Plus > 0 ? `₦${d.days91Plus.toLocaleString(undefined, { minimumFractionDigits: 2 })}` : "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: GENERAL LEDGER SUB-LEDGER INTEGRITY AUDIT */}
        {activeTab === "subledger-audit" && (
          <div className="space-y-6">
            {subledgerAuditData && (
              <>
                {/* Global Status Banner */}
                <div
                  id="banner-audit-status"
                  className={`p-4 rounded-xl border flex items-center justify-between shadow-xs ${
                    subledgerAuditData.status === "ALL_CONTROLS_VERIFIED"
                      ? "bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200"
                      : "bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-900 dark:text-rose-200"
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <span className="text-2xl">
                      {subledgerAuditData.status === "ALL_CONTROLS_VERIFIED" ? "🛡️" : "⚠️"}
                    </span>
                    <div>
                      <h3 className="font-bold text-sm">
                        {subledgerAuditData.status === "ALL_CONTROLS_VERIFIED"
                          ? "All Financial Controls & Invariants Verified"
                          : "Financial Integrity Discrepancies Detected"}
                      </h3>
                      <p className="text-xs opacity-80">
                        {subledgerAuditData.status === "ALL_CONTROLS_VERIFIED"
                          ? "6 of 6 control accounts, trial balances, and fund conservation invariants match with 0.00 variance."
                          : "Immediate bursary review required. Subledger balances or journal sums do not agree."}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="text-xs font-mono font-bold text-slate-500">
                      Audit Timestamp: {new Date(subledgerAuditData.auditTimestamp).toLocaleTimeString()}
                    </div>
                    <button
                      type="button"
                      id="btn-download-subledger-pdf"
                      onClick={() => downloadPdf(`/api/v1/finance/reports/subledger-audit/pdf?schoolId=${schoolId}`, `subledger-integrity-audit-${schoolId}.pdf`)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-lg shadow-xs transition-colors"
                    >
                      <Download size={14} />
                      <span>Download Audit PDF</span>
                    </button>
                  </div>
                </div>

                {/* 6 Automated Control Cards */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {subledgerAuditData.controls.map((ctrl: any) => (
                    <div
                      key={ctrl.id}
                      className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xs space-y-3"
                    >
                      <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
                        <span className="text-xs font-bold font-mono text-slate-500">{ctrl.id}</span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            ctrl.status === "MATCHED"
                              ? "bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300"
                              : "bg-rose-100 dark:bg-rose-950 text-rose-800 dark:text-rose-300"
                          }`}
                        >
                          {ctrl.status}
                        </span>
                      </div>

                      <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">{ctrl.title}</h4>
                      <p className="text-xs text-slate-500 dark:text-slate-400">{ctrl.description}</p>

                      {ctrl.subledgerValue !== undefined && (
                        <div className="bg-slate-50 dark:bg-slate-800/40 p-2.5 rounded-lg text-xs space-y-1">
                          <div className="flex justify-between">
                            <span className="text-slate-500">{ctrl.subledgerMetric}:</span>
                            <span className="font-bold">₦{ctrl.subledgerValue.toLocaleString(undefined, { minimumFractionDigits: 2 })}</span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-slate-500">GL Account {ctrl.glAccountCode} Balance:</span>
                            <span className="font-bold">₦{ctrl.glBalance.toLocaleString(undefined, { minimumFractionDigits: 2 })}</span>
                          </div>
                          <div className="flex justify-between pt-1 border-t border-slate-200 dark:border-slate-700">
                            <span className="text-slate-500 font-semibold">Variance:</span>
                            <span className={`font-bold font-mono ${ctrl.variance === 0 ? "text-emerald-600" : "text-rose-600"}`}>
                              ₦{ctrl.variance.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                            </span>
                          </div>
                        </div>
                      )}

                      {ctrl.totalDebits !== undefined && (
                        <div className="bg-slate-50 dark:bg-slate-800/40 p-2.5 rounded-lg text-xs space-y-1">
                          <div className="flex justify-between">
                            <span className="text-slate-500">Total Posted Debits:</span>
                            <span className="font-bold text-emerald-600">₦{ctrl.totalDebits.toLocaleString(undefined, { minimumFractionDigits: 2 })}</span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-slate-500">Total Posted Credits:</span>
                            <span className="font-bold text-emerald-600">₦{ctrl.totalCredits.toLocaleString(undefined, { minimumFractionDigits: 2 })}</span>
                          </div>
                          <div className="flex justify-between pt-1 border-t border-slate-200 dark:border-slate-700">
                            <span className="text-slate-500 font-semibold">Trial Balance Imbalance:</span>
                            <span className="font-bold font-mono text-emerald-600">₦{ctrl.variance.toLocaleString(undefined, { minimumFractionDigits: 2 })}</span>
                          </div>
                        </div>
                      )}

                      {ctrl.totalRecordsAudited !== undefined && (
                        <div className="bg-slate-50 dark:bg-slate-800/40 p-2.5 rounded-lg text-xs space-y-1">
                          <div className="flex justify-between">
                            <span className="text-slate-500">Payments Scanned:</span>
                            <span className="font-bold">{ctrl.totalRecordsAudited}</span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-slate-500">Conservation Compliant:</span>
                            <span className="font-bold text-emerald-600">{ctrl.compliantCount}</span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-slate-500">Violations:</span>
                            <span className={`font-bold ${ctrl.violationCount === 0 ? "text-emerald-600" : "text-rose-600"}`}>
                              {ctrl.violationCount}
                            </span>
                          </div>
                        </div>
                      )}

                      {ctrl.totalInvoicesAudited !== undefined && (
                        <div className="bg-slate-50 dark:bg-slate-800/40 p-2.5 rounded-lg text-xs space-y-1">
                          <div className="flex justify-between">
                            <span className="text-slate-500">Invoices Audited:</span>
                            <span className="font-bold">{ctrl.totalInvoicesAudited}</span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-slate-500">Item Total Matching:</span>
                            <span className="font-bold text-emerald-600">{ctrl.compliantCount}</span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-slate-500">Item Sum Mismatches:</span>
                            <span className="font-bold text-emerald-600">{ctrl.violationCount}</span>
                          </div>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        )}

        {/* TAB 4: FEE COLLECTION & REALIZATION SUMMARY */}
        {activeTab === "fee-realization" && (
          <div className="space-y-6">
            {feeRealizationData && (
              <>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                  <div className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xs">
                    <div className="text-xs text-slate-500 font-medium">Total Invoiced</div>
                    <div className="text-lg font-bold text-slate-900 dark:text-slate-100 mt-1">
                      ₦{feeRealizationData.summary.totalInvoiced.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                    </div>
                  </div>
                  <div className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xs">
                    <div className="text-xs text-slate-500 font-medium">Total Discounted / Credited</div>
                    <div className="text-lg font-bold text-indigo-600 mt-1">
                      ₦{feeRealizationData.summary.totalCredited.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                    </div>
                  </div>
                  <div className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xs">
                    <div className="text-xs text-slate-500 font-medium">Total Collected</div>
                    <div className="text-lg font-bold text-emerald-600 mt-1">
                      ₦{feeRealizationData.summary.totalCollected.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                    </div>
                  </div>
                  <div className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xs">
                    <div className="text-xs text-slate-500 font-medium">Realization Rate</div>
                    <div className="text-lg font-bold text-emerald-600 mt-1">
                      {feeRealizationData.summary.collectionRatePercentage}%
                    </div>
                  </div>
                </div>

                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 shadow-xs">
                  <h3 className="text-sm font-bold mb-4">Revenue Realization by Fee Category</h3>
                  <div className="space-y-4">
                    {feeRealizationData.categories.map((cat: any) => (
                      <div key={cat.category} className="space-y-1.5">
                        <div className="flex justify-between text-xs font-semibold">
                          <span>{cat.category}</span>
                          <span>₦{cat.invoicedAmount.toLocaleString(undefined, { minimumFractionDigits: 2 })} ({cat.percentageOfTotalBilled}%)</span>
                        </div>
                        <div className="w-full bg-slate-100 dark:bg-slate-800 rounded-full h-2 overflow-hidden">
                          <div
                            className="bg-indigo-600 h-2 rounded-full"
                            style={{ width: `${Math.min(100, cat.percentageOfTotalBilled)}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </>
            )}
          </div>
        )}

        {/* TAB 5: TRIAL BALANCE */}
        {activeTab === "trial-balance" && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4 p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xs">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  Institutional General Ledger Trial Balance
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Full double-entry verification of all debit and credit account balances.
                </p>
              </div>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  id="btn-download-tb-pdf"
                  onClick={() => downloadPdf(`/api/v1/finance/trial-balance/pdf?schoolId=${schoolId}`, `trial-balance-${schoolId}.pdf`)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-lg shadow-xs transition-colors"
                >
                  <Download size={14} />
                  <span>Download Trial Balance (PDF)</span>
                </button>
              </div>
            </div>

            {trialBalanceData && (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xs">
                    <div className="text-xs text-slate-500 dark:text-slate-400 font-medium">Total Debits</div>
                    <div className="text-lg font-bold text-slate-900 dark:text-slate-100 mt-1">
                      {formatNairaAmount(trialBalanceData.grandDebit)}
                    </div>
                  </div>
                  <div className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xs">
                    <div className="text-xs text-slate-500 dark:text-slate-400 font-medium">Total Credits</div>
                    <div className="text-lg font-bold text-slate-900 dark:text-slate-100 mt-1">
                      {formatNairaAmount(trialBalanceData.grandCredit)}
                    </div>
                  </div>
                  <div className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xs">
                    <div className="text-xs text-slate-500 dark:text-slate-400 font-medium">Equilibrium Status</div>
                    <div className="mt-1">
                      <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold ${
                        trialBalanceData.isBalanced
                          ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-400"
                          : "bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-400"
                      }`}>
                        {trialBalanceData.isBalanced ? "BALANCED (0.00 VARIANCE)" : "IMBALANCE DETECTED"}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xs overflow-hidden">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 font-semibold">
                        <th className="p-3">Account Code</th>
                        <th className="p-3">Account Name</th>
                        <th className="p-3">Account Type</th>
                        <th className="p-3 text-right">Debit (₦)</th>
                        <th className="p-3 text-right">Credit (₦)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {trialBalanceData.rows.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="p-6 text-center text-slate-500">
                            No posted General Ledger accounts or balances found for this period.
                          </td>
                        </tr>
                      ) : (
                        trialBalanceData.rows.map((acc: any) => (
                          <tr key={acc.id || acc.code} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                            <td className="p-3 font-mono font-bold text-slate-900 dark:text-slate-100">{acc.code}</td>
                            <td className="p-3 font-medium text-slate-800 dark:text-slate-200">{acc.name}</td>
                            <td className="p-3 text-slate-500">{acc.category}</td>
                            <td className="p-3 text-right font-mono font-medium">
                              {acc.totalDebit > 0 ? formatNairaAmount(acc.totalDebit) : "—"}
                            </td>
                            <td className="p-3 text-right font-mono font-medium">
                              {acc.totalCredit > 0 ? formatNairaAmount(acc.totalCredit) : "—"}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                    <tfoot>
                      <tr className="bg-slate-50 dark:bg-slate-800/80 font-bold border-t-2 border-slate-300 dark:border-slate-700">
                        <td colSpan={3} className="p-3 text-right">Trial Balance Grand Totals:</td>
                        <td className="p-3 text-right font-mono text-indigo-600 dark:text-indigo-400">
                          {formatNairaAmount(trialBalanceData.grandDebit)}
                        </td>
                        <td className="p-3 text-right font-mono text-indigo-600 dark:text-indigo-400">
                          {formatNairaAmount(trialBalanceData.grandCredit)}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </>
            )}
          </div>
        )}

        {/* TAB 6: INCOME STATEMENT / STATEMENT OF COMPREHENSIVE INCOME */}
        {activeTab === "income-statement" && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4 p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xs">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  Statement of Comprehensive Income & Operating Performance
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Operating revenues, contra-revenues, and operating expenditures summary.
                </p>
              </div>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  id="btn-download-income-pdf"
                  onClick={() => {
                    let url = `/api/v1/finance/income-statement/pdf?schoolId=${schoolId}`;
                    if (startDate) url += `&startDate=${startDate}`;
                    if (endDate) url += `&endDate=${endDate}`;
                    downloadPdf(url, `income-statement-${schoolId}.pdf`);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-lg shadow-xs transition-colors"
                >
                  <Download size={14} />
                  <span>Download Income Statement (PDF)</span>
                </button>
              </div>
            </div>

            {incomeStatementData && (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
                  <div className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xs">
                    <div className="text-xs text-slate-500 dark:text-slate-400 font-medium">Gross Billed Revenue</div>
                    <div className="text-lg font-bold text-slate-900 dark:text-slate-100 mt-1">
                      {formatNairaAmount(incomeStatementData.totalRevenue)}
                    </div>
                  </div>
                  <div className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xs">
                    <div className="text-xs text-slate-500 dark:text-slate-400 font-medium">Discounts / Contra-Rev</div>
                    <div className="text-lg font-bold text-amber-600 dark:text-amber-400 mt-1">
                      {formatNairaAmount(incomeStatementData.contraRevenueTotal)}
                    </div>
                  </div>
                  <div className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xs">
                    <div className="text-xs text-slate-500 dark:text-slate-400 font-medium">Operating Expenditures</div>
                    <div className="text-lg font-bold text-rose-600 dark:text-rose-400 mt-1">
                      {formatNairaAmount(incomeStatementData.totalExpenses)}
                    </div>
                  </div>
                  <div className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xs">
                    <div className="text-xs text-slate-500 dark:text-slate-400 font-medium">Net Operating Surplus</div>
                    <div className="text-lg font-bold text-emerald-600 dark:text-emerald-400 mt-1">
                      {formatNairaAmount(incomeStatementData.netOperatingSurplus)}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  {/* Revenue Accounts */}
                  <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 shadow-xs space-y-4">
                    <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100 border-b pb-2 border-slate-100 dark:border-slate-800">
                      Operating Revenues
                    </h4>
                    <div className="space-y-2">
                      {incomeStatementData.revenues?.length ? (
                        incomeStatementData.revenues.map((acc: any) => (
                          <div key={acc.id || acc.code} className="flex justify-between text-xs">
                            <span className="text-slate-600 dark:text-slate-400">{acc.code} - {acc.name}</span>
                            <span className="font-mono font-bold">{formatNairaAmount(acc.amount)}</span>
                          </div>
                        ))
                      ) : (
                        <p className="text-xs text-slate-400 italic">No operating revenues recognized in selected period.</p>
                      )}
                    </div>
                    <div className="border-t border-slate-200 dark:border-slate-700 pt-2 flex justify-between font-bold text-xs">
                      <span>Total Operating Revenue:</span>
                      <span className="text-emerald-600 font-mono">{formatNairaAmount(incomeStatementData.totalRevenue)}</span>
                    </div>
                  </div>

                  {/* Expense Accounts */}
                  <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 shadow-xs space-y-4">
                    <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100 border-b pb-2 border-slate-100 dark:border-slate-800">
                      Operating Expenditures
                    </h4>
                    <div className="space-y-2">
                      {incomeStatementData.expenses?.length ? (
                        incomeStatementData.expenses.map((acc: any) => (
                          <div key={acc.id || acc.code} className="flex justify-between text-xs">
                            <span className="text-slate-600 dark:text-slate-400">{acc.code} - {acc.name}</span>
                            <span className="font-mono font-bold">{formatNairaAmount(acc.amount)}</span>
                          </div>
                        ))
                      ) : (
                        <p className="text-xs text-slate-400 italic">No operating expenditures recognized in selected period.</p>
                      )}
                    </div>
                    <div className="border-t border-slate-200 dark:border-slate-700 pt-2 flex justify-between font-bold text-xs">
                      <span>Total Operating Expenses:</span>
                      <span className="text-rose-600 font-mono">{formatNairaAmount(incomeStatementData.totalExpenses)}</span>
                    </div>
                  </div>
                </div>
              </>
            )}
          </div>
        )}

        {/* TAB 7: BALANCE SHEET / STATEMENT OF FINANCIAL POSITION */}
        {activeTab === "balance-sheet" && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4 p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xs">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  Statement of Financial Position (Balance Sheet)
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Institutional assets, liabilities, and retained operating reserves.
                </p>
              </div>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  id="btn-download-bs-pdf"
                  onClick={() => {
                    let url = `/api/v1/finance/balance-sheet/pdf?schoolId=${schoolId}`;
                    if (endDate) url += `&asOfDate=${endDate}`;
                    downloadPdf(url, `balance-sheet-${schoolId}.pdf`);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-lg shadow-xs transition-colors"
                >
                  <Download size={14} />
                  <span>Download Balance Sheet (PDF)</span>
                </button>
              </div>
            </div>

            {balanceSheetData && (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xs">
                    <div className="text-xs text-slate-500 dark:text-slate-400 font-medium">Total Assets</div>
                    <div className="text-lg font-bold text-slate-900 dark:text-slate-100 mt-1">
                      {formatNairaAmount(balanceSheetData.totalAssets)}
                    </div>
                  </div>
                  <div className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xs">
                    <div className="text-xs text-slate-500 dark:text-slate-400 font-medium">Total Liabilities + Equity</div>
                    <div className="text-lg font-bold text-slate-900 dark:text-slate-100 mt-1">
                      {formatNairaAmount(balanceSheetData.totalLiabilitiesAndEquity)}
                    </div>
                  </div>
                  <div className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xs">
                    <div className="text-xs text-slate-500 dark:text-slate-400 font-medium">Balance Sheet Status</div>
                    <div className="mt-1">
                      <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold ${
                        balanceSheetData.isBalanced
                          ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-400"
                          : "bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-400"
                      }`}>
                        {balanceSheetData.isBalanced ? "EQUILIBRIUM VERIFIED (A = L + E)" : "EQUATION IMBALANCE"}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                  {/* Assets */}
                  <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 shadow-xs space-y-4">
                    <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100 border-b pb-2 border-slate-100 dark:border-slate-800">
                      Assets
                    </h4>
                    <div className="space-y-2">
                      {balanceSheetData.assets?.length ? (
                        balanceSheetData.assets.map((acc: any) => (
                          <div key={acc.id || acc.code} className="flex justify-between text-xs">
                            <span className="text-slate-600 dark:text-slate-400">{acc.code} - {acc.name}</span>
                            <span className="font-mono font-bold">{formatNairaAmount(acc.amount)}</span>
                          </div>
                        ))
                      ) : (
                        <p className="text-xs text-slate-400 italic">No assets recognized.</p>
                      )}
                    </div>
                    <div className="border-t border-slate-200 dark:border-slate-700 pt-2 flex justify-between font-bold text-xs">
                      <span>Total Assets:</span>
                      <span className="text-indigo-600 font-mono">{formatNairaAmount(balanceSheetData.totalAssets)}</span>
                    </div>
                  </div>

                  {/* Liabilities */}
                  <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 shadow-xs space-y-4">
                    <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100 border-b pb-2 border-slate-100 dark:border-slate-800">
                      Liabilities
                    </h4>
                    <div className="space-y-2">
                      {balanceSheetData.liabilities?.length ? (
                        balanceSheetData.liabilities.map((acc: any) => (
                          <div key={acc.id || acc.code} className="flex justify-between text-xs">
                            <span className="text-slate-600 dark:text-slate-400">{acc.code} - {acc.name}</span>
                            <span className="font-mono font-bold">{formatNairaAmount(acc.amount)}</span>
                          </div>
                        ))
                      ) : (
                        <p className="text-xs text-slate-400 italic">No external liabilities recognized.</p>
                      )}
                    </div>
                    <div className="border-t border-slate-200 dark:border-slate-700 pt-2 flex justify-between font-bold text-xs">
                      <span>Total Liabilities:</span>
                      <span className="text-rose-600 font-mono">{formatNairaAmount(balanceSheetData.totalLiabilities)}</span>
                    </div>
                  </div>

                  {/* Equity */}
                  <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 shadow-xs space-y-4">
                    <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100 border-b pb-2 border-slate-100 dark:border-slate-800">
                      Equity & Reserves
                    </h4>
                    <div className="space-y-2">
                      {balanceSheetData.equity?.length ? (
                        balanceSheetData.equity.map((acc: any) => (
                          <div key={acc.id || acc.code} className="flex justify-between text-xs">
                            <span className="text-slate-600 dark:text-slate-400">{acc.code} - {acc.name}</span>
                            <span className="font-mono font-bold">{formatNairaAmount(acc.amount)}</span>
                          </div>
                        ))
                      ) : (
                        <p className="text-xs text-slate-400 italic">No equity accounts recognized.</p>
                      )}
                    </div>
                    <div className="border-t border-slate-200 dark:border-slate-700 pt-2 flex justify-between font-bold text-xs">
                      <span>Total Equity:</span>
                      <span className="text-emerald-600 font-mono">{formatNairaAmount(balanceSheetData.totalEquity)}</span>
                    </div>
                  </div>
                </div>
              </>
            )}
          </div>
        )}
      </div>

      {/* Reconciliation Modal */}
      <ReconcilePaymentModal
        isOpen={isReconcileModalOpen}
        schoolId={schoolId}
        onClose={() => {
          setIsReconcileModalOpen(false);
          setSelectedPayment(null);
        }}
        payment={selectedPayment}
        onSuccess={() => {
          fetchCashbook();
        }}
      />

      {/* Batch Reconciliation Modal */}
      <BatchReconcileModal
        isOpen={isBatchModalOpen}
        onClose={() => setIsBatchModalOpen(false)}
        onSuccess={(submitted, reconciled) => {
          setBatchSuccessMessage(`Successfully reconciled ${reconciled} of ${submitted} payments in batch.`);
          setSelectedPaymentIds([]);
          fetchCashbook();
        }}
        paymentIds={selectedPaymentIds}
        schoolId={schoolId}
      />
    </div>
  );
}
