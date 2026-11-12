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

