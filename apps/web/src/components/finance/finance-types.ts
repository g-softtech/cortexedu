export type FinInvoiceStatus =
  | 'DRAFT'
  | 'ISSUED'
  | 'PAID'
  | 'PARTIALLY_PAID'
  | 'OVERDUE'
  | 'VOIDED';

export type FinBillingRunStatus =
  | 'PENDING'
  | 'PROCESSING'
  | 'COMPLETED'
  | 'PARTIALLY_FAILED'
  | 'FAILED';

export type FinBillingTargetType =
  | 'SCHOOL_WIDE'
  | 'CAMPUS'
  | 'CLASS'
  | 'CLASS_ARM';

export type FinFeeCategory =
  | 'TUITION'
  | 'FACILITY_LEVY'
  | 'DEVELOPMENT_LEVY'
  | 'EXAMINATION'
  | 'ELECTIVE_ACTIVITY'
  | 'MATERIAL'
  | 'BOARDING'
  | 'OTHER';

export interface StudentReference {
  id: string;
  studentNumber: string;
  firstName: string;
  lastName: string;
  middleName?: string | null;
  status?: string;
  currentClass?: { id: string; name: string } | null;
  currentArm?: { id: string; name: string } | null;
}

export interface NamedReference {
  id: string;
  name: string;
}

export interface InvoiceItem {
  id: string;
  name: string;
  category: FinFeeCategory | string;
  quantity: number;
  unitAmount: number | string;
  subtotalAmount: number | string;
  description?: string | null;
  revenueAccount?: {
    id: string;
    code: string;
    name: string;
    category?: string;
  } | null;
}

export interface JournalLine {
  id: string;
  debit: number | string;
  credit: number | string;
  description?: string | null;
  account: {
    id: string;
    code: string;
    name: string;
    category?: string;
  };
}

export interface JournalEntry {
  id: string;
  entryNumber: string;
  entryDate: string;
  postedAt?: string | null;
  lines: JournalLine[];
}

export interface InvoiceAuditLog {
  id: string;
  action: string;
  performedBy: string;
  metadata?: any;
  createdAt: string;
}

export interface ReplacedInvoiceReference {
  id: string;
  invoiceNumber: string;
  totalAmount: number | string;
  voidReason?: string | null;
  voidedAt?: string | null;
}

export interface InvoiceRecord {
  id: string;
  invoiceNumber: string;
  status: FinInvoiceStatus;
  issueDate: string;
  dueDate: string;
  totalAmount: number | string;
  paidAmount: number | string;
  balanceRemaining: number | string;
  voidReason?: string | null;
  voidedAt?: string | null;
  notes?: string | null;
  createdAt: string;
  updatedAt?: string;
  student: StudentReference;
  academicYear: NamedReference;
  term: NamedReference;
  campus?: NamedReference | null;
  feeStructure?: NamedReference | null;
  billingRunId?: string | null;
  items?: InvoiceItem[];
  journalEntry?: JournalEntry | null;
  auditLogs?: InvoiceAuditLog[];
  replacedInvoice?: ReplacedInvoiceReference | null;
  payments?: any[];
}

export interface BillingRunFailureRecord {
  studentId: string;
  studentName?: string;
  error: string;
  timestamp: string;
}

export interface BillingRunRecord {
  id: string;
  runNumber: string;
  targetType: FinBillingTargetType;
  targetScopeId: string;
  status: FinBillingRunStatus;
  totalEligible: number;
  totalGenerated: number;
  totalSkipped: number;
  totalFailed: number;
  totalInvoiced: number | string;
  effectiveDate?: string | null;
  dueDate: string;
  startedAt?: string | null;
  completedAt?: string | null;
  leaseWorkerToken?: string | null;
  leaseExpiresAt?: string | null;
  notes?: string | null;
  createdAt: string;
  academicYear: NamedReference;
  term: NamedReference;
  feeStructure: NamedReference;
  campus?: NamedReference | null;
  failureLog?: BillingRunFailureRecord[] | null;
}

export interface ChartOfAccount {
  id: string;
  code: string;
  name: string;
  category: 'ASSET' | 'LIABILITY' | 'EQUITY' | 'REVENUE' | 'EXPENSE';
}

export function formatCurrency(amount: number | string): string {
  const num = typeof amount === 'string' ? parseFloat(amount) : amount;
  if (isNaN(num)) return '₦0.00';
  return '₦' + num.toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function formatDate(dateString?: string | null): string {
  if (!dateString) return '—';
  try {
    const d = new Date(dateString);
    if (isNaN(d.getTime())) return String(dateString);
    return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  } catch {
    return String(dateString);
  }
}

export type FinWalletStatus = 'ACTIVE' | 'SUSPENDED' | 'CLOSED';
export type FinWalletTransactionType =
  | 'CREDIT_TOPUP'
  | 'DEBIT_INVOICE_PAYMENT'
  | 'DEBIT_WITHDRAWAL'
  | 'CREDIT_INVOICE_REFUND'
  | 'REVERSAL'
  | 'ADMIN_ADJUSTMENT';
export type FinWalletTransactionDirection = 'CREDIT' | 'DEBIT';
export type FinWalletTransactionStatus = 'COMPLETED' | 'FAILED' | 'REVERSED';

export interface StudentWard {
  id: string;
  studentNumber: string;
  firstName: string;
  lastName: string;
  fullName?: string;
  campusName?: string | null;
  relationship?: string;
  isPrimary?: boolean;
}

export interface GuardianReference {
  id: string;
  firstName: string;
  lastName: string;
  fullName?: string;
  email?: string | null;
  phone?: string | null;
  wards?: StudentWard[];
}

export interface FamilyWalletRecord {
  id: string;
  tenantId: string;
  schoolId: string;
  guardianId: string;
  walletNumber: string;
  status: FinWalletStatus;
  balance: number | string;
  currency: string;
  notes?: string | null;
  createdAt: string;
  updatedAt: string;
  guardian: GuardianReference;
  transactions?: WalletTransactionRecord[];
  _count?: {
    transactions?: number;
  };
}

export interface WalletTransactionRecord {
  id: string;
  walletId: string;
  transactionNumber: string;
  type: FinWalletTransactionType;
  direction: FinWalletTransactionDirection;
  amount: number | string;
  balanceBefore: number | string;
  balanceAfter: number | string;
  paymentChannel?: string | null;
  reference?: string | null;
  idempotencyKey?: string | null;
  status: FinWalletTransactionStatus;
  notes?: string | null;
  createdAt: string;
  invoiceId?: string | null;
  paymentId?: string | null;
  journalEntryId?: string | null;
  studentId?: string | null;
  student?: {
    id: string;
    studentNumber: string;
    firstName: string;
    lastName: string;
  } | null;
  invoice?: {
    id: string;
    invoiceNumber: string;
    totalAmount: number | string;
    balanceRemaining: number | string;
  } | null;
  payment?: {
    id: string;
    paymentNumber: string;
    amount: number | string;
    receipt?: {
      id: string;
      receiptNumber: string;
    } | null;
  } | null;
  wallet?: {
    id: string;
    walletNumber: string;
    guardian?: {
      firstName: string;
      lastName: string;
    };
  };
}

export function isWalletTransactionCredit(tx: {
  direction?: string | null;
  type?: string | null;
}): boolean {
  if (tx.direction === 'CREDIT') return true;
  if (tx.direction === 'DEBIT') return false;
  const type = tx.type || '';
  return type.startsWith('CREDIT_') || type === 'TOP_UP' || type === 'REFUND';
}

const WALLET_TYPE_LABELS: Record<string, string> = {
  CREDIT_TOPUP: 'Wallet Top-Up',
  TOP_UP: 'Wallet Top-Up',
  DEBIT_INVOICE_PAYMENT: 'Invoice Payment',
  CREDIT_REFUND: 'Wallet Refund',
  REFUND: 'Wallet Refund',
  CREDIT_ADJUSTMENT: 'Wallet Credit Adjustment',
  DEBIT_ADJUSTMENT: 'Wallet Debit Adjustment',
  DEBIT_WITHDRAWAL: 'Wallet Withdrawal',
};

const CHANNEL_LABELS: Record<string, string> = {
  ONLINE_GATEWAY: 'Online Gateway',
  BANK_TRANSFER: 'Bank Transfer',
  CASH: 'Cash',
  POS: 'POS',
  WALLET: 'Wallet',
};

export function formatWalletTransactionDescription(tx: {
  description?: string | null;
  notes?: string | null;
  type?: string | null;
  channel?: string | null;
  reference?: string | null;
}): string {
  const explicit = tx.description?.trim() || tx.notes?.trim();
  if (explicit) return explicit;

  const baseLabel = (tx.type && WALLET_TYPE_LABELS[tx.type]) || 'Wallet Transaction';
  const parts: string[] = [];
  if (tx.channel) {
    parts.push(CHANNEL_LABELS[tx.channel] || tx.channel.replace(/_/g, ' '));
  }
  const ref = tx.reference?.trim();
  if (ref && ref.length <= 40 && !ref.toLowerCase().includes('bearer')) {
    parts.push(ref);
  }

  return parts.length > 0 ? `${baseLabel} (${parts.join(' • ')})` : baseLabel;
}

export interface NormalizedTrialBalanceRow {
  id: string;
  code: string;
  name: string;
  category: string;
  totalDebit: number;
  totalCredit: number;
}

export interface NormalizedTrialBalance {
  periodId: string | null;
  rows: NormalizedTrialBalanceRow[];
  grandDebit: number;
  grandCredit: number;
  isBalanced: boolean;
}

export function formatNairaAmount(amount: number): string {
  return `₦${Number(amount || 0).toLocaleString('en-NG', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function normalizeTrialBalanceResponse(raw: any): {
  data: NormalizedTrialBalance | null;
  error: string | null;
} {
  if (!raw || typeof raw !== 'object') {
    return { data: null, error: 'Trial Balance response is missing or malformed.' };
  }

  const rawRows = Array.isArray(raw.rows)
    ? raw.rows
    : Array.isArray(raw.accounts)
      ? raw.accounts
      : null;

  if (!rawRows) {
    return { data: null, error: 'Trial Balance response is missing account rows.' };
  }

  const rows: NormalizedTrialBalanceRow[] = rawRows.map((acc: any, idx: number) => ({
    id: String(acc?.id ?? acc?.accountId ?? acc?.code ?? idx),
    code: String(acc?.code ?? ''),
    name: String(acc?.name ?? ''),
    category: String(acc?.category ?? acc?.type ?? ''),
    totalDebit: Number(acc?.totalDebit ?? acc?.debit ?? 0),
    totalCredit: Number(acc?.totalCredit ?? acc?.credit ?? 0),
  }));

  const rawGrandDebit = raw.grandDebit ?? raw.totalDebit;
  const rawGrandCredit = raw.grandCredit ?? raw.totalCredit;
  const grandDebit = Number(rawGrandDebit);
  const grandCredit = Number(rawGrandCredit);

  if (
    rawGrandDebit === undefined ||
    rawGrandCredit === undefined ||
    !Number.isFinite(grandDebit) ||
    !Number.isFinite(grandCredit)
  ) {
    return { data: null, error: 'Trial Balance grand totals are missing or malformed.' };
  }

  const isBalanced =
    typeof raw.isBalanced === 'boolean'
      ? raw.isBalanced
      : Math.abs(grandDebit - grandCredit) < 0.005;

  return {
    data: {
      periodId: raw.periodId ?? null,
      rows,
      grandDebit,
      grandCredit,
      isBalanced,
    },
    error: null,
  };
}

export interface NormalizedStatementAccountRow {
  id: string;
  code: string;
  name: string;
  category: string;
  amount: number;
}

export interface NormalizedIncomeStatement {
  startDate: string | null;
  endDate: string | null;
  periodId: string | null;
  revenues: NormalizedStatementAccountRow[];
  expenses: NormalizedStatementAccountRow[];
  totalRevenue: number;
  totalExpenses: number;
  contraRevenueTotal: number;
  netOperatingSurplus: number;
}

export interface NormalizedBalanceSheet {
  asOfDate: string | null;
  periodId: string | null;
  assets: NormalizedStatementAccountRow[];
  liabilities: NormalizedStatementAccountRow[];
  equity: NormalizedStatementAccountRow[];
  totalAssets: number;
  totalLiabilities: number;
  totalEquity: number;
  totalLiabilitiesAndEquity: number;
  isBalanced: boolean;
}

function parseFiniteNumber(val: unknown): number | null {
  if (val === undefined || val === null || val === '') return null;
  const num = Number(val);
  return Number.isFinite(num) ? num : null;
}

function normalizeStatementRows(
  rawList: any[],
  amountField: 'amount' | 'balance'
): NormalizedStatementAccountRow[] | null {
  const rows: NormalizedStatementAccountRow[] = [];
  for (let i = 0; i < rawList.length; i++) {
    const acc = rawList[i];
    if (!acc || typeof acc !== 'object') return null;
    const rawVal =
      amountField === 'amount'
        ? (acc.amount ?? acc.balance)
        : (acc.balance ?? acc.amount);
    const parsed = parseFiniteNumber(rawVal);
    if (parsed === null) return null;
    rows.push({
      id: String(acc.id ?? acc.accountId ?? acc.code ?? i),
      code: String(acc.code ?? ''),
      name: String(acc.name ?? ''),
      category: String(acc.category ?? acc.type ?? ''),
      amount: parsed,
    });
  }
  return rows;
}

export function normalizeIncomeStatementResponse(raw: any): {
  data: NormalizedIncomeStatement | null;
  error: string | null;
} {
  if (!raw || typeof raw !== 'object') {
    return { data: null, error: 'Income Statement response is missing or malformed.' };
  }

  const rawRevenues = Array.isArray(raw.revenues)
    ? raw.revenues
    : Array.isArray(raw.revenue?.accounts)
      ? raw.revenue.accounts
      : null;

  const rawExpenses = Array.isArray(raw.expenses)
    ? raw.expenses
    : Array.isArray(raw.expenses?.accounts)
      ? raw.expenses.accounts
      : null;

  if (!rawRevenues || !rawExpenses) {
    return { data: null, error: 'Income Statement response is missing revenue or expense rows.' };
  }

  const revenues = normalizeStatementRows(rawRevenues, 'amount');
  const expenses = normalizeStatementRows(rawExpenses, 'amount');
  if (!revenues || !expenses) {
    return { data: null, error: 'Income Statement account rows contain malformed amounts.' };
  }

  const totalRevenue = parseFiniteNumber(raw.totalRevenue ?? raw.revenue?.total);
  const totalExpenses = parseFiniteNumber(
    raw.totalExpenses ?? (Array.isArray(raw.expenses) ? undefined : raw.expenses?.total)
  );
  const netOperatingSurplus = parseFiniteNumber(raw.netOperatingSurplus);

  if (totalRevenue === null || totalExpenses === null || netOperatingSurplus === null) {
    return { data: null, error: 'Income Statement totals are missing or malformed.' };
  }

  const contraRevenueTotal = parseFiniteNumber(raw.contraRevenue?.total) ?? 0;

  return {
    data: {
      startDate: raw.startDate ?? null,
      endDate: raw.endDate ?? null,
      periodId: raw.periodId ?? null,
      revenues,
      expenses,
      totalRevenue,
      totalExpenses,
      contraRevenueTotal,
      netOperatingSurplus,
    },
    error: null,
  };
}

export function normalizeBalanceSheetResponse(raw: any): {
  data: NormalizedBalanceSheet | null;
  error: string | null;
} {
  if (!raw || typeof raw !== 'object') {
    return { data: null, error: 'Balance Sheet response is missing or malformed.' };
  }

  const rawAssets = Array.isArray(raw.assets)
    ? raw.assets
    : Array.isArray(raw.assets?.accounts)
      ? raw.assets.accounts
      : null;
  const rawLiabilities = Array.isArray(raw.liabilities)
    ? raw.liabilities
    : Array.isArray(raw.liabilities?.accounts)
      ? raw.liabilities.accounts
      : null;
  const rawEquity = Array.isArray(raw.equity)
    ? raw.equity
    : Array.isArray(raw.equity?.accounts)
      ? raw.equity.accounts
      : null;

  if (!rawAssets || !rawLiabilities || !rawEquity) {
    return { data: null, error: 'Balance Sheet response is missing asset, liability, or equity rows.' };
  }

  const assets = normalizeStatementRows(rawAssets, 'balance');
  const liabilities = normalizeStatementRows(rawLiabilities, 'balance');
  const equity = normalizeStatementRows(rawEquity, 'balance');
  if (!assets || !liabilities || !equity) {
    return { data: null, error: 'Balance Sheet account rows contain malformed balances.' };
  }

  const totalAssets = parseFiniteNumber(
    raw.totalAssets ?? (Array.isArray(raw.assets) ? undefined : raw.assets?.total)
  );
  const totalLiabilities = parseFiniteNumber(
    raw.totalLiabilities ?? (Array.isArray(raw.liabilities) ? undefined : raw.liabilities?.total)
  );
  const totalEquity = parseFiniteNumber(
    raw.totalEquity ?? (Array.isArray(raw.equity) ? undefined : raw.equity?.total)
  );
  const totalLiabilitiesAndEquity = parseFiniteNumber(raw.totalLiabilitiesAndEquity);

  if (
    totalAssets === null ||
    totalLiabilities === null ||
    totalEquity === null ||
    totalLiabilitiesAndEquity === null ||
    typeof raw.isBalanced !== 'boolean'
  ) {
    return { data: null, error: 'Balance Sheet totals or equilibrium status are missing or malformed.' };
  }

  return {
    data: {
      asOfDate: raw.asOfDate ?? null,
      periodId: raw.periodId ?? null,
      assets,
      liabilities,
      equity,
      totalAssets,
      totalLiabilities,
      totalEquity,
      totalLiabilitiesAndEquity,
      isBalanced: raw.isBalanced,
    },
    error: null,
  };
}

export interface RefundPaymentAllocationOption {
  allocationId: string;
  invoiceId: string;
  invoiceNumber: string;
  allocatedAmount: number;
  studentName: string;
}

export interface RefundEligiblePayment {
  id: string;
  paymentNumber: string;
  paymentDate: string;
  channel: string;
  transactionReference?: string | null;
  settlementStatus: string;
  amount: number | string;
  allocatedAmount?: number | string;
  unallocatedAmount?: number | string;
  refundedAmount?: number | string;
  student?: {
    id: string;
    firstName: string;
    lastName: string;
    studentNumber?: string | null;
  } | null;
  allocations?: Array<{
    id: string;
    invoiceId: string;
    allocatedAmount: number | string;
    invoice?: {
      id: string;
      invoiceNumber: string;
    } | null;
  }>;
}

export function filterRefundEligiblePayments(
  payments: RefundEligiblePayment[],
  query: string
): RefundEligiblePayment[] {
  const q = query.trim().toLowerCase();
  return (payments || []).filter((p) => {
    if (p.settlementStatus !== 'CONFIRMED') return false;
    const remaining = Number(p.amount || 0) - Number(p.refundedAmount || 0);
    if (remaining <= 0) return false;

    if (!q) return true;
    const fullName = `${p.student?.firstName || ''} ${p.student?.lastName || ''}`.trim().toLowerCase();
    const regNo = (p.student?.studentNumber || '').toLowerCase();
    const pmtNo = (p.paymentNumber || '').toLowerCase();
    const ref = (p.transactionReference || '').toLowerCase();
    return (
      fullName.includes(q) ||
      regNo.includes(q) ||
      pmtNo.includes(q) ||
      ref.includes(q)
    );
  });
}

export function formatRefundPaymentLabel(p: RefundEligiblePayment): string {
  const studentName = p.student
    ? `${p.student.firstName} ${p.student.lastName}`.trim()
    : 'Unknown Student';
  const reg = p.student?.studentNumber ? ` (${p.student.studentNumber})` : '';
  const dateStr = p.paymentDate
    ? new Date(p.paymentDate).toLocaleDateString('en-GB', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      })
    : '';
  const amt = formatNairaAmount(Number(p.amount || 0));
  const ref = p.transactionReference ? ` • Ref: ${p.transactionReference}` : '';
  return `${p.paymentNumber} • ${studentName}${reg} • ${dateStr} • ${amt} • ${p.settlementStatus}${ref}`;
}

export function getRefundAllocationOptions(
  payment: RefundEligiblePayment | null
): RefundPaymentAllocationOption[] {
  if (!payment || !Array.isArray(payment.allocations)) return [];
  const studentName = payment.student
    ? `${payment.student.firstName} ${payment.student.lastName}`.trim()
    : 'Student';
  return payment.allocations
    .filter((a) => Number(a.allocatedAmount || 0) > 0 && a.invoiceId)
    .map((a) => ({
      allocationId: a.id,
      invoiceId: a.invoiceId,
      invoiceNumber: a.invoice?.invoiceNumber || a.invoiceId,
      allocatedAmount: Number(a.allocatedAmount || 0),
      studentName,
    }));
}

export function computeRefundSummary(
  payment: RefundEligiblePayment | null,
  selectedInvoiceId: string
): {
  originalAmount: number;
  previouslyRefunded: number;
  unallocatedAvailable: number;
  maxRefundable: number;
} {
  if (!payment) {
    return {
      originalAmount: 0,
      previouslyRefunded: 0,
      unallocatedAvailable: 0,
      maxRefundable: 0,
    };
  }

  const originalAmount = Number(payment.amount || 0);
  const previouslyRefunded = Number(payment.refundedAmount || 0);
  const overallRemaining = Math.max(0, Number((originalAmount - previouslyRefunded).toFixed(2)));
  const unallocatedAvailable = Math.max(0, Number(payment.unallocatedAmount || 0));

  if (selectedInvoiceId) {
    const alloc = (payment.allocations || []).find((a) => a.invoiceId === selectedInvoiceId);
    const allocAmount = alloc ? Number(alloc.allocatedAmount || 0) : 0;
    return {
      originalAmount,
      previouslyRefunded,
      unallocatedAvailable,
      maxRefundable: Math.min(overallRemaining, allocAmount),
    };
  }

  return {
    originalAmount,
    previouslyRefunded,
    unallocatedAvailable,
    maxRefundable: Math.min(overallRemaining, unallocatedAvailable),
  };
}

export function validateRefundAmount(
  rawAmount: string,
  maxRefundable: number
): string | null {
  const parsed = parseFloat(rawAmount);
  if (Number.isNaN(parsed) || parsed <= 0) {
    return 'Please enter a valid refund amount greater than 0.';
  }
  if (parsed > maxRefundable + 0.0001) {
    return `Refund amount cannot exceed maximum refundable balance (${formatNairaAmount(maxRefundable)}).`;
  }
  return null;
}

export function resolveRefundStudent(refund: any): {
  firstName: string;
  lastName: string;
  studentNumber: string;
} | null {
  const s = refund?.student || refund?.payment?.student;
  if (!s || (!s.firstName && !s.lastName)) return null;
  return {
    firstName: s.firstName || '',
    lastName: s.lastName || '',
    studentNumber: s.studentNumber || '',
  };
}

export function resolveRefundInvoiceLabel(refund: any): string {
  if (refund?.invoice?.invoiceNumber) {
    return refund.invoice.invoiceNumber;
  }
  if (refund?.invoiceId) {
    return 'Linked Invoice';
  }
  return 'Unallocated Account Balance';
}

export function canUserActAsRefundChecker(
  refund: { requestedById?: string | null } | null,
  currentUser?: {
    userId?: string | null;
    id?: string | null;
    platformRole?: string | null;
    roles?: any[];
  } | null
): { allowed: boolean; notice?: string } {
  const currentUserId = currentUser?.userId || currentUser?.id || null;
  if (refund?.requestedById && currentUserId && refund.requestedById === currentUserId) {
    return {
      allowed: false,
      notice: 'Awaiting review by another authorized administrator.',
    };
  }

  if (currentUser?.platformRole === 'SUPER_ADMIN') {
    return { allowed: true };
  }

  const roleCodes = (currentUser?.roles || []).map((r: any) =>
    typeof r === 'string' ? r : r?.code
  );
  const hasCheckerAuthority =
    roleCodes.includes('TENANT_ADMIN') || roleCodes.includes('SCHOOL_ADMIN');

  if (!hasCheckerAuthority) {
    return {
      allowed: false,
      notice: 'Awaiting review by another authorized administrator.',
    };
  }

  return { allowed: true };
}


